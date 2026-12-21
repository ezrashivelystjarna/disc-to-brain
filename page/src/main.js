// SPDX-License-Identifier: Apache-2.0
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import labels from "../../labels.json";
import { gunzipIfNeeded, parseNifti } from "./nifti.js";
import { brainMesh } from "./mesh.js";
import { toBinaryStl, STL_FILE_NAME } from "./stl.js";

// labels.json says what is meshed: every label with mesh:true (all but 0 and 24).
const MESH_IDS = labels.labels.filter((l) => l.mesh).map((l) => l.id);

const $ = (id) => document.getElementById(id);
const status = (t) => { $("status").textContent = t; };
const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const canvas = $("view");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 1, 5000);
camera.up.set(0, 0, 1);
const controls = new OrbitControls(camera, canvas);
let mesh = null, current = null;

function resize() {
  const r = canvas.getBoundingClientRect();
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / Math.max(1, r.height);
  camera.updateProjectionMatrix();
  draw();
}
function draw() {
  scene.background = new THREE.Color(token("--fr-surface"));
  renderer.render(scene, camera);
}
controls.addEventListener("change", draw);
window.addEventListener("resize", resize);

const light = new THREE.Color(token("--fr-bg"));
scene.add(new THREE.HemisphereLight(light, new THREE.Color(token("--fr-muted")), 1.6));
const key = new THREE.DirectionalLight(light, 2.2);
key.position.set(1, 2, 3);
scene.add(key);

const state = { timings: {}, stlBytes: 0, triangles: 0, error: null, ready: false };
window.__d2b = state;
const now = () => performance.now();
const nextFrame = () => new Promise((res) => requestAnimationFrame(() => res()));

async function openFile(file) {
  try {
    state.ready = false; state.error = null; state.timings = {};
    $("export").disabled = true;
    status("Reading " + file.name + " ...");
    let t = now();
    const raw = await gunzipIfNeeded(await file.arrayBuffer());
    state.timings.load_ms = now() - t;

    t = now();
    const vol = parseNifti(raw);
    state.timings.parse_ms = now() - t;

    status("Building the brain surface ...");
    await nextFrame();
    t = now();
    const geo = brainMesh(vol, MESH_IDS);
    state.timings.mesh_ms = now() - t;

    t = now();
    if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(geo.positions, 3));
    g.setIndex(new THREE.BufferAttribute(geo.indices, 1));
    g.computeVertexNormals();
    g.computeBoundingBox();
    const c = new THREE.Vector3();
    g.boundingBox.getCenter(c);
    const size = g.boundingBox.getSize(new THREE.Vector3()).length();
    mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: new THREE.Color(token("--fr-series-1")), roughness: 0.6, metalness: 0 }));
    scene.add(mesh);
    controls.target.copy(c);
    camera.position.set(c.x, c.y + size * 1.6, c.z + size * 0.2);
    camera.far = size * 20;
    controls.update();
    resize();
    await nextFrame();
    state.timings.first_frame_ms = now() - t;

    current = geo;
    state.triangles = geo.indices.length / 3;
    $("export").disabled = false;
    status(state.triangles.toLocaleString("en") + " triangles. Ready to save.");
    state.ready = true;
  } catch (e) {
    state.error = String(e && e.message || e);
    status("Could not use this file: " + state.error);
  }
}

function exportStl() {
  const t = now();
  const buf = toBinaryStl(current.positions, current.indices);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "model/stl" }));
  a.download = STL_FILE_NAME;
  document.body.appendChild(a);
  a.click();
  a.remove();
  state.stlBytes = buf.byteLength;
  state.timings.export_ms = now() - t;
  status("Saved " + STL_FILE_NAME + " (" + (buf.byteLength / 1e6).toFixed(1) + " MB).");
}

$("file").addEventListener("change", (e) => { if (e.target.files[0]) openFile(e.target.files[0]); });
$("export").addEventListener("click", exportStl);
resize();
