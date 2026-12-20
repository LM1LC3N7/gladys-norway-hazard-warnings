# Norway hazard warnings

Unofficial integration for Gladys Assistant: the **flood**, **landslide** and
**avalanche** warnings of NVE (the Norwegian Water Resources and Energy
Directorate), the ones published on [varsom.no](https://www.varsom.no/en/), for
the Norwegian municipalities you choose.

> This integration is not affiliated with nor endorsed by NVE. NVE, Varsom and
> the names of the warning services belong to NVE; they are used here only to
> say where the data comes from. No logo is used.
>
> **This is not a safety system.** Follow the authorities, varsom.no, the radio
> and the alerts on your phone.
>
> It was never tested with a real Gladys installation in Norway: it was tested
> against the live NVE API (from France, December 2026, a calm week: green
> levels only) and on a simulated Gladys with synthetic warnings.

## What you get

One device per municipality, with for each hazard you keep:

| Feature                   | Values                                                        |
| ------------------------- | ------------------------------------------------------------- |
| Flood level today         | 1 green, 2 yellow, 3 orange, 4 red; 0 unknown or not assessed |
| Flood level tomorrow      | same scale, the next warning period                           |
| Flood warning             | the whole warning in force (text)                             |
| Landslide (3 features)    | same as flood                                                 |
| Avalanche danger today    | 1 low to 5 very high; 0 unknown or not rated                  |
| Avalanche danger tomorrow | same scale                                                    |
| Avalanche warning         | the whole bulletin of each rated region of the municipality   |

**0 is not "no danger"**: green (1) is. 0 means NVE has not assessed the day
(an avalanche region not rated, a day not published yet), or the level is not
known: the warnings could not be read for more than 2 hours (or 3 reading
intervals if longer). The text then says since when. A scene that should run
when "all is calm" must test level 1, not "below 2".

Flood and landslide warnings run from 07:00 to 06:59 the next day, Norwegian
time; avalanche bulletins from 00:00 to 23:59. The level changes at these
times on its own, without waiting for a reading.

A municipality is in several avalanche forecast regions: the level is the
highest of the rated ones, and the text holds the bulletin of each of them.
Avalanche bulletins exist only for the mountain regions NVE rates, in winter;
elsewhere the level is 0 and the text says the region is not rated.

### The whole warning

NVE asks that a warning be shown with all its data. The text feature holds
every part NVE gives, in its order: level, validity, main text, warning text,
consequences, advice, what the level means, causes, danger type, exposed
heights, updates; for an avalanche bulletin also the danger assessment,
emergency warning, avalanche problems, advice, snow surface, weak layers,
recent activity, observations and mountain weather; then the time it was read
and the attribution. Where Gladys limits the length (2000 characters in a
widget card, 1000 in a scene event, 9000 in the scene action), the text
stops **between two parts**, never inside one, and ends with
"[N more parts of this warning: read it in full on varsom.no]" and the link.
(One part longer than its own bound, from 2000 to 20,000 characters depending
on the part, is shortened and ends with "…"; none was seen that long.)

The texts are NVE's, in English or in Norwegian (setting "Language"). NVE
writes some parts of the avalanche bulletins in Norwegian only.

## Setup

1. Install the integration from the store.
2. In **Municipalities to watch**, type numbers (4 digits) or names separated
   by commas, at most 10: `4601, Tromsø`. The **Search a municipality**
   button gives the number of a name (two municipalities called Herøy exist:
   type the number).
3. Keep the hazards you want, the language, the interval (30 minutes by
   default, 15 at least), and save.
4. Open the **Discovery** tab and add the devices. Nothing is read for a
   municipality before its device is added.

The **Test** button shows the municipalities found and the levels of the last
reading. It starts the first reading when none was made; otherwise it does not
read NVE again (the interval is kept).

## Scenes

- Trigger **Hazard warning level reached**: pick the municipality, the hazards
  (empty: any) and the level (2 yellow / moderate, 3 orange / considerable,
  4 red / high, 5 very high for avalanches). It fires once per warning period
  when the level in force reaches the chosen level; a rise to a higher level
  in the same period fires the higher levels. It fires for a warning already
  in force when the device is added. Variables: hazard, level, level name,
  municipality, title, text (1000 characters, whole parts, then the link),
  validity, link.
- Action **Hazard warnings**: the levels and names of a municipality and the
  warnings in force, from the last reading (no request), for a message.

## Dashboard

The **Hazard warnings** widget shows one tile per hazard and a card per warning
in force with its text (Gladys shows at most 8 cards: the others are said).

## Pace and limits

- One reading per interval: per municipality one request for floods and one
  for landslides, and one request for the avalanche bulletins of all regions;
  one request at a time, a second apart. The list of municipalities is read
  once a day.
- A 429 (too many requests) or a 5xx pauses all requests: at least the
  `Retry-After` of NVE and 1 minute doubled at each new failure, up to
  6 hours. The pause and
  the time of the last reading are kept in `/data`, so a restart does not read
  sooner.
- An answer that is not the expected one (an error page, broken JSON, a
  municipality NVE does not name) is an error, never "no warning": the last
  good level stays until it is too old, then it is unknown (0).
- NVE keeps old versions of its API at least 6 months: a version withdrawn is
  said in the status ("update the integration").

## Data and licence

Varsler fra Flomvarslingen i Norge og www.varsom.no.
Varsler fra Jordskredvarslingen i Norge og www.varsom.no.
Varsler fra Snøskredvarslingen i Norge og www.varsom.no.

Data of NVE ([api.nve.no](https://api.nve.no/doc/)) under the
[Norwegian Licence for Open Government Data (NLOD 2.0)](https://data.norge.no/nlod/en/2.0),
given "as is" by NVE. The integration puts the parts of each warning together
under its own headings, without changing their text.
