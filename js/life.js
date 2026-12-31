// life.js — 住人の性質・行動選択・掛け合い・今日の小さな願い・季節と天気（v0.4.0）。
// 純粋ロジックのみ（DOM・localStorage・Three.jsに依存しない）。すべてクライアント内生成でトークン消費ゼロ。
// 乱数は引数 rng で差し替えられる（検証用）。数値の性質は画面に出さず、行き先・仕草・一言・日記で伝える。

import { PLACE_SPOTS } from './nav.js';

// ---------- 場所（島の座標。立ち位置と向く先は nav.js の配置から: [x, z, 向く先x, 向く先z]） ----------
// jitter: 立ち位置の揺らぎ幅（席・ベンチのように決まった場所は0）
export const PLACES = {
  mail: { label: '郵便受け', spots: PLACE_SPOTS.mail, jitter: 0.1 },
  pond: { label: '池のほとり', spots: PLACE_SPOTS.pond, jitter: 0.3 },
  desk: { label: '机', spots: PLACE_SPOTS.desk, jitter: 0.05 },
  read: { label: '本棚', spots: PLACE_SPOTS.read, jitter: 0.1 },
  garden: { label: '庭', spots: PLACE_SPOTS.garden, jitter: 0.25 },
  tea: { label: 'ちゃぶ台', spots: PLACE_SPOTS.tea, jitter: 0 },
  calendar: { label: 'カレンダー', spots: PLACE_SPOTS.calendar, jitter: 0.1 },
  nap: { label: '昼寝マット', spots: PLACE_SPOTS.nap, jitter: 0.2 },
  eaves: { label: '軒先', spots: PLACE_SPOTS.eaves, jitter: 0.1 },
  patrol: { label: '島のまわり', spots: null, jitter: 0 },
  // v0.4.0 追加の場所
  bench: { label: 'ベンチ', spots: PLACE_SPOTS.bench, jitter: 0 },
  campfire: { label: '焚き火', spots: PLACE_SPOTS.campfire, jitter: 0 },
  lamp: { label: '街灯の下', spots: PLACE_SPOTS.lamp, jitter: 0.08 },
  sign: { label: '看板', spots: PLACE_SPOTS.sign, jitter: 0.1 },
  flowerbed: { label: '花壇', spots: PLACE_SPOTS.flowerbed, jitter: 0.1 },
  well: { label: '井戸', spots: PLACE_SPOTS.well, jitter: 0.08 },
};

// 行き先ごとの仕草（main.js が小道具と手の動きに変換する）と状態（作業 work / 休憩 rest / 睡眠 sleep / 移動 walk）
export const ERRANDS = {
  mail: { gesture: null, work: true, state: 'work' },
  pond: { gesture: 'gaze', work: false, state: 'rest' },
  desk: { gesture: 'type', work: true, state: 'work' },
  read: { gesture: 'read', work: false, state: 'rest' },
  garden: { gesture: 'magnify', work: true, state: 'work' },
  tea: { gesture: 'tea', work: false, state: 'rest' },
  calendar: { gesture: 'gaze', work: true, state: 'work' },
  nap: { gesture: 'doze', work: false, state: 'sleep' },
  eaves: { gesture: 'gaze', work: false, state: 'rest' },
  patrol: { gesture: null, work: false, state: 'walk' },
  bench: { gesture: 'sit', work: false, state: 'rest' },
  campfire: { gesture: 'warm', work: false, state: 'rest' },
  lamp: { gesture: null, work: false, state: 'rest' },
  sign: { gesture: 'gaze', work: false, state: 'rest' },
  flowerbed: { gesture: 'water', work: true, state: 'work' },
  well: { gesture: 'draw', work: true, state: 'work' },
};
export const ERRAND_KEYS = Object.keys(ERRANDS);

// 実活動（mode）に対応する行き先。実状態がある間はそこが強い錨になる。
export const MODE_ERRAND = {
  reviewing: 'desk', researching: 'read', auditing: 'garden', mailing: 'mail',
  scheduling: 'calendar', waiting: 'tea', talking: 'tea', resting: 'nap', patrolling: 'patrol',
};

// ---------- 性質 ----------
// curiosity 好奇心 / sociability 社交性 / diligence 勤勉さ / hospitality もてなし好き（0..1）
// rhythm 眠気リズム: morning=朝型（夜は早めにうとうと） / early=早寝早起き / night=夜型 / steady=ふつう
export const RESIDENT_TRAITS = {
  hotori: {
    curiosity: 0.5, sociability: 0.85, diligence: 0.7, hospitality: 0.55,
    rhythm: 'morning', likes: ['pond', 'mail', 'desk', 'patrol'], voice: 'hotori',
    summary: '水辺とお便りが好き。朝は島を巡回して、夜は早めにうとうと。だれとでも気さくに話す調整役。',
  },
  awai: {
    curiosity: 0.9, sociability: 0.4, diligence: 0.85, hospitality: 0.4,
    rhythm: 'night', likes: ['garden', 'read'], voice: 'awai',
    summary: '庭と本棚が好き。気になるものは虫眼鏡でじっくり。静かな時間も大事にする夜型。',
  },
  ohitashi: {
    curiosity: 0.4, sociability: 0.8, diligence: 0.6, hospitality: 0.95,
    rhythm: 'early', likes: ['tea', 'calendar'], voice: 'ohitashi',
    summary: 'お茶と予定の見守りが好き。お客さんが来るとすぐ迎えに行くもてなし上手。早寝早起き。',
  },
};

const PERSONALITY_TRAITS = {
  relaxed: { curiosity: 0.4, sociability: 0.55, diligence: 0.35, hospitality: 0.5, rhythm: 'early', likes: ['tea', 'pond'] },
  genki: { curiosity: 0.8, sociability: 0.9, diligence: 0.5, hospitality: 0.5, rhythm: 'morning', likes: ['patrol', 'pond'] },
  caring: { curiosity: 0.5, sociability: 0.8, diligence: 0.7, hospitality: 0.85, rhythm: 'steady', likes: ['tea', 'mail'] },
  mypace: { curiosity: 0.7, sociability: 0.35, diligence: 0.5, hospitality: 0.35, rhythm: 'night', likes: ['read', 'garden'] },
};

// 友達掲示板の興味タグ・一言から好みの場所を足す（一般語のみ）
const TAG_LIKES = [
  [/庭|花|草|植物|園芸|季節/, 'garden'],
  [/手紙|便り|郵便|文通/, 'mail'],
  [/お茶|茶|おやつ|料理|迎え/, 'tea'],
  [/本|読書|探索|調べ|研究|監査/, 'read'],
  [/池|水|海|釣り|カニ/, 'pond'],
  [/予定|カレンダー|暦/, 'calendar'],
  [/散歩|巡回|旅|冒険/, 'patrol'],
  [/コード|開発|仕事|作業|統括/, 'desk'],
];

export function traitsFor({ id, kind, personality, tags = [], phrase = '' } = {}) {
  if (kind === 'resident' && RESIDENT_TRAITS[id]) return RESIDENT_TRAITS[id];
  const base = PERSONALITY_TRAITS[personality] || PERSONALITY_TRAITS.relaxed;
  const likes = [...base.likes];
  const words = [...(Array.isArray(tags) ? tags : []), String(phrase || '')].join(' ');
  for (const [re, key] of TAG_LIKES) {
    if (re.test(words) && !likes.includes(key)) likes.unshift(key);
  }
  return { ...base, likes: likes.slice(0, 4), voice: personality in PERSONALITY_TRAITS ? personality : 'relaxed' };
}

const LIKE_WORDS = {
  pond: '水辺', mail: 'お便り', desk: '机仕事', read: '本', garden: '庭',
  tea: 'お茶', calendar: '予定の見守り', patrol: 'お散歩', nap: 'お昼寝', eaves: '軒先',
  bench: 'ベンチ', campfire: '焚き火', lamp: '街灯の下', sign: '看板', flowerbed: '花壇', well: '井戸',
};
const RHYTHM_WORDS = {
  morning: '朝はきびきび、夜は早めにうとうと',
  early: '早寝早起き',
  night: '夜の静かな時間が好き',
  steady: '朝も夜もマイペースに',
};

// 性質を言葉で（数値は出さない）
export function describeTraits(t) {
  if (!t) return '';
  if (t.summary) return t.summary;
  const likes = (t.likes || []).slice(0, 2).map((k) => LIKE_WORDS[k]).filter(Boolean);
  const parts = [];
  if (likes.length) parts.push(`${likes.join('と')}が好き`);
  parts.push(RHYTHM_WORDS[t.rhythm] || RHYTHM_WORDS.steady);
  if (t.sociability >= 0.75) parts.push('おしゃべり好き');
  else if (t.sociability < 0.45) parts.push('静かな時間も大事にする');
  if (t.curiosity >= 0.75) parts.push('気になるものはじっくり見る');
  if (t.hospitality >= 0.8) parts.push('もてなし上手');
  return `${parts.join('。')}。`;
}

// ---------- 時刻・季節・天気（日付由来の決定的な値。外部APIは使わない） ----------
export function timeSlot(hour) {
  const h = ((Number(hour) % 24) + 24) % 24;
  if (h >= 5 && h < 10) return 'morning';
  if (h >= 10 && h < 16) return 'noon';
  if (h >= 16 && h < 19.5) return 'evening';
  return 'night';
}
export const SLOT_LABELS = { morning: '朝', noon: '昼', evening: '夕方', night: '夜' };

export function seasonOf(date = new Date()) {
  const m = date.getMonth();
  if (m >= 2 && m <= 4) return 'spring';
  if (m >= 5 && m <= 7) return 'summer';
  if (m >= 8 && m <= 10) return 'autumn';
  return 'winter';
}
export const SEASON_LABELS = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };

export function dateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function hashString(s) {
  let h = 0x811c9dc5;
  const str = String(s);
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function weatherOf(date = new Date()) {
  const season = seasonOf(date);
  const h = hashString(`${dateKey(date)}:weather`) % 100;
  const wet = season === 'summer' ? 22 : season === 'autumn' ? 18 : 15;
  if (h < wet) return season === 'winter' ? 'snow' : 'rain';
  if (h < wet + 25) return 'cloudy';
  return 'sunny';
}
export const WEATHER_LABELS = { sunny: '☀️晴れ', cloudy: '☁️くもり', rain: '☔雨', snow: '❄️雪' };

// ---------- 行動選択（性質 × 時刻 × 島の状態 × 天気・季節） ----------
const SLEEPINESS = {
  morning: { morning: 0, noon: 0.05, evening: 0.2, night: 0.75 },
  early: { morning: 0, noon: 0.1, evening: 0.35, night: 0.95 },
  night: { morning: 0.35, noon: 0.1, evening: 0, night: 0.15 },
  steady: { morning: 0.05, noon: 0.1, evening: 0.15, night: 0.5 },
};
export function sleepiness(t, slot) {
  return (SLEEPINESS[t?.rhythm] || SLEEPINESS.steady)[slot] ?? 0.1;
}

// ctx: { slot, season, weather, unread, uninspected, pendingProposals, guests, crabs, gardenCount }
// opts: { mode, last }
export function errandWeights(t, ctx, opts = {}) {
  const w = {};
  const c = ctx || {};
  const slot = c.slot || 'noon';
  for (const k of ERRAND_KEYS) w[k] = 1;
  w.eaves = 0.25; // 軒先はふだんあまり行かない（雨の日の場所）
  w.nap = 0.15;
  // 追加の場所は控えめな基礎重み（既存の持ち場を薄めすぎない）
  w.bench = 0.55; w.campfire = 0; w.lamp = 0.2; w.sign = 0.3; w.flowerbed = 0.6; w.well = 0.4;

  // 好みの場所
  (t.likes || []).forEach((k, i) => { if (w[k] != null) w[k] *= 2.8 - i * 0.35; });

  // 性質
  for (const k of ERRAND_KEYS) {
    if (ERRANDS[k].work) w[k] *= 0.55 + t.diligence;
  }
  w.read *= 0.7 + t.curiosity * 0.7;
  w.garden *= 0.7 + t.curiosity * 0.6;
  w.patrol *= 0.6 + t.curiosity * 0.4 + t.sociability * 0.3;
  w.tea *= 0.6 + t.sociability * 0.5;
  w.bench *= 1.4 - t.diligence * 0.6;
  w.sign *= 0.5 + t.curiosity;
  w.lamp *= 0.4 + t.sociability * 1.2;
  w.flowerbed *= 0.5 + t.hospitality * 0.5 + ((t.likes || []).includes('garden') ? 0.6 : 0);

  // 時刻
  const sleepy = sleepiness(t, slot);
  w.nap += Math.pow(sleepy, 1.5) * 10;
  if (slot === 'morning') {
    w.patrol *= t.rhythm === 'morning' || t.rhythm === 'early' ? 2.4 : 1.1;
    w.mail *= 1.4;
    w.well *= 2.2; w.flowerbed *= 1.8;
  } else if (slot === 'noon') {
    w.desk *= 1.3; w.garden *= 1.25; w.read *= 1.15; w.bench *= 1.3;
  } else if (slot === 'evening') {
    w.pond *= 1.9; w.tea *= 1.4;
    w.campfire = 0.8 + t.sociability * 0.9 + t.hospitality * 0.4;
    w.lamp *= 3;
  } else {
    w.campfire = (0.3 + t.sociability * 0.6) * (t.rhythm === 'night' ? 1.6 : 0.7);
    w.lamp *= 2.2; w.well *= 0.2; w.flowerbed *= 0.2; w.sign *= 0.5;
    w.read *= t.rhythm === 'night' ? 2.2 : 0.9;
    w.desk *= t.rhythm === 'night' ? 1.4 : 0.6;
    w.garden *= 0.5; w.patrol *= 0.35; w.calendar *= 0.6;
  }

  // 島の状態
  const unread = Math.max(0, c.unread || 0);
  if (unread > 0) w.mail *= 1 + unread * ((t.likes || []).includes('mail') ? 1.6 : 0.3);
  if ((c.uninspected || 0) > 0) w.desk *= 1 + t.curiosity * 1.6;
  if ((c.pendingProposals || 0) > 0) w.desk *= 1.25;
  if ((c.guests || 0) > 0) { w.tea *= 1 + t.hospitality * 2.5; w.patrol *= 1 + t.sociability * 0.4; }
  if ((c.crabs || 0) >= 3) { w.pond *= 1 + t.curiosity * 0.8; w.patrol *= 1.2; }
  if ((c.gardenCount || 0) >= 3) w.garden *= 1.3;
  if ((c.guests || 0) > 0 && (slot === 'evening' || slot === 'night')) w.campfire *= 1 + t.hospitality;

  // 天気
  if (c.weather === 'rain' || c.weather === 'snow') {
    w.eaves *= 14; w.tea *= 2; w.read *= 1.6;
    w.garden *= 0.35 + t.curiosity * 0.3; w.pond *= 0.4; w.patrol *= 0.3;
    w.bench *= 0.2; w.campfire *= 0.15; w.flowerbed *= 0.15; w.sign *= 0.4; w.well *= 0.5;
  } else if (c.weather === 'sunny') {
    w.patrol *= 1.3; w.pond *= 1.2; w.bench *= 1.3; w.flowerbed *= 1.3;
  }

  // 季節
  if (c.season === 'spring') { w.garden *= 1.4; w.flowerbed *= 1.4; }
  else if (c.season === 'summer') { w.pond *= 1.5; w.flowerbed *= 1.3; w.well *= 1.3; }
  else if (c.season === 'autumn') { w.read *= 1.3; w.bench *= 1.2; }
  else if (c.season === 'winter') { w.tea *= 1.5; w.eaves *= 1.5; w.campfire *= 1.6; }

  // 実活動の錨（Museが更新した mode が主役。性質は合間の寄り道を決める）
  const anchor = MODE_ERRAND[opts.mode];
  if (anchor) w[anchor] += 10;

  // 直前と同じ場所は少し避ける（揺らぎ）
  if (opts.last && w[opts.last] != null) w[opts.last] *= 0.35;

  for (const k of ERRAND_KEYS) w[k] = Math.max(0.01, w[k]);
  return w;
}

export function weightedPick(weights, rng = Math.random) {
  const entries = Object.entries(weights).filter(([, v]) => v > 0);
  const total = entries.reduce((s, [, v]) => s + v, 0);
  let r = rng() * total;
  for (const [k, v] of entries) {
    r -= v;
    if (r <= 0) return k;
  }
  return entries.length ? entries[entries.length - 1][0] : null;
}

export function patrolRoute(rng = Math.random) {
  const start = rng() * Math.PI * 2;
  const dir = rng() < 0.5 ? 1 : -1;
  return [0, 1, 2].map((i) => {
    const a = start + dir * i * 1.25;
    return [Math.cos(a) * 3.6, Math.sin(a) * 3.6];
  });
}

// ---------- たまに逆（あわい提案。ごく稀に性質と逆の行動を選ぶ） ----------
export const CONTRARY_RATE = 0.035;
const RHYTHM_FLIP = { morning: 'night', early: 'night', night: 'early', steady: 'steady' };
export function contraryTraits(t) {
  return {
    ...t,
    curiosity: 1 - t.curiosity,
    sociability: 1 - t.sociability,
    diligence: 1 - t.diligence,
    hospitality: 1 - t.hospitality,
    rhythm: RHYTHM_FLIP[t.rhythm] || 'steady',
    likes: [],
  };
}
// 逆の行き先の重み: 好みの場所は外し、性質を反転させて選ぶ（実活動の錨は外す）
export function contraryWeights(t, ctx, opts = {}) {
  const w = errandWeights(contraryTraits(t), ctx, { last: opts.last });
  for (const k of t.likes || []) if (w[k] != null) w[k] = 0;
  w.nap = (ctx?.slot === 'night' && (t.rhythm === 'early' || t.rhythm === 'morning')) ? 0 : w.nap * 0.2;
  w.patrol *= t.likes?.includes('patrol') ? 0 : 1;
  return w;
}

const CONTRARY_DOING = {
  pond: 'じっと水辺を眺めて', mail: '郵便受けをのぞいて', desk: '机に向かって', read: '本棚で本を開いて',
  garden: '庭を虫眼鏡で見て', tea: 'ちゃぶ台でお茶を飲んで', calendar: 'カレンダーを見守って', nap: 'お昼寝して',
  eaves: '軒先でぼんやりして', patrol: '島をぐるぐる歩いて', bench: 'ベンチでのんびり座って',
  campfire: '焚き火の輪に加わって', lamp: '街灯の下でおしゃべりして', sign: '看板をしげしげ眺めて',
  flowerbed: '花壇に水をやって', well: '井戸で水を汲んで',
};
// 日記の一行（「今日は珍しく○○していた」）
export function contraryDiary(name, t, key, slot) {
  const late = slot === 'night' && (t.rhythm === 'early' || t.rhythm === 'morning');
  const doing = CONTRARY_DOING[key] || 'いつもと違うことをして';
  if (late) return `今日は珍しく${name}が夜更かしして、${doing}いた。`;
  return `今日は珍しく${name}が${doing}いた。`;
}
const CONTRARY_SAY = { casual: 'たまにはこういうのも、いいかも', polite: 'たまには、いつもと違うことを' };

function pickSpot(place, rng) {
  if (!place.spots) return null;
  return place.spots[Math.floor(rng() * place.spots.length)];
}

// opts: { mode, last, allowContrary }
export function chooseErrand(t, ctx, opts = {}, rng = Math.random) {
  const contrary = opts.allowContrary !== false && rng() < CONTRARY_RATE;
  const weights = contrary ? contraryWeights(t, ctx, opts) : errandWeights(t, ctx, opts);
  const key = weightedPick(weights, rng) || 'tea';
  const place = PLACES[key];
  const spot = pickSpot(place, rng);
  const route = key === 'patrol' ? patrolRoute(rng) : null;
  const j = place.jitter || 0;
  const pos = spot
    ? [spot[0] + (rng() - 0.5) * j * 2, spot[1] + (rng() - 0.5) * j * 2]
    : route[0];
  const face = spot && spot.length >= 4 ? [spot[2], spot[3]] : null;
  let stay = 5 + rng() * 5;
  if (ERRANDS[key].work) stay *= 0.6 + t.diligence;
  if (key === 'nap') stay = 18 + rng() * 10;
  if (key === 'read' && t.curiosity > 0.75) stay *= 1.3;
  if (key === 'bench' || key === 'campfire') stay *= 1.4;
  if (contrary) stay *= 1.6; // 珍しい行動は少し長めに（観察できるように）
  return {
    key, pos, face, route, gesture: ERRANDS[key].gesture, state: ERRANDS[key].state,
    seat: !!(spot && spot[4] === 1), // ベンチの席（座る）
    stay, label: place.label, contrary,
    contrarySay: contrary ? CONTRARY_SAY[voiceGroup(t.voice)] : '',
  };
}

// ---------- 行動の状態機械（main.js が各フレームで導出し、タイムアウトで自然解消する） ----------
// 状態は「旗」（配達中・点検中・会話中・寝ている…）から一意に決まる。優先順は上から。
export const ACTOR_STATES = {
  sleep: { label: '睡眠', timeout: Infinity },
  deliver: { label: '配達', timeout: 70 },
  inspect: { label: '点検', timeout: 40 },
  host: { label: 'もてなし', timeout: 30 },
  talk: { label: '会話', timeout: 22 },
  walk: { label: '移動', timeout: 40 },
  work: { label: '作業', timeout: 45 },
  rest: { label: '休憩', timeout: 60 },
  idle: { label: '待機', timeout: 14 },
};
// f: { lying, wantsSleep, delivering, inspecting, hosting, talking, walking, errandState, arrived }
export function deriveState(f) {
  if (f.lying || (f.wantsSleep && !f.walking)) return 'sleep';
  if (f.delivering) return 'deliver';
  if (f.inspecting) return 'inspect';
  if (f.hosting) return 'host';
  if (f.talking) return 'talk';
  if (f.walking) return 'walk';
  if (f.arrived && f.errandState && f.errandState !== 'walk') return f.errandState === 'sleep' ? 'sleep' : f.errandState;
  return 'idle';
}

// ---------- 口調 ----------
const POLITE_VOICES = new Set(['awai', 'ohitashi', 'caring']);
export function voiceGroup(voice) { return POLITE_VOICES.has(voice) ? 'polite' : 'casual'; }

// 誰が誰に話すかで呼び方が変わる
export function callName(speaker, listener) {
  if (!listener) return '';
  return voiceGroup(speaker.voice) === 'polite' ? `${listener.name}さん` : listener.name;
}

function flavor(voice, text) {
  if (voice === 'genki' && !/[！!？?♪]$/.test(text)) return `${text}！`;
  if (voice === 'relaxed') return text.replace(/ね$/, 'ねぇ').replace(/よ$/, 'よ〜');
  return text;
}

function resolveLine(table, voice) {
  if (!table) return '';
  return table[voice] ?? table[voiceGroup(voice)] ?? table.any ?? '';
}

function fill(text, vars) {
  return String(text).replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? vars[k] : ''));
}

// 行き先への出発の一言（理由が伝わるように）
const ERRAND_LINES = [
  { key: 'mail', when: (c) => c.unread > 0, lines: { casual: '郵便受け、見てくるね✉️', polite: '郵便受けを見てきますね✉️' } },
  { key: 'tea', when: (c) => c.guests > 0, lines: { casual: 'お客さんにお茶を出そう🍵', polite: 'お客さまにお茶を淹れましょう🍵' } },
  { key: 'eaves', when: (c) => c.weather === 'rain', lines: { casual: '雨だし軒先で雨宿り☔', polite: '雨なので軒先で雨宿りします☔' } },
  { key: 'eaves', when: (c) => c.weather === 'snow', lines: { casual: '雪、軒先から眺めよう❄️', polite: '軒先で雪を眺めます❄️' } },
  { key: 'nap', when: (c) => c.slot === 'night', lines: { casual: 'そろそろうとうと…', polite: 'そろそろ休みますね…💤' } },
  { key: 'read', when: (c) => c.weather === 'rain', lines: { casual: '雨の日は本がはかどるね📖', polite: '雨音を聞きながら本を読みます📖' } },
  { key: 'read', when: (c) => c.slot === 'night', lines: { casual: '夜はちょっと読書📖', polite: '静かな夜は本棚へ📖' } },
  { key: 'pond', when: (c) => c.slot === 'evening', lines: { casual: '池に夕焼けを見に行こう🌇', polite: '池に映る夕焼けを見てきます🌇' } },
  { key: 'pond', when: (c) => c.crabs >= 3, lines: { casual: 'カニさんたち見てこよう🦀', polite: 'カニさんたちの様子を見てきます🦀' } },
  { key: 'patrol', when: (c) => c.slot === 'morning', lines: { casual: '朝の巡回いってきます🌅', polite: '朝のお散歩に行ってきます🌅' } },
  { key: 'garden', when: (c) => c.season === 'spring', lines: { casual: '春の芽を見に行こう🌱', polite: '春の芽吹きを見に行きます🌱' } },
  { key: 'garden', when: () => true, lines: { casual: '庭の様子を見てくる🌱', polite: '庭を少し点検してきます🔍' } },
  { key: 'desk', when: (c) => c.uninspected > 0 || c.pendingProposals > 0, lines: { casual: '机のメモ、見てみよう📋', polite: '机の仮置きメモが気になります📋' } },
  { key: 'calendar', when: () => true, lines: { casual: '予定を見てこよう📅', polite: '今日の予定を見守りますね📅' } },
  { key: 'bench', when: () => true, lines: { casual: 'ベンチでひと休み', polite: 'ベンチで少し座りますね' } },
  { key: 'campfire', when: (c) => c.weather === 'snow' || c.season === 'winter', lines: { casual: '焚き火であったまろう🔥', polite: '焚き火で温まりましょう🔥' } },
  { key: 'campfire', when: () => true, lines: { casual: '焚き火のまわりに行こう🔥', polite: '焚き火のそばへ行きますね🔥' } },
  { key: 'lamp', when: (c) => c.slot === 'night' || c.slot === 'evening', lines: { casual: '街灯がついたね💡', polite: '街灯の下は明るいですね💡' } },
  { key: 'sign', when: () => true, lines: { casual: '看板、なんて書いてあったっけ', polite: '看板をもう一度読んできます' } },
  { key: 'flowerbed', when: () => true, lines: { casual: '花壇に水をあげよう💧', polite: '花壇にお水をあげてきます💧' } },
  { key: 'well', when: () => true, lines: { casual: '井戸で水を汲んでくる', polite: '井戸でお水を汲んできますね' } },
  { key: 'tea', when: () => true, lines: { casual: 'ちょっとお茶にしよう🍵', polite: 'お茶でひと息つきますね🍵', ohitashi: 'お茶を淹れてきますね🍵' } },
];

export function errandLine(errandKey, voice, ctx = {}) {
  const hit = ERRAND_LINES.find((e) => e.key === errandKey && e.when(ctx));
  return hit ? flavor(voice, resolveLine(hit.lines, voice)) : '';
}

// ---------- 掛け合い（2往復） ----------
// 各話題は opener(a) と返し(b)。{L}=相手の呼び名、{wish}=今日の願い、{season}=季節。
export const TOPICS = [
  { id: 'letter', event: 'letter_delivered',
    a: { hotori: '{L}、さっき手紙を届けてきたよ✉️', awai: '{L}、お手紙が届いていましたね✉️', ohitashi: '{L}、お便りが来てましたね✉️', casual: '{L}、手紙が届いてたね✉️', polite: '{L}、お手紙が届いたそうですね✉️' },
    b: { hotori: 'うん、ちゃんと渡せたよ', awai: 'あとで差出人の言葉を読み返します', ohitashi: 'お返事にお茶の話も添えたいですね🍵', casual: 'なんだかうれしいね', polite: '温かいお便りでしたね' } },
  { id: 'reply', event: 'replied',
    a: { hotori: '{L}、お返事も出せたね', awai: '{L}、往復ができると落ち着きますね', ohitashi: '{L}、お返事、手紙箱に置きました', casual: '{L}、お返事が返ってたよ', polite: '{L}、お返事が届いていましたよ' },
    b: { hotori: '行って帰ってくるのがいいよね↩️', awai: '庭の小きのこも喜びそうです🍄', ohitashi: '読んだ方がほっとするといいですね', casual: '往復ってうれしいね', polite: 'やりとりが続くといいですね' } },
  { id: 'garden', event: 'garden_grew',
    a: { hotori: '{L}、庭に新しい芽が出てたよ🌱', awai: '{L}、庭にまた一種類増えました🌱', ohitashi: '{L}、お庭がにぎやかになりましたね🌱', casual: '{L}、庭に芽が出てたよ🌱', polite: '{L}、庭に新しい芽が出ていました🌱' },
    b: { hotori: 'いろんな関わりがあったからかな', awai: '種類の広がりは記録しておきます📖', ohitashi: '眺めながらお茶にしましょう🍵', casual: '見に行かなきゃ！', polite: 'あとで見に行きますね' } },
  { id: 'proposal', event: 'proposal_placed',
    a: { hotori: '{L}、机に新しい改善メモが来たよ📌', awai: '{L}、仮置きのメモ、拝見しますね📌', ohitashi: '{L}、机にメモが置かれてましたよ📌', casual: '{L}、改善メモが増えてたよ📌', polite: '{L}、新しい改善メモがありました📌' },
    b: { hotori: '決めるのは持ち主だから、まずは仮置きで', awai: '虫眼鏡でゆっくり見てみます🔍', ohitashi: 'どんな案か楽しみですね', casual: 'どんな案だろう', polite: '点検が楽しみですね' } },
  { id: 'inspected', event: 'proposal_inspected',
    a: { hotori: '{L}、点検メモありがとう🔍', awai: '{L}、点検メモを添えておきました🔍', ohitashi: '{L}、点検おつかれさまです🍵', casual: '{L}、点検メモついてたよ🔍', polite: '{L}、点検メモが添えられていましたね🔍' },
    b: { hotori: 'あとは持ち主に見てもらおう', awai: '採るかどうかは持ち主にお任せします', ohitashi: 'お茶でひと息ついてくださいね', casual: '丁寧だね', polite: '安心して見られますね' } },
  { id: 'adopted', event: 'proposal_adopted',
    a: { hotori: '{L}、提案が採用されたよ！', awai: '{L}、提案が島に根付きましたね', ohitashi: '{L}、採用のお祝いにお茶を🍵', casual: '{L}、提案が採用されたって！', polite: '{L}、提案が採用されましたね' },
    b: { hotori: '育ちの記録に書いておくね', awai: '庭のノートにも控えておきます📖', ohitashi: 'みんなでお祝いですね🎉', casual: 'やったね！', polite: 'うれしいですね' } },
  { id: 'crab', event: 'crab_added', when: (c) => c.crabs > 0,
    a: { hotori: '{L}、カニがまた増えたね🦀', awai: '{L}、カニさん、いま{crabs}匹ですね🦀', ohitashi: '{L}、カニさんたち、元気ですね🦀', casual: '{L}、カニが横歩きしてる🦀', polite: '{L}、カニさんが増えましたね🦀' },
    b: { hotori: '海と島を行ったり来たりだね', awai: '横歩きの向きにも個性があります🔍', ohitashi: 'みんな迷子にならないといいですね', casual: 'かわいいね', polite: 'にぎやかですね' } },
  { id: 'guest', event: 'guest_arrived', when: (c) => c.guests > 0,
    a: { hotori: '{L}、お客さんが来てるね', awai: '{L}、来訪者がいらしていますね', ohitashi: '{L}、お客さまにお茶をお出ししました🍵', casual: '{L}、この島いいところだね', polite: '{L}、おじゃましています' },
    b: { hotori: 'ゆっくりしていってほしいな', awai: '庭あかりが灯るかもしれません🏮', ohitashi: '湯呑みを一つ多く出しておきますね', casual: 'ゆっくりしていってね', polite: 'ようこそいらっしゃいました' } },
  { id: 'wish_granted', event: 'wish_granted',
    a: { hotori: '{L}、今日の願い、叶ったね✨', awai: '{L}、今日の小さな願いが叶いましたね✨', ohitashi: '{L}、願いが叶ってよかったですね✨', casual: '{L}、願いが叶ったって✨', polite: '{L}、願いが叶ったそうですね✨' },
    b: { hotori: '日記に書いておこう', awai: '庭にも小さな印を残しておきます⭐', ohitashi: 'お祝いのお茶にしましょう🍵', casual: 'よかったね！', polite: 'ほっとしますね' } },
  { id: 'wish', when: (c) => c.wishText && !c.wishGranted,
    a: { hotori: '{L}、今日は「{wish}」なんだって', awai: '{L}、今日の願いは「{wish}」ですね', ohitashi: '{L}、今日は「{wish}」だそうですよ', casual: '{L}、今日の願い知ってる？「{wish}」', polite: '{L}、今日の願いは「{wish}」だそうです' },
    b: { hotori: '叶うといいね、急がなくていいけど', awai: '叶っても叶わなくても、記録はやさしく', ohitashi: 'のんびり待ちましょうね', casual: '叶うといいね', polite: '気長に待ちましょう' } },
  { id: 'rain', when: (c) => c.weather === 'rain',
    a: { hotori: '{L}、今日は雨だね☔', awai: '{L}、雨音が心地いいですね☔', ohitashi: '{L}、雨の日は温かいお茶ですね☔', casual: '{L}、雨降ってるね☔', polite: '{L}、あいにくの雨ですね☔' },
    b: { hotori: '池の波紋がきれいだよ', awai: '本がはかどる日です📖', ohitashi: '軒先でひと休みしましょう', casual: '雨宿りしよう', polite: '軒先で雨宿りしましょう' } },
  { id: 'snow', when: (c) => c.weather === 'snow',
    a: { hotori: '{L}、雪だよ❄️', awai: '{L}、雪が音を吸ってくれますね❄️', ohitashi: '{L}、雪の日はお茶があったかいですね❄️', casual: '{L}、雪だ！❄️', polite: '{L}、雪になりましたね❄️' },
    b: { hotori: '足元、気をつけてね', awai: '静かな時間が好きです', ohitashi: 'ちゃぶ台であったまりましょう🍵', casual: '白くなってきたね', polite: '冷えますね' } },
  { id: 'dusk', when: (c) => c.slot === 'evening',
    a: { hotori: '{L}、夕焼けが池に映ってるよ🌇', awai: '{L}、空の色が変わってきましたね🌇', ohitashi: '{L}、そろそろ夕ごはんの時間ですね🌇', casual: '{L}、夕焼けきれいだね🌇', polite: '{L}、夕焼けがきれいですね🌇' },
    b: { hotori: '一緒に見ようか', awai: 'この時間の色、記録しておきたいです', ohitashi: '今日もおつかれさまでした', casual: 'ずっと見てたいね', polite: '一日が早いですね' } },
  { id: 'night', when: (c) => c.slot === 'night',
    a: { hotori: '{L}、そろそろ眠くなってきたよ…', awai: '{L}、夜は静かで考えがまとまりますね', ohitashi: '{L}、もうおやすみの時間ですよ', casual: '{L}、星が出てるね✨', polite: '{L}、夜になりましたね✨' },
    b: { hotori: 'おやすみ、また明日', awai: 'わたしはもう少し本を読みます📖', ohitashi: '温かくして寝てくださいね', casual: 'おやすみ〜', polite: 'おやすみなさい' } },
  { id: 'morning', when: (c) => c.slot === 'morning',
    a: { hotori: '{L}、おはよう！巡回してきたよ🌅', awai: '{L}、おはようございます…まだ少し眠いです', ohitashi: '{L}、おはようございます。今日の予定は穏やかですよ📅', casual: '{L}、おはよう🌅', polite: '{L}、おはようございます🌅' },
    b: { hotori: 'おはよう、今日もよろしくね', awai: 'おはようございます、ゆっくり起きます', ohitashi: '朝のお茶、淹れておきますね🍵', casual: 'おはよう！', polite: 'おはようございます' } },
  { id: 'season', when: () => true,
    a: { hotori: '{L}、{season}の風だね🍃', awai: '{L}、{season}の庭は表情が違いますね', ohitashi: '{L}、{season}のお茶菓子を用意しました', casual: '{L}、{season}っていいね', polite: '{L}、すっかり{season}ですね' },
    b: { hotori: '島も季節ごとに変わるね', awai: '鉢の花色にも出ています🌸', ohitashi: '季節の移ろいを感じますね', casual: 'ほんとだね', polite: '過ごしやすいですね' } },
  { id: 'tea', when: () => true,
    a: { hotori: '{L}、おつかれさま🍵', awai: '{L}、少し休憩しませんか🍵', ohitashi: '{L}、お茶が入りましたよ🍵', casual: '{L}、ひと息つこう🍵', polite: '{L}、おつかれさまです🍵' },
    b: { hotori: 'ありがとう、ひと息つくね', awai: 'では、ひと口だけ', ohitashi: 'ゆっくりしていってくださいね', casual: 'ありがとう〜', polite: 'ありがとうございます' } },
  { id: 'close', when: (c) => c.bond >= 2,
    a: { hotori: '{L}、いつもありがとうね', awai: '{L}と話すと考えが整います', ohitashi: '{L}、また一緒にお茶しましょうね', casual: '{L}とはよく会うね♪', polite: '{L}、いつもお話ありがとうございます' },
    b: { hotori: 'こちらこそ♪', awai: 'こちらこそ、心強いです', ohitashi: 'いつでもどうぞ♪', casual: 'また話そうね♪', polite: 'こちらこそです♪' } },
];

// 2往復目の締め（次の行き先を言って別れる。仲良しなら少し名残惜しい）
const PARTING = {
  casual: ['じゃあ、{place}に行ってくるね', 'わたしは{place}のほうへ'],
  polite: ['では、{place}へ行ってきますね', 'わたしは{place}のほうへ参ります'],
};
const PARTING_REPLY = {
  0: { casual: 'うん、またね', polite: 'はい、またあとで' },
  1: { casual: 'またあとでね', polite: 'またお話ししましょう' },
  2: { casual: 'またね、待ってる♪', polite: 'またゆっくり♪' },
};

function topicWeight(topic, ctx) {
  if (topic.when && !topic.when(ctx)) return 0;
  if (topic.event) {
    const recent = ctx.recent || [];
    if (!recent.includes(topic.event)) return 0;
    return 6;
  }
  if (topic.id === 'tea' || topic.id === 'season') return 0.8;
  if (topic.id === 'close') return 2.2;
  if (topic.id === 'wish') return 1.4;
  return 1.6;
}

// a, b: { id, name, voice }。ctx は lifeContext。avoid: 直近に使った話題ID。
// 戻り値: { topic, lines: [[0|1, text], ...] }（0=a, 1=b）
export function buildConversation(a, b, ctx, avoid = [], rng = Math.random, opts = {}) {
  const c = { ...ctx, bond: opts.bond || 0 };
  const weights = {};
  for (const topic of TOPICS) {
    const wt = topicWeight(topic, c);
    if (wt > 0 && !avoid.includes(topic.id)) weights[topic.id] = wt;
  }
  if (!Object.keys(weights).length) {
    for (const topic of TOPICS) {
      const wt = topicWeight(topic, c);
      if (wt > 0) weights[topic.id] = wt;
    }
  }
  const id = weightedPick(weights, rng) || 'tea';
  const topic = TOPICS.find((x) => x.id === id);
  const vars = {
    wish: c.wishText || '',
    season: SEASON_LABELS[c.season] || '',
    crabs: c.crabs || 0,
  };
  const line1 = flavor(a.voice, fill(resolveLine(topic.a, a.voice), { ...vars, L: callName(a, b) }));
  const line2 = flavor(b.voice, fill(resolveLine(topic.b, b.voice), { ...vars, L: callName(b, a) }));
  const lines = [[0, line1], [1, line2]];
  if (opts.nextPlace) {
    const pool = PARTING[voiceGroup(a.voice)];
    const p = pool[Math.floor(rng() * pool.length)];
    lines.push([0, flavor(a.voice, fill(p, { place: opts.nextPlace }))]);
    const lvl = Math.min(2, c.bond || 0);
    lines.push([1, flavor(b.voice, PARTING_REPLY[lvl][voiceGroup(b.voice)])]);
  }
  return { topic: id, lines };
}

// ---------- 仲良し（数値は出さず、寄り合いの長さ・隣に座る・♪で見せる） ----------
export function bondLevel(count) {
  const n = Number(count) || 0;
  if (n >= 16) return 3;
  if (n >= 8) return 2;
  if (n >= 3) return 1;
  return 0;
}
export function bondKey(a, b) { return a < b ? `${a}:${b}` : `${b}:${a}`; }

// ---------- 今日の小さな願い（競争なし・罰なし。日付で決まる） ----------
// need.event の出来事が count 回起きると叶う。crabs は状態で判定。
export const WISHES = [
  { id: 'letter', text: '誰かにお手紙を届けたい', by: 'hotori', hint: '手紙箱からだれかにお手紙を出してみて', need: { event: 'letter_delivered', count: 1 } },
  { id: 'reply', text: 'お手紙の往復が見たい', by: 'ohitashi', hint: '住人宛てにお手紙を出すと、お返事が返ってきます', need: { event: 'replied', count: 1 } },
  { id: 'sprout', text: '庭に新しい芽がほしい', by: 'awai', hint: 'いろんな関わり方をすると庭に芽が出ます', need: { event: 'garden_grew', count: 1 } },
  { id: 'guest_tea', text: '来訪者とお茶したい', by: 'ohitashi', hint: 'キャラカードや友達掲示板からだれかを呼ぶと、おひたしがお茶に誘います', need: { event: 'guest_tea', count: 1 } },
  { id: 'crabs3', text: 'カニを3匹見たい', by: 'ohitashi', hint: 'カニ撒き散らしボタンで、カニが増えます', need: { crabs: 3 }, available: (s) => s.crabs < 3 },
  { id: 'chat3', text: 'みんなでたくさんおしゃべりしたい', by: 'hotori', hint: '住人どうしのすれ違いを見守っていてね', need: { event: 'chat', count: 4 } },
  { id: 'diary', text: '日記に一行残してほしい', by: 'hotori', hint: '日記タブから一行どうぞ', need: { event: 'diary_user', count: 1 } },
  { id: 'proposal', text: '新しい改善メモを読んでみたい', by: 'awai', hint: '改善メモ板に提案を置いてみて', need: { event: 'proposal_placed', count: 1 } },
  { id: 'garden_visit', text: '誰かに庭を見に来てほしい', by: 'awai', hint: '島の庭をタップしてみて', need: { event: 'garden_visit', count: 1 } },
  { id: 'rain_read', text: '雨音を聞きながら本を読みたい', by: 'awai', hint: 'あわいが本棚へ行くのを待ってみて', need: { event: 'read', count: 1 }, weather: ['rain'] },
  { id: 'snow_tea', text: '雪を眺めながらお茶したい', by: 'ohitashi', hint: '仲良しがちゃぶ台に並ぶのを待ってみて', need: { event: 'tea_together', count: 1 }, weather: ['snow'] },
  { id: 'spring_garden', text: '春の庭をいっしょに眺めたい', by: 'awai', hint: '島の庭をタップしてみて', need: { event: 'garden_visit', count: 1 }, season: ['spring'] },
  { id: 'pond_cool', text: '池のほとりで一緒に涼みたい', by: 'hotori', hint: '自分のキャラを池のほとりへ歩かせてみて', need: { event: 'pond_visit', count: 1 }, season: ['summer'] },
  { id: 'sunset', text: '夕焼けを誰かと一緒に見たい', by: 'hotori', hint: '夕方に住人どうしが話すのを待ってみて', need: { event: 'chat_evening', count: 1 }, season: ['autumn'] },
  { id: 'warm_tea', text: 'あったかいお茶をふたりで飲みたい', by: 'ohitashi', hint: '仲良しや来訪者がちゃぶ台に並ぶのを待ってみて', need: { event: 'tea_together', count: 1 }, season: ['winter'] },
];

// 日付・季節・天気・ロール時の島の状態で決定的に選ぶ。季節/天気限定の願いがあれば優先候補に入れる。
export function pickWish(date = new Date(), snapshot = {}) {
  const season = seasonOf(date);
  const weather = weatherOf(date);
  const ok = (w) => (!w.season || w.season.includes(season))
    && (!w.weather || w.weather.includes(weather))
    && (!w.available || w.available(snapshot));
  const pool = WISHES.filter(ok);
  const special = pool.filter((w) => w.season || w.weather);
  const h = hashString(`${dateKey(date)}:wish`);
  // 3日に1日くらいは季節・天気の願いになる
  const list = special.length && h % 3 === 0 ? special : pool.filter((w) => !w.season && !w.weather);
  const chosen = (list.length ? list : pool)[(h >>> 3) % (list.length || pool.length)];
  return chosen;
}

export function wishById(id) { return WISHES.find((w) => w.id === id) || null; }

// 出来事で願いが進むか（純粋判定）。戻り値: 新しい progress と叶ったか。
export function advanceWish(wishState, eventType, snapshot = {}) {
  if (!wishState || wishState.granted) return { progress: wishState?.progress || 0, granted: !!wishState?.granted, changed: false };
  const def = wishById(wishState.id);
  if (!def) return { progress: 0, granted: false, changed: false };
  if (def.need.crabs != null) {
    const granted = (snapshot.crabs || 0) >= def.need.crabs;
    return { progress: snapshot.crabs || 0, granted, changed: granted };
  }
  if (def.need.event !== eventType) return { progress: wishState.progress || 0, granted: false, changed: false };
  const progress = (wishState.progress || 0) + 1;
  return { progress, granted: progress >= (def.need.count || 1), changed: true };
}
