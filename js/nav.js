// nav.js — 島の配置・歩行可能領域・当たり判定・経路・歩行と譲り合い・向きの補間（v0.4.0）。
// 純粋ロジックのみ（DOM・Three.js・localStorageに依存しない）。main.js は見た目をここの配置に合わせて置く。
// 座標は島の x/z（y は使わない）。回転 rot は Three.js の rotation.y と同じ向き（ローカル +z が正面）。

export const ISLAND_R = 5.2;
export const WALK_R = ISLAND_R - 0.55; // 島の縁（これより外は歩かない）
export const AGENT_R = 0.22; // キャラの当たり半径
export const TALK_DIST = 0.78; // 会話で止まる距離の目安

// ---------- 配置（障害物の形はローカル座標の円 c / 矩形 b） ----------
// shapes: { t:'c', r, ox, oz } / { t:'b', hx, hz, ox, oz }
export const LAYOUT = [
  { id: 'house_hotori', x: -3.2, z: -2.5, rot: 0.5, shapes: [{ t: 'b', hx: 0.95, hz: 0.8 }] },
  { id: 'house_awai', x: -0.4, z: -3.55, rot: 0, shapes: [{ t: 'b', hx: 0.7, hz: 0.55 }] },
  { id: 'house_ohitashi', x: -0.9, z: 3.75, rot: Math.PI, shapes: [{ t: 'b', hx: 0.7, hz: 0.55 }] },
  { id: 'tree1', x: -4.1, z: -2.6, rot: 0, shapes: [{ t: 'c', r: 0.48 }] },
  { id: 'tree2', x: 4.3, z: -2.9, rot: 0, shapes: [{ t: 'c', r: 0.42 }] },
  { id: 'tree3', x: -4.4, z: 1.6, rot: 0, shapes: [{ t: 'c', r: 0.38 }] },
  { id: 'tree4', x: 1.4, z: -4.2, rot: 0, shapes: [{ t: 'c', r: 0.44 }] },
  { id: 'tree5', x: -1.6, z: -4.3, rot: 0, shapes: [{ t: 'c', r: 0.36 }] },
  { id: 'pond', x: 2.9, z: 1.1, rot: 0, shapes: [{ t: 'c', r: 1.22 }] },
  { id: 'mailbox', x: 3.4, z: 2.5, rot: 0, shapes: [{ t: 'c', r: 0.24 }] },
  { id: 'chabudai', x: 0.4, z: 0.9, rot: 0, shapes: [{ t: 'c', r: 0.38 }] },
  { id: 'desk', x: -1.45, z: 1.15, rot: -0.4, shapes: [{ t: 'b', hx: 0.56, hz: 0.31 }] },
  { id: 'shelf', x: -2.9, z: -1.1, rot: 0.9, shapes: [{ t: 'b', hx: 0.5, hz: 0.16 }] },
  { id: 'calendar', x: 2.0, z: -1.5, rot: -0.6, shapes: [{ t: 'c', r: 0.1 }] },
  { id: 'garden', x: 2.9, z: -2.5, rot: 0, shapes: [{ t: 'c', r: 0.95 }] },
  // v0.4.0 追加のオブジェクト
  { id: 'bench_pond', x: 1.85, z: 2.95, rot: Math.atan2(1.05, -1.85), shapes: [{ t: 'b', hx: 0.56, hz: 0.07, oz: -0.17 }] },
  { id: 'campfire', x: 0.3, z: -1.9, rot: 0, shapes: [{ t: 'c', r: 0.32 }] },
  { id: 'bench_fire', x: 0.3, z: -1.05, rot: Math.PI, shapes: [{ t: 'b', hx: 0.56, hz: 0.07, oz: -0.17 }] },
  { id: 'lamp1', x: 1.3, z: 2.35, rot: 0, shapes: [{ t: 'c', r: 0.09 }] },
  { id: 'lamp2', x: -1.8, z: 0.0, rot: 0, shapes: [{ t: 'c', r: 0.09 }] },
  { id: 'lamp3', x: -1.55, z: -2.35, rot: 0, shapes: [{ t: 'c', r: 0.09 }] },
  { id: 'sign', x: 3.95, z: -0.5, rot: -Math.PI / 2, shapes: [{ t: 'b', hx: 0.36, hz: 0.07 }] },
  { id: 'flowerbed', x: 1.45, z: -2.95, rot: 0.35, shapes: [{ t: 'b', hx: 0.55, hz: 0.26 }] },
  { id: 'well', x: -3.7, z: 0.05, rot: 0, shapes: [{ t: 'c', r: 0.38 }] },
  { id: 'shed', x: -4.2, z: -1.0, rot: 1.3, shapes: [{ t: 'b', hx: 0.42, hz: 0.36 }] },
  { id: 'laundry', x: 0.8, z: 3.575, rot: -0.245, shapes: [{ t: 'b', hx: 0.56, hz: 0.07 }] },
];
export const LAYOUT_BY_ID = Object.fromEntries(LAYOUT.map((o) => [o.id, o]));

// ローカル→ワールド（Three.js の rotation.y と同じ）
export function localToWorld(obj, lx, lz) {
  const c = Math.cos(obj.rot), s = Math.sin(obj.rot);
  return [obj.x + lx * c + lz * s, obj.z - lx * s + lz * c];
}
function worldToLocal(obj, x, z) {
  const dx = x - obj.x, dz = z - obj.z;
  const c = Math.cos(obj.rot), s = Math.sin(obj.rot);
  return [dx * c - dz * s, dx * s + dz * c];
}

// 点が障害物（半径 pad で膨らませた形）に入っているか。入っていれば押し出しベクトルを返す
function penetration(obj, shape, x, z, pad) {
  const [lx0, lz0] = worldToLocal(obj, x, z);
  const lx = lx0 - (shape.ox || 0), lz = lz0 - (shape.oz || 0);
  if (shape.t === 'c') {
    const d = Math.hypot(lx, lz);
    const R = shape.r + pad;
    if (d >= R) return null;
    const nx = d > 1e-6 ? lx / d : 1, nz = d > 1e-6 ? lz / d : 0;
    return { lx: nx * (R - d), lz: nz * (R - d) };
  }
  // 角の丸い矩形（矩形を pad だけ膨らませる）
  const qx = Math.abs(lx) - shape.hx, qz = Math.abs(lz) - shape.hz;
  if (qx > 0 && qz > 0) {
    const d = Math.hypot(qx, qz);
    if (d >= pad) return null;
    const k = (pad - d) / d;
    return { lx: Math.sign(lx) * qx * k, lz: Math.sign(lz) * qz * k };
  }
  if (qx >= pad || qz >= pad) return null;
  // 内側または辺の近く: 近い辺の外側へ
  if (pad - qx < pad - qz) return { lx: Math.sign(lx || 1) * (pad - qx), lz: 0 };
  return { lx: 0, lz: Math.sign(lz || 1) * (pad - qz) };
}

export function insideIsland(x, z, margin = 0) { return Math.hypot(x, z) <= WALK_R - margin; }

// 歩ける点か（島の内側で、どの障害物にも入っていない）
export function isWalkable(x, z, pad = AGENT_R) {
  if (!insideIsland(x, z)) return false;
  for (const obj of LAYOUT) {
    for (const sh of obj.shapes) if (penetration(obj, sh, x, z, pad)) return false;
  }
  return true;
}

// 障害物と島の縁から押し戻す（数回反復して角でも抜ける）。接線方向の移動は残るので「滑り」になる
export function resolvePoint(x, z, pad = AGENT_R) {
  for (let iter = 0; iter < 4; iter++) {
    let moved = false;
    for (const obj of LAYOUT) {
      for (const sh of obj.shapes) {
        const p = penetration(obj, sh, x, z, pad);
        if (!p) continue;
        const c = Math.cos(obj.rot), s = Math.sin(obj.rot);
        x += p.lx * c + p.lz * s + (p.lx * c + p.lz * s) * 0.01;
        z += -p.lx * s + p.lz * c + (-p.lx * s + p.lz * c) * 0.01;
        moved = true;
      }
    }
    const d = Math.hypot(x, z);
    if (d > WALK_R) { x *= WALK_R / d; z *= WALK_R / d; moved = true; }
    if (!moved) break;
  }
  return [x, z];
}

// ---------- 歩行格子（静的な障害物から1回だけ作る） ----------
const CELL = 0.15;
const N = Math.ceil((ISLAND_R * 2) / CELL);
const ORIGIN = -ISLAND_R;
let grid = null; // Uint8Array 1=歩ける
let comp = null; // 連結成分ラベル
function cellCenter(i, j) { return [ORIGIN + (i + 0.5) * CELL, ORIGIN + (j + 0.5) * CELL]; }
function cellOf(x, z) {
  return [Math.max(0, Math.min(N - 1, Math.floor((x - ORIGIN) / CELL))), Math.max(0, Math.min(N - 1, Math.floor((z - ORIGIN) / CELL)))];
}
function buildGrid() {
  grid = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const [x, z] = cellCenter(i, j);
    grid[j * N + i] = isWalkable(x, z, AGENT_R + 0.02) ? 1 : 0;
  }
  comp = new Int32Array(N * N).fill(-1);
  let label = 0;
  const stack = [];
  for (let k = 0; k < N * N; k++) {
    if (!grid[k] || comp[k] >= 0) continue;
    comp[k] = label;
    stack.push(k);
    while (stack.length) {
      const c = stack.pop();
      const ci = c % N, cj = (c - ci) / N;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = ci + di, nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
        const nk = nj * N + ni;
        if (grid[nk] && comp[nk] < 0) { comp[nk] = label; stack.push(nk); }
      }
    }
    label++;
  }
}
function ensureGrid() { if (!grid) buildGrid(); }

// いちばん近い歩けるセル（同じ連結成分 wantComp に限定できる）
function nearestCell(x, z, wantComp = -1) {
  ensureGrid();
  const [ci, cj] = cellOf(x, z);
  for (let rad = 0; rad < N; rad++) {
    let best = -1, bestD = Infinity;
    for (let dj = -rad; dj <= rad; dj++) for (let di = -rad; di <= rad; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== rad) continue;
      const i = ci + di, j = cj + dj;
      if (i < 0 || j < 0 || i >= N || j >= N) continue;
      const k = j * N + i;
      if (!grid[k] || (wantComp >= 0 && comp[k] !== wantComp)) continue;
      const [cx, cz] = cellCenter(i, j);
      const d = Math.hypot(cx - x, cz - z);
      if (d < bestD) { bestD = d; best = k; }
    }
    if (best >= 0) return best;
  }
  return -1;
}

// 歩ける最寄りの点（目的地が障害物の中でも詰まらない）
export function nearestWalkable(x, z) {
  if (isWalkable(x, z)) return [x, z];
  const [rx, rz] = resolvePoint(x, z);
  if (isWalkable(rx, rz)) return [rx, rz];
  const k = nearestCell(x, z);
  if (k < 0) return [0, 0];
  return cellCenter(k % N, Math.floor(k / N));
}

// 線分が歩ける領域だけを通るか
export function lineClear(ax, az, bx, bz, pad = AGENT_R) {
  const d = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(1, Math.ceil(d / 0.06));
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    if (!isWalkable(ax + (bx - ax) * t, az + (bz - az) * t, pad)) return false;
  }
  return true;
}

// 格子 A*（8近傍・角の擦り抜けなし）→ 見通しで間引き。戻り値: { path:[[x,z]...], reached }
// reached=false は目的地へ行けず、いちばん近い到達可能な点で止まる経路。
export function findPath(sx, sz, gx, gz) {
  ensureGrid();
  const [ax, az] = nearestWalkable(sx, sz);
  const startK = nearestCell(ax, az);
  if (startK < 0) return { path: [], reached: false };
  const c0 = comp[startK];
  let goal = [gx, gz];
  let reached = isWalkable(gx, gz);
  let goalK;
  if (reached) {
    goalK = nearestCell(gx, gz, c0);
    const [gi, gj] = cellOf(gx, gz);
    if (comp[gj * N + gi] !== c0 && grid[gj * N + gi]) reached = false;
  } else {
    goalK = nearestCell(gx, gz, c0);
  }
  if (!reached) {
    const near = nearestWalkable(gx, gz);
    const [ni, nj] = cellOf(near[0], near[1]);
    const nk = nj * N + ni;
    if (grid[nk] && comp[nk] === c0 && isWalkable(near[0], near[1])) {
      goal = near; goalK = nk;
    } else {
      goal = cellCenter(goalK % N, Math.floor(goalK / N));
    }
    // 近くまで寄れれば「着いた」扱い（猶予）
    reached = Math.hypot(goal[0] - gx, goal[1] - gz) < 0.45;
  }
  if (lineClear(ax, az, goal[0], goal[1])) return { path: [goal], reached };

  // A*
  const g = new Float32Array(N * N).fill(Infinity);
  const came = new Int32Array(N * N).fill(-1);
  const closed = new Uint8Array(N * N);
  const heap = [];
  const gi = goalK % N, gj = Math.floor(goalK / N);
  const h = (k) => { const i = k % N, j = (k - i) / N; const dx = Math.abs(i - gi), dz = Math.abs(j - gj); return (Math.max(dx, dz) + 0.4142 * Math.min(dx, dz)) * CELL; };
  const push = (k, f) => {
    heap.push([f, k]);
    let n = heap.length - 1;
    while (n > 0) { const p = (n - 1) >> 1; if (heap[p][0] <= heap[n][0]) break; [heap[p], heap[n]] = [heap[n], heap[p]]; n = p; }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let n = 0;
      for (;;) {
        const l = n * 2 + 1, r = l + 1;
        let m = n;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === n) break;
        [heap[m], heap[n]] = [heap[n], heap[m]]; n = m;
      }
    }
    return top;
  };
  g[startK] = 0;
  push(startK, h(startK));
  let found = false;
  while (heap.length) {
    const [, k] = pop();
    if (closed[k]) continue;
    closed[k] = 1;
    if (k === goalK) { found = true; break; }
    const i = k % N, j = (k - i) / N;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
      const nk = nj * N + ni;
      if (!grid[nk] || closed[nk]) continue;
      if (di && dj && (!grid[j * N + ni] || !grid[nj * N + i])) continue;
      const ng = g[k] + (di && dj ? 1.4142 : 1) * CELL;
      if (ng < g[nk]) { g[nk] = ng; came[nk] = k; push(nk, ng + h(nk)); }
    }
  }
  if (!found) return { path: [goal], reached: false };
  const cells = [];
  for (let k = goalK; k >= 0 && k !== startK; k = came[k]) cells.push(cellCenter(k % N, Math.floor(k / N)));
  cells.reverse();
  cells[cells.length - 1] = goal;
  // 見通しで間引く（紐を引くように）
  const out = [];
  let cur = [ax, az];
  let idx = 0;
  while (idx < cells.length) {
    let far = idx;
    for (let t = cells.length - 1; t > idx; t--) {
      if (lineClear(cur[0], cur[1], cells[t][0], cells[t][1], AGENT_R - 0.02)) { far = t; break; }
    }
    out.push(cells[far]);
    cur = cells[far];
    idx = far + 1;
  }
  return { path: out, reached };
}

// ---------- 向きの補間（急回転しない） ----------
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
export const TURN_RATE = 5.0; // rad/s 上限
export function turnToward(cur, target, dt, rate = TURN_RATE) {
  const diff = wrapAngle(target - cur);
  const eased = diff * Math.min(1, dt * 6);
  const cap = rate * dt;
  return cur + Math.max(-cap, Math.min(cap, eased));
}
export function headingTo(fromX, fromZ, toX, toZ) { return Math.atan2(toX - fromX, toZ - fromZ); }

// ---------- 歩く人（walker）と譲り合い ----------
export function makeWalker(id, x, z) {
  return {
    id, x, z, path: [], goal: null, reached: true, speed: 0.6, priority: 0,
    moving: false, dirX: 0, dirZ: 1, waitT: 0, stuckT: 0, stuckRef: Infinity, stuckCount: 0,
    walkT: 0, budget: 20, status: 'idle', stationary: true,
  };
}

// 目的地を決めて経路を引く。歩行の予算時間（タイムアウト）も経路長から決める
export function setGoal(w, gx, gz) {
  const r = findPath(w.x, w.z, gx, gz);
  w.path = r.path.slice();
  w.goal = [gx, gz];
  w.reached = r.reached;
  w.status = w.path.length ? 'walking' : 'arrived';
  w.walkT = 0;
  w.stuckT = 0; w.stuckRef = Infinity; w.stuckCount = 0; w.waitT = 0;
  let len = 0, px = w.x, pz = w.z;
  for (const [x, z] of w.path) { len += Math.hypot(x - px, z - pz); px = x; pz = z; }
  w.budget = len / Math.max(0.2, w.speed) * 1.8 + 5;
  return w;
}
export function clearGoal(w) { w.path = []; w.goal = null; w.status = 'idle'; w.moving = false; }

const ARRIVE_EPS = 0.1;

// 1フレーム歩く。others は他の walker（x,z,moving,dirX,dirZ,priority）。
// 前方に人がいれば減速・待機し、正面衝突なら優先度の低い方が脇へ一歩ずれる。
// 戻り値: 'walking' | 'arrived' | 'gaveup' | 'idle'
export function stepWalker(w, others, dt) {
  w.moving = false;
  if (!w.path.length) { w.stationary = true; return w.status === 'walking' ? (w.status = 'arrived') : 'idle'; }
  w.walkT += dt;
  let [tx, tz] = w.path[0];
  let dx = tx - w.x, dz = tz - w.z;
  let dist = Math.hypot(dx, dz);
  if (dist < ARRIVE_EPS) {
    w.path.shift();
    if (!w.path.length) { w.status = 'arrived'; w.stationary = true; return 'arrived'; }
    [tx, tz] = w.path[0];
    dx = tx - w.x; dz = tz - w.z; dist = Math.hypot(dx, dz);
  }
  const ux = dx / dist, uz = dz / dist;
  let speedK = 1;
  let sideX = 0, sideZ = 0;
  for (const o of others) {
    if (o === w) continue;
    const ox = o.x - w.x, oz = o.z - w.z;
    const od = Math.hypot(ox, oz);
    if (od > 1.0 || od < 1e-6) continue;
    const ahead = (ox * ux + oz * uz) / od; // 1=真正面
    if (ahead < 0.35) continue;
    const lateral = ox * -uz + oz * ux; // >0 なら相手は左手側
    const gap = od - AGENT_R * 2;
    const headOn = o.moving && (o.dirX * -ox + o.dirZ * -oz) / od > 0.5;
    const iYield = (w.priority < o.priority) || (w.priority === o.priority && String(w.id) < String(o.id));
    if (headOn) {
      // 正面衝突: 両者とも少し右へ寄る。譲る側は減速もする
      const k = Math.max(0, 1 - gap / 0.55);
      sideX += uz * k; sideZ += -ux * k;
      if (iYield) speedK = Math.min(speedK, 0.45);
    } else if (o.moving) {
      // 横切る相手: 優先度が低い方が待つ
      if (iYield && gap < 0.35) speedK = Math.min(speedK, 0.05);
      else speedK = Math.min(speedK, 0.6);
    } else {
      // 立ち止まっている相手: 減速して脇をすり抜ける
      const k = Math.max(0, 1 - gap / 0.6);
      const sgn = lateral > 0 ? -1 : 1; // 相手と反対側へ
      sideX += -uz * sgn * k * 1.1; sideZ += ux * sgn * k * 1.1;
      speedK = Math.min(speedK, gap < 0.12 ? 0.3 : 0.7);
      // 相手が経路の終点を塞いでいるなら、手前で止まって着いた扱いにする
      if (w.path.length === 1 && Math.hypot(tx - o.x, tz - o.z) < AGENT_R * 2 && od < 0.75) {
        w.path = []; w.status = 'arrived'; w.stationary = true; return 'arrived';
      }
    }
  }
  if (speedK < 0.1) w.waitT += dt; else w.waitT = 0;
  if (w.waitT > 1.4) { speedK = 0.5; sideX += uz; sideZ += -ux; } // 待ちすぎたら右へずれて進む
  let mx = ux + sideX, mz = uz + sideZ;
  const ml = Math.hypot(mx, mz) || 1;
  mx /= ml; mz /= ml;
  const step = Math.min(dist, w.speed * speedK * dt);
  const [nx, nz] = resolvePoint(w.x + mx * step, w.z + mz * step);
  const moved = Math.hypot(nx - w.x, nz - w.z);
  if (moved > 1e-5) { w.dirX = (nx - w.x) / moved; w.dirZ = (nz - w.z) / moved; }
  w.x = nx; w.z = nz;
  w.moving = moved > w.speed * dt * 0.08;
  w.stationary = false;
  // 詰まり検知: 1.5秒ごとに目標までの距離が縮んだかを見る
  w.stuckT += dt;
  if (w.stuckT >= 1.5) {
    const now = Math.hypot(tx - w.x, tz - w.z);
    if (now > w.stuckRef - 0.08) w.stuckCount += 1; else w.stuckCount = 0;
    w.stuckRef = now; w.stuckT = 0;
    if (w.stuckCount === 2) {
      // 引き直す（他の人を避けた位置から）
      const goal = w.goal;
      if (goal) { const keepBudget = w.budget, keepT = w.walkT; setGoal(w, goal[0], goal[1]); w.budget = keepBudget; w.walkT = keepT; w.stuckCount = 2; }
    } else if (w.stuckCount >= 4) {
      w.path = []; w.status = 'gaveup'; w.stationary = true; return 'gaveup';
    }
  }
  if (w.walkT > w.budget) { w.path = []; w.status = 'gaveup'; w.stationary = true; return 'gaveup'; }
  return 'walking';
}

// 重なりの解消（全員の位置を少しずつ離す）。fixed(w)=true の人（寝ている・座っている）は動かさない
export function separate(walkers, fixed = () => false) {
  const minD = AGENT_R * 2;
  for (let i = 0; i < walkers.length; i++) {
    for (let j = i + 1; j < walkers.length; j++) {
      const a = walkers[i], b = walkers[j];
      let dx = b.x - a.x, dz = b.z - a.z;
      let d = Math.hypot(dx, dz);
      if (d >= minD) continue;
      if (d < 1e-4) { dx = 1; dz = 0; d = 1e-4; }
      const fa = fixed(a), fb = fixed(b);
      if (fa && fb) continue;
      const push = minD - d;
      const ux = dx / d, uz = dz / d;
      const ka = fa ? 0 : fb ? 1 : 0.5;
      const kb = fb ? 0 : fa ? 1 : 0.5;
      [a.x, a.z] = resolvePoint(a.x - ux * push * ka, a.z - uz * push * ka);
      [b.x, b.z] = resolvePoint(b.x + ux * push * kb, b.z + uz * push * kb);
    }
  }
}

// ---------- 行き先の立ち位置（障害物の外、向く先つき） ----------
// [x, z, faceX, faceZ]
function frontSpot(id, lx, lz, faceLx = 0, faceLz = 0) {
  const o = LAYOUT_BY_ID[id];
  const [x, z] = localToWorld(o, lx, lz);
  const [fx, fz] = localToWorld(o, faceLx, faceLz);
  return [x, z, fx, fz];
}
function ringSpot(id, r, a) {
  const o = LAYOUT_BY_ID[id];
  return [o.x + Math.cos(a) * r, o.z + Math.sin(a) * r, o.x, o.z];
}
function seatSpot(id, lx) {
  // ベンチ: 背もたれの前に座って正面を向く
  const o = LAYOUT_BY_ID[id];
  const [x, z] = localToWorld(o, lx, 0.14);
  const [fx, fz] = localToWorld(o, lx, 1.2);
  return [x, z, fx, fz, 1]; // 5番目=座る席
}

const pondO = LAYOUT_BY_ID.pond;
export const PLACE_SPOTS = {
  mail: [[2.85, 2.72, 3.4, 2.5]],
  pond: [ringSpot('pond', 1.55, Math.PI - 0.15), ringSpot('pond', 1.55, -1.55), ringSpot('pond', 1.55, 1.9)],
  desk: [frontSpot('desk', -0.25, -0.62, -0.25, 0), frontSpot('desk', 0.3, -0.62, 0.3, 0)],
  read: [frontSpot('shelf', 0, 0.58), frontSpot('shelf', 0.3, 0.6, 0.2, 0)],
  garden: [ringSpot('garden', 1.22, 1.85), ringSpot('garden', 1.22, 2.8)],
  tea: [ringSpot('chabudai', 0.8, -Math.PI / 2), ringSpot('chabudai', 0.8, 0.43), ringSpot('chabudai', 0.8, 2.64), ringSpot('chabudai', 0.8, 1.49)],
  calendar: [frontSpot('calendar', 0, 0.55)],
  nap: [[-2.2, 2.25, -1.6, 2.5]],
  eaves: [frontSpot('house_hotori', 0.75, 1.1, 0.75, 3), frontSpot('house_hotori', 0.35, 1.14, 0.35, 3)],
  patrol: null,
  bench: [seatSpot('bench_pond', -0.26), seatSpot('bench_pond', 0.26), seatSpot('bench_fire', -0.26), seatSpot('bench_fire', 0.26)],
  campfire: [ringSpot('campfire', 0.85, -0.3), ringSpot('campfire', 0.85, Math.PI + 0.3), ringSpot('campfire', 0.85, -1.2), ringSpot('campfire', 0.85, -2.0),
    seatSpot('bench_fire', -0.26), seatSpot('bench_fire', 0.26)],
  lamp: [ringSpot('lamp1', 0.42, Math.PI), ringSpot('lamp1', 0.42, 0), ringSpot('lamp2', 0.42, 0.3), ringSpot('lamp2', 0.42, Math.PI + 0.3), ringSpot('lamp3', 0.42, 0.6)],
  sign: [frontSpot('sign', 0, 0.62), frontSpot('sign', 0.3, 0.66, 0.15, 0)],
  flowerbed: [frontSpot('flowerbed', 0, 0.62), frontSpot('flowerbed', -0.3, -0.6, -0.3, 0)],
  well: [ringSpot('well', 0.7, -0.05), ringSpot('well', 0.7, 0.7)],
};
export { pondO as POND_OBJ };

// 立ち位置をすべて歩ける点に寄せておく（配置を変えても詰まらない）
for (const key of Object.keys(PLACE_SPOTS)) {
  const list = PLACE_SPOTS[key];
  if (!list) continue;
  for (const s of list) {
    if (!isWalkable(s[0], s[1])) {
      const [x, z] = nearestWalkable(s[0], s[1]);
      s[0] = x; s[1] = z;
    }
  }
}
