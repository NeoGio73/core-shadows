// Core Shadows: geomagnetic field from Gauss coefficients, with no dependencies.
// Plain functions so the same code runs in the browser and in Node (for the tests).
//
// Coefficient layout (as written by scripts/build_web_data.py), for n = 1..N:
//   g(n,0), then for m = 1..n: g(n,m), h(n,m)
// Units: coefficients in nT, radii in km, results in microtesla (µT).

export const A = 6371.2;   // reference radius of the field models (km)
export const RC = 3485.0;  // radius of the core-mantle boundary (km)

/** Positions of g(n,m) and h(n,m) in a flat coefficient list (-1 where none). */
export function coefficientIndex(N) {
  const gi = [], hi = [];
  for (let n = 0; n <= N; n++) { gi.push(new Int16Array(N + 1).fill(-1)); hi.push(new Int16Array(N + 1).fill(-1)); }
  let k = 0;
  for (let n = 1; n <= N; n++) { gi[n][0] = k++; for (let m = 1; m <= n; m++) { gi[n][m] = k++; hi[n][m] = k++; } }
  return { gi, hi, count: k };
}

/** Schmidt semi-normalized associated Legendre functions P[n][m](cos theta), theta in radians. */
export function legendre(N, theta) {
  const c = Math.cos(theta), s = Math.sin(theta);
  const P = Array.from({ length: N + 1 }, () => new Float64Array(N + 1));
  P[0][0] = 1;
  for (let n = 1; n <= N; n++) {
    P[n][n] = n === 1 ? s : Math.sqrt((2 * n - 1) / (2 * n)) * s * P[n - 1][n - 1];
    for (let m = 0; m < n; m++) {
      const prev2 = n >= 2 ? Math.sqrt((n - 1) ** 2 - m * m) * P[n - 2][m] : 0;
      P[n][m] = ((2 * n - 1) * c * P[n - 1][m] - prev2) / Math.sqrt(n * n - m * m);
    }
  }
  return P;
}

const clampLat = lat => Math.max(-89.9, Math.min(89.9, lat));

/**
 * Field components at one point (geocentric latitude and longitude in degrees, radius in km).
 * Returns { Br, Bt, Bp, F } in µT, with Br positive outward, Bt toward geographic south, Bp eastward.
 */
export function fieldAt(c, N, lat, lon, r) {
  const { gi, hi } = coefficientIndex(N);
  const th = (90 - clampLat(lat)) * Math.PI / 180, ph = lon * Math.PI / 180, d = 1e-6;
  const P = legendre(N, th), Pp = legendre(N, th + d), Pm = legendre(N, th - d), s = Math.sin(th);
  let Br = 0, Bt = 0, Bp = 0;
  for (let n = 1; n <= N; n++) {
    const k = (A / r) ** (n + 2);
    for (let m = 0; m <= n; m++) {
      const g = c[gi[n][m]], h = m ? c[hi[n][m]] : 0;
      const cm = Math.cos(m * ph), sm = Math.sin(m * ph), dP = (Pp[n][m] - Pm[n][m]) / (2 * d);
      Br += (n + 1) * k * (g * cm + h * sm) * P[n][m];
      Bt -= k * (g * cm + h * sm) * dP;
      Bp += k * m * (g * sm - h * cm) * P[n][m] / s;
    }
  }
  return { Br: Br / 1000, Bt: Bt / 1000, Bp: Bp / 1000, F: Math.hypot(Br, Bt, Bp) / 1000 };
}

/** Precomputed Legendre rows and longitude terms for a regular grid (row 0 = 90°S, column 0 = 180°W). */
export function makeGrid(N, step) {
  const nlat = Math.round(180 / step) + 1, nlon = Math.round(360 / step) + 1, d = 1e-6;
  const rows = [];
  for (let j = 0; j < nlat; j++) {
    const th = (90 - clampLat(-90 + j * step)) * Math.PI / 180;
    const P = legendre(N, th), Pp = legendre(N, th + d), Pm = legendre(N, th - d);
    rows.push({ P, dP: P.map((row, n) => row.map((_, m) => (Pp[n][m] - Pm[n][m]) / (2 * d))), sin: Math.sin(th) });
  }
  const cosm = [], sinm = [];
  for (let m = 0; m <= N; m++) {
    cosm.push(Float64Array.from({ length: nlon }, (_, i) => Math.cos(m * (-180 + i * step) * Math.PI / 180)));
    sinm.push(Float64Array.from({ length: nlon }, (_, i) => Math.sin(m * (-180 + i * step) * Math.PI / 180)));
  }
  return { N, step, nlat, nlon, rows, cosm, sinm, idx: coefficientIndex(N), out: new Float32Array(nlat * nlon) };
}

/**
 * Fill grid.out with the field at radius r (km): quantity 'F' (total intensity) or 'Br' (radial), in µT.
 * The sum is separable: for each latitude row, collapse over n first, then sum over m per longitude.
 */
export function computeGrid(grid, c, r, quantity) {
  const { N, nlat, nlon, rows, cosm, sinm, out } = grid, { gi, hi } = grid.idx;
  const radialOnly = quantity === 'Br';
  const k = Float64Array.from({ length: N + 1 }, (_, n) => (A / r) ** (n + 2));
  const ar = new Float64Array(N + 1), br = new Float64Array(N + 1), at = new Float64Array(N + 1),
    bt = new Float64Array(N + 1), ap = new Float64Array(N + 1), bp = new Float64Array(N + 1);
  for (let j = 0; j < nlat; j++) {
    const { P, dP, sin } = rows[j];
    ar.fill(0); br.fill(0); at.fill(0); bt.fill(0); ap.fill(0); bp.fill(0);
    for (let n = 1; n <= N; n++) for (let m = 0; m <= n; m++) {
      const g = c[gi[n][m]], h = m ? c[hi[n][m]] : 0;
      ar[m] += (n + 1) * k[n] * g * P[n][m]; br[m] += (n + 1) * k[n] * h * P[n][m];
      at[m] -= k[n] * g * dP[n][m];          bt[m] -= k[n] * h * dP[n][m];
      ap[m] += k[n] * m * g * P[n][m] / sin; bp[m] += k[n] * m * h * P[n][m] / sin;
    }
    for (let i = 0; i < nlon; i++) {
      let Br = 0, Bt = 0, Bp = 0;
      for (let m = 0; m <= N; m++) {
        const cm = cosm[m][i], sm = sinm[m][i];
        Br += ar[m] * cm + br[m] * sm;
        if (!radialOnly) { Bt += at[m] * cm + bt[m] * sm; Bp += ap[m] * sm - bp[m] * cm; }
      }
      out[j * nlon + i] = radialOnly ? Br / 1000 : Math.sqrt(Br * Br + Bt * Bt + Bp * Bp) / 1000;
    }
  }
  return out;
}

/** Great-circle distance in km on a sphere of radius A between [lat, lon] pairs in degrees. */
export function gcKm(a, b) {
  const r = Math.PI / 180, p1 = a[0] * r, p2 = b[0] * r, dl = (b[1] - a[1]) * r;
  return 2 * A * Math.asin(Math.sqrt(Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2));
}
