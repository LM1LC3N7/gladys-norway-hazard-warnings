// -----------------------------------------------------------------------------
// The transport on a local HTTP server: bodies bounded (declared or not),
// read whatever the status and the Content-Type, the whole exchange within
// its time, aborted by stop; the errors of the statuses.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  NveError,
  createTransport,
  parseDateHeader,
  parseJson,
  parseRetryAfter,
  statusError,
} from '../src/http.js';

async function server(t, handler) {
  const srv = http.createServer(handler);
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    srv.closeAllConnections();
    return new Promise((resolve) => srv.close(resolve));
  });
  return `http://127.0.0.1:${srv.address().port}`;
}

const transport = createTransport({ lib: http, protocol: 'http:' });

test('an error body is read whatever its type; the status decides', async (t) => {
  const url = await server(t, (req, res) => {
    res.writeHead(503, { 'content-type': 'text/html' });
    res.end('<html>down</html>');
  });
  const answer = await transport(`${url}/x`);
  assert.equal(answer.status, 503);
  assert.equal(answer.body, '<html>down</html>');
  assert.equal(statusError(answer, 0).kind, 'unavailable');
});

test('a body over its bound is cut, declared or streamed', async (t) => {
  const url = await server(t, (req, res) => {
    if (req.url === '/declared') {
      res.writeHead(200, { 'content-length': '5000' });
      res.end('x'.repeat(5000));
      return;
    }
    res.writeHead(200);
    for (let i = 0; i < 10; i += 1) res.write('y'.repeat(1000));
    res.end();
  });
  for (const path of ['/declared', '/streamed']) {
    await assert.rejects(
      transport(`${url}${path}`, { maxBytes: 2000 }),
      (err) => err.kind === 'size',
    );
  }
});

test('a server that never ends: timeout; an abort: aborted', async (t) => {
  const url = await server(t, (req, res) => {
    res.writeHead(200);
    res.write('[');
  });
  await assert.rejects(transport(`${url}/slow`, { timeout: 200 }), (err) => err.kind === 'timeout');
  const controller = new AbortController();
  const pending = transport(`${url}/slow`, { signal: controller.signal, timeout: 10_000 });
  setTimeout(() => controller.abort(), 50);
  await assert.rejects(pending, (err) => err.kind === 'aborted');
});

test('only HTTPS in production; no answer is a network error', async () => {
  await assert.rejects(createTransport()('http://127.0.0.1:1/x'), (err) => err.kind === 'network');
  await assert.rejects(
    transport('http://127.0.0.1:1/x', { timeout: 2000 }),
    (err) => err instanceof NveError && err.kind === 'network',
  );
});

test('statuses, Retry-After, Date and JSON', () => {
  assert.equal(statusError({ status: 200 }, 0), undefined);
  const limited = statusError({ status: 429, headers: { 'retry-after': '120' } }, 0);
  assert.equal(limited.kind, 'rate_limited');
  assert.equal(limited.retryAfter, 120_000);
  assert.equal(statusError({ status: 404 }, 0).kind, 'http');
  assert.equal(statusError({ status: 403 }, 0).kind, 'http');
  assert.equal(
    parseRetryAfter('Sun, 20 Dec 2026 10:00:00 GMT', Date.UTC(2026, 11, 20, 9, 59)),
    60_000,
  );
  assert.equal(parseRetryAfter('1.5', 0), undefined);
  assert.equal(parseDateHeader('Sun, 20 Dec 2026 00:41:05 GMT'), Date.UTC(2026, 11, 20, 0, 41, 5));
  assert.equal(parseDateHeader('12345'), undefined);
  assert.deepEqual(parseJson('[1]'), [1]);
  assert.equal(Object.getPrototypeOf(parseJson('{"__proto__":{"x":1}}')).x, undefined);
  for (const body of ['', ' ', '<html>', '[1']) {
    assert.throws(
      () => parseJson(body),
      (err) => err.kind === 'bad_response',
    );
  }
});
