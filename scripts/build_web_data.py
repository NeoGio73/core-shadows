"""Build the data files the browser globe reads, from CHAOS-8.7.

Run from the repository root:
    python scripts/build_web_data.py

Writes
    docs/data/core_field.json   Gauss coefficients to degree 13, every quarter year 1999.0-2026.5
    docs/data/pole_track.json   north and south dip pole positions, same times
    data/pole_track_chaos.csv  the same pole track as a table, with speeds
and prints a comparison with the IGRF-14 pole track in data/pole_track.csv.

The browser evaluates the field itself from the coefficients, so the files stay small.
CHAOS-8.7 core field model (C. C. Finlay et al., DTU Space), CC BY 4.0.
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd

from geofield import SHCModel, dip_pole, great_circle_km

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "data"
OUT.mkdir(parents=True, exist_ok=True)

NMAX = 13          # degrees above ~13 at the core surface are swamped by the crust's field
STEP = 0.25        # years
T0, T1 = 1999.0, 2026.5

model = SHCModel(ROOT / "data" / "raw" / "CHAOS-8.7_core.shc")
times = np.round(np.arange(T0, T1 + 1e-9, STEP), 2)

coeffs, north, south = [], [], []
for t in times:
    g, h = model.at(t, NMAX)
    row = []
    for n in range(1, NMAX + 1):
        row.append(round(float(g[n, 0]), 1))
        for m in range(1, n + 1):
            row += [round(float(g[n, m]), 1), round(float(h[n, m]), 1)]
    coeffs.append(row)
    north.append(dip_pole(g, h, north=True))
    south.append(dip_pole(g, h, north=False))

(OUT / "core_field.json").write_text(json.dumps({
    "model": "CHAOS-8.7 core field (DTU Space), CC BY 4.0",
    "nmax": NMAX,
    "order": "per time: for n = 1..nmax: g(n,0), then g(n,m), h(n,m) for m = 1..n; nT at r = 6371.2 km",
    "reference_radius_km": 6371.2,
    "core_radius_km": 3485.0,
    "times": times.tolist(),
    "coeffs": coeffs,
}, separators=(",", ":")))

track = pd.DataFrame({"year": times,
                      "north_lat": [p[0] for p in north], "north_lon": [p[1] for p in north],
                      "south_lat": [p[0] for p in south], "south_lon": [p[1] for p in south]})
step_km = great_circle_km(track.north_lat.values[:-1], track.north_lon.values[:-1],
                          track.north_lat.values[1:], track.north_lon.values[1:])
track["north_speed_km_per_yr"] = np.r_[np.nan, step_km / STEP]
step_km = great_circle_km(track.south_lat.values[:-1], track.south_lon.values[:-1],
                          track.south_lat.values[1:], track.south_lon.values[1:])
track["south_speed_km_per_yr"] = np.r_[np.nan, step_km / STEP]
track.round(4).to_csv(ROOT / "data" / "pole_track_chaos.csv", index=False)
(OUT / "pole_track.json").write_text(json.dumps({
    "model": "CHAOS-8.7, dip poles on a geocentric sphere, degree 13",
    "times": times.tolist(),
    "north": [[round(a, 3), round(b, 3)] for a, b in north],
    "south": [[round(a, 3), round(b, 3)] for a, b in south],
}, separators=(",", ":")))

# compare with the IGRF-14 track from data_check.py
igrf = pd.read_csv(ROOT / "data" / "pole_track.csv").set_index("year")
ch = track.set_index("year")
print("year  CHAOS (lat, lon)      IGRF-14 (lat, lon)    apart (km)  CHAOS speed (km/yr)")
for y in (2000, 2005, 2010, 2015, 2020, 2025, 2026):
    a, b = ch.loc[float(y)], igrf.loc[y]
    gap = great_circle_km(a.north_lat, a.north_lon, b.lat_N, b.lon_E)
    print(f"{y}  ({a.north_lat:6.2f}, {a.north_lon:7.2f})  ({b.lat_N:6.2f}, {b.lon_E:7.2f})  {gap:8.1f}   {a.north_speed_km_per_yr:6.1f}")
peak = track.loc[track.north_speed_km_per_yr.idxmax()]
print(f"peak north speed: {peak.north_speed_km_per_yr:.1f} km/yr at {peak.year:.2f}")
for f in ("core_field.json", "pole_track.json"):
    print(f, round((OUT / f).stat().st_size / 1024, 1), "KB")

# ---------------------------------------------------------------- published 2025 forecasts, for Module 1's reveal
# IGRF-13 (released 2019): its 2025 coefficients are the 2020 model plus five years of predicted change.
# WMM2020 (released Dec 2019): 2020 coefficients plus five years of its secular variation.
# Both evaluated exactly like the CHAOS poles (geocentric sphere), so the comparison is like for like.
import ppigrf, pygeomag  # noqa: E402  (only needed for this part)

igrf13 = SHCModel(Path(ppigrf.__file__).with_name("IGRF13.shc"))
g13, h13 = igrf13.at(2025.0, 13)

wmm = Path(pygeomag.__file__).parent / "wmm" / "WMM_2020.COF"
gw = np.zeros((13, 13)); hw = np.zeros((13, 13))
for line in wmm.read_text().splitlines()[1:]:
    p = line.split()
    if len(p) < 6 or not p[0].isdigit():
        continue
    n, m = int(p[0]), int(p[1])
    gw[n, m] = float(p[2]) + 5 * float(p[4])
    hw[n, m] = float(p[3]) + 5 * float(p[5])

actual = dict(zip(times.tolist(), north))
fc = {
    "start": {"label": "North dip pole, 2020.0 (CHAOS-8.7)", "pos": actual[2020.0]},
    "actual": {"label": "North dip pole, 2025.0 (CHAOS-8.7)", "pos": actual[2025.0]},
    "forecasts": [
        {"label": "IGRF-13 forecast (made 2019)", "pos": dip_pole(g13, h13)},
        {"label": "World Magnetic Model 2020 forecast (made 2019)", "pos": dip_pole(gw, hw)},
    ],
}
for f in fc["forecasts"]:
    f["pos"] = [round(f["pos"][0], 3), round(f["pos"][1], 3)]
    f["km_from_actual"] = round(float(great_circle_km(*f["pos"], *fc["actual"]["pos"])), 1)
for k in ("start", "actual"):
    fc[k]["pos"] = [round(fc[k]["pos"][0], 3), round(fc[k]["pos"][1], 3)]
(OUT / "forecasts.json").write_text(json.dumps(fc, indent=1))
print("2020 -> 2025 actual distance:", round(float(great_circle_km(*fc["start"]["pos"], *fc["actual"]["pos"])), 1), "km")
for f in fc["forecasts"]:
    print(f["label"], f["pos"], f["km_from_actual"], "km from actual 2025")
