# Core Shadows

An interactive 3D globe for non-science majors. Students watch the magnetic flux patches at the top of Earth's core and test how those patches move the north magnetic pole and grow the South Atlantic Anomaly. The idea students take away: **the magnetic field at Earth's surface is a blurred shadow of the patches at the top of the core.**

Built from published geomagnetic field models: CHAOS-8.7 for the globe, IGRF-14 for the data check.

**Status:** prototype 0.2: explore mode and both modules work, with a completion code for D2L and graphics settings for older devices. First classroom trial: CHM 1020 (chemistry for non-science majors), Daytona State College, Spring 2027.

**Try it:** https://neogio73.github.io/core-shadows/

## The two modules

1. **The pole.** Watch the Canadian and Siberian flux lobes at the core and the pole's track at the surface from 1999 to 2020, explain the tug-of-war in a sentence, place a forecast for 2025 on the globe, then reveal the real 2025 pole beside the forecasts that IGRF-13 and the World Magnetic Model 2020 made in 2019. The slider stays locked at 2020 until the reveal.
2. **The weak spot.** Watch the South Atlantic Anomaly from 1999 to 2025 (a purple dot marks its center), read off how it grew and drifted, tap a reversed flux patch under the South Atlantic or southern Africa on the core, and explain in a sentence how those patches weaken the field above them.

Each module has a numbered procedure beside the 3D view; a step's number turns green when it is done. Finishing both gives a completion code (prefix CS) tied to the student's D2L username and the day, made the same way as the codes in the CHM 1025 games. Progress is saved in the browser where storage is allowed.

To check a code, open the page's **Instructor: check a completion code** section (at the bottom of the panel), type the student's D2L username and the code; codes from the last 365 days are checked. Inside a D2L frame the page offers **Open in a new tab**, since D2L can block the storage that saves progress.

After the code appears, students can **Copy summary** or **Download summary (.txt)**: their username, code, 2025 forecast and its error, and both written answers, ready to paste or attach in a D2L submission. **Start Module 1 over** and **Start Module 2 over** clear one module and leave the other untouched. Add `?mode=m1` or `?mode=m2` to the address to open a module directly.

In Module 2 a purple line outlines the weak spot (surface field below 32 µT). The globe sits in the part of the screen that the panel leaves free: beside the panel on computers and tablets, above it on phones.

Graphics: Auto measures the device and picks High, Medium or Low, and steps down if playback stays slow; Low computes the field on a 2° grid. Add `?tier=low` to the address to force a setting.

## Using Core Shadows in your own course

Instructors elsewhere can link to the live page and check codes with its built-in **Instructor: check a completion code** panel; nothing needs to be installed. Codes there use the prefix CS and award 6 points.

To change the points or keep your codes separate, fork the repository, change `codePrefix`, `codeSecret` and `points` in the `CONFIG` block near the top of the script in `docs/index.html`, and turn on GitHub Pages for your fork's `docs/` folder. The secret ships inside the page, so anyone who reads the source can make a valid code. The codes are meant for low-stakes credit: they stop casual sharing, because each one works for one username on one day, but they are not proof of work. Set `codeRegistered` to `false` if you want the page to show a test-build warning under each code while you try it out.

## Data check (December 13, 2026)

`scripts/data_check.py` computes everything below from IGRF-14 and writes the tables in `data/` and the figures in `figures/`. The numbers agree with published values.

| Check | This repository | Published |
| --- | --- | --- |
| North pole speed in the 2000s | 56–57 km/yr | up to 55 km/yr (British Geological Survey) |
| Pole crosses the date line | between 2017 and 2018 | late October 2017 (Livermore et al. 2020) |
| North pole speed in 2025 | 38 km/yr | 36 km/yr (NOAA, State of the Geomagnetic Field 2025) |
| Growth of the weak region, 2014–2025 | 5.8 million km² (below 32 µT) | nearly half the area of continental Europe (ESA, 2025) |

Other results:

- Canadian lobe at the core–mantle boundary: −784 µT (1990) to −620 µT (2025), down 21%. Siberian lobe: −851 µT to −703 µT, down 17%. In 2023 the Canadian lobe's strongest point jumped from western Canada (126.5°W) to Hudson Bay (81.5°W), in line with the lobe stretching and splitting.
- The strongest reversed flux patch under southern Africa moved west, from 36.5°E (1990) to 23.5°E (2025).
- IGRF-14's official forecast slows the pole to 31 km/yr by 2030.

![Core-surface radial field, 1990–2025](figures/cmb_field_1990_2025.png)

![Pole track, South Atlantic weak region and pole speed](figures/pole_and_anomaly_check.png)

### Limits of the check

- IGRF gives a model every 5 years and changes linearly between them, so the pole-speed curve steps at 1995 and 2000; those steps are not real.
- The 1990 model stops at spherical-harmonic degree 10, so every core map uses degree 10 to compare years fairly. The maps are smooth and the reversed patches show only weakly. CHAOS-8 will give smoother motion and sharper patches for the classroom tool.
- Dip-pole positions are on a geocentric sphere; official positions are geodetic, so they differ by a few kilometers.
- The 32 µT edge of the weak region is a chosen threshold, not an official one.

## The globe

`docs/` is a static site built with three.js (bundled in `docs/vendor/`, MIT license), with no build step: `index.html` (the panel), `styles.css`, `geofield.js` (the field math, with no dependencies, so the tests also run it in Node) and `app.js` (the globe and the modules). It loads the CHAOS-8.7 Gauss coefficients to degree 13 for every quarter year from 1999.0 to 2026.5, stored to 0.01 nT, and computes the field itself in the browser, so the data files stay small (about 210 KB in all). At the core–mantle boundary that rounding changes the field by at most about 1 µT of ±800 µT.

- **Earth's surface:** field strength in µT, with the north dip pole and its track, and the center of the South Atlantic Anomaly (the lowest field strength) and its track.
- **Top of the core:** radial field at the core–mantle boundary (3485 km radius) in µT, under a see-through Earth, with a dashed line from the surface pole down to the core and labels on the Canadian and Siberian lobes. A depth slider raises the sphere from the core to the surface, so students watch the small patches blur into the surface pattern.
- **Satellite orbit** (surface view): a satellite 500 km up, at the International Space Station's inclination, turns red while it is over the weak spot.
- **Access:** every step can be done with the keyboard (the two globe taps also take a typed latitude and longitude); toggle buttons report their state to screen readers; if the browser drops the 3D view, the page says so and redraws when it returns.

To run it on your own computer, serve the `docs/` folder (pages loaded straight from disk cannot read their data files):

```
cd docs
python -m http.server 8000
```

then open http://localhost:8000. Add `?view=core&year=2010` to the address to open a given view and year.

CHAOS-8.7 and IGRF-14 put the north dip pole within 1.4–6.2 km of each other in 2000–2026.

## Run the scripts

```
pip install -r requirements.txt               # data builds (pinned versions)
pip install -r requirements-figures.txt       # adds matplotlib and basemap, only for data_check.py's figures
python scripts/data_check.py       # IGRF-14 check: data/*.csv and figures/
python scripts/build_web_data.py   # CHAOS-8.7 data for the globe, plus the 2019 forecasts for Module 1
python scripts/build_saa_data.py   # South Atlantic Anomaly track for Module 2: docs/data/saa_track.json, data/saa_track_chaos.csv
```

In CHAOS-8.7 (degree 13), from 1999.0 to 2025.0 the area where the surface field is below 32 µT grew from 18.7% to 21.1% of Earth's surface (12.2 million km²), its center drifted 5.5° west (about 550 km), and the lowest field fell from 22.9 to 22.1 µT. The forecasts Module 1 reveals were 7.1 km (IGRF-13) and 9.3 km (WMM2020) from the 2025 pole, which moved 202 km from 2020 to 2025.

`build_web_data.py` takes several minutes (it searches for the dip pole at 111 times); the others about a minute. All three use the same field code, `scripts/geofield.py`. `ppigrf` 2.2 or later bundles the IGRF-14 coefficient file; the CHAOS-8.7 core file is in `data/raw/`.

## Tests

```
pip install -r requirements-test.txt
python -m playwright install chromium
python -m pytest -v
```

`tests/test_field.py` checks the Python field code against ppigrf's independent IGRF-14 code, the browser's JavaScript (`docs/geofield.js`, run in Node) against the Python code, the web coefficients against the CHAOS-8.7 file, and the numbers quoted in the paper against the data files. `tests/test_e2e.py` drives the page in a headless browser through Explore, both modules (by mouse and by keyboard), the completion code, the summary download, the instructor checker, and the module resets with browser storage blocked. Both run on every push (`.github/workflows/tests.yml`).

## Repository layout

| Path | Contents |
| --- | --- |
| `docs/` | The globe (GitHub Pages site): `index.html`, `styles.css`, `geofield.js`, `app.js`, `code.js`, its data in `docs/data/`, three.js in `docs/vendor/` |
| `tests/` | Field-math and browser tests |
| `paper/` | The JOSE paper draft (`paper.md`, `paper.bib`, figure); `.github/workflows/draft-pdf.yml` builds its PDF |
| `INSTRUCTOR_GUIDE.md` | Learning objectives, pacing, setup, answer key, scoring guide, science notes, misconceptions, troubleshooting |
| `CONTRIBUTING.md`, `CITATION.cff` | How to report problems or contribute; how to cite |
| `scripts/data_check.py` | IGRF-14 field calculations and check figures |
| `scripts/build_web_data.py`, `scripts/build_saa_data.py`, `scripts/geofield.py` | Build the globe's data from CHAOS-8.7 |
| `data/saa_track_chaos.csv` | South Atlantic Anomaly center, lowest field, weak area and reversed core area every quarter year, 1999–2026.5 |
| `data/raw/CHAOS-8.7_core.shc` | CHAOS-8.7 core field model (DTU Space, CC BY 4.0) |
| `data/pole_track_chaos.csv` | North and south dip poles every quarter year, 1999–2026.5, from CHAOS-8.7 |
| `data/pole_track.csv` | North dip pole latitude, longitude and yearly distance, 1990–2030 |
| `data/core_and_saa_metrics.csv` | Lobe strengths and positions, reversed flux area, weak-region minimum and area, 1990–2030 |
| `figures/` | Check figures |

## Planned

- Pre/post questions for the Fall 2027 study (IRB first).
- Testing on iPads and phones.
- A Creative Commons license for the text and figures (JOSE asks for one).

## Data sources

- International Association of Geomagnetism and Aeronomy (2024). IGRF-14. Zenodo. https://doi.org/10.5281/zenodo.14012302
- Beggan, C., et al. (2026). International geomagnetic reference field: the fourteenth generation. *Earth, Planets and Space* 78, 127. https://doi.org/10.1186/s40623-025-02360-0
- Finlay, C. C., Kloss, C., Gillet, N. (2025). Core field changes from eleven years of Swarm satellite observations. *Physics of the Earth and Planetary Interiors*.
- Livermore, P. W., Finlay, C. C., Bayliff, M. (2020). Recent north magnetic pole acceleration towards Siberia caused by flux lobe elongation. *Nature Geoscience* 13, 387–391. https://doi.org/10.1038/s41561-020-0570-9
- CHAOS-8.7 core field model, DTU Space (CC BY 4.0), from https://www.spacecenter.dk/files/magnetic-models/CHAOS-8/ . Method: Finlay, C. C., et al. (2020). The CHAOS-7 geomagnetic field model and observed changes in the South Atlantic Anomaly. *Earth, Planets and Space* 72, 156. https://doi.org/10.1186/s40623-020-01252-9
- Natural Earth 1:110m coastlines (public domain), https://www.naturalearthdata.com
- ppigrf (Python package, version 2.2), used for the IGRF-14 and IGRF-13 coefficient files.
- World Magnetic Model 2020 (NOAA NCEI and the British Geological Survey), coefficient file as bundled with the pygeomag Python package.
- three.js 0.170 (MIT license), bundled in `docs/vendor/`.

## License

MIT. See `LICENSE`.

## Author

John Picione, Daytona State College
