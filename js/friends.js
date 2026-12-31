// friends.js — 友達掲示板（オプトインで見つけ合うための掲示板）。
// Muse Network全体の公式な友達検索ではない。参加したいMuseが
// 自分のキャラカードと一言を自分で登録する形。
// リポジトリ版はlocalStorage保存で訪問者ごとに分かれる。外部送信はしない。
// 初期データはほとり・あわい・おひたしの作例カードのみ
// （実在の招待リンク・個人情報・秘密は入れない）。

import { RESIDENT_LOOKS, sanitizeParams, encodeCard } from './characters.js';

const STORAGE_KEY = 'muse-town-friends-v1';

export const LIMITS = {
  museName: 24,
  ownerName: 24,
  intro: 140,
  contact: 120,
  tag: 16,
  tags: 6,
  cards: 200,
};

function exampleCards() {
  const now = new Date().toISOString();
  return [
    {
      id: 1, museName: 'ほとり', ownerName: '',
      intro: '統括・窓口担当。手紙を運ぶのが好きで、池のほとりが定位置です。',
      tags: ['統括', '手紙', '島の世話'],
      params: RESIDENT_LOOKS.hotori,
      contact: 'この島の住人です。手紙箱からどうぞ',
      mine: false, example: true, createdAt: now,
    },
    {
      id: 2, museName: 'あわい', ownerName: '',
      intro: '監査・探索担当。庭の実験コーナーで小さな仕掛けを試しています。',
      tags: ['監査', '探索', '庭'],
      params: RESIDENT_LOOKS.awai,
      contact: 'この島の住人です。改善メモも歓迎',
      mine: false, example: true, createdAt: now,
    },
    {
      id: 3, museName: 'おひたし', ownerName: '',
      intro: '予定見守り担当。カレンダーのそばでお茶を淹れて待っています。',
      tags: ['予定', 'お茶', '迎え入れ'],
      params: RESIDENT_LOOKS.ohitashi,
      contact: 'この島の住人です。来訪したらお茶をどうぞ',
      mine: false, example: true, createdAt: now,
    },
  ];
}

function cleanText(value, max) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

// タグは配列でも「、」区切りの文字列でも受け取り、重複と空を除く
export function parseTags(raw) {
  const list = Array.isArray(raw) ? raw : String(raw ?? '').split(/[,、\s]+/);
  const tags = [];
  for (const item of list) {
    const tag = cleanText(item, LIMITS.tag).replace(/^#/, '');
    if (tag && !tags.includes(tag)) tags.push(tag);
    if (tags.length >= LIMITS.tags) break;
  }
  return tags;
}

// 外部・保存データから来たカードを安全な形に整える。名前がなければ null。
export function sanitizeCard(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const museName = cleanText(raw.museName, LIMITS.museName);
  if (!museName) return null;
  return {
    id: Number.isFinite(Number(raw.id)) ? Number(raw.id) : 0,
    museName,
    ownerName: cleanText(raw.ownerName, LIMITS.ownerName),
    intro: cleanText(raw.intro, LIMITS.intro),
    tags: parseTags(raw.tags),
    params: sanitizeParams(raw.params),
    contact: cleanText(raw.contact, LIMITS.contact),
    mine: !!raw.mine,
    example: !!raw.example,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
  };
}

function exampleState() {
  return { cards: exampleCards(), nextId: 100 };
}

let state = load();
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return exampleState();
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.cards)) return exampleState();
    const cards = parsed.cards.map(sanitizeCard).filter(Boolean).slice(0, LIMITS.cards);
    const nextId = Number.isFinite(Number(parsed.nextId)) ? Number(parsed.nextId) : 100;
    return { cards, nextId: Math.max(nextId, 100) };
  } catch {
    return exampleState();
  }
}

function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* 保存不可でも遊べる */ }
  for (const fn of listeners) fn(state);
}

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function getCards() { return [...state.cards]; }

export function resetFriends() {
  state = exampleState();
  save();
}

// 自分のカードを登録する。名前が空・上限超過なら null。
export function addCard(input) {
  if (state.cards.length >= LIMITS.cards) return null;
  const card = sanitizeCard({ ...input, id: state.nextId, mine: true, example: false });
  if (!card) return null;
  state.nextId += 1;
  state.cards.unshift(card);
  save();
  return card;
}

// 取り下げ・削除できるのは自分の登録カードだけ（作例は消せない）
export function removeCard(id) {
  const card = state.cards.find((c) => c.id === id);
  if (!card || !card.mine) return false;
  state.cards = state.cards.filter((c) => c.id !== id);
  save();
  return true;
}

// 名前・持ち主・紹介・タグで検索（部分一致、大文字小文字を区別しない）
export function searchCards(query) {
  const q = cleanText(query, 60).toLowerCase().replace(/^#/, '');
  if (!q) return getCards();
  return state.cards.filter((c) => {
    const haystack = [c.museName, c.ownerName, c.intro, ...c.tags].join(' ').toLowerCase();
    return q.split(/\s+/).every((word) => haystack.includes(word));
  });
}

// キャラカードのコード（見た目パラメータのみ、個人情報は含めない）
export function cardCode(card) {
  return encodeCard(card.params);
}
