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
