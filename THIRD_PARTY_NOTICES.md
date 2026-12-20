# Third-party notices

This integration is licensed under the Apache License 2.0 (see `LICENSE`).

## The data: NVE, under the NLOD 2.0

The warnings come from the open API of NVE (Norges vassdrags- og
energidirektorat, the Norwegian Water Resources and Energy Directorate),
<https://api.nve.no/doc/>, read on 2026-12-20:

- flood warnings: `https://api01.nve.no/hydrology/forecast/flood/v1.0.10`;
- landslide warnings: `https://api01.nve.no/hydrology/forecast/landslide/v1.0.10`;
- avalanche warnings: `https://api01.nve.no/hydrology/forecast/avalanche/v6.3.2`.

The data of api.nve.no is licensed under the **Norwegian Licence for Open
Government Data (NLOD 2.0)**, <https://data.norge.no/nlod/en/2.0>, compatible
with CC BY 3.0 Norway. NVE gives it "as is": it may hold errors and omissions,
and NVE gives no guarantee of its timeliness.

The attribution each service asks for, word for word:

- Varsler fra Flomvarslingen i Norge og www.varsom.no
- Varsler fra Jordskredvarslingen i Norge og www.varsom.no
- Varsler fra Snøskredvarslingen i Norge og www.varsom.no

The integration shows it in the status line, the configuration screen, the
widget, the text of each warning and the output of the scene action, with the
link to <https://www.varsom.no>. It does not change the texts of NVE: it puts
the parts of a warning together, in a fixed order, under headings of its own;
when a bound of Gladys applies (a widget card, a scene event), the text stops
between two parts and says that the rest is on varsom.no.

NVE, Varsom and the names of the warning services are names of NVE. This
integration is unofficial, not affiliated with nor endorsed by NVE; the names
are used only to say where the data comes from (NLOD 2.0: never to market a
product). No logo of NVE or Varsom is used.

## Code

This integration contains **no code from another project**: the paths, the
field names and their meaning follow the documentation of api.nve.no and the
answers of the API itself. The `src/store.js` file (the /data file) and
`test/helpers/clock.js` come from other integrations of the same author
(Apache-2.0).

Runtime dependency: `@gladysassistant/integration-sdk` (Apache-2.0), with its
own notices in its package.
