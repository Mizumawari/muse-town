// main.js — Three.jsの3D島、住人の生活アニメーション、UI配線。
// 日常アニメーションはクライアント側だけで回す（定期更新・外部送信なし）。
import * as THREE from 'three';
import * as room from './room.js';
import * as friends from './friends.js';
import * as life from './life.js';
import * as nav from './nav.js';
import {
  OPTIONS, RESIDENT_LOOKS, buildCharacter, makeMaterial, sanitizeParams,
  randomParams, encodeCard, decodeCard, loadPlayer, savePlayer, loadSlots, saveSlot,
  setMaterialQuality, setDuskFactor,
} from './characters.js';

const $ = (sel) => document.querySelector(sel);
const ISLAND_R = 5.2;
const POND = { x: 2.9, z: 1.1, r: 1.05 };
const GARDEN_POS = { x: 2.9, z: -2.5 };
const MAILBOX_POS = { x: 3.4, z: 2.5 };
const DESK_POS = { x: -1.45, z: 1.15 }; // nav.js の desk と同じ

// ---------- 画面内トースト通知 & 安全な2段階確認 ----------
let toastTimer = null;
function showToast(message, ms = 3200) {
  const node = $('#toast');
  if (!node) return;
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, ms);
}

function bindTwoStepConfirm(btn, confirmLabel, onConfirm) {
  let armedUntil = 0;
  let resetTimer = null;
  const originalText = btn.textContent;
  btn.addEventListener('click', () => {
    const now = performance.now();
    if (now < armedUntil) {
      armedUntil = 0;
      clearTimeout(resetTimer);
      btn.textContent = originalText;
      btn.classList.remove('confirming');
      onConfirm();
      return;
    }
    armedUntil = now + 3800;
    btn.textContent = confirmLabel;
    btn.classList.add('confirming');
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => {
      armedUntil = 0;
      btn.textContent = originalText;
      btn.classList.remove('confirming');
    }, 3800);
  });
}

// Three.jsの子要素をリークなく破棄する（共有gradientMapは破棄しない）
function disposeMaterial(m) {
  if (!m) return;
  if (Array.isArray(m)) { m.forEach(disposeMaterial); return; }
  if (m.map) m.map.dispose();
  m.dispose();
}
function disposeChildren(group) {
  while (group.children.length) {
    const child = group.children[0];
    group.remove(child);
    child.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) disposeMaterial(obj.material);
    });
  }
}

// ---------- シーン基本 ----------
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch {
  $('#webgl-fallback').hidden = false;
}

if (renderer) renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe8f5, 18, 42);
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 120);

const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x8fbf7a, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d8, 1.6);
sun.position.set(6, 10, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.radius = 5;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
sun.shadow.camera.left = sun.shadow.camera.bottom = -8;
sun.shadow.camera.right = sun.shadow.camera.top = 8;
scene.add(sun);
const IS_MODERN_LIGHT = Number(THREE.REVISION || 160) >= 155;
const windowLight = new THREE.PointLight(0xffb866, 0, 4.8, 2);
windowLight.position.set(-2.65, 1.05, -1.75);
scene.add(windowLight);
const gardenLight = new THREE.PointLight(0xffd98e, 0, 2.8, 2);
gardenLight.position.set(GARDEN_POS.x + 0.55, 0.55, GARDEN_POS.z + 0.45);
scene.add(gardenLight);

const uTime = { value: 0 };
const uQuality = { value: 1 }; // 1=high, 0=light

// ---------- 空シェーダー（グラデーション＋太陽/月のグロー＋星＋雲） ----------
const skyUniforms = {
  uTop: { value: new THREE.Color(0x6db9e8) },
  uBottom: { value: new THREE.Color(0xd8f2fb) },
  uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3) },
  uSunColor: { value: new THREE.Color(0xfff3c4) },
  uNight: { value: 0 },
  uQuality,
  uTime,
};
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(55, 32, 20),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uTop; uniform vec3 uBottom;
      uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uNight;
      uniform float uQuality; uniform float uTime;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
      float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
                   mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float a = 0.5, v = 0.0;
        for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = p * 2.03 + 17.0; a *= 0.5; }
        return v;
      }
      void main() {
        float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = mix(uBottom, uTop, pow(h, 0.75));
        float d = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
        col += uSunColor * (pow(d, 220.0) * 1.2 + pow(d, 8.0) * 0.35);
        vec3 cell = floor(vDir * 90.0);
        float hs = hash(cell);
        float hp = hash(cell + 17.0);
        float tw = 0.8 + 0.2 * sin(uTime * (0.5 + hp * 0.6) + hp * 400.0);
        float star = step(0.998, hs) * uNight * smoothstep(0.05, 0.4, vDir.y) * tw;
        col += vec3(star);
        if (uQuality > 0.5 && vDir.y > 0.0 && uNight < 0.98) {
          vec2 cuv = vDir.xz / (vDir.y + 0.25) * 1.3 + vec2(uTime * 0.012, uTime * 0.004);
          float n = fbm(cuv);
          float cover = smoothstep(0.48, 0.78, n);
          float lowBand = 1.0 - smoothstep(0.08, 0.65, vDir.y);
          float cloud = cover * mix(0.15, 1.0, lowBand) * smoothstep(0.0, 0.08, vDir.y);
          float dusk = 1.0 - smoothstep(0.1, 0.5, uSunDir.y);
          vec3 ccol = mix(vec3(1.0), uSunColor * 1.05, clamp(dusk * 0.7, 0.0, 1.0));
          ccol *= 0.85 + 0.15 * smoothstep(0.4, 0.8, n);
          col = mix(col, ccol, cloud * 0.8 * (1.0 - uNight * 0.95));
        }
        float horizonGlow = pow(1.0 - abs(vDir.y), 6.0) * max(dot(normalize(vec3(vDir.x, 0.0, vDir.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0);
        col += uSunColor * horizonGlow * 0.35 * (1.0 - uNight * 0.6);
        float haze = 1.0 - smoothstep(0.0, 0.22, abs(vDir.y));
        col = mix(col, uBottom, haze * 0.6);
        gl_FragColor = vec4(col, 1.0);
      }`,
  }),
);
scene.add(sky);

// ---------- 島 ----------
function mat(color, opts) { return makeMaterial(THREE, color, opts); }

// 手続き質感テクスチャ（木目・紙・陶器・芝・土・瓦）。色に掛ける白基調の濃淡だけ。
const surfaceTexCache = {};
function surfaceTexture(kind) {
  if (surfaceTexCache[kind]) return surfaceTexCache[kind];
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 128, 128);
  const rnd = (seed) => { const x = Math.sin(seed * 127.1) * 43758.5453; return x - Math.floor(x); };
  if (kind === 'wood') {
    for (let y = 0; y < 128; y += 2) {
      const wave = Math.sin(y * 0.55) * 3 + Math.sin(y * 0.13) * 5;
      ctx.fillStyle = `rgba(120,72,32,${0.10 + 0.10 * Math.abs(Math.sin(y * 0.4))})`;
      ctx.fillRect(0, y + wave * 0.2, 128, 1.4);
    }
    for (let i = 0; i < 5; i++) {
      ctx.strokeStyle = 'rgba(100,58,26,0.35)';
      ctx.beginPath();
      ctx.ellipse(rnd(i + 3) * 128, rnd(i + 9) * 128, 7, 3.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (kind === 'paper') {
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(160,140,110,${0.04 + rnd(i) * 0.06})`;
      ctx.fillRect(rnd(i + 40) * 128, rnd(i + 80) * 128, 1.6, 1.6);
    }
  } else if (kind === 'ceramic') {
    for (let x = 0; x < 128; x += 4) {
      ctx.fillStyle = `rgba(255,255,255,${0.05 + 0.08 * Math.abs(Math.sin(x * 0.2))})`;
      ctx.fillRect(x, 0, 2, 128);
    }
    ctx.fillStyle = 'rgba(120,90,70,0.10)';
    ctx.fillRect(0, 104, 128, 3);
  } else if (kind === 'grass') {
    for (let i = 0; i < 1400; i++) {
      const x = rnd(i + 7) * 128, y = rnd(i + 21) * 128;
      ctx.strokeStyle = `rgba(46,110,40,${0.12 + rnd(i + 5) * 0.2})`;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rnd(i + 2) - 0.5) * 3, y - 3 - rnd(i) * 4); ctx.stroke();
    }
  } else if (kind === 'soil') {
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = `rgba(70,44,24,${0.08 + rnd(i) * 0.16})`;
      ctx.beginPath();
      ctx.arc(rnd(i + 11) * 128, rnd(i + 31) * 128, 1 + rnd(i + 3) * 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'tile') {
    for (let y = 0; y < 128; y += 21) {
      ctx.fillStyle = 'rgba(90,40,24,0.22)';
      ctx.fillRect(0, y, 128, 3);
      ctx.fillStyle = 'rgba(255,235,220,0.16)';
      ctx.fillRect(0, y + 3, 128, 3);
    }
    for (let x = 0; x < 128; x += 16) {
      ctx.fillStyle = 'rgba(90,40,24,0.12)';
      ctx.fillRect(x, 0, 2, 128);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  surfaceTexCache[kind] = tex;
  return tex;
}
function texturedMat(color, kind, opts = {}) {
  return mat(color, { ...opts, map: surfaceTexture(kind) });
}
function box(w, h, d, color, x, y, z, opts) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), opts?.texture ? texturedMat(color, opts.texture, opts) : mat(color, opts));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}
function cyl(rt, rb, h, color, x, y, z, seg = 24, opts) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), opts?.texture ? texturedMat(color, opts.texture, opts) : mat(color, opts));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}

const island = new THREE.Group();
scene.add(island);
island.add(cyl(ISLAND_R, ISLAND_R * 0.55, 1.6, '#b08968', 0, -0.85, 0, 48, { texture: 'soil' }));
const grass = cyl(ISLAND_R, ISLAND_R, 0.18, '#8fce6e', 0, -0.09, 0, 48, { texture: 'grass', fuzz: 0.18 });
grass.receiveShadow = true;
island.add(grass);
for (let i = 0; i < 7; i++) {
  const t = i / 6;
  const stone = cyl(0.34, 0.38, 0.06, '#e8dcc8', -2.6 + t * 5.4, 0.03, 2.5 - Math.sin(t * Math.PI) * 0.9, 10);
  island.add(stone);
}

// 地面タップ時の歩行波紋リング
const tapRingMat = new THREE.MeshBasicMaterial({
  color: 0xfffdf5, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false,
});
const tapRing = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.22, 24), tapRingMat);
tapRing.rotation.x = -Math.PI / 2;
tapRing.position.y = 0.04;
tapRing.visible = false;
scene.add(tapRing);
let tapRingT = 1;

// ---------- 池シェーダー（空と時間帯の映り込み＋波紋） ----------
const pondUniforms = {
  uTime,
  uQuality,
  uDeep: { value: new THREE.Color(0x3d8fa8) },
  uShallow: { value: new THREE.Color(0xa8e0ea) },
  uSkyColor: { value: new THREE.Color(0xd8f2fb) },
  uSunColor: { value: new THREE.Color(0xfff3c4) },
  uNight: { value: 0 },
};
const pond = new THREE.Mesh(
  new THREE.CircleGeometry(POND.r, 40),
  new THREE.ShaderMaterial({
    transparent: true,
    uniforms: pondUniforms,
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime; uniform float uQuality; uniform float uNight;
      uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSkyColor; uniform vec3 uSunColor;
      void main() {
        vec2 p = vUv - 0.5;
        float r = length(p) * 2.0;
        float ripple = sin(r * 20.0 - uTime * 2.0) * 0.5 + 0.5;
        vec3 baseShallow = mix(uShallow, vec3(0.24, 0.42, 0.62), uNight * 0.78);
        vec3 baseDeep = mix(uDeep, vec3(0.10, 0.20, 0.36), uNight * 0.82);
        vec3 col = mix(baseShallow, baseDeep, smoothstep(0.12, 1.0, r));
        // 空の色を水面にほんのり映す
        col = mix(col, uSkyColor, 0.22 * (1.0 - r * 0.45));
        if (uQuality > 0.5) {
          float ripple2 = sin((p.x * 1.2 + p.y * 0.9) * 28.0 + uTime * 1.35) * 0.5 + 0.5;
          float glint = pow(ripple * ripple2, 3.2);
          // 昼〜夕方は太陽色、夜は月明かりのきらめき
          vec3 glintCol = mix(uSunColor, vec3(0.86, 0.92, 1.0), uNight * 0.7);
          col += glintCol * glint * (0.38 - uNight * 0.12);
        } else {
          col += uSunColor * pow(ripple, 4.0) * 0.18;
        }
        if (uQuality > 0.5) {
          float caustic = pow(sin(p.x * 46.0 + uTime * 1.1) * sin(p.y * 42.0 - uTime * 0.9), 2.0);
          col += vec3(0.75, 0.95, 1.0) * caustic * 0.10 * (1.0 - uNight * 0.6);
        }
        float foam = smoothstep(0.86, 0.97, r) * (0.5 + 0.5 * sin(r * 60.0 - uTime * 2.4));
        col = mix(col, vec3(0.97, 1.0, 1.0), foam * 0.35);
        float alpha = 0.90 * smoothstep(1.0, 0.91, r);
        gl_FragColor = vec4(col, alpha);
      }`,
  }),
);
pond.rotation.x = -Math.PI / 2;
pond.position.set(POND.x, 0.045, POND.z);
island.add(pond);
for (let i = 0; i < 10; i++) {
  const a = (i / 10) * Math.PI * 2;
  const s = new THREE.Mesh(new THREE.SphereGeometry(0.13 + (i % 3) * 0.04, 10, 8), mat('#cbbfa8'));
  s.position.set(POND.x + Math.cos(a) * POND.r, 0.05, POND.z + Math.sin(a) * POND.r);
  s.scale.y = 0.6;
  s.castShadow = true;
  island.add(s);
}

// ---------- 木（風でそよぐ頂点シェーダー） ----------
function swayMaterial(color) {
  const m = mat(color);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float swayPhase = position.x * 3.0 + position.z * 2.0;
        transformed.x += sin(uTime * 1.6 + swayPhase + position.y * 2.0) * 0.03 * max(position.y, 0.0);
        transformed.z += cos(uTime * 1.3 + swayPhase) * 0.02 * max(position.y, 0.0);`);
    const rimInject = m.userData.rimInject;
    if (rimInject) rimInject(shader);
  };
  return m;
}
function tree(x, z, scale = 1, leafColor = '#5da85e') {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  g.add(cyl(0.11, 0.16, 0.9, '#8a5a3b', 0, 0.45, 0, 10));
  const leafMat = swayMaterial(leafColor);
  for (const [lx, ly, lz, r] of [[0, 1.35, 0, 0.62], [-0.42, 1.05, 0.1, 0.42], [0.42, 1.08, -0.08, 0.45]]) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 16), leafMat);
    ball.position.set(lx, ly, lz);
    ball.castShadow = true;
    g.add(ball);
  }
  island.add(g);
  return g;
}
tree(-4.1, -2.6, 1.15);
tree(4.3, -2.9, 1.0, '#6fbf6a');
tree(-4.4, 1.6, 0.9, '#7cc47a');
tree(1.4, -4.2, 1.05);
tree(-1.6, -4.3, 0.85, '#a8d86e');

const flowerColors = ['#f7a8b8', '#ffd97a', '#ffffff', '#c3a6e8'];
for (let i = 0; i < 46; i++) {
  const a = Math.random() * Math.PI * 2;
  const r = 1 + Math.random() * (ISLAND_R - 1.4);
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 0.2) continue;
  if (!nav.isWalkable(x, z, 0.05)) continue; // 家や家具の中には咲かせない
  const f = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 8, 8),
    mat(flowerColors[i % flowerColors.length], { rim: 0.5 }),
  );
  f.position.set(x, 0.09, z);
  island.add(f);
}

// ---------- 家と家具 ----------
const house = new THREE.Group();
house.position.set(-3.2, 0, -2.5);
house.rotation.y = 0.5;
house.add(box(1.9, 1.35, 1.6, '#fff3dd', 0, 0.68, 0, { texture: 'paper' }));
const roof = new THREE.Mesh(new THREE.ConeGeometry(1.65, 0.95, 4), texturedMat('#e88a6a', 'tile', { sheen: 0.3 }));
roof.position.y = 1.85;
roof.rotation.y = Math.PI / 4;
roof.scale.set(1, 1, 0.85);
roof.castShadow = true;
house.add(roof);
// 煙突
house.add(box(0.28, 0.52, 0.28, '#c96f53', -0.48, 2.02, -0.22));
house.add(box(0.46, 0.85, 0.06, '#8a5a3b', 0.35, 0.43, 0.82, { texture: 'wood' })); // ドア
const windowMat = new THREE.MeshBasicMaterial({ color: 0xbfe3f2 });
const win = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.05), windowMat);
win.position.set(-0.45, 0.85, 0.82);
house.add(win);
// 玄関まわり（ほとりの家: 水色の表札と足元マット）
house.add(box(0.5, 0.03, 0.32, '#a8d8ea', 0.35, 0.015, 1.02));
house.add(box(0.26, 0.12, 0.03, '#6ab0d8', 0.35, 1.0, 0.84));
island.add(house);

// 煙突の煙とちゃぶ台の湯気（高画質のみゆっくり立ち上る）
const chimneyPuffs = [];
for (let i = 0; i < 5; i++) {
  const puffMat = new THREE.MeshBasicMaterial({ color: 0xfffdf8, transparent: true, opacity: 0, depthWrite: false });
  const puff = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), puffMat);
  house.add(puff);
  chimneyPuffs.push({ mesh: puff, mat: puffMat, seed: i / 5 });
}

// 郵便受け（未読で旗が立つ）
const mailbox = new THREE.Group();
mailbox.position.set(MAILBOX_POS.x, 0, MAILBOX_POS.z);
mailbox.userData.tapKind = 'mailbox';
mailbox.add(cyl(0.05, 0.05, 0.8, '#8a5a3b', 0, 0.4, 0, 8));
mailbox.add(box(0.52, 0.36, 0.36, '#e86a6a', 0, 0.95, 0, { gloss: 0.7, sheen: 0.3 }));
const mailFlag = box(0.05, 0.34, 0.16, '#ffd97a', 0.3, 1.05, 0);
mailbox.add(mailFlag);
island.add(mailbox);

// ちゃぶ台とお茶＋湯気
const chabudai = new THREE.Group();
chabudai.position.set(0.4, 0, 0.9);
chabudai.add(cyl(0.62, 0.62, 0.07, '#c89b6a', 0, 0.30, 0, 28, { texture: 'wood', sheen: 0.35 }));
chabudai.add(cyl(0.09, 0.13, 0.28, '#a87c50', 0, 0.14, 0, 12));
const cupCoords = [[-0.3, 0.15], [0.32, -0.1], [0.05, 0.36]];
for (const [cx, cz] of cupCoords) {
  chabudai.add(cyl(0.09, 0.07, 0.09, '#ffffff', cx, 0.38, cz, 14, { texture: 'ceramic', gloss: 0.85 }));
  chabudai.add(cyl(0.075, 0.075, 0.02, '#7fae5a', cx, 0.425, cz, 14));
}
const teaSteamPuffs = [];
for (let i = 0; i < 3; i++) {
  const sm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
  const sp = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), sm);
  chabudai.add(sp);
  teaSteamPuffs.push({ mesh: sp, mat: sm, cup: cupCoords[i], seed: i * 0.33 });
}
island.add(chabudai);

// 机と動的な紙の山（未読手紙・仮置き改善メモ・確認作業に応じて増減する）
const desk = new THREE.Group();
desk.position.set(DESK_POS.x, 0, DESK_POS.z);
desk.rotation.y = -0.4;
desk.userData.tapKind = 'desk';
desk.add(box(1.1, 0.07, 0.6, '#c89b6a', 0, 0.55, 0, { texture: 'wood', sheen: 0.3 }));
for (const [lx, lz] of [[-0.48, -0.24], [0.48, -0.24], [-0.48, 0.24], [0.48, 0.24]]) {
  desk.add(box(0.07, 0.55, 0.07, '#a87c50', lx, 0.27, lz));
}
desk.add(box(0.34, 0.045, 0.26, '#dcefe4', 0.30, 0.608, 0.05)); // 控えノート
const deskPaperGroup = new THREE.Group();
desk.add(deskPaperGroup);
island.add(desk);

let lastDeskKey = '';
function syncDeskPapers() {
  const w = room.deskWorkload();
  const key = `${w.sheets}:${w.hasProvisional}:${w.needsInspection}`;
  if (key === lastDeskKey) return;
  lastDeskKey = key;
  disposeChildren(deskPaperGroup);
  for (let i = 0; i < w.sheets; i++) {
    const sheet = box(0.40, 0.036, 0.30, i % 2 === 0 ? '#fffdf5' : '#f7f3e6', -0.24, 0.605 + i * 0.038, 0);
    sheet.rotation.y = ((i % 3) - 1) * 0.07;
    deskPaperGroup.add(sheet);
  }
  // 仮置き提案があるときは小さな黄色の栞（付箋）が紙の山から顔を出す
  if (w.hasProvisional) {
    const topY = 0.605 + (w.sheets - 1) * 0.038 + 0.022;
    const tagColor = w.needsInspection ? '#ffd966' : '#a8e0c0';
    const bookmark = box(0.14, 0.015, 0.08, tagColor, -0.02, topY, 0.08);
    bookmark.rotation.y = 0.18;
    deskPaperGroup.add(bookmark);
  }
}

// 本棚
const shelf = new THREE.Group();
shelf.position.set(-2.9, 0, -1.1);
shelf.rotation.y = 0.9;
shelf.add(box(1.0, 1.25, 0.3, '#a87c50', 0, 0.63, 0, { texture: 'wood' }));
const bookColors = ['#e86a6a', '#6a9fe8', '#7fc46a', '#f2c14e', '#b48ae0', '#f29bc4'];
for (let row = 0; row < 3; row++) {
  for (let i = 0; i < 6; i++) {
    shelf.add(box(0.11, 0.3, 0.2, bookColors[(row * 6 + i) % bookColors.length],
      -0.38 + i * 0.15, 0.32 + row * 0.4, 0.08));
  }
}
island.add(shelf);

// カレンダー（予定見守りの定位置）
const calendar = new THREE.Group();
calendar.position.set(2.0, 0, -1.5);
calendar.rotation.y = -0.6;
calendar.add(cyl(0.04, 0.04, 1.1, '#8a5a3b', 0, 0.55, 0, 8));
const calCanvas = document.createElement('canvas');
calCanvas.width = calCanvas.height = 128;
{
  const ctx = calCanvas.getContext('2d');
  ctx.fillStyle = '#fffdf5'; ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#e86a6a'; ctx.fillRect(0, 0, 128, 26);
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 7; c++) {
      ctx.beginPath();
      ctx.arc(14 + c * 17, 44 + r * 20, (r === 1 && c === 3) ? 7 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = (r === 1 && c === 3) ? '#e86a6a' : '#cbbfa8';
      ctx.fill();
    }
}
const calTex = new THREE.CanvasTexture(calCanvas);
calTex.colorSpace = THREE.SRGBColorSpace;
const calBoard = new THREE.Mesh(
  new THREE.BoxGeometry(0.72, 0.72, 0.05),
  [mat('#c89b6a'), mat('#c89b6a'), mat('#c89b6a'), mat('#c89b6a'),
   new THREE.MeshBasicMaterial({ map: calTex }), mat('#c89b6a')],
);
calBoard.position.y = 1.25;
calBoard.castShadow = true;
calendar.add(calBoard);
island.add(calendar);

// 昼寝マット
const napMat = new THREE.Group();
napMat.position.set(-2.2, 0, 2.4);
napMat.rotation.y = 0.4;
napMat.add(box(1.15, 0.09, 0.7, '#a8d8ea', 0, 0.05, 0));
napMat.add(box(0.34, 0.14, 0.5, '#ffffff', -0.36, 0.13, 0));
island.add(napMat);

// 庭（あわいの実験コーナー）と季節の鉢＋多様性の草花
const garden = new THREE.Group();
garden.position.set(GARDEN_POS.x, 0, GARDEN_POS.z);
garden.userData.tapKind = 'garden';
for (let i = 0; i < 7; i++) {
  const a = (i / 7) * Math.PI * 1.5 + 0.4;
  garden.add(box(0.07, 0.42, 0.04, '#e8dcc8', Math.cos(a) * 0.95, 0.21, Math.sin(a) * 0.95));
}
garden.add(cyl(0.82, 0.88, 0.1, '#7a5c3e', 0, 0.05, 0, 24)); // 畑
island.add(garden);

// ---------- v0.4.0 暮らしのオブジェクト（配置と当たり判定は nav.js の LAYOUT と共有） ----------
function placeAt(id) {
  const o = nav.LAYOUT_BY_ID[id];
  const g = new THREE.Group();
  g.position.set(o.x, 0, o.z);
  g.rotation.y = o.rot;
  island.add(g);
  return g;
}
// 夜に窓が灯る家（住人が寝ていると少し暗め）
const houseWindows = [{ mat: windowMat, owner: 'hotori' }];
function cottage(id, owner, { wall, roofColor, trim, doorColor, round = false }) {
  const g = placeAt(id);
  g.add(box(1.32, 1.0, 1.0, wall, 0, 0.5, 0));
  const r = new THREE.Mesh(new THREE.ConeGeometry(1.12, 0.72, 4), mat(roofColor));
  r.position.y = 1.36;
  r.rotation.y = Math.PI / 4;
  r.scale.set(1, 1, 0.8);
  r.castShadow = true;
  g.add(r);
  g.add(box(0.38, 0.66, 0.05, doorColor, 0.3, 0.33, 0.51));
  const wm = new THREE.MeshBasicMaterial({ color: 0xbfe3f2 });
  const w = round
    ? new THREE.Mesh(new THREE.CircleGeometry(0.19, 20), wm)
    : new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.34), wm);
  w.position.set(-0.3, 0.62, 0.511);
  g.add(w);
  g.add(box(0.46, 0.04, 0.06, trim, -0.3, 0.42, 0.53)); // 窓台
  g.add(box(0.48, 0.03, 0.3, trim, 0.3, 0.015, 0.68)); // 玄関マット
  houseWindows.push({ mat: wm, owner });
  return g;
}
// あわいの家: 青い屋根と丸窓、窓辺に小さな本
const awaiHouse = cottage('house_awai', 'awai', { wall: '#eef0f6', roofColor: '#6a8ac8', trim: '#b48ae0', doorColor: '#5a6a8a', round: true });
awaiHouse.add(box(0.1, 0.14, 0.08, '#e86a6a', -0.42, 0.5, 0.55));
awaiHouse.add(box(0.1, 0.12, 0.08, '#7fc46a', -0.31, 0.49, 0.55));
// おひたしの家: 若草色の屋根とのれん、玄関に鉢植え
const ohitashiHouse = cottage('house_ohitashi', 'ohitashi', { wall: '#fff6e8', roofColor: '#7fae5a', trim: '#e8a13c', doorColor: '#8a5a3b' });
ohitashiHouse.add(box(0.4, 0.22, 0.02, '#5d7ea8', 0.3, 0.56, 0.54)); // のれん
ohitashiHouse.add(cyl(0.11, 0.08, 0.16, '#d98a5f', 0.62, 0.08, 0.66, 12));
{
  const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), mat('#7cc47a'));
  leaf.position.set(0.62, 0.24, 0.66);
  ohitashiHouse.add(leaf);
}

// ベンチ（背もたれ側に当たり判定。前に座れる）
function bench(id) {
  const g = placeAt(id);
  g.add(box(1.1, 0.06, 0.34, '#c89b6a', 0, 0.3, 0));
  g.add(box(1.1, 0.26, 0.05, '#b0855a', 0, 0.5, -0.17));
  for (const sx of [-0.46, 0.46]) for (const sz of [-0.12, 0.12]) g.add(box(0.06, 0.3, 0.06, '#8a5a3b', sx, 0.15, sz));
  return g;
}
bench('bench_pond');
bench('bench_fire');

// 焚き火（夕方〜夜に灯る。炎の揺らぎは高画質のみ。点滅させずにゆっくり）
const fire = placeAt('campfire');
for (let i = 0; i < 7; i++) {
  const a = (i / 7) * Math.PI * 2;
  const st = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), mat('#a8a090'));
  st.position.set(Math.cos(a) * 0.27, 0.04, Math.sin(a) * 0.27);
  st.scale.y = 0.6;
  fire.add(st);
}
for (let i = 0; i < 3; i++) {
  const log = cyl(0.04, 0.045, 0.42, '#7a5230', 0, 0.06, 0, 8);
  log.rotation.z = Math.PI / 2;
  log.rotation.y = (i / 3) * Math.PI;
  fire.add(log);
}
const flameMats = [];
const flames = [];
for (const [fx, fz, h, c] of [[0, 0, 0.34, 0xffb347], [0.06, 0.04, 0.24, 0xffd36e], [-0.05, -0.03, 0.22, 0xff8a4a]]) {
  const fm = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, depthWrite: false });
  const fl = new THREE.Mesh(new THREE.ConeGeometry(0.08, h, 10), fm);
  fl.position.set(fx, 0.1 + h / 2, fz);
  fire.add(fl);
  flameMats.push(fm);
  flames.push({ mesh: fl, h, seed: fx * 13 + fz * 7 });
}
const fireGlowMat = new THREE.MeshBasicMaterial({ color: 0xffb866, transparent: true, opacity: 0, depthWrite: false });
const fireGlow = new THREE.Mesh(new THREE.CircleGeometry(0.75, 24), fireGlowMat);
fireGlow.rotation.x = -Math.PI / 2;
fireGlow.position.y = 0.035;
fire.add(fireGlow);

// 街灯（夜に灯る。高画質だけ淡い光輪）
const lampBulbs = [];
let haloTex = null;
function glowTexture() {
  if (haloTex) return haloTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,230,170,0.9)');
  grd.addColorStop(1, 'rgba(255,230,170,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  haloTex = new THREE.CanvasTexture(c);
  return haloTex;
}
for (const id of ['lamp1', 'lamp2', 'lamp3']) {
  const g = placeAt(id);
  g.add(cyl(0.04, 0.055, 1.5, '#5a5a66', 0, 0.75, 0, 8));
  g.add(box(0.2, 0.04, 0.2, '#5a5a66', 0, 1.52, 0));
  const bm = new THREE.MeshBasicMaterial({ color: 0xf2ead8 });
  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.14), bm);
  bulb.position.y = 1.62;
  g.add(bulb);
  g.add(box(0.18, 0.04, 0.18, '#5a5a66', 0, 1.73, 0));
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, opacity: 0 }));
  halo.scale.setScalar(0.9);
  halo.position.y = 1.62;
  g.add(halo);
  lampBulbs.push({ mat: bm, halo });
}

// 看板（島の名前と小さな案内）
{
  const g = placeAt('sign');
  g.add(cyl(0.035, 0.035, 0.9, '#8a5a3b', -0.26, 0.45, 0, 8));
  g.add(cyl(0.035, 0.035, 0.9, '#8a5a3b', 0.26, 0.45, 0, 8));
  const sc = document.createElement('canvas');
  sc.width = 256; sc.height = 128;
  const cx = sc.getContext('2d');
  cx.fillStyle = '#f2e2c4'; cx.fillRect(0, 0, 256, 128);
  cx.fillStyle = '#6a4a30';
  cx.font = 'bold 34px sans-serif';
  cx.textAlign = 'center';
  cx.fillText('ほとりの島', 128, 54);
  cx.font = '22px sans-serif';
  cx.fillText('← 池　焚き火 →', 128, 96);
  const tex = new THREE.CanvasTexture(sc);
  tex.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.36, 0.05),
    [mat('#c89b6a'), mat('#c89b6a'), mat('#c89b6a'), mat('#c89b6a'), new THREE.MeshBasicMaterial({ map: tex }), mat('#c89b6a')]);
  board.position.y = 0.78;
  board.castShadow = true;
  g.add(board);
}

// 花壇（水やりの場所）
{
  const g = placeAt('flowerbed');
  g.add(box(1.08, 0.16, 0.5, '#b0855a', 0, 0.08, 0));
  g.add(box(0.98, 0.05, 0.4, '#6a4a30', 0, 0.17, 0));
  const cols = ['#f7a8b8', '#ffd97a', '#c3a6e8', '#ffffff', '#f29bc4'];
  for (let i = 0; i < 10; i++) {
    const fx = -0.4 + (i % 5) * 0.2, fz = i < 5 ? -0.09 : 0.09;
    g.add(cyl(0.012, 0.012, 0.14, '#5da85e', fx, 0.25, fz, 5));
    const bl = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), mat(cols[i % cols.length], { rim: 0.4 }));
    bl.position.set(fx, 0.33, fz);
    g.add(bl);
  }
}

// 井戸（屋根つき、つるべ桶）
{
  const g = placeAt('well');
  g.add(cyl(0.34, 0.36, 0.42, '#b8b0a0', 0, 0.21, 0, 18));
  g.add(cyl(0.27, 0.27, 0.02, '#3d6f88', 0, 0.38, 0, 18));
  g.add(box(0.05, 0.9, 0.05, '#8a5a3b', -0.3, 0.75, 0));
  g.add(box(0.05, 0.9, 0.05, '#8a5a3b', 0.3, 0.75, 0));
  const wr = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.3, 4), mat('#c96f53'));
  wr.position.y = 1.32; wr.rotation.y = Math.PI / 4; wr.scale.set(1, 1, 0.6); wr.castShadow = true;
  g.add(wr);
  g.add(cyl(0.08, 0.07, 0.12, '#a87c50', 0.12, 0.5, 0.12, 10));
}

// 物置（道具入れ。じょうろが立てかけてある）
{
  const g = placeAt('shed');
  g.add(box(0.8, 0.72, 0.68, '#c8a27a', 0, 0.36, 0));
  const sr = box(0.92, 0.06, 0.82, '#7a6a5a', 0, 0.78, 0);
  sr.rotation.x = 0.15;
  g.add(sr);
  g.add(box(0.34, 0.56, 0.03, '#8a5a3b', 0.12, 0.28, 0.35));
  g.add(cyl(0.06, 0.07, 0.12, '#7fb8d8', -0.28, 0.06, 0.45, 12)); // じょうろ
  g.add(box(0.03, 0.6, 0.03, '#8a5a3b', 0.34, 0.3, 0.42)); // 熊手の柄
}

// 洗濯物（高画質だけ風に揺れる）
const laundryCloths = [];
{
  const g = placeAt('laundry');
  g.add(cyl(0.03, 0.03, 1.3, '#8a5a3b', -0.52, 0.65, 0, 6));
  g.add(cyl(0.03, 0.03, 1.3, '#8a5a3b', 0.52, 0.65, 0, 6));
  const line = cyl(0.006, 0.006, 1.04, '#ffffff', 0, 1.24, 0, 4);
  line.rotation.z = Math.PI / 2;
  g.add(line);
  const clothCols = ['#ffffff', '#a8d8ea', '#f7c8d8', '#ffe8a8'];
  for (let i = 0; i < 4; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(-0.36 + i * 0.24, 1.24, 0);
    const cl = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.26 + (i % 2) * 0.06),
      new THREE.MeshLambertMaterial({ color: clothCols[i], side: THREE.DoubleSide }));
    cl.position.y = -0.15;
    pivot.add(cl);
    g.add(pivot);
    laundryCloths.push({ pivot, seed: i * 1.7 });
  }
}

// 郵便受けまわりの小物（小包と鉢植え。飾りのみ）
{
  const g = new THREE.Group();
  g.position.set(3.72, 0, 2.28);
  g.add(box(0.2, 0.14, 0.16, '#c8a27a', 0, 0.07, 0));
  g.add(box(0.21, 0.02, 0.04, '#e86a6a', 0, 0.14, 0));
  g.add(cyl(0.08, 0.06, 0.12, '#d98a5f', -0.05, 0.06, -0.28, 10));
  const pl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), mat('#f7a8b8', { rim: 0.4 }));
  pl.position.set(-0.05, 0.18, -0.28);
  g.add(pl);
  island.add(g);
}

const potGroup = new THREE.Group();
potGroup.position.set(GARDEN_POS.x, 0, GARDEN_POS.z);
potGroup.userData.tapKind = 'garden';
island.add(potGroup);

const gardenFloraGroup = new THREE.Group();
gardenFloraGroup.position.set(GARDEN_POS.x, 0, GARDEN_POS.z);
gardenFloraGroup.userData.tapKind = 'garden';
island.add(gardenFloraGroup);
let lanternCoreMat = null;

let lastPotGrowth = -1;
function buildPot() {
  const growth = room.potGrowth();
  if (growth === lastPotGrowth && potGroup.children.length > 0) return;
  lastPotGrowth = growth;
  disposeChildren(potGroup);
  potGroup.add(cyl(0.30, 0.22, 0.36, '#d98a5f', 0, 0.28, 0, 18, { texture: 'ceramic', gloss: 0.55 })); // 鉢
  potGroup.add(cyl(0.325, 0.30, 0.07, '#c97a4f', 0, 0.44, 0, 18, { texture: 'ceramic', gloss: 0.55 })); // 鉢の縁
  potGroup.add(cyl(0.27, 0.27, 0.05, '#5d4630', 0, 0.47, 0, 18, { texture: 'soil' })); // 土
  if (growth >= 1) {
    potGroup.add(cyl(0.025, 0.035, 0.34, '#5da85e', 0, 0.65, 0, 8)); // 茎
    for (const side of [-1, 1]) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), swayMaterial('#6fbf6a'));
      leaf.position.set(side * 0.13, 0.66, 0);
      leaf.scale.set(1.4, 0.45, 0.8);
      leaf.rotation.z = side * 0.5;
      leaf.castShadow = true;
      potGroup.add(leaf);
    }
  }
  if (growth >= 2) {
    const budCount = growth >= 3 ? 5 : 2;
    const month = new Date().getMonth();
    const seasonColor = [2, 3, 4].includes(month) ? '#f7a8c4'   // 春: 桜色
      : [5, 6, 7].includes(month) ? '#ffd97a'                   // 夏: ひまわり色
      : [8, 9, 10].includes(month) ? '#f2a65a'                  // 秋: 橙
      : '#c3d8f2';                                              // 冬: 雪色
    for (let i = 0; i < budCount; i++) {
      const a = (i / budCount) * Math.PI * 2;
      const fx = Math.cos(a) * 0.17, fz = Math.sin(a) * 0.17;
      potGroup.add(cyl(0.015, 0.02, 0.3, '#5da85e', fx * 0.6, 0.72, fz * 0.6, 6));
      if (growth >= 3) {
        for (let p = 0; p < 5; p++) {
          const pa = (p / 5) * Math.PI * 2;
          const petal = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), mat(seasonColor, { rim: 0.5 }));
          petal.position.set(fx + Math.cos(pa) * 0.08, 0.92, fz + Math.sin(pa) * 0.08);
          petal.scale.y = 0.45;
          potGroup.add(petal);
        }
        const center = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), mat('#f2c14e'));
        center.position.set(fx, 0.94, fz);
        potGroup.add(center);
      } else {
        const bud = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), mat(seasonColor));
        bud.position.set(fx, 0.9, fz);
        bud.scale.y = 1.3;
        potGroup.add(bud);
      }
    }
  }
  if (growth >= 4) {
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), mat('#f7a8c4', { rim: 0.6 }));
    top.position.y = 1.18;
    top.scale.y = 0.75;
    potGroup.add(top);
  }
}

let lastFloraKey = '';
function buildGardenFlora() {
  const div = room.gardenDiversity();
  const key = `${div.active.join(',')}|${room.wishMarks()}`;
  if (key === lastFloraKey) return;
  lastFloraKey = key;
  lanternCoreMat = null;
  disposeChildren(gardenFloraGroup);

  const { niches } = div;
  // 0. 今日の小さな願いが叶った印（星の花、最大7つ。柵の内側に並ぶ）
  for (let i = 0; i < room.wishMarks(); i++) {
    const a = 0.55 + (i / 7) * Math.PI * 1.35;
    const sx = Math.cos(a) * 0.72, sz = Math.sin(a) * 0.72;
    gardenFloraGroup.add(cyl(0.01, 0.013, 0.16, '#6fbf6a', sx, 0.16, sz, 6));
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), mat('#ffe27a', { rim: 0.6 }));
    star.position.set(sx, 0.27, sz);
    star.scale.y = 0.6;
    gardenFloraGroup.add(star);
  }
  // 1. クローバー（日記）
  if (niches.clover) {
    for (const [cx, cz] of [[-0.48, 0.22], [-0.36, 0.46]]) {
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), swayMaterial('#63be6a'));
        leaf.position.set(cx + Math.cos(a) * 0.05, 0.12, cz + Math.sin(a) * 0.05);
        leaf.scale.set(1.1, 0.35, 1.1);
        gardenFloraGroup.add(leaf);
      }
    }
  }
  // 2. つり鐘草（手紙の投函）
  if (niches.bellflower) {
    for (const [bx, bz] of [[0.46, -0.26], [0.34, -0.48]]) {
      gardenFloraGroup.add(cyl(0.012, 0.016, 0.24, '#5da85e', bx, 0.21, bz, 6));
      const bell = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.11, 10), mat('#9ab6f5', { rim: 0.5 }));
      bell.position.set(bx + 0.02, 0.31, bz);
      bell.rotation.z = -0.35;
      gardenFloraGroup.add(bell);
    }
  }
  // 3. 小さなキノコ（お返事の往復）
  if (niches.mushroom) {
    for (const [mx, mz, sc] of [[-0.45, -0.34, 1], [-0.30, -0.48, 0.78]]) {
      gardenFloraGroup.add(cyl(0.026 * sc, 0.034 * sc, 0.12 * sc, '#fffdf5', mx, 0.14 * sc, mz, 8));
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.085 * sc, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), mat('#e87a6a'));
      cap.position.set(mx, 0.19 * sc, mz);
      gardenFloraGroup.add(cap);
    }
  }
  // 4. 綿毛と野花（改善提案の種）
  if (niches.dandelion) {
    for (const [dx, dz] of [[0.06, 0.54], [0.26, 0.48]]) {
      gardenFloraGroup.add(cyl(0.012, 0.015, 0.22, '#6fbf6a', dx, 0.20, dz, 6));
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.075, 12, 10),
        new THREE.MeshBasicMaterial({ color: 0xfffdf8, transparent: true, opacity: 0.82 }),
      );
      puff.position.set(dx, 0.33, dz);
      gardenFloraGroup.add(puff);
    }
  }
  // 5. 苔石（カニや多様な役割分担）
  if (niches.pebbles) {
    for (const [px, pz, r] of [[0.14, -0.56, 0.09], [-0.08, -0.58, 0.07]]) {
      const rock = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), mat('#b7afa0'));
      rock.position.set(px, 0.11, pz);
      rock.scale.y = 0.55;
      gardenFloraGroup.add(rock);
    }
  }
  // 6. 庭の小さな灯り（来訪者との縁）
  if (niches.lantern) {
    const lx = 0.55, lz = 0.36;
    gardenFloraGroup.add(cyl(0.04, 0.055, 0.26, '#cbbfa8', lx, 0.20, lz, 8));
    lanternCoreMat = new THREE.MeshBasicMaterial({ color: 0xffe49e });
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.11), lanternCoreMat);
    core.position.set(lx, 0.38, lz);
    gardenFloraGroup.add(core);
    const lRoof = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.09, 4), mat('#a89b88'));
    lRoof.position.set(lx, 0.48, lz);
    lRoof.rotation.y = Math.PI / 4;
    gardenFloraGroup.add(lRoof);
  }
}

// 庭が育ったら「出来事」として掛け合いと願いに伝える（初回・リセット直後は基準を取るだけ）
let gardenBaseline = null;
function syncGardenAndDesk() {
  buildPot();
  buildGardenFlora();
  syncDeskPapers();
  const score = room.potGrowth() + room.gardenDiversity().count;
  if (gardenBaseline !== null && score > gardenBaseline) {
    later(() => {
      room.noteEvent('garden_grew');
      const awai = residentActors.awai;
      if (awai && !awai.lying && !awai.delivering) say(awai, '庭に新しい芽が出ました🌱', 3.5);
    }, 0);
  }
  gardenBaseline = score;
}
syncGardenAndDesk();

// ---------- カニ撒き散らし（おひたしの提案） ----------
const crabs = [];
let crabPendingSpawn = false;
const CRAB_COLORS = ['#e4572e', '#d64541', '#f06543', '#c94f38', '#e8836b'];

function buildCrab() {
  const color = CRAB_COLORS[Math.floor(Math.random() * CRAB_COLORS.length)];
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 14), mat(color, { rim: 0.4, gloss: 0.65, sheen: 0.3 }));
  body.position.y = 0.15;
  body.scale.set(1.3, 0.55, 0.95);
  body.castShadow = true;
  group.add(body);
  for (const side of [-1, 1]) {
    const stalk = cyl(0.012, 0.012, 0.12, color, side * 0.06, 0.27, 0.13, 6);
    stalk.rotation.x = -0.35;
    group.add(stalk);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), mat('#33261f'));
    eye.position.set(side * 0.06, 0.34, 0.16);
    group.add(eye);
  }
  const claws = [];
  for (const side of [-1, 1]) {
    const claw = new THREE.Group();
    claw.position.set(side * 0.24, 0.15, 0.15);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 12), mat(color, { rim: 0.4, gloss: 0.6 }));
    palm.scale.set(0.8, 0.75, 1.25);
    palm.castShadow = true;
    claw.add(palm);
    const pincer = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.13, 8), mat(color));
    pincer.position.set(side * 0.03, 0.02, 0.13);
    pincer.rotation.x = Math.PI / 2.4;
    claw.add(pincer);
    group.add(claw);
    claws.push(claw);
  }
  const legs = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const leg = cyl(0.014, 0.01, 0.26, color, side * 0.27, 0.09, -0.09 + i * 0.09, 6);
      leg.rotation.z = side * 1.15;
      leg.rotation.y = (i - 1) * 0.35;
      group.add(leg);
      legs.push(leg);
    }
  }
  return { group, legs, claws };
}

function spawnCrab() {
  const { group, legs, claws } = buildCrab();
  const [x, z] = randomSpot();
  group.position.set(x, 0, z);
  group.rotation.y = Math.random() * Math.PI * 2;
  scene.add(group);
  const crab = {
    group, legs, claws, target: null, idleTimer: Math.random() * 2,
    phase: Math.random() * Math.PI * 2, spawnT: 0, leaving: false,
  };
  crabs.push(crab);
  return crab;
}

function removeCrab(crab) {
  scene.remove(crab.group);
  crab.group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) disposeMaterial(obj.material);
  });
  crabs.splice(crabs.indexOf(crab), 1);
}

function syncCrabs() {
  const desired = room.crabCount();
  const label = $('#crab-count');
  if (label) label.textContent = desired > 0 ? `いま${desired}匹` : '';
  if (desired === 0) {
    crabPendingSpawn = false;
    while (crabs.length) removeCrab(crabs[0]);
    return;
  }
  if (crabs.some((c) => c.leaving)) return;
  while (crabs.length < desired) spawnCrab();
  while (crabs.length > desired) removeCrab(crabs[0]);
}

function updateCrabs(dt, t) {
  for (const crab of [...crabs]) {
    const { group } = crab;
    if (crab.spawnT < 1) crab.spawnT = Math.min(1, crab.spawnT + dt * 2.2);
    const pop = 0.4 + 0.6 * crab.spawnT;
    group.scale.setScalar(crab.leaving ? Math.max(0.05, pop * (1 - crab.leaveT)) : pop);

    if (!crab.target && !crab.leaving) {
      crab.idleTimer -= dt;
      if (crab.idleTimer <= 0) {
        crab.idleTimer = 1.5 + Math.random() * 3.5;
        crab.target = Math.random() < 0.4
          ? clampToIsland(POND.x + (Math.random() - 0.5) * 2.6, POND.z + (Math.random() - 0.5) * 2.6)
          : randomSpot();
      }
    }
    let walking = false;
    if (crab.target) {
      const dx = crab.target[0] - group.position.x;
      const dz = crab.target[1] - group.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.07) {
        crab.target = null;
        if (crab.leaving) {
          removeCrab(crab);
          if (crabPendingSpawn) { crabPendingSpawn = false; spawnCrab(); }
          continue;
        }
      } else {
        walking = true;
        const step = Math.min(dist, 0.38 * dt);
        group.position.x += (dx / dist) * step;
        group.position.z += (dz / dist) * step;
        const targetRot = Math.atan2(dx, dz) + Math.PI / 2;
        let diff = targetRot - group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        group.rotation.y += diff * Math.min(1, dt * 6);
        if (crab.leaving) crab.leaveT = Math.min(1, (crab.leaveT || 0) + dt * 0.45);
      }
    }
    const drop = (1 - crab.spawnT) * (1 - crab.spawnT) * 0.9;
    group.position.y = drop + (walking ? Math.abs(Math.sin(t * 13 + crab.phase)) * 0.025 : 0);
    crab.legs.forEach((leg, i) => {
      leg.rotation.x = walking ? Math.sin(t * 16 + crab.phase + i * 1.1) * 0.4 : 0;
    });
    crab.claws.forEach((claw, i) => {
      claw.rotation.z = Math.sin(t * (walking ? 7 : 2.2) + crab.phase + i * Math.PI) * 0.18;
    });
  }
}

// ---------- パーティクル（昼は花びら、夜は蛍） ----------
const PARTICLE_COUNT = 90;
const particleGeo = new THREE.BufferGeometry();
const particlePos = new Float32Array(PARTICLE_COUNT * 3);
const particleSeed = new Float32Array(PARTICLE_COUNT);
for (let i = 0; i < PARTICLE_COUNT; i++) {
  particlePos.set([(Math.random() - 0.5) * 10, Math.random() * 3.4 + 0.3, (Math.random() - 0.5) * 10], i * 3);
  particleSeed[i] = Math.random() * Math.PI * 2;
}
particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePos, 3));
const particleMat = new THREE.PointsMaterial({
  color: 0xf7c8d8, size: 0.16, transparent: true, opacity: 0.85, depthWrite: false,
  map: glowTexture(), alphaTest: 0.01,
});
const particles = new THREE.Points(particleGeo, particleMat);
scene.add(particles);

// 雨・雪（日付由来の天気。高画質のみ、ゆっくり控えめに降る）
const PRECIP_COUNT = 160;
const precipGeo = new THREE.BufferGeometry();
const precipPos = new Float32Array(PRECIP_COUNT * 3);
for (let i = 0; i < PRECIP_COUNT; i++) {
  precipPos[i * 3] = (Math.random() - 0.5) * 11;
  precipPos[i * 3 + 1] = Math.random() * 6;
  precipPos[i * 3 + 2] = (Math.random() - 0.5) * 11;
}
precipGeo.setAttribute('position', new THREE.BufferAttribute(precipPos, 3));
const precipMat = new THREE.PointsMaterial({ color: 0xbfd4f2, size: 0.05, transparent: true, opacity: 0.6, depthWrite: false });
const precip = new THREE.Points(precipGeo, precipMat);
precip.visible = false;
scene.add(precip);
function updatePrecip(dt, t) {
  const wet = currentWeather === 'rain' || currentWeather === 'snow';
  precip.visible = wet && quality === 'high';
  if (!precip.visible) return;
  const snow = currentWeather === 'snow';
  precipMat.color.set(snow ? 0xffffff : 0xbfd4f2);
  precipMat.size = snow ? 0.09 : 0.05;
  const pos = precipGeo.attributes.position;
  for (let i = 0; i < PRECIP_COUNT; i++) {
    let y = pos.getY(i) - dt * (snow ? 0.45 : 3.2);
    if (y < 0) y += 6;
    pos.setY(i, y);
    if (snow) pos.setX(i, pos.getX(i) + Math.sin(t * 0.6 + i) * dt * 0.12);
  }
  pos.needsUpdate = true;
}

// ---------- 住人・自分のキャラ・来訪者 ----------
const bubblesEl = $('#bubbles');
const actors = [];
const SPEED = { relaxed: 0.55, genki: 1.0, caring: 0.75, mypace: 0.45 };

// 歩ける最寄りの点へ寄せる（島の縁・海・池・家や家具の中には入らない）
function clampToIsland(x, z) {
  return nav.nearestWalkable(x, z);
}
function randomSpot() {
  const a = Math.random() * Math.PI * 2;
  const r = Math.random() * (ISLAND_R - 1.0);
  return clampToIsland(Math.cos(a) * r, Math.sin(a) * r);
}

syncCrabs(); // 保存されていたカニを復元

function makeActor({ id, kind, params, x, z, tags = [] }) {
  const group = buildCharacter(THREE, params);
  group.position.set(x, 0, z);
  group.userData.actorId = id;
  scene.add(group);
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubblesEl.appendChild(bubble);
  const actor = {
    id, kind, params: sanitizeParams(params), group,
    parts: group.userData.parts, bubble,
    target: null, queue: [], idleTimer: Math.random() * 3,
    blinkTimer: 1 + Math.random() * 3, phase: Math.random() * Math.PI * 2,
    speech: '', speechUntil: 0, lying: false, jumpT: 0,
    carryingEnvelope: false, inspecting: false,
    socialPauseUntil: 0, socialFacePos: null, lastSocialAt: -20,
    sleepZTimer: 2 + Math.random() * 4,
    // v0.4.0: 性質と行き先（数値は画面に出さない）
    traits: null, errand: null, lastErrand: null, gesture: undefined,
    napUntil: 0, lastCommandAt: -99, wasNapping: false,
    // v0.4.0: 歩行（当たり判定・譲り合い）と向きと状態機械
    walker: nav.makeWalker(id, x, z), navFor: null,
    socialPartner: null, lookAt: null, lookAtActor: null, hosting: false,
    state: 'idle', stateSince: performance.now() / 1000,
  };
  actor.traits = life.traitsFor({
    id, kind, personality: actor.params.personality, tags, phrase: actor.params.phrase,
  });
  actors.push(actor);
  return actor;
}
function removeActor(actor) {
  scene.remove(actor.group);
  actor.group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) disposeMaterial(obj.material);
  });
  actor.bubble.remove();
  const idx = actors.indexOf(actor);
  if (idx >= 0) actors.splice(idx, 1);
}
function actorById(id) { return actors.find((a) => a.id === id); }

function say(actor, text, seconds = 4) {
  if (!actor || !text) return;
  actor.speech = text;
  actor.speechUntil = performance.now() / 1000 + seconds;
}

// 住人3体
const residentActors = {};
for (const r of room.getState().residents) {
  const spot = room.MODE_SPOTS[r.mode] || [0, 0];
  residentActors[r.id] = makeActor({
    id: r.id, kind: 'resident', params: RESIDENT_LOOKS[r.id] || RESIDENT_LOOKS.hotori,
    x: spot[0], z: spot[1],
  });
}
// 自分のキャラ
let playerParams = loadPlayer();
let player = makeActor({ id: 'player', kind: 'player', params: playerParams, x: 0.8, z: 2.6 });
say(player, playerParams.phrase || 'やっほー', 5);

function rebuildPlayer() {
  const pos = player.group.position.clone();
  const target = player.target;
  removeActor(player);
  player = makeActor({ id: 'player', kind: 'player', params: playerParams, x: pos.x, z: pos.z });
  player.target = target;
  savePlayer(playerParams);
}

// 住まわせている来訪者を復元
for (const g of room.getState().guests) {
  if (!g.living) continue;
  const [x, z] = randomSpot();
  const a = makeActor({ id: `guest-${g.id}`, kind: 'guest', params: g.params, x, z, tags: g.tags });
  say(a, g.params.phrase || 'こんにちは', 5);
}

function spawnGuest(guest) {
  const existing = actorById(`guest-${guest.id}`);
  if (existing) return existing;
  const a = makeActor({ id: `guest-${guest.id}`, kind: 'guest', params: guest.params, x: 3.2, z: 3.0, tags: guest.tags });
  a.target = clampToIsland(1.2, 1.8);
  a.idleTimer = 6;
  say(a, guest.params.phrase || `${guest.params.name}です、よろしくね`, 6);
  greetGuest(a);
  return a;
}

// ---------- v0.4.0: 暮らしのタイマー（リセットで全部取り消す） ----------
const lifeTimers = new Set();
function later(fn, ms) {
  const timer = setTimeout(() => { lifeTimers.delete(timer); fn(); }, ms);
  lifeTimers.add(timer);
  return timer;
}
function isBusy(a) {
  return !a || !actors.includes(a) || a.lying || !!a.delivering || !!a.inspecting;
}

// 行動選択の文脈（性質 × 時刻 × 島の状態 × 天気・季節）。2秒ごとに作り直す。
let currentHour = 12;
let lifeCtx = room.lifeContext(currentHour);
let lifeCtxTimer = 0;

// 今日の小さな願い（住人タブの上に一行。叶わなくても罰・失敗表示なし）
let lastWishKey = '';
function renderWish() {
  const boxEl = $('#wish-box');
  if (!boxEl) return;
  const w = room.currentWish();
  const by = room.getState().residents.find((r) => r.id === w.by)?.name || '住人';
  const sky = `${life.SEASON_LABELS[lifeCtx.season]}・${life.WEATHER_LABELS[lifeCtx.weather]}`;
  const key = `${w.date}|${w.id}|${w.granted}|${sky}`;
  if (key === lastWishKey) return;
  lastWishKey = key;
  boxEl.innerHTML = '';
  const head = el('div', null, `🌟 今日の小さな願い（${by}）: 「${w.text}」${w.granted ? ' — 叶いました✨' : ''}`);
  const sub = el('div', 'wish-sub', w.granted
    ? `庭に小さな星の花が咲きました。明日はまた新しい願いが出ます。（${sky}）`
    : `${w.hint}。叶わなくても大丈夫、明日には新しい願いになります。（${sky}）`);
  boxEl.append(head, sub);
}

// 願いが叶ったら住人が喜ぶ（演出は控えめ、点滅なし）
function celebrateWish(g) {
  const wisher = residentActors[g.by];
  showToast(`🌟 今日の小さな願い「${g.text}」が叶いました✨`, 4200);
  if (wisher && !wisher.lying) {
    wisher.jumpT = 0.6;
    say(wisher, '願いが叶った！ありがとう✨', 4);
    spawnFloatMark(wisher.group.position.x, wisher.group.position.z, '✨');
  }
  for (const r of Object.values(residentActors)) {
    if (r === wisher || isBusy(r)) continue;
    const d = wisher ? Math.hypot(r.group.position.x - wisher.group.position.x, r.group.position.z - wisher.group.position.z) : 99;
    if (d < 2.5) { r.jumpT = 0.4; later(() => say(r, 'よかったね♪', 3), 700); }
  }
  lastWishKey = '';
  renderWish();
}

function actorInfo(a) {
  return { id: a.id, name: a.params.name, voice: a.traits.voice };
}

// 性質で次の行き先を決めて歩き出す（完全ランダム移動はしない）
function startErrand(actor, mode, preset = null) {
  const e = preset || life.chooseErrand(actor.traits, lifeCtx, {
    mode, last: actor.lastErrand, allowContrary: actor.kind !== 'player',
  });
  actor.errand = e;
  actor.lastErrand = e.key;
  actor.gesture = undefined;
  actor.napUntil = 0;
  actor.lookAt = null;
  actor.lookAtActor = null;
  actor.target = clampToIsland(e.pos[0], e.pos[1]);
  actor.queue = e.route ? e.route.slice(1).map((p) => clampToIsland(p[0], p[1])) : [];
  actor.idleTimer = e.stay;
  actor.arriveAction = e.route ? null : () => arriveErrand(actor, e);
  const nowSec = performance.now() / 1000;
  const chatty = 0.18 + actor.traits.sociability * 0.3;
  if (!preset && Math.random() < chatty && (!actor.speech || nowSec >= actor.speechUntil)) {
    const line = e.contrary ? e.contrarySay : life.errandLine(e.key, actor.traits.voice, lifeCtx);
    if (line) say(actor, line, 3);
  }
}

// 「たまに逆」を日記に一行（住人・来訪者ごとに1日1回、島全体で1日4行まで）
const contraryLogged = new Set();
function noteContrary(actor, e) {
  const day = life.dateKey(new Date());
  const key = `${day}:${actor.id}`;
  const dayCount = [...contraryLogged].filter((k) => k.startsWith(`${day}:`)).length;
  if (contraryLogged.has(key) || dayCount >= 4) return;
  contraryLogged.add(key);
  room.addDiary(life.contraryDiary(actor.params.name, actor.traits, e.key, lifeCtx.slot));
}

function arriveErrand(actor, e) {
  if (actor.errand !== e) return;
  actor.gesture = e.gesture;
  actor.lookAt = e.face || null; // 作業・休憩は対象（机・庭・本棚・池…）の方を向く
  if (e.contrary && actor.kind !== 'player') noteContrary(actor, e);
  if (e.key === 'nap') {
    actor.napUntil = performance.now() / 1000 + e.stay;
    actor.idleTimer = 1.5;
  }
  if (e.key === 'read') room.noteEvent('read');
}

// 相手の手前（会話の距離）の歩ける点
function approachPoint(tx, tz, fromX, fromZ, dist = nav.TALK_DIST) {
  let dx = fromX - tx, dz = fromZ - tz;
  const d = Math.hypot(dx, dz) || 1;
  dx /= d; dz /= d;
  return clampToIsland(tx + dx * dist, tz + dz * dist);
}
// ふたりを向き合わせて少し立ち止まらせる（会話・受け渡し・挨拶）
function faceEachOther(a, b, seconds) {
  const until = performance.now() / 1000 + seconds;
  if (a) { a.socialPartner = b; a.socialFacePos = [b.group.position.x, b.group.position.z]; a.socialPauseUntil = Math.max(a.socialPauseUntil, until); }
  if (b) { b.socialPartner = a; b.socialFacePos = [a.group.position.x, a.group.position.z]; b.socialPauseUntil = Math.max(b.socialPauseUntil, until); }
}

// 来訪者もてなし: おひたしが迎えに行き、ちゃぶ台でお茶に誘う
function greetGuest(guestActor) {
  const host = residentActors.ohitashi;
  const hostOk = host && !isBusy(host) && host.napUntil <= performance.now() / 1000;
  if (!hostOk) {
    const h = residentActors.hotori;
    if (h && !isBusy(h)) later(() => say(h, 'いらっしゃい！ゆっくりしていってね', 3.5), 900);
    return;
  }
  host.errand = null;
  host.gesture = undefined;
  host.queue = [];
  host.hosting = true;
  host.lookAt = null;
  // お客さんの手前（会話の距離）まで迎えに行く
  const gp = guestActor.target || [guestActor.group.position.x, guestActor.group.position.z];
  host.target = approachPoint(gp[0], gp[1], host.group.position.x, host.group.position.z);
  host.idleTimer = 5;
  say(host, 'お客さまですね、お迎えに行きます🍵', 3);
  host.arriveAction = () => {
    if (!actors.includes(guestActor)) { host.hosting = false; return; }
    say(host, `${guestActor.params.name}さん、いらっしゃいませ。お茶をどうぞ🍵`, 3.6);
    faceEachOther(host, guestActor, 2.4);
    later(() => {
      host.hosting = false;
      if (!actors.includes(guestActor)) return;
      say(guestActor, 'ありがとう、いただきます', 3);
      sitTogether(host, guestActor, () => {
        room.bumpBond(host.id, guestActor.id, 2);
        room.noteEvent('guest_tea');
        room.noteEvent('tea_together');
      });
    }, 1600);
  };
}

// 仲良しや来訪者とちゃぶ台に並んで座ってお茶（両方が着いたら onBoth）
const TEA_SEATS = life.PLACES.tea.spots;
function sitTogether(a, b, onBoth) {
  if (isBusy(a) || isBusy(b)) return;
  const i = Math.floor(Math.random() * TEA_SEATS.length);
  const seats = [TEA_SEATS[i], TEA_SEATS[(i + 1) % TEA_SEATS.length]];
  let arrived = 0;
  [a, b].forEach((actor, k) => {
    const e = {
      key: 'tea', pos: seats[k], face: [seats[k][2], seats[k][3]], route: null, gesture: 'tea', state: 'rest',
      stay: 9 + Math.random() * 5, label: 'ちゃぶ台',
    };
    startErrand(actor, null, e);
    actor.arriveAction = () => {
      arriveErrand(actor, e);
      arrived += 1;
      if (arrived === 2) {
        spawnFloatMark((seats[0][0] + seats[1][0]) / 2, (seats[0][1] + seats[1][1]) / 2, '♪');
        if (onBoth) onBoth();
      }
    };
  });
}

// 仲良しの小さな演出（♪・♥がふわっと浮かぶ。高画質のみ、点滅なし）
const floatMarkTex = {};
function markTexture(ch) {
  if (floatMarkTex[ch]) return floatMarkTex[ch];
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.font = '48px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = ch === '♥' ? '#f28aa8' : ch === '✨' ? '#f2c14e' : '#7aa8e8';
  g.fillText(ch, 32, 34);
  floatMarkTex[ch] = new THREE.CanvasTexture(c);
  return floatMarkTex[ch];
}
const floatMarks = [];
function spawnFloatMark(x, z, ch = '♪') {
  if (!renderer || quality !== 'high') return;
  let m = floatMarks.find((f) => !f.sprite.visible);
  if (!m) {
    if (floatMarks.length >= 8) return;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    sprite.scale.setScalar(0.32);
    scene.add(sprite);
    m = { sprite, t: 0 };
    floatMarks.push(m);
  }
  m.sprite.material.map = markTexture(ch);
  m.sprite.material.needsUpdate = true;
  m.sprite.position.set(x, 1.5, z);
  m.sprite.visible = true;
  m.t = 0;
}
function updateFloatMarks(dt) {
  for (const m of floatMarks) {
    if (!m.sprite.visible) continue;
    m.t += dt / 1.8;
    if (m.t >= 1 || quality !== 'high') { m.sprite.visible = false; continue; }
    m.sprite.position.y += dt * 0.32;
    m.sprite.material.opacity = Math.sin(m.t * Math.PI) * 0.9;
  }
}

// ---------- 手紙のFIFO配達キュー＋封筒手持ち＋住人のお返事 ----------
const deliveryQueue = [];
function pumpDeliveryQueue() {
  const hotori = residentActors.hotori;
  if (!hotori || hotori.delivering || !deliveryQueue.length) return;
  const letter = deliveryQueue.shift();
  const recipient = residentActors[letter.to] || player;
  hotori.delivering = { letter, recipient, stage: 'to_mailbox' };
  hotori.carryingEnvelope = false;
  hotori.napUntil = 0;
  hotori.gesture = undefined;
  hotori.errand = null;
  hotori.queue = [];
  const mailSpot = life.PLACES.mail.spots[0];
  hotori.lookAt = null;
  hotori.target = clampToIsland(mailSpot[0], mailSpot[1]);
  hotori.arriveAction = () => {
    if (!hotori.delivering) return;
    hotori.carryingEnvelope = true;
    hotori.delivering.stage = 'to_recipient';
    hotori.lookAt = [mailSpot[2], mailSpot[3]]; // 郵便受けを向いて封筒を取り出す
    say(hotori, `${recipient.params.name}へ手紙を届けるね✉️`, 3.5);
    const p = recipient.group.position;
    hotori.target = approachPoint(p.x, p.z, hotori.group.position.x, hotori.group.position.z);
    hotori.retargetT = 1.5;
    hotori.arriveAction = () => finishDelivery(hotori);
  };
  say(hotori, '郵便受けに手紙が届いたよ', 3);
}

function deliverLetter(letter) {
  deliveryQueue.push(letter);
  pumpDeliveryQueue();
}

const replyTimers = new Set();
function finishDelivery(actor) {
  if (!actor.delivering) return;
  const { letter, recipient } = actor.delivering;
  actor.delivering = null;
  actor.carryingEnvelope = false;
  room.markLetterRead(letter.id);
  room.addDiary(`${letter.from}から${recipient.params.name}へ手紙が届いた。`);
  faceEachOther(actor, recipient, 2.0); // 受け渡しは向き合って
  say(recipient, 'お手紙ありがとう！✉️', 4);
  recipient.jumpT = 0.6;
  syncGardenAndDesk();

  // 宛先が住人なら、少し読んでから短いお返事を手紙箱へ返す（往復の可視化）
  if (recipient.kind === 'resident') {
    const timer = setTimeout(() => {
      replyTimers.delete(timer);
      const reply = room.addResidentReply(recipient.id, letter);
      if (reply) {
        say(recipient, 'お返事、手紙箱に置いたよ✉️', 4);
        showToast(`${recipient.params.name}からお返事が届きました✉️`);
        syncGardenAndDesk();
      }
    }, 1800);
    replyTimers.add(timer);
  }
  pumpDeliveryQueue();
}

// ---------- あわいの非同期・虫眼鏡点検（仮置き改善メモ） ----------
let awaiInspectLock = null;
function scheduleAwaiInspection() {
  if (awaiInspectLock) return;
  const pending = room.uninspectedProposals();
  if (!pending.length) return;
  const targetProposal = pending[pending.length - 1];
  const awai = residentActors.awai;
  if (!renderer || !awai || awai.lying) {
    // 3D非表示または就寝中は静かに非同期点検だけ完了させる
    awaiInspectLock = targetProposal.id;
    setTimeout(() => {
      room.inspectProposal(targetProposal.id);
      awaiInspectLock = null;
      syncGardenAndDesk();
    }, 900);
    return;
  }
  awaiInspectLock = targetProposal.id;
  awai.inspecting = true;
  awai.napUntil = 0;
  awai.gesture = undefined;
  awai.errand = null;
  awai.queue = [];
  const deskSpot = life.PLACES.desk.spots[1];
  awai.lookAt = null;
  awai.target = clampToIsland(deskSpot[0], deskSpot[1]);
  say(awai, '机の仮置きメモを見にいきます🔍', 3);
  awai.arriveAction = () => {
    awai.lookAt = [deskSpot[2], deskSpot[3]]; // 机の紙の山を向いて点検
    say(awai, `「${targetProposal.title}」を点検中…🔍`, 2.6);
    setTimeout(() => {
      const done = room.inspectProposal(targetProposal.id);
      awai.inspecting = false;
      awaiInspectLock = null;
      if (done) {
        say(awai, '点検メモを添えておきました🔍', 4);
        showToast(`あわいが「${done.title}」に点検メモを添えました🔍`);
        const h = residentActors.hotori;
        if (h && !isBusy(h)) later(() => say(h, '点検ありがとう。採るかどうかは持ち主に任せよう', 3.5), 1500);
      }
      syncGardenAndDesk();
      scheduleAwaiInspection();
    }, 1600);
  };
}

// ---------- 寄り合いと自律散開（収束と拡散の生活表現） ----------
const pairCooldown = new Map();
let socialCheckTimer = 0.8;
let crowdCheckTimer = 2.5;
let crowdStreak = 0;

const recentTopics = []; // 直近に使った話題（同じ掛け合いを続けない）
const LINE_GAP = 1.35;

// すれ違い・寄り合いの掛け合い（双方の性質と直近の出来事から2往復）
function startConversation(a, b, nowSec) {
  // よくしゃべる方から話しかける
  const [s, l] = a.traits.sociability >= b.traits.sociability ? [a, b] : [b, a];
  const lvl = room.bondLevelOf(s.id, l.id);
  const sMode = s.kind === 'resident' ? residentMode(s.id) : null;
  const next = life.chooseErrand(s.traits, lifeCtx, { mode: sMode, last: s.lastErrand });
  const convo = life.buildConversation(actorInfo(s), actorInfo(l), lifeCtx, recentTopics, Math.random, {
    bond: lvl, nextPlace: next.label,
  });
  recentTopics.unshift(convo.topic);
  if (recentTopics.length > 4) recentTopics.length = 4;

  // 仲良しほど寄り合いが少し長い
  const duration = convo.lines.length * LINE_GAP + 0.8 + lvl * 0.8;
  a.lastSocialAt = b.lastSocialAt = nowSec + duration;
  a.socialPauseUntil = b.socialPauseUntil = nowSec + duration;
  faceEachOther(a, b, duration);
  s.jumpT = 0.26;
  convo.lines.forEach(([who, text], i) => {
    const speaker = who === 0 ? s : l;
    later(() => { if (actors.includes(speaker)) say(speaker, text, LINE_GAP + 1.1); }, i * LINE_GAP * 1000);
  });
  later(() => {
    if (!actors.includes(s) || !actors.includes(l)) return;
    const newLvl = room.bumpBond(s.id, l.id, 1);
    room.noteEvent('chat');
    if (lifeCtx.slot === 'evening') room.noteEvent('chat_evening');
    if (newLvl >= 1) {
      spawnFloatMark((s.group.position.x + l.group.position.x) / 2,
        (s.group.position.z + l.group.position.z) / 2, newLvl >= 3 ? '♥' : '♪');
    }
    // 仲良しは、ときどき隣に座ってお茶にする
    const sitChance = newLvl >= 3 ? 0.5 : newLvl >= 2 ? 0.3 : 0;
    if (sitChance && Math.random() < sitChance && s.id !== 'player' && l.id !== 'player') {
      sitTogether(s, l, () => room.noteEvent('tea_together'));
    } else if (!isBusy(s) && s.id !== 'player') {
      startErrand(s, sMode, next); // 自分のキャラはタップした行き先を優先する
    }
  }, duration * 1000);
}

const GATHER_GESTURES = new Set(['tea', 'warm', 'sit']);
function updateSocialEcology(dt, nowSec) {
  // 1. すれ違いの弱い共鳴（立ち止まって向き合い一言かわす）
  socialCheckTimer -= dt;
  if (socialCheckTimer <= 0) {
    socialCheckTimer = 0.65;
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      if (a.lying || a.delivering || a.inspecting || a.hosting || a.napUntil > nowSec || nowSec < a.socialPauseUntil || nowSec - a.lastSocialAt < 10) continue;
      for (let j = i + 1; j < actors.length; j++) {
        const b = actors[j];
        if (b.lying || b.delivering || b.inspecting || b.hosting || b.napUntil > nowSec || nowSec < b.socialPauseUntil || nowSec - b.lastSocialAt < 10) continue;
        const d = Math.hypot(a.group.position.x - b.group.position.x, a.group.position.z - b.group.position.z);
        if (d > 1.05 || d < 0.2) continue;
        const key = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
        if (nowSec - (pairCooldown.get(key) || -99) < 26) continue;
        pairCooldown.set(key, nowSec);
        startConversation(a, b, nowSec);
        break;
      }
    }
  }

  // 2. 過密回避・自律散開（3体以上が同じ場所に固まり続けたら各自の持ち場へ散る）
  crowdCheckTimer -= dt;
  if (crowdCheckTimer <= 0) {
    crowdCheckTimer = 2.6;
    let crowdedCluster = null;
    for (const center of actors) {
      if (center.lying) continue;
      const near = actors.filter((o) => !o.lying
        && Math.hypot(o.group.position.x - center.group.position.x, o.group.position.z - center.group.position.z) < 1.35);
      if (near.length >= 3) { crowdedCluster = near; break; }
    }
    if (crowdedCluster) {
      crowdStreak += 1;
      // ちゃぶ台・焚き火・ベンチに集まっているときは、少し長めに見守ってから散開
      const allGather = crowdedCluster.every((a) => GATHER_GESTURES.has(a.gesture));
      if (crowdStreak >= (allGather ? 6 : 2)) {
        crowdStreak = 0;
        crowdedCluster.forEach((a, idx) => {
          if (a.delivering || a.inspecting || a.hosting || a.id === 'player') return;
          if (GATHER_GESTURES.has(a.gesture) && !allGather) return; // 並んでお茶・焚き火中はそのまま
          const mode = a.kind === 'resident' ? residentMode(a.id) : null;
          const base = mode && room.MODE_SPOTS[mode];
          const angle = (idx / crowdedCluster.length) * Math.PI * 2 + Math.random() * 0.6;
          a.arriveAction = null;
          a.errand = null;
          a.gesture = undefined;
          a.queue = [];
          a.target = base
            ? clampToIsland(base[0] + Math.cos(angle) * 0.85, base[1] + Math.sin(angle) * 0.85)
            : randomSpot();
        });
      }
    } else {
      crowdStreak = 0;
    }
  }
}

// ---------- カメラ（ドラッグ回転・ズーム・自動回転） ----------
const cam = { theta: 0.6, phi: 0.95, radius: 11.5, lastTouch: 0 };
const pointers = new Map();
let downInfo = null;
let pinchDist = 0;

function bindControls(el) {
  el.addEventListener('pointerdown', (e) => {
    el.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    downInfo = { x: e.clientX, y: e.clientY, t: performance.now() };
    cam.lastTouch = performance.now();
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });
  el.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    cam.lastTouch = performance.now();
    if (pointers.size === 1) {
      cam.theta -= (e.clientX - prev.x) * 0.005;
      cam.phi = THREE.MathUtils.clamp(cam.phi - (e.clientY - prev.y) * 0.004, 0.35, 1.35);
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0) cam.radius = THREE.MathUtils.clamp(cam.radius * pinchDist / d, 6, 18);
      pinchDist = d;
    }
  });
  const up = (e) => {
    const wasTap = downInfo && pointers.size === 1
      && Math.hypot(e.clientX - downInfo.x, e.clientY - downInfo.y) < 7
      && performance.now() - downInfo.t < 400;
    pointers.delete(e.pointerId);
    if (wasTap) tapStage(e);
    downInfo = null;
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', (e) => pointers.delete(e.pointerId));
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    cam.radius = THREE.MathUtils.clamp(cam.radius + e.deltaY * 0.01, 6, 18);
    cam.lastTouch = performance.now();
  }, { passive: false });
}

function activateTab(tabName) {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
  document.querySelectorAll('.tab-page').forEach((p) => p.classList.toggle('active', p.id === `tab-${tabName}`));
}

// 自分のキャラをタップで歩かせる（行き先の仕草・うとうとを解く）
function commandPlayer(dest, { faceActor = null, facePoint = null } = {}) {
  player.target = dest;
  player.queue = [];
  player.errand = null;
  player.gesture = undefined;
  player.napUntil = 0;
  player.lookAt = null;
  player.lookAtActor = null;
  player.lastCommandAt = performance.now() / 1000;
  // 着いたら相手（または対象物）の方を向く
  player.arriveAction = (faceActor || facePoint) ? () => {
    if (faceActor && actors.includes(faceActor)) player.lookAtActor = faceActor;
    else if (facePoint) player.lookAt = facePoint;
  } : null;
}

const raycaster = new THREE.Raycaster();
function showTapRing(x, z) {
  tapRing.position.set(x, 0.04, z);
  tapRing.scale.setScalar(0.5);
  tapRing.visible = true;
  tapRingT = 0;
}

function tapStage(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(ndc, camera);

  // 1. 住人・来訪者のタップ判定
  const actorRoots = actors.filter((a) => a.id !== 'player').map((a) => a.group);
  const actorHits = raycaster.intersectObjects(actorRoots, true);
  if (actorHits.length) {
    let node = actorHits[0].object;
    while (node && !node.userData.actorId) node = node.parent;
    const hitActor = node ? actorById(node.userData.actorId) : null;
    if (hitActor) {
      hitActor.jumpT = 0.42;
      hitActor.socialPartner = player;
      hitActor.socialFacePos = [player.group.position.x, player.group.position.z];
      hitActor.socialPauseUntil = performance.now() / 1000 + 2.0;
      if (hitActor.kind === 'resident') {
        const r = room.getState().residents.find((x) => x.id === hitActor.id);
        const label = r ? room.displayLabel(r.task_label) : '';
        say(hitActor, label ? `${label}（${r.speech || 'よろしくね'}）` : (r?.speech || 'やっほー！'), 4.5);
      } else {
        say(hitActor, hitActor.params.phrase || `${hitActor.params.name}です！`, 4.5);
      }
      // 性質を言葉で（数値は出さない）＋よく話す相手
      const friendId = room.closestFriend(hitActor.id);
      const friendActor = friendId ? actorById(friendId) : null;
      const friendText = friendActor ? ` 最近は${friendActor.params.name}とよく話しています。` : '';
      showToast(`${hitActor.params.name}: ${life.describeTraits(hitActor.traits)}${friendText}`, 5200);
      const hp = hitActor.group.position;
      commandPlayer(approachPoint(hp.x, hp.z, player.group.position.x, player.group.position.z), { faceActor: hitActor });
      return;
    }
  }

  // 2. 庭・郵便受け・机のタップ判定
  const landmarkHits = raycaster.intersectObjects([potGroup, gardenFloraGroup, garden, mailbox, desk], true);
  if (landmarkHits.length) {
    let node = landmarkHits[0].object;
    while (node && !node.userData.tapKind) node = node.parent;
    const kind = node?.userData?.tapKind;
    if (kind === 'garden') {
      const stageLabel = room.POT_STAGE_LABELS[room.potGrowth()];
      const div = room.gardenDiversity();
      showToast(`🌱 季節の鉢: ${stageLabel} ／ 多様性の草花: ${div.count}種`);
      room.noteEvent('garden_visit');
      if (residentActors.awai && !residentActors.awai.lying) {
        say(residentActors.awai, `鉢は「${stageLabel}」、草花は${div.count}種育っています🌱`, 4);
      }
      const gs = life.PLACES.garden.spots[1];
      commandPlayer(clampToIsland(gs[0], gs[1]), { facePoint: [GARDEN_POS.x, GARDEN_POS.z] });
      return;
    }
    if (kind === 'mailbox') {
      const unread = room.unreadCount();
      activateTab('letters');
      showToast(unread > 0 ? `📮 未読の手紙が ${unread} 通あります` : '📮 手紙箱を開きました');
      const ms = life.PLACES.mail.spots[0];
      commandPlayer(clampToIsland(ms[0], ms[1]), { facePoint: [MAILBOX_POS.x, MAILBOX_POS.z] });
      return;
    }
    if (kind === 'desk') {
      const w = room.deskWorkload();
      activateTab('proposals');
      showToast(w.hasProvisional ? '📋 机に仮置きの改善メモが載っています' : '📋 机の上は整理されています');
      const ds = life.PLACES.desk.spots[0];
      commandPlayer(clampToIsland(ds[0], ds[1]), { facePoint: [ds[2], ds[3]] });
      return;
    }
  }

  // 3. 地面タップで自分のキャラが歩く
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(plane, hit)) {
    const dest = clampToIsland(hit.x, hit.z);
    commandPlayer(dest);
    showTapRing(dest[0], dest[1]);
  }
}

// ---------- 時間帯（端末時刻＋プレビュー切替で空・光・池が変わる） ----------
let timeOverride = 'auto';
const WEATHER_DIM = { cloudy: 0.2, rain: 0.38, snow: 0.26 };
let currentWeather = 'sunny';
const OVERRIDE_HOURS = { morning: 7.5, noon: 12.5, dusk: 18.2, night: 22.0 };
const DAY_KEYS = [
  [0, '#16264a', '#33456e', '#c8d8f2', 0.25, 0.35, 1],
  [5, '#2c4470', '#7a7fa8', '#e8d8c8', 0.4, 0.45, 0.7],
  [7, '#7ab8e0', '#ffe3c2', '#ffd9a0', 1.2, 0.8, 0],
  [12, '#5db2ea', '#d8f2fb', '#fff3d8', 1.7, 0.95, 0],
  [17, '#6a9fd8', '#ffd9b0', '#ffc98a', 1.25, 0.8, 0],
  [19, '#4a5a96', '#f2a56a', '#ff9a5c', 0.7, 0.55, 0.35],
  [21, '#16264a', '#33456e', '#c8d8f2', 0.25, 0.35, 1],
  [24, '#16264a', '#33456e', '#c8d8f2', 0.25, 0.35, 1],
];
function dayPalette(hour) {
  let i = 0;
  while (i < DAY_KEYS.length - 2 && hour >= DAY_KEYS[i + 1][0]) i++;
  const a = DAY_KEYS[i], b = DAY_KEYS[i + 1];
  const t = THREE.MathUtils.clamp((hour - a[0]) / (b[0] - a[0]), 0, 1);
  const mix = (ca, cb) => new THREE.Color(ca).lerp(new THREE.Color(cb), t);
  return {
    top: mix(a[1], b[1]), bottom: mix(a[2], b[2]), sunColor: mix(a[3], b[3]),
    sunI: THREE.MathUtils.lerp(a[4], b[4], t),
    hemiI: THREE.MathUtils.lerp(a[5], b[5], t),
    night: THREE.MathUtils.lerp(a[6], b[6], t),
  };
}
function applyTimeOfDay() {
  const now = new Date();
  const realHour = now.getHours() + now.getMinutes() / 60;
  const hour = timeOverride === 'auto' ? realHour : OVERRIDE_HOURS[timeOverride];
  const pal = dayPalette(hour);
  // 天気（日付由来の決定的な値）。雨・雪・くもりは空を少し灰色に寄せ、日差しを弱める
  const weather = life.weatherOf(now);
  const wf = WEATHER_DIM[weather] || 0;
  if (wf > 0) {
    const grey = new THREE.Color(weather === 'snow' ? 0xd6dbe2 : 0x8e97a4).multiplyScalar(1 - pal.night * 0.7);
    pal.top.lerp(grey, wf);
    pal.bottom.lerp(grey, wf * 0.8);
    pal.sunI *= 1 - wf * 0.9;
    pal.hemiI *= 1 - wf * 0.25;
  }
  currentWeather = weather;
  skyUniforms.uTop.value.copy(pal.top);
  skyUniforms.uBottom.value.copy(pal.bottom);
  skyUniforms.uSunColor.value.copy(pal.sunColor);
  skyUniforms.uNight.value = pal.night;
  // 夕方（17時半〜19時半）にあわいの青などが少し深くなる
  setDuskFactor(Math.max(0, 1 - Math.abs(hour - 18.4) / 1.6));

  // 池シェーダーにも空と光の色を連動させる
  pondUniforms.uSkyColor.value.copy(pal.bottom);
  pondUniforms.uSunColor.value.copy(pal.sunColor);
  pondUniforms.uNight.value = pal.night;

  let ang = ((hour - 6) / 12) * Math.PI;
  if (Math.sin(ang) < 0) ang += Math.PI;
  const dir = new THREE.Vector3(Math.cos(ang), Math.max(Math.sin(ang), 0.15), 0.35).normalize();
  skyUniforms.uSunDir.value.copy(dir);
  sun.position.copy(dir).multiplyScalar(14);
  sun.color.copy(pal.sunColor);
  sun.intensity = pal.sunI;
  hemi.intensity = pal.hemiI;
  scene.fog.color.copy(pal.bottom);
  windowLight.intensity = pal.night * (IS_MODERN_LIGHT ? 3.4 : 1.05);
  // 家ごとの窓明かり（住人が寝ていると少し落とした灯り）
  for (const hw of houseWindows) {
    const owner = residentActors[hw.owner];
    hw.mat.color.set(pal.night > 0.4 ? (owner && owner.lying ? 0xc9a060 : 0xffd98a) : 0xbfe3f2);
  }
  // 街灯と焚き火（夕方〜夜に灯る）
  for (const lb of lampBulbs) {
    lb.mat.color.set(pal.night > 0.3 ? 0xffe3a0 : 0xf2ead8);
    lb.halo.material.opacity = quality === 'high' ? Math.max(0, pal.night - 0.3) * 0.8 : 0;
    lb.halo.visible = quality === 'high' && pal.night > 0.3;
  }
  fireLit = pal.night > 0.2 || hour >= 16.5 || hour < 6;

  // 庭の灯りも夕方〜夜にほのかに灯る
  const lanternActive = room.gardenDiversity().niches.lantern;
  gardenLight.intensity = lanternActive ? Math.max(0, pal.night - 0.15) * (IS_MODERN_LIGHT ? 1.8 : 0.65) : 0;
  if (lanternCoreMat) {
    lanternCoreMat.color.set(pal.night > 0.3 ? 0xffdf8e : 0xf2ead8);
  }

  particleMat.color.set(pal.night > 0.5 ? 0xd8f79a : 0xf7c8d8);
  particleMat.opacity = pal.night > 0.5 ? 0.95 : 0.8;
  const label = hour < 5 ? '深夜' : hour < 9 ? '朝' : hour < 16 ? '昼' : hour < 19 ? '夕方' : '夜';
  const suffix = timeOverride === 'auto' ? '' : '（空プレビュー）';
  const clockText = `${label} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} ${life.WEATHER_LABELS[weather]}${suffix}`;
  if ($('#clock').textContent !== clockText) $('#clock').textContent = clockText;
  return { night: pal.night, hour };
}

// ---------- 生活アニメーション ----------
const MODE_GESTURE = { reviewing: 'type', researching: 'read', auditing: 'magnify', waiting: 'tea' };
function residentMode(id) {
  const r = room.getState().residents.find((x) => x.id === id);
  return r ? r.mode : 'waiting';
}
function isSeated(actor) { return !!actor.errand?.seat && actor.gesture !== undefined && !actor.target && !actor.lying; }
let walkerList = [];
function walkersExcept(actor) { return walkerList.filter((w) => w !== actor.walker); }
function stateTimeout(actor, st) {
  const base = life.ACTOR_STATES[st]?.timeout ?? 30;
  if (st === 'walk') return Math.max(base, (actor.walker.budget || 0) + 4);
  if (st === 'work' || st === 'rest') return Math.max(base, (actor.errand?.stay || 0) + 8);
  return base;
}
// 状態が長引いたときの自然な解消（詰まり・重なり・無限ループを残さない）
function resolveStaleState(actor, st, mode) {
  if (st === 'talk') {
    actor.socialPauseUntil = 0;
    actor.socialPartner = null;
  } else if (st === 'deliver') {
    if (actor.arriveAction) { const fn = actor.arriveAction; actor.arriveAction = null; actor.target = null; fn(); }
    else finishDelivery(actor);
  } else if (st === 'inspect' || st === 'host') {
    if (actor.arriveAction) { const fn = actor.arriveAction; actor.arriveAction = null; actor.target = null; fn(); }
    else if (st === 'host') actor.hosting = false;
    else { actor.inspecting = false; awaiInspectLock = null; }
  } else if (st === 'walk') {
    actor.target = null;
    actor.queue = [];
    if (actor.arriveAction && !actor.errand) { const fn = actor.arriveAction; actor.arriveAction = null; fn(); }
    actor.arriveAction = null;
    actor.errand = null;
    actor.idleTimer = 0.5;
  } else if (st === 'work' || st === 'rest') {
    actor.idleTimer = 0;
  } else if (st === 'idle') {
    if (actor.kind !== 'player') startErrand(actor, mode);
  }
}

function updateActor(actor, dt, t, night, nowSec) {
  const { group, parts } = actor;
  const mode = actor.kind === 'resident' ? residentMode(actor.id) : null;

  // 寝る時はまず昼寝マットのそばまで歩いてから横になる（その場で倒れ込まない）
  const napping = actor.napUntil > nowSec;
  const wantsSleep = !actor.delivering && !actor.inspecting
    && (mode === 'sleeping' || (mode === 'resting' && night > 0.6) || napping);
  if (actor.wasNapping && !napping && !actor.delivering) {
    // うとうとから起きる
    actor.gesture = undefined;
    if (!actor.speech || nowSec >= actor.speechUntil) say(actor, 'ふぁ…ひと眠りした', 2.6);
  }
  actor.wasNapping = napping;
  const napSpot = room.MODE_SPOTS.sleeping;
  if (wantsSleep) {
    const distToMat = Math.hypot(group.position.x - napSpot[0], group.position.z - napSpot[1]);
    if (distToMat > 0.65) {
      actor.lying = false;
      if (!actor.target) actor.target = clampToIsland(napSpot[0] + (actor.phase % 0.4) - 0.2, napSpot[1]);
    } else {
      actor.lying = true;
      actor.target = null;
    }
  } else {
    actor.lying = false;
  }

  parts.body.rotation.x = THREE.MathUtils.lerp(parts.body.rotation.x, actor.lying ? -1.25 : 0, dt * 3.5);
  if (actor.lying) {
    parts.body.position.y = 0.18;
    actor.sleepZTimer -= dt;
    if (actor.sleepZTimer <= 0) {
      actor.sleepZTimer = 7 + Math.random() * 6;
      if (!actor.speech || nowSec >= actor.speechUntil) say(actor, 'すやすや…💤', 2.6);
    }
  }

  // 目標決定
  if (!actor.target && actor.queue.length) {
    actor.target = actor.queue.shift();
  }
  const socialPaused = nowSec < actor.socialPauseUntil;
  if (!socialPaused) actor.socialPartner = null;
  if (!actor.target && !actor.lying && !wantsSleep && !actor.delivering && !actor.inspecting && !actor.hosting && !socialPaused) {
    actor.idleTimer -= dt;
    if (actor.idleTimer <= 0) {
      if (actor.kind === 'player' && nowSec - actor.lastCommandAt < 25) {
        // タップで歩かせた直後の自分のキャラはしばらくその場で待つ
        actor.idleTimer = 4;
      } else if (actor.kind !== 'resident' && actor.params.phrase && Math.random() < 0.15) {
        actor.idleTimer = 3;
        say(actor, actor.params.phrase, 3.5);
      } else {
        // 性質 × 時刻 × 島の状態 × 天気で次の行き先を選ぶ
        startErrand(actor, mode);
      }
    }
  }

  // 配達中は宛先が動いても追いかける（会話の距離まで寄れたら手渡し）
  const dlv = actor.delivering;
  if (dlv && dlv.stage === 'to_recipient' && actors.includes(dlv.recipient) && !socialPaused) {
    const rp = dlv.recipient.group.position;
    const dR = Math.hypot(rp.x - group.position.x, rp.z - group.position.z);
    if (dR < nav.TALK_DIST + 0.12 && actor.arriveAction) {
      actor.target = null;
      const fn = actor.arriveAction; actor.arriveAction = null; fn();
    } else {
      actor.retargetT = (actor.retargetT || 0) - dt;
      if (actor.retargetT <= 0) {
        actor.retargetT = 1.5;
        const tgt = actor.target;
        if (!tgt || Math.hypot(tgt[0] - rp.x, tgt[1] - rp.z) > nav.TALK_DIST + 0.45) {
          actor.target = approachPoint(rp.x, rp.z, group.position.x, group.position.z);
        }
      }
    }
  }

  // 経路: 目標が変わったら引き直す（障害物を迂回する格子A*＋見通しで間引き）
  const w = actor.walker;
  w.speed = (SPEED[actor.params.personality] || 0.6) * (actor.delivering ? 1.15 : 1);
  w.priority = actor.delivering ? 3 : (actor.inspecting || actor.hosting) ? 2 : actor.kind === 'player' ? 1 : 0;
  if (actor.target !== actor.navFor) {
    actor.navFor = actor.target;
    if (actor.target) {
      w.x = group.position.x; w.z = group.position.z;
      nav.setGoal(w, actor.target[0], actor.target[1]);
      actor.stateSince = nowSec; // 区間ごとに歩行のタイムアウトを測り直す
    } else {
      nav.clearGoal(w);
    }
  }

  // 歩行（会話・受け渡し中は立ち止まって相手の方を向く）
  let walking = false;
  let desiredYaw = null;
  const partner = actor.socialPartner && actors.includes(actor.socialPartner) ? actor.socialPartner : null;
  if (socialPaused && !actor.lying) {
    const fp = partner ? [partner.group.position.x, partner.group.position.z] : actor.socialFacePos;
    if (fp) {
      desiredYaw = nav.headingTo(group.position.x, group.position.z, fp[0], fp[1]);
      // 近すぎたら半歩さがって、話しやすい距離で止まる
      const d = Math.hypot(fp[0] - group.position.x, fp[1] - group.position.z);
      if (partner && d < nav.TALK_DIST - 0.12 && d > 1e-3 && !isSeated(actor)) {
        const k = Math.min(0.25 * dt, nav.TALK_DIST - 0.12 - d);
        const [nx, nz] = nav.resolvePoint(
          group.position.x - (fp[0] - group.position.x) / d * k,
          group.position.z - (fp[1] - group.position.z) / d * k,
        );
        group.position.x = nx; group.position.z = nz;
      }
    }
  } else if (actor.target && !actor.lying) {
    w.x = group.position.x; w.z = group.position.z;
    const res = nav.stepWalker(w, walkersExcept(actor), dt);
    group.position.x = w.x; group.position.z = w.z;
    if (res === 'walking') {
      walking = w.moving;
      desiredYaw = Math.atan2(w.dirX, w.dirZ);
    } else {
      // 着いた／行けないので近くで止まった（猶予つきの到達判定）
      const tgt = actor.target;
      const far = tgt ? Math.hypot(tgt[0] - group.position.x, tgt[1] - group.position.z) : 0;
      actor.target = null;
      actor.navFor = null;
      if (actor.arriveAction) {
        const fn = actor.arriveAction;
        actor.arriveAction = null;
        if (res === 'gaveup' && far > 1.2 && actor.errand && !actor.delivering && !actor.inspecting && !actor.hosting) {
          // 寄り道は諦めて次の行動へ（詰まらない）
          actor.errand = null;
          actor.queue = [];
          actor.idleTimer = 0.6 + Math.random();
        } else {
          fn();
        }
      }
    }
  }
  if (desiredYaw === null && !actor.lying) {
    const la = actor.lookAtActor && actors.includes(actor.lookAtActor)
      ? [actor.lookAtActor.group.position.x, actor.lookAtActor.group.position.z] : actor.lookAt;
    if (la && Math.hypot(la[0] - group.position.x, la[1] - group.position.z) > 0.05) {
      desiredYaw = nav.headingTo(group.position.x, group.position.z, la[0], la[1]);
    }
  }
  // 座っている人は体ごと回らず、顔だけ相手へ
  const seated = isSeated(actor) && !walking;
  if (desiredYaw !== null && !(seated && socialPaused)) {
    group.rotation.y = nav.turnToward(group.rotation.y, desiredYaw, dt);
  }
  actor.headYaw = (seated && socialPaused && desiredYaw !== null)
    ? THREE.MathUtils.clamp(nav.wrapAngle(desiredYaw - group.rotation.y), -1.0, 1.0) : 0;

  // 状態機械: 旗から状態を導き、状態ごとのタイムアウトで自然に解消する
  const st = life.deriveState({
    lying: actor.lying, wantsSleep, delivering: !!actor.delivering, inspecting: !!actor.inspecting,
    hosting: !!actor.hosting, talking: socialPaused, walking: !!actor.target,
    errandState: actor.errand?.state, arrived: !!actor.errand && !actor.target && actor.gesture !== undefined,
  });
  if (st !== actor.state) {
    actor.state = st;
    actor.stateSince = nowSec;
  } else if (nowSec - actor.stateSince > stateTimeout(actor, st)) {
    actor.stateSince = nowSec;
    resolveStaleState(actor, st, mode);
  }

  // モード別の手持ち小道具の表示切替
  // 仕草: 行き先に着いていればその場の仕草、それ以外は実活動（mode）の仕草
  const act = actor.gesture !== undefined ? actor.gesture : (MODE_GESTURE[mode] || null);
  const { props } = parts;
  if (props) {
    const showEnv = !!actor.carryingEnvelope || (mode === 'mailing' && !actor.lying && actor.gesture === undefined);
    const showMag = !showEnv && !actor.lying && (!!actor.inspecting || act === 'magnify');
    const showBook = !showEnv && !showMag && !actor.lying && !walking && act === 'read';
    const showTea = !showEnv && !showMag && !actor.lying && !walking && act === 'tea';
    const showCan = !showEnv && !showMag && !actor.lying && !walking && act === 'water';
    if (props.wateringCan) props.wateringCan.visible = showCan;
    props.envelope.visible = showEnv;
    props.magnifier.visible = showMag;
    props.book.visible = showBook;
    props.teacup.visible = showTea;
  }

  // 仕草: 歩行の上下動・腕振り、モード別の手仕事（カタカタ・お茶・読書・虫眼鏡）、跳ね
  const bob = walking ? Math.abs(Math.sin(t * 9 + actor.phase)) * 0.07 : Math.sin(t * 1.8 + actor.phase) * 0.015;
  let jump = 0;
  if (actor.jumpT > 0) {
    actor.jumpT -= dt;
    jump = Math.sin(Math.max(actor.jumpT, 0) / 0.6 * Math.PI) * 0.22;
  }
  // ベンチに座ると腰の高さが座面に乗る
  actor.sitLift = THREE.MathUtils.lerp(actor.sitLift || 0, isSeated(actor) ? 0.24 : 0, Math.min(1, dt * 5));
  if (!actor.lying) parts.body.position.y = bob + jump + actor.sitLift;

  const swing = walking ? Math.sin(t * 9 + actor.phase) * 0.65 : Math.sin(t * 1.8 + actor.phase) * 0.06;
  if (!walking && !actor.lying && act === 'type') {
    // 机でカタカタ確認作業
    parts.armL.rotation.x = -0.55 + Math.sin(t * 14 + actor.phase) * 0.12;
    parts.armR.rotation.x = -0.55 + Math.cos(t * 14 + actor.phase) * 0.12;
  } else if (!walking && !actor.lying && act === 'read') {
    // 本を両手で支えてページを読む
    parts.armL.rotation.x = -0.62;
    parts.armR.rotation.x = -0.62;
  } else if (!walking && !actor.lying && (actor.inspecting || act === 'magnify')) {
    // 虫眼鏡を構えて覗き込む
    parts.armL.rotation.x = swing;
    parts.armR.rotation.x = -0.88 + Math.sin(t * 2.4 + actor.phase) * 0.08;
  } else if (!walking && !actor.lying && act === 'water') {
    // 花壇にじょうろで水やり（ゆっくり傾ける）
    parts.armL.rotation.x = swing;
    parts.armR.rotation.x = -0.75 + Math.sin(t * 1.3 + actor.phase) * 0.12;
  } else if (!walking && !actor.lying && act === 'draw') {
    // 井戸のつるべを交互にたぐる
    parts.armL.rotation.x = -1.1 + Math.sin(t * 2.2 + actor.phase) * 0.35;
    parts.armR.rotation.x = -1.1 - Math.sin(t * 2.2 + actor.phase) * 0.35;
  } else if (!walking && !actor.lying && act === 'warm') {
    // 焚き火に手をかざす
    parts.armL.rotation.x = -0.95 + Math.sin(t * 0.8 + actor.phase) * 0.05;
    parts.armR.rotation.x = -0.95 + Math.cos(t * 0.8 + actor.phase) * 0.05;
  } else if (!walking && !actor.lying && act === 'sit') {
    // ベンチで膝に手を置いてのんびり
    parts.armL.rotation.x = -0.35;
    parts.armR.rotation.x = -0.35;
  } else if (!walking && !actor.lying && act === 'tea') {
    // 湯呑みを持ってときどき一口飲む
    const sip = Math.max(0, Math.sin(t * 0.7 + actor.phase));
    parts.armL.rotation.x = swing;
    parts.armR.rotation.x = -0.52 - Math.pow(sip, 4) * 0.42;
  } else {
    parts.armL.rotation.x = swing;
    parts.armR.rotation.x = actor.carryingEnvelope ? -0.58 : -swing;
  }

  if (mode === 'celebrating' && !walking) {
    parts.armL.rotation.z = 2.6; parts.armR.rotation.z = -2.6;
  } else {
    parts.armL.rotation.z = 0.12; parts.armR.rotation.z = -0.12;
  }

  // 眠気リズム: 眠い時間帯ほどお茶の合間に舟を漕ぐ。眺める仕草は少し顔を上げる
  const sleepy = life.sleepiness(actor.traits, lifeCtx.slot);
  const drowsyNod = (!walking && !actor.lying && act === 'tea')
    ? Math.max(0, Math.sin(t * 0.85 + actor.phase)) * (0.08 + sleepy * 0.14)
    : 0;
  const gazeUp = (!walking && !actor.lying && act === 'gaze') ? -0.16 : 0;
  parts.head.rotation.x = drowsyNod + gazeUp;
  parts.head.rotation.z = Math.sin(t * 0.9 + actor.phase) * 0.05;
  parts.head.rotation.y = socialPaused ? (actor.headYaw || 0)
    : walking ? 0 : (actor.lookAt || actor.lookAtActor ? Math.sin(t * 0.5 + actor.phase) * 0.12 : Math.sin(t * 0.5 + actor.phase) * 0.35);

  // 瞬き
  actor.blinkTimer -= dt;
  const blink = actor.blinkTimer < 0.12;
  if (actor.blinkTimer <= 0) actor.blinkTimer = 1.6 + Math.random() * 3;
  for (const eye of parts.eyes) eye.scale.y = (blink || actor.lying ? 0.12 : 1) * (eye.userData.baseScaleY || 1);
}

// 焚き火の炎・洗濯物の揺れ（揺らぎは高画質のみ。軽では静止して負荷を抑える）
let fireLit = false;
function updateVillage(dt, t, night) {
  const high = quality === 'high';
  for (const f of flames) {
    f.mesh.visible = fireLit;
    if (!fireLit) continue;
    const k = high ? 1 + Math.sin(t * 2.1 + f.seed) * 0.12 + Math.sin(t * 3.3 + f.seed * 2) * 0.06 : 1;
    f.mesh.scale.set(1, k, 1);
    f.mesh.position.y = 0.1 + (f.h * k) / 2;
  }
  fireGlow.visible = fireLit;
  fireGlowMat.opacity = fireLit ? (high ? 0.22 + Math.sin(t * 1.7) * 0.03 : 0.2) * (0.5 + night * 0.5) : 0;
  for (const c of laundryCloths) {
    c.pivot.rotation.x = high ? Math.sin(t * 1.4 + c.seed) * 0.18 + 0.05 : 0;
  }
}

function updateAmbientSteam(dt, t, night) {
  const high = quality === 'high';
  // 煙突の煙（夕方〜夜、高画質のみ）
  const smokeStrength = high ? THREE.MathUtils.clamp((night - 0.15) * 1.3, 0, 1) : 0;
  for (const p of chimneyPuffs) {
    if (smokeStrength <= 0.01) { p.mesh.visible = false; continue; }
    p.mesh.visible = true;
    const cycle = (t * 0.28 + p.seed) % 1;
    p.mesh.position.set(
      -0.48 + Math.sin(t * 0.9 + p.seed * 6) * 0.08 + cycle * 0.18,
      2.32 + cycle * 0.95,
      -0.22 + Math.cos(t * 0.7 + p.seed * 5) * 0.06,
    );
    p.mesh.scale.setScalar(0.65 + cycle * 1.1);
    p.mat.opacity = Math.sin(cycle * Math.PI) * 0.42 * smokeStrength;
  }
  // ちゃぶ台の湯気（高画質のみ）
  for (const s of teaSteamPuffs) {
    if (!high) { s.mesh.visible = false; continue; }
    s.mesh.visible = true;
    const cycle = (t * 0.45 + s.seed) % 1;
    s.mesh.position.set(
      s.cup[0] + Math.sin(t * 1.8 + s.seed * 9) * 0.025,
      0.46 + cycle * 0.28,
      s.cup[1],
    );
    s.mesh.scale.setScalar(0.6 + cycle * 0.8);
    s.mat.opacity = Math.sin(cycle * Math.PI) * 0.34;
  }
  // タップ波紋リング
  if (tapRing.visible) {
    tapRingT += dt * 2.1;
    if (tapRingT >= 1) {
      tapRing.visible = false;
    } else {
      tapRing.scale.setScalar(0.45 + tapRingT * 1.35);
      tapRingMat.opacity = (1 - tapRingT) * 0.75;
    }
  }
}

const bubbleV = new THREE.Vector3();
function updateBubbles(nowSec) {
  const wrap = $('#canvas-wrap');
  const w = wrap.clientWidth, h = wrap.clientHeight;
  for (const actor of actors) {
    const show = actor.speech && nowSec < actor.speechUntil;
    actor.bubble.style.display = show ? '' : 'none';
    if (!show) continue;
    bubbleV.copy(actor.group.position);
    bubbleV.y += (actor.lying ? 0.85 : 1.55) * actor.params.height;
    bubbleV.project(camera);
    if (bubbleV.z > 1) { actor.bubble.style.display = 'none'; continue; }
    actor.bubble.style.left = `${(bubbleV.x * 0.5 + 0.5) * w}px`;
    actor.bubble.style.top = `${(-bubbleV.y * 0.5 + 0.5) * h}px`;
    const text = `${actor.params.name} ${actor.speech}`;
    if (actor.bubble.dataset.text !== text) {
      actor.bubble.dataset.text = text;
      actor.bubble.innerHTML = '';
      const who = document.createElement('span');
      who.className = 'who';
      who.textContent = actor.params.name;
      actor.bubble.append(who, document.createTextNode(actor.speech));
    }
  }
}

let quality = 'high';
let lastPondVisit = -99;
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  if (!renderer) return;
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  const nowSec = performance.now() / 1000;
  uTime.value = t;
  const { night, hour } = applyTimeOfDay();
  currentHour = hour;
  lifeCtxTimer -= dt;
  if (lifeCtxTimer <= 0) {
    lifeCtxTimer = 2;
    lifeCtx = room.lifeContext(currentHour);
    renderWish();
    // 自分のキャラが池のほとりにいたら（夏の願い「一緒に涼みたい」など）
    const pp = player.group.position;
    if (Math.hypot(pp.x - POND.x, pp.z - POND.z) < POND.r + 0.75 && nowSec - lastPondVisit > 60) {
      lastPondVisit = nowSec;
      room.noteEvent('pond_visit');
    }
  }

  updateSocialEcology(dt, nowSec);
  walkerList = actors.map((a) => {
    a.walker.x = a.group.position.x; a.walker.z = a.group.position.z;
    return a.walker;
  });
  for (const actor of [...actors]) updateActor(actor, dt, t, night, nowSec);
  // キャラ同士の重なりを解消（寝ている・座っている人は動かさない）
  const byWalker = new Map(actors.map((a) => [a.walker, a]));
  walkerList = actors.map((a) => {
    a.walker.x = a.group.position.x; a.walker.z = a.group.position.z;
    return a.walker;
  });
  nav.separate(walkerList, (w) => { const a = byWalker.get(w); return !a || a.lying || isSeated(a); });
  for (const a of actors) { a.group.position.x = a.walker.x; a.group.position.z = a.walker.z; }
  updateVillage(dt, t, night);
  updateCrabs(dt, t);
  updateAmbientSteam(dt, t, night);
  updatePrecip(dt, t);
  updateFloatMarks(dt);

  if (particles.visible) {
    const pos = particleGeo.attributes.position;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      let y = pos.getY(i) - dt * (night > 0.5 ? -0.05 : 0.16);
      if (y < 0.1) y = 3.6;
      if (y > 3.8) y = 0.4;
      pos.setY(i, y);
      let x = pos.getX(i) + Math.sin(t * 0.9 + particleSeed[i]) * dt * 0.25;
      if (x > 5.5) x = -5.5; else if (x < -5.5) x = 5.5;
      pos.setX(i, x);
    }
    pos.needsUpdate = true;
  }
  mailFlag.rotation.z = room.unreadCount() > 0 ? -0.15 : 1.25;

  if ($('#toggle-rotate').checked && performance.now() - cam.lastTouch > 4000) {
    cam.theta += dt * 0.05;
  }
  camera.position.set(
    Math.sin(cam.theta) * Math.sin(cam.phi) * cam.radius,
    Math.cos(cam.phi) * cam.radius + 0.6,
    Math.cos(cam.theta) * Math.sin(cam.phi) * cam.radius,
  );
  camera.lookAt(0, 0.7, 0);
  updateBubbles(nowSec);
  renderer.render(scene, camera);
}

function resize() {
  if (!renderer) return;
  const wrap = $('#canvas-wrap');
  const w = wrap.clientWidth || 640, h = wrap.clientHeight || 480;
  renderer.setSize(w, h);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality === 'high' ? 2 : 1));
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
if (renderer) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $('#canvas-wrap').appendChild(renderer.domElement);
  bindControls(renderer.domElement);
  window.addEventListener('resize', resize);
  resize();
  animate();
} else {
  applyTimeOfDay();
}

// ---------- UI配線 ----------
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}
function fmtTime(iso) {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

for (const btn of document.querySelectorAll('#tabs button')) {
  btn.addEventListener('click', () => activateTab(btn.dataset.tab));
}

const NICHE_LABELS = {
  clover: 'クローバー',
  bellflower: 'つり鐘草',
  mushroom: '小きのこ',
  dandelion: '綿毛草',
  pebbles: '苔石',
  lantern: '庭あかり',
};

function renderGardenStatus() {
  const boxEl = $('#garden-status');
  if (!boxEl) return;
  const stage = room.POT_STAGE_LABELS[room.potGrowth()];
  const div = room.gardenDiversity();
  const names = div.active.map((k) => NICHE_LABELS[k]).filter(Boolean);
  boxEl.textContent = names.length
    ? `🌱 庭の育ち: 季節の鉢「${stage}」 ／ 草花の彩り ${div.count}種（${names.join('・')}）`
    : `🌱 庭の育ち: 季節の鉢「${stage}」 ／ 手紙や日記、来訪でいろんな草花が芽吹きます`;
}

// 住人カード
function renderResidents() {
  renderGardenStatus();
  const list = $('#resident-list');
  if (list.contains(document.activeElement)) return;
  list.innerHTML = '';
  for (const r of room.getState().residents) {
    const card = el('div', 'resident-card');
    card.append(el('h3', null, r.name), el('div', 'role', `${r.role} ／ ${room.MODE_LABELS[r.mode] || r.mode}`));
    card.append(el('div', 'traits', `🌿 ${life.describeTraits(life.RESIDENT_TRAITS[r.id])}`));
    const modeLabel = el('label', null, 'いまの様子');
    const modeSel = document.createElement('select');
    for (const m of room.MODES) {
      const opt = el('option', null, room.MODE_LABELS[m]);
      opt.value = m;
      opt.selected = m === r.mode;
      modeSel.append(opt);
    }
    modeSel.addEventListener('change', () => {
      room.updateResident(r.id, { mode: modeSel.value });
      const actor = residentActors[r.id];
      if (actor && !actor.delivering && !actor.inspecting) {
        actor.target = null;
        actor.queue = [];
        actor.errand = null;
        actor.arriveAction = null;
        actor.gesture = undefined;
        actor.napUntil = 0;
        actor.idleTimer = 0;
      }
      syncGardenAndDesk();
    });
    modeLabel.append(modeSel);
    const taskLabel = el('label', null, '作業ラベル（リポジトリ名・PR番号可）');
    const taskInput = document.createElement('input');
    taskInput.type = 'text';
    taskInput.maxLength = 60;
    taskInput.value = r.task_label;
    taskInput.addEventListener('change', () => room.updateResident(r.id, { task_label: taskInput.value }));
    taskLabel.append(taskInput);
    const shown = el('div', 'role', `表示: ${room.displayLabel(r.task_label) || '（なし）'}`);
    const speechLabel = el('label', null, '吹き出し');
    const speechInput = document.createElement('input');
    speechInput.type = 'text';
    speechInput.maxLength = 40;
    speechInput.value = r.speech;
    speechInput.addEventListener('change', () => {
      room.updateResident(r.id, { speech: speechInput.value });
      const actor = residentActors[r.id];
      if (actor && speechInput.value) say(actor, speechInput.value, 5);
    });
    speechLabel.append(speechInput);
    card.append(modeLabel, taskLabel, shown, speechLabel);
    list.append(card);
  }
  renderGuests();
}

function renderGuests() {
  const area = $('#guest-area');
  area.innerHTML = '';
  const guests = room.getState().guests;
  if (!guests.length) return;
  area.append(el('h3', null, '来訪者'));
  for (const g of guests) {
    const card = el('div', 'resident-card');
    card.append(el('h3', null, g.params.name));
    card.append(el('div', 'traits', `🌿 ${life.describeTraits(life.traitsFor({
      kind: 'guest', personality: g.params.personality, tags: g.tags, phrase: g.params.phrase,
    }))}`));
    card.append(el('div', 'role', g.living ? '島に住んでいます（次回も残ります）' : '遊びに来ています（次回は表示されません）'));
    const actions = el('div', 'entry-actions');
    const liveBtn = el('button', null, g.living ? '住まいを解く' : '住まわせる');
    liveBtn.type = 'button';
    liveBtn.addEventListener('click', () => {
      const nextLiving = !g.living;
      room.setGuestLiving(g.id, nextLiving);
      if (nextLiving && renderer) spawnGuest(g);
      showToast(nextLiving ? `${g.params.name}が島の住人になりました🏡` : `${g.params.name}を来訪中扱いに戻しました`);
    });
    const byeBtn = el('button', null, 'お別れする');
    byeBtn.type = 'button';
    byeBtn.addEventListener('click', () => {
      const actor = actorById(`guest-${g.id}`);
      if (actor) removeActor(actor);
      room.removeGuest(g.id);
      syncGardenAndDesk();
    });
    actions.append(liveBtn, byeBtn);
    card.append(actions);
    area.append(card);
  }
}

// 日記
function renderDiary() {
  const list = $('#diary-list');
  list.innerHTML = '';
  for (const d of room.getState().diary) {
    const li = el('li');
    li.append(el('div', null, d.text), el('div', 'meta', fmtTime(d.at)));
    list.append(li);
  }
}
$('#diary-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('#diary-input');
  if (room.addDiary(input.value)) {
    input.value = '';
    room.noteEvent('diary_user');
    syncGardenAndDesk();
  }
});

// 手紙箱
function renderLetters() {
  const badge = $('#letter-badge');
  const unread = room.unreadCount();
  badge.hidden = unread === 0;
  badge.textContent = unread;
  const toSel = $('#letter-to');
  if (!toSel.options.length) {
    for (const r of room.getState().residents) {
      const opt = el('option', null, r.name);
      opt.value = r.id;
      toSel.append(opt);
    }
  }
  const list = $('#letter-list');
  list.innerHTML = '';
  const names = Object.fromEntries(room.getState().residents.map((r) => [r.id, r.name]));
  for (const letter of room.getState().letters) {
    const cls = letter.isReply ? 'reply' : (letter.read ? '' : 'unread');
    const li = el('li', cls);
    const bodyRow = el('div');
    if (letter.isReply) {
      bodyRow.append(el('span', 'chip chip-reply', '↩ お返事'));
    }
    bodyRow.append(document.createTextNode(letter.body));
    li.append(
      bodyRow,
      el('div', 'meta', `${letter.from} → ${names[letter.to] || letter.to} ／ ${fmtTime(letter.at)}${letter.read || letter.isReply ? '' : ' ／ 配達待ち'}`),
    );
    const actions = el('div', 'entry-actions');
    if (!letter.read && !letter.isReply) {
      const readBtn = el('button', null, '読んだ');
      readBtn.type = 'button';
      readBtn.addEventListener('click', () => { room.markLetterRead(letter.id); syncGardenAndDesk(); });
      actions.append(readBtn);
    }
    const delBtn = el('button', null, '消す');
    delBtn.type = 'button';
    delBtn.addEventListener('click', () => { room.deleteLetter(letter.id); syncGardenAndDesk(); });
    actions.append(delBtn);
    li.append(actions);
    list.append(li);
  }
}
$('#letter-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const letter = room.addLetter({
    to: $('#letter-to').value,
    from: $('#letter-from').value,
    body: $('#letter-body').value,
  });
  if (letter) {
    $('#letter-body').value = '';
    syncGardenAndDesk();
    if (renderer) {
      deliverLetter(letter);
    } else {
      room.markLetterRead(letter.id);
      room.addResidentReply(letter.to, letter);
      syncGardenAndDesk();
    }
  }
});
$('#card-import-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const params = decodeCard($('#card-import').value);
  if (!params) {
    showToast('キャラカードのコードが読めませんでした（MUSETOWN1. で始まるコードを貼ってください）', 4200);
    return;
  }
  const guest = room.addGuest(params);
  $('#card-import').value = '';
  if (renderer) spawnGuest(guest);
  room.addDiary(`${params.name}が島に来訪した。`);
  showToast(`${params.name}が島にやってきました！`);
  syncGardenAndDesk();
});

// 友達掲示板（オプトイン登録。公式な友達検索ではない）
function inviteFriendToIsland(card) {
  const code = friends.cardCode(card);
  let guest = room.getState().guests.find((g) => encodeCard(g.params) === code);
  if (!guest) {
    guest = room.addGuest(card.params, { tags: card.tags });
    room.addDiary(`${card.museName}が友達掲示板から島に来訪した。`);
  }
  if (renderer) {
    const actor = spawnGuest(guest);
    say(actor, card.params.phrase || card.intro || `${card.museName}です、よろしくね`, 6);
  }
  showToast(`${card.museName}を島に呼びました🏡`);
  syncGardenAndDesk();
}

function copyTextWithFallback(text, textareaEl) {
  if (textareaEl) {
    textareaEl.hidden = false;
    textareaEl.value = text;
    textareaEl.select();
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).catch(() => {
      try { document.execCommand('copy'); } catch { /* 無視 */ }
    });
  } else {
    try { document.execCommand('copy'); } catch { /* 無視 */ }
  }
}

function renderFriendList() {
  const list = $('#friend-list');
  list.innerHTML = '';
  const cards = friends.searchCards($('#friend-search').value);
  if (!cards.length) {
    list.append(el('p', 'note', '見つかりませんでした。検索語を変えてみてください。'));
    return;
  }
  for (const card of cards) {
    const p = card.params;
    const node = el('div', 'friend-card');
    const head = el('div', 'friend-head');
    const avatar = el('div', 'friend-avatar');
    avatar.title = `${card.museName}の見た目プレビュー`;
    avatar.style.background =
      p.bodyType === 'plush'
        ? `linear-gradient(to bottom, ${p.bodyColorTop} 0%, ${p.bodyColor} 70%, ${p.outfit === 'none' ? p.bodyColor : p.outfitColor} 100%)`
        : `linear-gradient(to bottom, ${p.hairColor} 0 34%, ${p.skin} 34% 68%, ${p.outfitColor} 68% 100%)`;
    const titleWrap = el('div');
    titleWrap.append(el('h3', null, card.museName));
    const sub = [card.ownerName ? `持ち主: ${card.ownerName}` : '', card.mine ? '自分の登録' : '']
      .filter(Boolean).join(' ／ ');
    if (sub) titleWrap.append(el('div', 'owner', sub));
    const chips = el('div', 'color-chips');
    for (const [color, label] of [[p.hairColor, '髪色'], [p.hairTip, '毛先'], [p.outfitColor, '服の色']]) {
      const chip = el('span');
      chip.style.background = color;
      chip.title = label;
      chips.append(chip);
    }
    titleWrap.append(chips);
    head.append(avatar, titleWrap);
    node.append(head);
    if (card.intro) node.append(el('p', 'intro', card.intro));
    if (card.tags.length) {
      const tags = el('div', 'friend-tags');
      for (const tag of card.tags) {
        const btn = el('button', null, `#${tag}`);
        btn.type = 'button';
        btn.addEventListener('click', () => {
          $('#friend-search').value = tag;
          renderFriendList();
        });
        tags.append(btn);
      }
      node.append(tags);
    }
    if (card.contact) {
      const contact = el('p', 'contact', '接続の手がかり: ');
      if (/^https:\/\//.test(card.contact)) {
        const link = el('a', null, card.contact);
        link.href = card.contact;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        contact.append(link);
      } else {
        contact.append(document.createTextNode(card.contact));
      }
      node.append(contact);
    }
    const actions = el('div', 'entry-actions');
    const inviteBtn = el('button', null, '島に呼ぶ');
    inviteBtn.type = 'button';
    inviteBtn.addEventListener('click', () => inviteFriendToIsland(card));
    const copyBtn = el('button', null, 'キャラカードをコピー');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', () => {
      const code = friends.cardCode(card);
      copyTextWithFallback(code, $('#friend-code-output'));
      copyBtn.textContent = 'コピーしました';
      setTimeout(() => { copyBtn.textContent = 'キャラカードをコピー'; }, 1600);
    });
    actions.append(inviteBtn, copyBtn);
    if (card.mine) {
      const removeBtn = el('button', null, '取り下げる');
      removeBtn.type = 'button';
      bindTwoStepConfirm(removeBtn, 'もう一度押すと取り下げ', () => {
        friends.removeCard(card.id);
        showToast(`「${card.museName}」のカードを取り下げました`);
      });
      actions.append(removeBtn);
    }
    node.append(actions);
    list.append(node);
  }
}

function renderFriendFormOptions() {
  const sel = $('#friend-source');
  if (document.activeElement === sel) return;
  const prev = sel.value;
  sel.innerHTML = '';
  const current = el('option', null, `いまの自分のキャラ（${playerParams.name}）`);
  current.value = 'player';
  sel.append(current);
  loadSlots().forEach((slot, i) => {
    if (!slot) return;
    const opt = el('option', null, `スロット${i + 1}: ${slot.name}`);
    opt.value = `slot-${i}`;
    sel.append(opt);
  });
  if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
  const nameInput = $('#friend-muse-name');
  if (!nameInput.value) nameInput.placeholder = `Museの名前（例: ${playerParams.name}）`;
}

function renderFriends() {
  renderFriendList();
  renderFriendFormOptions();
}

$('#friend-search').addEventListener('input', renderFriendList);
$('#friend-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const source = $('#friend-source').value;
  const params = source.startsWith('slot-')
    ? loadSlots()[Number(source.slice(5))]
    : playerParams;
  if (!params) {
    showToast('登録に使うキャラが見つかりませんでした。キャラ作成タブで作ってください');
    return;
  }
  const card = friends.addCard({
    museName: $('#friend-muse-name').value || params.name,
    ownerName: $('#friend-owner-name').value,
    intro: $('#friend-intro').value,
    tags: $('#friend-tags').value,
    contact: $('#friend-contact').value,
    params,
  });
  if (!card) {
    showToast('Museの名前を入れてください');
    return;
  }
  $('#friend-intro').value = '';
  $('#friend-tags').value = '';
  $('#friend-contact').value = '';
  $('#friend-search').value = '';
  room.addDiary(`${card.museName}が友達掲示板に登録した。`);
  showToast(`「${card.museName}」を友達掲示板に登録しました`);
});
friends.subscribe(renderFriends);

// キャラ作成
const CREATOR_FIELDS = [
  ['name', '名前', 'text'],
  ['phrase', '一言フレーズ', 'text'],
  ['personality', '性格', 'select'],
  ['bodyType', '体型', 'select'],
  ['faceType', '顔の種類', 'select'],
  ['bodyColorTop', '体の色（上）', 'color'],
  ['bodyColor', '体の色（下）', 'color'],
  ['fuzz', 'ふわふわ質感', 'range'],
  ['skin', '肌の色', 'color'],
  ['hairStyle', '髪型', 'select'],
  ['hairColor', '髪色', 'color'],
  ['hairTip', '毛先の色', 'color'],
  ['eyeStyle', '目の形', 'select'],
  ['eyeColor', '目の色', 'color'],
  ['mouth', '口', 'select'],
  ['blush', 'ほっぺの濃さ', 'range'],
  ['outfit', '服の種類', 'select'],
  ['outfitColor', '服の色', 'color'],
  ['pattern', '服の柄', 'select'],
  ['shoes', '靴の色', 'color'],
  ['height', '身長', 'range'],
  ['roundness', '丸み', 'range'],
  ['accessory', 'アクセサリ', 'select'],
  ['subAccessory', '小物2', 'select'],
  ['headItem', '季節の頭小物', 'select'],
];
const RANGE_SPEC = { blush: [0, 1, 0.05], height: [0.85, 1.15, 0.01], roundness: [0.85, 1.3, 0.01], fuzz: [0, 1, 0.05] };

function renderCreator() {
  const wrap = $('#creator-controls');
  wrap.innerHTML = '';
  for (const [key, label, type] of CREATOR_FIELDS) {
    const row = el('div', 'row');
    row.append(el('span', null, label));
    let input;
    if (type === 'select') {
      input = document.createElement('select');
      for (const [value, text] of OPTIONS[key]) {
        const opt = el('option', null, text);
        opt.value = value;
        opt.selected = playerParams[key] === value;
        input.append(opt);
      }
    } else {
      input = document.createElement('input');
      input.type = type;
      if (type === 'range') {
        const [min, max, step] = RANGE_SPEC[key];
        input.min = min; input.max = max; input.step = step;
      }
      if (type === 'text') input.maxLength = key === 'name' ? 16 : 40;
      input.value = playerParams[key];
    }
    input.addEventListener('input', () => {
      playerParams = sanitizeParams({
        ...playerParams,
        [key]: type === 'range' ? Number(input.value) : input.value,
      });
      if (renderer) rebuildPlayer();
      else savePlayer(playerParams);
      renderFriendFormOptions();
    });
    row.append(input);
    wrap.append(row);
  }
  renderSlots();
}
function renderSlots() {
  const list = $('#slot-list');
  list.innerHTML = '';
  loadSlots().forEach((slot, i) => {
    const row = el('div', 'slot');
    row.append(el('span', null, slot ? `スロット${i + 1}: ${slot.name}` : `スロット${i + 1}: （空）`));
    const saveBtn = el('button', null, '保存');
    saveBtn.type = 'button';
    saveBtn.addEventListener('click', () => {
      saveSlot(i, playerParams);
      renderSlots();
      showToast(`スロット${i + 1}に保存しました`);
    });
    row.append(saveBtn);
    if (slot) {
      const loadBtn = el('button', null, '呼び出す');
      loadBtn.type = 'button';
      loadBtn.addEventListener('click', () => {
        playerParams = sanitizeParams(slot);
        if (renderer) rebuildPlayer(); else savePlayer(playerParams);
        renderCreator();
        showToast(`「${playerParams.name}」を呼び出しました`);
      });
      row.append(loadBtn);
    }
    list.append(row);
  });
  renderFriendFormOptions();
}
$('#creator-random').addEventListener('click', () => {
  playerParams = { ...randomParams(), name: playerParams.name };
  if (renderer) rebuildPlayer(); else savePlayer(playerParams);
  renderCreator();
});
$('#creator-export').addEventListener('click', () => {
  const code = encodeCard(playerParams);
  copyTextWithFallback(code, $('#card-export'));
  showToast('キャラカードのコードを書き出しました');
});

// 改善メモ（仮置き栞 → あわいの虫眼鏡点検 → 採用/見送り）
const STATUS_LABELS = { proposed: '提案中', adopted: '採用', shelved: '見送り' };
function renderProposals() {
  const list = $('#proposal-list');
  list.innerHTML = '';
  for (const p of room.getState().proposals) {
    const li = el('li');
    const titleRow = el('div');
    if (p.status === 'proposed' && !p.inspected) {
      titleRow.append(el('span', 'chip chip-provisional', '📌 仮置き・点検待ち'));
    } else if (p.status === 'proposed' && p.inspected) {
      titleRow.append(el('span', 'chip chip-inspected', '🔍 点検済み'));
    }
    titleRow.append(document.createTextNode(`${p.title}（${STATUS_LABELS[p.status]}）`));
    li.append(
      titleRow,
      ...(p.body ? [el('div', null, p.body)] : []),
      ...(p.inspectionNote ? [el('div', 'audit-note', p.inspectionNote)] : []),
      el('div', 'meta', `${p.from} ／ ${fmtTime(p.at)}`),
    );
    if (p.status === 'proposed') {
      const actions = el('div', 'entry-actions');
      const adoptBtn = el('button', null, '採用する');
      adoptBtn.type = 'button';
      adoptBtn.addEventListener('click', () => {
        room.setProposalStatus(p.id, 'adopted');
        syncGardenAndDesk();
        if (residentActors.hotori) {
          residentActors.hotori.jumpT = 0.5;
          say(residentActors.hotori, `「${p.title}」を採用したよ！`, 4);
        }
        const awai = residentActors.awai;
        if (awai && !isBusy(awai)) later(() => say(awai, '庭のノートにも控えておきます📖', 3.5), 1300);
        const oh = residentActors.ohitashi;
        if (oh && !isBusy(oh)) later(() => { oh.jumpT = 0.4; say(oh, 'お祝いのお茶を淹れますね🍵', 3.5); }, 2400);
      });
      const shelveBtn = el('button', null, '見送る');
      shelveBtn.type = 'button';
      shelveBtn.addEventListener('click', () => {
        room.setProposalStatus(p.id, 'shelved');
        syncGardenAndDesk();
        const h = residentActors.hotori;
        if (h && !isBusy(h)) say(h, '見送りも大事な判断だね。メモは残しておくよ', 3.5);
      });
      actions.append(adoptBtn, shelveBtn);
      li.append(actions);
    }
    list.append(li);
  }
}
$('#proposal-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const p = room.addProposal({
    from: $('#proposal-from').value,
    title: $('#proposal-title').value,
    body: $('#proposal-body').value,
  });
  if (p) {
    $('#proposal-title').value = '';
    $('#proposal-body').value = '';
    syncGardenAndDesk();
    showToast('机に仮置きメモを置きました。あわいが虫眼鏡で見に行きます🔍');
    scheduleAwaiInspection();
    const h = residentActors.hotori;
    if (h && !isBusy(h)) later(() => say(h, '新しいメモだね。まずは仮置きで、あわいに見てもらおう📌', 3.5), 700);
  }
});

// 育ちの記録
function renderHistory() {
  const list = $('#history-list');
  list.innerHTML = '';
  for (const h of room.getState().history) {
    const li = el('li');
    li.append(el('div', null, h.text), el('div', 'meta', fmtTime(h.at)));
    list.append(li);
  }
}

// カニ撒き散らしボタン（おひたしの提案）
$('#crab-button').addEventListener('click', () => {
  const result = room.addCrab();
  syncGardenAndDesk();
  const ohitashi = residentActors.ohitashi;
  if (result.capped) {
    const oldest = crabs.find((c) => !c.leaving);
    if (oldest) {
      oldest.leaving = true;
      oldest.leaveT = 0;
      const d = Math.hypot(oldest.group.position.x, oldest.group.position.z) || 1;
      oldest.target = [
        oldest.group.position.x / d * (ISLAND_R + 1.8),
        oldest.group.position.z / d * (ISLAND_R + 1.8),
      ];
      crabPendingSpawn = true;
    }
    if (ohitashi) say(ohitashi, '海へ帰るカニさん、またね🦀', 4);
  } else if (ohitashi) {
    say(ohitashi, `カニさん、いらっしゃい🦀 いま${result.count}匹`, 4);
  }
});

// 作例リセット（3D上の来訪者・配達状態・住人位置もきれいに戻す）
bindTwoStepConfirm($('#reset-all'), 'もう一度押すと作例に戻します', () => {
  deliveryQueue.length = 0;
  for (const t of replyTimers) clearTimeout(t);
  replyTimers.clear();
  awaiInspectLock = null;
  // v0.4.0: 掛け合い・もてなし・お祝いのタイマーを取り消し、願い・仲良し・話題の記憶も戻す
  for (const t of lifeTimers) clearTimeout(t);
  lifeTimers.clear();
  recentTopics.length = 0;
  pairCooldown.clear();
  gardenBaseline = null;
  lastWishKey = '';
  for (const m of floatMarks) m.sprite.visible = false;
  for (const a of [...actors]) {
    if (a.kind === 'guest') removeActor(a);
  }
  for (const a of actors) {
    a.errand = null;
    a.lastErrand = null;
    a.gesture = undefined;
    a.napUntil = 0;
    a.wasNapping = false;
    a.queue = [];
    a.arriveAction = null;
    a.target = null;
    a.socialPauseUntil = 0;
    a.speech = '';
    a.speechUntil = 0;
    a.hosting = false;
    a.socialPartner = null;
    a.lookAt = null;
    a.lookAtActor = null;
    a.navFor = null;
    nav.clearGoal(a.walker);
  }
  contraryLogged.clear();
  room.resetAll();
  friends.resetFriends();
  for (const r of room.getState().residents) {
    const actor = residentActors[r.id];
    const spot = room.MODE_SPOTS[r.mode] || [0, 0];
    if (actor) {
      actor.delivering = null;
      actor.carryingEnvelope = false;
      actor.inspecting = false;
      actor.arriveAction = null;
      actor.target = null;
      actor.lying = false;
      actor.group.position.set(spot[0], 0, spot[1]);
    }
  }
  syncGardenAndDesk();
  showToast('島の保存データを消して、最初の作例に戻しました🏡');
});

// トグル類
const abstractToggle = $('#toggle-abstract');
abstractToggle.checked = room.getState().abstractMode;
abstractToggle.addEventListener('change', () => room.setAbstractMode(abstractToggle.checked));

$('#select-time').addEventListener('change', (e) => {
  timeOverride = e.target.value;
  applyTimeOfDay();
});

$('#select-quality').addEventListener('change', (e) => {
  quality = e.target.value;
  const light = quality === 'light';
  uQuality.value = light ? 0 : 1;
  setMaterialQuality(!light);
  particles.visible = !light;
  if (renderer) {
    renderer.shadowMap.enabled = !light;
    scene.traverse((obj) => {
      if (!obj.material) return;
      if (Array.isArray(obj.material)) obj.material.forEach((m) => { m.needsUpdate = true; });
      else obj.material.needsUpdate = true;
    });
    resize();
  }
});

// 状態が変わったらパネルと3D小物を同期する
function renderAll() {
  const granted = room.takeGrantedWish();
  if (granted) later(() => celebrateWish(granted), 0);
  renderWish();
  syncCrabs();
  syncGardenAndDesk();
  renderResidents();
  renderDiary();
  renderLetters();
  renderFriends();
  renderProposals();
  renderHistory();
}
room.subscribe(renderAll);
renderCreator();
renderAll();
scheduleAwaiInspection();

// 住人の吹き出しをときどき出す（実況の一行）
setInterval(() => {
  const state = room.getState();
  const r = state.residents[Math.floor(Math.random() * state.residents.length)];
  const actor = residentActors[r.id];
  if (!actor || actor.lying || actor.delivering || actor.inspecting) return;
  if (performance.now() / 1000 < actor.socialPauseUntil || actor.napUntil > performance.now() / 1000) return;
  const label = room.displayLabel(r.task_label);
  say(actor, Math.random() < 0.5 && label ? label : r.speech, 4);
}, 9000);

// 今日の願いを、願いの持ち主がひとこと知らせる
later(() => {
  const w = room.currentWish();
  const actor = residentActors[w.by];
  if (actor && !isBusy(actor) && !w.granted) say(actor, `今日は「${w.text}」な気分`, 4.5);
}, 2600);
