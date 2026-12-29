// Nhận dạng phiếu: tìm ô định vị, nắn phẳng, đo độ đậm từng ô tròn. Chạy hoàn toàn trên máy.
import { bubbles, CORNERS, MIDS, ORIENT, TYPE } from './sheet.js';

export function toGray(img) {
  const { data, width: w, height: h } = img, g = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
  return { g, w, h };
}
function shrink(G, max) {
  const k = Math.max(1, Math.max(G.w, G.h) / max); if (k === 1) return { ...G, k };
  const w = Math.floor(G.w / k), h = Math.floor(G.h / k), g = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * k), y1 = Math.max(y0 + 1, Math.floor((y + 1) * k));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * k), x1 = Math.max(x0 + 1, Math.floor((x + 1) * k)); let s = 0, c = 0;
      for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) { s += G.g[v * G.w + u]; c++; }
      g[y * w + x] = s / c;
    }
  }
  return { g, w, h, k };
}

export function homography(src, dst) {
  const A = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k]; }
  }
  const H = A.map((r, i) => r[8] / r[i]);
  return (x, y) => { const d = H[6] * x + H[7] * y + 1; return [(H[0] * x + H[1] * y + H[2]) / d, (H[3] * x + H[4] * y + H[5]) / d]; };
}

function blobs(S) {
  const { g, w, h } = S, W1 = w + 1, I = new Float64Array(W1 * (h + 1));
  for (let y = 0; y < h; y++) { let r = 0; for (let x = 0; x < w; x++) { r += g[y * w + x]; I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1] + r; } }
  const rad = Math.round(Math.min(w, h) / 14), bin = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const a = Math.max(0, y - rad), b = Math.min(h, y + rad + 1);
    for (let x = 0; x < w; x++) {
      const c = Math.max(0, x - rad), d = Math.min(w, x + rad + 1);
      const m = (I[b * W1 + d] - I[a * W1 + d] - I[b * W1 + c] + I[a * W1 + c]) / ((b - a) * (d - c));
      if (g[y * w + x] < m * 0.72) bin[y * w + x] = 1;
    }
  }
  const st = new Int32Array(w * h), out = [], L = Math.max(w, h), lo = (L * .009) ** 2, hi = (L * .05) ** 2;
  for (let i = 0; i < bin.length; i++) {
    if (bin[i] !== 1) continue;
    let n = 0, sp = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0; st[sp++] = i; bin[i] = 2;
    while (sp) {
      const p = st[--sp], x = p % w, y = (p / w) | 0; n++; sx += x; sy += y; xx += x * x; yy += y * y; xy += x * y;
      if (x && bin[p - 1] === 1) { bin[p - 1] = 2; st[sp++] = p - 1; }
      if (x < w - 1 && bin[p + 1] === 1) { bin[p + 1] = 2; st[sp++] = p + 1; }
      if (y && bin[p - w] === 1) { bin[p - w] = 2; st[sp++] = p - w; }
      if (y < h - 1 && bin[p + w] === 1) { bin[p + w] = 2; st[sp++] = p + w; }
    }
    if (n < lo || n > hi) continue;
    const mx = sx / n, my = sy / n, a = xx / n - mx * mx, b = yy / n - my * my, c = xy / n - mx * my;
    const q = Math.sqrt(((a - b) / 2) ** 2 + c * c), l1 = (a + b) / 2 + q, l2 = (a + b) / 2 - q;
    if (l2 <= 0 || l1 / l2 > 5) continue;                       // quá dẹt
    if (n / (12 * Math.sqrt(l1 * l2)) < .82) continue;          // không đặc
    out.push({ x: mx, y: my, n });
  }
  return out;
}

const at = (S, x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= S.w || y >= S.h ? -1 : S.g[y * S.w + x]; };
function patch(S, H, x, y, r) { // độ sáng trung bình quanh một điểm trên phiếu
  let s = 0, c = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const v = at(S, ...H(x + i * r, y + j * r)); if (v < 0) return -1; s += v; c++; }
  return s / c;
}

export function locate(G, max = 1100) {
  const S = shrink(G, max), B = blobs(S);
  if (B.length < 4) return null;
  const top = f => [...B].sort((a, b) => f(a) - f(b)).slice(0, 9);
  const c = [top(p => p.x + p.y), top(p => p.y - p.x), top(p => -p.x - p.y), top(p => p.x - p.y)];
  let best = null; const seen = new Set();
  for (const a of c[0]) for (const b of c[1]) { if (a === b) continue; for (const d of c[2]) { if (d === a || d === b) continue; for (const e of c[3]) {
    if (e === a || e === b || e === d) continue;
    const q = [a, b, d, e], ns = q.map(p => p.n); if (Math.max(...ns) > 3 * Math.min(...ns)) continue;
    const key = q.map(p => B.indexOf(p)).join(); if (seen.has(key)) continue; seen.add(key);
    let conv = true;
    for (let i = 0; i < 4; i++) { const p = q[i], r = q[(i + 1) % 4], s = q[(i + 2) % 4]; if ((r.x - p.x) * (s.y - r.y) - (r.y - p.y) * (s.x - r.x) <= 0) conv = false; }
    if (!conv) continue;
    const len = i => Math.hypot(q[i].x - q[(i + 1) % 4].x, q[i].y - q[(i + 1) % 4].y), l = [0, 1, 2, 3].map(len);
    for (let k = 0; k < 4; k++) {
      const W = (l[k] + l[(k + 2) % 4]) / 2, Hh = (l[(k + 1) % 4] + l[(k + 3) % 4]) / 2, ra = Hh / W;
      if (ra < .95 || ra > 2.2 || W < S.w * .15) continue;
      const pts = [0, 1, 2, 3].map(i => [q[(i + k) % 4].x, q[(i + k) % 4].y]);
      const H = homography(CORNERS, pts); if (!H) continue;
      const white = [[105, 25.4], [60, 25.4], [19.3, 120], [192, 120]].map(p => patch(S, H, ...p, .4)).filter(v => v >= 0);
      if (white.length < 4) continue;
      const wl = white.reduce((x, y) => x + y) / 4, dark = v => v >= 0 && v < wl * .62;
      if (!dark(patch(S, H, ...ORIENT, .7))) continue;
      if ([[187.5, 16], [187.5, 281], [22.5, 281]].some(p => dark(patch(S, H, ...p, .7)))) continue;
      const corners = CORNERS.map(p => patch(S, H, ...p, 2.4)); if (!corners.every(dark)) continue;
      const m = MIDS.filter(p => { for (const [u, v] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) if (dark(patch(S, H, p[0] + u, p[1] + v, .8))) return true; return false; }).length;
      if (!m) continue;
      const score = m * 10 + W * Hh / (S.w * S.h) * 5 - Math.abs(ra - 1.456) * 4;
      if (!best || score > best.score) best = { score, pts, H, B, S };
    }
  } } }
  if (!best) return null;
  // Hai ô giữa mép giúp bù khi tờ giấy bị cong
  const unit = Math.hypot(best.pts[1][0] - best.pts[0][0], best.pts[1][1] - best.pts[0][1]) / 182;
  const mids = MIDS.map(p => {
    const [ex, ey] = best.H(...p); let r = null, bd = 7 * unit;
    for (const b of B) { const d = Math.hypot(b.x - ex, b.y - ey); if (d < bd) { bd = d; r = [b.x, b.y]; } }
    return r || [ex, ey];
  });
  const k = S.k, up = p => [(p[0] + .5) * k - .5, (p[1] + .5) * k - .5];
  const C = best.pts.map(up), M = mids.map(up);
  const Ha = homography([CORNERS[0], CORNERS[1], MIDS[1], MIDS[0]], [C[0], C[1], M[1], M[0]]);
  const Hb = homography([MIDS[0], MIDS[1], CORNERS[2], CORNERS[3]], [M[0], M[1], C[2], C[3]]);
  if (!Ha || !Hb) return null;
  return { map: (x, y) => (y < MIDS[0][1] ? Ha : Hb)(x, y), corners: C, unit: unit * k };
}

export function read(G, loc, n) {
  const px = (x, y) => {
    const [u, v] = loc.map(x, y), x0 = Math.floor(u), y0 = Math.floor(v);
    if (x0 < 0 || y0 < 0 || x0 >= G.w - 1 || y0 >= G.h - 1) return 255;
    const a = u - x0, b = v - y0, i = y0 * G.w + x0, g = G.g;
    return (g[i] * (1 - a) + g[i + 1] * a) * (1 - b) + (g[i + G.w] * (1 - a) + g[i + G.w + 1] * a) * b;
  };
  const list = bubbles(n), f = [];
  for (const b of list) {
    const ring = []; for (let i = 0; i < 16; i++) { const t = i * Math.PI / 8; ring.push(px(b.x + 2.52 * Math.cos(t), b.y + 2.52 * Math.sin(t))); }
    ring.sort((p, q) => p - q); const white = Math.max(40, ring[11]);
    let s = 0, c = 0;
    for (let r = 0; r <= 1.6; r += .4) { const m = r ? Math.round(r * 10) : 1; for (let i = 0; i < m; i++) { const t = i * 2 * Math.PI / m; s += Math.min(1, px(b.x + r * Math.cos(t), b.y + r * Math.sin(t)) / white); c++; } }
    f.push(1 - s / c);
  }
  const sorted = [...f].sort((a, b) => a - b), blank = sorted[Math.floor(sorted.length * .45)];
  const hi = sorted.filter(v => v > blank + .17), full = hi.length ? hi[Math.floor(hi.length * .6)] : blank + .5;
  const lv = f.map(v => (v - blank) / Math.max(.2, full - blank));
  const groups = {}; list.forEach((b, i) => (groups[b.id.slice(0, b.id[0] === 'n' ? b.id.indexOf('-', 3) : b.id.indexOf('-'))] ??= []).push(i));
  const ids = [], weak = [];
  for (const g of Object.values(groups)) {
    g.sort((a, b) => lv[b] - lv[a]);
    const top = lv[g[0]];
    if (top < .3) continue;
    if (top < .5) { ids.push(list[g[0]].id); weak.push(list[g[0]].id); continue; }
    for (const i of g) {
      if (lv[i] >= .5 && lv[i] >= top * .62) ids.push(list[i].id);
      else if (lv[i] >= .36) weak.push(list[i].id);           // có thể là vết tẩy
    }
  }
  return { ids, weak, contrast: full - blank };
}

export function flatten(img, loc, s = 4) { // ảnh phiếu đã nắn phẳng, s điểm ảnh mỗi mm
  const W = 210 * s, H = 297 * s, out = new ImageData(W, H), d = out.data, src = img.data, w = img.width, h = img.height;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [u, v] = loc.map((x + .5) / s, (y + .5) / s), a = Math.round(u), b = Math.round(v), o = (y * W + x) * 4;
    d[o + 3] = 255; if (a < 0 || b < 0 || a >= w || b >= h) { d[o] = d[o + 1] = d[o + 2] = 235; continue; }
    const i = (b * w + a) * 4; d[o] = src[i]; d[o + 1] = src[i + 1]; d[o + 2] = src[i + 2];
  }
  return out;
}

export function scan(img, n) {
  const G = toGray(img), loc = locate(G) || locate(G, 1700);
  if (!loc) return null;
  // loại giấy: 0 phiếu trắc nghiệm, 1 giấy tự luận mặt trước, 2 mặt sau
  const px = (x, y) => { let s = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const [u, v] = loc.map(x + i * .7, y + j * .7), a = Math.round(u), b = Math.round(v); s += a < 0 || b < 0 || a >= G.w || b >= G.h ? 255 : G.g[b * G.w + a]; } return s / 9; };
  const w = (px(105, 25.4) + px(60, 25.4)) / 2, on = TYPE.map(p => px(...p) < w * .62), type = on[0] ? on[1] ? 2 : 1 : 0;
  return type === 2 ? { loc, type, ids: [], weak: [] } : { loc, type, ...read(G, loc, type ? { p1: 0, p2: 0, p3: 0 } : n) };
}

// Nắn một vùng về hình chữ nhật W x H. src là 4 góc theo chiều kim đồng hồ, hoặc hàm (x, y tính bằng mm trên A4)
export function warp(img, src, W, H) {
  const f = typeof src === 'function' ? (x, y) => src(x * 210 / W, y * 297 / H) : homography([[0, 0], [W, 0], [W, H], [0, H]], src), out = new ImageData(W, H), d = out.data, s = img.data, w = img.width, h = img.height;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [u, v] = f(x + .5, y + .5), a = Math.floor(u), b = Math.floor(v), o = (y * W + x) * 4; d[o + 3] = 255;
    if (a < 0 || b < 0 || a >= w - 1 || b >= h - 1) { d[o] = d[o + 1] = d[o + 2] = 235; continue; }
    const p = u - a, q = v - b, i = (b * w + a) * 4, r = i + w * 4;
    for (let k = 0; k < 3; k++) d[o + k] = (s[i + k] * (1 - p) + s[i + 4 + k] * p) * (1 - q) + (s[r + k] * (1 - p) + s[r + 4 + k] * p) * q;
  }
  return out;
}

// Tìm tờ giấy sáng trên nền tối của ảnh chụp giấy thường. Không chắc thì trả về null để giữ nguyên ảnh
export function paperQuad(img) {
  const S = shrink(toGray(img), 500), { g, w, h } = S, hist = new Float64Array(256); g.forEach(v => hist[v]++);
  let sum = 0, sb = 0, wb = 0, best = 0, t = 128; hist.forEach((c, i) => sum += c * i);
  for (let i = 0; i < 256; i++) { wb += hist[i]; if (!wb) continue; const wf = g.length - wb; if (!wf) break; sb += i * hist[i]; const v = wb * wf * (sb / wb - (sum - sb) / wf) ** 2; if (v > best) { best = v; t = i; } }
  let hi = 0, lo = 0, nh = 0; g.forEach(v => { if (v > t) { hi += v; nh++; } else lo += v; }); if (!nh || nh === g.length || hi / nh - lo / (g.length - nh) < 45) return null;
  const seen = new Uint8Array(g.length), st = new Int32Array(g.length); let top = null;
  for (let i = 0; i < g.length; i++) {
    if (seen[i] || g[i] <= t) continue; let sp = 0, n = 0; const e = [[1e9], [1e9], [1e9], [1e9]]; st[sp++] = i; seen[i] = 1;
    while (sp) { const p = st[--sp], x = p % w, y = (p / w) | 0; n++;[x + y, y - x, -x - y, x - y].forEach((v, k) => { if (v < e[k][0]) e[k] = [v, x, y]; }); if (x && !seen[p - 1] && g[p - 1] > t) { seen[p - 1] = 1; st[sp++] = p - 1; } if (x < w - 1 && !seen[p + 1] && g[p + 1] > t) { seen[p + 1] = 1; st[sp++] = p + 1; } if (y && !seen[p - w] && g[p - w] > t) { seen[p - w] = 1; st[sp++] = p - w; } if (y < h - 1 && !seen[p + w] && g[p + w] > t) { seen[p + w] = 1; st[sp++] = p + w; } }
    if (!top || n > top.n) top = { n, q: e.map(a => [a[1], a[2]]) };
  }
  const q = top.q, area = Math.abs(q.reduce((a, p, i) => { const r = q[(i + 1) % 4]; return a + p[0] * r[1] - r[0] * p[1]; }, 0)) / 2; if (area < w * h * .25 || area > w * h * .97 || top.n < area * .82 || top.n > area * 1.08) return null;
  const L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), W = Math.max(L(q[0], q[1]), L(q[3], q[2])), H = Math.max(L(q[1], q[2]), L(q[0], q[3])), k = Math.min(1800 / Math.max(W, H), S.k * 1.2);
  return { pts: q.map(p => [(p[0] + .5) * S.k, (p[1] + .5) * S.k]), w: Math.round(W * k), h: Math.round(H * k) };
}
