// -----------------------------------------------------------------------------
// The only network access: HTTPS GET requests to the open API of NVE, and the
// errors they end with. The body is read whatever the status and its
// Content-Type (an error page in HTML too), bounded in size and time; the
// promise settles once; a request can be aborted (stop). An error never
// holds a text of the answer.
// -----------------------------------------------------------------------------

import https from 'node:https';
import { LIMITS, TIMINGS } from './constants.js';

/**
 * A failed call. `kind`:
 * - `rate_limited`: 429, `retryAfter` in ms when given;
 * - `unavailable`: 5xx, `retryAfter` in ms when given;
 * - `http`: any other status but 200 (`status`);
 * - `network`, `timeout`, `aborted`: no answer, or cut;
 * - `size`: the answer is larger than its bound;
 * - `bad_response`: not the expected answer (not JSON, HTML, empty, another
 *   shape, another municipality).
 */
export class NveError extends Error {
  constructor(kind, message, { status, retryAfter } = {}) {
    super(message);
    this.name = 'NveError';
    this.kind = kind;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

const NETWORK_REASONS = {
  ECONNREFUSED: 'connection refused',
  ECONNRESET: 'connection reset',
  EHOSTUNREACH: 'host unreachable',
  ENETUNREACH: 'network unreachable',
  ENOTFOUND: 'unknown host name',
  EAI_AGAIN: 'host name not resolved',
  ETIMEDOUT: 'connection timed out',
  EPIPE: 'connection closed',
};

export function networkError(err) {
  if (err instanceof NveError) return err;
  return new NveError('network', NETWORK_REASONS[err?.code] ?? 'network error');
}

/** A short reason for a log or the status. */
export function errorReason(err) {
  if (err instanceof NveError) {
    return err.status ? `${err.message} (HTTP ${err.status})` : err.message;
  }
  return 'unexpected error';
}

/**
 * One GET; resolves `{ status, headers, body }` whatever the status. `lib`
 * and `protocol` are replaced by the tests only (a local http server).
 */
export function createTransport({ lib = https, protocol = 'https:' } = {}) {
  return function transport(
    url,
    {
      headers = {},
      timeout = TIMINGS.requestTimeout,
      maxBytes = LIMITS.municipalityBytes,
      signal,
    } = {},
  ) {
    return new Promise((resolve, reject) => {
      const target = new URL(url);
      if (target.protocol !== protocol) {
        reject(new NveError('network', 'only HTTPS is used'));
        return;
      }
      if (signal?.aborted) {
        reject(new NveError('aborted', 'request aborted'));
        return;
      }
      let timer;
      let settled = false;
      let req;
      const onAbort = () => {
        settle(reject, new NveError('aborted', 'request aborted'));
        req?.destroy();
      };
      const settle = (fn, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        fn(value);
      };
      req = lib.request(target, { method: 'GET', headers }, (res) => {
        const declared = Number(res.headers['content-length']);
        if (Number.isFinite(declared) && declared > maxBytes) {
          settle(reject, new NveError('size', 'answer too large'));
          req.destroy();
          return;
        }
        const chunks = [];
        let size = 0;
        res.on('data', (chunk) => {
          size += chunk.length;
          if (size > maxBytes) {
            settle(reject, new NveError('size', 'answer too large'));
            req.destroy();
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () =>
          settle(resolve, {
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          }),
        );
        res.on('error', (err) => settle(reject, networkError(err)));
        res.on('aborted', () => settle(reject, new NveError('network', 'answer cut')));
      });
      // The whole exchange, body included, within `timeout`.
      timer = setTimeout(
        () => {
          settle(
            reject,
            new NveError('timeout', `no answer within ${Math.round(timeout / 1000)} s`),
          );
          req.destroy();
        },
        Math.max(1, timeout),
      );
      signal?.addEventListener('abort', onAbort, { once: true });
      req.on('error', (err) => settle(reject, networkError(err)));
      req.end();
    });
  };
}

export const httpsTransport = createTransport();

/** Retry-After (seconds or an HTTP date) -> ms; undefined when absent or unreadable. */
export function parseRetryAfter(value, now) {
  if (typeof value !== 'string' || value.trim() === '') return undefined;
  const text = value.trim();
  if (/^\d+$/.test(text)) return Number(text) * 1000;
  if (!/[A-Za-z]/.test(text)) return undefined;
  const date = Date.parse(text);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

/** The `Date` header -> ms; undefined when absent or unreadable. */
export function parseDateHeader(value) {
  if (typeof value !== 'string' || !/[A-Za-z]/.test(value)) return undefined;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : undefined;
}

/** The JSON of a body; `bad_response` when empty or not JSON. Prototype keys dropped. */
export function parseJson(body) {
  if (typeof body !== 'string' || body.trim() === '') {
    throw new NveError('bad_response', 'empty answer');
  }
  try {
    return JSON.parse(body, (key, value) =>
      key === '__proto__' || key === 'constructor' || key === 'prototype' ? undefined : value,
    );
  } catch {
    throw new NveError('bad_response', 'answer is not JSON');
  }
}

/** The error of an answer, or undefined for a 200. */
export function statusError({ status, headers = {} }, now) {
  if (status === 200) return undefined;
  if (status === 429) {
    return new NveError('rate_limited', 'too many requests', {
      status,
      retryAfter: parseRetryAfter(headers['retry-after'], now),
    });
  }
  if (status >= 500 && status <= 599) {
    // A 503 of maintenance (IIS) gives its Retry-After too: kept (bounded to 6 h by the pause).
    return new NveError('unavailable', 'the NVE API is unavailable', {
      status,
      retryAfter: parseRetryAfter(headers['retry-after'], now),
    });
  }
  return new NveError('http', 'unexpected answer', { status });
}
