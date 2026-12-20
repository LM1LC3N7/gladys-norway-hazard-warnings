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
- [ ] NVE retires an old API version after 6 months at least: a 404 on the
      versioned paths is said in the status ("update the integration"); watch
      api.nve.no/doc for new versions (flood v1.0.10, landslide v1.0.10,
      avalanche v6.3.2 on 2026-12-20; avalanche v6.4.0 answers but is not
      documented).

## Decisions

- **Version 0.1.0** by hand (package.json, lock, manifest, `docker_image`).
- **No logo**: NLOD 2.0 gives no right on NVE's marks and forbids using the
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

## Ideas

- The house location (`location: true`) for the avalanche region of a point
  (`AvalancheWarningByCoordinates`), and the municipality from Kartverket.
- A trigger for tomorrow's level (a warning announced the day before).
- Ice warnings (`isvarsling`) when NVE opens them in the API.
