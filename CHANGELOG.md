# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [0.1.1] - 2026-12-20

### Added

- Norwegian flood, landslide and avalanche warnings of NVE (varsom.no) for up
  to 10 municipalities typed by number or name: one device per municipality
  with the level of today and tomorrow and the whole warning in force.
- The scene trigger "Hazard warning level reached" (once per warning period
  and level mark), the scene action "Hazard warnings" and a dashboard widget.
- The buttons "Test" and "Search a municipality".
- The pause after a 429 or a 5xx, the time of the last reading and the cache
  of the warnings kept in /data; a level read too long ago becomes unknown.

### Fixed

- Review r1: a reading key in error is read again only after the interval,
  whatever device updates, reconnections or saves happen meanwhile (attempt
  time per key in /data); requests stay 1 s apart across chained cycles.
- The `Retry-After` of a 5xx (a 503 of maintenance) is followed, like a 429's.
- A scene event that Gladys could not take is kept in /data and tried again
  until the end of its warning period, sent once; a refusal (400, 404) is said
  in the status.
- The whole warning: the upper level of the exposed heights, "reduced bulletin
  (tendency)", publication and next warning times, the level of each
  avalanche problem, advice images, municipalities and counties; a list over
  its bound says how many items are left; NVE's own text is never changed
  (".." and "..." kept); a test warning of NVE (CapStatus) is skipped.
- Two warnings in force give the higher level; an unreadable one never makes
  the level green.
- An empty answer for a municipality of NVE's list is a bad answer, not an
  unknown municipality; every failure of a reading is said.
- The avalanche bulletins of every region are kept in memory: a municipality
  added later needs no new request.
- The pause set by the search button is saved at once; an ended pause keeps
  its streak across a restart.
- Licence named "NLOD (read under 2.0)" (NVE gives no version).

### Security

- `ws` 8.23.2 in the lock (GHSA-37g9-w4hg-h9qr), through the SDK.

[Unreleased]: https://github.com/LM1LC3N7/gladys-norway-hazard-warnings/compare/v0.1.1...HEAD
[0.1.1]: https://github.com/LM1LC3N7/gladys-norway-hazard-warnings/releases/tag/v0.1.1
