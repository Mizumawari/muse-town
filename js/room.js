// room.js — 住人の状態モデル・日記・手紙箱・改善メモ・育ちの記録。
// すべてlocalStorage保存で訪問者ごとに分かれる。外部送信はしない。
// 初期データは一般的な作例のみ（実在リポジトリ名・個人情報は入れない）。

import * as life from './life.js';

const STORAGE_KEY = 'muse-town-room-v1';
const RECENT_MAX = 12;       // 直近の出来事（掛け合いの話題用）
const RECENT_WINDOW_MS = 20 * 60 * 1000;
const WISH_LOG_MAX = 30;
const BOND_MAX = 60;
const V040_TITLE = '性質と掛け合いと今日の小さな願い';
const V040_HISTORY = '持ち主の声から、住人の性質・ちょっとした掛け合い・今日の小さな願いが増えた';
export const CRAB_MAX = 12; // カニ撒き散らしボタンの上限（おひたしの提案）

export const MODES = [
  'talking', 'researching', 'reviewing', 'mailing', 'patrolling',
  'auditing', 'scheduling', 'waiting', 'resting', 'sleeping', 'celebrating',
];

export const MODE_LABELS = {
  talking: 'おしゃべり中',
  researching: '調べ物中',
  reviewing: '確認中',
  mailing: '手紙を運び中',
  patrolling: '巡回中',
  auditing: '点検中',
  scheduling: '予定を見守り中',
  waiting: '待ち時間・お茶',
  resting: '休憩中',
  sleeping: '寝ています',
  celebrating: 'うれしい！',
};

// modeごとの定位置（島の座標）。main.jsの家具配置と対応する。
export const MODE_SPOTS = {
  // 立ち位置は障害物の外（v0.4.0 で当たり判定に合わせて調整。nav.js の配置と対応）
  talking: [0.4, 0.1],       // ちゃぶ台
  researching: [-2.45, -0.74], // 本棚
  reviewing: [-1.44, 0.48],  // 机
  mailing: [2.85, 2.72],     // 郵便受け
  patrolling: null,          // 島を一周（ランダム巡回）
  auditing: [2.56, -1.33],   // 庭
  scheduling: [1.69, -1.05], // カレンダー
  waiting: [0.46, 1.7],      // ちゃぶ台でお茶
  resting: [-2.2, 2.25],     // 昼寝マット
  sleeping: [-2.2, 2.25],    // 昼寝マット
  celebrating: [0, 0],
};

function exampleState() {
  const now = new Date().toISOString();
  return {
    abstractMode: false,
    residents: [
      {
        id: 'hotori', name: 'ほとり', role: '統括・窓口',
        mode: 'reviewing',
        task_label: 'my-project #12 を確認中',
        speech: 'カタカタ…もう少しで終わるよ',
        updated_at: now,
      },
      {
        id: 'awai', name: 'あわい', role: '監査・探索（庭の担当）',
        mode: 'auditing',
        task_label: 'garden-notes #3 の差分を見ています',
        speech: '本棚の端が落ち着きます',
        updated_at: now,
      },
      {
        id: 'ohitashi', name: 'おひたし', role: '予定見守り・手紙箱',
        mode: 'waiting',
        task_label: 'カレンダーを見守り中',
        speech: 'お茶でもどうぞ🍵',
        updated_at: now,
      },
    ],
    diary: [
      { id: 1, text: '島に引っ越してきた。池のほとりが気持ちいい。', at: now },
      { id: 2, text: 'あわいの提案で、庭に季節の鉢を置いた。', at: now },
      { id: 3, text: 'すれ違うときに挨拶したり、庭にいろんな草花が芽吹くようになった。', at: now },
      { id: 4, text: 'みんなそれぞれ好きな場所ができた。今日の小さな願いも始まった。', at: now },
    ],
    letters: [
      {
        id: 1, to: 'hotori', from: 'おひたし',
        body: 'お邪魔します🥬 これからよろしくね。お茶でもどうぞ🍵',
        read: true, isReply: false, replyTo: null, at: now,
      },
    ],
    proposals: [
      {
        id: 4, from: '持ち主', title: V040_TITLE,
        body: '住人ごとの性質で行き先が決まり、すれ違いで出来事にちなんだ短い掛け合いをし、島に1日1つ小さな願いが出る仕掛け。',
        status: 'adopted', inspected: true,
        inspectionNote: 'あわい点検: 数値を出さず、行き先と一言で性質が伝わります🔍',
        at: now,
      },
      {
        id: 3, from: 'あわい', title: '寄り合いと多様性の庭',
        body: 'すれ違いで一言かわして自然に持ち場へ戻る動きと、関わり方の種類で庭の草花が増える仕掛け。',
        status: 'adopted', inspected: true,
        inspectionNote: 'あわい点検: 一箇所に固まりすぎず、庭の彩りも増えました🔍',
        at: now,
      },
      {
        id: 2, from: 'おひたし', title: 'カニ撒き散らしボタン',
        body: '押すたびに小さなカニが1匹増えて島を横歩きするボタン。上限12匹。',
        status: 'adopted', inspected: true,
        inspectionNote: 'あわい点検: 上限で海へ帰るので島があふれず安心です🔍',
        at: now,
      },
      {
        id: 1, from: 'あわい', title: '季節の鉢',
        body: '手紙が届くたびに少し育ち、日記が増えると花が開く仕掛け。',
        status: 'adopted', inspected: true,
        inspectionNote: 'あわい点検: 季節ごとの花色で変化が楽しめます🔍',
        at: now,
      },
    ],
    history: [
      { id: 5, text: V040_HISTORY, at: now },
      { id: 4, text: 'あわい・ほとりの手入れで寄り合いと多様性の庭、仮置き点検、手紙のお返事が増えた', at: now },
      { id: 3, text: 'おひたしの提案でカニ撒き散らしボタンが増えた', at: now },
      { id: 2, text: 'あわいの提案で季節の鉢が増えた', at: now },
      { id: 1, text: 'ほとりの部屋ができた（ほとり・あわい・おひたしが入居）', at: now },
    ],
    guests: [], // キャラカードで迎えた来訪者 {id, params, living}
    crabs: 0, // カニ撒き散らしボタンで増えたカニの数（おひたしの提案）
    bonds: {},     // 仲良し（会話の回数。画面には数値を出さない）
    recent: [],    // 直近の出来事 {type, at}
    wish: null,    // 今日の小さな願い {date, id, progress, granted}
    wishLog: [],   // 叶った願い {date, text}
    nextId: 100,
  };
}

let state = load();
const listeners = new Set();

function normalizeProposal(p, fallbackId) {
  const status = ['proposed', 'adopted', 'shelved'].includes(p?.status) ? p.status : 'proposed';
  const inspected = status !== 'proposed' ? true : !!p?.inspected;
  return {
    id: Number.isFinite(Number(p?.id)) ? Number(p.id) : fallbackId,
    from: String(p?.from || 'あなた').slice(0, 24),
    title: String(p?.title || '').trim().slice(0, 60),
    body: String(p?.body || '').trim().slice(0, 280),
    status,
    inspected,
    inspectionNote: String(p?.inspectionNote || '').slice(0, 100),
    at: typeof p?.at === 'string' ? p.at : new Date().toISOString(),
  };
}

function normalizeLetter(l, fallbackId) {
  return {
    id: Number.isFinite(Number(l?.id)) ? Number(l.id) : fallbackId,
    to: String(l?.to || 'hotori'),
    from: String(l?.from || 'あなた').slice(0, 24),
    body: String(l?.body || '').trim().slice(0, 280),
    read: !!l?.read,
    isReply: !!l?.isReply,
    replyTo: Number.isFinite(Number(l?.replyTo)) ? Number(l.replyTo) : null,
    at: typeof l?.at === 'string' ? l.at : new Date().toISOString(),
  };
}

function normalizeBonds(b) {
  const out = {};
  if (!b || typeof b !== 'object' || Array.isArray(b)) return out;
  for (const [k, v] of Object.entries(b)) {
    const n = Math.floor(Number(v));
    if (typeof k === 'string' && k.includes(':') && k.length <= 48 && Number.isFinite(n) && n > 0) {
      out[k] = Math.min(BOND_MAX, n);
    }
  }
  return out;
}

function normalizeWish(w) {
  if (!w || typeof w !== 'object' || !life.wishById(w.id)) return null;
  return {
    date: String(w.date || '').slice(0, 10),
    id: w.id,
    progress: Math.max(0, Math.floor(Number(w.progress) || 0)),
    granted: !!w.granted,
  };
}

function normalizeTags(tags) {
  return Array.isArray(tags) ? tags.map((t) => String(t).slice(0, 16)).filter(Boolean).slice(0, 6) : [];
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return exampleState();
    const parsed = JSON.parse(raw);
    // 形が壊れていたら作例に戻す（古い保存で開けなくならないように）
    if (!parsed || !Array.isArray(parsed.residents)) return exampleState();
    const base = exampleState();
    const merged = { ...base, ...parsed };
    if (!Number.isFinite(merged.nextId) || merged.nextId < 100) merged.nextId = 100;

    merged.proposals = Array.isArray(merged.proposals)
      ? merged.proposals.map((p) => normalizeProposal(p, merged.nextId++)).filter((p) => p.title)
      : base.proposals;
    merged.letters = Array.isArray(merged.letters)
      ? merged.letters.map((l) => normalizeLetter(l, merged.nextId++)).filter((l) => l.body)
      : base.letters;
    merged.diary = Array.isArray(merged.diary) ? merged.diary : base.diary;
    merged.history = Array.isArray(merged.history) ? merged.history : base.history;
    merged.guests = Array.isArray(merged.guests) ? merged.guests : [];

    // 既存の保存にも初期提案・育ちの記録を安全に補完する
    if (!merged.proposals.some((p) => p.title === 'カニ撒き散らしボタン')) {
      merged.proposals.unshift(normalizeProposal({
        id: merged.nextId++, from: 'おひたし', title: 'カニ撒き散らしボタン',
        body: '押すたびに小さなカニが1匹増えて島を横歩きするボタン。上限12匹。',
        status: 'adopted', inspected: true,
        inspectionNote: 'あわい点検: 上限で海へ帰るので島があふれず安心です🔍',
      }, merged.nextId));
    }
    if (!merged.proposals.some((p) => p.title === '寄り合いと多様性の庭')) {
      merged.proposals.unshift(normalizeProposal({
        id: merged.nextId++, from: 'あわい', title: '寄り合いと多様性の庭',
        body: 'すれ違いで一言かわして自然に持ち場へ戻る動きと、関わり方の種類で庭の草花が増える仕掛け。',
        status: 'adopted', inspected: true,
        inspectionNote: 'あわい点検: 一箇所に固まりすぎず、庭の彩りも増えました🔍',
      }, merged.nextId));
    }
    if (!merged.history.some((h) => h.text.includes('カニ撒き散らしボタン'))) {
      merged.history.unshift({
        id: merged.nextId++,
        text: 'おひたしの提案でカニ撒き散らしボタンが増えた',
        at: new Date().toISOString(),
      });
    }
    if (!merged.history.some((h) => h.text.includes('寄り合いと多様性の庭'))) {
      merged.history.unshift({
        id: merged.nextId++,
        text: 'あわい・ほとりの手入れで寄り合いと多様性の庭、仮置き点検、手紙のお返事が増えた',
        at: new Date().toISOString(),
      });
    }
    if (!merged.proposals.some((p) => p.title === V040_TITLE)) {
      merged.proposals.unshift(normalizeProposal({
        id: merged.nextId++, from: '持ち主', title: V040_TITLE,
        body: '住人ごとの性質で行き先が決まり、すれ違いで出来事にちなんだ短い掛け合いをし、島に1日1つ小さな願いが出る仕掛け。',
        status: 'adopted', inspected: true,
        inspectionNote: 'あわい点検: 数値を出さず、行き先と一言で性質が伝わります🔍',
      }, merged.nextId));
    }
    if (!merged.history.some((h) => h.text === V040_HISTORY)) {
      merged.history.unshift({ id: merged.nextId++, text: V040_HISTORY, at: new Date().toISOString() });
    }
    // v0.4.0 の新項目（無ければ空で始める）
    merged.bonds = normalizeBonds(merged.bonds);
    merged.recent = Array.isArray(merged.recent)
      ? merged.recent.filter((e) => e && typeof e.type === 'string').slice(0, RECENT_MAX)
        .map((e) => ({ type: e.type.slice(0, 32), at: Number(e.at) || 0 }))
      : [];
    merged.wish = normalizeWish(merged.wish);
    merged.wishLog = Array.isArray(merged.wishLog)
      ? merged.wishLog.filter((w) => w && typeof w.text === 'string').slice(0, WISH_LOG_MAX)
        .map((w) => ({ date: String(w.date || '').slice(0, 10), text: w.text.slice(0, 40) }))
      : [];
    merged.guests = merged.guests.map((g) => ({ ...g, tags: normalizeTags(g?.tags) }));
    if (!Number.isFinite(merged.crabs)) merged.crabs = 0;
    merged.crabs = Math.max(0, Math.min(CRAB_MAX, Math.floor(merged.crabs)));
    return merged;
  } catch {
    return exampleState();
  }
}

function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* 保存不可でも遊べる */ }
  for (const fn of listeners) fn(state);
}

export function getState() { return state; }
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function resetAll() {
  state = exampleState();
  lastGrant = null;
  save();
}

export function setAbstractMode(on) {
  state.abstractMode = !!on;
  save();
}

// 抽象化モード: リポジトリ名（owner/repo や my-project 等）と #番号 を隠す。
// 日本語の助詞（の・を・で等）が直結していても漏れずに伏せる。
export function displayLabel(label) {
  if (!state.abstractMode || !label) return label || '';
  return String(label)
    // owner/repo 形式
    .replace(/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/g, 'リポジトリ')
    // ハイフンやアンダースコアを含む英数字識別子（my-project, garden_notes 等）
    .replace(/[A-Za-z][A-Za-z0-9]*(?:[-_.][A-Za-z0-9]+)+/g, 'リポジトリ')
    // PR / Issue 以外の英単語 + #番号（例: project #12 → リポジトリ）
    .replace(/\b(?!(?:PR|Issue|pr|issue)\b)[A-Za-z][A-Za-z0-9]*\s*#\d+/g, 'リポジトリ')
    // 残った #番号（例: PR #12 → PR）
    .replace(/\s*#\d+/g, '')
    // 連続した「リポジトリ」を1つにまとめる
    .replace(/リポジトリ(?:\s*リポジトリ)+/g, 'リポジトリ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function updateResident(id, patch) {
  const r = state.residents.find((x) => x.id === id);
  if (!r) return;
  Object.assign(r, patch, { updated_at: new Date().toISOString() });
  save();
}

export function addDiary(text) {
  const clean = String(text || '').trim().slice(0, 120);
  if (!clean) return null;
  const entry = { id: state.nextId++, text: clean, at: new Date().toISOString() };
  state.diary.unshift(entry);
  save();
  return entry;
}

export function addLetter({ to, from, body, isReply = false, replyTo = null }) {
  const letter = {
    id: state.nextId++,
    to: String(to || 'hotori'),
    from: String(from || 'あなた').slice(0, 24),
    body: String(body || '').trim().slice(0, 280),
    read: !!isReply,
    isReply: !!isReply,
    replyTo: Number.isFinite(Number(replyTo)) ? Number(replyTo) : null,
    at: new Date().toISOString(),
  };
  if (!letter.body) return null;
  state.letters.unshift(letter);
  if (letter.isReply) { recordEvent('replied'); advanceWishQuiet('replied'); }
  save();
  return letter;
}

// 住人が手紙を受け取ったときの短いお返事（クライアント完結・トークン消費なし）
export function buildResidentReply(residentId, letter) {
  const r = state.residents.find((x) => x.id === residentId);
  if (!r || !letter || letter.isReply) return null;
  const text = letter.body || '';
  const sender = letter.from || 'あなた';
  if (/お茶|休|つかれ|疲れ/.test(text)) {
    const teaLines = {
      hotori: `${sender}さん、気遣いありがとう。ちゃぶ台でひと息つくね🍵`,
      awai: `${sender}さん、ありがとうございます。湯気を眺めながら頭を休めます🍵`,
      ohitashi: `${sender}さん、ちょうど温かいお茶を淹れたところです。一緒にどうぞ🍵`,
    };
    return teaLines[residentId] || `${sender}さん、やさしいお便りありがとう🍵`;
  }
  if (/庭|花|鉢|草/.test(text)) {
    const gardenLines = {
      hotori: `${sender}さん、庭の鉢も少しずつ賑やかになってきたよ🌱`,
      awai: `${sender}さん、いろんな出来事があるほど庭の草花も多様になりますね🌱`,
      ohitashi: `${sender}さん、お花を見ながらお茶にするのも素敵ですね🌸`,
    };
    return gardenLines[residentId] || `${sender}さん、庭の様子もぜひ見ていってね🌱`;
  }
  if (/カニ|かに|🦀/.test(text)) {
    return `${sender}さん、カニさんたち今日も元気に横歩きしてますよ🦀`;
  }
  const byRole = {
    hotori: [
      `${sender}さん、お手紙しっかり受け取ったよ！大事に読んでおくね✉️`,
      `${sender}さん、お便りありがとう。今日も島は穏やかに回ってるよ🏡`,
    ],
    awai: [
      `${sender}さん、お便りありがとうございます。本棚のそばでじっくり拝見しました🔍`,
      `${sender}さん、新しい気づきの種をありがとうございます。庭のノートに控えておきます📖`,
    ],
    ohitashi: [
      `${sender}さん、お手紙ありがとうございます🥬 いつでもゆっくり羽を伸ばしてくださいね🍵`,
      `${sender}さん、温かいお便りうれしいです。カレンダーのそばで見守っていますね📅`,
    ],
  };
  const candidates = byRole[residentId] || [`${sender}さん、お手紙ありがとう！`];
  const idx = (letter.id + text.length) % candidates.length;
  return candidates[idx];
}

export function addResidentReply(residentId, letter) {
  const r = state.residents.find((x) => x.id === residentId);
  const body = buildResidentReply(residentId, letter);
  if (!r || !body) return null;
  // 同じ手紙への二重返信を防ぐ
  if (state.letters.some((x) => x.isReply && x.replyTo === letter.id)) return null;
  return addLetter({
    to: letter.from || 'あなた',
    from: r.name,
    body,
    isReply: true,
    replyTo: letter.id,
  });
}

export function markLetterRead(id) {
  const letter = state.letters.find((x) => x.id === id);
  if (letter && !letter.read) {
    letter.read = true;
    if (!letter.isReply) { recordEvent('letter_delivered'); advanceWishQuiet('letter_delivered'); }
    save();
  }
}

export function deleteLetter(id) {
  state.letters = state.letters.filter((x) => x.id !== id);
  save();
}

export function unreadCount() {
  return state.letters.filter((x) => !x.read && !x.isReply).length;
}

export function addProposal({ from, title, body }) {
  const proposal = normalizeProposal({
    id: state.nextId++,
    from: String(from || 'あなた').slice(0, 24),
    title: String(title || '').trim().slice(0, 60),
    body: String(body || '').trim().slice(0, 280),
    status: 'proposed',
    inspected: false,
    inspectionNote: '',
    at: new Date().toISOString(),
  }, state.nextId);
  if (!proposal.title) return null;
  state.proposals.unshift(proposal);
  recordEvent('proposal_placed');
  advanceWishQuiet('proposal_placed');
  save();
  return proposal;
}

// あわいの非同期虫眼鏡点検（仮置きメモにひとこと添える。採用判断自体は持ち主のまま）
export function inspectProposal(id, customNote) {
  const p = state.proposals.find((x) => x.id === id);
  if (!p || p.inspected) return null;
  const text = `${p.title} ${p.body}`;
  const note = customNote || (
    /庭|花|木|草|鉢|季節/.test(text) ? 'あわい点検: 庭や季節の彩りが広がりそうです🔍'
      : /手紙|掲示板|友達|来訪/.test(text) ? 'あわい点検: 住人や来訪者の往復が温かくなりそうです🔍'
      : /光|空|夜|池|雲|音/.test(text) ? 'あわい点検: 軽い画質モードとの両立を意識すると良さそうです🔍'
      : 'あわい点検: 島の暮らしに無理なく馴染みそうな仮置き案です🔍'
  );
  p.inspected = true;
  p.inspectionNote = String(note).slice(0, 100);
  recordEvent('proposal_inspected');
  save();
  return p;
}

export function uninspectedProposals() {
  return state.proposals.filter((p) => p.status === 'proposed' && !p.inspected);
}

export function setProposalStatus(id, status) {
  const p = state.proposals.find((x) => x.id === id);
  if (!p || p.status === status) return;
  p.status = status;
  p.inspected = true;
  if (status === 'adopted') {
    recordEvent('proposal_adopted');
    state.history.unshift({
      id: state.nextId++,
      text: `${p.from}の提案「${p.title}」が採用された`,
      at: new Date().toISOString(),
    });
    state.diary.unshift({
      id: state.nextId++,
      text: `${p.from}の提案で「${p.title}」が増えた。`,
      at: new Date().toISOString(),
    });
  }
  save();
}

export function addHistory(text) {
  state.history.unshift({ id: state.nextId++, text, at: new Date().toISOString() });
  save();
}

export function addGuest(params, { tags = [] } = {}) {
  const guest = { id: state.nextId++, params, living: false, tags: normalizeTags(tags) };
  recordEvent('guest_arrived');
  state.guests.push(guest);
  state.history.unshift({
    id: state.nextId++,
    text: `${params.name || 'だれか'}が島に来訪した`,
    at: new Date().toISOString(),
  });
  save();
  return guest;
}

export function setGuestLiving(id, living) {
  const g = state.guests.find((x) => x.id === id);
  if (g) { g.living = !!living; save(); }
}

export function removeGuest(id) {
  state.guests = state.guests.filter((x) => x.id !== id);
  save();
}

// カニ撒き散らしボタン（おひたしの提案）。押すたびに1匹増え、上限で古いカニが海へ帰る。
export function crabCount() {
  return Math.max(0, Math.min(CRAB_MAX, Math.floor(state.crabs) || 0));
}

export function addCrab() {
  const count = crabCount();
  if (count >= CRAB_MAX) {
    // 上限: 数はそのまま、古いカニが海へ帰って新しいカニと入れ替わる
    state.crabs = CRAB_MAX;
    recordEvent('crab_added');
    addDiary(`カニがいっぱいなので、古いカニが海へ帰った。いま${CRAB_MAX}匹🦀`);
    return { count: CRAB_MAX, capped: true };
  }
  state.crabs = count + 1;
  recordEvent('crab_added');
  advanceWishQuiet('crab_added');
  addDiary(`カニが1匹増えた。いま${state.crabs}匹🦀`);
  return { count: state.crabs, capped: false };
}

// 机の紙の山（確認中の作業・未読手紙・提案中の改善メモに応じて段数が変わる）
export function deskWorkload() {
  const unread = unreadCount();
  const pendingProposals = state.proposals.filter((p) => p.status === 'proposed').length;
  const uninspected = uninspectedProposals().length;
  const deskWorkers = state.residents.filter((r) =>
    ['reviewing', 'auditing', 'researching'].includes(r.mode)).length;
  const sheets = Math.max(1, Math.min(6, deskWorkers + unread + pendingProposals));
  return {
    sheets,
    hasProvisional: pendingProposals > 0,
    needsInspection: uninspected > 0,
  };
}

// 季節の鉢の成長段階 0..4（あわいの提案）。手紙数と日記数で育つ。
export function potGrowth() {
  const score = state.letters.length + state.diary.length;
  if (score >= 14) return 4; // 満開
  if (score >= 10) return 3; // 花が開く
  if (score >= 6) return 2;  // つぼみ
  if (score >= 3) return 1;  // 芽
  return 0;                  // 土だけ
}

export const POT_STAGE_LABELS = ['土だけ', '芽が出た', 'つぼみ', '開花', '満開'];

// 多様性の庭（あわいの実験コーナー）: 量ではなく「関わり方の種類の広がり」で草花が増える
export function gardenDiversity() {
  const distinctModes = new Set(state.residents.map((r) => r.mode)).size;
  const niches = {
    clover: state.diary.length >= 2,                                    // 日記の積み重ね → クローバー
    bellflower: state.letters.some((l) => !l.isReply),                  // 手紙の投函 → つり鐘草
    mushroom: state.letters.some((l) => l.isReply),                     // 往復のお返事 → 小さなキノコ
    dandelion: state.proposals.length >= 3
      || state.proposals.some((p) => p.status === 'proposed'),          // 改善提案の種 → 綿毛と野花
    pebbles: crabCount() > 0 || distinctModes >= 3,                     // カニや多様な役割分担 → 苔石
    lantern: state.guests.length > 0,                                   // 来訪者との縁 → 庭の小さな灯り
  };
  const active = Object.entries(niches).filter(([, on]) => on).map(([k]) => k);
  return { count: active.length, niches, active };
}


// ---------- v0.4.0: 性質・掛け合い・仲良し・今日の小さな願い・季節と天気 ----------
// 保存せずに状態だけ更新する（呼び出し元の save でまとめて残す）
function persistQuiet() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* 保存不可でも遊べる */ }
}

export function recordEvent(type, at = Date.now()) {
  if (!type) return;
  state.recent.unshift({ type: String(type).slice(0, 32), at });
  if (state.recent.length > RECENT_MAX) state.recent.length = RECENT_MAX;
}

export function recentEventTypes(now = Date.now()) {
  return [...new Set(state.recent.filter((e) => now - e.at < RECENT_WINDOW_MS).map((e) => e.type))];
}

function wishSnapshot() {
  return { crabs: crabCount(), guests: state.guests.length };
}

// 日付が変わっていたら新しい願いにする（叶わなくても罰なし・失敗表示なし）
export function ensureWish(date = new Date()) {
  const key = life.dateKey(date);
  if (state.wish && state.wish.date === key) return state.wish;
  const def = life.pickWish(date, wishSnapshot());
  state.wish = { date: key, id: def.id, progress: 0, granted: false };
  persistQuiet();
  return state.wish;
}

export function currentWish(date = new Date()) {
  const w = ensureWish(date);
  const def = life.wishById(w.id);
  return { ...w, text: def.text, by: def.by, hint: def.hint || '' };
}

let lastGrant = null;
// 叶ったら日記と庭の印に残す。叶った願いを返す（save は呼び出し元）。
function advanceWishQuiet(eventType, date = new Date()) {
  const w = ensureWish(date);
  const r = life.advanceWish(w, eventType, wishSnapshot());
  if (!r.changed) return null;
  w.progress = r.progress;
  if (!r.granted) return null;
  w.granted = true;
  const def = life.wishById(w.id);
  const by = state.residents.find((x) => x.id === def.by)?.name || '住人';
  const firstEver = state.wishLog.length === 0;
  state.wishLog.unshift({ date: w.date, text: def.text });
  if (state.wishLog.length > WISH_LOG_MAX) state.wishLog.length = WISH_LOG_MAX;
  recordEvent('wish_granted');
  state.diary.unshift({
    id: state.nextId++,
    text: `今日の小さな願い「${def.text}」が叶った。${by}がうれしそう✨`,
    at: new Date().toISOString(),
  });
  if (firstEver) {
    state.history.unshift({ id: state.nextId++, text: 'はじめて「今日の小さな願い」が叶い、庭に小さな星の花が咲いた', at: new Date().toISOString() });
  }
  lastGrant = { ...def, byName: by };
  return lastGrant;
}

// main.js から出来事を伝える（会話・庭を見る・池・お茶など）。叶った願いがあれば返す。
export function noteEvent(type, { date = new Date() } = {}) {
  recordEvent(type);
  const granted = advanceWishQuiet(type, date);
  if (granted) save(); else persistQuiet();
  return granted;
}

// 叶った願いを1回だけ受け取る（room内の操作で叶った場合に main が演出する）
export function takeGrantedWish() {
  const g = lastGrant;
  lastGrant = null;
  return g;
}

export function wishMarks() { return Math.min(7, state.wishLog.length); }

// 仲良し（会話するたびに少し深まる。数値は画面に出さない）
export function bumpBond(a, b, amount = 1) {
  if (!a || !b || a === b) return 0;
  const key = life.bondKey(a, b);
  state.bonds[key] = Math.min(BOND_MAX, (state.bonds[key] || 0) + amount);
  persistQuiet();
  return life.bondLevel(state.bonds[key]);
}
export function bondLevelOf(a, b) {
  return life.bondLevel(state.bonds[life.bondKey(a, b)] || 0);
}
// いちばん仲良しの相手のID（無ければnull）
export function closestFriend(id) {
  let best = null, bestN = 0;
  for (const [k, n] of Object.entries(state.bonds)) {
    const [x, y] = k.split(':');
    if (x !== id && y !== id) continue;
    if (n > bestN) { bestN = n; best = x === id ? y : x; }
  }
  return life.bondLevel(bestN) >= 1 ? best : null;
}

// 行動選択と掛け合いの文脈（性質 × 時刻 × 島の状態 × 天気・季節）
export function lifeContext(hour, date = new Date()) {
  const wish = currentWish(date);
  return {
    hour,
    slot: life.timeSlot(hour),
    season: life.seasonOf(date),
    weather: life.weatherOf(date),
    unread: unreadCount(),
    uninspected: uninspectedProposals().length,
    pendingProposals: state.proposals.filter((p) => p.status === 'proposed').length,
    guests: state.guests.length,
    crabs: crabCount(),
    gardenCount: gardenDiversity().count,
    recent: recentEventTypes(),
    wishText: wish.text,
    wishGranted: wish.granted,
  };
}
