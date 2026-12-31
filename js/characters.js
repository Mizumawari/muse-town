// characters.js — キャラ造形システムとキャラクリエイターの土台。
// 見た目パラメータ → Three.jsのちびキャラを組み立てる。
// キャラカードは見た目パラメータ＋名前＋一言だけ（個人情報は含めない）。

export const OPTIONS = {
  hairStyle: [
    ['short', 'ショート'], ['bob', 'ボブ'], ['long', 'ロング'],
    ['bun', 'お団子'], ['twin', 'ツインテール'], ['hat', '帽子一体型'],
  ],
  eyeStyle: [['round', 'まるい目'], ['sleepy', 'ねむい目'], ['star', 'きらきら目'], ['dot', 'つぶらな目']],
  mouth: [['smile', 'にっこり'], ['small', 'ちいさい口'], ['open', 'あいた口'], ['cat', 'ねこ口']],
  outfit: [['shirt', 'シャツ'], ['dress', 'ワンピース'], ['hoodie', 'パーカー'], ['kimono', '着物風']],
  pattern: [['plain', '無地'], ['stripe', 'ボーダー'], ['dot', '水玉'], ['check', 'チェック']],
  accessory: [
    ['none', 'なし'], ['glasses', '眼鏡'], ['ribbon', 'リボン'], ['cap', 'キャップ'],
    ['backpack', 'リュック'], ['letterbag', '手紙バッグ'], ['leaf', '葉っぱ'],
  ],
  personality: [['relaxed', 'のんびり'], ['genki', '元気'], ['caring', '世話焼き'], ['mypace', 'マイペース']],
};

export const DEFAULT_PLAYER = {
  name: 'みずまわり',
  phrase: 'のんびり見てるよ',
  personality: 'relaxed',
  skin: '#ffe3c8',
  hairStyle: 'short',
  hairColor: '#5b7fa6',
  hairTip: '#a8d8ea',
  eyeStyle: 'round',
  eyeColor: '#33404f',
  mouth: 'smile',
  blush: 0.5,
  outfit: 'hoodie',
  outfitColor: '#7fc4de',
  pattern: 'plain',
  shoes: '#ffffff',
  height: 1.0,
  roundness: 1.0,
  accessory: 'none',
};

// 住人3体の見た目（同じ造形システムで作る）
export const RESIDENT_LOOKS = {
  hotori: {
    ...DEFAULT_PLAYER, name: 'ほとり', phrase: '手紙、運ぶね',
    personality: 'caring', hairStyle: 'bob', hairColor: '#3e7d5b', hairTip: '#9fd8bb',
    outfit: 'dress', outfitColor: '#6fbf9a', pattern: 'dot', accessory: 'letterbag',
  },
  awai: {
    ...DEFAULT_PLAYER, name: 'あわい', phrase: '差分はここで見ます',
    personality: 'mypace', hairStyle: 'long', hairColor: '#4a5a8a', hairTip: '#b9c6f2',
    outfit: 'shirt', outfitColor: '#8fa3d9', pattern: 'stripe', accessory: 'glasses',
    eyeStyle: 'sleepy',
  },
  ohitashi: {
    ...DEFAULT_PLAYER, name: 'おひたし', phrase: 'お茶でもどうぞ🍵',
    personality: 'relaxed', hairStyle: 'bun', hairColor: '#5d8a4a', hairTip: '#cfe8a8',
    outfit: 'kimono', outfitColor: '#a8c686', pattern: 'check', accessory: 'leaf',
  },
};

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
function pick(value, list, fallback) {
  return list.some(([v]) => v === value) ? value : fallback;
}
function color(value, fallback) { return COLOR_RE.test(value || '') ? value : fallback; }
function clampNum(value, min, max, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

// 外部から来たパラメータ（キャラカード等）を安全な形に整える
export function sanitizeParams(raw) {
  const p = (raw && typeof raw === 'object') ? raw : {};
  const d = DEFAULT_PLAYER;
  return {
    name: String(p.name || d.name).slice(0, 16),
    phrase: String(p.phrase || '').slice(0, 40),
    personality: pick(p.personality, OPTIONS.personality, d.personality),
    skin: color(p.skin, d.skin),
    hairStyle: pick(p.hairStyle, OPTIONS.hairStyle, d.hairStyle),
    hairColor: color(p.hairColor, d.hairColor),
    hairTip: color(p.hairTip, d.hairTip),
    eyeStyle: pick(p.eyeStyle, OPTIONS.eyeStyle, d.eyeStyle),
    eyeColor: color(p.eyeColor, d.eyeColor),
    mouth: pick(p.mouth, OPTIONS.mouth, d.mouth),
    blush: clampNum(p.blush, 0, 1, d.blush),
    outfit: pick(p.outfit, OPTIONS.outfit, d.outfit),
    outfitColor: color(p.outfitColor, d.outfitColor),
    pattern: pick(p.pattern, OPTIONS.pattern, d.pattern),
    shoes: color(p.shoes, d.shoes),
    height: clampNum(p.height, 0.85, 1.15, d.height),
    roundness: clampNum(p.roundness, 0.85, 1.3, d.roundness),
    accessory: pick(p.accessory, OPTIONS.accessory, d.accessory),
  };
}

const PALETTES = [
  ['#ffe3c8', '#5b7fa6', '#a8d8ea', '#7fc4de'],
  ['#ffd9b3', '#8a5a3b', '#e8b07d', '#f2a65a'],
  ['#fff0dd', '#c25e7e', '#f7c8d8', '#f2a7bb'],
  ['#f7cfa5', '#3e7d5b', '#9fd8bb', '#6fbf9a'],
  ['#ffe3c8', '#4a5a8a', '#b9c6f2', '#8fa3d9'],
  ['#e8b48c', '#2f2a33', '#7a6f8a', '#b56576'],
];
function choice(list) { return list[Math.floor(Math.random() * list.length)]; }

export function randomParams() {
  const [skin, hairColor, hairTip, outfitColor] = choice(PALETTES);
  return sanitizeParams({
    ...DEFAULT_PLAYER,
    name: choice(['そら', 'うみ', 'はな', 'つき', 'ゆき', 'かぜ', 'ほし', 'もり']),
    phrase: choice(['やっほー', 'のんびりいこう', 'お茶の時間だ', '島はいいね', '手紙書いたよ']),
    personality: choice(OPTIONS.personality)[0],
    skin, hairColor, hairTip, outfitColor,
    hairStyle: choice(OPTIONS.hairStyle)[0],
    eyeStyle: choice(OPTIONS.eyeStyle)[0],
    mouth: choice(OPTIONS.mouth)[0],
    outfit: choice(OPTIONS.outfit)[0],
    pattern: choice(OPTIONS.pattern)[0],
    accessory: choice(OPTIONS.accessory)[0],
    blush: Math.random(),
    height: 0.9 + Math.random() * 0.2,
    roundness: 0.9 + Math.random() * 0.3,
  });
}

// --- キャラカード（書き出し / 読み込み） ---
const CARD_PREFIX = 'MUSETOWN1.';

export function encodeCard(params) {
  const json = JSON.stringify({ v: 1, params: sanitizeParams(params) });
  const b64 = btoa(unescape(encodeURIComponent(json)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return CARD_PREFIX + b64;
}

export function decodeCard(code) {
  const text = String(code || '').trim();
  if (!text.startsWith(CARD_PREFIX) || text.length > 4000) return null;
  try {
    const b64 = text.slice(CARD_PREFIX.length).replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(escape(atob(b64)));
    const data = JSON.parse(json);
    if (!data || data.v !== 1) return null;
    return sanitizeParams(data.params);
  } catch {
    return null;
  }
}

// --- 自分のキャラと保存スロット（localStorage） ---
const PLAYER_KEY = 'muse-town-player-v1';
const SLOTS_KEY = 'muse-town-slots-v1';
export const SLOT_COUNT = 4;

export function loadPlayer() {
  try {
    const raw = localStorage.getItem(PLAYER_KEY);
    return raw ? sanitizeParams(JSON.parse(raw)) : { ...DEFAULT_PLAYER };
  } catch { return { ...DEFAULT_PLAYER }; }
}
export function savePlayer(params) {
  try { localStorage.setItem(PLAYER_KEY, JSON.stringify(sanitizeParams(params))); } catch { /* 無視 */ }
}
export function loadSlots() {
  try {
    const raw = JSON.parse(localStorage.getItem(SLOTS_KEY) || '[]');
    return Array.from({ length: SLOT_COUNT }, (_, i) => (raw[i] ? sanitizeParams(raw[i]) : null));
  } catch { return Array(SLOT_COUNT).fill(null); }
}
export function saveSlot(index, params) {
  const slots = loadSlots();
  slots[index] = params ? sanitizeParams(params) : null;
  try { localStorage.setItem(SLOTS_KEY, JSON.stringify(slots)); } catch { /* 無視 */ }
  return slots;
}

// --- 造形 ---
let gradientMap = null;
function toonGradient(THREE) {
  if (gradientMap) return gradientMap;
  const data = new Uint8Array([90, 160, 220, 255]);
  gradientMap = new THREE.DataTexture(data, data.length, 1, THREE.RedFormat);
  gradientMap.minFilter = THREE.NearestFilter;
  gradientMap.magFilter = THREE.NearestFilter;
  gradientMap.needsUpdate = true;
  return gradientMap;
}

// トゥーン陰影＋リムライト（輪郭がほんのり光る）
export function makeMaterial(THREE, colorHex, { rim = 0.35, map = null, vertexColors = false } = {}) {
  const mat = new THREE.MeshToonMaterial({
    color: new THREE.Color(colorHex),
    gradientMap: toonGradient(THREE),
    map,
    vertexColors,
  });
  const rimInject = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRimNormal;\nvarying vec3 vRimView;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vRimNormal = normalize(normalMatrix * normal);
        vRimView = normalize(-(modelViewMatrix * vec4(transformed, 1.0)).xyz);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRimNormal;\nvarying vec3 vRimView;')
      .replace('#include <opaque_fragment>', `
        float rimF = pow(1.0 - abs(dot(normalize(vRimNormal), normalize(vRimView))), 3.0);
        outgoingLight += vec3(1.0, 0.98, 0.92) * rimF * ${rim.toFixed(2)};
        #include <opaque_fragment>`);
  };
  mat.onBeforeCompile = rimInject;
  mat.userData.rimInject = rimInject; // そよぎ等と合成するとき用
  return mat;
}

function patternTexture(THREE, baseColor, pattern) {
  if (pattern === 'plain' || typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  if (pattern === 'stripe') {
    for (let y = 0; y < 128; y += 32) ctx.fillRect(0, y, 128, 14);
  } else if (pattern === 'dot') {
    for (let y = 16; y < 128; y += 32)
      for (let x = 16; x < 128; x += 32) {
        ctx.beginPath(); ctx.arc(x + ((y / 32) % 2) * 16, y, 7, 0, Math.PI * 2); ctx.fill();
      }
  } else if (pattern === 'check') {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i < 128; i += 32) { ctx.fillRect(i, 0, 14, 128); ctx.fillRect(0, i, 128, 14); }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 髪の毛先グラデーション: 頂点色を y で補間する
function hairMaterial(THREE, topHex, tipHex) {
  const mat = makeMaterial(THREE, '#ffffff', { vertexColors: true });
  mat.userData.top = new THREE.Color(topHex);
  mat.userData.tip = new THREE.Color(tipHex);
  return mat;
}
function applyHairGradient(THREE, geometry, mat) {
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    minY = Math.min(minY, pos.getY(i)); maxY = Math.max(maxY, pos.getY(i));
  }
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = maxY > minY ? (pos.getY(i) - minY) / (maxY - minY) : 1;
    tmp.copy(mat.userData.tip).lerp(mat.userData.top, Math.pow(t, 0.7));
    colors.set([tmp.r, tmp.g, tmp.b], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function mesh(THREE, geometry, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

// モード別の手持ち小道具（封筒・湯呑み・本・虫眼鏡）。普段は非表示で切替時に再生成しない。
function buildModeProps(THREE, armR, body, accentHex) {
  // 手紙の封筒（配達中 / mailing）
  const envelope = new THREE.Group();
  envelope.position.set(0.03, -0.31, 0.13);
  envelope.rotation.set(-0.35, 0.2, 0.15);
  envelope.add(mesh(THREE, new THREE.BoxGeometry(0.22, 0.15, 0.025), makeMaterial(THREE, '#fffdf5')));
  envelope.add(mesh(THREE, new THREE.SphereGeometry(0.028, 10, 8), makeMaterial(THREE, '#e86a6a'), 0, 0, 0.018));
  envelope.visible = false;
  armR.add(envelope);

  // 湯呑み（待ち時間・お茶 / waiting）
  const teacup = new THREE.Group();
  teacup.position.set(-0.03, -0.30, 0.14);
  teacup.add(mesh(THREE, new THREE.CylinderGeometry(0.065, 0.052, 0.09, 14), makeMaterial(THREE, '#fffdf8')));
  teacup.add(mesh(THREE, new THREE.CylinderGeometry(0.054, 0.054, 0.016, 14), makeMaterial(THREE, '#7fae5a'), 0, 0.04, 0));
  teacup.visible = false;
  armR.add(teacup);

  // 虫眼鏡（点検中 / auditing）
  const magnifier = new THREE.Group();
  magnifier.position.set(0.02, -0.31, 0.16);
  magnifier.rotation.set(-0.55, 0.15, -0.2);
  magnifier.add(mesh(THREE, new THREE.CylinderGeometry(0.016, 0.018, 0.14, 8), makeMaterial(THREE, '#8a5a3b'), 0, -0.08, 0));
  magnifier.add(mesh(THREE, new THREE.TorusGeometry(0.075, 0.015, 8, 20), makeMaterial(THREE, '#c89b4b'), 0, 0.05, 0));
  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.068, 18),
    new THREE.MeshBasicMaterial({ color: 0xd8f2fb, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
  );
  lens.position.set(0, 0.05, 0);
  magnifier.add(lens);
  magnifier.visible = false;
  armR.add(magnifier);

  // 開いた本（調べ物中 / researching）
  const book = new THREE.Group();
  book.position.set(0, 0.46, 0.30);
  book.rotation.x = -0.45;
  const coverMat = makeMaterial(THREE, accentHex || '#6a9fe8');
  const pageMat = makeMaterial(THREE, '#fffdf5');
  for (const side of [-1, 1]) {
    const leaf = new THREE.Group();
    leaf.rotation.y = side * -0.28;
    leaf.add(mesh(THREE, new THREE.BoxGeometry(0.16, 0.21, 0.02), coverMat, side * 0.08, 0, -0.01));
    leaf.add(mesh(THREE, new THREE.BoxGeometry(0.145, 0.19, 0.022), pageMat, side * 0.075, 0, 0.005));
    book.add(leaf);
  }
  book.visible = false;
  body.add(book);

  // じょうろ（花壇の水やり）
  const wateringCan = new THREE.Group();
  wateringCan.position.set(0.02, -0.33, 0.14);
  wateringCan.rotation.set(0, 0.2, 0);
  const canMat = makeMaterial(THREE, '#7fb8d8');
  wateringCan.add(mesh(THREE, new THREE.CylinderGeometry(0.075, 0.085, 0.13, 14), canMat));
  const spout = mesh(THREE, new THREE.CylinderGeometry(0.012, 0.018, 0.17, 8), canMat, 0, 0.02, 0.11);
  spout.rotation.x = 1.0;
  wateringCan.add(spout);
  wateringCan.add(mesh(THREE, new THREE.TorusGeometry(0.05, 0.01, 6, 14, Math.PI), canMat, 0, 0.07, -0.02));
  wateringCan.visible = false;
  armR.add(wateringCan);

  return { envelope, teacup, magnifier, book, wateringCan };
}

// パラメータからちびキャラを組み立てる。partsにアニメーション用の参照を入れる。
export function buildCharacter(THREE, rawParams) {
  const p = sanitizeParams(rawParams);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const skin = makeMaterial(THREE, p.skin);
  const outfitTex = patternTexture(THREE, p.outfitColor, p.pattern);
  const outfit = makeMaterial(THREE, outfitTex ? '#ffffff' : p.outfitColor, { map: outfitTex });
  const hair = hairMaterial(THREE, p.hairColor, p.hairTip);
  const dark = makeMaterial(THREE, p.eyeColor, { rim: 0.1 });

  // 胴体（服の種類で形を変える）
  const torsoGeo = p.outfit === 'dress' || p.outfit === 'kimono'
    ? new THREE.CylinderGeometry(0.20, 0.34, 0.52, 20)
    : new THREE.CapsuleGeometry(0.24, 0.26, 6, 16);
  const torso = mesh(THREE, torsoGeo, outfit, 0, 0.42, 0);
  body.add(torso);
  if (p.outfit === 'hoodie') {
    body.add(mesh(THREE, new THREE.TorusGeometry(0.17, 0.06, 10, 20), outfit, 0, 0.66, -0.05))
      .children.at(-1).rotation.x = Math.PI / 2.4;
  }
  if (p.outfit === 'kimono') {
    const belt = mesh(THREE, new THREE.CylinderGeometry(0.265, 0.285, 0.10, 20),
      makeMaterial(THREE, p.hairTip), 0, 0.48, 0);
    body.add(belt);
  }

  // 腕と脚
  const armGeo = new THREE.CapsuleGeometry(0.07, 0.20, 4, 10);
  const armL = new THREE.Group(); armL.position.set(-0.27, 0.60, 0);
  armL.add(mesh(THREE, armGeo, outfit, 0, -0.14, 0));
  armL.add(mesh(THREE, new THREE.SphereGeometry(0.07, 12, 10), skin, 0, -0.30, 0));
  const armR = armL.clone(); armR.position.x = 0.27;
  body.add(armL, armR);
  const legGeo = new THREE.CapsuleGeometry(0.08, 0.12, 4, 10);
  const shoeMat = makeMaterial(THREE, p.shoes);
  for (const side of [-1, 1]) {
    body.add(mesh(THREE, legGeo, skin, side * 0.12, 0.14, 0));
    const shoe = mesh(THREE, new THREE.SphereGeometry(0.10, 14, 10), shoeMat, side * 0.12, 0.05, 0.04);
    shoe.scale.set(1, 0.6, 1.35);
    body.add(shoe);
  }

  // 頭と顔
  const head = new THREE.Group();
  head.position.y = 0.92;
  body.add(head);
  head.add(mesh(THREE, new THREE.SphereGeometry(0.30, 28, 22), skin));

  const eyeY = 0.02, eyeZ = 0.27;
  const eyes = [];
  for (const side of [-1, 1]) {
    let eye;
    if (p.eyeStyle === 'sleepy') {
      eye = mesh(THREE, new THREE.TorusGeometry(0.045, 0.012, 8, 16, Math.PI), dark, side * 0.11, eyeY, eyeZ);
      eye.rotation.z = Math.PI;
    } else {
      const r = p.eyeStyle === 'dot' ? 0.028 : 0.045;
      eye = mesh(THREE, new THREE.SphereGeometry(r, 14, 12), dark, side * 0.11, eyeY, eyeZ);
      eye.scale.set(1, p.eyeStyle === 'star' ? 1.25 : 1.15, 0.55);
      const sparkle = mesh(THREE, new THREE.SphereGeometry(r * 0.38, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xffffff }), side * 0.11 + 0.015, eyeY + 0.02, eyeZ + 0.02);
      head.add(sparkle);
    }
    eyes.push(eye);
    head.add(eye);
    // 眉
    const brow = mesh(THREE, new THREE.BoxGeometry(0.09, 0.016, 0.02),
      makeMaterial(THREE, p.hairColor, { rim: 0.05 }), side * 0.11, 0.13, eyeZ - 0.01);
    brow.rotation.z = side * -0.12;
    head.add(brow);
    // ほっぺ
    if (p.blush > 0.03) {
      const blush = new THREE.Mesh(
        new THREE.CircleGeometry(0.055, 16),
        new THREE.MeshBasicMaterial({ color: 0xf7a8b8, transparent: true, opacity: p.blush * 0.75 }),
      );
      blush.position.set(side * 0.19, -0.07, 0.235);
      blush.rotation.y = side * 0.5;
      head.add(blush);
    }
  }
  // 口
  let mouth;
  if (p.mouth === 'open') {
    mouth = mesh(THREE, new THREE.SphereGeometry(0.04, 12, 10),
      makeMaterial(THREE, '#a85d5d', { rim: 0.05 }), 0, -0.11, 0.28);
    mouth.scale.set(1, 1.2, 0.5);
  } else if (p.mouth === 'cat') {
    mouth = new THREE.Group();
    for (const side of [-1, 1]) {
      const arc = mesh(THREE, new THREE.TorusGeometry(0.03, 0.01, 8, 14, Math.PI), dark, side * 0.03, -0.09, 0.285);
      arc.rotation.z = Math.PI;
      mouth.add(arc);
    }
  } else {
    mouth = mesh(THREE, new THREE.TorusGeometry(p.mouth === 'small' ? 0.03 : 0.05, 0.012, 8, 16, Math.PI),
      dark, 0, -0.08, 0.285);
    mouth.rotation.z = Math.PI;
  }
  head.add(mouth);

  // 髪（スタイル別）
  const hairGroup = new THREE.Group();
  head.add(hairGroup);
  const cap = (r, phiStart, phiLength, y = 0.03) => {
    const geo = new THREE.SphereGeometry(r, 28, 20, 0, Math.PI * 2, phiStart, phiLength);
    return mesh(THREE, applyHairGradient(THREE, geo, hair), hair, 0, y, -0.015);
  };
  if (p.hairStyle === 'hat') {
    hairGroup.add(cap(0.315, 0, Math.PI * 0.42));
    const brim = mesh(THREE, new THREE.CylinderGeometry(0.42, 0.42, 0.035, 28),
      makeMaterial(THREE, p.outfitColor), 0, 0.16, 0);
    const top = mesh(THREE, new THREE.CylinderGeometry(0.24, 0.27, 0.18, 24),
      makeMaterial(THREE, p.outfitColor), 0, 0.26, 0);
    hairGroup.add(brim, top);
  } else {
    hairGroup.add(cap(0.32, 0, Math.PI * 0.55));
    // 前髪
    const fringe = mesh(THREE,
      applyHairGradient(THREE, new THREE.SphereGeometry(0.315, 24, 14, -Math.PI * 0.32, Math.PI * 0.64, Math.PI * 0.30, Math.PI * 0.24), hair),
      hair, 0, 0.05, 0.01);
    hairGroup.add(fringe);
    if (p.hairStyle === 'bob' || p.hairStyle === 'long') {
      const len = p.hairStyle === 'long' ? 0.62 : 0.34;
      const back = mesh(THREE,
        applyHairGradient(THREE, new THREE.CapsuleGeometry(0.30, len, 6, 18), hair),
        hair, 0, -len / 2 + 0.05, -0.10);
      back.scale.set(1.02, 1, 0.72);
      hairGroup.add(back);
    }
    if (p.hairStyle === 'bun') {
      hairGroup.add(mesh(THREE,
        applyHairGradient(THREE, new THREE.SphereGeometry(0.15, 18, 14), hair), hair, 0, 0.34, -0.05));
    }
    if (p.hairStyle === 'twin') {
      for (const side of [-1, 1]) {
        const tail = mesh(THREE,
          applyHairGradient(THREE, new THREE.CapsuleGeometry(0.11, 0.34, 6, 14), hair),
          hair, side * 0.32, -0.18, -0.03);
        tail.rotation.z = side * 0.25;
        hairGroup.add(tail);
      }
    }
  }

  // アクセサリ
  if (p.accessory === 'glasses') {
    const frame = makeMaterial(THREE, '#5a4632', { rim: 0.1 });
    for (const side of [-1, 1]) {
      const lens = mesh(THREE, new THREE.TorusGeometry(0.085, 0.014, 8, 24), frame, side * 0.11, eyeY, eyeZ + 0.03);
      head.add(lens);
    }
    head.add(mesh(THREE, new THREE.BoxGeometry(0.06, 0.016, 0.016), frame, 0, eyeY + 0.02, eyeZ + 0.03));
  } else if (p.accessory === 'ribbon') {
    const ribbonMat = makeMaterial(THREE, '#f28bb4');
    for (const side of [-1, 1]) {
      const wing = mesh(THREE, new THREE.ConeGeometry(0.09, 0.18, 4), ribbonMat, side * 0.11, 0.34, 0.08);
      wing.rotation.z = side * (Math.PI / 2.3);
      head.add(wing);
    }
    head.add(mesh(THREE, new THREE.SphereGeometry(0.05, 12, 10), ribbonMat, 0, 0.34, 0.08));
  } else if (p.accessory === 'cap') {
    const capMat = makeMaterial(THREE, p.outfitColor);
    head.add(mesh(THREE, new THREE.SphereGeometry(0.325, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.42), capMat, 0, 0.05, 0));
    const peak = mesh(THREE, new THREE.CylinderGeometry(0.20, 0.20, 0.03, 20), capMat, 0, 0.14, 0.34);
    peak.scale.set(1, 1, 0.8);
    head.add(peak);
  } else if (p.accessory === 'leaf') {
    const leaf = mesh(THREE, new THREE.ConeGeometry(0.07, 0.22, 6),
      makeMaterial(THREE, '#6fbf6a'), 0.10, 0.38, 0.02);
    leaf.rotation.z = -0.5;
    head.add(leaf);
  } else if (p.accessory === 'backpack' || p.accessory === 'letterbag') {
    const bagColor = p.accessory === 'backpack' ? '#e8a13c' : '#8a5a3b';
    const bag = mesh(THREE, new THREE.BoxGeometry(0.34, 0.38, 0.16),
      makeMaterial(THREE, bagColor), 0, 0.48, p.accessory === 'backpack' ? -0.30 : -0.28);
    body.add(bag);
    if (p.accessory === 'letterbag') {
      const envelope = mesh(THREE, new THREE.BoxGeometry(0.20, 0.14, 0.02),
        makeMaterial(THREE, '#fffdf5'), 0.05, 0.72, -0.30);
      envelope.rotation.z = 0.25;
      body.add(envelope);
    }
  }

  const props = buildModeProps(THREE, armR, body, p.hairColor);

  root.scale.set(p.roundness, p.height, p.roundness);
  root.userData.parts = { body, head, armL, armR, eyes, props };
  root.userData.params = p;
  return root;
}
