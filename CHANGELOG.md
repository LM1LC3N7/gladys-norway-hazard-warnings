# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

### Added

- Norwegian flood, landslide and avalanche warnings of NVE (varsom.no) for up
  to 10 municipalities typed by number or name: one device per municipality
  with the level of today and tomorrow and the whole warning in force.
- The scene trigger "Hazard warning level reached" (once per warning period
  and level mark), the scene action "Hazard warnings" and a dashboard widget.
- The buttons "Test" and "Search a municipality".
- The pause after a 429 or a 5xx, the time of the last reading and the cache
  of the warnings kept in /data; a level read too long ago becomes unknown.

### Security

- `ws` 8.23.2 in the lock (GHSA-37g9-w4hg-h9qr), through the SDK.
