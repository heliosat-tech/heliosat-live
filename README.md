# HelioSat

A public website about what atmospheric drag does to a satellite. For any satellite in the public catalogue it tells how high it flies, how much altitude it is losing, when it would fall and what it costs to stay up, next to the space weather that drives all of it. The figures are research estimates. Check them against operator data before making operational decisions.

| View | What it answers |
|---|---|
| `/` | What is happening to one satellite, what drag will do to it in the coming weeks, what it has done lately and whether there is a storm. Without a list of satellites it shows the ISS as an example. At the bottom, a film of ten minutes, with optional subtitles, explains the model behind the figures. |
| `/?view=satellites` | The satellites that the user follows, with what each one is doing, its altitude, what drag takes and when it would fall. Also where they are on the globe, a layer with the density of the air (250 to 800 km) and space-weather alerts. |
| `/?view=forecast&sat=25544` | The drag forecast of a satellite in orbit, or of one in design: altitude loss, time left in orbit, the delta-v or propellant to hold its altitude, the five-year rule, other altitudes and a storm like the one of May 2024. |
| `/?view=weather` | Whether there is a storm and what comes next, beside the Sun as it looks now. Then the way of a storm in one drawing, from the Sun to a satellite, with the readings of each step now, on a calm day and in a storm like the one of May 2024. After that, what it does to the drag of any satellite over days, weeks and years, what it costs each one in the list and the NOAA bulletins. |
| `/?view=analysis&sat=25544` | The altitude of a satellite in every public orbit, as close as one wants to look, on the same dates as its manoeuvres, the strong solar storms and the F10.7 solar flux. Next to it, its manoeuvres one by one, and below, how its drag follows the Sun. |

The list of satellites, the alerts and a few settings are kept in the browser, and in the account of whoever signs in ([how](#accounts)). Administrators can open `/console`, which keeps its own LEO research module. The public views use no private mission archives.

## Where the drag of a satellite comes from

Every satellite below 1,500 km in a near-circular orbit gets a forecast. [`drag-source.ts`](src/lib/drag-source.ts) takes the first of these that is available and says which one it used:

1. The drag measured on its own public orbits, between boosts or in the last weeks when it is coming down on its own.
2. For a Starlink that never stops thrusting, what others of its generation lost at the same height once they stopped.
3. For any other satellite, the usual value of a random sample. The ranges of the forecast grow to cover how far it can be off. The list of satellites marks these figures as those of a typical satellite. It also happens with any other satellite while the archive of past orbits does not answer.

The user can always enter the mass and the frontal area instead. The forecast then follows the density table with NOAA's 45-day outlook, and beyond that with the Sun of each of the last six solar cycles.

## From the Sun to drag

The space-weather view keeps a satellite at its present altitude, so that whatever changes in its drag is up to the Sun. [`drag-ahead.ts`](src/lib/drag-ahead.ts) works it out with the same density table over three spans:

- **Days**, with the Kp index that NOAA gives every three hours. The upper air takes hours to heat up and to cool down, so each value counts the storms of the 24 hours before it.
- **Weeks**, with the daily F10.7 and Ap of NOAA's 45-day outlook.
- **Years**, with what the Sun did from this same point in each of the last six cycles.

We compared it with 18 satellites without engines from 2010 to 2026. In ordinary storms it was right within a fifth. In the strongest ones (Ap above 100) satellites only lost about 60% of what the model says, so the extra drag is lowered by that much. When a forecast is missing, the page says that it repeats the last 27 days instead.

NOAA's scale of storms goes back to zero every three hours, until the Kp index grows again. The page does not take that for the end of a storm: it goes on if NOAA's estimate of each minute has already reached it, or if the three hours before had it and NOAA expects it to last (`stormNow` in [`space-weather-words.ts`](src/lib/space-weather-words.ts)).

## Data files of the drag forecast

They are in `public/research/drag/`. The first three are copies of the ones in the research repository (`heliosat-mvp/web/public/research/drag/`), where `research/orbit_history/drag_table.py` builds them. Copy them together and run the tests, which compare them with reference values.

| File | Contents |
|---|---|
| `model.json` | NRLMSIS 2.0 density averaged over an orbit, with its correction for a quiet Sun |
| `solar.json` | Past solar and geomagnetic activity, and how forecasts made on past dates turned out |
| `satellites.json` | Names, masses and sizes from GCAT (J. McDowell, CC BY 4.0) |
| `usual.json` | The model of each Starlink, the drag of each generation by height, and the usual drag of other satellites. Built here with [`scripts/usual-drag.mjs`](scripts/usual-drag.mjs), whose header says how to run it. The orbits it needs stay in the research repository, under `research/data/orbit_history/` (`tle/` and `random_sample/`), because public orbits must not be passed on. |
| `storms.json` | The days with a strong geomagnetic storm (G3 or more) since 1957, from the Kp index of GFZ Potsdam (CC BY 4.0). Built here with [`scripts/storm-days.mjs`](scripts/storm-days.mjs). The page adds those of the last 400 days, so once a year is enough. |

The drawing of the way of a storm has four small pictures of its own. Those of the Earth come from the maps of the overview, with [`scripts/earth-pictures.mjs`](scripts/earth-pictures.mjs), and those of the Sun from the archive of NASA's SDO, with [`scripts/sun-pictures.mjs`](scripts/sun-pictures.mjs).

The film at the bottom of the overview is in `public/video/`, with its captions and chapters. It is made with code, and [`scripts/model-video/`](scripts/model-video/README.md) tells how to change it and make it again.

**Licence of the density model.** NRL allows the use of NRLMSIS 2.x for academic, non-commercial purposes only, and `model.json` comes from it. A commercial use needs their written consent or another model. It is still an open item of the [deployment checklist](docs/LEO_PUBLIC_DEPLOYMENT_CHECKLIST.md). The density layer of the globe uses [NRLMSISE-00](src/lib/density-model-source/README.md) instead.

## Endpoints

| Route | What it returns |
|---|---|
| `/api/satellite-summary?id=25544` | What a satellite is doing and what drag does to it, in about 5 kB. The fleet and the overview use it. If the archive of past orbits fails, it answers from the present orbit alone. |
| `/api/orbit-history?id=25544` | Its public orbits, one per day, and the manoeuvres found in them. Each server process keeps them for six hours. If a refresh fails, a copy of up to seven days is marked as stale. |
| `/api/tle?ids=25544,41335` | The present orbit of up to 60 satellites. CelesTrak is asked at most every two hours for each one. |
| `/api/solar-outlook` | Observed solar activity, the strong storms of the last 400 days and the NOAA forecasts. Each source fails on its own. |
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
| Observed F10.7, Ap and Kp | [GFZ Potsdam](https://kp.gfz.de/en/data), CC BY 4.0 |
| Solar wind in the storm of May 2024 | [OMNI](https://omniweb.gsfc.nasa.gov/), NASA |

## Accounts

Accounts are optional and use Supabase, with an email address and a password. An account keeps the list of satellites, the chosen one, the alerts, the time zone of the clock, the last drag forecast and the mission in design, all in one row of [`dashboard_watchlists`](supabase/dashboard-watchlists.sql) that only its owner can read or write.

The browser always has its own copy, so the page works without an account and without a connection. Next to it, it notes what the account had the last time that both agreed. That is how it can tell what is still to be saved from what was changed on another device, and [`account-sync.ts`](src/lib/account-sync.ts) joins both: what either side added stays, what either side removed goes. A change is saved less than half a second after it is made, and only over the version that the browser knows. If another device has written in the meantime, it reads that first. If there is no answer it tries again, and the button of the profile says so.

After signing out the list stays in that browser, and whatever changes there joins the account on signing in again. Another account that signs in on the same browser never gets it.

The links of the emails lead to [`/auth/callback`](src/app/auth/callback/route.ts). They only sign in the browser that asked for them. In any other one, the address is confirmed all the same and the page asks to sign in. Supabase needs the address of the site as *Site URL* and `…/auth/callback` among the *Redirect URLs*.

## The private tab

The site can have one more tab, "Private", with a lock. It only exists where the server has a password for it and something to show, so the public site does not have it. What it shows comes from the folder `private/study/`. Git ignores it and the deployments leave it out, so neither the film nor its texts are in this repository.

`node scripts/private-password.mjs` asks for the password and keeps a salted hash of it in `.env.local`, never the password itself. Whoever enters it gets a signed cookie that lasts twelve hours, and the server only gives the film, its subtitles and its texts to whoever brings that cookie. After five wrong tries one has to wait, and each new one doubles the wait. All of it is in [`private-gate.ts`](src/lib/private-gate.ts).

## Known limitations

- **Mean altitude and height right now are different things.** The mean altitude comes from how many laps a day a satellite makes. The height of the moment comes from SGP4 over the real shape of the Earth and changes along each lap. When it changes by more than 200 km, the list gives the lowest and the highest point, because most of the drag comes from the lowest part.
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
├── lib/
│   ├── fleet.ts                 # What the user keeps, and how two copies of it are joined
│   ├── use-fleet.ts             # The copy of this browser, which every view shares
│   ├── account-sync.ts          # Keeps it the same as the one of the account
│   ├── use-account.ts           # Who is signed in, and whether everything is saved
│   ├── orbit-history.ts         # Daily orbits and manoeuvres from the public archive
│   ├── orbit-record.ts          # What the chart of that history shows in any stretch of time
│   ├── private-gate.ts          # The password and the cookie of the private tab
│   ├── drag-model.ts            # The density table and the drag of an orbit
│   ├── drag-forecast.ts         # Measures the drag of a satellite and looks ahead
│   ├── drag-source.ts           # Which drag to use when it cannot be measured
│   ├── satellite-summary.ts     # What a satellite is doing, in a few figures
│   ├── drag-ahead.ts            # What storms and the solar cycle do to drag at a fixed altitude
│   ├── drag-tracks.ts           # The rows of the chart that goes from the Sun to drag
│   ├── storm-path.ts            # The words and the shapes of the drawing of the way of a storm
│   ├── space-weather-feed.ts    # Reads the feeds of the solar wind
│   └── *-words.ts               # The sentences that the pages show, apart so that they can be tested
└── services/                    # NOAA, CelesTrak, SGP4 and research pipelines
```

---

## License

Internal research prototype. Not for operational use.
