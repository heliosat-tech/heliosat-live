"""Real data for every scene of the video, taken from the research repository. Nothing is written there.

    PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=<lab>/research/.venv/lib/python3.12/site-packages \
        python3 data.py <lab> work/data.json

It reads the results of the report (tfm/figuras/cifras.json and research/outputs/), the operator logs and the orbits
of Sentinel-3A, and works out with NRLMSIS 2.0 what no file keeps: the density at the 48 points of a day and at every
height. It also checks the numbers that the narrator says, and stops if one of them does not match.
"""

import datetime as dt
import json
import math
import subprocess
import sys
from pathlib import Path

import numpy as np

LAB, OUT = Path(sys.argv[1]), Path(sys.argv[2])
sys.path[:0] = [str(LAB / "research" / "orbit_history"), str(LAB / "tfm" / "figuras")]
import drag_model as dm  # noqa: E402
from generar_figuras import global_density  # noqa: E402

S3A = 41335
figures = json.loads((LAB / "tfm/figuras/cifras.json").read_text())
model = json.loads((LAB / "research/outputs/orbit_history_drag_model.json").read_text())
budget = json.loads((LAB / "research/outputs/orbit_history_fuel_budget.json").read_text())
context = json.loads((LAB / "web/public/research/orbit-history/context.json").read_text())
index = dm.indices()
EPOCH = dt.date(1970, 1, 1)
r = lambda v, n=4: None if v is None else float(f"{v:.{n}g}")
out = {}

# ---------- The Sun: monthly F10.7 since 1954
months = {}
for day, (flux, _, _) in index.items():
    date = EPOCH + dt.timedelta(days=day - 1)  # the index of a day holds the flux of the day before
    if date.year >= 1954:
        months.setdefault((date.year, date.month), []).append(flux)
out["f107"] = [[round(y + (m - 0.5) / 12, 3), round(float(np.mean(v)), 1)] for (y, m), v in sorted(months.items()) if len(v) >= 15]

# ---------- The air: mean density at each height with a quiet and an active Sun
heights = list(range(120, 1001, 20))
out["air"] = {
    "km": heights,
    "quiet": [r(global_density(h, 70.0)) for h in heights],
    "active": [r(global_density(h, 190.0)) for h in heights],
    "ratio": {k: r(v["ratio"], 4) for k, v in figures["densidad"].items()},
}

# ---------- Sentinel-3A: altitude of every day, burns of the operator and the stretches between them
rows = [e for e in dm.elements(S3A) if e[0] in index]
burns = context["logs"][str(S3A)]["manoeuvres"]
burn_days = np.sort(np.array([b["s"] / 86400 for b in burns]))
altitude, density, x = dm.model(rows, index)
epochs = np.array([e[6] for e in rows])
number = dm.stretch_numbers(epochs, altitude, burn_days, (), True)
keep = (epochs >= (dt.date(2017, 1, 1) - EPOCH).days) & (epochs < (dt.date(2026, 1, 1) - EPOCH).days)
out["s3a"] = {
    "days": [
        [round(float(t), 2), round(float(a) - 800000, 1), round(float(v), 2), int(k)]
        for t, a, v, k in zip(epochs[keep], altitude[keep], x[keep], number[keep])
    ],
    "burns": [[round(b["s"] / 86400, 2), b["k"], round(b["a"] * 1000, 2)] for b in burns],
    "years": [{k: (v if isinstance(v, int) else r(v, 5)) for k, v in y.items()} for y in figures["modelo"]["sentinel3a"]["por_anio"]],
    "b_fit": figures["modelo"]["sentinel3a"]["B_ajuste"],
    "months": [
        [
            round(int(m["month"][:4]) + (int(m["month"][5:7]) - 0.5) / 12, 3),
            r(-m["measured_m_day"]),
            r(figures["modelo"]["sentinel3a"]["B_ajuste"] * m["x_m_day_per_m2_kg"]),
        ]
        for m in next(s for s in model["satellites"] if s["id"] == S3A)["months"]
    ],
}


# ---------- The 48 points of one day: where they are and how much air there is
def one_day(date):
    row = next(e for e in rows if e[0] == (date - EPOCH).days)
    d, n, e, inc, node, perigee, _ = row
    a, _, rho, _ = dm.along_orbit([row], index)
    frac = (np.arange(48) + 0.5) / 48
    mean = n * frac * 86400
    u = perigee + mean + 2 * e * np.sin(mean)  # argument of latitude; the orbit is almost circular
    pos = np.stack(
        [
            np.cos(node) * np.cos(u) - np.sin(node) * np.sin(u) * np.cos(inc),
            np.sin(node) * np.cos(u) + np.cos(node) * np.sin(u) * np.cos(inc),
            np.sin(u) * np.sin(inc),
        ],
        axis=1,
    )
    since = d + 0.5 + 2440587.5 - 2451545.0  # rough position of the Sun, to light the right side of the Earth
    anomaly, tilt = math.radians(357.528 + 0.9856003 * since), math.radians(23.439)
    lon = math.radians(280.460 + 0.9856474 * since + 1.915 * math.sin(anomaly))
    sun = [math.cos(lon), math.cos(tilt) * math.sin(lon), math.sin(tilt) * math.sin(lon)]
    per_unit = dm.model([row], index)[2][0]
    return {
        "date": date.isoformat(),
        "f107": index[row[0]][0],
        "f81": round(index[row[0]][1], 1),
        "ap": index[row[0]][2],
        "node": node,
        "inclination": inc,
        "u": [r(v % (2 * math.pi), 5) for v in u],
        "position": [[round(float(c), 4) for c in p] for p in pos],
        "density": [r(v) for v in rho[0]],
        "sun": [round(v, 4) for v in sun],
        "a_km": float(a[0]) / 1000,
        "x": r(per_unit),
    }


def typical(year):
    """The day of the year whose X and whose contrast between the densest and the thinnest point are closest to the usual ones."""
    days = [e for e in rows if (dt.date(year, 1, 1) - EPOCH).days <= e[0] < (dt.date(year + 1, 1, 1) - EPOCH).days and e[0] in index]
    _, _, rho, _ = dm.along_orbit(days, index)
    contrast, x = rho.max(axis=1) / rho.min(axis=1), np.asarray(dm.model(days, index)[2])
    far = np.abs(np.log(contrast / np.median(contrast))) + np.abs(np.log(x / x.mean()))
    return one_day(EPOCH + dt.timedelta(days=int(days[int(np.argmin(far))][0])))


out["points"] = {"2019": typical(2019), "2024": typical(2024)}

# ---------- 144 years: what drag required and what the operators logged
apart = {(s["nombre"], s["anio"]): s["motivo"] for s in figures["actividad"]["anios_apartados"]}
no_direction = {("SPOT 2", y) for y in range(1993, 1997)}
out["agreement"] = [
    [s["nombre"], y["anio"], r(y["necesario_mm_s"]), r(y["registrado_neto_mm_s"]), bool(y["rutina"])]
    for s in figures["actividad"]["satelites"]
    for y in s["por_anio"]
    if (s["nombre"], y["anio"]) not in no_direction
]

# ---------- B of every year divided by the usual one of its satellite, and the test with years that were hidden
sats = figures["modelo"]["satelites"]
out["stability"] = [
    [name, round(s["altitud_km"]), r(s["B_mediano"]), [r(b / s["B_mediano"]) for b in s["B_por_anio"].values()]] for name, s in sats.items()
]
by_name = {s["name"]: s for s in model["satellites"]}
test = []
for name, s in sats.items():
    if "prueba" in s:
        for y in by_name[name]["years"]:
            if y["year"] >= s["prueba"]["prueba"][0]:
                test.append([name, y["year"], r(-y["measured_m_day"]), r(s["prueba"]["B"] * y["x_m_day_per_m2_kg"])])
out["test"] = test
out["errors"] = {
    "model": r(figures["modelo"]["prueba"]["modelo"]["error_abs_mediano"]),
    "last_year": r(figures["modelo"]["prueba"]["anio_anterior"]["error_abs_mediano"]),
}

# ---------- Spheres: measured fall divided by the predicted one, with nothing fitted
size = {
    "ANDE MAA": (0.48, 52.0, 290),
    "ANDE FCal": (0.44, 62.7, 275),
    "ANDE Castor": (0.48, 47.5, 305),
    "ANDE Pollux": (0.48, 27.4, 320),
    "Larets": (0.24, 23.3, 680),
    "Stella": (0.24, 48.0, 805),
    "Starlette": (0.24, 47.3, 955),
    "Ajisai": (2.15, 685.0, 1490),
}
out["spheres"] = [
    {
        "name": n,
        "d": size[n][0],
        "m": size[n][1],
        "km": size[n][2],
        "b": r(s["B_geometrico"]),
        "measured": r(s["medida_m_dia"]),
        "predicted": r(s["prevista_m_dia"]),
        "ratio": r(s["cociente"], 3),
        "years": [r(y["cociente"], 3) for y in s["por_anio"].values()],
    }
    for n, s in figures["pasivos"]["esferas"]["esferas"].items()
]

# ---------- What staying up costs, with the Sun of every year since 1954
application = figures["aplicacion"]
out["cost"] = {
    "years": [int(y) for y in application["altitudes"]["800"]["dv_anual_m_s"]],
    "f107": [round(y["f107"], 1) for y in budget["budget"]["years"]][:72],
    "cycles": [[c["cycle"], c["start"]] for c in budget["budget"]["cycles"]],
    "at": {},
}
for km, item in application["altitudes"].items():
    dv = list(item["dv_anual_m_s"].values())
    missions = [sum(dv[k : k + 7]) for k in range(len(dv) - 6)]
    out["cost"]["at"][km] = {
        "dv": [r(v) for v in dv],
        "mean": r(item["media_ciclos_completos"]),
        "missions": [r(v) for v in missions],
        "fuel": [r(1250 * (1 - math.exp(-v / (9.80665 * 220)))) for v in missions],
    }

# ---------- May 2024, day by day
storm = budget["storm"]
first = (dt.date(2024, 5, 1) - EPOCH).days
out["storm"] = {"ap": storm["ap_daily"], "f107": storm["f107_daily"], "satellites": {}}
for s in storm["satellites"]:
    if s["name"] in ("Hubble Space Telescope", "Terra", "Sentinel-3B", "Calsphere 1", "SARAL"):
        out["storm"]["satellites"][s["name"]] = {
            "km": round(s["altitude_km"]),
            "before": r(s["before_m_day"]),
            "lost": r(s["storm"]["lost_m"]),
            "calm": r(s["storm"]["model_calm_m"]),
            "daily": [
                [round(d["epoch"] - 0.5 - first + 1, 2), r(d["measured_m_day"]), r(d["model_m_day"]), r(d["model_calm_m_day"])] for d in s["daily"]
            ],
        }

# ---------- What the site takes away from the model's air when the Sun is quiet, and the eight orbits that show it
out["quiet"] = json.loads(
    subprocess.run(
        ["node", "--experimental-strip-types", "--no-warnings", Path(__file__).with_name("quiet.mjs"), LAB], capture_output=True, check=True, text=True
    ).stdout
)


# ---------- What the narrator says, against the numbers of the report
def check(what, value, low, high):
    good = low <= value <= high
    print(("ok   " if good else "WRONG"), what, "->", f"{value:.4g}")
    return good


years = {y["anio"]: y for y in figures["modelo"]["sentinel3a"]["por_anio"]}
act, s3 = figures["actividad"], figures["sentinel3a"]
need = {y["anio"]: y for s in act["satelites"] if s["nombre"] == "Sentinel-3A" for y in s["por_anio"]}
four, eight = application["altitudes"]["400"], application["altitudes"]["800"]
by_storm = {s["nombre"]: s for s in application["tormenta"]["satelites"]}
sph = {s["name"]: s["ratio"] for s in out["spheres"]}
quiet, taken = [v for _, v in out["quiet"]["orbits"]], dict(out["quiet"]["curve"])
results = [
    check("speed at 800 km, more than 7 km/s", math.sqrt(dm.MU / 7178137) / 1000, 7.0, 7.6),
    check("one lap of Sentinel-3A takes 101 minutes", 1440 / figures["modelo"]["puntos_orbita"]["vueltas_por_dia"], 100.5, 101.5),
    check("air at 800 km from F10.7 70 to 190: eleven times", figures["densidad"]["800"]["ratio"], 11, 11.5),
    check("and at 600 km, twenty", figures["densidad"]["600"]["ratio"], 19.5, 20.5),
    check("F10.7 of 2019 about 70", figures["f107"]["media_2019"], 69, 71),
    check("F10.7 of 2024 above 190", figures["f107"]["media_2024"], 190, 192),
    check("one metre costs half a millimetre per second", s3["dv_mm_s_por_metro"], 0.51, 0.53),
    check("2024: 2.88 metres a day", years[2024]["medida_m_dia"], 2.875, 2.885),
    check("1,055 metres in the year", years[2024]["medida_m_dia"] * 366, 1054.5, 1055.5),
    check("needs 548", need[2024]["necesario_mm_s"], 547.5, 548.5),
    check("the operator logged 553", need[2024]["registrado_neto_mm_s"], 552.5, 553.5),
    check("144 years of flight", len(out["agreement"]), 144, 144),
    check("119 agree", sum(a[4] for a in out["agreement"]), 119, 119),
    check("typically within ten per cent", act["desviacion_mediana_rutina"], 0.095, 0.105),
    check("2019: 0.24 metres a day", years[2019]["medida_m_dia"], 0.235, 0.245),
    check("X of 2019 is 13.5", years[2019]["x"], 13.45, 13.55),
    check("B of 2019 is 0.018", years[2019]["B_anio"], 0.0175, 0.0185),
    check("X of 2024 is 132", years[2024]["x"], 131.5, 132.5),
    check("B of 2024 is 0.022", years[2024]["B_anio"], 0.0215, 0.0225),
    check("twelve times more drag", years[2024]["medida_m_dia"] / years[2019]["medida_m_dia"], 11.5, 12.5),
    check("B only a fifth more", years[2024]["B_anio"] / years[2019]["B_anio"], 1.15, 1.25),
    check("densest point 3 to 4 times the thinnest, 2019", figures["modelo"]["puntos_orbita"]["densidad_max_entre_min"]["2019"], 2.95, 4.4),
    check("and in 2024", figures["modelo"]["puntos_orbita"]["densidad_max_entre_min"]["2024"], 2.95, 4.4),
    check("hidden years: worst 23 % low", min(years[y]["error_caida"] for y in range(2021, 2026)), -0.235, -0.225),
    check("best 6 % low", max(years[y]["error_caida"] for y in range(2021, 2026)), -0.065, -0.055),
    check("69 hidden years", len(test), 69, 69),
    check("twelve satellites", len({t[0] for t in test}), 12, 12),
    check("typical error 12 %", out["errors"]["model"], 0.115, 0.125),
    check("last year again: 27 %", out["errors"]["last_year"], 0.265, 0.275),
    check("spheres up to 1,100 km, lowest ratio", min(v for k, v in sph.items() if k != "Ajisai"), 0.70, 0.75),
    check("highest ratio", max(v for k, v in sph.items() if k != "Ajisai"), 1.25, 1.30),
    check("Ajisai 1.6 times", sph["Ajisai"], 1.55, 1.65),
    check("72 years of Sun", len(out["cost"]["years"]), 72, 72),
    check("66 launch years", len(out["cost"]["at"]["400"]["missions"]), 66, 66),
    check("a quarter of a metre per second at 800 km", eight["media_ciclos_completos"], 0.245, 0.255),
    check("46 at 400 km", four["media_ciclos_completos"], 45.5, 46.5),
    check("180 times", four["media_ciclos_completos"] / eight["media_ciclos_completos"], 175, 185),
    check("seven years at 400 km, cheapest 105", four["mision"]["minimo"], 104.5, 105.5),
    check("dearest 631", four["mision"]["maximo"], 630.5, 631.5),
    check("a quarter of its mass", four["propelente_kg"]["maximo"] / 1250, 0.245, 0.26),
    check("59 kg in the best case", four["propelente_kg"]["minimo"], 58.5, 59.5),
    check("317 kg in the worst", four["propelente_kg"]["maximo"], 316.5, 317.5),
    check("Hubble lost 309 metres in four days", by_storm["Hubble Space Telescope"]["perdido_m"], 308.5, 309.5),
    check("the storm took nine metres from Sentinel-3B", by_storm["Sentinel-3B"]["extra_m"], 8.5, 9.5),
    check("4.6 mm/s", by_storm["Sentinel-3B"]["extra_dv_mm_s"], 4.55, 4.75),
    check(
        "less than 1 % of its year",
        by_storm["Sentinel-3B"]["extra_dv_mm_s"]
        / next(y["registrado_neto_mm_s"] for s in act["satelites"] if s["nombre"] == "Sentinel-3B" for y in s["por_anio"] if y["anio"] == 2024),
        0.0,
        0.01,
    ),
    check("Hubble a hundred metres lower than expected", by_storm["Hubble Space Telescope"]["extra_m"], 95, 110),
    check("eight orbits under a very quiet Sun", len(quiet), 8, 8),
    check("where the model says three metres they lose two, lowest", min(quiet) * 3, 1.7, 2.1),
    check("and highest", max(quiet) * 3, 1.7, 2.1),
    check("the site takes away a third of the air", 1 - min(taken.values()), 0.3, 0.37),
    check("and nothing from F10.7 105 on", taken[max(taken)], 1, 1),
]
if not all(results):
    sys.exit("some number of the narration does not match the report")
OUT.write_text(json.dumps(out, separators=(",", ":")))
print(
    f"{len(results)} numbers checked; {OUT} {OUT.stat().st_size / 1000:.0f} kB; X of the two days: {out['points']['2019']['x']}, {out['points']['2024']['x']}",
    "max/min",
    *(round(max(p["density"]) / min(p["density"]), 2) for p in out["points"].values()),
)
