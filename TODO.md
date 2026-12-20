# TODO

## Before announcing

- [ ] Install on a real Gladys 5.3+ and add a municipality: Discovery, the
      device cards (risk 0-4/0-5 and the long text), the widget, the scene
      trigger and the action in a message.
- [ ] Watch a real warning day (yellow or above): the parts of a real
      warning, the updates ("microblog"), the scene trigger in a scene.
- [ ] Turn on "Private vulnerability reporting" (SECURITY.md points there).
- [ ] Add the `gladys-assistant-integration` topic to publish in the store.

## To confirm (from the documentation, not seen live)

- [ ] `ValidExpositions` ("11000001"): read as 8 directions from the north,
      clockwise (not written in the documentation).
- [ ] `ExposedHeightFill` 3 ("white in the middle") read as "below the lower
      and above the higher height", 4 ("black in the middle") as "between".
- [ ] `StationList` and `ImageUrlList` of a flood warning: shapes not seen
      (empty on 2026-12-20 and on the storm of 2023-08-08); read as `Name`/`Id`
      and as strings or `Url`.
- [ ] `EmergencyWarning` headed "Farevarsel" in Norwegian (review r1, M9):
      the Norwegian label NVE uses for this field on varsom.no was not found
      in its API documentation; confirm or replace.
- [ ] The level of each avalanche problem (`DangerLevelName`, seen live on
      2026-12-20) and the image of each advice (`ImageUrl`) are shown as NVE
      gives them; the bulletin-wide `ExposedHeightFill`/`ExposedHeight1` too.
- [ ] NVE retires an old API version after 6 months at least: a 404 on the
      versioned paths is said in the status ("update the integration"); watch
      api.nve.no/doc for new versions (flood v1.0.10, landslide v1.0.10,
      avalanche v6.3.2 on 2026-12-20; avalanche v6.4.0 answers but is not
      documented).

## Decisions

- **Version 0.1.0** by hand (package.json, lock, manifest, `docker_image`).
- **No logo**: the NLOD (read under 2.0) gives no right on NVE's marks and forbids using the
  licensor's names or marks to market a product; the cover has no logo, the
  brand is said (not affiliated) in README, docs, THIRD_PARTY_NOTICES.md.
- **No brand as a display name**: store name "Norway hazard warnings", device
  prefix "Hazards – " / "Risques – " / "Farevarsel – ", neutral feature,
  widget, trigger and action names (a test forbids NVE/Varsom there); NVE and
  Varsom appear only in the attribution and the links.
- **No `keywords`** in the manifest (rule of the lots). `countries: ["NO"]`,
  `gladys_version: ">=5.3.0"`, categories `environment`, `security`.
- **Municipalities typed** (number or name, 10 at most), no house location:
  NVE gives flood and landslide warnings per municipality, and the avalanche
  regions list their municipalities; locating a house would need another
  service (Kartverket). A device per municipality, read only once added.
- **Level 0** = NVE's "not assessed", also used for unknown (Gladys has no
  "unknown" for a number): documented; the text says which.
- **Avalanche**: one request for every region (`RegionSummary/Detail`, ~500 KB
  for 4 days) rather than one per point; the level is the highest of the rated
  regions listing the municipality, the text holds each of them.
- **The whole warning**: every field NVE gives that carries information, in
  NVE's order, under our headings (en/nb); "Emergency warning: Not given" is
  kept (it is data). Bounds: 16,000 characters in the text feature, 2000 in a
  widget card, 1000 in a scene event, 9000 in the scene action, always cut
  between two parts with the link.
- **Read window**: yesterday to the day after tomorrow (the warning of
  yesterday runs to 06:59 today).
- **Pace**: 30 min by default, 15 min minimum, 3 h maximum (NVE publishes
  flood and landslide warnings a few times a day, avalanche bulletins at
  about 16:00, extra updates any time). A saved configuration reads only what
  is missing (a new municipality, hazard or language), never sooner for the
  rest.
- **Stale**: a level read more than max(2 h, 3 intervals) ago is unknown (0).
- **Scene trigger** fires for a warning already in force at the first reading
  (keys in /data stop any repeat): a new install during an orange warning says
  so.
- **French**: NVE writes in English and Norwegian; "fr" names the devices in
  French and reads the English texts.

- **Review r1 (2026-12-20)**:
  - **Pace per key (I1)**: each reading key keeps the time and language of its
    last attempt (monotonic in memory, wall time in /data, saved before the
    first request). A device added/updated, a reconnection or a saved
    configuration reads a key only when never tried in that language or not
    for an interval; a key in error waits its turn. Requests stay 1 s apart
    across chained cycles (time of the last request, not "first of the cycle").
  - **Retry-After of a 5xx (I2)** read like a 429 (seconds or HTTP date),
    bounded to 6 h by the pause.
  - **Scene events (I3)**: an outbox in /data ("to send"), saved before the
    send; "fired" only after Gladys took the event. Network, 5xx, 429, 408
    and errors without a status are tried again at the next evaluations, 1 min
    apart at least, until the end of the warning period (NVE time) and 50
    tries at most; other 4xx (400, 404) given up at once, kept as "fired" (never
    sent again) and said in the status. Known limit: if /data cannot be saved
    right after a successful send, a restart may send that event once more.
  - **The whole warning (I4)**: every field that carries meaning is shown:
    `ExposedHeightValue2` as the upper level (NVE v1.0.5: lower/upper level;
    "above 300 m" alone is never written when it is given), `IsTendency` as
    "Reduced bulletin (tendency)", `PublishTime` and `NextWarningTime`, the
    level of each avalanche problem, the image of each advice, the
    bulletin-wide exposed heights, the municipalities and counties. Left out
    on purpose (no meaning for a reader): ids (RegId, PreviousWarningRegId,
    EventId, MasterId, Version, LangKey) and map coordinates (UtmZone,
    UtmEast, UtmNorth). The docs list both.
  - **Mutants (I5)**: the 9 survivors of the reviewer (A, C, D, E, F, G, K, M,
    P) each have a test and a mutant in `scripts/mutants.json`, with one per
    point of this review.
  - **Level of several warnings (M1)**: the highest; with an unreadable level
    in force, the highest readable one stands only when it is 2 or more,
    otherwise unknown: never green over a warning that could not be read.
  - **`[]` for a municipality of NVE's list (M2)**: a bad answer ("the answer
    names no warning for this municipality"), not "not a municipality"; every
    failure of a cycle is said (3 reasons at most, then "…").
  - **NVE's text unchanged (M3)**: a period is added only between two fields
    that do not end with one; NVE's own "..", "..." stay.
  - **Bounded lists (M4)** end with "[N more …: see <link>]". **A part too long
    for a bound (M5)** stops the bounded text before it: said in the docs.
  - **Pause (M6)**: the search saves the pause at once; an ended pause keeps
    its streak in /data (the next failure after a restart doubles on).
  - **Avalanche (M7)**: the reading of every region stays in memory (any
    municipality added later is served without a request); /data keeps the
    regions of the watched municipalities only (size).
  - **Docs (M8)**: one warning per day, so a 3-day warning fires each day;
    hazards added later do not add features to existing devices.
  - **Licence (M9)**: "NLOD (read under 2.0)": NVE names the NLOD without a
    version; "compatible with CC BY 3.0" given as NVE's words. `CapStatus`
    other than "actual" (a test) is skipped. "Farevarsel" kept, to confirm.
  - **Real-clock tests**: upper bounds widened (period ≤ 3 intervals, /data
    retry ≤ 120 s simulated = 6 s real) after stalls of 4-5 s on the ballooned
    VM; the "never early" lower bounds are unchanged.

## Ideas

- The house location (`location: true`) for the avalanche region of a point
  (`AvalancheWarningByCoordinates`), and the municipality from Kartverket.
- A trigger for tomorrow's level (a warning announced the day before).
- Ice warnings (`isvarsling`) when NVE opens them in the API.

## Next patch

Next patch: r2 minors N1-N5 (Gladys 429/408 retried, real EVENT_TRIES cap, clear eventRefused, name all omitted fields, docs/en.md:154 doubled word); confirm Farevarsel.
