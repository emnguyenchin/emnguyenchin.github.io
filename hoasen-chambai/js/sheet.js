// Phiếu trả lời của HOASEN-CHAMBAI: toạ độ tính bằng mm trên khổ A4 (210 x 297)
export const MAX = { p1: 40, p2: 8, p3: 6 };
export const SBD_LEN = 8, CODE_LEN = 4;
export const MARK = 7;                       // cạnh ô định vị
export const CORNERS = [[14, 16], [196, 16], [196, 281], [14, 281]]; // theo chiều kim đồng hồ
export const MIDS = [[14, 151], [196, 151]];
export const ORIENT = [22.5, 16];            // ô nhỏ cạnh góc trên trái, để biết chiều phiếu
export const TYPE = [[30, 16], [37.5, 16]];   // ô nhỏ báo loại giấy: một ô là giấy tự luận, hai ô là mặt sau
export const N3 = ['-', ',', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const R = 2.1;

export function bubbles(n = MAX) {
  const out = [];
  const add = (id, x, y, label) => out.push({ id, x, y, r: R, label });
  for (let c = 0; c < SBD_LEN; c++) for (let d = 0; d < 10; d++) add(`s${c}-${d}`, 118 + c * 5.6, 40 + d * 5, String(d));
  for (let c = 0; c < CODE_LEN; c++) for (let d = 0; d < 10; d++) add(`m${c}-${d}`, 169 + c * 5.6, 40 + d * 5, String(d));
  for (let i = 0; i < Math.min(n.p1, MAX.p1); i++) {
    const col = Math.floor(i / 10), row = i % 10;
    'ABCD'.split('').forEach((l, k) => add(`q${i + 1}-${l}`, 34 + col * 42.5 + k * 7, 101.5 + row * 5.1, l));
  }
  for (let i = 0; i < Math.min(n.p2, MAX.p2); i++)
    'abcd'.split('').forEach((l, k) => ['D', 'S'].forEach((v, j) =>
      add(`t${i + 1}${l}-${v}`, 32 + i * 21 + j * 6.4, 172 + k * 5.3, v === 'D' ? 'Đ' : 'S')));
  for (let i = 0; i < Math.min(n.p3, MAX.p3); i++)
    for (let c = 0; c < 4; c++) N3.forEach((ch, k) => {
      if (ch === '-' && c !== 0) return;
      if (ch === ',' && (c === 0 || c === 3)) return;
      add(`n${i + 1}-${c}-${ch}`, 27.5 + i * 28.2 + c * 5.6, 212.5 + k * 5, ch);
    });
  return out;
}

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Chuyển SBD / mã đề thành các ô cần tô sẵn
export function idBubbles(prefix, value, len) {
  const v = String(value ?? '').replace(/\D/g, '');
  if (!v || v.length > len) return [];
  return v.padStart(prefix === 's' ? len : v.length, '0').split('').map((d, i) => `${prefix}${i}-${d}`);
}

export function sheetSVG({ title = '', subject = '', school = '', date = '', n = MAX, student = null, code = '', essay = 0 } = {}) {
  if (essay) n = { p1: 0, p2: 0, p3: 0 };
  const pre = new Set([...(student ? idBubbles('s', student.sbd, SBD_LEN) : []), ...idBubbles('m', code, CODE_LEN)]);
  const o = [];
  const T = (x, y, s, size = 3.4, extra = '') => o.push(`<text x="${x}" y="${y}" font-size="${size}" ${extra}>${esc(s)}</text>`);
  const sq = (x, y, a) => o.push(`<rect x="${x - a / 2}" y="${y - a / 2}" width="${a}" height="${a}" fill="#000"/>`);
  CORNERS.forEach(([x, y]) => sq(x, y, MARK)); MIDS.forEach(([x, y]) => sq(x, y, 5)); sq(...ORIENT, 3.4);
  const mid = 'text-anchor="middle"', b = 'font-weight="700"';
  if (essay) TYPE.slice(0, essay).forEach(p => sq(...p, 3.4));
  const rule = (a, b) => { for (let y = a; y <= b; y += 8) o.push(`<line x1="22" x2="188" y1="${y}" y2="${y}" stroke="#9aa" stroke-width=".18"/>`); };
  const wrapSvg = () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 297" font-family="Arial, 'Liberation Sans', sans-serif">${o.join('')}</svg>`;
  if (essay === 2) { T(105, 15.5, 'BÀI LÀM TỰ LUẬN (mặt sau)', 4.2, `${mid} ${b}`); rule(36, 274); T(105, 282, 'HOASEN-CHAMBAI', 2.8, `${mid} fill="#666"`); return wrapSvg(); }
  T(105, 15.5, essay ? 'GIẤY LÀM BÀI TỰ LUẬN' : 'PHIẾU TRẢ LỜI TRẮC NGHIỆM', 5.4, `${mid} ${b}`);
  T(105, 21.5, title, 3.9, mid);
  // Thông tin thí sinh
  const line = (y, label, val) => {
    T(23, y, label, 3.5);
    const x = 23 + label.length * 1.85 + 2;
    if (val) T(x, y, val, 3.9, b); else o.push(`<line x1="${x}" x2="107" y1="${y + .6}" y2="${y + .6}" stroke="#777" stroke-width=".2" stroke-dasharray=".6 .8"/>`);
  };
  line(33, 'Trường:', school); line(41, 'Họ và tên:', student?.name); line(49, 'Lớp:', student?.cls);
  line(57, 'Môn:', subject); line(65, 'Ngày kiểm tra:', date);
  T(23, 74, essay ? 'Tô kín SBD và mã đề bằng bút chì 2B, giống phiếu trắc nghiệm.' : 'Tô kín ô tròn bằng bút chì 2B, mỗi câu Phần I chỉ tô một ô.', 2.9);
  T(23, 78.4, essay ? 'Ghi rõ câu trước khi làm. Không viết, vẽ lên các ô vuông đen.' : 'Tẩy thật sạch khi đổi đáp án. Không viết, vẽ lên các ô vuông đen.', 2.9);
  if (essay) rule(100, 274);
  T(23, 82.8, 'SBD ngắn hơn 8 số thì tô thêm số 0 ở phía trước.', 2.9);
  const box = (x, y, w) => o.push(`<rect x="${x}" y="${y}" width="${w}" height="5.4" fill="none" stroke="#333" stroke-width=".25"/>`);
  T(137.6, 28.5, 'Số báo danh', 3.5, `${mid} ${b}`); T(177.4, 28.5, 'Mã đề', 3.5, `${mid} ${b}`);
  const sb = student ? String(student.sbd).replace(/\D/g, '').padStart(SBD_LEN, '0') : '';
  for (let c = 0; c < SBD_LEN; c++) { box(115.2 + c * 5.6, 30.4, 5.6); if (sb.length === SBD_LEN) T(118 + c * 5.6, 34.5, sb[c], 3.8, `${mid} ${b}`); }
  for (let c = 0; c < CODE_LEN; c++) { box(166.2 + c * 5.6, 30.4, 5.6); if (code) T(169 + c * 5.6, 34.5, String(code)[c] ?? '', 3.8, `${mid} ${b}`); }
  const head = (y, a, s) => { o.push(`<line x1="22" x2="188" y1="${y - 5}" y2="${y - 5}" stroke="#333" stroke-width=".3"/>`); o.push(`<text x="22.5" y="${y}" font-size="3.5"><tspan font-weight="700">${a}</tspan> ${s}</text>`); };
  if (n.p1) {
    head(95, 'PHẦN I.', 'Mỗi câu chọn một phương án.');
    for (let i = 0; i < Math.min(n.p1, 40); i++) T(29.5 + Math.floor(i / 10) * 42.5, 102.7 + (i % 10) * 5.1, i + 1, 3.4, `text-anchor="end" ${b}`);
  }
  if (n.p2) {
    head(160, 'PHẦN II.', 'Mỗi ý a), b), c), d) tô Đ (đúng) hoặc S (sai).');
    for (let i = 0; i < Math.min(n.p2, 8); i++) {
      T(35.2 + i * 21, 167.6, `Câu ${i + 1}`, 3.3, `${mid} ${b}`);
      'abcd'.split('').forEach((l, k) => T(28.6 + i * 21, 173.1 + k * 5.3, l + ')', 3.2, 'text-anchor="end"'));
    }
  }
  if (n.p3) {
    head(197.4, 'PHẦN III.', 'Viết đáp số vào ô trống từ trái sang rồi tô ô tròn tương ứng.');
    for (let i = 0; i < Math.min(n.p3, 6); i++) {
      T(35.9 + i * 28.2, 203.2, `Câu ${i + 1}`, 3.3, `${mid} ${b}`);
      for (let c = 0; c < 4; c++) box(24.7 + i * 28.2 + c * 5.6, 204.3, 5.6);
    }
  }
  T(105, 282, 'HOASEN-CHAMBAI', 2.8, `${mid} fill="#666"`);
  for (const q of bubbles(n)) {
    const f = pre.has(q.id);
    o.push(`<circle cx="${q.x}" cy="${q.y}" r="${q.r}" fill="${f ? '#000' : 'none'}" stroke="#555" stroke-width=".22"/>`);
    if (!f) o.push(`<text x="${q.x}" y="${q.y + .95}" font-size="2.7" text-anchor="middle" fill="#8a8a8a">${q.label}</text>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 297" font-family="Arial, 'Liberation Sans', sans-serif">${o.join('')}</svg>`;
}

// Đổi danh sách ô đã tô thành SBD, mã đề, bài làm
export function decode(ids, n) {
  const set = new Set(ids), flags = [];
  const digits = (p, len, name) => {
    let s = '', bad = false;
    for (let c = 0; c < len; c++) {
      const h = []; for (let d = 0; d < 10; d++) if (set.has(`${p}${c}-${d}`)) h.push(d);
      s += h.length === 1 ? h[0] : h.length ? '?' : ' ';
      if (h.length > 1) bad = true;
    }
    s = s.trim(); if (bad || s.includes(' ')) flags.push(`${name} tô chưa rõ`);
    if (!s) flags.push(`Chưa tô ${name}`);
    return s.replace(/ /g, '_');
  };
  const sbd = digits('s', SBD_LEN, 'SBD'), code = digits('m', CODE_LEN, 'mã đề');
  const p1 = [], p2 = [], p3 = [];
  for (let i = 1; i <= n.p1; i++) {
    const h = 'ABCD'.split('').filter(l => set.has(`q${i}-${l}`)).join('');
    if (h.length > 1) flags.push(`Phần I câu ${i} tô ${h.length} ô`); p1.push(h);
  }
  for (let i = 1; i <= n.p2; i++) {
    p2.push('abcd'.split('').map(l => {
      const d = set.has(`t${i}${l}-D`), s = set.has(`t${i}${l}-S`);
      if (d && s) { flags.push(`Phần II câu ${i}${l} tô cả hai ô`); return '*'; }
      return d ? 'Đ' : s ? 'S' : '-';
    }).join(''));
  }
  for (let i = 1; i <= n.p3; i++) {
    let s = '';
    for (let c = 0; c < 4; c++) {
      const h = N3.filter(ch => set.has(`n${i}-${c}-${ch}`));
      if (h.length > 1) flags.push(`Phần III câu ${i} cột ${c + 1} tô ${h.length} ô`);
      s += h.length === 1 ? h[0] : h.length ? '?' : ' ';
    }
    s = s.trim(); if (s.includes(' ')) flags.push(`Phần III câu ${i} bỏ trống giữa chừng`);
    p3.push(s.replace(/ /g, ''));
  }
  return { sbd, code, p1, p2, p3, flags };
}

// Chiều ngược lại, dùng cho nhập nhanh bằng bàn phím
export function encode({ sbd, code, p1 = [], p2 = [], p3 = [] }) {
  const o = [...idBubbles('s', sbd, SBD_LEN), ...idBubbles('m', code, CODE_LEN)];
  p1.forEach((a, i) => a.split('').forEach(l => 'ABCD'.includes(l) && o.push(`q${i + 1}-${l}`)));
  p2.forEach((a, i) => a.split('').forEach((v, k) => { if (k < 4 && /[ĐDS]/.test(v)) o.push(`t${i + 1}${'abcd'[k]}-${v === 'S' ? 'S' : 'D'}`); }));
  p3.forEach((a, i) => a.slice(0, 4).split('').forEach((ch, c) => N3.includes(ch) && o.push(`n${i + 1}-${c}-${ch}`)));
  return o;
}

export const normNum = s => String(s ?? '').replace(/[${}\\\s\u00a0]/g, '').replace(/[−–]/g, '-').replace(/\./g, ',').replace(/[;,]+$/, '');
const num = s => { const t = normNum(s).replace(',', '.'); return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? parseFloat(t) : null; };
export function sameNum(a, b) {
  if (!normNum(a)) return false;
  const x = num(a), y = num(b);
  return x !== null && y !== null ? Math.abs(x - y) < 1e-9 : normNum(a) === normNum(b);
}

// "*" trong đáp án = huỷ câu, cho điểm cả lớp; "|" ngăn nhiều đáp án cùng đúng
export function grade(ans, key, pts) {
  const d = { p1: [], p2: [], p3: [] }; let s1 = 0, s2 = 0, s3 = 0;
  if (!key) return { total: null, s1, s2, s3, d };
  key.p1.forEach((k, i) => { const a = ans.p1[i] || ''; const ok = k === '*' || (a.length === 1 && k.split('|').includes(a)); d.p1.push(ok); if (ok) s1 += pts.p1; });
  key.p2.forEach((k, i) => {
    const a = ans.p2[i] || '----';
    const r = k === '*' ? [true, true, true, true] : k.split('').map((v, j) => v === '*' || v === a[j]);
    d.p2.push(r); s2 += pts.p2[r.filter(Boolean).length];
  });
  key.p3.forEach((k, i) => { const ok = k === '*' || k.split('|').some(x => sameNum(ans.p3[i], x)); d.p3.push(ok); if (ok) s3 += pts.p3; });
  const r2 = x => Math.round(x * 1000) / 1000;
  return { total: r2(s1 + s2 + s3), s1: r2(s1), s2: r2(s2), s3: r2(s3), d };
}
