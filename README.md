# HelioSat

A public website about what atmospheric drag does to a satellite. For any satellite in the public catalogue it tells how high it flies, how much altitude it is losing, when it would fall and what it costs to stay up, next to the space weather that drives all of it. The figures are research estimates. Check them against operator data before making operational decisions.

| View | What it answers |
|---|---|
| `/` | What is happening to one satellite, what drag will do to it in the coming weeks, what it has done lately and whether there is a storm. Without a list of satellites it shows the ISS as an example. |
| `/?view=satellites` | The satellites that the user follows, with what each one is doing, its altitude, what drag takes and when it would fall. Also where they are on the globe, a layer with the density of the air (250 to 800 km) and space-weather alerts. |
| `/?view=forecast&sat=25544` | The drag forecast of a satellite in orbit, or of one in design: altitude loss, time left in orbit, the delta-v or propellant to hold its altitude, the five-year rule, other altitudes and a storm like the one of May 2024. |
| `/?view=weather` | Whether there is a storm and what comes next, beside the Sun as it looks now. Then what that does to the drag of any satellite over days, weeks and years, what it costs each one in the list, the solar wind on its way and the NOAA bulletins. |
| `/?view=analysis&sat=25544` | Every public orbit of a satellite, how its drag follows the Sun, and its manoeuvres one by one. |

The list of satellites and the alerts are kept in the browser, and in the account of whoever signs in. Administrators can open `/console`, which keeps its own LEO research module. The public views use no private mission archives.

## Where the drag of a satellite comes from

Every satellite below 1,500 km in a near-circular orbit gets a forecast. [`drag-source.ts`](src/lib/drag-source.ts) takes the first of these that is available and says which one it used:

1. The drag measured on its own public orbits, between boosts or in the last weeks when it is coming down on its own.
2. For a Starlink that never stops thrusting, what others of its generation lost at the same height once they stopped.
3. For any other satellite, the usual value of a random sample. The ranges of the forecast grow to cover how far it can be off.

The user can always enter the mass and the frontal area instead. The forecast then follows the density table with NOAA's 45-day outlook, and beyond that with the Sun of each of the last six solar cycles.

## From the Sun to drag

The space-weather view keeps a satellite at its present altitude, so that whatever changes in its drag is up to the Sun. [`drag-ahead.ts`](src/lib/drag-ahead.ts) works it out with the same density table over three spans:

- **Days**, with the Kp index that NOAA gives every three hours. The upper air takes hours to heat up and to cool down, so each value counts the storms of the 24 hours before it.
- **Weeks**, with the daily F10.7 and Ap of NOAA's 45-day outlook.
- **Years**, with what the Sun did from this same point in each of the last six cycles.

We compared it with 18 satellites without engines from 2010 to 2026. In ordinary storms it was right within a fifth. In the strongest ones (Ap above 100) satellites only lost about 60% of what the model says, so the extra drag is lowered by that much. When a forecast is missing, the page says that it repeats the last 27 days instead.

## Data files of the drag forecast

They are in `public/research/drag/`. The first three are copies of the ones in the research repository (`heliosat-mvp/web/public/research/drag/`), where `research/orbit_history/drag_table.py` builds them. Copy them together and run the tests, which compare them with reference values.

| File | Contents |
|---|---|
| `model.json` | NRLMSIS 2.0 density averaged over an orbit, with its correction for a quiet Sun |
| `solar.json` | Past solar and geomagnetic activity, and how forecasts made on past dates turned out |
| `satellites.json` | Names, masses and sizes from GCAT (J. McDowell, CC BY 4.0) |
| `usual.json` | The model of each Starlink, the drag of each generation by height, and the usual drag of other satellites. Built here with [`scripts/usual-drag.mjs`](scripts/usual-drag.mjs), whose header says how to run it. The orbits it needs stay in the research repository, under `research/data/orbit_history/` (`tle/` and `random_sample/`), because public orbits must not be passed on. |

**Licence of the density model.** NRL allows the use of NRLMSIS 2.x for academic, non-commercial purposes only, and `model.json` comes from it. A commercial use needs their written consent or another model. It is still an open item of the [deployment checklist](docs/LEO_PUBLIC_DEPLOYMENT_CHECKLIST.md). The density layer of the globe uses [NRLMSISE-00](src/lib/density-model-source/README.md) instead.

## Endpoints

| Route | What it returns |
|---|---|
| `/api/satellite-summary?id=25544` | What a satellite is doing and what drag does to it, in about 5 kB. The fleet and the overview use it. If the archive of past orbits fails, it answers from the present orbit alone. |
| `/api/orbit-history?id=25544` | Its public orbits, one per day, and the manoeuvres found in them. Each server process keeps them for six hours. If a refresh fails, a copy of up to seven days is marked as stale. |
| `/api/tle?ids=25544,41335` | The present orbit of up to 60 satellites. CelesTrak is asked at most every two hours for each one. |
| `/api/solar-outlook` | Observed solar activity and the NOAA forecasts. Each source fails on its own. |
| `/api/space-weather` | The solar wind of the last week, the one that NOAA's model expects in the coming days, the reason for its storm forecast and when the picture of the Sun was taken, in about 2 kB. Each source fails on its own. |
| `/api/sun-image` | The latest picture of the Sun in ultraviolet. It comes from NASA's SDO or, when it fails, from NOAA's GOES, and the browsers of the visitors never ask them. |
| `/api/density` | Density of the air every 15 minutes for the layer of the globe. It is unavailable when its inputs do not cover what the model needs. |

## Data sources

| Data | Source |
|---|---|
| Present orbits | [CelesTrak](https://celestrak.org/NORAD/elements/) |
| Past orbits | [SatChecker](https://satchecker.cps.iau.org/), IAU CPS |
| Solar wind before it reaches the Earth, and the position of the spacecraft that measure it | NOAA SWPC, [RTSW](https://services.swpc.noaa.gov/json/rtsw/) |
| Storm scales, Kp index, bulletins, 45-day and solar-cycle forecasts | [NOAA SWPC](https://services.swpc.noaa.gov/) |
| Solar wind of the last week and its forecast with WSA-ENLIL | [NOAA SWPC](https://www.swpc.noaa.gov/products/wsa-enlil-solar-wind-prediction) |
| Picture of the Sun | Courtesy of [NASA/SDO](https://sdo.gsfc.nasa.gov/) and the AIA, EVE, and HMI science teams, or [NOAA GOES SUVI](https://www.swpc.noaa.gov/products/goes-solar-ultraviolet-imager-suvi) |
| Observed F10.7 and Ap | [GFZ Potsdam](https://kp.gfz.de/en/data) |

## Known limitations

- **Mean altitude and height right now are different things.** The mean altitude comes from how many laps a day a satellite makes. The height of the moment comes from SGP4 over the real shape of the Earth and changes along each lap.
- **Positions.** The globe moves the satellites every second and the overview every ten. Neither places a satellite whose last public orbit is more than a week old, or whose orbit has gone tens of kilometres off its own height, which happens just before a re-entry.
- **Manoeuvres.** Only changes that show in the public orbits can be found. Against the logs that some operators publish, 87% of the altitude changes that we list are real, and we see a bit less than half of the ones that they made.
- **Elongated or high orbits.** There is no drag forecast for them, and the page says so.
- **Satellites with six-digit numbers.** Present orbits are read as TLE, a format that cannot hold them. They need the OMM format instead.

---

## Setup Instructions

### Prerequisites

- Node.js ≥ 20
- npm ≥ 10

### Install

```bash
cd heliosat-live
npm ci
```

### Run (development)

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Authenticated administrators can open `/console`. LEO research setup, official data ingestion and exact reproduction commands are documented in [`docs/LEO_REPRODUCIBILITY.md`](docs/LEO_REPRODUCIBILITY.md); scientific boundaries and licensing are in [`docs/LEO_DENSITY_DRAG_METHODOLOGY.md`](docs/LEO_DENSITY_DRAG_METHODOLOGY.md) and [`docs/LEO_DATA_SOURCES_AND_LICENSES.md`](docs/LEO_DATA_SOURCES_AND_LICENSES.md). The staged 2021–2025 evidence and delivery audit are recorded in [`docs/LEO_MULTIYEAR_MODEL_CARD.md`](docs/LEO_MULTIYEAR_MODEL_CARD.md) and [`docs/LEO_MULTIYEAR_IMPLEMENTATION_REPORT.md`](docs/LEO_MULTIYEAR_IMPLEMENTATION_REPORT.md).

### Build (production)

```bash
npm run build
npm start
```

### Environment

The public views need no keys, only access to the sources above. Signing in needs the Supabase values listed in [`.env.example`](.env.example), and the public API and the scheduled forecast need the server-side ones.

### Checks

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

`npm test` needs Node 22.18 or newer. It covers the services and the drag model, without Python.

---

## Structure

```
src/
├── app/
│   ├── page.tsx                 # Reads space weather on the server and opens Mission Control
│   ├── mission.css              # Styles of the public views
│   └── api/                     # Routes listed above, public API v1, console and playground
├── components/
│   ├── mission/                 # One file per view (Overview, Fleet, SpaceWeather, OrbitHistory) and their parts
│   ├── drag-forecast*.tsx       # The drag forecast: form, results and charts
│   ├── chart-kit.tsx            # Axes, legends and tooltips shared by all the charts
│   ├── globe/                   # The globe and its density layer
│   ├── layout/                  # Top bar and state of the data sources
│   └── console/, playground/    # Internal tools
├── contexts/                    # The list of satellites and its alerts
├── lib/
│   ├── orbit-history.ts         # Daily orbits and manoeuvres from the public archive
│   ├── drag-model.ts            # The density table and the drag of an orbit
│   ├── drag-forecast.ts         # Measures the drag of a satellite and looks ahead
│   ├── drag-source.ts           # Which drag to use when it cannot be measured
│   ├── satellite-summary.ts     # What a satellite is doing, in a few figures
│   ├── drag-ahead.ts            # What storms and the solar cycle do to drag at a fixed altitude
│   ├── drag-tracks.ts           # The rows of the chart that goes from the Sun to drag
│   ├── space-weather-feed.ts    # Reads the feeds of the solar wind
│   └── *-words.ts               # The sentences that the pages show, apart so that they can be tested
└── services/                    # NOAA, CelesTrak, SGP4 and research pipelines
```

---

## License

Internal research prototype. Not for operational use.
