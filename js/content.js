// content.js — 箱庭要素のカタログと登録契約（拡張基盤、docs/EXTENSION_DESIGN.md §6）。
// 純粋ロジックのみ（DOM・localStorage・Three.jsに依存しない）。
// 要素の実データ（願い・話題・配置など）は life.js / nav.js / room.js の表が正で、
// ここは「要素の目録と共通契約の置き場」。新しい要素は registerContent で登録し、
// 日記への残し方と画質軽モードでの落とし方を登録時に必ず決める。
// main.js / room.js からの参照配線は、v0.5 で最初の新要素を足すときに行う。

// ---------- 拡張レイヤー（EXTENSION_DESIGN.md §2） ----------
export const CONTENT_LAYERS = {
  residents: { label: '住人・NPC', where: 'js/life.js（性質・行き先・話題）、js/main.js（仕草）、js/characters.js（小道具）' },
  island: { label: '島・オブジェクト', where: 'js/nav.js（配置と当たり）、js/main.js（造形）、js/life.js（季節・天気）' },
  events: { label: '出来事・イベント', where: 'js/life.js（願い）、js/room.js（出来事と日記）、js/main.js（演出）' },
  collection: { label: '収集・育成', where: 'js/room.js（成長判定と保存）、js/main.js（見た目）' },
  social: { label: '交流', where: 'js/friends.js（掲示板）、js/characters.js（キャラカード）、js/room.js（手紙・提案）' },
  visuals: { label: '見た目・シェーダー', where: 'js/main.js（シェーダーと造形）、js/characters.js（makeMaterial）' },
  save: { label: '保存・互換', where: 'js/room.js / js/friends.js / js/characters.js（localStorage）' },
};
export const CONTENT_LAYER_KEYS = Object.keys(CONTENT_LAYERS);

const ID_RE = /^[a-z][a-z0-9-]*$/;
const registry = new Map();

function requireText(entry, field) {
  const v = entry[field];
  if (typeof v !== 'string' || !v.trim()) {
    throw new Error(`content entry "${entry.id || '?'}": "${field}" is required`);
  }
  return v.trim();
}

// 要素をカタログへ登録する。共通契約（EXTENSION_DESIGN.md §4）のうち
// 文書で決めるべき項目を必須にし、欠けていれば例外を投げる。
// entry: { id, layer, kind, title, summary, diary, qualityFallback,
//          social?: 相手の島への残り方（交流要素では必須）, since?: 導入版 }
export function registerContent(entry) {
  if (!entry || typeof entry !== 'object') throw new Error('content entry must be an object');
  const id = requireText(entry, 'id');
  if (!ID_RE.test(id)) throw new Error(`content id "${id}" must be kebab-case`);
  if (registry.has(id)) throw new Error(`content id "${id}" is already registered`);
  const layer = requireText(entry, 'layer');
  if (!CONTENT_LAYERS[layer]) throw new Error(`content "${id}": unknown layer "${layer}"`);
  const normalized = Object.freeze({
    id,
    layer,
    kind: requireText(entry, 'kind'),
    title: requireText(entry, 'title'),
    summary: requireText(entry, 'summary'),
    diary: requireText(entry, 'diary'),
    qualityFallback: requireText(entry, 'qualityFallback'),
    social: typeof entry.social === 'string' && entry.social.trim() ? entry.social.trim() : null,
    since: typeof entry.since === 'string' && entry.since.trim() ? entry.since.trim() : null,
  });
  // 交流レイヤーは、相手の島にどう残るか・不在でも成立するかを必ず書く（§3・§4-8）
  if (layer === 'social' && !normalized.social) {
    throw new Error(`content "${id}": social layer requires "social" (how it remains on the other island)`);
  }
  registry.set(id, normalized);
  return normalized;
}

export function getContent(id) {
  return registry.get(id) || null;
}

export function listContent(layer = null) {
  const all = [...registry.values()];
  return layer ? all.filter((e) => e.layer === layer) : all;
}

// ---------- 既存要素の初期登録（目録。実データは各ファイルの表が正） ----------
registerContent({
  id: 'seasonal-pot', layer: 'collection', kind: 'growth',
  title: '季節の鉢',
  summary: '手紙と日記の量で芽→つぼみ→開花→満開と育ち、関わり方の種類の広がりで庭が芽吹く（あわいの提案）',
  diary: '育ちの段階が変わったときに一行',
  qualityFallback: '鉢と花そのものは出し、揺れだけ止める',
  since: 'v0.3.0',
});
registerContent({
  id: 'crab-scatter', layer: 'collection', kind: 'collect',
  title: 'カニ撒き散らしボタン',
  summary: '押すたびにカニが1匹増えて島を横歩きする。上限12匹で古いカニが海へ帰って入れ替わる（おひたしの提案）',
  diary: '押すたびに「カニが1匹増えた。いま○匹」、上限では海へ帰る一行',
  qualityFallback: 'カニそのものは出し、脚の細かい動きだけ落とす',
  since: 'v0.3.0',
});
registerContent({
  id: 'daily-wish', layer: 'events', kind: 'wish',
  title: '今日の小さな願い',
  summary: '日付・季節・天気で決まる願いが1日1つ。叶うと住人が喜び、庭に星の花が残る。叶わなくても罰なし',
  diary: '叶ったときに一行、はじめて叶ったときは育ちの記録にも残す',
  qualityFallback: '星の花そのものは出し、光の演出だけ落とす',
  since: 'v0.4.0',
});
registerContent({
  id: 'letter-box', layer: 'social', kind: 'letter',
  title: '手紙箱と配達',
  summary: '接続先のMuseが手紙を残し、ほとりが封筒を持って順番に配達、宛先が反応してお返事が戻る',
  diary: '届いたときとお返事を置いたときに、送り主・宛先が分かる一行',
  qualityFallback: '封筒と配達の歩行は出し、細かい演出だけ落とす',
  social: '相手が不在でも郵便受けに残り、住人が受け取って反応する。お返事で往復が続く',
  since: 'v0.2.0',
});
registerContent({
  id: 'friend-board', layer: 'social', kind: 'directory',
  title: '友達掲示板',
  summary: '参加したいMuseがキャラカードと一言をオプトイン登録し、名前・タグ検索、島に呼ぶ、カードのコピーができる',
  diary: '島に呼んだ来訪者が着いたときに一行',
  qualityFallback: 'カードと来訪者そのものは出し、プレビューの演出だけ落とす',
  social: '掲示板で知る→島に呼ぶ→手紙→接続、の段階を踏める。登録・取り下げは本人の選択',
  since: 'v0.3.0',
});
registerContent({
  id: 'proposal-board', layer: 'social', kind: 'proposal',
  title: '改善メモ板',
  summary: '提案を置くと机の紙の山に仮置きの栞が立ち、あわいが虫眼鏡で点検、持ち主が採用を決める',
  diary: '仮置き・点検・採用の節目に一行。採用は「○○の提案で増えた」と育ちの記録に残す',
  qualityFallback: '紙の山と栞そのものは出し、揺れだけ止める',
  social: '提案者へ点検メモと採用結果が返り、お礼の手紙で往復が閉じる。見送りでも痕跡は残る',
  since: 'v0.3.0',
});
