"""Small geomagnetic field toolkit: read a .shc model and evaluate it.

Used by build_web_data.py. Works for any Gauss-coefficient model in .shc format
(CHAOS-8 core files, IGRF-14).
"""
from pathlib import Path

import numpy as np

A = 6371.2   # reference radius, km
RC = 3485.0  # core-mantle boundary radius, km


class SHCModel:
    """Time-dependent Gauss coefficients g[t, n, m], h[t, n, m] in nT, linear in time between samples."""

    def __init__(self, path):
        lines = [l for l in Path(path).read_text().splitlines() if l.strip() and not l.startswith("#")]
        header = lines[0].split()
        self.nmax = int(header[1])
        self.times = np.array(lines[1].split(), float)
        self.g = np.zeros((len(self.times), self.nmax + 1, self.nmax + 1))
        self.h = np.zeros_like(self.g)
        for line in lines[2:]:
            p = line.split()
            n, m, v = int(p[0]), int(p[1]), np.array(p[2:], float)
            if m >= 0:
                self.g[:, n, m] = v
            else:
                self.h[:, n, -m] = v

    def at(self, t, nmax=None):
        nmax = self.nmax if nmax is None else nmax
        i = int(np.clip(np.searchsorted(self.times, t, "right") - 1, 0, len(self.times) - 2))
        f = (t - self.times[i]) / (self.times[i + 1] - self.times[i])
        g = self.g[i] + f * (self.g[i + 1] - self.g[i])
        h = self.h[i] + f * (self.h[i + 1] - self.h[i])
        return g[: nmax + 1, : nmax + 1], h[: nmax + 1, : nmax + 1]


def legendre(theta, nmax):
    """Schmidt semi-normalized associated Legendre functions P[n, m](cos theta)."""
    c, s = np.cos(theta), np.sin(theta)
    P = np.zeros((nmax + 1, nmax + 1) + np.shape(theta))
    P[0, 0] = 1.0
    for n in range(1, nmax + 1):
        P[n, n] = s if n == 1 else np.sqrt((2 * n - 1) / (2 * n)) * s * P[n - 1, n - 1]
        for m in range(n):
            prev2 = np.sqrt((n - 1) ** 2 - m ** 2) * P[n - 2, m] if n >= 2 else 0.0
            P[n, m] = ((2 * n - 1) * c * P[n - 1, m] - prev2) / np.sqrt(n * n - m * m)
    return P


def field(g, h, r, lat, lon):
    """Geocentric (Br, Btheta, Bphi) in nT at radius r (km)."""
    nmax = g.shape[0] - 1
    th = np.radians(90.0 - np.asarray(lat, float))
    ph = np.radians(np.asarray(lon, float))
    d = 1e-6
    P = legendre(th, nmax)
    dP = (legendre(th + d, nmax) - legendre(th - d, nmax)) / (2 * d)
    Br, Bt, Bp = (np.zeros(th.shape) for _ in range(3))
    for n in range(1, nmax + 1):
        k = (A / r) ** (n + 2)
        for m in range(n + 1):
            cm, sm = np.cos(m * ph), np.sin(m * ph)
            gh = g[n, m] * cm + h[n, m] * sm
            Br += (n + 1) * k * gh * P[n, m]
            Bt += -k * gh * dP[n, m]
            Bp += k * m * (g[n, m] * sm - h[n, m] * cm) * P[n, m]
    return Br, Bt, Bp / np.sin(th)


def great_circle_km(lat1, lon1, lat2, lon2, R=A):
    p1, p2, dl = np.radians(lat1), np.radians(lat2), np.radians(np.asarray(lon2) - np.asarray(lon1))
    return 2 * R * np.arcsin(np.sqrt(np.sin((p2 - p1) / 2) ** 2 + np.cos(p1) * np.cos(p2) * np.sin(dl / 2) ** 2))


def dip_pole(g, h, north=True):
    """Dip pole (horizontal field zero) on a geocentric sphere at Earth's surface."""
    sgn = 1 if north else -1
    la, lo = np.meshgrid(sgn * np.arange(60, 89.95, 0.1), np.arange(-180, 180, 0.5), indexing="ij")
    _, bt, bp = field(g, h, A, la, lo)
    i = np.unravel_index(np.argmin(np.hypot(bt, bp)), la.shape)
    la0, lo0 = la[i], lo[i]
    for span, step in ((0.3, 0.01), (0.02, 0.0005)):
        stretch = 1.0 / max(np.cos(np.radians(la0)), 0.02)
        la_, lo_ = np.meshgrid(np.arange(la0 - span, la0 + span, step),
                               np.arange(lo0 - 8 * span * stretch, lo0 + 8 * span * stretch, step * stretch),
                               indexing="ij")
        la_ = np.clip(la_, -89.999, 89.999)
        _, bt, bp = field(g, h, A, la_, lo_)
        i = np.unravel_index(np.argmin(np.hypot(bt, bp)), la_.shape)
        la0, lo0 = la_[i], lo_[i]
    return float(la0), float(((lo0 + 180) % 360) - 180)
