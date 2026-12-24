# HelioSat Mission Control

A satellite workspace for space weather, orbital tracking and drag planning. Observations, SGP4 positions, inferred events and research scenarios have different sources and time horizons. Use the estimates for exploration and validate them with operator data before making operational decisions.

| View | Purpose |
|---|---|
| `/` | Current orbit, observed storm scale, L1 readings, estimated altitude loss and recent orbital events. An empty watchlist shows the ISS as a reference without saving it. |
| `/?view=satellites` | Manage tracked satellites, edit instrument thresholds and explore the Earth and Sun–Earth views. Density adds a model layer between 250 and 800 km. |
| `/?view=forecast&sat=25544` | Inspect an in-orbit satellite. The 45-day drag estimate excludes future boosts. Switch to In design to compare altitudes, fuel budgets, re-entry and a May 2024 storm scenario. Plans stay in browser storage. Copy link includes the numerical settings. |
| `/?view=weather` | Inspect L1 measurements, expected arrivals, G3+ browser notifications and NOAA alerts. The live feed is checked every minute while Mission Control is open. |
| `/?view=analysis` | Explore daily mean altitudes and inferred events, model checks and source diagnostics. Mean altitudes and instantaneous SGP4 heights use different reference surfaces. |

The authenticated Internal Console retains its separate versioned LEO research module. The public views use no private mission archives.

## Research integration

The standalone model in `src/lib/` follows HelioSat research revision `84170c1`. Its three browser inputs in `public/research/drag/` contain a reduced density model, historical solar indices and a satellite catalogue. Refresh them together with their numerical reference tests. Keep raw research files and account records separate.

- `/api/orbit-history?id=25544` validates a numeric NORAD ID and reduces public SatChecker elements to daily orbits and inferred events. Requests share a six-hour memory cache per server process. An older copy up to seven days old is marked stale if refresh fails. An orbit more than 30 days old cannot start a forecast.
- `/api/solar-outlook` combines observed GFZ indices with NOAA SWPC 45-day and cycle forecasts. Missing daily inputs are interpolated in the model. Where the forecast is unavailable the last solar rotation repeats. Long-term scenarios replay six past cycles. The uncertainty band describes retrospective errors.
- `/api/density` estimates neutral mass density from GFZ indices every 15 minutes using [NRLMSISE-00](src/lib/density-model-source/README.md). This is separate from the drag planner's orbit-averaged NRLMSIS 2.0 table. The layer is unavailable if inputs do not meet the model's coverage requirements.
- Run `npm test` with Node 22.18+ for the TypeScript service suite and the Python-independent numerical checks. Then run `npm run typecheck` and `npm run build`.

## Data Sources

| Panel | Source | Endpoint |
|---|---|---|
| L1 Solar Wind — Magnetometer | NOAA SWPC RTSW | `https://services.swpc.noaa.gov/json/rtsw/rtsw_mag_1m.json` |
| L1 Solar Wind — Plasma | NOAA SWPC RTSW | `https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json` |
| L1 spacecraft ephemerides | NOAA SWPC RTSW | `https://services.swpc.noaa.gov/json/rtsw/rtsw_ephemerides_1h.json` |
| NOAA Alerts | NOAA SWPC | `https://services.swpc.noaa.gov/products/alerts.json` |
| Satellite TLE Catalog | CelesTrak | `https://celestrak.org/NORAD/elements/gp.php?GROUP=STATIONS&FORMAT=TLE` |

---

## What Is Directly Fetched

The following values are **parsed directly from API responses** with no transformation beyond unit-preserving field extraction:

- **Magnetometer**: `time_tag`, `bx_gsm`, `by_gsm`, `bz_gsm`, `lon_gsm`, `lat_gsm`, `bt`
- **Plasma**: `time_tag`, `density`, `speed`, `temperature`
- **Alerts**: `product_id`, `issue_datetime`, `message`
- **TLE catalog**: satellite name, TLE Line 1, TLE Line 2 (validated format only)

---

## What Is Computed from Real TLE via SGP4

The following values are **derived by propagating real TLEs** using the `satellite.js` SGP4 implementation. No fictional positions, altitudes, or velocities are generated:

- **Latitude / Longitude**: ECI → Geodetic conversion via `satellite.eciToGeodetic` at current UTC
- **Altitude (km)**: Geodetic height from SGP4 propagation result
- **Velocity (km/s)**: Euclidean magnitude of ECI velocity vector `√(vx² + vy² + vz²)`
- **Inclination (deg)**: Extracted directly from the `satrec.inclo` field (radians → degrees), not inferred
- **Orbit path**: 100-point forward-propagation trace from the TLE, one minute per step

If SGP4 propagation fails for a satellite (e.g., TLE is too old or degenerate), all availability flags are set to `false` and no value is displayed.

---

## Known Limitations

- **Live refresh boundaries**: The 3D globe propagates satellite positions every second. The overview samples every ten seconds and hides positions from elements over seven days old. The dashboard requests new server observations every five minutes while visible.
- **SGP4 accuracy**: SGP4 is the standard orbital model for NORAD TLEs. It is accurate for low-to-medium Earth orbit over short time spans. It does not account for atmospheric drag beyond the TLE epoch or high-precision manoeuvre modelling.
- **Inclination extraction**: `inclinationDeg` is taken from `satrec.inclo` (stored in radians by `satellite.js`), which is the direct TLE field — not computed from the propagated position.
- **L1 Monitor Marker**: The L1 position shown in the 3D view remains a **conceptual indicator** at a fixed Sun-facing point; that visual marker does not consume the measured RTSW spacecraft ephemeris used by the propagation pipeline.
- **Solar wind and B-field vectors**: These are rendered in the 3D scene only when real NOAA data is available. Direction and magnitude are qualitative visual aids — they are not precision-scaled physical vectors.
- **CelesTrak groups**: `stations` is fetched by default; `weather`, `starlink`, and `active` can be selected from the satellite configuration UI. The current TLE path cannot represent newly cataloged six-digit objects, so an OMM migration is still required for complete future catalog coverage.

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

No API keys required. All data sources are public NOAA SWPC and CelesTrak endpoints. Internet access is required at runtime.

---

## Architecture

```
src/
├── app/
│   └── page.tsx                   # Server component — parallel data fetch entry point
├── services/
│   ├── noaaSolarWindService.ts    # Magnetometer + plasma fetch and parse
│   ├── noaaAlertsService.ts       # Space weather alerts fetch and parse
│   ├── celestrakService.ts        # TLE group fetch and format validation
│   ├── satellitePropagationService.ts  # SGP4 via satellite.js
│   └── dataAvailability.ts        # Boolean readiness checks (no scoring)
├── components/
│   ├── layout/                    # AppShell, TopStatusBar
│   ├── panels/                    # SolarWindPanel, AlertsPanel, SelectedSatellitePanel,
│   │                              #   DataReadinessPanel, ForecastModulePanel
│   ├── earth/                     # EarthScene3D, SatelliteMarker, OrbitPath,
│   │                              #   L1MonitorMarker, SolarWindVector
│   └── ui/                        # GlassCard, DataField, SourceStatusBadge
└── contexts/
    └── SatelliteSelectionContext.tsx  # Shared selected satellite state
```

---

## License

Internal research prototype. Not for operational use.
