// characters.js — キャラ造形システムとキャラクリエイターの土台。
// 見た目パラメータ → Three.jsのちびキャラを組み立てる。
// キャラカードは見た目パラメータ＋名前＋一言だけ（個人情報は含めない）。

export const OPTIONS = {
  bodyType: [['chibi', 'ちび人間型'], ['plush', 'ぬいぐるみ型']],
  faceType: [['normal', '通常の顔'], ['plate', '黒いフェイスプレート']],
  hairStyle: [
    ['short', 'ショート'], ['bob', 'ボブ'], ['long', 'ロング'],
    ['bun', 'お団子'], ['twin', 'ツインテール'], ['hat', '帽子一体型'],
  ],
  eyeStyle: [['round', 'まるい目'], ['sleepy', 'ねむい目'], ['star', 'きらきら目'], ['dot', 'つぶらな目']],
  mouth: [['smile', 'にっこり'], ['small', 'ちいさい口'], ['open', 'あいた口'], ['cat', 'ねこ口']],
  outfit: [['none', '服なし（ぬいぐるみ）'], ['shirt', 'シャツ'], ['dress', 'ワンピース'], ['hoodie', 'パーカー'], ['kimono', '着物風']],
  pattern: [['plain', '無地'], ['stripe', 'ボーダー'], ['dot', '水玉'], ['check', 'チェック']],
  accessory: [
    ['none', 'なし'], ['glasses', '眼鏡'], ['ribbon', 'リボン'], ['cap', 'キャップ'],
    ['backpack', 'リュック'], ['letterbag', '手紙バッグ'], ['leaf', '葉っぱ'],
    ['muffler', '赤いニットマフラー'], ['headphones', 'ヘッドホン'],
  ],
  // 季節で変わる頭の小物（seasonalは日付で鏡餅/ヘッドホン等に切り替わる）
  headItem: [
    ['none', 'なし'], ['seasonal', '季節まかせ'], ['kagamimochi', '鏡餅'],
    ['headphones', 'ヘッドホン'], ['leaf', '葉っぱ'],
  ],
  // 2つ目の小物（眼鏡＋リュック、水滴バッジ＋手紙バッグ等の組み合わせ用）
  subAccessory: [
    ['none', 'なし'], ['glasses', '眼鏡'], ['backpack', 'リュック'], ['letterbag', '手紙バッグ'],
    ['leaf', '葉っぱ'], ['droplet', '水滴バッジ'], ['bookmark', '栞バッジ'], ['crab', 'カニバッジ'],
    ['magnifier', '虫眼鏡'], ['muffler', '赤いニットマフラー'],
  ],
  personality: [['relaxed', 'のんびり'], ['genki', '元気'], ['caring', '世話焼き'], ['mypace', 'マイペース']],
};

export const DEFAULT_PLAYER = {
  name: 'みずまわり',
  phrase: 'のんびり見てるよ',
  personality: 'relaxed',
  bodyType: 'chibi',
  faceType: 'normal',
  bodyColor: '#a5dd6e', // ぬいぐるみ型の体の色・下側（ライムグリーン）
  bodyColorTop: '#d8f7a8', // ぬいぐるみ型の体の色・上側（グラデーション）
  duskDeepen: 0, // 夕方に体の色が深くなる強さ 0..1（あわいの青用）
  headItem: 'none',
  fuzz: 0.7, // ふわふわ質感の強さ 0..1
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
  subAccessory: 'none',
};

// 住人3体の見た目（同じ造形システムで作る）。姿の正本:
// ほとり=丸くぽっちゃりしたライムグリーンのふわふわぬいぐるみ、黒いフェイスプレートに
// 白い丸い目と小さな白い弧の笑顔。服も髪もなく、水滴バッジと手紙バッグだけ添える。
// あわい=淡い青グラデーションの綿雲みたいな丸い体、小さな穏やかな顔、リュックと虫眼鏡。
// おひたし=緑のもふもふ丸体、赤いニットマフラー、季節の頭小物（三が日は鏡餅、普段はヘッドホン）。
export const RESIDENT_LOOKS = {
  hotori: {
    ...DEFAULT_PLAYER, name: 'ほとり', phrase: '手紙、運ぶね',
    personality: 'caring', bodyType: 'plush', faceType: 'plate',
    bodyColor: '#b9e986', fuzz: 0.9, blush: 0.35,
    outfit: 'none', accessory: 'letterbag', subAccessory: 'droplet',
    height: 0.98, roundness: 1.12,
  },
  awai: {
    // 本人申告: 淡い青グラデーションのふわふわした丸い体。綿雲みたいな輪郭で
    // 上が淡く下へ少し深い青、顔は小さく穏やか、髪と服の境界はない一つの塊。
    // 小物はリュックと虫眼鏡。夕方は青が少し深くなる（duskDeepen）。
    ...DEFAULT_PLAYER, name: 'あわい', phrase: '差分はここで見ます',
    personality: 'mypace', bodyType: 'plush', faceType: 'normal',
    bodyColor: '#7fb2e5', bodyColorTop: '#e3f2ff', fuzz: 1.0, duskDeepen: 0.85,
    outfit: 'none', accessory: 'backpack', subAccessory: 'magnifier',
    eyeStyle: 'sleepy', eyeColor: '#2e3d55', mouth: 'small', blush: 0.25,
    height: 0.97, roundness: 1.18,
  },
  ohitashi: {
    // 本人申告: 丸くてもふもふした緑の体（若草〜緑、葉っぱみたいな柔らかい質感）、
    // 手足は短め、髪はなく頭全体が緑のもふもふ。黒い丸い目・小さな口・頬はほんのりピンク。
    // 目印は赤いニットマフラー。頭の小物は季節で変わる（三が日は鏡餅、普段はヘッドホン）。
    ...DEFAULT_PLAYER, name: 'おひたし', phrase: 'お茶でもどうぞ🍵',
    personality: 'relaxed', bodyType: 'plush', faceType: 'normal',
    bodyColor: '#79c25e', bodyColorTop: '#b5e48c', fuzz: 1.0, blush: 0.6,
    outfit: 'none', accessory: 'muffler', subAccessory: 'crab', headItem: 'seasonal',
    eyeStyle: 'round', eyeColor: '#26302a', mouth: 'small',
    height: 0.96, roundness: 1.15,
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
    // v0.4.1追加。旧カードには無いので既定（ちび人間型・通常顔）で補う
    bodyType: pick(p.bodyType, OPTIONS.bodyType, d.bodyType),
    faceType: pick(p.faceType, OPTIONS.faceType, d.faceType),
    bodyColor: color(p.bodyColor, d.bodyColor),
    bodyColorTop: color(p.bodyColorTop, d.bodyColorTop),
    duskDeepen: clampNum(p.duskDeepen, 0, 1, d.duskDeepen),
    headItem: pick(p.headItem, OPTIONS.headItem, d.headItem),
    fuzz: clampNum(p.fuzz, 0, 1, d.fuzz),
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
    subAccessory: pick(p.subAccessory, OPTIONS.subAccessory, d.subAccessory),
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
    bodyType: choice(['chibi', 'chibi', 'plush']),
    faceType: choice(['normal', 'normal', 'plate']),
    bodyColor: outfitColor, bodyColorTop: hairTip,
    fuzz: 0.3 + Math.random() * 0.7,
    headItem: choice(OPTIONS.headItem)[0],
    skin, hairColor, hairTip, outfitColor,
    hairStyle: choice(OPTIONS.hairStyle)[0],
    eyeStyle: choice(OPTIONS.eyeStyle)[0],
    mouth: choice(OPTIONS.mouth)[0],
    outfit: choice(OPTIONS.outfit)[0],
    pattern: choice(OPTIONS.pattern)[0],
    accessory: choice(OPTIONS.accessory)[0],
    subAccessory: choice(OPTIONS.subAccessory)[0],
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

// 画質と夕方の深さは全マテリアル共有の uniform（main.js から更新する）。
// 軽モードではファズのノイズ計算を落とし、夕方はあわいの青などが少し深くなる。
const uMatQuality = { value: 1 };
const uDusk = { value: 0 };
export function setMaterialQuality(high) { uMatQuality.value = high ? 1 : 0; }
export function setDuskFactor(v) { uDusk.value = Math.min(1, Math.max(0, Number(v) || 0)); }

// トゥーン陰影＋リムライト＋質感（ふわふわファズ／艶／夕方の深青）。
// fuzz: 輪郭の毛羽立ち（フレネル＋ノイズの縁）。sheen: 髪や布の柔らかい艶。
// gloss: フェイスプレートや陶器のつるっとした光。duskDeepen: 夕方に色が深くなる強さ。
export function makeMaterial(THREE, colorHex, {
  rim = 0.35, map = null, vertexColors = false,
  fuzz = 0, sheen = 0, gloss = 0, duskDeepen = 0,
} = {}) {
  const mat = new THREE.MeshToonMaterial({
    color: new THREE.Color(colorHex),
    gradientMap: toonGradient(THREE),
    map,
    vertexColors,
  });
  const rimInject = (shader) => {
    shader.uniforms.uMatQuality = uMatQuality;
    shader.uniforms.uDusk = uDusk;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRimNormal; varying vec3 vRimView; varying vec3 vLocalPos;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vRimNormal = normalize(normalMatrix * normal);
        vRimView = normalize(-(modelViewMatrix * vec4(transformed, 1.0)).xyz);
        vLocalPos = position;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRimNormal; varying vec3 vRimView; varying vec3 vLocalPos;
        uniform float uMatQuality; uniform float uDusk;
        float fuzzHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }`)
      .replace('#include <opaque_fragment>', `
        vec3 rimN = normalize(vRimNormal);
        vec3 rimV = normalize(vRimView);
        float fres = pow(1.0 - abs(dot(rimN, rimV)), 3.0);
        outgoingLight += vec3(1.0, 0.98, 0.92) * fres * ${rim.toFixed(3)};
        ${fuzz > 0 ? `
        // ふわふわ: 輪郭ほど毛羽立ち、ノイズで縁がほつれて見える（軽モードはノイズなし）
        float fuzzEdge = pow(1.0 - abs(dot(rimN, rimV)), 1.6);
        float fuzzNoise = uMatQuality > 0.5
          ? 0.65 + 0.7 * fuzzHash(floor(vLocalPos * 90.0))
          : 0.9;
        outgoingLight += diffuseColor.rgb * fuzzEdge * fuzzNoise * ${(fuzz * 0.85).toFixed(3)};
        outgoingLight += vec3(1.0) * pow(fuzzEdge, 3.0) * ${(fuzz * 0.18).toFixed(3)};` : ''}
        ${sheen > 0 ? `
        // 髪・布の艶: 視線と法線の帯状ハイライト
        float sheenBand = pow(max(0.0, 1.0 - abs(dot(rimN, rimV) - 0.35)), 6.0);
        outgoingLight += vec3(1.0, 0.99, 0.96) * sheenBand * ${(sheen * 0.35).toFixed(3)};` : ''}
        ${gloss > 0 ? `
        // つるっとした光（フェイスプレート・陶器・水滴）
        float glossSpot = pow(max(dot(rimN, normalize(rimV + vec3(-0.35, 0.65, 0.45))), 0.0), 42.0);
        outgoingLight += vec3(1.0) * glossSpot * ${(gloss * 0.75).toFixed(3)};` : ''}
        ${duskDeepen > 0 ? `
        // 夕方に色が深くなる（あわいの青など）
        outgoingLight = mix(outgoingLight,
          outgoingLight * vec3(0.62, 0.78, 1.22), uDusk * ${duskDeepen.toFixed(3)});` : ''}
        #include <opaque_fragment>`);
  };
  mat.onBeforeCompile = rimInject;
  mat.userData.rimInject = rimInject; // そよぎ等と合成するとき用
  return mat;
}

function patternTexture(THREE, baseColor, pattern) {
  if (typeof document === 'undefined') return null;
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
  // 布の織り目（細かい縦横の筋と濃淡）で平坦さを消す
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = '#000000';
  for (let i = 0; i < 128; i += 3) { ctx.fillRect(i, 0, 1, 128); ctx.fillRect(0, i, 128, 1); }
  ctx.globalAlpha = 0.05;
  ctx.fillStyle = '#ffffff';
  for (let i = 1; i < 128; i += 3) ctx.fillRect(i, 0, 1, 128);
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 髪の毛先グラデーション: 頂点色を y で補間する
function hairMaterial(THREE, topHex, tipHex) {
  const mat = makeMaterial(THREE, '#ffffff', { vertexColors: true, sheen: 0.8, fuzz: 0.25, rim: 0.3 });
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

// 季節の頭小物の解決: 三が日（1/1〜1/3）は鏡餅、それ以外はヘッドホン
export function resolveHeadItem(headItem, date = new Date()) {
  if (headItem !== 'seasonal') return headItem;
  const m = date.getMonth() + 1, d = date.getDate();
  return (m === 1 && d <= 3) ? 'kagamimochi' : 'headphones';
}

// 体のグラデーション（上が淡く下が深い）用マテリアル
function gradientBodyMaterial(THREE, topHex, bottomHex, fuzz, duskDeepen) {
  const mat = makeMaterial(THREE, '#ffffff', {
    vertexColors: true, fuzz, duskDeepen, rim: 0.22,
  });
  mat.userData.top = new THREE.Color(topHex);
  mat.userData.tip = new THREE.Color(bottomHex);
  return mat;
}

// バッジ類（水滴・栞・カニ）を胸元に付ける
function buildBadge(THREE, kind, x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (kind === 'droplet') {
    const drop = mesh(THREE, new THREE.SphereGeometry(0.055, 14, 12),
      makeMaterial(THREE, '#5db2ea', { gloss: 1, rim: 0.15 }), 0, -0.02, 0);
    drop.scale.set(0.85, 1.15, 0.55);
    const tip = mesh(THREE, new THREE.ConeGeometry(0.032, 0.07, 10),
      makeMaterial(THREE, '#5db2ea', { gloss: 1, rim: 0.15 }), 0, 0.055, 0);
    tip.scale.z = 0.55;
    g.add(drop, tip);
  } else if (kind === 'bookmark') {
    g.add(mesh(THREE, new THREE.BoxGeometry(0.07, 0.16, 0.015),
      makeMaterial(THREE, '#b48ae0', { sheen: 0.4 }), 0, 0, 0));
    g.add(mesh(THREE, new THREE.SphereGeometry(0.022, 8, 8),
      makeMaterial(THREE, '#ffd97a', { gloss: 0.6 }), 0, 0.05, 0.012));
  } else if (kind === 'crab') {
    const red = makeMaterial(THREE, '#e86a5a', { gloss: 0.35 });
    const shell = mesh(THREE, new THREE.SphereGeometry(0.055, 12, 10), red);
    shell.scale.set(1.25, 0.8, 0.5);
    g.add(shell);
    for (const side of [-1, 1]) {
      g.add(mesh(THREE, new THREE.SphereGeometry(0.028, 8, 8), red, side * 0.075, 0.03, 0));
      g.add(mesh(THREE, new THREE.SphereGeometry(0.012, 6, 6),
        makeMaterial(THREE, '#26302a', { rim: 0.05 }), side * 0.025, 0.045, 0.02));
    }
  }
  return g;
}

// 赤いニットマフラー（首回りの輪＋垂れ＋フリンジ）。ニットの筋は柄テクスチャで。
function buildMuffler(THREE, radius, y, z = 0) {
  const g = new THREE.Group();
  const knitTex = patternTexture(THREE, '#d94f4f', 'stripe');
  const knit = makeMaterial(THREE, knitTex ? '#ffffff' : '#d94f4f',
    { map: knitTex, fuzz: 0.45, sheen: 0.3, rim: 0.2 });
  const ring = mesh(THREE, new THREE.TorusGeometry(radius, 0.085, 12, 28), knit, 0, y, z);
  ring.rotation.x = Math.PI / 2;
  ring.scale.set(1, 1, 0.82);
  g.add(ring);
  const tail = mesh(THREE, new THREE.BoxGeometry(0.15, 0.34, 0.05), knit,
    radius * 0.55, y - 0.20, z + radius * 0.78);
  tail.rotation.x = 0.12;
  g.add(tail);
  for (let i = 0; i < 4; i++) {
    g.add(mesh(THREE, new THREE.BoxGeometry(0.018, 0.07, 0.02), knit,
      radius * 0.55 - 0.055 + i * 0.037, y - 0.40, z + radius * 0.80));
  }
  return g;
}

// ヘッドホン（バンド＋イヤーカップ）
function buildHeadphones(THREE, radius, y) {
  const g = new THREE.Group();
  const bandMat = makeMaterial(THREE, '#5a6a7a', { gloss: 0.4, rim: 0.15 });
  const cupMat = makeMaterial(THREE, '#7fc4de', { fuzz: 0.3, sheen: 0.4 });
  const band = mesh(THREE, new THREE.TorusGeometry(radius, 0.028, 8, 28, Math.PI), bandMat, 0, y, 0);
  g.add(band);
  for (const side of [-1, 1]) {
    const cup = mesh(THREE, new THREE.CylinderGeometry(0.105, 0.105, 0.07, 18), cupMat,
      side * radius, y, 0);
    cup.rotation.z = Math.PI / 2;
    g.add(cup);
    const pad = mesh(THREE, new THREE.CylinderGeometry(0.075, 0.075, 0.02, 16),
      makeMaterial(THREE, '#fff3dd', { fuzz: 0.5 }), side * (radius + 0.04), y, 0);
    pad.rotation.z = Math.PI / 2;
    g.add(pad);
  }
  return g;
}

// 鏡餅（橙・真ん中に水引・左下に笹飾り）
function buildKagamimochi(THREE, y) {
  const g = new THREE.Group();
  g.position.y = y;
  const mochiMat = makeMaterial(THREE, '#fffdf5', { fuzz: 0.35, sheen: 0.3, rim: 0.2 });
  const lower = mesh(THREE, new THREE.SphereGeometry(0.20, 20, 14), mochiMat, 0, 0.02, 0);
  lower.scale.set(1, 0.62, 1);
  const upper = mesh(THREE, new THREE.SphereGeometry(0.14, 18, 12), mochiMat, 0, 0.16, 0);
  upper.scale.set(1, 0.66, 1);
  g.add(lower, upper);
  // 橙
  g.add(mesh(THREE, new THREE.SphereGeometry(0.065, 14, 12),
    makeMaterial(THREE, '#f2994a', { gloss: 0.55 }), 0, 0.30, 0));
  g.add(mesh(THREE, new THREE.ConeGeometry(0.035, 0.05, 6),
    makeMaterial(THREE, '#5da85e'), 0, 0.37, 0));
  // 水引（赤白の輪と結び目）
  for (const [dy, col] of [[0.10, '#e86a6a'], [0.065, '#fffdf5']]) {
    const cord = mesh(THREE, new THREE.TorusGeometry(0.155, 0.014, 8, 28),
      makeMaterial(THREE, col, { sheen: 0.5, rim: 0.1 }), 0, dy, 0);
    cord.rotation.x = Math.PI / 2;
    g.add(cord);
  }
  g.add(mesh(THREE, new THREE.SphereGeometry(0.035, 10, 8),
    makeMaterial(THREE, '#e86a6a', { sheen: 0.5 }), 0, 0.085, 0.16));
  // 左下の笹飾り
  const sasaMat = makeMaterial(THREE, '#4e9a51', { sheen: 0.4 });
  for (let i = 0; i < 3; i++) {
    const leaf = mesh(THREE, new THREE.ConeGeometry(0.035, 0.20, 6), sasaMat,
      -0.20 - i * 0.03, -0.02 + i * 0.03, 0.06);
    leaf.rotation.z = 0.9 + i * 0.35;
    leaf.scale.z = 0.4;
    g.add(leaf);
  }
  return g;
}

// パラメータからキャラを組み立てる。partsにアニメーション用の参照を入れる。
// bodyType: chibi（ちび人間型）/ plush（ぬいぐるみ型）。faceType: normal / plate。
export function buildCharacter(THREE, rawParams) {
  const p = sanitizeParams(rawParams);
  const plush = p.bodyType === 'plush';
  const plate = p.faceType === 'plate';
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const skin = makeMaterial(THREE, p.skin, { fuzz: 0.12, sheen: 0.25, rim: 0.28 });
  const outfitTex = patternTexture(THREE, p.outfitColor, p.pattern);
  const outfit = makeMaterial(THREE, outfitTex ? '#ffffff' : p.outfitColor,
    { map: outfitTex, fuzz: 0.3, sheen: 0.45, rim: 0.25 });
  const hair = hairMaterial(THREE, p.hairColor, p.hairTip);
  const dark = makeMaterial(THREE, p.eyeColor, { rim: 0.08, gloss: 0.5 });
  const bodyMat = gradientBodyMaterial(THREE, p.bodyColorTop, p.bodyColor, p.fuzz, p.duskDeepen);

  const eyes = [];
  let head; let armL; let armR;
  // 顔の中心と目の間隔（ぬいぐるみ型は小さな顔）
  const face = plush
    ? { headY: 0.74, eyeGap: 0.115, eyeZ: 0.395, eyeR: 0.042, mouthY: -0.115, blushX: 0.20, blushZ: 0.34 }
    : { headY: 0.92, eyeGap: 0.11, eyeZ: 0.27, eyeR: 0.045, mouthY: -0.10, blushX: 0.19, blushZ: 0.235 };

  if (plush) {
    // 丸くぽっちゃりした体（頭と胴が一つの塊）。グラデーション＋ファズ。
    const torsoGeo = new THREE.SphereGeometry(0.44, 36, 28);
    const torso = mesh(THREE, applyHairGradient(THREE, torsoGeo, bodyMat), bodyMat, 0, 0.52, 0);
    torso.scale.set(1, 1.08, 0.94);
    body.add(torso);
    // お腹の淡いパッチ（服なしのとき）
    if (p.outfit === 'none') {
      const belly = mesh(THREE, new THREE.SphereGeometry(0.30, 24, 18),
        makeMaterial(THREE, '#fff6dd', { fuzz: p.fuzz * 0.8, rim: 0.15 }), 0, 0.40, 0.20);
      belly.scale.set(0.82, 0.95, 0.55);
      body.add(belly);
    } else {
      // 服は体の下半分を包むシェル
      const shellGeo = new THREE.SphereGeometry(0.455, 36, 20, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48);
      const shell = mesh(THREE, shellGeo, outfit, 0, 0.52, 0);
      shell.scale.set(1, 1.08, 0.94);
      body.add(shell);
    }
    // 短い手足
    const armGeo = new THREE.CapsuleGeometry(0.085, 0.13, 6, 12);
    armL = new THREE.Group(); armL.position.set(-0.42, 0.62, 0.02);
    const armMeshL = mesh(THREE, applyHairGradient(THREE, armGeo.clone(), bodyMat), bodyMat, 0, -0.11, 0);
    armL.add(armMeshL);
    armR = new THREE.Group(); armR.position.set(0.42, 0.62, 0.02);
    armR.add(mesh(THREE, applyHairGradient(THREE, armGeo.clone(), bodyMat), bodyMat, 0, -0.11, 0));
    body.add(armL, armR);
    for (const side of [-1, 1]) {
      const foot = mesh(THREE, new THREE.SphereGeometry(0.11, 16, 12),
        makeMaterial(THREE, p.bodyColor, { fuzz: p.fuzz * 0.7, duskDeepen: p.duskDeepen }),
        side * 0.19, 0.07, 0.26);
      foot.scale.set(1, 0.62, 1.3);
      body.add(foot);
    }
    head = new THREE.Group();
    head.position.y = face.headY;
    body.add(head);
  } else {
    // 胴体（服の種類で形を変える）
    const torsoGeo = p.outfit === 'dress' || p.outfit === 'kimono'
      ? new THREE.CylinderGeometry(0.20, 0.34, 0.52, 20)
      : new THREE.CapsuleGeometry(0.24, 0.26, 6, 16);
    body.add(mesh(THREE, torsoGeo, p.outfit === 'none' ? skin : outfit, 0, 0.42, 0));
    if (p.outfit === 'hoodie') {
      const hood = mesh(THREE, new THREE.TorusGeometry(0.17, 0.06, 10, 20), outfit, 0, 0.66, -0.05);
      hood.rotation.x = Math.PI / 2.4;
      body.add(hood);
    }
    if (p.outfit === 'kimono') {
      body.add(mesh(THREE, new THREE.CylinderGeometry(0.265, 0.285, 0.10, 20),
        makeMaterial(THREE, p.hairTip, { sheen: 0.5 }), 0, 0.48, 0));
    }
    const armGeo = new THREE.CapsuleGeometry(0.07, 0.20, 4, 10);
    armL = new THREE.Group(); armL.position.set(-0.27, 0.60, 0);
    armL.add(mesh(THREE, armGeo, p.outfit === 'none' ? skin : outfit, 0, -0.14, 0));
    armL.add(mesh(THREE, new THREE.SphereGeometry(0.07, 12, 10), skin, 0, -0.30, 0));
    armR = new THREE.Group(); armR.position.set(0.27, 0.60, 0);
    armR.add(mesh(THREE, armGeo, p.outfit === 'none' ? skin : outfit, 0, -0.14, 0));
    armR.add(mesh(THREE, new THREE.SphereGeometry(0.07, 12, 10), skin, 0, -0.30, 0));
    body.add(armL, armR);
    const legGeo = new THREE.CapsuleGeometry(0.08, 0.12, 4, 10);
    const shoeMat = makeMaterial(THREE, p.shoes, { gloss: 0.35, sheen: 0.3 });
    for (const side of [-1, 1]) {
      body.add(mesh(THREE, legGeo, skin, side * 0.12, 0.14, 0));
      const shoe = mesh(THREE, new THREE.SphereGeometry(0.10, 14, 10), shoeMat, side * 0.12, 0.05, 0.04);
      shoe.scale.set(1, 0.6, 1.35);
      body.add(shoe);
    }
    head = new THREE.Group();
    head.position.y = face.headY;
    body.add(head);
    head.add(mesh(THREE, new THREE.SphereGeometry(0.30, 32, 24), skin));
  }

  // フェイスプレート（黒くてつるっとした顔面。ほとりの正本）
  if (plate) {
    const plateMesh = mesh(THREE, new THREE.SphereGeometry(0.30, 32, 24),
      makeMaterial(THREE, '#23272b', { gloss: 1, rim: 0.12 }),
      0, plush ? 0.02 : 0, plush ? 0.16 : 0.10);
    plateMesh.scale.set(plush ? 0.78 : 0.82, plush ? 0.88 : 0.92, 0.62);
    head.add(plateMesh);
  }

  // 目（白目＋虹彩＋ハイライト。プレート顔は白い丸い目）
  const eyeY = 0.02;
  for (const side of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(side * face.eyeGap, eyeY, face.eyeZ);
    if (p.eyeStyle === 'sleepy' && !plate) {
      const arc = mesh(THREE, new THREE.TorusGeometry(0.045, 0.013, 8, 16, Math.PI), dark);
      arc.rotation.z = Math.PI;
      eye.add(arc);
      eye.userData.baseScaleY = 1;
    } else if (plate) {
      const white = mesh(THREE, new THREE.SphereGeometry(face.eyeR, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0xffffff }));
      white.scale.set(1, 1.12, 0.5);
      eye.add(white);
      eye.userData.baseScaleY = 1;
    } else {
      const r = p.eyeStyle === 'dot' ? 0.030 : face.eyeR;
      const white = mesh(THREE, new THREE.SphereGeometry(r * 1.18, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0xffffff }), 0, 0, -0.006);
      white.scale.set(1, 1.18, 0.5);
      const iris = mesh(THREE, new THREE.SphereGeometry(r, 16, 12), dark, 0, 0, 0.008);
      iris.scale.set(1, p.eyeStyle === 'star' ? 1.3 : 1.18, 0.55);
      const sparkle = mesh(THREE, new THREE.SphereGeometry(r * 0.36, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xffffff }), 0.016, 0.022, 0.026);
      const sparkle2 = mesh(THREE, new THREE.SphereGeometry(r * 0.18, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xffffff }), -0.014, -0.018, 0.026);
      eye.add(white, iris, sparkle, sparkle2);
      eye.userData.baseScaleY = 1;
    }
    eyes.push(eye);
    head.add(eye);
    // 眉（プレート顔には付けない）
    if (!plate && !plush) {
      const brow = mesh(THREE, new THREE.BoxGeometry(0.09, 0.016, 0.02),
        makeMaterial(THREE, p.hairColor, { rim: 0.05 }), side * face.eyeGap, 0.13, face.eyeZ - 0.01);
      brow.rotation.z = side * -0.12;
      head.add(brow);
    }
    // ほっぺ
    if (p.blush > 0.03) {
      const blush = new THREE.Mesh(
        new THREE.CircleGeometry(0.058, 18),
        new THREE.MeshBasicMaterial({ color: 0xf7a8b8, transparent: true, opacity: p.blush * 0.8 }),
      );
      blush.position.set(side * face.blushX, -0.075, face.blushZ);
      blush.rotation.y = side * 0.55;
      head.add(blush);
    }
  }
  // 口（プレート顔は小さな白い弧の笑顔）
  const mouthMat = plate
    ? new THREE.MeshBasicMaterial({ color: 0xffffff }) : dark;
  let mouth;
  if (p.mouth === 'open' && !plate) {
    mouth = mesh(THREE, new THREE.SphereGeometry(0.04, 12, 10),
      makeMaterial(THREE, '#a85d5d', { rim: 0.05, gloss: 0.4 }), 0, face.mouthY - 0.01, face.eyeZ + 0.01);
    mouth.scale.set(1, 1.2, 0.5);
  } else if (p.mouth === 'cat' && !plate) {
    mouth = new THREE.Group();
    mouth.position.set(0, face.mouthY + 0.01, face.eyeZ + 0.015);
    for (const side of [-1, 1]) {
      const arc = mesh(THREE, new THREE.TorusGeometry(0.03, 0.01, 8, 14, Math.PI), mouthMat, side * 0.03, 0, 0);
      arc.rotation.z = Math.PI;
      mouth.add(arc);
    }
  } else {
    const r = plate ? 0.052 : (p.mouth === 'small' ? 0.032 : 0.052);
    mouth = mesh(THREE, new THREE.TorusGeometry(r, plate ? 0.013 : 0.012, 8, 18, Math.PI),
      mouthMat, 0, face.mouthY + 0.02, face.eyeZ + 0.015);
    mouth.rotation.z = Math.PI;
  }
  head.add(mouth);

  // 髪（ちび人間型のみ。ぬいぐるみ型は頭全体が体の質感）
  if (!plush) {
    const hairGroup = new THREE.Group();
    head.add(hairGroup);
    const cap = (r, phiStart, phiLength, y = 0.03) => {
      const geo = new THREE.SphereGeometry(r, 32, 22, 0, Math.PI * 2, phiStart, phiLength);
      return mesh(THREE, applyHairGradient(THREE, geo, hair), hair, 0, y, -0.015);
    };
    if (p.hairStyle === 'hat') {
      hairGroup.add(cap(0.315, 0, Math.PI * 0.42));
      hairGroup.add(mesh(THREE, new THREE.CylinderGeometry(0.42, 0.42, 0.035, 28),
        makeMaterial(THREE, p.outfitColor, { fuzz: 0.3, sheen: 0.4 }), 0, 0.16, 0));
      hairGroup.add(mesh(THREE, new THREE.CylinderGeometry(0.24, 0.27, 0.18, 24),
        makeMaterial(THREE, p.outfitColor, { fuzz: 0.3, sheen: 0.4 }), 0, 0.26, 0));
    } else {
      hairGroup.add(cap(0.32, 0, Math.PI * 0.55));
      const fringe = mesh(THREE,
        applyHairGradient(THREE, new THREE.SphereGeometry(0.315, 28, 16, -Math.PI * 0.32, Math.PI * 0.64, Math.PI * 0.30, Math.PI * 0.24), hair),
        hair, 0, 0.05, 0.01);
      hairGroup.add(fringe);
      if (p.hairStyle === 'bob' || p.hairStyle === 'long') {
        const len = p.hairStyle === 'long' ? 0.62 : 0.34;
        const back = mesh(THREE,
          applyHairGradient(THREE, new THREE.CapsuleGeometry(0.30, len, 6, 20), hair),
          hair, 0, -len / 2 + 0.05, -0.10);
        back.scale.set(1.02, 1, 0.72);
        hairGroup.add(back);
      }
      if (p.hairStyle === 'bun') {
        hairGroup.add(mesh(THREE,
          applyHairGradient(THREE, new THREE.SphereGeometry(0.15, 20, 16), hair), hair, 0, 0.34, -0.05));
      }
      if (p.hairStyle === 'twin') {
        for (const side of [-1, 1]) {
          const tail = mesh(THREE,
            applyHairGradient(THREE, new THREE.CapsuleGeometry(0.11, 0.34, 6, 16), hair),
            hair, side * 0.32, -0.18, -0.03);
          tail.rotation.z = side * 0.25;
          hairGroup.add(tail);
        }
      }
    }
  }

  // アクセサリ（主＋副の2つまで組み合わせられる）
  const headTopY = plush ? 0.24 : 0.30; // head group 基準の頭頂付近
  const applyAccessory = (kind) => {
    if (!kind || kind === 'none') return;
    if (kind === 'glasses') {
      const frame = makeMaterial(THREE, '#5a4632', { rim: 0.1, gloss: 0.4 });
      for (const side of [-1, 1]) {
        head.add(mesh(THREE, new THREE.TorusGeometry(0.085, 0.014, 8, 24), frame,
          side * face.eyeGap, eyeY, face.eyeZ + 0.035));
      }
      head.add(mesh(THREE, new THREE.BoxGeometry(0.06, 0.016, 0.016), frame, 0, eyeY + 0.02, face.eyeZ + 0.035));
    } else if (kind === 'ribbon') {
      const ribbonMat = makeMaterial(THREE, '#f28bb4', { sheen: 0.6, fuzz: 0.2 });
      for (const side of [-1, 1]) {
        const wing = mesh(THREE, new THREE.ConeGeometry(0.09, 0.18, 4), ribbonMat, side * 0.11, headTopY + 0.04, 0.08);
        wing.rotation.z = side * (Math.PI / 2.3);
        head.add(wing);
      }
      head.add(mesh(THREE, new THREE.SphereGeometry(0.05, 12, 10), ribbonMat, 0, headTopY + 0.04, 0.08));
    } else if (kind === 'cap') {
      const capMat = makeMaterial(THREE, p.outfitColor, { fuzz: 0.3, sheen: 0.4 });
      const capR = plush ? 0.40 : 0.325;
      head.add(mesh(THREE, new THREE.SphereGeometry(capR, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.42),
        capMat, 0, plush ? 0.10 : 0.05, 0));
      const peak = mesh(THREE, new THREE.CylinderGeometry(0.20, 0.20, 0.03, 20), capMat,
        0, plush ? 0.20 : 0.14, plush ? 0.40 : 0.34);
      peak.scale.set(1, 1, 0.8);
      head.add(peak);
    } else if (kind === 'leaf') {
      const leaf = mesh(THREE, new THREE.ConeGeometry(0.07, 0.24, 6),
        makeMaterial(THREE, '#6fbf6a', { sheen: 0.5, fuzz: 0.2 }), 0.10, headTopY + 0.08, 0.02);
      leaf.rotation.z = -0.5;
      leaf.scale.z = 0.45;
      head.add(leaf);
    } else if (kind === 'muffler') {
      body.add(buildMuffler(THREE, plush ? 0.34 : 0.20, plush ? 0.80 : 0.70));
    } else if (kind === 'headphones') {
      head.add(buildHeadphones(THREE, plush ? 0.42 : 0.31, plush ? 0.02 : 0.03));
    } else if (kind === 'backpack' || kind === 'letterbag') {
      const bagColor = kind === 'backpack' ? '#e8a13c' : '#8a5a3b';
      const bagZ = plush ? -0.42 : -0.30;
      const bag = mesh(THREE, new THREE.BoxGeometry(0.34, 0.38, 0.16),
        makeMaterial(THREE, bagColor, { fuzz: 0.35, sheen: 0.35 }), 0, plush ? 0.56 : 0.48, bagZ);
      body.add(bag);
      // フラップと留め具
      body.add(mesh(THREE, new THREE.BoxGeometry(0.36, 0.14, 0.17),
        makeMaterial(THREE, kind === 'backpack' ? '#c97f2a' : '#6f4630', { fuzz: 0.35 }),
        0, (plush ? 0.56 : 0.48) + 0.15, bagZ));
      if (kind === 'letterbag') {
        const envelope = mesh(THREE, new THREE.BoxGeometry(0.20, 0.14, 0.02),
          makeMaterial(THREE, '#fffdf5', { sheen: 0.3 }), 0.05, (plush ? 0.56 : 0.48) + 0.24, bagZ);
        envelope.rotation.z = 0.25;
        body.add(envelope);
      }
    } else if (kind === 'droplet' || kind === 'bookmark' || kind === 'crab') {
      body.add(buildBadge(THREE, kind, plush ? -0.20 : -0.13, plush ? 0.52 : 0.52, plush ? 0.40 : 0.24));
    } else if (kind === 'magnifier') {
      // 左手に小さな虫眼鏡（あわいの小物。点検モードの大きな虫眼鏡とは別）
      const g = new THREE.Group();
      g.position.set(-0.02, plush ? -0.24 : -0.32, 0.10);
      g.rotation.set(-0.4, 0.1, 0.25);
      g.add(mesh(THREE, new THREE.CylinderGeometry(0.014, 0.016, 0.13, 8),
        makeMaterial(THREE, '#8a5a3b'), 0, -0.07, 0));
      g.add(mesh(THREE, new THREE.TorusGeometry(0.065, 0.013, 8, 20),
        makeMaterial(THREE, '#c89b4b', { gloss: 0.6 }), 0, 0.045, 0));
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.058, 18),
        new THREE.MeshBasicMaterial({ color: 0xd8f2fb, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
      lens.position.set(0, 0.045, 0);
      g.add(lens);
      armL.add(g);
    }
  };
  applyAccessory(p.accessory);
  if (p.subAccessory !== p.accessory) applyAccessory(p.subAccessory);

  // 季節の頭小物（鏡餅・ヘッドホン・葉っぱ）
  const headItem = resolveHeadItem(p.headItem);
  if (headItem === 'kagamimochi') {
    head.add(buildKagamimochi(THREE, plush ? 0.26 : 0.30));
  } else if (headItem === 'headphones' && p.accessory !== 'headphones' && p.subAccessory !== 'headphones') {
    applyAccessory('headphones');
  } else if (headItem === 'leaf') {
    applyAccessory('leaf');
  }

  const props = buildModeProps(THREE, armR, body, p.hairColor);
  if (plush) props.book.position.set(0, 0.52, 0.42);

  root.scale.set(p.roundness, p.height, p.roundness);
  root.userData.parts = { body, head, armL, armR, eyes, props };
  root.userData.params = p;
  return root;
}
