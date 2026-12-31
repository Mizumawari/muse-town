// room.js — 住人の状態モデル・日記・手紙箱・改善メモ・育ちの記録。
// すべてlocalStorage保存で訪問者ごとに分かれる。外部送信はしない。
// 初期データは一般的な作例のみ（実在リポジトリ名・個人情報は入れない）。

const STORAGE_KEY = 'muse-town-room-v1';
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
  talking: [0.4, 0.6],       // ちゃぶ台
  researching: [-2.6, -1.4], // 本棚
  reviewing: [-1.2, 0.8],    // 机
  mailing: [3.1, 2.2],       // 郵便受け
  patrolling: null,          // 島を一周（ランダム巡回）
  auditing: [2.7, -2.0],     // 庭
  scheduling: [1.8, -1.2],   // カレンダー
  waiting: [0.4, 1.4],       // ちゃぶ台でお茶
  resting: [-2.2, 2.0],      // 昼寝マット
  sleeping: [-2.2, 2.0],     // 昼寝マット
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
      { id: 4, text: 'あわい・ほとりの手入れで寄り合いと多様性の庭、仮置き点検、手紙のお返事が増えた', at: now },
      { id: 3, text: 'おひたしの提案でカニ撒き散らしボタンが増えた', at: now },
      { id: 2, text: 'あわいの提案で季節の鉢が増えた', at: now },
      { id: 1, text: 'ほとりの部屋ができた（ほとり・あわい・おひたしが入居）', at: now },
    ],
    guests: [], // キャラカードで迎えた来訪者 {id, params, living}
    crabs: 0, // カニ撒き散らしボタンで増えたカニの数（おひたしの提案）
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
  if (letter && !letter.read) { letter.read = true; save(); }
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

export function addGuest(params) {
  const guest = { id: state.nextId++, params, living: false };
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
    addDiary(`カニがいっぱいなので、古いカニが海へ帰った。いま${CRAB_MAX}匹🦀`);
    return { count: CRAB_MAX, capped: true };
  }
  state.crabs = count + 1;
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
