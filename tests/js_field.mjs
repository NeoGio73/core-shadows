// Evaluates docs/geofield.js on the browser's data file, for the Python tests to compare.
// Usage: node tests/js_field.mjs  -> JSON on stdout
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { A, RC, fieldAt, makeGrid, computeGrid, gcKm } from '../docs/geofield.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const core = JSON.parse(readFileSync(join(root, 'docs/data/core_field.json'), 'utf8'));
const N = core.nmax, times = [1999.0, 2020.0, 2025.0];
const points = [[0, 0], [45, -100], [-26, -55], [80, 120], [-60, 30], [10, 170]];
const out = { N, times, points, field: {}, grid: {}, gc: gcKm([0, 0], [0, 90]) };
for (const t of times) {
  const c = core.coeffs[core.times.indexOf(t)];
  out.field[t] = points.map(([la, lo]) => ({ surface: fieldAt(c, N, la, lo, A), core: fieldAt(c, N, la, lo, RC) }));
  const g = makeGrid(N, 5);
  out.grid[t] = { F: Array.from(computeGrid(g, c, A, 'F')), Br: Array.from(computeGrid(g, c, RC, 'Br')) };
}
process.stdout.write(JSON.stringify(out));
