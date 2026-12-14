---
title: 'Core Shadows: an interactive globe linking north magnetic pole drift and the South Atlantic Anomaly to the top of Earth''s core'
tags:
  - geomagnetism
  - South Atlantic Anomaly
  - magnetic pole
  - general education
  - three.js
  - JavaScript
authors:
  - name: John Picione
    orcid: 0009-0007-9182-9664
    affiliation: 1
affiliations:
  - name: Department of Biological and Physical Sciences, Daytona State College, Daytona Beach, FL, USA
    index: 1
date: 13 December 2026
bibliography: paper.bib
---

# Summary

Core Shadows is a browser-based 3D globe that shows students how Earth's magnetic field at the surface follows patches of magnetic flux 2,900 km down, at the top of the liquid outer core. One click moves the view between Earth's surface and the core–mantle boundary, and a year slider runs from 1999 to mid-2026. Two guided modules use the field's two best-known recent changes: the north magnetic pole's run from the Canadian Arctic toward Siberia, and the growth of the South Atlantic Anomaly, the region of weakest surface field. The field is computed in the browser from the published CHAOS-8.7 core field model [@Finlay2020], so every map and number on the screen comes from satellite and observatory data rather than from an illustration. It needs no installation or account and runs on computers, tablets and phones.

# Statement of need

The north magnetic pole's motion and the growing South Atlantic Anomaly regularly reach the news, and students meet them on social media, often framed as signs of an imminent pole reversal or of Earth "flipping over." Whether the anomaly signals a future reversal is a genuine research question [@PavonCarrasco2016]. Both changes have the same cause: the pole's path over the last two decades has been set by the balance between two lobes of flux under Canada and Siberia [@Livermore2020], and the South Atlantic Anomaly sits above patches of reversed flux under the South Atlantic and southern Africa [@Finlay2020; @Finlay2025]. That link is rarely visible to students. Visualizations of the anomaly and of the pole's track are usually prerecorded videos or surface-only maps; a student cannot move to the core, choose a year or test an idea.

Core Shadows fills that gap for general-education courses, where many students meet geoscience only once. It was built for a non-majors chemistry course and assumes no physics beyond the idea that a magnet has a direction. It also lets students check a forecast against what happened, which static figures cannot offer.

# Functionality

- **Two linked views.** *Earth's surface* colors the total field strength (20–66 µT) and marks the north dip pole and its track. *Top of the core* colors the radial field at the core–mantle boundary (±800 µT), with blue for flux into the core and red for flux out of it, labels the Canadian and Siberian lobes, and draws a line from the surface pole down to the core. A depth slider raises the view from the core to the surface, so students watch small patches blur into the surface pattern.
- **Real field, computed live.** The page loads CHAOS-8.7 Gauss coefficients to spherical-harmonic degree 13 for every quarter year from 1999.0 to 2026.5 (about 210 KB in all) and sums the series in the browser for each year shown. Automated tests check the browser's field code against the Python build scripts and an independent IGRF implementation, and drive both modules in a headless browser. The computed pole agrees with the International Geomagnetic Reference Field within 1.4–6.2 km from 2000 to 2026.
- **Module 1, the pole.** Students watch the two lobes and the pole's track from 1999 to 2020, explain the "tug-of-war" in a sentence, then place their own forecast for 2025 on the globe. The slider stays locked at 2020 until they reveal the real 2025 pole beside the 2019 forecasts of IGRF-13 [@Alken2021] and the World Magnetic Model 2020 [@Chulliat2020], which missed by 7.1 km and 9.3 km while the pole moved 202 km.
- **Module 2, the weak spot.** Students measure the South Atlantic Anomaly, outlined where the surface field is below 32 µT. From 1999 to 2025 it grows from 18.7% to 21.1% of Earth's surface and its center drifts about 550 km west. They then find a reversed patch on the core, which the page checks, and explain how those patches weaken the field above. An optional myth-or-fact box separates a magnetic reversal from a change in Earth's rotation, which ancient eclipse records show has changed only by milliseconds per century [@Stephenson2016].
- **Classroom features.** Each module has a numbered procedure whose step numbers turn green when done, and every step can be completed from the keyboard. Finishing both modules gives a completion code tied to the student's learning-management username and the day, which the instructor can check on the page, and a summary of the student's forecast and answers to submit. No student data leaves the device.
- **Older devices.** An automatic setting measures the device, chooses one of three graphics levels and steps down if playback stays slow.

![The Core Shadows globe in 2025. (a) Total field strength at Earth's surface, with the South Atlantic Anomaly outlined where the field is below 32 µT and its center marked. (b) Radial field at the top of the core seen from above the North Pole: the Canadian and Siberian flux lobes (blue), a reversed patch near the geographic pole (red), and the north dip pole above them (yellow).](figure1.png)

# Instructional design

Both modules follow a predict–observe–explain sequence [@White1992]. Module 1 asks for a committed forecast before the answer is shown and compares it with professional forecasts, which are remade every five years. Module 2 is a transfer task: having learned in Module 1 that surface features are "shadows" of core patches, students find the patches behind a new surface feature without step-by-step guidance. Learning objectives: (1) explain that the geomagnetic field is generated in the liquid outer core; (2) relate the north magnetic pole's motion to the balance of the Canadian and Siberian flux lobes; (3) relate the South Atlantic Anomaly to reversed flux at the core–mantle boundary; (4) distinguish a magnetic reversal from a change in Earth's rotation; and (5) judge a forecast against observations. An instructor guide in the repository gives pacing, an answer key, a scoring guide for the written answers, the science in brief, common misconceptions and troubleshooting.

# Teaching experience

[To be written after the Spring 2027 term.] Core Shadows will first run in Spring 2027 in CHM 1020, a chemistry course for non-science majors at Daytona State College, as an extra topic after Chapter 11 worth 6 points of extra credit. That run collects no student data. A study of learning gains in Fall 2027 is planned, subject to approval by the college's institutional review board.

# Story of the project

The project began with a question while preparing a non-majors class: could visual-effects software predict the north magnetic pole's path? It could not, since film fluid solvers include no magnetohydrodynamics, but the question led to the published field models, where the same core flux patches explained both the pole and the South Atlantic Anomaly.

# Acknowledgements

The CHAOS-8.7 model is provided by DTU Space under a CC BY 4.0 license. Coastlines are from Natural Earth [@NaturalEarth]. The globe is built with three.js [@threejs].

# References
