# Core Shadows

An interactive 3D globe for non-science majors. Students watch the magnetic flux patches at the top of Earth's core and test how those patches move the north magnetic pole and grow the South Atlantic Anomaly. The idea students take away: **the magnetic field at Earth's surface is a blurred shadow of the patches at the top of the core.**

Built from published geomagnetic field models (IGRF-14 now; CHAOS-8 planned).

**Status:** early development. The data check is done; the three.js globe and its two modules are next. First classroom trial: CHM 1020 (chemistry for non-science majors), Daytona State College, Spring 2027.

## The two modules

1. **The pole (guided).** Watch the Canadian and Siberian flux lobes from 1990 to 2020, forecast where the north dip pole will be in 2025, then check the forecast against the real position and the published forecasts.
2. **The South Atlantic Anomaly (on your own).** Find the reversed flux patches under the South Atlantic and southern Africa, predict where the weak region at the surface should grow, and check it against the 2014 and 2025 maps.

Each module has a numbered procedure beside the 3D view; a step's number turns green when it is done.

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

## Run it

```
pip install -r requirements.txt
python scripts/data_check.py
```

Takes about a minute. `ppigrf` 2.2 or later bundles the IGRF-14 coefficient file, so no download is needed.

## Repository layout

| Path | Contents |
| --- | --- |
| `scripts/data_check.py` | Field calculations and check figures |
| `data/pole_track.csv` | North dip pole latitude, longitude and yearly distance, 1990–2030 |
| `data/core_and_saa_metrics.csv` | Lobe strengths and positions, reversed flux area, weak-region minimum and area, 1990–2030 |
| `figures/` | Check figures |

## Planned

- CHAOS-8 coefficients in place of IGRF-14 for the classroom version.
- The three.js globe, with linked core and surface views and a time slider.
- A graphics fallback for older devices, following the opening page of the *Daughter* game (NeoGio73/CHM1025, `daughter/`).

## Data sources

- International Association of Geomagnetism and Aeronomy (2024). IGRF-14. Zenodo. https://doi.org/10.5281/zenodo.14012302
- Beggan, C., et al. (2026). International geomagnetic reference field: the fourteenth generation. *Earth, Planets and Space* 78, 127. https://doi.org/10.1186/s40623-025-02360-0
- Finlay, C. C., Kloss, C., Gillet, N. (2025). Core field changes from eleven years of Swarm satellite observations. *Physics of the Earth and Planetary Interiors*.
- Livermore, P. W., Finlay, C. C., Bayliff, M. (2020). Recent north magnetic pole acceleration towards Siberia caused by flux lobe elongation. *Nature Geoscience* 13, 387–391. https://doi.org/10.1038/s41561-020-0570-9
- ppigrf (Python package, version 2.2), used for the IGRF-14 coefficient file.

## License

MIT. See `LICENSE`.

## Author

John Picione, Daytona State College
