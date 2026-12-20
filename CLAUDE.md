# CLAUDE.md

Project rules for coding assistants (Claude Code reads this file) and for
human contributors.

## What this is

A Gladys Assistant **external integration** of type `device`: a Node.js
service (Node 22+, ESM, no build step) in its own sandboxed Docker container,
talking to Gladys through `@gladysassistant/integration-sdk` (^0.16.1). It
reads the open API of **NVE** (api.nve.no, no key, NLOD read under 2.0) and turns the
flood, landslide and avalanche warnings of the municipalities typed in the
configuration into devices (level today, tomorrow, whole text), one scene
trigger, one scene action and a dashboard widget. Unofficial: not affiliated
with NVE; no NVE or Varsom name as a display name, only in the attribution.

## Commands

```bash
npm install
npm test                       # node --test (gi test on the VM)
npm run lint
npm run format:check
npm run audit                  # npm audit --omit=dev
node scripts/mutants.mjs [i,j] # mutation check (one at a time, memcap)
node scripts/cover.mjs cover.png
```

Run `format:check`, `lint`, `test` and `audit` before every commit.

## Architecture

```
index.js          SDK wiring only (src/handlers.js, then connect())
src/handlers.js   every handler, shared with the tests
src/app.js        HazardApp: config, /data, the cycle (pace, pause), the
                  evaluation (in force, stale), states, scene events, status,
                  scene action, widget, buttons
src/model.js      NVE answers -> warnings (every part, in order), the list of
                  municipalities, in force, joinParts (pure)
src/time.js       Europe/Oslo local times of NVE (pure)
src/http.js       the only network access (bounded HTTPS GET), errors
src/store.js      FileStore (/data/norway-hazard-warnings.json) and the
                  repair of what it reads back
src/devices.js    devices, feature keys, external ids (pure)
src/triggers.js   the scene events (pure), the bounded texts
src/widget.js     the "warnings" widget (pure)
src/publisher.js  states to Gladys within 300 a minute
src/i18n.js       headings of the warning texts (en, nb), names (en, fr, nb),
                  status ({ en, fr })
src/constants.js  API paths and versions, limits, timings, manifest keys
test/helpers/     a fake NVE API (synthetic answers), virtual and real clocks
```

## Rules that must not regress

- **A warning is shown whole** (NVE: "not complete unless all its data is
  presented"): every part that carries meaning (heights with the upper level,
  tendency, times, places...), NVE's text unchanged; a list over its bound says
  how many items are left; a bound cuts only between two parts
  and says so with the link to varsom.no (`joinParts`).
- **Attribution** "Varsler fra <service> i Norge og www.varsom.no" + "NLOD (read under 2.0)"
  in the status, the configuration screen, every warning text, the widget, the
  scene action, the docs, README and THIRD_PARTY_NOTICES.md.
- **0 is not "no danger"**: 1 is green / low. 0 = not assessed or unknown.
  An unknown municipality (NVE answers "green" for any number), an HTML page,
  torn JSON, an empty answer are errors, never a level. A level read more than
  max(2 h, 3 intervals) ago is unknown.
- **Pace**: one full cycle per interval (15 min at least), the time of the
  attempt saved in /data before the first request; one request at a time, 1 s
  apart; 429/5xx pause every request (Retry-After, 1 min doubled, 6 h max),
  kept in /data (Retry-After of a 5xx too). Each reading key keeps its attempt
  time in /data: a device added or updated, a reconnection or a save never
  reads a key again before the interval. The Test button never reads again
  once a reading exists.
- **What is in force** is decided on the clock of NVE (its `Date` header moved
  on by the monotonic clock); pauses and staleness on the monotonic clock.
- **Scene events** go to the outbox of /data first, are sent only once it is
  saved, and are marked sent only after Gladys took them; transient failures
  are tried again until the end of the period, 400/404 given up and said.
- **/data** unreadable (EACCES, EIO, EISDIR, > 1 MB) is not empty: nothing is
  read, it is tried again every 10 s; a torn file is moved to `.bad`. What is
  saved stays under 1 MB (the cache goes first).
- No version written in `src/` nor the tests (read from package.json).
