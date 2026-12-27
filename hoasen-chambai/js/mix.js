// Trộn đề Word (.docx) và LaTeX (ex_test). Mỗi mã đề đọc lại file gốc rồi hoán vị ngay trên cấu trúc của nó.
import { normNum } from './sheet.js';

/* ---------- dùng chung ---------- */
export function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const shuffle = (a, r) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1));[a[i], a[j]] = [a[j], a[i]]; } return a; };
const REF = /^(cả|tất cả|both|all|none|không có)\b.*(\b[A-D]\b|đều|trên|above|of the)/i;

// qs: [{type:'p1'|'p2'|'p3'|'tl', group, order:bool, opts:bool, ans}] theo thứ tự đề gốc
export function plan(qs, r, balance = true) {
  const groups = new Map(); qs.forEach((q, i) => { if (!groups.has(q.group)) groups.set(q.group, []); groups.get(q.group).push(i); });
  const order = [];
  for (const g of groups.values()) {
    const free = g.filter(i => qs[i].order), mixed = shuffle(free, r); let k = 0;
    g.forEach(i => order.push(qs[i].order ? mixed[k++] : i));
  }
  const perm = {}, id = [0, 1, 2, 3];
  const mc = order.filter(i => qs[i].type === 'p1'), cnt = [0, 0, 0, 0];
  mc.forEach(i => { if (!qs[i].opts && 'ABCD'.includes(qs[i].ans) && qs[i].ans) cnt['ABCD'.indexOf(qs[i].ans)]++; });
  const free = mc.filter(i => qs[i].opts && qs[i].ans); let targets = [];
  for (let k = 0; k < free.length; k++) { const m = Math.min(...cnt), c = shuffle(id.filter(j => cnt[j] === m), r)[0]; cnt[c]++; targets.push(c); }
  targets = shuffle(targets, r);
  order.forEach(i => {
    const q = qs[i]; perm[i] = id;
    if (!q.opts) return;
    perm[i] = shuffle(id, r);
    if (balance && q.type === 'p1' && q.ans) {
      const c = 'ABCD'.indexOf(q.ans), t = targets[free.indexOf(i)], rest = shuffle(id.filter(j => j !== c), r);
      perm[i] = id.map(s => s === t ? c : rest.pop());
    }
  });
  return { order, perm }; // perm[i][slot] = phương án gốc đặt vào vị trí slot
}
export function newAns(q, p) {
  if (q.type === 'p1') return q.ans ? 'ABCD'[p.indexOf('ABCD'.indexOf(q.ans))] : '';
  if (q.type === 'p2') return q.ans ? p.map(j => q.ans[j]).join('') : '';
  return q.ans;
}
export function keyOf(qs, pl) {
  const k = { p1: [], p2: [], p3: [], map: { p1: [], p2: [], p3: [] } }, base = {}; const c = { p1: 0, p2: 0, p3: 0, tl: 0 };
  qs.forEach((q, i) => base[i] = ++c[q.type]);
  pl.order.forEach(i => { const q = qs[i]; if (q.type === 'tl') return; k[q.type].push(newAns(q, pl.perm[i]) || (q.type === 'p2' ? '----' : '')); k.map[q.type].push(base[i]); });
  return k;
}
export function warnings(qs) {
  const w = [], c = { p1: 0, p2: 0, p3: 0, tl: 0 }, nm = { p1: 'Phần I', p2: 'Phần II', p3: 'Phần III' };
  qs.forEach(q => {
    const n = ++c[q.type]; if (q.type === 'tl') return;
    if (!q.ans) w.push(`${nm[q.type]} câu ${n}: chưa thấy đáp án`);
    else if (q.type === 'p3' && !/^-?[\d,]{1,4}$/.test(normNum(q.ans))) w.push(`${nm.p3} câu ${n}: đáp số "${q.ans}" không tô được trên phiếu`);
    else if (q.type === 'p3' && normNum(q.ans).length > 4) w.push(`${nm.p3} câu ${n}: đáp số "${q.ans}" dài quá 4 ký tự`);
    if (q.note) w.push(`${nm[q.type]} câu ${n}: ${q.note}`);
  });
  if (c.p1 > 40) w.push('Phần I quá 40 câu, phiếu không đủ chỗ'); if (c.p2 > 8) w.push('Phần II quá 8 câu, phiếu không đủ chỗ'); if (c.p3 > 6) w.push('Phần III quá 6 câu, phiếu không đủ chỗ');
  return w;
}
const tfAns = s => {
  const w = [...s.matchAll(/đúng|sai/gi)].map(m => m[0][0].toUpperCase() === 'S' ? 'S' : 'Đ'); if (w.length === 4) return w.join('');
  const t = s.toUpperCase().replace(/[^ĐDST]/g, '').replace(/[DT]/g, 'Đ'); return t.length === 4 ? t : '';
};
const CODE_RE = /(Mã\s*đề(?:\s*thi)?\s*(?:số)?\s*[:.]?\s*)(\d{2,4}|[.…_]{2,}|\[MADE\]|\{MADE\})/i;

/* ---------- Word ---------- */
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', XML = 'http://www.w3.org/XML/1998/namespace';
const is = (e, n) => e?.nodeType === 1 && e.namespaceURI === W && e.localName === n;
const kid = (e, n) => [...e.childNodes].find(c => is(c, n));
function chars(p) {
  const m = [];
  for (const c of p.childNodes) {
    if (c.nodeType !== 1 || is(c, 'pPr')) continue;
    if (is(c, 'r')) for (const e of c.childNodes) {
      if (is(e, 't')) [...e.textContent].forEach(() => 0), e.textContent.split('').forEach((ch, off) => m.push({ ch, c, e, off }));
      else if (is(e, 'tab')) m.push({ ch: '\t', c, e, off: 0 });
      else if (is(e, 'br')) m.push({ ch: '\n', c, e, off: 0 });
      else if (e.nodeType === 1 && !is(e, 'rPr') && !is(e, 'lastRenderedPageBreak')) m.push({ ch: '\uFFFC', c, e, off: 0 });
    } else if (c.localName === 'oMath' || c.localName === 'oMathPara') m.push({ ch: '\uFFFC', c, e: c, off: 0, math: c.textContent });
    else if (['hyperlink', 'ins', 'smartTag', 'sdt'].includes(c.localName)) c.textContent.split('').forEach((ch, off) => m.push({ ch, c, e: c, off }));
  }
  return m;
}
const text = p => chars(p).map(x => x.ch).join('');
const plain = p => chars(p).map(x => x.math ?? x.ch).join('');
function split(p, pos) {
  const m = chars(p); if (pos >= m.length) return null;
  const { c, e, off } = m[pos];
  if (!is(c, 'r')) return off === 0 ? c : null;
  if (pos === 0 || m[pos - 1].c !== c) return c;
  const r2 = c.cloneNode(false), pr = kid(c, 'rPr'); if (pr) r2.appendChild(pr.cloneNode(true));
  let from = e;
  if (off > 0) {
    const t2 = e.cloneNode(false), s = e.textContent; t2.textContent = s.slice(off); e.textContent = s.slice(0, off);
    [e, t2].forEach(t => t.setAttributeNS(XML, 'xml:space', 'preserve')); r2.appendChild(t2); from = e.nextSibling;
  }
  while (from) { const nx = from.nextSibling; r2.appendChild(from); from = nx; }
  c.after(r2); return r2;
}
function replaceRange(p, a, b, s) {
  const m = chars(p); let done = false;
  for (let i = b - 1; i >= a; i--) if (is(m[i].e, 't')) { const t = m[i].e; t.textContent = t.textContent.slice(0, m[i].off) + t.textContent.slice(m[i].off + 1); }
  const f = m[a]; if (f && is(f.e, 't')) { f.e.textContent = f.e.textContent.slice(0, f.off) + s + f.e.textContent.slice(f.off); f.e.setAttributeNS(XML, 'xml:space', 'preserve'); done = true; }
  return done;
}
const RORD = ['rStyle', 'rFonts', 'b', 'bCs', 'i', 'iCs', 'caps', 'smallCaps', 'strike', 'dstrike', 'outline', 'shadow', 'emboss', 'imprint', 'noProof', 'snapToGrid', 'vanish', 'webHidden', 'color', 'spacing', 'w', 'kern', 'position', 'sz', 'szCs', 'highlight', 'u'];
function setR(r, name, val) {
  let pr = kid(r, 'rPr'); if (!pr) { pr = r.ownerDocument.createElementNS(W, 'w:rPr'); r.insertBefore(pr, r.firstChild); }
  kid(pr, name)?.remove(); if (val === null) return;
  const e = r.ownerDocument.createElementNS(W, 'w:' + name); e.setAttributeNS(W, 'w:val', val);
  const at = RORD.indexOf(name), nx = [...pr.childNodes].find(c => { const k = RORD.indexOf(c.localName); return k < 0 || k > at; }); pr.insertBefore(e, nx || null);
}
const rv = (r, n) => { const pr = is(r, 'r') && kid(r, 'rPr'), e = pr && kid(pr, n); return e ? e.getAttributeNS(W, 'val') || 'on' : null; };
const isU = r => { const v = rv(r, 'u'); return !!v && v !== 'none'; };
const isRed = r => { const v = rv(r, 'color'); if (!/^[0-9a-f]{6}$/i.test(v || '')) return false; const [a, b, c] = [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16)); return a > 170 && b < 90 && c < 90; };
const isHi = r => { const v = rv(r, 'highlight'); return !!v && v !== 'none'; };

const Q_RE = /^[\s\uFFFC]*(?:Câu|Question|Bài)\s*(?:hỏi\s*)?(\d+)\s*[.:)]?/i, PART_RE = /^\s*PHẦN\s+(IV|I{1,3}|[1-4])(?![\p{L}\d])/iu;
const TAG_RE = /^\s*<#?g([0-3])>\s*$/i, END_RE = /^[\s\-–—_.*]*HẾT[\s\-–—_.*]*$/i, KEY_RE = /^\s*(?:Đáp\s*án|Đáp\s*số|ĐS|Trả\s*lời|Correct\s*Answer|Answer|Key)\s*[:：]\s*(.*)$/i;
const SOL_RE = /^\s*(?:Lời\s*giải|Hướng\s*dẫn\s*giải|(?:Giải|Hướng\s*dẫn|Explain|Solution)\s*(?:[:.]|$))/i;
const PICK_RE = /(?:Chọn|chọn|CHỌN)\s+(?:đáp án\s+|phương án\s+)?([A-D])(?![\p{L}\d])/u;

// Phần đáp án đặt sau chữ HẾT: đọc bảng để lấy đáp án, rồi bỏ hẳn khỏi đề đã trộn
const TAIL_RE = /^\s*(?:BẢNG\s+)?(?:ĐÁP\s*ÁN|HƯỚNG\s*DẪN\s*(?:GIẢI|CHẤM)|LỜI\s*GIẢI)(?![\p{L}\d])/iu, SELF_RE = /(?:^|[^\p{L}])(?:ý|câu|mệnh đề|khẳng định|phần)\s+[a-d]\s*\)/iu;
function readTables(tail) {
  const k = { p1: {}, p2: {}, p3: {} };
  for (const t of tail) {
    if (!is(t, 'tbl')) continue;
    const rows = [...t.childNodes].filter(e => is(e, 'tr')).map(tr => [...tr.childNodes].filter(e => is(e, 'tc')).map(c => [...c.getElementsByTagNameNS(W, 'p')].map(plain).join(' ').trim()));
    if (rows[0]?.slice(1, 5).map(x => x.replace(/[^a-d]/gi, '').toLowerCase()).join('') === 'abcd') { rows.slice(1).forEach(r => { const n = parseInt(r[0].replace(/\D/g, '')), v = tfAns(r.slice(1, 5).join(' ')); if (n && v) k.p2[n] = v; }); continue; }
    for (let i = 0; i + 1 < rows.length; i += 2) rows[i].forEach((c, j) => { const v = (rows[i + 1][j] || '').trim(); if (!/^\d{1,2}$/.test(c) || !v) return; if (/^[A-D]$/.test(v)) k.p1[+c] = v; else if (/^-?[\d.,]+$/.test(normNum(v))) k.p3[+c] = normNum(v); else if (tfAns(v)) k.p2[+c] = tfAns(v); });
  }
  return k;
}

function findOpts(blocks, letters) {
  let best = null, cur = null;
  blocks.forEach((p, bi) => {
    if (!is(p, 'p')) return; const s = text(p), re = /(^|[\s\uFFFC])(\*?)([A-Da-d])\s*[.)]/g; let m;
    while ((m = re.exec(s))) {
      const pos = m.index + m[1].length, l = m[3], start = !s.slice(0, pos).trim();
      re.lastIndex = m.index + m[0].length - (0);
      if (l === letters[0] && start) cur = [];
      else if (!cur || l !== letters[cur.length]) continue;
      cur.push({ p, bi, a: pos, letter: pos + m[2].length, b: m.index + m[0].length });
      if (cur.length === 4) { best = cur; cur = null; }
    }
  });
  return best;
}

function analyse(doc, dflt) {
  const body = doc.getElementsByTagNameNS(W, 'body')[0], qs = [], tags = [], tail = [];
  let part = 0, group = 0, mode = dflt, cur = null, partId = 0, ended = false;
  for (const el of [...body.childNodes]) {
    if (el.nodeType !== 1 || is(el, 'sectPr')) { cur = null; continue; }
    if (tail.length) { tail.push(el); continue; }
    const s = is(el, 'p') ? text(el) : '';
    if (ended && TAIL_RE.test(s)) { cur = null; for (let p = el.previousSibling; p && is(p, 'p') && !text(p).trim(); p = p.previousSibling) tail.push(p); tail.push(el); continue; }
    if (is(el, 'p')) {
      let m;
      if ((m = TAG_RE.exec(s))) { mode = +m[1]; tags.push(el); group++; cur = null; continue; }
      if ((m = PART_RE.exec(s))) { part = { I: 1, II: 2, III: 3, IV: 4 }[m[1].toUpperCase()] || +m[1]; partId++; group++; cur = null; ended = false; continue; }
      if (END_RE.test(s)) { cur = null; ended = true; continue; }
      if (!ended && (m = Q_RE.exec(s))) { const at = s.indexOf(m[1], m[0].search(/\d/) - 0); cur = { blocks: [], num: +m[1], at: m.index + m[0].search(/\d/), len: m[1].length, part, partId, group, mode }; qs.push(cur); void at; }
    }
    if (cur) cur.blocks.push(el);
  }
  for (const q of qs) {
    q.sol = q.blocks.findIndex(b => is(b, 'p') && SOL_RE.test(text(b))); if (q.sol < 0) q.sol = q.blocks.length;
    const pre = q.blocks.slice(0, q.sol).filter(b => !(is(b, 'p') && KEY_RE.test(plain(b))));
    q.keyP = q.blocks.filter(b => is(b, 'p') && KEY_RE.test(plain(b)));
    const kv = q.keyP.length ? KEY_RE.exec(plain(q.keyP[0]))[1].trim() : '';
    const A = q.part === 2 || q.part === 3 ? null : findOpts(pre, 'ABCD'), a = A || q.part === 3 || q.part === 4 ? null : findOpts(pre, 'abcd') || (q.part === 2 ? findOpts(pre, 'ABCD') : null);
    q.o = A || a; q.ans = ''; q.note = '';
    if (q.o) {
      q.type = A ? 'p1' : 'p2';
      const lastPre = pre.filter(b => is(b, 'p') || is(b, 'tbl'));
      q.o.forEach((o, i) => {
        const nx = q.o[i + 1], s = text(o.p);
        o.end = nx && nx.p === o.p ? nx.a : s.length; o.ce = o.b + s.slice(o.b, o.end).trimEnd().length; o.cs = Math.min(o.ce, o.b + (s.slice(o.b, o.end).length - s.slice(o.b, o.end).trimStart().length));
        const stop = nx ? nx.bi : pre.length; o.extra = nx && nx.p === o.p ? [] : pre.slice(o.bi + 1, stop).filter(b => !(is(b, 'p') && !text(b).trim() && !nx));
        o.run = chars(o.p)[o.letter].c; o.text = plain(o.p).slice(o.cs);
      });
      void lastPre;
      let mk = null;
      for (const f of [isU, isRed, isHi]) { const v = q.o.map(o => f(o.run)); const n = v.filter(Boolean).length; if (n && (n < 4 || (q.type === 'p2' && f === isU))) { mk = v; break; } }
      if (!mk) { const v = q.o.map(o => o.letter > o.a); if (v.some(Boolean)) mk = v; }
      if (q.type === 'p1') {
        const viaMark = mk && mk.filter(Boolean).length === 1 ? 'ABCD'[mk.indexOf(true)] : '', viaKey = (/^[A-D](?![\p{L}])/u.exec(kv) || [''])[0];
        let pick = ''; if (!viaMark && !viaKey) for (const b of q.blocks.slice(q.sol)) { const m = is(b, 'p') && PICK_RE.exec(text(b)); if (m) pick = m[1]; }
        q.ans = viaKey || viaMark || pick;
        if (viaKey && viaMark && viaKey !== viaMark) q.note = `gạch chân ${viaMark} nhưng ghi đáp án ${viaKey}, đang lấy ${viaKey}`;
        if (mk && mk.filter(Boolean).length > 1) q.note = 'đánh dấu nhiều hơn một phương án';
      } else {
        const k = tfAns(kv); q.ans = k || (mk ? mk.map(v => v ? 'Đ' : 'S').join('') : '');
        if (k && mk && k !== mk.map(v => v ? 'Đ' : 'S').join('')) q.note = 'gạch chân khác dòng Đáp án, đang lấy dòng Đáp án';
      }
      const multi = q.o.some((o, i) => o.extra.length && q.o.some((x, j) => j !== i && x.p === o.p));
      q.opts = (q.mode & 2) > 0; const txt = q.o.map((o, i) => plain(o.p).slice(o.cs, o.ce));
      if (q.opts && multi) { q.opts = false; q.note = 'phương án dàn trang phức tạp nên giữ nguyên thứ tự phương án'; }
      if (q.opts && q.type === 'p2' && q.o.some(o => SELF_RE.test(plain(o.p).slice(o.cs)))) { q.opts = false; q.note = 'có ý nhắc tới ý khác nên giữ nguyên thứ tự a, b, c, d'; }
      if (q.opts && txt.some(t => REF.test(t.trim()))) { q.opts = false; q.note = 'có phương án nhắc tới phương án khác nên giữ nguyên thứ tự phương án'; }
    } else {
      const one = pre.find((b, i) => i && is(b, 'p') && /^\s*A\s*[.)]\s*\S/.test(plain(b)) && plain(b).trim().length < 24);
      if (one && !kv) { q.oneP = one; q.ans = normNum(plain(one).replace(/^\s*A\s*[.)]/, '')); } else q.ans = normNum(kv);
      q.type = q.part === 4 ? 'tl' : (q.ans && q.ans.length < 12) || q.part === 3 ? 'p3' : q.part === 1 ? 'p1' : q.part === 2 ? 'p2' : 'tl';
      if (q.type === 'tl') q.ans = ''; else if (q.type !== 'p3') { q.note = 'không tách được các phương án, giữ nguyên'; q.ans = q.type === 'p1' ? (/^[A-D]/.exec(kv) || [''])[0] : tfAns(kv); }
      if (/\uFFFC/.test(q.ans)) q.ans = '';
      q.opts = false;
    }
    q.order = q.type !== 'tl' && (q.mode & 1) > 0 && !q.blocks.some(b => b.getElementsByTagNameNS(W, 'sectPr').length);
  }
  const tb = readTables(tail), no = { p1: 0, p2: 0, p3: 0, tl: 0 };
  qs.forEach(q => { const n = ++no[q.type], v = tb[q.type]?.[n] ?? tb[q.type]?.[q.num]; if (!v) return; if (!q.ans) q.ans = v; else if (q.type === 'p3' ? normNum(q.ans) !== normNum(v) : q.ans !== v) q.note = `trong đề đánh dấu ${q.ans} nhưng bảng đáp án ghi ${v}, đang lấy ${q.ans}`; });
  let g = 0; qs.forEach((q, i) => { const p = qs[i - 1]; if (p && (p.group0 !== q.group || p.type !== q.type)) g++; q.group0 = q.group; q.group = g; });
  return { body, qs, tags, tail };
}

function setCode(doc, code) {
  let hit = 0;
  for (const p of [...doc.getElementsByTagNameNS(W, 'p')]) {
    const m = CODE_RE.exec(text(p)); if (!m) continue;
    const a = m.index + m[1].length; if (replaceRange(p, a, a + m[2].length, code)) hit++;
  }
  return hit;
}
const clear = r => { if (!is(r, 'r')) return; if (isU(r)) setR(r, 'u', null); if (isRed(r)) setR(r, 'color', null); if (isHi(r)) setR(r, 'highlight', null); };

function apply(doc, dflt, pl, code, teacher, qsMain) {
  const { body, qs, tags, tail } = analyse(doc, dflt), mk = () => doc.createComment('x');
  tail.forEach(e => { if (!e.getElementsByTagNameNS(W, 'sectPr').length) e.remove(); });
  qs.forEach((q, i) => {
    const ans = newAns(qsMain[i], pl.perm[i]);
    if (q.o) {
      const marked = q.o.map(o => isU(o.run) || isRed(o.run) || isHi(o.run)), all = marked.every(Boolean) && q.type === 'p1';
      // Cắt run tại ranh giới nhãn và nội dung, đi từ phải sang trái
      [...new Set(q.o.map(o => o.p))].forEach(p => {
        const cut = q.o.filter(o => o.p === p).flatMap(o => [o.a, o.cs, o.ce]).sort((a, b) => b - a); [...new Set(cut)].forEach(c => split(p, c));
      });
      const seg = q.o.map(o => {
        const m = chars(o.p), from = m[o.a].c, cs = o.cs < o.ce ? m[o.cs].c : null, ce = m[o.ce]?.c || null, lab = [], con = [];
        for (let c = from; c && c !== (cs || ce); c = c.nextSibling) lab.push(c);
        if (cs) for (let c = cs; c && c !== ce; c = c.nextSibling) con.push(c);
        return { lab, con, ref: ce, p: o.p, extra: o.extra, star: o.letter > o.a ? m[o.a] : null };
      });
      seg.forEach((s, k) => { if (marked[k] && !all) [...s.lab, ...s.con].forEach(clear); if (s.star) s.star.e.textContent = s.star.e.textContent.replace('*', ''); });
      const slots = seg.map(s => { const a = mk(), b = mk(); s.p.insertBefore(a, s.ref); (s.extra.at(-1) || s.p).after(b); return { a, b }; });
      pl.perm[i].forEach((j, k) => { slots[k].a.before(...seg[j].con); slots[k].b.before(...seg[j].extra); });
      slots.forEach(s => { s.a.remove(); s.b.remove(); });
      if (teacher) seg.forEach((s, k) => { if (q.type === 'p1' ? 'ABCD'[k] === ans : ans[k] === 'Đ') s.lab.filter(r => is(r, 'r') && chars({ childNodes: [r] }).some(x => /\S/.test(x.ch))).forEach(r => { setR(r, 'u', 'single'); setR(r, 'color', 'C00000'); }); });
    }
    if (teacher) {
      if (q.type === 'p2' && q.opts) { // lời giải từng ý đổi chỗ theo các ý
        const L = [[], [], [], []]; let c = -1, bad = false;
        q.blocks.slice(q.sol + 1).forEach(b => { const m = is(b, 'p') && /^\s*([a-d])\s*[).]/.exec(text(b)); if (m) { if ('abcd'.indexOf(m[1]) !== ++c) bad = true; } if (c >= 0 && c < 4) L[c].push(b); });
        if (c === 3 && !bad) { const e = mk(), p = pl.perm[i]; L[0][0].before(e); const out = p.flatMap(j => L[j]); e.after(...out); e.remove(); p.forEach((j, k) => { const s = text(L[j][0]), a = s.search(/[a-d]/); replaceRange(L[j][0], a, a + 1, 'abcd'[k]); }); q.blocks = [...q.blocks.filter(b => !out.includes(b)), ...out]; }
      }
      if (q.type === 'p1' && ans) q.blocks.slice(q.sol).forEach(b => { if (!is(b, 'p')) return; const m = PICK_RE.exec(text(b)); if (m) { const a = m.index + m[0].length - 1; replaceRange(b, a, a + 1, ans); } });
      [...q.keyP, ...(q.oneP ? [q.oneP] : [])].forEach(b => { b.remove(); q.blocks.splice(q.blocks.indexOf(b), 1); });
      if (q.type !== 'tl') {
        const p = doc.createElementNS(W, 'w:p'), r = doc.createElementNS(W, 'w:r'), t = doc.createElementNS(W, 'w:t'); t.textContent = 'Đáp án: ' + (ans || '(chưa có)'); r.appendChild(t); p.appendChild(r); setR(r, 'b', '1'); setR(r, 'color', 'C00000');
        const at = q.blocks.findIndex(b => is(b, 'p') && SOL_RE.test(text(b))); const ref = at < 0 ? null : q.blocks[at];
        if (ref) { ref.before(p); q.blocks.splice(at, 0, p); } else { q.blocks.at(-1).after(p); q.blocks.push(p); }
      }
    } else {
      const drop = new Set([...q.blocks.slice(q.sol), ...q.keyP, ...(q.oneP ? [q.oneP] : [])].filter(b => !b.getElementsByTagNameNS(W, 'sectPr').length));
      drop.forEach(b => b.remove()); q.blocks = q.blocks.filter(b => !drop.has(b));
    }
  });
  // Đổi thứ tự câu trong từng nhóm rồi đánh số lại
  const marks = qs.map(q => { const c = mk(); q.blocks[0].before(c); return c; });
  pl.order.forEach((i, k) => marks[k].after(...qs[i].blocks)); marks.forEach(m => m.remove());
  let pid = null, n = 0; pl.order.forEach((i, k) => {
    const o = qs[k]; if (o.partId !== pid) { pid = o.partId; n = o.num; } const q = qs[i]; replaceRange(q.blocks[0], q.at, q.at + q.len, String(n++));
  });
  tags.forEach(t => t.remove());
  return body;
}

const parse = s => new DOMParser().parseFromString(s, 'application/xml');
const ser = d => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + new XMLSerializer().serializeToString(d).replace(/^<\?xml[^>]*\?>\s*/, '');

export async function openWord(buf) {
  const zip = await JSZip.loadAsync(buf), f = zip.file('word/document.xml'); if (!f) throw new Error('Đây không phải file Word .docx');
  const xml = await f.async('string'); if (parse(xml).querySelector('parsererror')) throw new Error('File Word bị lỗi, thầy cô mở lại bằng Word rồi lưu lại');
  return {
    kind: 'docx', analyse: mode => analyse(parse(xml), mode).qs,
    async build(mode, pl, code, teacher, qs) {
      const d = parse(xml); const body = apply(d, mode, pl, code, teacher, qs), z = await JSZip.loadAsync(buf);
      let hit = setCode(d, code);
      for (const n of Object.keys(z.files).filter(n => /^word\/(header|footer)\d*\.xml$/.test(n))) { const h = parse(await z.file(n).async('string')), c = setCode(h, code); if (c) { z.file(n, ser(h)); hit += c; } }
      if (!hit) { const p = parse(`<w:p xmlns:w="${W}"><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>Mã đề: ${code}</w:t></w:r></w:p>`).documentElement; body.insertBefore(d.importNode(p, true), body.firstChild); }
      z.file('word/document.xml', ser(d)); return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    }
  };
}

/* ---------- LaTeX ---------- */
function brace(s, i) { // s[i] === '{' → vị trí sau dấu } tương ứng
  let d = 0; for (; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === '%') { const e = s.indexOf('\n', i); if (e < 0) break; i = e; continue; }
    if (s[i] === '{') d++; else if (s[i] === '}' && --d === 0) return i + 1;
  } return -1;
}
function args(s, i, n) {
  const a = []; while (a.length < n) {
    let k = i; for (;;) { while (/\s/.test(s[k] || '')) k++; if (s[k] === '%') { k = s.indexOf('\n', k); if (k < 0) return null; } else break; }
    if (s[k] !== '{') return null; const e = brace(s, k); if (e < 0) return null; a.push([k + 1, e - 1]); i = e;
  } return a;
}
function parseEx(b) {
  const lg = b.search(/\\loigiai\s*\{/), end = lg < 0 ? b.length : lg, head = b.slice(0, end); let m;
  const T = /\\True\b\s*/;
  if ((m = /\\choiceTF[a-zA-Z]*\*?\s*(\[[^\]]*\])?/.exec(head)) || (m = /\\choice\*?(?![a-zA-Z])\s*(\[[^\]]*\])?/.exec(head))) {
    const tf = m[0].startsWith('\\choiceTF'), a = args(b, m.index + m[0].length, 4); if (!a) return { type: tf ? 'p2' : 'p1', ans: '', note: 'thiếu phương án hoặc lệch dấu ngoặc, giữ nguyên' };
    const t = a.map(([x, y]) => T.test(b.slice(x, y))), nT = t.filter(Boolean).length;
    if (tf) return { type: 'p2', a, ans: t.map(v => v ? 'Đ' : 'S').join('') };
    return { type: 'p1', a, ans: nT === 1 ? 'ABCD'[t.indexOf(true)] : '', note: nT > 1 ? 'có nhiều \\True' : '', ref: a.some(([x, y]) => REF.test(b.slice(x, y).replace(T, '').trim())) };
  }
  if ((m = /\\shortans\*?\s*(\[[^\]]*\])?\s*/.exec(b))) { const a = args(b, m.index + m[0].length, 1); return { type: 'p3', ans: a ? normNum(b.slice(...a[0])) : '' }; }
  return { type: 'tl', ans: '' };
}
export function openTex(src) {
  const re = /\\begin\{ex\}[\s\S]*?\\end\{ex\}/g, ex = []; let m;
  // bỏ các chú thích kiểu "%Câu 5" vì sau khi trộn số thứ tự không còn đúng
  src = src.replace(/^[ \t]*%+[ \t=\-*]*C[âa]u\s*\d+.*\r?\n/gmi, '');
  while ((m = re.exec(src))) { const ls = src.lastIndexOf('\n', m.index) + 1; if (/(^|[^\\])%/.test(src.slice(ls, m.index))) continue; ex.push({ i: m.index, s: m[0] }); }
  const info = mode => {
    let g = 0, prev = null;
    return ex.map((e, k) => {
      const q = parseEx(e.s), gap = k ? src.slice(ex[k - 1].i + ex[k - 1].s.length, e.i) : '';
      if (prev && (prev.type !== q.type || /\\(sub)*section|PHẦN|\\begin\{(chc|name)/i.test(gap))) g++; prev = q;
      q.group = g; q.order = (mode & 1) > 0 && q.type !== 'tl'; q.opts = (mode & 2) > 0 && !!q.a && !q.ref; q.note ||= q.ref && (mode & 2) ? 'có phương án nhắc tới phương án khác nên giữ nguyên thứ tự phương án' : ''; return q;
    });
  };
  return {
    kind: 'tex', analyse: info,
    async build(mode, pl, code, teacher, qs) {
      const done = qs.map((q, i) => { let s = ex[i].s; if (q.a && q.opts) { const c = q.a.map(([x, y]) => s.slice(x, y)); for (let k = 3; k >= 0; k--) { const [x, y] = q.a[k]; s = s.slice(0, x) + c[pl.perm[i][k]] + s.slice(y); } } 
        if (q.type === 'p1' && q.ans) { const L = s.search(/\\loigiai\s*\{/); if (L >= 0) s = s.slice(0, L) + s.slice(L).replace(PICK_RE, x => x.slice(0, -1) + newAns(q, pl.perm[i])); } return s; });
      let out = '', at = 0; ex.forEach((e, k) => { out += src.slice(at, e.i) + done[pl.order[k]]; at = e.i + e.s.length; }); out += src.slice(at);
      let hit = 0; out = out.replace(new RegExp(CODE_RE.source, 'gi'), (_, a) => (hit++, a + code));
      out = out.replace(/(\\(?:re)?newcommand\*?\{?\\(?:made|MaDe|maDe|madethi)\}?\s*\{)[^{}]*(\})/g, (_, a, b) => (hit++, a + code + b)).replace(/(\\def\\(?:made|MaDe|maDe|madethi)\s*\{)[^{}]*(\})/g, (_, a, b) => (hit++, a + code + b));
      if (!hit) out = /\\begin\{document\}/.test(out) ? out.replace(/\\begin\{document\}/, x => `${x}\n\\hfill\\textbf{Mã đề: ${code}}\\par`) : `\\hfill\\textbf{Mã đề: ${code}}\\par\n${out}`;
      out = out.replace(/(\\usepackage\s*\[)([^\]]*)(\]\s*\{ex_test\})/, (_, a, o, b) => a + [teacher ? 'loigiai' : 'dethi', ...o.split(',').map(x => x.trim()).filter(x => x && !['loigiai', 'dethi'].includes(x))].join(',') + b)
        .replace(/\\usepackage\s*\{ex_test\}/, `\\usepackage[${teacher ? 'loigiai' : 'dethi'}]{ex_test}`);
      return new TextEncoder().encode(out);
    }
  };
}
