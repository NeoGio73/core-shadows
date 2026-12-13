"""Data check for Core Shadows.

Computes, from the IGRF-14 geomagnetic field model:
  * the north magnetic dip pole's position and speed, yearly 1990-2030
  * the Canadian and Siberian flux lobes at the core-mantle boundary
  * reversed flux in the southern hemisphere at the core-mantle boundary
  * the South Atlantic Anomaly (weak field) at Earth's surface
and draws two check figures.

Run from the repository root:
    python scripts/data_check.py
Writes data/pole_track.csv, data/core_and_saa_metrics.csv and two PNGs in figures/.

Needs: numpy, pandas, matplotlib, ppigrf (>= 2.2, which bundles IGRF14.shc), basemap.
"""
from pathlib import Path

import numpy as np
import pandas as pd
import ppigrf
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from mpl_toolkits.basemap import Basemap

ROOT = Path(__file__).resolve().parents[1]
DATA, FIGS = ROOT / "data", ROOT / "figures"
DATA.mkdir(exist_ok=True)
FIGS.mkdir(exist_ok=True)

A = 6371.2   # IGRF reference radius, km
RC = 3485.0  # core-mantle boundary radius, km
NMAX = 13

# ---------------------------------------------------------------- IGRF-14 coefficients
shc = Path(ppigrf.__file__).with_name("IGRF14.shc")
lines = [l for l in shc.read_text().splitlines() if not l.startswith("#")]
EPOCHS = np.array(lines[1].split(), float)
G = np.zeros((len(EPOCHS), NMAX + 1, NMAX + 1))
H = np.zeros_like(G)
for line in lines[2:]:
    p = line.split()
    if len(p) < 3:
        continue
    n, m, v = int(p[0]), int(p[1]), np.array(p[2:], float)
    if m >= 0:
        G[:, n, m] = v
    else:
        H[:, n, -m] = v


def coeffs(t):
    """Gauss coefficients at decimal year t: straight line between IGRF's 5-year models
    (2025-2030 is IGRF-14's official forecast)."""
    i = min(np.searchsorted(EPOCHS, t, "right") - 1, len(EPOCHS) - 2)
    f = (t - EPOCHS[i]) / (EPOCHS[i + 1] - EPOCHS[i])
    return G[i] + f * (G[i + 1] - G[i]), H[i] + f * (H[i + 1] - H[i])


def nmax_at(t):
    """IGRF models before 2000 stop at degree 10."""
    return 13 if t >= 2000 else 10


def legendre(theta, n_max):
    """Schmidt semi-normalized associated Legendre functions P[n, m](cos theta)."""
    c, s = np.cos(theta), np.sin(theta)
    P = np.zeros((n_max + 1, n_max + 1) + theta.shape)
    P[0, 0] = 1.0
    for n in range(1, n_max + 1):
        P[n, n] = s if n == 1 else np.sqrt((2 * n - 1) / (2 * n)) * s * P[n - 1, n - 1]
        for m in range(n):
            prev2 = np.sqrt((n - 1) ** 2 - m ** 2) * P[n - 2, m] if n >= 2 else 0.0
            P[n, m] = ((2 * n - 1) * c * P[n - 1, m] - prev2) / np.sqrt(n * n - m * m)
    return P


def field(t, r, lat, lon, n_max):
    """Geocentric Br, Btheta, Bphi in nT at radius r (km)."""
    g, h = coeffs(t)
    th = np.radians(90.0 - np.asarray(lat, float))
    ph = np.radians(np.asarray(lon, float))
    d = 1e-6
    P = legendre(th, n_max)
    dP = (legendre(th + d, n_max) - legendre(th - d, n_max)) / (2 * d)
    Br, Bt, Bp = (np.zeros(th.shape) for _ in range(3))
    for n in range(1, n_max + 1):
        k = (A / r) ** (n + 2)
        for m in range(n + 1):
            cm, sm = np.cos(m * ph), np.sin(m * ph)
            gh = g[n, m] * cm + h[n, m] * sm
            Br += (n + 1) * k * gh * P[n, m]
            Bt += -k * gh * dP[n, m]
            Bp += k * m * (g[n, m] * sm - h[n, m] * cm) * P[n, m]
    return Br, Bt, Bp / np.sin(th)


def br_only(t, r, lat, lon, n_max):
    g, h = coeffs(t)
    th, ph = np.radians(90.0 - lat), np.radians(lon)
    P = legendre(th, n_max)
    Br = np.zeros(th.shape)
    for n in range(1, n_max + 1):
        k = (A / r) ** (n + 2)
        for m in range(n + 1):
            Br += (n + 1) * k * (g[n, m] * np.cos(m * ph) + h[n, m] * np.sin(m * ph)) * P[n, m]
    return Br


def great_circle_km(lat1, lon1, lat2, lon2, R=A):
    p1, p2, dl = np.radians(lat1), np.radians(lat2), np.radians(lon2 - lon1)
    return 2 * R * np.arcsin(np.sqrt(np.sin((p2 - p1) / 2) ** 2 + np.cos(p1) * np.cos(p2) * np.sin(dl / 2) ** 2))


def dip_pole(t):
    """North dip pole: where the horizontal field is zero, on a geocentric sphere."""
    n_max = nmax_at(t)
    la, lo = np.meshgrid(np.arange(75, 89.95, 0.1), np.arange(-180, 180, 0.5), indexing="ij")
    _, bt, bp = field(t, A, la, lo, n_max)
    i = np.unravel_index(np.argmin(np.hypot(bt, bp)), la.shape)
    la0, lo0 = la[i], lo[i]
    for span, step in ((0.3, 0.01), (0.02, 0.0005)):
        stretch = 1.0 / max(np.cos(np.radians(la0)), 0.02)
        la_, lo_ = np.meshgrid(np.arange(la0 - span, la0 + span, step),
                               np.arange(lo0 - 8 * span * stretch, lo0 + 8 * span * stretch, step * stretch),
                               indexing="ij")
        la_ = np.clip(la_, -89.999, 89.999)
        _, bt, bp = field(t, A, la_, lo_, n_max)
        i = np.unravel_index(np.argmin(np.hypot(bt, bp)), la_.shape)
        la0, lo0 = la_[i], lo_[i]
    return la0, ((lo0 + 180) % 360) - 180


# ---------------------------------------------------------------- pole track
rows = [(y, *dip_pole(float(y))) for y in range(1990, 2031)]
pole = pd.DataFrame(rows, columns=["year", "lat_N", "lon_E"])
pole["km_from_prev_yr"] = np.r_[np.nan, great_circle_km(pole.lat_N.values[:-1], pole.lon_E.values[:-1],
                                                        pole.lat_N.values[1:], pole.lon_E.values[1:])]
pole["note"] = np.where(pole.year > 2025, "IGRF-14 forecast", np.where(pole.year < 2000, "degree 10", "degree 13"))
pole.round(4).to_csv(DATA / "pole_track.csv", index=False)

# ---------------------------------------------------------------- core and surface metrics
lat1, lon1 = np.arange(-89.5, 90, 1.0), np.arange(-179.5, 180, 1.0)
LA, LO = np.meshgrid(lat1, lon1, indexing="ij")
W = np.cos(np.radians(LA))  # area weights
recs = []
for y in range(1990, 2031):
    t = float(y)
    br = br_only(t, RC, LA, LO, 10) / 1000.0  # µT, degree 10 every year so years compare fairly
    can = (LA >= 50) & (LO >= -150) & (LO <= -60)
    sib = (LA >= 50) & (LO >= 60) & (LO <= 150)
    ic, isb = np.argmin(np.where(can, br, np.inf)), np.argmin(np.where(sib, br, np.inf))
    s20 = LA < -20
    rev = s20 & (br < 0)
    rev_box = rev & (LO > -70) & (LO < 60)
    a, b, c = field(t, A, LA, LO, nmax_at(t))
    F = np.sqrt(a ** 2 + b ** 2 + c ** 2)
    j = np.argmin(F)
    recs.append(dict(
        year=y,
        canada_lobe_uT=br.flat[ic], canada_lat=LA.flat[ic], canada_lon=LO.flat[ic],
        siberia_lobe_uT=br.flat[isb], siberia_lat=LA.flat[isb], siberia_lon=LO.flat[isb],
        reversed_pct_south_of_20S=100 * W[rev].sum() / W[s20].sum(),
        reversed_pct_south_of_20S_atlantic_africa=100 * W[rev_box].sum() / W[s20].sum(),
        saa_min_F_nT=F.flat[j], saa_min_lat=LA.flat[j], saa_min_lon=LO.flat[j],
        area_F_below_32000nT_pct_of_earth=100 * W[F < 32000].sum() / W.sum(),
    ))
met = pd.DataFrame(recs)
met.round(3).to_csv(DATA / "core_and_saa_metrics.csv", index=False)

# ---------------------------------------------------------------- figure 1: core-surface maps
plt.rcParams.update({"font.size": 9, "savefig.dpi": 300, "savefig.bbox": "tight"})
maps = {y: br_only(float(y), RC, LA, LO, 10) / 1000.0 for y in (1990, 2005, 2020, 2025)}
d = met.set_index("year")
fig, axs = plt.subplots(2, 2, figsize=(7.2, 4.8))
for ax, (y, br), letter in zip(axs.flat, maps.items(), "abcd"):
    m = Basemap(projection="robin", lon_0=0, resolution="c", ax=ax)
    x, yy = m(LO, LA)
    pc = m.pcolormesh(x, yy, br, cmap="RdBu_r", vmin=-800, vmax=800, shading="auto", rasterized=True)
    m.drawcoastlines(linewidth=0.4, color="0.15")
    ax.set_title(str(y))
    ax.text(0.0, 1.02, letter, transform=ax.transAxes, fontweight="bold", va="bottom")
ax = axs[1, 1]
m = Basemap(projection="robin", lon_0=0, resolution="c", ax=ax)
labels = {"Canadian lobe": (d.loc[2025, "canada_lon"], d.loc[2025, "canada_lat"], (0.24, 1.04), "center"),
          "Siberian lobe": (d.loc[2025, "siberia_lon"], d.loc[2025, "siberia_lat"], (0.82, 1.04), "center"),
          "reversed patch": (23.5, -33.5, (1.0, 0.02), "right")}
for txt, (lon, lat, xyt, ha) in labels.items():
    xa, ya = m(lon, lat)
    ax.plot(xa, ya, "o", ms=3.5, mfc="none", mec="k", mew=0.8)
    ax.annotate(txt, (xa, ya), xytext=xyt, textcoords="axes fraction", fontsize=8, ha=ha, va="center",
                arrowprops=dict(arrowstyle="-", lw=0.6, color="k", shrinkA=2, shrinkB=3))
cb = fig.colorbar(pc, ax=axs, orientation="horizontal", fraction=0.05, pad=0.05, aspect=40, ticks=[-800, -400, 0, 400, 800])
cb.set_label("Radial field at the core–mantle boundary (µT)")
fig.suptitle("Both northern lobes weakened from 1990 to 2025, the Canadian one more", x=0.02, ha="left", fontsize=9)
fig.savefig(FIGS / "cmb_field_1990_2025.png")
plt.close(fig)

# ---------------------------------------------------------------- figure 2: pole track, anomaly, speed
F = {}
for y in (1990, 2025):
    a, b, c = field(float(y), A, LA, LO, nmax_at(y))
    F[y] = np.sqrt(a ** 2 + b ** 2 + c ** 2) / 1000.0  # µT
past, fut = pole[pole.year <= 2025], pole[pole.year >= 2025]
fig = plt.figure(figsize=(7.2, 6.2))
gs = fig.add_gridspec(2, 2, height_ratios=[1.15, 0.85], width_ratios=[0.85, 1.15], hspace=0.5, wspace=0.25)
axa, axb, axc = fig.add_subplot(gs[0, 0]), fig.add_subplot(gs[0, 1]), fig.add_subplot(gs[1, :])

m = Basemap(projection="npstere", boundinglat=45, lon_0=-100, resolution="c", round=True, ax=axa)
x, yy = m(LO, LA)
pa = m.pcolormesh(x, yy, maps[2025], cmap="RdBu_r", vmin=-800, vmax=800, shading="auto", rasterized=True)
m.drawcoastlines(linewidth=0.4, color="0.15")
xp, yp = m(past.lon_E.values, past.lat_N.values)
xf, yf = m(fut.lon_E.values, fut.lat_N.values)
axa.plot(xp, yp, "-", color="k", lw=1.6)
axa.plot(xf, yf, "--", color="k", lw=1.2)
box = dict(boxstyle="round,pad=0.12", fc="white", ec="none", alpha=0.9)
for yr, dx, dy, ha in ((1990, -5, 0, "right"), (2025, 6, 4, "left"), (2030, -5, 6, "right")):
    r = pole[pole.year == yr].iloc[0]
    xq, yq = m(r.lon_E, r.lat_N)
    axa.plot(xq, yq, "o", ms=3.5, color="k", mfc="white" if yr == 2030 else "k")
    axa.annotate(str(yr), (xq, yq), xytext=(dx, dy), textcoords="offset points", fontsize=7, ha=ha, va="center", bbox=box)
for txt, lon, lat in (("Canadian\nlobe", d.loc[2025, "canada_lon"], d.loc[2025, "canada_lat"]),
                      ("Siberian\nlobe", d.loc[2025, "siberia_lon"], d.loc[2025, "siberia_lat"])):
    xq, yq = m(lon, lat)
    axa.text(xq, yq, txt, fontsize=7, ha="center", va="center", bbox=box)
axa.set_title("The pole heads from Canada\ntoward the Siberian lobe", fontsize=9)
cba = fig.colorbar(pa, ax=axa, orientation="horizontal", fraction=0.05, pad=0.04, ticks=[-800, 0, 800])
cba.set_label("Core-surface radial field, 2025 (µT)", fontsize=8)
axa.text(-0.08, 1.02, "a", transform=axa.transAxes, fontweight="bold", va="bottom")

m2 = Basemap(projection="robin", lon_0=0, resolution="c", ax=axb)
x2, y2 = m2(LO, LA)
pcF = m2.pcolormesh(x2, y2, F[2025], cmap="viridis", vmin=20, vmax=66, shading="auto", rasterized=True)
m2.drawcoastlines(linewidth=0.4, color="0.85")
m2.contour(x2, y2, F[1990], levels=[32], colors="white", linewidths=1.0, linestyles="--")
m2.contour(x2, y2, F[2025], levels=[32], colors="white", linewidths=1.4)
axb.plot([], [], color="0.2", ls="--", lw=1.0, label="32 µT edge, 1990")
axb.plot([], [], color="0.2", ls="-", lw=1.4, label="32 µT edge, 2025")
axb.legend(loc="upper center", bbox_to_anchor=(0.5, -0.02), ncol=2, fontsize=7, frameon=False)
axb.set_title("The South Atlantic weak region\ngrew from 1990 to 2025", fontsize=9)
cbc = fig.colorbar(pcF, ax=axb, orientation="horizontal", fraction=0.05, pad=0.16, ticks=[20, 30, 40, 50, 60])
cbc.set_label("Field strength at Earth's surface, 2025 (µT)", fontsize=8)
axb.text(-0.04, 1.02, "b", transform=axb.transAxes, fontweight="bold", va="bottom")

axc.plot(past.year, past.km_from_prev_yr, "-o", color="k", ms=3, lw=1.2, label="IGRF-14 models")
axc.plot(fut.year, fut.km_from_prev_yr, "--o", color="k", mfc="white", ms=3, lw=1.0, label="IGRF-14 forecast")
axc.set_xlabel("Year")
axc.set_ylabel("Pole speed (km/yr)")
axc.set_ylim(0, 70)
axc.set_xlim(1989, 2031)
axc.spines[["top", "right"]].set_visible(False)
axc.legend(loc="lower right", fontsize=7, frameon=False)
axc.set_title("Pole speed rose to 50–61 km/yr after 2000, then fell to 38 km/yr by 2025", fontsize=9, loc="left")
axc.text(-0.07, 1.02, "c", transform=axc.transAxes, fontweight="bold", va="bottom")
fig.savefig(FIGS / "pole_and_anomaly_check.png")
plt.close(fig)

print(pole.round(2).to_string(index=False))
print(met[met.year.isin([1990, 2005, 2014, 2020, 2025, 2030])].round(1).to_string(index=False))
