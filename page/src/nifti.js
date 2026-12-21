// SPDX-License-Identifier: Apache-2.0
// Minimal NIfTI-1 reader: dims, voxel data and the voxel-to-mm affine (row-major 4x4).
// Works for any axis order and voxel size because the affine is used as stored.

export async function gunzipIfNeeded(buf) {
  const b = new Uint8Array(buf);
  if (b.length > 2 && b[0] === 0x1f && b[1] === 0x8b) {
    const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
    return await new Response(stream).arrayBuffer();
  }
  return buf;
}

const TYPES = {
  2: Uint8Array, 4: Int16Array, 8: Int32Array, 16: Float32Array, 64: Float64Array,
  256: Int8Array, 512: Uint16Array, 768: Uint32Array,
};

function quatAffine(dv, le, pixdim) {
  const b = dv.getFloat32(256, le), c = dv.getFloat32(260, le), d = dv.getFloat32(264, le);
  const qx = dv.getFloat32(268, le), qy = dv.getFloat32(272, le), qz = dv.getFloat32(276, le);
  const a = Math.sqrt(Math.max(0, 1 - (b * b + c * c + d * d)));
  const qfac = pixdim[0] < 0 ? -1 : 1;
  const dx = pixdim[1], dy = pixdim[2], dz = pixdim[3] * qfac;
  const R = [
    [a * a + b * b - c * c - d * d, 2 * (b * c - a * d), 2 * (b * d + a * c)],
    [2 * (b * c + a * d), a * a + c * c - b * b - d * d, 2 * (c * d - a * b)],
    [2 * (b * d - a * c), 2 * (c * d + a * b), a * a + d * d - c * c - b * b],
  ];
  return [
    [R[0][0] * dx, R[0][1] * dy, R[0][2] * dz, qx],
    [R[1][0] * dx, R[1][1] * dy, R[1][2] * dz, qy],
    [R[2][0] * dx, R[2][1] * dy, R[2][2] * dz, qz],
    [0, 0, 0, 1],
  ];
}

export function parseNifti(buf) {
  const dv = new DataView(buf);
  let le = true;
  if (dv.getInt32(0, true) !== 348) {
    if (dv.getInt32(0, false) !== 348) throw new Error("Not a NIfTI-1 file.");
    le = false;
  }
  const ndim = dv.getInt16(40, le);
  if (ndim < 3) throw new Error("Need a 3D volume.");
  const dims = [dv.getInt16(42, le), dv.getInt16(44, le), dv.getInt16(46, le)];
  const datatype = dv.getInt16(70, le);
  const Type = TYPES[datatype];
  if (!Type) throw new Error("Unsupported voxel type " + datatype);
  const pixdim = [];
  for (let i = 0; i < 4; i++) pixdim.push(dv.getFloat32(76 + 4 * i, le));
  const voxOffset = Math.round(dv.getFloat32(108, le));
  const qformCode = dv.getInt16(252, le), sformCode = dv.getInt16(254, le);
  let affine;
  if (sformCode > 0) {
    affine = [0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => dv.getFloat32(280 + 16 * r + 4 * c, le)));
    affine.push([0, 0, 0, 1]);
  } else if (qformCode > 0) {
    affine = quatAffine(dv, le, pixdim);
  } else {
    affine = [[pixdim[1], 0, 0, 0], [0, pixdim[2], 0, 0], [0, 0, pixdim[3], 0], [0, 0, 0, 1]];
  }
  const n = dims[0] * dims[1] * dims[2];
  let data;
  const bytes = Type.BYTES_PER_ELEMENT;
  if (le && voxOffset % bytes === 0) {
    data = new Type(buf, voxOffset, n);
  } else {
    data = new Type(n);
    const get = { 2: "getUint8", 4: "getInt16", 8: "getInt32", 16: "getFloat32", 64: "getFloat64", 256: "getInt8", 512: "getUint16", 768: "getUint32" }[datatype];
    for (let i = 0; i < n; i++) data[i] = dv[get](voxOffset + i * bytes, le);
  }
  return { dims, data, affine };
}
