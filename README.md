# gladys-norway-hazard-warnings

Unofficial [Gladys Assistant](https://gladysassistant.com) integration: the
Norwegian **flood**, **landslide** and **avalanche** warnings of NVE (the ones
of [varsom.no](https://www.varsom.no/en/)) for the municipalities you choose.
One device per municipality with the level of today and tomorrow and the whole
warning in force, a scene trigger, a scene action and a dashboard widget. No
account, no key.

Not affiliated with nor endorsed by NVE. NVE, Varsom and the names of the
warning services belong to NVE and are used only to attribute the data; no
logo is used. **Not a safety system.**

- Guide: [English](docs/en.md) · [Français](docs/fr.md)
- Changes: [CHANGELOG.md](CHANGELOG.md)

## Data and licence

Varsler fra Flomvarslingen i Norge og www.varsom.no.
Varsler fra Jordskredvarslingen i Norge og www.varsom.no.
Varsler fra Snøskredvarslingen i Norge og www.varsom.no.

The warnings are data of NVE ([api.nve.no](https://api.nve.no/doc/)) under the
the Norwegian Licence for Open Government Data (NLOD; NVE gives no version, the
integration follows [NLOD 2.0](https://data.norge.no/nlod/en/2.0)).
See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

The code is under the Apache License 2.0 ([LICENSE](LICENSE)).

## Development

```bash
npm install
npm test               # node --test
npm run lint
npm run format:check
npm run audit          # npm audit --omit=dev
node scripts/mutants.mjs   # mutation check of the guards (slow, one at a time)
node scripts/cover.mjs cover.png
```

See [CLAUDE.md](CLAUDE.md) for the architecture and the rules of the project,
and [SECURITY.md](SECURITY.md) to report a vulnerability.
