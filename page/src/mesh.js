// SPDX-License-Identifier: Apache-2.0
// Whole-brain mesh from a label volume, in millimetres.
// Same recipe as scripts/brain_parts.py: every meshed label, fill holes, keep the largest
// piece, light blur (sigma 0.5 voxel), surface at 0.5. The surface is extracted with surface
// nets, which shares vertices between faces so the result is closed by construction.

const PAD = 3;

// Mask over the bounding box of the wanted labels, padded with empty voxels.
export function buildMask(vol, wanted) {
  const [nx, ny, nz] = vol.dims;
  const lo = [nx, ny, nz], hi = [-1, -1, -1];
  const d = vol.data;
  let i = 0;
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) {
    if (wanted[d[i]]) {
      if (x < lo[0]) lo[0] = x; if (x > hi[0]) hi[0] = x;
      if (y < lo[1]) lo[1] = y; if (y > hi[1]) hi[1] = y;
      if (z < lo[2]) lo[2] = z; if (z > hi[2]) hi[2] = z;
    }
  }
  if (hi[0] < 0) throw new Error("No brain labels found in this file.");
  const dims = [hi[0] - lo[0] + 1 + 2 * PAD, hi[1] - lo[1] + 1 + 2 * PAD, hi[2] - lo[2] + 1 + 2 * PAD];
  const mask = new Uint8Array(dims[0] * dims[1] * dims[2]);
  const origin = [lo[0] - PAD, lo[1] - PAD, lo[2] - PAD];
  for (let z = lo[2]; z <= hi[2]; z++) for (let y = lo[1]; y <= hi[1]; y++) for (let x = lo[0]; x <= hi[0]; x++) {
    if (wanted[d[x + nx * (y + ny * z)]]) {
      mask[(x - origin[0]) + dims[0] * ((y - origin[1]) + dims[1] * (z - origin[2]))] = 1;
    }
  }
  return { mask, dims, origin };
}

const NB = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

// Flood the outside from the corner (the box is padded, so the corner is outside); whatever is
// not reached and not already set is a hole and becomes set.
export function fillHoles(mask, dims) {
  const [X, Y, Z] = dims;
  const seen = new Uint8Array(mask.length);
  const q = new Int32Array(mask.length);
  let h = 0, t = 0;
  seen[0] = 1; q[t++] = 0;
  while (h < t) {
    const p = q[h++];
    const x = p % X, y = ((p / X) | 0) % Y, z = (p / (X * Y)) | 0;
    for (const [a, b, c] of NB) {
      const xx = x + a, yy = y + b, zz = z + c;
      if (xx < 0 || yy < 0 || zz < 0 || xx >= X || yy >= Y || zz >= Z) continue;
      const k = xx + X * (yy + Y * zz);
      if (!seen[k] && !mask[k]) { seen[k] = 1; q[t++] = k; }
    }
  }
  for (let i = 0; i < mask.length; i++) mask[i] = seen[i] ? 0 : 1;
}

// Keep the biggest 6-connected piece.
export function largestComponent(mask, dims) {
  const [X, Y, Z] = dims;
  const comp = new Int32Array(mask.length);
  const q = new Int32Array(mask.length);
  let best = 0, bestSize = 0, id = 0;
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || comp[s]) continue;
    id++;
    let h = 0, t = 0;
    comp[s] = id; q[t++] = s;
    while (h < t) {
      const p = q[h++];
      const x = p % X, y = ((p / X) | 0) % Y, z = (p / (X * Y)) | 0;
      for (const [a, b, c] of NB) {
        const xx = x + a, yy = y + b, zz = z + c;
        if (xx < 0 || yy < 0 || zz < 0 || xx >= X || yy >= Y || zz >= Z) continue;
        const k = xx + X * (yy + Y * zz);
        if (mask[k] && !comp[k]) { comp[k] = id; q[t++] = k; }
      }
    }
    if (t > bestSize) { bestSize = t; best = id; }
  }
  for (let i = 0; i < mask.length; i++) mask[i] = comp[i] === best ? 1 : 0;
  return bestSize;
}

function kernel(sigma) {
  const r = Math.ceil(4 * sigma);
  const k = new Float32Array(2 * r + 1);
  let s = 0;
  for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)); s += k[i + r]; }
  for (let i = 0; i < k.length; i++) k[i] /= s;
  return k;
}

// Separable gaussian blur; values outside the box count as 0.
export function blur(mask, dims, sigma) {
  const [X, Y, Z] = dims;
  const k = kernel(sigma), r = (k.length - 1) / 2;
  let src = Float32Array.from(mask);
  let dst = new Float32Array(src.length);
  const strides = [1, X, X * Y];
  for (let axis = 0; axis < 3; axis++) {
    const n = dims[axis], st = strides[axis];
    for (let z = 0; z < Z; z++) for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) {
      const c = [x, y, z][axis];
      const p = x + X * (y + Y * z);
      let acc = 0;
      for (let j = -r; j <= r; j++) {
        const cc = c + j;
        if (cc < 0 || cc >= n) continue;
        acc += k[j + r] * src[p + j * st];
      }
      dst[p] = acc;
    }
    [src, dst] = [dst, src];
  }
  return src;
}

const CORNERS = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
// Six tetrahedra per cube, all sharing the 0-7 diagonal. Every cube is cut the same way, so
// neighbouring cubes agree on their shared faces and the surface has no gaps or non-manifold edges.
const TETS = [[0, 1, 3, 7], [0, 1, 5, 7], [0, 2, 3, 7], [0, 2, 6, 7], [0, 4, 5, 7], [0, 4, 6, 7]];

// Marching tetrahedra at level `iso`: always closed and manifold on a padded field. Returns
// positions in field-index coordinates and triangle indices (outward-facing).
export function marchingTets(f, dims, iso) {
  const [X, Y, Z] = dims;
  const N = X * Y * Z;
  const edgeVertex = new Map();
  const pos = [];
  const idx = [];
  const cornerIdx = new Int32Array(8);
  const vals = new Float32Array(8);
  const cp = [0, 0, 0];

  const vertexOn = (ca, cb) => {
    let ga = cornerIdx[ca], gb = cornerIdx[cb];
    let la = ca, lb = cb;
    if (ga > gb) { [ga, gb] = [gb, ga]; [la, lb] = [lb, la]; }
    const key = ga * N + gb;
    let v = edgeVertex.get(key);
    if (v === undefined) {
      const va = vals[la], vb = vals[lb];
      const t = (iso - va) / (vb - va);
      v = pos.length / 3;
      pos.push(
        cp[0] + CORNERS[la][0] + t * (CORNERS[lb][0] - CORNERS[la][0]),
        cp[1] + CORNERS[la][1] + t * (CORNERS[lb][1] - CORNERS[la][1]),
        cp[2] + CORNERS[la][2] + t * (CORNERS[lb][2] - CORNERS[la][2]));
      edgeVertex.set(key, v);
    }
    return v;
  };
  const corner = (c) => CORNERS[c];
  // Emit triangle (a,b,c) facing away from the inside reference point (rx,ry,rz).
  const emit = (a, b, c, rx, ry, rz) => {
    const ax = pos[3 * a], ay = pos[3 * a + 1], az = pos[3 * a + 2];
    const ux = pos[3 * b] - ax, uy = pos[3 * b + 1] - ay, uz = pos[3 * b + 2] - az;
    const vx = pos[3 * c] - ax, vy = pos[3 * c + 1] - ay, vz = pos[3 * c + 2] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * (ax - rx) + ny * (ay - ry) + nz * (az - rz) >= 0) idx.push(a, b, c); else idx.push(a, c, b);
  };

  for (let z = 0; z < Z - 1; z++) for (let y = 0; y < Y - 1; y++) for (let x = 0; x < X - 1; x++) {
    let any = 0, all = 1;
    for (let c = 0; c < 8; c++) {
      const g = (x + CORNERS[c][0]) + X * ((y + CORNERS[c][1]) + Y * (z + CORNERS[c][2]));
      cornerIdx[c] = g;
      const v = f[g];
      vals[c] = v;
      if (v >= iso) any = 1; else all = 0;
    }
    if (!any || all) continue;
    cp[0] = x; cp[1] = y; cp[2] = z;
    for (const tet of TETS) {
      const inside = [], outside = [];
      for (const c of tet) (vals[c] >= iso ? inside : outside).push(c);
      if (inside.length === 0 || outside.length === 0) continue;
      const rc = inside.map((c) => corner(c));
      const rx = cp[0] + rc.reduce((s, q) => s + q[0], 0) / rc.length;
      const ry = cp[1] + rc.reduce((s, q) => s + q[1], 0) / rc.length;
      const rz = cp[2] + rc.reduce((s, q) => s + q[2], 0) / rc.length;
      if (inside.length === 1) {
        const [i] = inside;
        emit(vertexOn(i, outside[0]), vertexOn(i, outside[1]), vertexOn(i, outside[2]), rx, ry, rz);
      } else if (outside.length === 1) {
        const [o] = outside;
        emit(vertexOn(inside[0], o), vertexOn(inside[1], o), vertexOn(inside[2], o), rx, ry, rz);
      } else {
        const [a, b] = inside, [c, d] = outside;
        const ac = vertexOn(a, c), ad = vertexOn(a, d), bd = vertexOn(b, d), bc = vertexOn(b, c);
        emit(ac, ad, bd, rx, ry, rz);
        emit(ac, bd, bc, rx, ry, rz);
      }
    }
  }
  return { positions: Float32Array.from(pos), indices: Uint32Array.from(idx) };
}

function det3(a) {
  return a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1])
       - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0])
       + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
}

// Which labels to mesh comes from labels.json (mesh: true). Returns millimetre geometry.
export function brainMesh(vol, meshLabelIds) {
  const wanted = new Uint8Array(65536);
  for (const id of meshLabelIds) wanted[id] = 1;
  const { mask, dims, origin } = buildMask(vol, wanted);
  fillHoles(mask, dims);
  largestComponent(mask, dims);
  const field = blur(mask, dims, 0.5);
  const { positions, indices } = marchingTets(field, dims, 0.5);
  const A = vol.affine;
  const out = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i] + origin[0], y = positions[i + 1] + origin[1], z = positions[i + 2] + origin[2];
    out[i] = A[0][0] * x + A[0][1] * y + A[0][2] * z + A[0][3];
    out[i + 1] = A[1][0] * x + A[1][1] * y + A[1][2] * z + A[1][3];
    out[i + 2] = A[2][0] * x + A[2][1] * y + A[2][2] * z + A[2][3];
  }
  // A mirrored affine (negative determinant) reverses triangle winding; put it back.
  if (det3(A) < 0) {
    for (let i = 0; i < indices.length; i += 3) { const t = indices[i + 1]; indices[i + 1] = indices[i + 2]; indices[i + 2] = t; }
  }
  return { positions: out, indices };
}
