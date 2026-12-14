"""Checks of the field math: Python (scripts/geofield.py) against an independent code (ppigrf),
the browser's JavaScript (docs/geofield.js) against Python, and the published numbers against the data files."""
import json
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import geofield  # noqa: E402

CHAOS = ROOT / "data" / "raw" / "CHAOS-8.7_core.shc"
POINTS = [(0, 0), (45, -100), (-26, -55), (80, 120), (-60, 30), (10, 170)]


def test_python_field_matches_ppigrf():
    """geofield.field with IGRF-14 reproduces ppigrf's geocentric IGRF-14 field to 0.01 nT."""
    ppigrf = pytest.importorskip("ppigrf")
    import datetime
    shc = Path(ppigrf.__file__).with_name("IGRF14.shc")
    model = geofield.SHCModel(shc)
    g, h = model.at(2020.0, 13)
    for lat, lon in POINTS:
        for r in (geofield.A, geofield.RC):
            br, bt, bp = geofield.field(g, h, r, np.array(lat, float), np.array(lon, float))
            Br, Bt, Bp = ppigrf.igrf_gc(r, 90 - lat, lon, datetime.datetime(2020, 1, 1))
            assert np.allclose([br, bt, bp], [np.ravel(Br)[0], np.ravel(Bt)[0], np.ravel(Bp)[0]], atol=0.01)


def web_gh(t):
    """g, h arrays from the browser's own coefficient file (docs/data/core_field.json) at time t."""
    core = json.loads((ROOT / "docs" / "data" / "core_field.json").read_text())
    N, c = core["nmax"], iter(core["coeffs"][core["times"].index(t)])
    g, h = np.zeros((N + 1, N + 1)), np.zeros((N + 1, N + 1))
    for n in range(1, N + 1):
        g[n, 0] = next(c)
        for m in range(1, n + 1):
            g[n, m], h[n, m] = next(c), next(c)
    return g, h


@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node:
        pytest.skip("Node.js is not installed")
    return json.loads(subprocess.run([node, str(ROOT / "tests" / "js_field.mjs")], check=True, capture_output=True, text=True).stdout)


def test_js_points_match_python(js):
    """The browser's JavaScript gives the same field as the Python code for the same coefficients."""
    for t in js["times"]:
        g, h = web_gh(t)
        for (lat, lon), res in zip(js["points"], js["field"][str(t)]):
            for name, r in (("surface", geofield.A), ("core", geofield.RC)):
                br, bt, bp = (v / 1000 for v in geofield.field(g, h, r, np.array(lat, float), np.array(lon, float)))
                got = res[name]
                assert got["Br"] == pytest.approx(float(br), abs=1e-3)
                assert got["Bt"] == pytest.approx(float(bt), abs=1e-3)
                assert got["Bp"] == pytest.approx(float(bp), abs=1e-3)
                assert got["F"] == pytest.approx(float(np.sqrt(br**2 + bt**2 + bp**2)), abs=1e-3)


def test_js_grid_matches_python(js):
    """The browser's whole-globe grids (surface intensity, core radial field) match Python on a 5° grid."""
    lat = np.arange(-90, 90.1, 5.0).clip(-89.9, 89.9)
    lon = np.arange(-180, 180.1, 5.0)
    LA, LO = np.meshgrid(lat, lon, indexing="ij")
    for t in js["times"]:
        g, h = web_gh(t)
        br, bt, bp = geofield.field(g, h, geofield.A, LA, LO)
        F = np.sqrt(br**2 + bt**2 + bp**2).ravel() / 1000
        Brc = (geofield.field(g, h, geofield.RC, LA, LO)[0]).ravel() / 1000
        assert np.allclose(js["grid"][str(t)]["F"], F, atol=1e-3)
        assert np.allclose(js["grid"][str(t)]["Br"], Brc, atol=1e-2)


def test_great_circle(js):
    assert js["gc"] == pytest.approx(np.pi / 2 * geofield.A, rel=1e-12)


def test_web_coefficients_match_chaos_file():
    """docs/data/core_field.json holds CHAOS-8.7 at the listed times, rounded to 0.01 nT.

    At the core-mantle boundary that rounding changes the field by up to about 1 µT (of ±800 µT)."""
    core = json.loads((ROOT / "docs" / "data" / "core_field.json").read_text())
    model = geofield.SHCModel(CHAOS)
    for k in (0, 50, len(core["times"]) - 1):
        g, h = model.at(core["times"][k], core["nmax"])
        flat = []
        for n in range(1, core["nmax"] + 1):
            flat.append(g[n, 0])
            for m in range(1, n + 1):
                flat += [g[n, m], h[n, m]]
        assert np.allclose(core["coeffs"][k], flat, atol=0.005 + 1e-9)


def test_numbers_quoted_in_the_paper_and_page():
    """The figures quoted in the README, the paper and the instructor guide come from the data files."""
    fc = json.loads((ROOT / "docs" / "data" / "forecasts.json").read_text())
    kms = sorted(round(f["km_from_actual"], 1) for f in fc["forecasts"])
    assert kms == [7.1, 9.3]
    saa = json.loads((ROOT / "docs" / "data" / "saa_track.json").read_text())
    i25 = saa["times"].index(2025.0)
    assert round(saa["weak_area_pct"][0], 1) == 18.7 and round(saa["weak_area_pct"][i25], 1) == 21.1
