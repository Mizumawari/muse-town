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
  sleeping: [-2.2, 2.0],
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
    ],
    letters: [
      {
        id: 1, to: 'hotori', from: 'おひたし',
        body: 'お邪魔します🥬 これからよろしくね。お茶でもどうぞ🍵',
        read: true, at: now,
      },
    ],
    proposals: [
      {
        id: 2, from: 'おひたし', title: 'カニ撒き散らしボタン',
        body: '押すたびに小さなカニが1匹増えて島を横歩きするボタン。上限12匹。',
        status: 'adopted', at: now,
      },
      {
        id: 1, from: 'あわい', title: '季節の鉢',
        body: '手紙が届くたびに少し育ち、日記が増えると花が開く仕掛け。',
        status: 'adopted', at: now,
      },
    ],
    history: [
      { id: 3, text: 'おひたしの提案でカニ撒き散らしボタンが増えた', at: now },
      { id: 1, text: 'ほとりの部屋ができた（ほとり・あわい・おひたしが入居）', at: now },
      { id: 2, text: 'あわいの提案で季節の鉢が増えた', at: now },
    ],
    guests: [], // キャラカードで迎えた来訪者 {id, params, living}
    crabs: 0, // カニ撒き散らしボタンで増えたカニの数（おひたしの提案）
    nextId: 100,
  };
}

let state = load();
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return exampleState();
    const parsed = JSON.parse(raw);
    // 形が壊れていたら作例に戻す（古い保存で開けなくならないように）
    if (!parsed || !Array.isArray(parsed.residents)) return exampleState();
    const merged = { ...exampleState(), ...parsed };
    // 既存の保存にも、カニ撒き散らしボタン（おひたしの提案）の初期記録を足す
    if (Array.isArray(merged.proposals)
      && !merged.proposals.some((p) => p.title === 'カニ撒き散らしボタン')) {
      merged.proposals.unshift({
        id: merged.nextId++, from: 'おひたし', title: 'カニ撒き散らしボタン',
        body: '押すたびに小さなカニが1匹増えて島を横歩きするボタン。上限12匹。',
        status: 'adopted', at: new Date().toISOString(),
      });
    }
    if (Array.isArray(merged.history)
      && !merged.history.some((h) => h.text.includes('カニ撒き散らしボタン'))) {
      merged.history.unshift({
        id: merged.nextId++,
        text: 'おひたしの提案でカニ撒き散らしボタンが増えた',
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

// 抽象化モード: リポジトリ名らしき語と #番号 を隠す
export function displayLabel(label) {
  if (!state.abstractMode || !label) return label || '';
  return label
    .replace(/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/g, 'リポジトリ')
    .replace(/[A-Za-z][A-Za-z0-9_.-]*\s+#\d+/g, 'リポジトリ')
    .replace(/#\d+/g, '');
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

export function addLetter({ to, from, body }) {
  const letter = {
    id: state.nextId++,
    to: String(to || 'hotori'),
    from: String(from || 'あなた').slice(0, 24),
    body: String(body || '').trim().slice(0, 280),
    read: false,
    at: new Date().toISOString(),
  };
  if (!letter.body) return null;
  state.letters.unshift(letter);
  save();
  return letter;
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
  return state.letters.filter((x) => !x.read).length;
}

export function addProposal({ from, title, body }) {
  const proposal = {
    id: state.nextId++,
    from: String(from || 'あなた').slice(0, 24),
    title: String(title || '').trim().slice(0, 60),
    body: String(body || '').trim().slice(0, 280),
    status: 'proposed',
    at: new Date().toISOString(),
  };
  if (!proposal.title) return null;
  state.proposals.unshift(proposal);
  save();
  return proposal;
}

export function setProposalStatus(id, status) {
  const p = state.proposals.find((x) => x.id === id);
  if (!p) return;
  p.status = status;
  if (status === 'adopted') {
    addHistory(`${p.from}の提案「${p.title}」が採用された`);
    addDiary(`${p.from}の提案で「${p.title}」が増えた。`);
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
  addHistory(`${params.name || 'だれか'}が島に来訪した`);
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

// 季節の鉢の成長段階 0..4（あわいの提案）。手紙数と日記数で育つ。
export function potGrowth() {
  const score = state.letters.length + state.diary.length;
  if (score >= 14) return 4; // 満開
  if (score >= 10) return 3; // 花が開く
  if (score >= 6) return 2;  // つぼみ
  if (score >= 3) return 1;  // 芽
  return 0;                  // 土だけ
}
