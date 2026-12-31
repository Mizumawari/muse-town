// main.js — Three.jsの3D島、住人の生活アニメーション、UI配線。
// 日常アニメーションはクライアント側だけで回す（定期更新・外部送信なし）。
import * as THREE from 'three';
import * as room from './room.js';
import * as friends from './friends.js';
import {
  OPTIONS, RESIDENT_LOOKS, buildCharacter, makeMaterial, sanitizeParams,
  randomParams, encodeCard, decodeCard, loadPlayer, savePlayer, loadSlots, saveSlot,
} from './characters.js';

const $ = (sel) => document.querySelector(sel);
const ISLAND_R = 5.2;
const POND = { x: 2.9, z: 1.1, r: 1.05 };

// ---------- シーン基本 ----------
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch {
  $('#webgl-fallback').hidden = false;
}

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe8f5, 18, 42);
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 120);

const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x8fbf7a, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d8, 1.6);
sun.position.set(6, 10, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = sun.shadow.camera.bottom = -8;
sun.shadow.camera.right = sun.shadow.camera.top = 8;
scene.add(sun);
const windowLight = new THREE.PointLight(0xffc978, 0, 6);
windowLight.position.set(-3.2, 1.2, -2.4);
scene.add(windowLight);

const uTime = { value: 0 };

// ---------- 空シェーダー（グラデーション＋太陽/月のグロー＋星） ----------
const skyUniforms = {
  uTop: { value: new THREE.Color(0x6db9e8) },
  uBottom: { value: new THREE.Color(0xd8f2fb) },
  uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3) },
  uSunColor: { value: new THREE.Color(0xfff3c4) },
  uNight: { value: 0 },
  uQuality: { value: 1 }, // 1=high, 0=light（lightは雲のfbmを省略）
  uTime, // 共有uniform（雲の流れ・星の瞬き）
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
      // fbm（最大4オクターブ）
      float fbm(vec2 p) {
        float a = 0.5, v = 0.0;
        for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = p * 2.03 + 17.0; a *= 0.5; }
        return v;
      }
      void main() {
        float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = mix(uBottom, uTop, pow(h, 0.75));
        float d = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
        col += uSunColor * (pow(d, 220.0) * 1.2 + pow(d, 8.0) * 0.35); // 本体＋グロー
        vec3 cell = floor(vDir * 90.0);
        float hs = hash(cell);
        // ゆっくりした瞬き（周期およそ6〜12秒、幅は控えめ。星ごとに位相をずらす）
        float hp = hash(cell + 17.0); // 位相・周期は星判定と別のハッシュでばらす
        float tw = 0.8 + 0.2 * sin(uTime * (0.5 + hp * 0.6) + hp * 400.0);
        float star = step(0.998, hs) * uNight * smoothstep(0.05, 0.4, vDir.y) * tw;
        col += vec3(star);
        // 柔らかい雲（lightでは計算しない）
        if (uQuality > 0.5 && vDir.y > 0.0 && uNight < 0.98) { // 深夜は雲を計算しない
          vec2 cuv = vDir.xz / (vDir.y + 0.25) * 1.3 + vec2(uTime * 0.012, uTime * 0.004);
          float n = fbm(cuv);
          float cover = smoothstep(0.48, 0.78, n);
          float lowBand = 1.0 - smoothstep(0.08, 0.65, vDir.y); // 地平寄せ、上空は薄く
          float cloud = cover * mix(0.15, 1.0, lowBand) * smoothstep(0.0, 0.08, vDir.y);
          float dusk = 1.0 - smoothstep(0.1, 0.5, uSunDir.y); // 夕方ほど太陽色
          vec3 ccol = mix(vec3(1.0), uSunColor * 1.05, clamp(dusk * 0.7, 0.0, 1.0));
          ccol *= 0.85 + 0.15 * smoothstep(0.4, 0.8, n); // 淡い陰影
          col = mix(col, ccol, cloud * 0.8 * (1.0 - uNight * 0.95));
        }
        // 地平のもや（uBottomへ寄せる）
        float haze = 1.0 - smoothstep(0.0, 0.22, abs(vDir.y));
        col = mix(col, uBottom, haze * 0.6);
        gl_FragColor = vec4(col, 1.0);
      }`,
  }),
);
scene.add(sky);

// ---------- 島 ----------
function mat(color, opts) { return makeMaterial(THREE, color, opts); }
function box(w, h, d, color, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}
function cyl(rt, rb, h, color, x, y, z, seg = 24) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}

const island = new THREE.Group();
scene.add(island);
// 土台（浮島っぽく下がすぼまる）
island.add(cyl(ISLAND_R, ISLAND_R * 0.55, 1.6, '#b08968', 0, -0.85, 0, 48));
// 芝生
const grass = cyl(ISLAND_R, ISLAND_R, 0.18, '#8fce6e', 0, -0.09, 0, 48);
grass.receiveShadow = true;
island.add(grass);
// 小道（飛び石）
for (let i = 0; i < 7; i++) {
  const t = i / 6;
  const stone = cyl(0.34, 0.38, 0.06, '#e8dcc8', -2.6 + t * 5.4, 0.03, 2.5 - Math.sin(t * Math.PI) * 0.9, 10);
  island.add(stone);
}

// ---------- 池シェーダー（波紋ときらめき） ----------
const pondUniforms = {
  uTime,
  uDeep: { value: new THREE.Color(0x3d8fa8) },
  uShallow: { value: new THREE.Color(0xa8e0ea) },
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
      uniform float uTime; uniform vec3 uDeep; uniform vec3 uShallow;
      void main() {
        vec2 p = vUv - 0.5;
        float r = length(p) * 2.0;
        float ripple = sin(r * 22.0 - uTime * 2.2) * 0.5 + 0.5;
        float ripple2 = sin((p.x + p.y) * 30.0 + uTime * 1.4) * 0.5 + 0.5;
        vec3 col = mix(uShallow, uDeep, smoothstep(0.15, 1.0, r));
        col += vec3(1.0) * pow(ripple * ripple2, 3.0) * 0.35;
        float alpha = 0.88 * smoothstep(1.0, 0.92, r);
        gl_FragColor = vec4(col, alpha);
      }`,
  }),
);
pond.rotation.x = -Math.PI / 2;
pond.position.set(POND.x, 0.045, POND.z);
island.add(pond);
// 池の縁の石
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
    // リムライト側の注入も維持する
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
// 花（小さな色玉）
const flowerColors = ['#f7a8b8', '#ffd97a', '#ffffff', '#c3a6e8'];
for (let i = 0; i < 46; i++) {
  const a = Math.random() * Math.PI * 2;
  const r = 1 + Math.random() * (ISLAND_R - 1.4);
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 0.2) continue;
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
house.add(box(1.9, 1.35, 1.6, '#fff3dd', 0, 0.68, 0));
const roof = new THREE.Mesh(new THREE.ConeGeometry(1.65, 0.95, 4), mat('#e88a6a'));
roof.position.y = 1.85;
roof.rotation.y = Math.PI / 4;
roof.scale.set(1, 1, 0.85);
roof.castShadow = true;
house.add(roof);
house.add(box(0.46, 0.85, 0.06, '#8a5a3b', 0.35, 0.43, 0.82)); // ドア
const windowMat = new THREE.MeshBasicMaterial({ color: 0xbfe3f2 });
const win = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.05), windowMat);
win.position.set(-0.45, 0.85, 0.82);
house.add(win);
island.add(house);

// 郵便受け（未読で旗が立つ）
const mailbox = new THREE.Group();
mailbox.position.set(3.4, 0, 2.5);
mailbox.add(cyl(0.05, 0.05, 0.8, '#8a5a3b', 0, 0.4, 0, 8));
mailbox.add(box(0.52, 0.36, 0.36, '#e86a6a', 0, 0.95, 0));
const mailFlag = box(0.05, 0.34, 0.16, '#ffd97a', 0.3, 1.05, 0);
mailbox.add(mailFlag);
island.add(mailbox);

// ちゃぶ台とお茶
const chabudai = new THREE.Group();
chabudai.position.set(0.4, 0, 0.9);
chabudai.add(cyl(0.62, 0.62, 0.07, '#c89b6a', 0, 0.30, 0, 28));
chabudai.add(cyl(0.09, 0.13, 0.28, '#a87c50', 0, 0.14, 0, 12));
for (const [cx, cz] of [[-0.3, 0.15], [0.32, -0.1], [0.05, 0.36]]) {
  chabudai.add(cyl(0.09, 0.07, 0.09, '#ffffff', cx, 0.38, cz, 14));
  chabudai.add(cyl(0.075, 0.075, 0.02, '#7fae5a', cx, 0.425, cz, 14)); // お茶
}
island.add(chabudai);

// 机と紙の山（確認作業の定位置）
const desk = new THREE.Group();
desk.position.set(-1.2, 0, 1.1);
desk.rotation.y = -0.4;
desk.add(box(1.1, 0.07, 0.6, '#c89b6a', 0, 0.55, 0));
for (const [lx, lz] of [[-0.48, -0.24], [0.48, -0.24], [-0.48, 0.24], [0.48, 0.24]])
  desk.add(box(0.07, 0.55, 0.07, '#a87c50', lx, 0.27, lz));
desk.add(box(0.42, 0.16, 0.32, '#fffdf5', -0.25, 0.67, 0));
desk.add(box(0.36, 0.05, 0.28, '#dcefe4', 0.28, 0.61, 0.05));
island.add(desk);

// 本棚
const shelf = new THREE.Group();
shelf.position.set(-2.9, 0, -1.1);
shelf.rotation.y = 0.9;
shelf.add(box(1.0, 1.25, 0.3, '#a87c50', 0, 0.63, 0));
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
  ctx.fillStyle = '#8a7d6f';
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

// 庭（あわいの実験コーナー）と季節の鉢
const garden = new THREE.Group();
garden.position.set(2.9, 0, -2.5);
for (let i = 0; i < 7; i++) {
  const a = (i / 7) * Math.PI * 1.5 + 0.4;
  garden.add(box(0.07, 0.42, 0.04, '#e8dcc8', Math.cos(a) * 0.95, 0.21, Math.sin(a) * 0.95));
}
garden.add(cyl(0.8, 0.85, 0.1, '#7a5c3e', 0, 0.05, 0, 24)); // 畑
island.add(garden);

const potGroup = new THREE.Group();
potGroup.position.set(2.9, 0, -2.5);
island.add(potGroup);
function buildPot() {
  potGroup.clear();
  const growth = room.potGrowth();
  potGroup.add(cyl(0.30, 0.22, 0.36, '#d98a5f', 0, 0.28, 0, 18)); // 鉢
  potGroup.add(cyl(0.27, 0.27, 0.05, '#5d4630', 0, 0.47, 0, 18)); // 土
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
    const seasonColor = [3, 4, 5].includes(month) ? '#f7a8c4'   // 春: 桜色
      : [6, 7, 8].includes(month) ? '#ffd97a'                   // 夏: ひまわり色
      : [9, 10, 11].includes(month) ? '#f2a65a'                 // 秋: 橙
      : '#c3d8f2';                                              // 冬: 雪色
    for (let i = 0; i < budCount; i++) {
      const a = (i / budCount) * Math.PI * 2;
      const fx = Math.cos(a) * 0.17, fz = Math.sin(a) * 0.17;
      potGroup.add(cyl(0.015, 0.02, 0.3, '#5da85e', fx * 0.6, 0.72, fz * 0.6, 6));
      if (growth >= 3) {
        // 花びら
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
    // 満開: てっぺんにもう一輪
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), mat('#f7a8c4', { rim: 0.6 }));
    top.position.y = 1.18;
    top.scale.y = 0.75;
    potGroup.add(top);
  }
}
buildPot();

// ---------- カニ撒き散らし（おひたしの提案） ----------
// ボタンを押すたびに小さなカニが1匹増えて横歩きする。上限12匹で、
// 古いカニが海へ帰って新しいカニと入れ替わる。数はroom.jsがlocalStorageに保存。
const crabs = [];
let crabPendingSpawn = false;
const CRAB_COLORS = ['#e4572e', '#d64541', '#f06543', '#c94f38', '#e8836b'];

function buildCrab() {
  const color = CRAB_COLORS[Math.floor(Math.random() * CRAB_COLORS.length)];
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), mat(color, { rim: 0.4 }));
  body.position.y = 0.15;
  body.scale.set(1.3, 0.55, 0.95);
  body.castShadow = true;
  group.add(body);
  // 目（柄の先に黒目）
  for (const side of [-1, 1]) {
    const stalk = cyl(0.012, 0.012, 0.12, color, side * 0.06, 0.27, 0.13, 6);
    stalk.rotation.x = -0.35;
    group.add(stalk);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), mat('#33261f'));
    eye.position.set(side * 0.06, 0.34, 0.16);
    group.add(eye);
  }
  // ハサミ
  const claws = [];
  for (const side of [-1, 1]) {
    const claw = new THREE.Group();
    claw.position.set(side * 0.24, 0.15, 0.15);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), mat(color, { rim: 0.4 }));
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
  // 脚（左右3本ずつ、歩くときにわさわさ動く）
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
    if (obj.material) obj.material.dispose();
  });
  crabs.splice(crabs.indexOf(crab), 1);
}

// 保存されたカニの数に島のカニを合わせる（再訪時の復元・作例リセット連動）
function syncCrabs() {
  const desired = room.crabCount();
  const label = $('#crab-count');
  if (label) label.textContent = desired > 0 ? `いま${desired}匹` : '';
  if (desired === 0) {
    crabPendingSpawn = false;
    while (crabs.length) removeCrab(crabs[0]);
    return;
  }
  // 海へ帰る途中のカニがいる間は、帰り着いてから新しいカニを出す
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
        // ときどき池のほとりへ寄る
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
        // 横歩き: 体の正面は進行方向と直角
        const targetRot = Math.atan2(dx, dz) + Math.PI / 2;
        let diff = targetRot - group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        group.rotation.y += diff * Math.min(1, dt * 6);
        if (crab.leaving) crab.leaveT = Math.min(1, (crab.leaveT || 0) + dt * 0.45);
      }
    }
    // 撒かれた直後は少し上から落ちてくる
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
syncCrabs(); // 保存されていたカニを復元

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
  color: 0xf7c8d8, size: 0.09, transparent: true, opacity: 0.85, depthWrite: false,
});
const particles = new THREE.Points(particleGeo, particleMat);
scene.add(particles);

// ---------- 住人・自分のキャラ・来訪者 ----------
const bubblesEl = $('#bubbles');
const actors = [];
const SPEED = { relaxed: 0.55, genki: 1.0, caring: 0.75, mypace: 0.45 };

function makeActor({ id, kind, params, x, z }) {
  const group = buildCharacter(THREE, params);
  group.position.set(x, 0, z);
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
  };
  actors.push(actor);
  return actor;
}
function removeActor(actor) {
  scene.remove(actor.group);
  actor.group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) { if (obj.material.map) obj.material.map.dispose(); obj.material.dispose(); }
  });
  actor.bubble.remove();
  actors.splice(actors.indexOf(actor), 1);
}
function actorById(id) { return actors.find((a) => a.id === id); }

function clampToIsland(x, z) {
  const d = Math.hypot(x, z);
  const max = ISLAND_R - 0.55;
  if (d > max) { x *= max / d; z *= max / d; }
  // 池には入らない
  const pd = Math.hypot(x - POND.x, z - POND.z);
  if (pd < POND.r + 0.25 && pd > 0.001) {
    x = POND.x + (x - POND.x) / pd * (POND.r + 0.25);
    z = POND.z + (z - POND.z) / pd * (POND.r + 0.25);
  }
  return [x, z];
}
function randomSpot() {
  const a = Math.random() * Math.PI * 2;
  const r = Math.random() * (ISLAND_R - 1.0);
  return clampToIsland(Math.cos(a) * r, Math.sin(a) * r);
}
function say(actor, text, seconds = 4) {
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
  const a = makeActor({ id: `guest-${g.id}`, kind: 'guest', params: g.params, x, z });
  say(a, g.params.phrase || 'こんにちは', 5);
}

function spawnGuest(guest) {
  const existing = actorById(`guest-${guest.id}`);
  if (existing) return existing;
  const a = makeActor({ id: `guest-${guest.id}`, kind: 'guest', params: guest.params, x: 3.2, z: 3.0 });
  a.target = clampToIsland(1.2, 1.8);
  say(a, guest.params.phrase || `${guest.params.name}です、よろしくね`, 6);
  return a;
}

// 手紙が届いたら、ほとりが郵便受け→宛先へ運ぶ
function deliverLetter(letter) {
  const hotori = residentActors.hotori;
  const recipient = residentActors[letter.to] || player;
  hotori.queue = [[3.1, 2.2], null]; // nullは宛先の現在地（到着時に解決）
  hotori.delivering = { letter, recipient };
  say(hotori, '手紙が届いたよ', 3);
}
function finishDelivery(actor) {
  const { letter, recipient } = actor.delivering;
  actor.delivering = null;
  room.markLetterRead(letter.id);
  room.addDiary(`${letter.from}から${recipient.params.name}へ手紙が届いた。`);
  say(recipient, 'ありがとう！', 4);
  recipient.jumpT = 0.6;
  buildPot();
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
    if (wasTap) tapGround(e);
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

const raycaster = new THREE.Raycaster();
function tapGround(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(ndc, camera);
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(plane, hit)) {
    player.target = clampToIsland(hit.x, hit.z);
    player.queue = [];
  }
}

// ---------- 時間帯（端末時刻で空と光が変わる） ----------
const DAY_KEYS = [
  // hour, skyTop, skyBottom, sunColor, sunI, hemiI, night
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
  const hour = now.getHours() + now.getMinutes() / 60;
  const pal = dayPalette(hour);
  skyUniforms.uTop.value.copy(pal.top);
  skyUniforms.uBottom.value.copy(pal.bottom);
  skyUniforms.uSunColor.value.copy(pal.sunColor);
  skyUniforms.uNight.value = pal.night;
  // 太陽（夜は月）の方向: 6時東→18時西、夜は反対側を月が回る
  let ang = ((hour - 6) / 12) * Math.PI;
  if (Math.sin(ang) < 0) ang += Math.PI;
  const dir = new THREE.Vector3(Math.cos(ang), Math.max(Math.sin(ang), 0.15), 0.35).normalize();
  skyUniforms.uSunDir.value.copy(dir);
  sun.position.copy(dir).multiplyScalar(14);
  sun.color.copy(pal.sunColor);
  sun.intensity = pal.sunI;
  hemi.intensity = pal.hemiI;
  scene.fog.color.copy(pal.bottom);
  windowLight.intensity = pal.night * 14;
  windowMat.color.set(pal.night > 0.4 ? 0xffd98a : 0xbfe3f2);
  // パーティクル: 昼は花びら、夜は蛍
  particleMat.color.set(pal.night > 0.5 ? 0xd8f79a : 0xf7c8d8);
  particleMat.opacity = pal.night > 0.5 ? 0.95 : 0.8;
  const label = hour < 5 ? '深夜' : hour < 9 ? '朝' : hour < 16 ? '昼' : hour < 19 ? '夕方' : '夜';
  const clockText = `${label} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  if ($('#clock').textContent !== clockText) $('#clock').textContent = clockText;
  return pal.night;
}

// ---------- 生活アニメーション ----------
function residentMode(id) {
  const r = room.getState().residents.find((x) => x.id === id);
  return r ? r.mode : 'waiting';
}
function updateActor(actor, dt, t, night) {
  const { group, parts } = actor;
  // 寝る姿勢（夜＋sleeping/restingの住人）
  const mode = actor.kind === 'resident' ? residentMode(actor.id) : null;
  actor.lying = mode === 'sleeping' || (mode === 'resting' && night > 0.6);
  parts.body.rotation.x = THREE.MathUtils.lerp(parts.body.rotation.x, actor.lying ? -1.25 : 0, dt * 3);
  parts.body.position.y = actor.lying ? 0.18 : 0;

  // 目標決定
  if (!actor.target && actor.queue.length) {
    const next = actor.queue.shift();
    if (next === null && actor.delivering) {
      const p = actor.delivering.recipient.group.position;
      actor.target = clampToIsland(p.x + 0.7, p.z + 0.3);
      actor.arriveAction = () => finishDelivery(actor);
    } else {
      actor.target = next;
    }
  }
  if (!actor.target && !actor.lying) {
    actor.idleTimer -= dt;
    if (actor.idleTimer <= 0) {
      actor.idleTimer = 3 + Math.random() * 5;
      if (actor.kind === 'resident') {
        const spot = room.MODE_SPOTS[mode];
        actor.target = spot
          ? clampToIsland(spot[0] + (Math.random() - 0.5) * 0.7, spot[1] + (Math.random() - 0.5) * 0.7)
          : randomSpot();
      } else if (Math.random() < 0.55) {
        actor.target = randomSpot();
      } else if (actor.params.phrase && Math.random() < 0.4) {
        say(actor, actor.params.phrase, 3.5);
      }
    }
  }

  // 歩行
  let walking = false;
  if (actor.target && !actor.lying) {
    const dx = actor.target[0] - group.position.x;
    const dz = actor.target[1] - group.position.z;
    const dist = Math.hypot(dx, dz);
    const speed = SPEED[actor.params.personality] || 0.6;
    if (dist < 0.08) {
      actor.target = null;
      if (actor.arriveAction) { const fn = actor.arriveAction; actor.arriveAction = null; fn(); }
    } else {
      walking = true;
      const step = Math.min(dist, speed * dt);
      group.position.x += (dx / dist) * step;
      group.position.z += (dz / dist) * step;
      const targetRot = Math.atan2(dx, dz);
      let diff = targetRot - group.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      group.rotation.y += diff * Math.min(1, dt * 8);
    }
  }

  // 仕草: 歩行の上下動・腕振り、待機の呼吸、伸び、跳ね
  const bob = walking ? Math.abs(Math.sin(t * 9 + actor.phase)) * 0.07 : Math.sin(t * 1.8 + actor.phase) * 0.015;
  let jump = 0;
  if (actor.jumpT > 0) {
    actor.jumpT -= dt;
    jump = Math.sin(Math.max(actor.jumpT, 0) / 0.6 * Math.PI) * 0.22;
  }
  if (!actor.lying) parts.body.position.y = bob + jump;
  const swing = walking ? Math.sin(t * 9 + actor.phase) * 0.65 : Math.sin(t * 1.8 + actor.phase) * 0.06;
  parts.armL.rotation.x = swing;
  parts.armR.rotation.x = -swing;
  if (mode === 'celebrating' && !walking) {
    parts.armL.rotation.z = 2.6; parts.armR.rotation.z = -2.6;
  } else {
    parts.armL.rotation.z = 0.12; parts.armR.rotation.z = -0.12;
  }
  parts.head.rotation.z = Math.sin(t * 0.9 + actor.phase) * 0.05;
  parts.head.rotation.y = walking ? 0 : Math.sin(t * 0.5 + actor.phase) * 0.35;

  // 瞬き
  actor.blinkTimer -= dt;
  const blink = actor.blinkTimer < 0.12;
  if (actor.blinkTimer <= 0) actor.blinkTimer = 1.6 + Math.random() * 3;
  for (const eye of parts.eyes) eye.scale.y = blink || actor.lying ? 0.12 : 1.15;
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
    bubbleV.y += 1.55 * actor.params.height;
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
function animate() {
  requestAnimationFrame(animate);
  if (!renderer) return;
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  uTime.value = t;
  const night = applyTimeOfDay();

  for (const actor of [...actors]) updateActor(actor, dt, t, night);
  updateCrabs(dt, t);

  // パーティクル漂い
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

  // カメラ
  if ($('#toggle-rotate').checked && performance.now() - cam.lastTouch > 4000) {
    cam.theta += dt * 0.05;
  }
  camera.position.set(
    Math.sin(cam.theta) * Math.sin(cam.phi) * cam.radius,
    Math.cos(cam.phi) * cam.radius + 0.6,
    Math.cos(cam.theta) * Math.sin(cam.phi) * cam.radius,
  );
  camera.lookAt(0, 0.7, 0);
  updateBubbles(performance.now() / 1000);
  renderer.render(scene, camera);
}
const clock = new THREE.Clock();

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

// タブ
for (const btn of document.querySelectorAll('#tabs button')) {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tab-page').forEach((p) =>
      p.classList.toggle('active', p.id === `tab-${btn.dataset.tab}`));
  });
}

// 住人カード
function renderResidents() {
  const list = $('#resident-list');
  if (list.contains(document.activeElement)) return; // 入力中は描き直さない
  list.innerHTML = '';
  for (const r of room.getState().residents) {
    const card = el('div', 'resident-card');
    card.append(el('h3', null, r.name), el('div', 'role', `${r.role} ／ ${room.MODE_LABELS[r.mode] || r.mode}`));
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
      if (actor) { actor.target = null; actor.idleTimer = 0; }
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
    card.append(el('div', 'role', g.living ? '島に住んでいます' : '来訪中（次回は表示されません）'));
    const actions = el('div', 'entry-actions');
    const liveBtn = el('button', null, g.living ? '住まいを解く' : '住まわせる');
    liveBtn.addEventListener('click', () => {
      room.setGuestLiving(g.id, !g.living);
      if (!g.living) spawnGuest(g);
    });
    const byeBtn = el('button', null, 'お別れする');
    byeBtn.addEventListener('click', () => {
      const actor = actorById(`guest-${g.id}`);
      if (actor) removeActor(actor);
      room.removeGuest(g.id);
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
    buildPot(); // 日記が増えると鉢が育つ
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
    const li = el('li', letter.read ? '' : 'unread');
    li.append(
      el('div', null, letter.body),
      el('div', 'meta', `${letter.from} → ${names[letter.to] || letter.to} ／ ${fmtTime(letter.at)}${letter.read ? '' : ' ／ 未読'}`),
    );
    const actions = el('div', 'entry-actions');
    if (!letter.read) {
      const readBtn = el('button', null, '読んだ');
      readBtn.addEventListener('click', () => room.markLetterRead(letter.id));
      actions.append(readBtn);
    }
    const delBtn = el('button', null, '消す');
    delBtn.addEventListener('click', () => room.deleteLetter(letter.id));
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
    buildPot(); // 手紙が届くと鉢が育つ
    if (renderer) deliverLetter(letter);
    else room.markLetterRead(letter.id);
  }
});
$('#card-import-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const params = decodeCard($('#card-import').value);
  if (!params) {
    alert('キャラカードのコードが読めませんでした。MUSETOWN1. で始まるコードを貼ってください。');
    return;
  }
  const guest = room.addGuest(params);
  $('#card-import').value = '';
  if (renderer) spawnGuest(guest);
  room.addDiary(`${params.name}が島に来訪した。`);
});

// 友達掲示板（オプトイン登録。公式な友達検索ではない）
function inviteFriendToIsland(card) {
  const code = friends.cardCode(card);
  let guest = room.getState().guests.find((g) => encodeCard(g.params) === code);
  if (!guest) {
    guest = room.addGuest(card.params);
    room.addDiary(`${card.museName}が友達掲示板から島に来訪した。`);
  }
  if (renderer) {
    const actor = spawnGuest(guest);
    say(actor, card.params.phrase || card.intro || `${card.museName}です、よろしくね`, 6);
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
      `linear-gradient(to bottom, ${p.hairColor} 0 34%, ${p.skin} 34% 68%, ${p.outfitColor} 68% 100%)`;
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
    inviteBtn.addEventListener('click', () => inviteFriendToIsland(card));
    const copyBtn = el('button', null, 'キャラカードをコピー');
    copyBtn.addEventListener('click', () => {
      const code = friends.cardCode(card);
      const out = $('#friend-code-output');
      out.hidden = false;
      out.value = code;
      out.select();
      if (navigator.clipboard) navigator.clipboard.writeText(code).catch(() => {});
      copyBtn.textContent = 'コピーしました';
      setTimeout(() => { copyBtn.textContent = 'キャラカードをコピー'; }, 1600);
    });
    actions.append(inviteBtn, copyBtn);
    if (card.mine) {
      const removeBtn = el('button', null, '取り下げる');
      removeBtn.addEventListener('click', () => {
        if (confirm(`「${card.museName}」のカードを掲示板から取り下げますか？`)) {
          friends.removeCard(card.id);
        }
      });
      actions.append(removeBtn);
    }
    node.append(actions);
    list.append(node);
  }
}

function renderFriendFormOptions() {
  const sel = $('#friend-source');
  if (document.activeElement === sel) return; // 選択中は描き直さない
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
    alert('登録に使うキャラが見つかりませんでした。キャラ作成タブで作ってください。');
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
    alert('登録できませんでした。Museの名前を入れてください。');
    return;
  }
  $('#friend-intro').value = '';
  $('#friend-tags').value = '';
  $('#friend-contact').value = '';
  $('#friend-search').value = '';
  room.addDiary(`${card.museName}が友達掲示板に登録した。`);
});
friends.subscribe(renderFriends);

// キャラ作成
const CREATOR_FIELDS = [
  ['name', '名前', 'text'],
  ['phrase', '一言フレーズ', 'text'],
  ['personality', '性格', 'select'],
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
];
const RANGE_SPEC = { blush: [0, 1, 0.05], height: [0.85, 1.15, 0.01], roundness: [0.85, 1.3, 0.01] };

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
    saveBtn.addEventListener('click', () => { saveSlot(i, playerParams); renderSlots(); });
    row.append(saveBtn);
    if (slot) {
      const loadBtn = el('button', null, '呼び出す');
      loadBtn.addEventListener('click', () => {
        playerParams = sanitizeParams(slot);
        if (renderer) rebuildPlayer(); else savePlayer(playerParams);
        renderCreator();
      });
      row.append(loadBtn);
    }
    list.append(row);
  });
  renderFriendFormOptions(); // 掲示板の登録フォームの選択肢も合わせる
}
$('#creator-random').addEventListener('click', () => {
  playerParams = { ...randomParams(), name: playerParams.name };
  if (renderer) rebuildPlayer(); else savePlayer(playerParams);
  renderCreator();
});
$('#creator-export').addEventListener('click', () => {
  const code = encodeCard(playerParams);
  const area = $('#card-export');
  area.value = code;
  area.select();
  if (navigator.clipboard) navigator.clipboard.writeText(code).catch(() => {});
});

// 改善メモ
const STATUS_LABELS = { proposed: '提案中', adopted: '採用', shelved: '見送り' };
function renderProposals() {
  const list = $('#proposal-list');
  list.innerHTML = '';
  for (const p of room.getState().proposals) {
    const li = el('li');
    li.append(
      el('div', null, `${p.title}（${STATUS_LABELS[p.status]}）`),
      ...(p.body ? [el('div', null, p.body)] : []),
      el('div', 'meta', `${p.from} ／ ${fmtTime(p.at)}`),
    );
    if (p.status === 'proposed') {
      const actions = el('div', 'entry-actions');
      const adoptBtn = el('button', null, '採用する');
      adoptBtn.addEventListener('click', () => { room.setProposalStatus(p.id, 'adopted'); buildPot(); });
      const shelveBtn = el('button', null, '見送る');
      shelveBtn.addEventListener('click', () => room.setProposalStatus(p.id, 'shelved'));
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
  if (p) { $('#proposal-title').value = ''; $('#proposal-body').value = ''; }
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
  const result = room.addCrab(); // 日記と保存はroom.js側。renderAll経由でsyncCrabsも走る
  const ohitashi = residentActors.ohitashi;
  if (result.capped) {
    // 上限: 一番古いカニが海へ帰り、帰り着いたら新しいカニが来る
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

$('#reset-all').addEventListener('click', () => {
  if (!confirm('このブラウザに保存した住人の編集・手紙・日記・友達掲示板の登録・カニなどを消して、作例に戻しますか？')) return;
  room.resetAll();
  friends.resetFriends();
  buildPot();
});

// トグル類
const abstractToggle = $('#toggle-abstract');
abstractToggle.checked = room.getState().abstractMode;
abstractToggle.addEventListener('change', () => room.setAbstractMode(abstractToggle.checked));
$('#select-quality').addEventListener('change', (e) => {
  quality = e.target.value;
  const light = quality === 'light';
  skyUniforms.uQuality.value = light ? 0 : 1;
  particles.visible = !light;
  if (renderer) {
    renderer.shadowMap.enabled = !light;
    scene.traverse((obj) => { if (obj.material) obj.material.needsUpdate = true; });
    resize();
  }
});

// 状態が変わったらパネルを描き直す
function renderAll() {
  syncCrabs();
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

// 住人の吹き出しをときどき出す（実況の一行）
setInterval(() => {
  const state = room.getState();
  const r = state.residents[Math.floor(Math.random() * state.residents.length)];
  const actor = residentActors[r.id];
  if (!actor || actor.lying) return;
  const label = room.displayLabel(r.task_label);
  say(actor, Math.random() < 0.5 && label ? label : r.speech, 4);
}, 9000);
