"""Build the South Atlantic Anomaly track for Module 2, from CHAOS-8.7.

Run from the repository root:
    python scripts/build_saa_data.py

Writes docs/data/saa_track.json and data/saa_track_chaos.csv, every quarter year 1999.0-2026.5:
    the lowest surface field strength and where it is (the centre of the weak spot),
    the share of Earth's surface where the field is below 32 microtesla,
    and the share of the southern half of the core surface where the radial field is reversed
    (pointing into the core, the opposite of the dipole's sense there).

Same model, degree and sphere as the globe (geocentric, r = 6371.2 km at the surface, 3485 km at the core).
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd

from geofield import SHCModel, legendre, field

ROOT = Path(__file__).resolve().parents[1]
A, RC, NMAX = 6371.2, 3485.0, 13
THRESH_UT = 32.0

model = SHCModel(ROOT / "data" / "raw" / "CHAOS-8.7_core.shc")
times = np.round(np.arange(1999.0, 2026.5 + 1e-9, 0.25), 2)

# 0.5 degree cell centres; Legendre functions per latitude, cos/sin(m*lon) per longitude
lat = np.arange(-89.75, 90, 0.5)
lon = np.arange(-179.75, 180, 0.5)
th = np.radians(90 - lat)
d = 1e-6
P = legendre(th, NMAX)                                            # (n, m, lat)
dP = (legendre(th + d, NMAX) - legendre(th - d, NMAX)) / (2 * d)
ph = np.radians(lon)
C = np.array([np.cos(m * ph) for m in range(NMAX + 1)])           # (m, lon)
S = np.array([np.sin(m * ph) for m in range(NMAX + 1)])
w = np.cos(np.radians(lat))[:, None] * np.ones((1, lon.size))     # area weights
south = lat < 0


def grids(g, h):
    """Surface |B| and core-surface Br on the grid, in microtesla."""
    out = {}
    for name, r in (("surface", A), ("core", RC)):
        ar = np.zeros((NMAX + 1, lat.size)); br = np.zeros_like(ar)
        at = np.zeros_like(ar); bt = np.zeros_like(ar); ap = np.zeros_like(ar); bp = np.zeros_like(ar)
        for n in range(1, NMAX + 1):
            k = (A / r) ** (n + 2)
            for m in range(n + 1):
                ar[m] += (n + 1) * k * g[n, m] * P[n, m]; br[m] += (n + 1) * k * h[n, m] * P[n, m]
                at[m] -= k * g[n, m] * dP[n, m];         bt[m] -= k * h[n, m] * dP[n, m]
                ap[m] += k * m * g[n, m] * P[n, m];      bp[m] += k * m * h[n, m] * P[n, m]
        Br = ar.T @ C + br.T @ S
        if name == "core":
            out[name] = Br / 1000
        else:
            Bt = at.T @ C + bt.T @ S
            Bp = (ap.T @ S - bp.T @ C) / np.sin(th)[:, None]
            out[name] = np.sqrt(Br ** 2 + Bt ** 2 + Bp ** 2) / 1000
    return out


rows = []
for t in times:
    g, h = model.at(t, NMAX)
    G = grids(g, h)
    F, Br = G["surface"], G["core"]
    i = np.unravel_index(np.argmin(F), F.shape)
    # refine the minimum on a 0.02 degree patch around the grid minimum
    la, lo = np.meshgrid(np.arange(lat[i[0]] - 0.6, lat[i[0]] + 0.6, 0.02),
                         np.arange(lon[i[1]] - 0.6, lon[i[1]] + 0.6, 0.02), indexing="ij")
    br_, bt_, bp_ = field(g, h, A, la, lo)
    f_ = np.sqrt(br_ ** 2 + bt_ ** 2 + bp_ ** 2) / 1000
    j = np.unravel_index(np.argmin(f_), f_.shape)
    rows.append({
        "year": float(t),
        "min_lat": round(float(la[j]), 3), "min_lon": round(float(lo[j]), 3),
        "min_uT": round(float(f_[j]), 3),
        "weak_area_pct": round(float(100 * (w * (F < THRESH_UT)).sum() / w.sum()), 3),
        "reversed_south_core_pct": round(float(100 * (w * (Br < 0) * south[:, None]).sum()
                                               / (w * south[:, None]).sum()), 3),
    })

df = pd.DataFrame(rows)
df.to_csv(ROOT / "data" / "saa_track_chaos.csv", index=False)
(ROOT / "docs" / "data" / "saa_track.json").write_text(json.dumps({
    "model": "CHAOS-8.7 core field, degree 13, geocentric sphere",
    "threshold_uT": THRESH_UT,
    "earth_area_km2": round(4 * np.pi * A ** 2),
    "times": df.year.tolist(),
    "min": df[["min_lat", "min_lon", "min_uT"]].values.tolist(),
    "weak_area_pct": df.weak_area_pct.tolist(),
    "reversed_south_core_pct": df.reversed_south_core_pct.tolist(),
}, separators=(",", ":")))
print(df[df.year.isin([1999.0, 2005.0, 2010.0, 2015.0, 2020.0, 2025.0, 2026.5])].to_string(index=False))
a = df.set_index("year")
area = 4 * np.pi * A ** 2
print("weak area change 1999 -> 2025:", round((a.weak_area_pct[2025.0] - a.weak_area_pct[1999.0]) / 100 * area / 1e6, 2), "million km2")
print("centre moved west by", round(a.min_lon[1999.0] - a.min_lon[2025.0], 2), "deg of longitude;",
      round((a.min_lon[1999.0] - a.min_lon[2025.0]) / 26, 3), "deg/yr")
