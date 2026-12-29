import { MAX, sheetSVG, bubbles, decode, encode, grade, normNum } from './sheet.js';
import { scan, flatten } from './omr.js';
import essayModule from './essay.js';
import { openWord, openTex, plan, keyOf, warnings, rng } from './mix.js';

const $ = (s, r = document) => r.querySelector(s), main = $('#main'), dlg = $('#dlg');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const vn = x => x === null || x === undefined ? '' : String(Math.round(x * 100) / 100).replace('.', ',');
const toF = s => { const v = parseFloat(String(s).replace(',', '.')); return Number.isFinite(v) ? v : 0; };
const today = () => new Date().toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
const sid = s => String(s ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, '');
const fname = s => String(s).replace(/[\\/:*?"<>|#&']+/g, ' ').replace(/\s+/g, ' ').trim() || 'ky-kiem-tra';
let tt; const toast = s => { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3800); };
const save = (data, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
const lib = (src, g) => globalThis[g] ? Promise.resolve(globalThis[g]) : new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = () => ok(globalThis[g]); s.onerror = () => no(new Error('Không tải được thư viện ' + g)); document.head.append(s); });
const xl = () => lib('vendor/xlsx.full.min.js', 'XLSX');
const pick = (accept, multiple = false) => new Promise(ok => { const i = $('#pick'); i.value = ''; i.accept = accept; i.multiple = multiple; i.onchange = () => ok([...i.files]); i.click(); });


/* ---------- lưu trữ trên máy ---------- */
const dbp = new Promise((ok, no) => { const r = indexedDB.open('hoasen-chambai', 1); r.onupgradeneeded = () => { r.result.createObjectStore('exams', { keyPath: 'id' }); r.result.createObjectStore('imgs'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = async (s, m, f) => { const d = await dbp; return new Promise((ok, no) => { const t = d.transaction(s, m), q = f(t.objectStore(s)); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); };
const db = { all: () => tx('exams', 'readonly', s => s.getAll()), put: e => tx('exams', 'readwrite', s => s.put(e)), del: id => tx('exams', 'readwrite', s => s.delete(id)), img: id => tx('imgs', 'readonly', s => s.get(id)), putImg: (id, v) => tx('imgs', 'readwrite', s => s.put(v, id)), delImg: id => tx('imgs', 'readwrite', s => s.delete(id)) };
let E = null; const src = new Map(); // src: file đề đang mở, theo mã kỳ
const keep = () => { E.at = Date.now(); return db.put(E).catch(() => toast('Máy hết chỗ lưu. Thầy cô sao lưu rồi xoá bớt kỳ cũ.')); };
const newExam = (name = 'Kỳ kiểm tra mới') => ({ id: uid(), name, subject: 'Toán', school: '', date: today(), keys: {}, pts: { p1: .25, p2: [0, .1, .25, .5, 1], p3: .5 }, roster: [], results: [], at: Date.now() });
const count = e => { const k = Object.values(e.keys); return k.length ? { p1: Math.max(...k.map(x => x.p1.length)), p2: Math.max(...k.map(x => x.p2.length)), p3: Math.max(...k.map(x => x.p3.length)) } : { ...MAX }; };
const cut = n => ({ p1: Math.min(n.p1, 40), p2: Math.min(n.p2, 8), p3: Math.min(n.p3, 6) });
const nq = () => cut(count(E));

function view(r) { // một bài: đọc ô tô, ghép tên, tính điểm
  const a = decode(r.ids, nq()), key = E.keys[a.code], g = grade(a, key, E.pts), st = E.roster.find(s => sid(s.sbd) === sid(a.sbd) && sid(a.sbd));
  const es = r.essay ? TL.state(r) : null, mc = Object.keys(E.keys).length > 0, only = !mc && !!es; // only: kỳ chỉ có tự luận
  const flags = [...a.flags]; if (only) { for (let i = flags.length; i--;) if (/mã đề/.test(flags[i]) && E.essay.sets.length < 2) flags.splice(i, 1); } else if (!key) flags.unshift(a.code ? `Không có đáp án mã ${a.code}` : 'Chưa biết mã đề'); if (E.roster.length && !st) flags.unshift('SBD không có trong danh sách');
  if (r.weak?.length) flags.push(`${r.weak.length} ô tô mờ hoặc tẩy chưa sạch`);
  if (es && !es.done) flags.push('Tự luận: ' + es.label.toLowerCase()); if (r.omr === false && mc) flags.push('Chưa có phiếu trắc nghiệm');
  return { ...a, g, key, st, es, flags, need: (flags.length > 0 && !r.seen) || (es && !es.done), name: st?.name || r.name || '', cls: st?.cls || r.cls || '', total: (es && !es.done) || (r.omr === false && mc) || (g.total === null && !only) ? null : (g.total || 0) + (r.tl || 0) };
}

/* ---------- hộp thoại ---------- */
function ask(html, small = true) { dlg.className = small ? 's' : ''; dlg.innerHTML = `<form method="dialog">${html}</form>`; dlg.showModal(); return new Promise(ok => { dlg.onclose = () => ok({ v: dlg.returnValue, form: $('form', dlg) }); dlg.returnValue = ''; }); }
const sure = async (t, b) => (await ask(`<h2>${t}</h2><p>${b}</p><div class="row"><button value="ok" class="del">Xoá</button><button value="">Giữ lại</button></div>`)).v === 'ok';

/* ---------- điều hướng ---------- */
let stopCam = () => { };
async function route() {
  stopCam(); if (dlg.open) dlg.close();
  const [, p, id, tab = 'de', sub] = location.hash.split('/');
  if (p === 'huong-dan') return guide();
  if (p === 'ky') { E = (await db.all()).find(e => e.id === id); if (!E) { location.hash = '#/'; return; } return exam(tab, sub); }
  home();
}
addEventListener('hashchange', () => { route(); scrollTo(0, 0); });

async function home() {
  const all = (await db.all()).sort((a, b) => b.at - a.at);
  main.innerHTML = `<div class="home"><div><h1>Trộn đề, in phiếu, chấm bài</h1><p class="muted">Mỗi bài kiểm tra là một kỳ. Đáp án, phiếu, bài chấm và bảng điểm của kỳ đó nằm chung một chỗ.</p>
  <div class="drop" id="drop"><h2>Bắt đầu từ file đề gốc</h2><p>Thả file Word .docx hoặc LaTeX .tex vào đây</p><button class="pri" id="open">Chọn file đề</button></div>
  <p style="margin-top:20px">Đã có đề và đáp án sẵn, chỉ cần chấm? <button class="txt" id="blank">Tạo kỳ và nhập đáp án</button></p></div>
  <div><h2>Kỳ kiểm tra của tôi</h2>${all.length ? `<ul class="exams">${all.map(e => `<li><a href="#/ky/${e.id}/${e.results.length ? 'ket-qua' : 'de'}"><b>${esc(e.name)}</b><span class="muted small">${esc(e.date)}, ${Object.keys(e.keys).length} mã đề, ${e.results.length} bài đã chấm</span></a><button class="txt del" data-x="${e.id}" aria-label="Xoá ${esc(e.name)}">Xoá</button></li>`).join('')}</ul>` : '<p class="muted">Chưa có kỳ nào. Chọn file đề ở bên để tạo kỳ đầu tiên.</p>'}
  <div class="row" style="margin-top:16px"><button class="txt" id="bk"${all.length ? '' : ' disabled'}>Sao lưu ra file</button><button class="txt" id="rs">Khôi phục từ file</button></div></div></div>`;
  const load = async f => { if (!f) return; try { const s = await readSrc(f); E = newExam(f.name.replace(/\.\w+$/, '')); if (s.eng) E.subject = 'Tiếng Anh'; src.set(E.id, s); await keep(); location.hash = `#/ky/${E.id}/de`; } catch (e) { toast(e.message); } };
  $('#open').onclick = async () => load((await pick('.docx,.tex'))[0]);
  const d = $('#drop'); d.ondragover = e => { e.preventDefault(); d.classList.add('on'); }; d.ondragleave = () => d.classList.remove('on'); d.ondrop = e => { e.preventDefault(); d.classList.remove('on'); load(e.dataTransfer.files[0]); };
  $('#blank').onclick = async () => { E = newExam(); await keep(); location.hash = `#/ky/${E.id}/de`; };
  main.querySelectorAll('[data-x]').forEach(b => b.onclick = async () => { const e = all.find(x => x.id === b.dataset.x); if (await sure('Xoá kỳ này?', `“${esc(e.name)}” cùng ${e.results.length} bài đã chấm sẽ mất hẳn, không lấy lại được.`)) { for (const r of e.results) { await db.delImg(r.id); for (const p of r.essay?.pages || []) await db.delImg(p.id); } await db.del(e.id); home(); } });
  $('#bk').onclick = () => { save(JSON.stringify({ app: 'hoasen-chambai', exams: all }), `sao-luu-chambai-${new Date().toISOString().slice(0, 10)}.json`); toast('Đã sao lưu đáp án, danh sách và điểm. Ảnh phiếu không nằm trong file này.'); };
  $('#rs').onclick = async () => { const [f] = await pick('.json'); if (!f) return; try { const j = JSON.parse(await f.text()); if (j.app !== 'hoasen-chambai') throw 0; const have = new Set(all.map(e => e.id)); let n = 0; for (const e of j.exams) if (!have.has(e.id)) { await db.put({ ...newExam(), ...e }); n++; } toast(`Đã khôi phục ${n} kỳ. Kỳ đang có sẵn được giữ nguyên.`); home(); } catch { toast('File này không phải bản sao lưu của HOASEN-CHAMBAI'); } };
}

async function readSrc(f) {
  if (/\.docx$/i.test(f.name)) { const m = await openWord(await f.arrayBuffer()); return { name: f.name, m, eng: m.english, over: {} }; }
  if (/\.tex$/i.test(f.name)) return { name: f.name, m: openTex(await f.text()), over: {} };
  throw new Error(/\.doc$/i.test(f.name) ? 'File .doc đời cũ: mở bằng Word rồi lưu lại thành .docx' : 'Chỉ nhận file .docx hoặc .tex');
}

const TABS = [['de', 'Đề, đáp án'], ['phieu', 'In phiếu'], ['cham', 'Chấm bài'], ['tu-luan', 'Tự luận'], ['ket-qua', 'Kết quả']];
function exam(tab, sub) {
  main.innerHTML = `<div class="row sp"><h1 style="overflow-wrap:anywhere">${esc(E.name)}</h1><button class="txt" id="info">Sửa thông tin</button></div>
  <nav class="tabs" aria-label="Các bước">${TABS.map(([k, t]) => `<a href="#/ky/${E.id}/${k}"${k === tab ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav><div id="t"></div>`;
  $('#info').onclick = async () => {
    const { v, form } = await ask(`<h2>Thông tin kỳ kiểm tra</h2><div class="grid" style="margin-bottom:18px">${[['name', 'Tên kỳ'], ['subject', 'Môn'], ['school', 'Trường'], ['date', 'Ngày kiểm tra']].map(([k, l]) => `<label class="f">${l}<input name="${k}" value="${esc(E[k])}"></label>`).join('')}</div><button class="pri" value="ok">Lưu</button> <button value="">Đóng</button>`);
    if (v === 'ok') { for (const k of ['name', 'subject', 'school', 'date']) E[k] = form.elements[k].value.trim(); E.name ||= 'Kỳ kiểm tra'; await keep(); exam(tab); }
  };
  ({ de: tabDe, phieu: tabPhieu, cham: tabCham, 'tu-luan': x => TL.tab(x, sub), 'ket-qua': tabKQ }[tab] || tabDe)($('#t'));
}

/* ---------- 1. Đề và đáp án ---------- */
const NM = { p1: 'Phần I', p2: 'Phần II', p3: 'Phần III', tl: 'Tự luận' };
function tabDe(el) {
  const s = src.get(E.id), codes = Object.keys(E.keys);
  el.innerHTML = `<section id="mix">${s ? '' : `<div class="drop"><h2>${codes.length ? 'Trộn lại từ file khác' : 'Trộn đề từ file gốc'}</h2><p>Word .docx hoặc LaTeX .tex</p><button class="${codes.length ? '' : 'pri'}" id="open">Chọn file đề</button></div>`}</section>
  <section><div class="row sp"><h2>Đáp án các mã đề</h2><div class="row"><button class="txt" id="kin">Nhập từ Excel</button><button class="txt" id="kout"${codes.length ? '' : ' disabled'}>Tải file Excel</button><button class="txt" id="kadd">Thêm mã đề</button></div></div>
  ${codes.length ? `<div class="tw"><table class="key"><thead><tr><th>Mã đề</th><th>Phần I</th><th>Phần II</th><th>Phần III</th><th></th></tr></thead><tbody>${codes.map(c => { const k = E.keys[c]; return `<tr data-c="${esc(c)}"><td><b>${esc(c)}</b></td><td><input aria-label="Phần I mã ${esc(c)}" data-p="p1" value="${esc(k.p1.some(x => x.length > 1) ? k.p1.join(' ') : k.p1.map(x => x || '_').join(''))}"></td><td><input aria-label="Phần II mã ${esc(c)}" data-p="p2" value="${esc(k.p2.join(' '))}"></td><td><input aria-label="Phần III mã ${esc(c)}" data-p="p3" value="${esc(k.p3.join('; '))}"></td><td><button class="txt del" data-d>Xoá</button></td></tr>`; }).join('')}</tbody></table></div>
  <p class="muted small" style="margin-top:10px">Phần I gõ liền: ABCD. Phần II mỗi câu 4 chữ: ĐSSĐ. Phần III cách nhau bằng dấu chấm phẩy. Dấu * là huỷ câu và cho điểm cả lớp. Sửa đáp án thì mọi bài đã chấm được tính lại ngay.</p>` : '<p class="muted">Chưa có đáp án. Trộn đề ở trên thì đáp án tự vào đây, hoặc thầy cô nhập từ Excel.</p>'}</section>
  <section><h2>Thang điểm</h2><div class="grid" id="pts"><label class="f">Phần I, mỗi câu<input inputmode="decimal" data-k="p1" value="${vn(E.pts.p1)}"></label>${[1, 2, 3, 4].map(i => `<label class="f">Phần II, đúng ${i} ý<input inputmode="decimal" data-k="${i}" value="${vn(E.pts.p2[i])}"></label>`).join('')}<label class="f">Phần III, mỗi câu<input inputmode="decimal" data-k="p3" value="${vn(E.pts.p3)}"></label></div><p id="mx" class="muted" style="margin-top:12px"></p></section>`;
  const mx = () => { const n = count(E); $('#mx').textContent = codes.length ? `Điểm trắc nghiệm tối đa: ${vn(n.p1 * E.pts.p1 + n.p2 * E.pts.p2[4] + n.p3 * E.pts.p3)}` : ''; }; mx();
  $('#pts').onchange = e => { const k = e.target.dataset.k, v = toF(e.target.value); if (k[0] === 'p') E.pts[k] = v; else E.pts.p2[k] = v; keep(); mx(); };
  $('#open') && ($('#open').onclick = async () => { const [f] = await pick('.docx,.tex'); if (!f) return; try { src.set(E.id, await readSrc(f)); tabDe(el); } catch (e) { toast(e.message); } });
  if (s) mixer($('#mix'), s, el);
  el.querySelectorAll('.key input').forEach(i => i.onchange = () => {
    const k = E.keys[i.closest('tr').dataset.c], v = i.value.trim().toUpperCase();
    if (i.dataset.p === 'p1') k.p1 = v ? (/\s/.test(v) ? v.split(/\s+/) : v.split('')).map(x => x === '_' ? '' : x) : [];
    if (i.dataset.p === 'p2') { const a = v ? v.replace(/D/g, 'Đ').split(/[\s;,]+/) : []; if (a.some(x => x !== '*' && !/^[ĐS*-]{4}$/.test(x))) { toast('Mỗi câu Phần II cần đúng 4 chữ Đ hoặc S'); i.classList.add('no'); return; } k.p2 = a; }
    if (i.dataset.p === 'p3') k.p3 = v ? v.split(';').map(x => x.split('|').map(y => y.trim() === '*' ? '*' : normNum(y)).join('|')) : [];
    keep(); mx(); toast('Đã lưu đáp án');
  });
  el.querySelectorAll('[data-d]').forEach(b => b.onclick = async () => { const c = b.closest('tr').dataset.c; if (await sure(`Xoá đáp án mã ${esc(c)}?`, 'Các bài làm mã này sẽ chưa có điểm cho tới khi thầy cô nhập lại đáp án.')) { delete E.keys[c]; await keep(); tabDe(el); } });
  $('#kadd').onclick = async () => { const { v, form } = await ask('<h2>Thêm mã đề</h2><label class="f">Mã đề, tối đa 4 chữ số<input name="c" inputmode="numeric" maxlength="4" required></label><p></p><button class="pri" value="ok">Thêm</button> <button value="" formnovalidate>Đóng</button>'); const c = form.elements.c.value.replace(/\D/g, ''); if (v === 'ok' && c) { E.keys[c] ??= { p1: [], p2: [], p3: [] }; await keep(); tabDe(el); } };
  $('#kout').onclick = async () => { const X = await xl(); save(new Blob([X.write(keyBook(X), { type: 'array', bookType: 'xlsx' })]), `Dap an ${fname(E.name)}.xlsx`); };
  $('#kin').onclick = async () => {
    const [f] = await pick('.xlsx,.xls,.csv'); if (!f) return; const X = await xl();
    try {
      const wb = X.read(await f.arrayBuffer()), rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' }), h = rows.findIndex(r => r.slice(1).some(c => /^\s*\d{1,4}\s*$/.test(c)) && /câu|phần/i.test(r.join(' ')));
      if (h < 0) throw 0; const cols = rows[h].map((c, i) => [i, String(c).trim()]).filter(([i, c]) => i && /^\d{1,4}$/.test(c)); const ks = {}; cols.forEach(([, c]) => ks[c] = { p1: [], p2: [], p3: [] });
      const tf = {}; for (const r of rows.slice(h + 1)) cols.forEach(([i, c]) => { const v = String(r[i]).trim().toUpperCase(); if (!v) return; const t = v.replace(/D/g, 'Đ'); if (/^[A-D]$/.test(v) && !/II/.test(r[0])) ks[c].p1.push(v); else if (/^[ĐS]{4}$/.test(t)) ks[c].p2.push(t); else if (/^[ĐS]$/.test(t)) (tf[c] ??= []).push(t); else ks[c].p3.push(normNum(v)); });
      for (const c in tf) for (let i = 0; i + 3 < tf[c].length; i += 4) ks[c].p2.push(tf[c].slice(i, i + 4).join(''));
      Object.assign(E.keys, ks); await keep(); tabDe(el); toast(`Đã nhập đáp án ${cols.length} mã đề`);
    } catch { toast('Chưa đọc được. File cần hàng tiêu đề: Phần, Câu, rồi từng mã đề, ví dụ 101, 102.'); }
  };
}
function keyBook(X, keys = E.keys) {
  const cs = Object.keys(keys), n = count({ keys }), rows = [['Phần', 'Câu', ...cs]];
  for (const [p, t] of [['p1', 'I'], ['p2', 'II'], ['p3', 'III']]) for (let i = 0; i < n[p]; i++) rows.push([t, i + 1, ...cs.map(c => keys[c][p][i] ?? '')]);
  const wb = X.utils.book_new(), ws = X.utils.aoa_to_sheet(rows); ws['!cols'] = [{ wch: 7 }, { wch: 6 }, ...cs.map(() => ({ wch: 9 }))]; X.utils.book_append_sheet(wb, ws, 'Dap an');
  if (cs.some(c => keys[c].map)) { const r2 = [['Phần', 'Câu trong mã đề', ...cs.map(c => `${c}: câu gốc`)]]; for (const [p, t] of [['p1', 'I'], ['p2', 'II'], ['p3', 'III']]) for (let i = 0; i < n[p]; i++) r2.push([t, i + 1, ...cs.map(c => keys[c].map?.[p][i] ?? '')]); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(r2), 'Doi chieu cau goc'); }
  return wb;
}
const o = { n: 4, start: 1001, step: 1, q: true, a: true, bal: true, sec: true, rq: false };
const KIND = { cloze: ['Điền chỗ trống', 'giữ thứ tự câu theo đoạn văn'], cloze0: ['Điền chỗ trống', 'giữ thứ tự câu theo đoạn văn'], arrange: ['Sắp xếp câu', 'đảo câu'], reading: ['Đọc hiểu', ''], single: ['Câu rời', 'đảo câu'] };
function mixer(box, s, el) {
  const mode = { mode: (o.q ? 1 : 0) + (o.a ? 2 : 0), eng: s.eng, sec: o.sec, rq: o.rq }, qs = s.m.analyse(mode); qs.forEach((q, i) => { if (s.over[i] !== undefined) q.ans = s.over[i]; });
  const c = { p1: 0, p2: 0, p3: 0, tl: 0 }; qs.forEach(q => q.no = ++c[q.type]); const w = warnings(qs, s.eng);
  const how = x => x.essay ? 'giữ nguyên' : [x.qs.some(q => q.order) ? 'đảo câu' : x.kind.startsWith('cloze') ? KIND.cloze[1] : 'giữ thứ tự câu', x.qs.some(q => q.opts) ? 'đảo phương án' : '', x.qs.some(q => q.move) ? 'đổi chỗ cả bài' : ''].filter(Boolean).join(', ');
  const part = p => c[p] ? `<h3>${s.eng ? 'Trắc nghiệm' : NM[p]}</h3><div class="ans${p === 'p1' ? '' : ' w'}" style="margin-bottom:18px">${qs.map((q, i) => q.type === p ? `<label><span>${q.no}</span><input data-i="${i}" value="${esc(q.ans)}"${q.ans ? '' : ' class="no"'}></label>` : '').join('')}</div>` : '';
  box.innerHTML = `<div class="row sp"><h2>Đọc từ ${esc(s.name)}</h2><button class="txt" id="other">Chọn file khác</button></div>
  ${s.m.kind === 'docx' ? `<div class="row" role="radiogroup" aria-label="Kiểu đề" style="gap:4px 28px;margin-bottom:10px"><b>Kiểu đề</b><label class="c"><input type="radio" name="eng" value=""${s.eng ? '' : ' checked'}>Toán và các môn khác</label><label class="c"><input type="radio" name="eng" value="1"${s.eng ? ' checked' : ''}>Tiếng Anh</label></div>` : ''}
  ${qs.length ? `<p>Tìm thấy ${['p1', 'p2', 'p3', 'tl'].filter(k => c[k]).map(k => `${s.eng && k === 'p1' ? 'trắc nghiệm' : NM[k]} ${c[k]} câu`).join(', ')}.</p>${s.eng ? `<div class="tw" style="margin-bottom:18px"><table><thead><tr><th>Bài</th><th>Dạng</th><th>Câu</th><th>Cách trộn</th></tr></thead><tbody>${qs.secs.map((x, i) => `<tr><td>${i + 1}</td><td>${x.essay ? 'Tự luận' : KIND[x.kind][0]}</td><td>${x.lo === x.hi ? x.lo : `${x.lo} đến ${x.hi}`}</td><td>${how(x)}</td></tr>`).join('')}</tbody></table></div>` : ''}` : '<div class="warn">Không tìm thấy câu hỏi nào. File Word cần gõ tay “Câu 1.” hoặc “Question 1.”, không dùng đánh số tự động. File LaTeX cần môi trường ex.</div>'}
  ${w.length ? `<div class="warn"><b>Thầy cô xem lại ${w.length} chỗ</b><ul>${w.slice(0, 12).map(x => `<li>${esc(x)}</li>`).join('')}${w.length > 12 ? `<li>và ${w.length - 12} chỗ khác</li>` : ''}</ul></div>` : ''}
  <details${w.length ? ' open' : ''} style="margin-bottom:20px"><summary style="cursor:pointer;font-weight:600;padding:8px 0">Đáp án đề gốc, sửa được ngay tại đây</summary>${part('p1')}${part('p2')}${part('p3')}</details>
  <div class="grid"><label class="f">Số mã đề<input type="number" id="n" min="1" max="24" value="${o.n}"></label><label class="f">Mã đầu tiên<input type="number" id="start" min="0" max="9999" value="${o.start}"></label><label class="f">Bước nhảy<input type="number" id="step" min="1" max="100" value="${o.step}"></label></div>
  <div class="row" style="margin:12px 0 18px;gap:6px 28px"><label class="c"><input type="checkbox" id="q"${o.q ? ' checked' : ''}>${s.eng ? 'Đảo câu rời và câu sắp xếp' : 'Đảo thứ tự câu'}</label>${s.eng ? `<label class="c"><input type="checkbox" id="rq"${o.rq ? ' checked' : ''}>Đảo câu trong bài đọc hiểu</label><label class="c"><input type="checkbox" id="sec"${o.sec ? ' checked' : ''}>Đổi chỗ các bài, đoạn văn đi cùng câu hỏi</label>` : ''}<label class="c"><input type="checkbox" id="a"${o.a ? ' checked' : ''}>${s.eng ? 'Đảo phương án' : 'Đảo phương án và ý a, b, c, d'}</label><label class="c"><input type="checkbox" id="bal"${o.bal ? ' checked' : ''}>Chia đều đáp án A, B, C, D</label></div>
  <button class="pri" id="go"${qs.length ? '' : ' disabled'}>Trộn và tải trọn bộ</button>`;
  $('#other').onclick = () => { src.delete(E.id); tabDe(el); };
  for (const k of ['n', 'start', 'step']) $('#' + k).onchange = e => o[k] = Math.min(+e.target.max, Math.max(+e.target.min, Math.round(+e.target.value) || 0));
  box.querySelectorAll('[name=eng]').forEach(x => x.onchange = () => { s.eng = !!x.value; s.over = {}; if (['Toán', 'Tiếng Anh'].includes(E.subject)) { E.subject = s.eng ? 'Tiếng Anh' : 'Toán'; keep(); } mixer(box, s, el); });
  for (const k of ['q', 'a', 'bal', ...(s.eng ? ['rq', 'sec'] : [])]) $('#' + k).onchange = e => { o[k] = e.target.checked; if (k !== 'bal') mixer(box, s, el); };
  box.querySelectorAll('.ans input').forEach(i => i.onchange = () => { const q = qs[i.dataset.i], v = i.value.trim().toUpperCase(); const r = q.type === 'p1' ? (/^[A-D]$/.test(v) && 'ABCD'.indexOf(v) < (q.n || 4) ? v : '') : q.type === 'p2' ? (/^[ĐDS]{4}$/.test(v) ? v.replace(/D/g, 'Đ') : '') : normNum(v); s.over[i.dataset.i] = r; if (!r) toast(q.type === 'p2' ? 'Cần đúng 4 chữ Đ hoặc S' : 'Đáp án chưa đúng dạng'); const open = $('details', box).open; mixer(box, s, el); $('details', box).open = open; });
  $('#go').onclick = async e => {
    const cs = Array.from({ length: o.n }, (_, i) => String(o.start + i * o.step)); if (cs.some(x => x.length > 4)) return toast('Mã đề tối đa 4 chữ số');
    if (Object.keys(E.keys).length && E.results.length && !(await sure('Thay đáp án cũ?', 'Kỳ này đã có bài chấm. Trộn lại sẽ bỏ đáp án của các mã cũ, điểm các bài đã chấm có thể đổi.'))) return;
    const b = $('#go'); b.disabled = true;
    try {
      const r = rng(crypto.getRandomValues(new Uint32Array(1))[0]), zip = new JSZip(), keys = {}, ext = s.m.kind, X = await xl();
      for (const c of cs) {
        b.textContent = `Đang trộn mã ${c}…`; await new Promise(k => setTimeout(k));
        const pl = plan(qs, r, o.bal); keys[c] = keyOf(qs, pl);
        zip.file(`De hoc sinh/De ${c}.${ext}`, await s.m.build(mode, pl, c, false, qs)); zip.file(`De co dap an/De ${c} co dap an.${ext}`, await s.m.build(mode, pl, c, true, qs));
      }
      zip.file('Dap an.xlsx', X.write(keyBook(X, keys), { type: 'array', bookType: 'xlsx' })); E.keys = keys; await keep();
      save(await zip.generateAsync({ type: 'blob' }), `${fname(E.name)}.zip`); tabDe(el); toast(`Đã trộn ${cs.length} mã. Đáp án đã nạp sẵn để chấm.`);
    } catch (err) { console.error(err); b.disabled = false; b.textContent = 'Trộn và tải trọn bộ'; toast('Trộn chưa được: ' + err.message); }
  };
}

/* ---------- 2. In phiếu ---------- */
const p = { size: 'A4', who: 'blank', copies: 1, code: false, kind: 'tn', back: true };
function tabPhieu(el) {
  const codes = Object.keys(E.keys), base = { title: E.name, subject: E.subject, school: E.school, date: E.date, n: nq() }; if (!E.roster.length) p.who = 'blank';
  const cls = [...new Set(E.roster.map(s => s.cls))];
  el.innerHTML = `<div class="two"><div><section><h2>Danh sách lớp</h2><p>${E.roster.length ? `${E.roster.length} học sinh${cls.filter(Boolean).length ? ', lớp ' + esc(cls.join(', ')) : ''}.` : 'Có danh sách thì phiếu in sẵn họ tên và SBD, khi chấm tự ghép tên. Không có vẫn in phiếu trắng được.'}</p><div class="row"><button id="in">${E.roster.length ? 'Thay danh sách' : 'Nhập từ Excel'}</button><button class="txt" id="tpl">Tải file mẫu</button></div></section>
  <section><h2>In phiếu</h2><div class="row" style="gap:4px 28px;margin-bottom:8px"><label class="c"><input type="radio" name="kind" value="tn"${p.kind === 'tn' ? ' checked' : ''}>Phiếu trắc nghiệm</label><label class="c"><input type="radio" name="kind" value="tl"${p.kind === 'tl' ? ' checked' : ''}>Giấy làm bài tự luận</label></div>${p.kind === 'tl' ? `<label class="c"><input type="checkbox" id="back"${p.back ? ' checked' : ''}>Kèm mặt sau, in hai mặt</label>` : ''}<label class="c"><input type="radio" name="who" value="blank"${p.who === 'blank' ? ' checked' : ''}>Phiếu trắng</label><label class="c"><input type="radio" name="who" value="roster"${p.who === 'roster' ? ' checked' : ''}${E.roster.length ? '' : ' disabled'}>Mỗi học sinh một phiếu có sẵn tên và SBD</label>
  <label class="c"><input type="checkbox" id="code"${p.code ? ' checked' : ''}${codes.length ? '' : ' disabled'}>Tô sẵn mã đề, xoay vòng ${esc(codes.join(', '))}</label>
  <div class="grid" style="margin:14px 0 18px"><label class="f">Khổ giấy<select id="size"><option value="A4">A4, một phiếu</option>${p.kind === 'tl' ? '' : `<option value="A5"${p.size === 'A5' ? ' selected' : ''}>A4 ngang, hai phiếu A5</option>`}</select></label><label class="f">Số phiếu trắng<input type="number" id="copies" min="1" max="200" value="${p.copies}"></label></div>
  <button class="pri" id="pr">In hoặc lưu PDF</button><p class="muted small" style="margin-top:12px">Trong hộp thoại in, chọn tỉ lệ 100%, lề “Không có”. Đừng để máy in cắt mất các ô vuông đen.</p></section></div><div class="sheet" id="pv"></div></div>`;
  const essay = p.kind === 'tl' ? 1 : 0, list = () => (p.who === 'roster' ? E.roster : Array(p.copies).fill(null)).flatMap((st, i) => [sheetSVG({ ...base, essay, student: st, code: p.code && codes.length ? codes[i % codes.length] : '' }), ...(essay && p.back ? [sheetSVG({ essay: 2 })] : [])]);
  el.querySelectorAll('[name=kind]').forEach(r => r.onchange = () => { p.kind = r.value; tabPhieu(el); }); if ($('#back')) $('#back').onchange = e => p.back = e.target.checked;
  const pv = () => $('#pv').innerHTML = sheetSVG({ ...base, essay, student: p.who === 'roster' ? E.roster[0] : null, code: p.code ? codes[0] || '' : '' }); pv();
  el.querySelectorAll('[name=who]').forEach(r => r.onchange = () => { p.who = r.value; pv(); }); $('#code').onchange = e => { p.code = e.target.checked; pv(); }; $('#size').onchange = e => p.size = e.target.value; $('#copies').onchange = e => p.copies = Math.min(200, Math.max(1, +e.target.value || 1));
  $('#pr').onclick = () => {
    const a = list(), two = p.size === 'A5' && !essay; let h = `<style>@page{size:A4 ${two ? 'landscape' : 'portrait'};margin:0}</style>`;
    if (two) for (let i = 0; i < a.length; i += 2) h += `<div class="pg2">${a[i]}${a[i + 1] || ''}</div>`; else h += a.map(x => `<div class="pg">${x}</div>`).join('');
    $('#print').innerHTML = h; print();
  };
  $('#tpl').onclick = async () => { const X = await xl(), wb = X.utils.book_new(), ws = X.utils.aoa_to_sheet([['SBD', 'Họ và tên', 'Lớp'], ['120001', 'Nguyễn Văn An', '12A1'], ['120002', 'Trần Thị Bình', '12A1']]); ws['!cols'] = [{ wch: 12 }, { wch: 28 }, { wch: 10 }]; X.utils.book_append_sheet(wb, ws, 'Danh sach'); save(new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })]), 'Mau danh sach lop.xlsx'); };
  $('#in').onclick = async () => {
    const [f] = await pick('.xlsx,.xls,.csv'); if (!f) return; const X = await xl(), wb = X.read(await f.arrayBuffer()), out = [];
    for (const nm of wb.SheetNames) {
      const rows = X.utils.sheet_to_json(wb.Sheets[nm], { header: 1, raw: false, defval: '' }), h = rows.findIndex(r => r.some(c => /họ.*tên|họ đệm|ho va ten|^\s*tên\s*$/i.test(c))); if (h < 0) continue;
      const f1 = re => rows[h].findIndex(c => re.test(String(c).trim())), N = f1(/họ.*tên|họ đệm|ho va ten|^họ$/i), T = f1(/^tên$/i), S = f1(/sbd|số báo danh/i), L = f1(/^lớp/i);
      rows.slice(h + 1).forEach(r => { const name = [N, T].filter((v, i, a) => v >= 0 && a.indexOf(v) === i).map(i => String(r[i]).trim()).filter(Boolean).join(' '); if (!name) return; out.push({ sbd: S >= 0 ? String(r[S]).replace(/\D/g, '') : '', name, cls: L >= 0 ? String(r[L]).trim() : wb.SheetNames.length > 1 ? nm : '' }); });
    }
    if (!out.length) return toast('Không thấy cột “Họ và tên” trong file'); let auto = 0; out.forEach((s, i) => { if (!s.sbd) { s.sbd = String(100001 + i); auto++; } });
    const ids = out.map(s => sid(s.sbd)), dup = ids.length - new Set(ids).size, long = out.filter(s => s.sbd.length > 8).length; E.roster = out; p.who = 'roster'; await keep(); tabPhieu(el);
    toast(`Đã nhập ${out.length} học sinh${auto ? `, tự đánh SBD cho ${auto} em` : ''}${dup ? `. Có ${dup} SBD bị trùng, thầy cô kiểm tra lại` : ''}${long ? `. Có ${long} SBD dài quá 8 số` : ''}`);
  };
}

/* ---------- 3. Chấm bài ---------- */
let dupAll = '';
const pic = (img, loc) => { const f = flatten(img, loc), c = document.createElement('canvas'); c.width = f.width; c.height = f.height; c.getContext('2d').putImageData(f, 0, 0); return c.toDataURL('image/jpeg', .72); };
async function addPaper(sc, img) {
  const r = { id: uid(), ids: sc.ids, weak: sc.weak, t: Date.now() }, a = view(r), old = sid(a.sbd) && !/[?_]/.test(a.sbd) ? E.results.find(x => sid(decode(x.ids, nq()).sbd) === sid(a.sbd)) : null;
  if (old?.omr === false) { delete old.omr; delete old.hand; delete old.seen; old.ids = sc.ids; old.weak = sc.weak; await db.putImg(old.id, pic(img, sc.loc)); await keep(); return old; }
  if (old) {
    let v = dupAll; if (!v) { const x = await ask(`<h2>SBD ${esc(a.sbd)} đã có bài chấm</h2><p>${esc(a.name)} đang có điểm ${vn(view(old).total) || 'chưa rõ'}, bài vừa quét được ${vn(a.total) || 'chưa rõ'}.</p><label class="c"><input type="checkbox" name="all">Làm giống vậy với các bài trùng sau</label><div class="row" style="margin-top:12px"><button class="pri" value="new">Thay bài cũ</button><button value="both">Giữ cả hai</button><button value="skip">Bỏ bài vừa quét</button></div>`); v = x.v || 'skip'; if (x.form.elements.all.checked) dupAll = v; }
    if (v === 'skip') return null; if (v === 'new') { E.results = E.results.filter(x => x !== old); await db.delImg(old.id); r.tl = old.tl; r.essay = old.essay; }
  }
  E.results.push(r); await db.putImg(r.id, pic(img, sc.loc)); await keep(); return r;
}
const say = r => { const v = view(r); return `${v.name || (v.sbd ? 'SBD ' + v.sbd : 'Chưa rõ SBD')}, mã ${v.code || '?'}: ${v.total === null ? 'chưa có đáp án mã này' : vn(v.total) + ' điểm'}${v.need ? ' (cần xem lại)' : ''}`; };
async function bitmap(f) { const b = await createImageBitmap(f), k = Math.min(1, 2600 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0, c.width, c.height); b.close?.(); return x.getImageData(0, 0, c.width, c.height); }
async function* pages(files) {
  for (const f of files) {
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') { yield [f.name, () => bitmap(f)]; continue; }
    const P = await lib('vendor/pdf.min.js', 'pdfjsLib'); P.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; const d = await P.getDocument({ data: await f.arrayBuffer() }).promise;
    for (let i = 1; i <= d.numPages; i++) yield [`${f.name} trang ${i}`, async () => { const g = await d.getPage(i), v0 = g.getViewport({ scale: 1 }), v = g.getViewport({ scale: 1700 / Math.min(v0.width, v0.height) }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; const x = c.getContext('2d', { willReadFrequently: true }); await g.render({ canvasContext: x, viewport: v }).promise; return x.getImageData(0, 0, c.width, c.height); }];
  }
}
const TL = essayModule({ $, esc, vn, toF, uid, toast, ask, sure, db, keep, view, pick, pages, sid, nq, addPaper, save, fname, get E() { return E; } });
function tabCham(el) {
  dupAll = '';
  el.innerHTML = `${Object.keys(E.keys).length ? '' : `<div class="warn">Kỳ này chưa có đáp án nên bài quét vào chưa có điểm. <a href="#/ky/${E.id}/de">Nhập đáp án</a></div>`}
  <div class="row" style="margin-bottom:20px"><button class="pri" id="cam">Mở camera</button><button id="up">Tải ảnh hoặc PDF</button><button id="hand">Nhập tay một bài</button></div>
  <div id="box"></div><section style="margin-top:24px"><h2>Vừa chấm</h2><ul class="exams" id="log"></ul><p class="muted" id="none">${E.results.length ? `Kỳ này đã có ${E.results.length} bài. ` : ''}Chỉ chấm được phiếu in từ trang này, chưa đọc phiếu mẫu khác.</p></section>`;
  const log = (t, id, bad) => { const li = document.createElement('li'); li.innerHTML = `<a href="#" ${id ? '' : 'aria-disabled="true"'}><b>${esc(t)}</b></a>`; $('a', li).onclick = e => { e.preventDefault(); const r = E.results.find(x => x.id === id); if (r) review(r, () => { const x = E.results.includes(r); $('b', li).textContent = x ? say(r) : 'Đã xoá'; }); }; if (bad) $('b', li).style.color = 'var(--bad)'; $('#log').prepend(li); };
  $('#hand').onclick = async () => { const r = { id: uid(), ids: [], weak: [], t: Date.now(), hand: true }; E.results.push(r); await review(r, () => { if (!r.ids.length) E.results = E.results.filter(x => x !== r); else if (E.results.includes(r)) log(say(r), r.id); keep(); }); };
  $('#up').onclick = async () => {
    const fs = await pick('image/*,.pdf', true); if (!fs.length) return; stopCam(); let ok = 0, bad = 0, tl = 0; const b = $('#box'), take = TL.intake();
    try { for await (const [nm, get] of pages(fs)) { b.innerHTML = `<p role="status">Đang chấm ${esc(nm)}, xong ${ok} bài…</p>`; await new Promise(k => setTimeout(k)); try { const img = await get(), sc = scan(img, nq()); if (!sc) throw new Error('không thấy đủ ô vuông đen ở góc phiếu'); if (sc.type) { if (await take(img)) tl++; continue; } const x = await take(img), r = x?.r; if (r) { ok++; log(say(r), r.id); } } catch (e) { bad++; log(`${nm}: ${e.message}`, null, true); } } } catch (e) { toast('Không mở được file: ' + e.message); }
    b.innerHTML = `<p role="status">Xong ${ok} bài${tl ? `, nhận ${tl} trang tự luận (chấm ở thẻ Tự luận)` : ''}${bad ? `, ${bad} ảnh chưa đọc được` : ''}. <a href="#/ky/${E.id}/ket-qua">Xem bảng điểm</a></p>`;
  };
  $('#cam').onclick = () => camera($('#box'), log);
}
let ac; const beep = f => { try { ac ??= new AudioContext(); const s = ac.createOscillator(), g = ac.createGain(); s.frequency.value = f; g.gain.setValueAtTime(.2, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + .18); s.connect(g).connect(ac.destination); s.start(); s.stop(ac.currentTime + .2); } catch { } };
async function camera(box, log) {
  stopCam(); let st, face = 'environment', live = true, lock;
  const open = async () => { st?.getTracks().forEach(t => t.stop()); st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: face }, resizeMode: { ideal: 'none' }, width: { ideal: 1920 }, height: { ideal: 1080 } } }); };
  try { await open(); } catch { box.innerHTML = '<div class="warn">Không mở được camera. Thầy cô cho phép trang dùng camera trong trình duyệt, hoặc chụp ảnh rồi bấm “Tải ảnh hoặc PDF”. Mở link trong Zalo, Facebook thường bị chặn camera, nên mở bằng Chrome hoặc Safari.</div>'; return; }
  if (!box.isConnected) { st.getTracks().forEach(t => t.stop()); return; }
  box.innerHTML = '<div class="cam"><video playsinline muted autoplay></video><svg></svg><div class="st" role="status">Đưa cả tờ phiếu vào khung</div></div><div class="row" style="margin-top:12px"><button id="fs">Toàn màn hình</button><button id="fl">Bật đèn</button><button id="sw">Đổi camera</button><button id="off">Tắt camera</button></div>';
  const v = $('video', box), sv = $('svg', box), S = $('.st', box), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); v.srcObject = st;
  navigator.wakeLock?.request('screen').then(l => { lock = l; if (!live) l.release(); }).catch(() => { });
  stopCam = () => { live = false; st.getTracks().forEach(t => t.stop()); lock?.release(); if (document.fullscreenElement) document.exitFullscreen(); box.innerHTML = ''; stopCam = () => { }; };
  const torch = () => $('#fl', box).hidden = !st.getVideoTracks()[0].getCapabilities?.().torch; torch(); let lit = false;
  $('#fl', box).onclick = e => { lit = !lit; st.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: lit }] }); e.target.textContent = lit ? 'Tắt đèn' : 'Bật đèn'; };
  $('#sw', box).onclick = async () => { face = face === 'environment' ? 'user' : 'environment'; try { await open(); v.srcObject = st; torch(); } catch { toast('Máy chỉ có một camera'); } }; $('#off', box).onclick = () => stopCam();
  const fs = $('#fs', box); fs.hidden = !document.fullscreenEnabled; fs.onclick = () => $('.cam', box).requestFullscreen();
  let last = '', done = '', hold = 0;
  while (live) {
    await new Promise(k => setTimeout(k, 120)); if (!live) break; if (v.readyState < 2 || dlg.open) continue;
    const k = Math.min(1, 1920 / Math.max(v.videoWidth, v.videoHeight)); c.width = v.videoWidth * k; c.height = v.videoHeight * k; x.drawImage(v, 0, 0, c.width, c.height);
    const img = x.getImageData(0, 0, c.width, c.height); let sc = null; try { sc = scan(img, nq()); } catch { }
    sv.setAttribute('viewBox', `0 0 ${c.width} ${c.height}`); sv.innerHTML = sc ? `<polygon points="${sc.loc.corners.map(q => q.join()).join(' ')}" fill="none" stroke="#5fe0a5" stroke-width="${c.width / 200}"/>` : '';
    if (!sc) { last = ''; if (Date.now() > hold) S.textContent = 'Đưa cả tờ phiếu vào khung, thấy đủ các ô vuông đen'; continue; }
    if (sc.type) { S.textContent = 'Đây là giấy tự luận, thầy cô chụp ảnh rồi tải ở thẻ Tự luận'; continue; }
    if (sc.loc.unit < 3) { S.textContent = 'Đưa máy lại gần hơn'; last = ''; continue; }
    if (!sc.ids.length) { S.textContent = 'Phiếu này chưa tô ô nào'; continue; }
    const sig = sc.ids.join(); if (sig === done) { if (Date.now() > hold) S.textContent = 'Phiếu này chấm rồi, mời phiếu tiếp theo'; continue; }
    if (sig !== last) { last = sig; S.textContent = 'Giữ yên máy'; continue; }
    done = sig; if (document.fullscreenElement) { const w = sid(decode(sc.ids, nq()).sbd); if (E.results.some(r => sid(decode(r.ids, nq()).sbd) === w) && !dupAll) await document.exitFullscreen(); }
    const r = await addPaper(sc, img); if (!live) break;
    if (r) { const w = view(r); beep(w.need ? 440 : 880); navigator.vibrate?.(60); S.textContent = say(r); log(say(r), r.id); } else S.textContent = 'Đã bỏ qua bài trùng'; hold = Date.now() + 3500;
  }
}

/* ---------- xem và sửa một bài ---------- */
function paper(r, v, img) { // xanh: đúng, đỏ: sai, vàng: tô bất thường, vòng nét đứt: đáp án đúng bị bỏ lỡ
  const n = nq(), set = new Set(r.ids), weak = new Set(r.weak || []), G = '#1b9e4b', R = '#d32f2f', Y = '#e8a300', o = [];
  const base = img ? `<image href="${img}" width="210" height="297" preserveAspectRatio="none"/>` : sheetSVG({ title: E.name, subject: E.subject, n }).replace(/^<svg[^>]*>|<\/svg>$/g, '');
  for (const b of bubbles(n)) {
    const on = set.has(b.id); let col = '', want = false;
    const [, k, i, l] = /^([smqtn])(\d+)([a-d]?)/.exec(b.id), q = i - 1, val = b.id.slice(b.id.indexOf('-') + 1);
    if (k === 's' || k === 'm') col = on ? '#1565c0' : '';
    else if (v.key) {
      if (k === 'q') { want = (v.key.p1[q] || '').split('|').includes(val); if (on) col = (v.p1[q] || '').length > 1 ? Y : v.g.d.p1[q] ? G : R; }
      if (k === 't') { const j = 'abcd'.indexOf(l), w = v.key.p2[q]?.[j]; want = w === (val === 'S' ? 'S' : 'Đ'); if (on) col = v.p2[q]?.[j] === '*' ? Y : v.g.d.p2[q]?.[j] ? G : R; }
      if (k === 'n' && on) col = v.g.d.p3[q] ? G : R;
    } else if (on) col = '#1565c0';
    if (on && col) o.push(`<circle cx="${b.x}" cy="${b.y}" r="2.3" fill="${col}" fill-opacity="${img ? .55 : .85}" stroke="${col}" stroke-width=".5"/>`);
    else if (want) o.push(`<circle cx="${b.x}" cy="${b.y}" r="2.4" fill="none" stroke="${G}" stroke-width=".6" stroke-dasharray="1.2 .8"/>`);
    if (weak.has(b.id)) o.push(`<circle cx="${b.x}" cy="${b.y}" r="3" fill="none" stroke="${Y}" stroke-width=".8"/>`);
  }
  if (v.key) v.key.p3.slice(0, 6).forEach((k, i) => { if (!v.g.d.p3[i]) o.push(`<text x="${35.9 + i * 28.2}" y="274" font-size="3.6" font-weight="700" text-anchor="middle" fill="${G}">ĐS: ${esc(k)}</text>`); });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 297" font-family="Arial, 'Liberation Sans', sans-serif">${base}${o.join('')}`;
}
async function review(r, after = () => { }, list = null) {
  const img = r.hand ? null : await db.img(r.id); let i = list ? list.indexOf(r) : -1;
  const draw = () => {
    const v = view(r), n = nq();
    dlg.innerHTML = `<div class="rev"><div class="paper">${paper(r, v, img)}${bubbles(n).map(b => `<circle class="hit" data-b="${b.id}" cx="${b.x}" cy="${b.y}" r="2.5" fill="transparent"/>`).join('')}</svg><p class="muted small" style="margin-top:8px">Bấm vào ô tròn để tô hoặc bỏ tô. Xanh là đúng, đỏ là sai, vàng là cần xem lại, vòng nét đứt là đáp án đúng.</p></div>
    <div><div class="row sp"><h2 style="margin:0">${esc(v.name || 'Chưa rõ tên')}</h2><button class="txt" data-a="close">Đóng</button></div><p class="score">${v.total === null ? '…' : vn(v.total)}</p><p>Phần I: ${vn(v.g.s1)}, Phần II: ${vn(v.g.s2)}, Phần III: ${vn(v.g.s3)}${r.tl ? ', tự luận: ' + vn(r.tl) : ''}</p>
    ${v.flags.length ? `<div class="warn">${v.flags.map(esc).join('<br>')}${r.seen ? '' : '<br><button class="txt" data-a="seen" style="margin:6px 0 0 -10px">Đã xem, bài này ổn</button>'}</div>` : ''}
    <div class="grid" style="margin-bottom:14px"><label class="f">SBD<input data-e="sbd" inputmode="numeric" maxlength="8" value="${esc(v.sbd)}" list="ds"></label><label class="f">Mã đề<input data-e="code" inputmode="numeric" maxlength="4" value="${esc(v.code)}"></label>${v.st ? '' : `<label class="f">Họ và tên<input data-e="name" value="${esc(r.name)}"></label><label class="f">Lớp<input data-e="cls" value="${esc(r.cls)}"></label>`}${r.essay ? `<a href="#/ky/${E.id}/tu-luan/${r.id}">Mở bài tự luận</a>` : `<label class="f">Điểm tự luận<input data-e="tl" inputmode="decimal" value="${r.tl ? vn(r.tl) : ''}"></label>`}</div><datalist id="ds">${E.roster.map(s => `<option value="${esc(s.sbd)}">${esc(s.name)}</option>`).join('')}</datalist>
    <label class="f">Phần I<input data-e="p1" value="${esc(v.p1.map(a => a.length === 1 ? a : a ? '?' : '_').join(''))}"></label><label class="f" style="margin-top:10px">Phần II<input data-e="p2" value="${esc(v.p2.join(' '))}"></label><label class="f" style="margin-top:10px">Phần III<input data-e="p3" value="${esc(v.p3.join('; '))}"></label>
    <div class="row" style="margin-top:18px">${list ? `<button data-a="prev"${i > 0 ? '' : ' disabled'}>Bài trước</button><button data-a="next"${i < list.length - 1 ? '' : ' disabled'}>Bài sau</button>` : ''}<button class="txt del" data-a="del">Xoá bài</button></div></div></div>`;
  };
  dlg.className = ''; draw(); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0;
  return new Promise(ok => {
    const fin = () => { dlg.onclick = dlg.onchange = null; after(); ok(); };
    dlg.onclose = fin;
    dlg.onclick = async e => {
      const b = e.target.dataset.b, a = e.target.closest?.('[data-a]')?.dataset.a;
      if (b) { r.ids = r.ids.includes(b) ? r.ids.filter(x => x !== b) : [...r.ids, b]; r.weak = (r.weak || []).filter(x => x !== b); keep(); const y = dlg.scrollTop; draw(); dlg.scrollTop = y; }
      if (a === 'seen') { r.seen = true; keep(); draw(); } if (a === 'close') dlg.close();
      if (a === 'prev' || a === 'next') { const nx = list[i + (a === 'next' ? 1 : -1)]; dlg.onclose = null; ok(); review(nx, after, list); }
      if (a === 'del') { dlg.onclose = null; dlg.close(); if (await sure('Xoá bài này?', 'Bài làm và ảnh phiếu sẽ mất hẳn.')) { E.results = E.results.filter(x => x !== r); await TL.clearPages(r); await db.delImg(r.id); await keep(); } fin(); }
    };
    dlg.onchange = e => {
      const k = e.target.dataset.e, val = e.target.value.trim(); if (!k) return; const v = view(r);
      if (['name', 'cls'].includes(k)) r[k] = val; else if (k === 'tl') r.tl = toF(val);
      else {
        const pre = { sbd: 's', code: 'm', p1: 'q', p2: 't', p3: 'n' }[k], U = val.toUpperCase().replace(/[−–]/g, '-');
        const nv = k === 'sbd' || k === 'code' ? { [k]: val } : k === 'p1' ? { p1: U.replace(/\s/g, '').split('').map((a, i) => a === '?' ? v.p1[i] || '' : a) } : k === 'p2' ? { p2: U.split(/[\s;]+/) } : { p3: U.split(';').map(a => a.trim().replace('.', ',')) };
        r.ids = [...r.ids.filter(x => x[0] !== pre), ...encode(nv)]; r.weak = (r.weak || []).filter(x => x[0] !== pre);
      } keep(); draw();
    };
  });
}

/* ---------- 4. Kết quả ---------- */
let only = false;
function tabKQ(el) {
  const all = E.results.map(r => ({ r, v: view(r) })).sort((a, b) => a.v.cls.localeCompare(b.v.cls, 'vi') || sid(a.v.sbd).localeCompare(sid(b.v.sbd), 'vi', { numeric: true })), need = all.filter(x => x.v.need).length; if (!need) only = false;
  if (!all.length) { el.innerHTML = `<p>Chưa có bài nào được chấm. <a href="#/ky/${E.id}/cham">Bắt đầu chấm</a></p>`; return; }
  const sc = all.filter(x => x.v.total !== null).map(x => x.v.total), avg = sc.reduce((a, b) => a + b, 0) / (sc.length || 1), bins = Array(10).fill(0); sc.forEach(s => bins[Math.min(9, Math.max(0, Math.floor(s + 1e-9)))]++); const top = Math.max(1, ...bins);
  const got = new Set(all.map(x => sid(x.v.sbd))), miss = E.roster.filter(s => !got.has(sid(s.sbd))), show = only ? all.filter(x => x.v.need) : all, Q = {};
  all.forEach(({ v }) => { if (!v.key) return; for (const q of ['p1', 'p2', 'p3']) v.g.d[q].forEach((ok, i) => { const no = v.key.map?.[q]?.[i] ?? i + 1, c = (Q[q] ??= {})[no] ??= [0, 0]; c[1]++; c[0] += Array.isArray(ok) ? ok.filter(Boolean).length / 4 : ok ? 1 : 0; }); });
  const EQ = {}; all.forEach(({ r, v }) => { if (v.es?.done) v.es.R.qs.forEach(q => { const c = EQ['Câu ' + q.id] ??= [0, 0]; c[1] += q.max; c[0] += q.steps.reduce((a, s, i) => a + (r.essay.pts[`${q.id}.${i}`] ?? 0), 0); }); });
  const mapped = Object.values(E.keys).every(k => k.map);
  el.innerHTML = `<div class="stats"><div><b>${all.length}</b>bài đã chấm</div>${sc.length ? `<div><b>${vn(avg)}</b>điểm trung bình</div><div><b>${Math.round(sc.filter(s => s >= 5).length / sc.length * 100)}%</b>từ 5 điểm</div><div><b>${vn(Math.max(...sc))}</b>cao nhất</div><div><b>${vn(Math.min(...sc))}</b>thấp nhất</div>` : ''}</div>
  ${need ? `<div class="warn row sp"><span><b>${need} bài cần xem lại</b> vì tô mờ, tô thừa, chưa khớp SBD, mã đề hoặc tự luận chưa duyệt.</span><button id="only">${only ? 'Hiện tất cả' : 'Chỉ hiện các bài này'}</button></div>` : ''}
  <section><div class="row sp"><h2>Bảng điểm</h2><div class="row"><button id="xls">Tải Excel</button><button id="zip">Tải ảnh bài đã chấm</button></div></div><div class="tw"><table><thead><tr><th>SBD</th><th>Họ và tên</th><th>Lớp</th><th>Mã đề</th><th class="n">Phần I</th><th class="n">Phần II</th><th class="n">Phần III</th><th class="n">Tự luận</th><th class="n">Tổng</th><th></th></tr></thead><tbody>${show.map(({ r, v }) => `<tr class="go" tabindex="0" data-r="${r.id}"><td>${esc(v.sbd)}</td><td>${esc(v.name)}</td><td>${esc(v.cls)}</td><td>${esc(v.code)}</td><td class="n">${v.key ? vn(v.g.s1) : ''}</td><td class="n">${v.key ? vn(v.g.s2) : ''}</td><td class="n">${v.key ? vn(v.g.s3) : ''}</td><td class="n">${r.tl || v.es?.done ? vn(r.tl || 0) : ''}</td><td class="n"><b>${vn(v.total)}</b></td><td>${v.need ? '<span class="tag">Xem lại</span>' : ''}</td></tr>`).join('')}</tbody></table></div>
  ${miss.length ? `<p style="margin-top:12px">Chưa có bài của ${miss.length} em: ${esc(miss.slice(0, 15).map(s => s.name).join(', '))}${miss.length > 15 ? '…' : '.'}</p>` : ''}</section>
  ${sc.length ? `<section><h2>Phổ điểm</h2><div class="bars" role="img" aria-label="${bins.map((b, i) => `Từ ${i} đến ${i + 1} điểm: ${b} bài`).join('; ')}">${bins.map((b, i) => `<div>${b || ''}<i style="height:${b / top * 150}px"></i><span>${i}–${i + 1}</span></div>`).join('')}</div></section>
  <section><h2>Tỉ lệ làm đúng từng câu</h2><p class="muted">${mapped ? 'Số câu tính theo đề gốc, gộp mọi mã đề.' : 'Số câu tính theo vị trí trên phiếu. Nếu các mã đề đảo câu khác nhau thì con số này chỉ có nghĩa khi xem riêng từng mã.'} Câu dưới 40% có màu hồng.</p>${Object.keys(EQ).length ? `<h3>Tự luận</h3><div class="qs" style="margin-bottom:22px">${Object.entries(EQ).sort((a, b) => a[0].localeCompare(b[0], 'vi', { numeric: true })).map(([no, [a, b]]) => { const t = Math.round(a / (b || 1) * 100); return `<div class="q${t < 40 ? ' lo' : ''}"><span>${esc(no)}</span><div><i style="width:${t}%"></i></div><span>${t}%</span></div>`; }).join('')}</div>` : ''}${['p1', 'p2', 'p3'].filter(q => Q[q]).map(q => `<h3>${NM[q]}</h3><div class="qs" style="margin-bottom:22px">${Object.entries(Q[q]).map(([no, [a, b]]) => { const t = Math.round(a / b * 100); return `<div class="q${t < 40 ? ' lo' : ''}"><span>Câu ${no}</span><div><i style="width:${t}%"></i></div><span>${t}%</span></div>`; }).join('')}</div>`).join('')}</section>` : ''}`;
  $('#only') && ($('#only').onclick = () => { only = !only; tabKQ(el); });
  el.querySelectorAll('[data-r]').forEach(t => { const go = () => { const l = show.map(x => x.r); review(l.find(x => x.id === t.dataset.r), () => el.isConnected && tabKQ(el), l); }; t.onclick = go; t.onkeydown = e => e.key === 'Enter' && go(); });
  $('#xls').onclick = async () => {
    const X = await xl(), wb = X.utils.book_new(), nr = x => x === null ? '' : Math.round(x * 100) / 100, add = (rows, nm, w) => { const ws = X.utils.aoa_to_sheet(rows); ws['!cols'] = w.map(wch => ({ wch })); X.utils.book_append_sheet(wb, ws, nm); };
    add([['STT', 'SBD', 'Họ và tên', 'Lớp', 'Mã đề', 'Phần I', 'Phần II', 'Phần III', 'Tự luận', 'Tổng', 'Ghi chú'], ...all.map(({ r, v }, i) => [i + 1, v.sbd, v.name, v.cls, v.code, v.key ? nr(v.g.s1) : '', v.key ? nr(v.g.s2) : '', v.key ? nr(v.g.s3) : '', v.es?.done ? r.tl || 0 : r.tl || '', nr(v.total), r.seen ? '' : v.flags.join('; ')]), ...miss.map((s, i) => [all.length + i + 1, s.sbd, s.name, s.cls, '', '', '', '', '', '', 'Chưa có bài'])], 'Bang diem', [5, 11, 28, 9, 8, 8, 8, 8, 8, 8, 40]);
    add([['SBD', 'Họ và tên', 'Mã đề', 'Phần I', 'Phần II', 'Phần III'], ...all.map(({ v }) => [v.sbd, v.name, v.code, v.p1.map(a => a || '_').join(' '), v.p2.join(' '), v.p3.map(a => a || '_').join('; ')])], 'Bai lam', [11, 28, 8, 80, 44, 40]);
    add([['Phần', 'Câu', 'Tỉ lệ đúng (%)'], ...['p1', 'p2', 'p3'].flatMap(q => Object.entries(Q[q] || {}).map(([no, [a, b]]) => [NM[q], +no, Math.round(a / b * 100)]))], 'Thong ke cau', [10, 8, 16]);
    const es = all.filter(x => x.r.essay); if (es.length) { const ids = [...new Set(es.flatMap(x => x.v.es.R.qs.map(q => q.id)))]; add([['SBD', 'Họ và tên', 'Mã đề', ...ids.map(i => 'Câu ' + i), 'Tổng tự luận', 'Tình trạng', 'Lỗi', 'Nhận xét'], ...es.map(({ r, v }) => [v.sbd, v.name, v.code, ...ids.map(i => { const q = v.es.R.qs.find(q => q.id === i); return q ? nr(q.steps.reduce((a, s, k) => a + (r.essay.pts[`${i}.${k}`] ?? 0), 0)) : ''; }), v.es.sum, v.es.label, TL.order(r).map((n, k) => `${k + 1}. ${n.t}`).join('; '), r.essay.cmt])], 'Tu luan', [11, 28, 8, ...ids.map(() => 8), 12, 22, 60, 60]); } save(new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })]), `Bang diem ${fname(E.name)}.xlsx`);
  };
  $('#zip').onclick = async e => {
    const b = e.target, z = new JSZip(), used = {}; b.disabled = true;
    try { for (const [i, { r, v }] of all.entries()) { b.textContent = `Đang tạo ${i + 1}/${all.length}`; const s = paper(r, v, r.hand ? null : await db.img(r.id)).replace('viewBox="0 0 210 297"', 'viewBox="0 -24 210 321" width="1260" height="1926"') + `<rect y="-24" width="210" height="24" fill="#0d5a48"/><text x="10" y="-13.5" font-size="7" font-weight="700" fill="#fff">${esc(v.name || 'SBD ' + v.sbd)}</text><text x="10" y="-5" font-size="4.6" fill="#fff">SBD ${esc(v.sbd)}, mã đề ${esc(v.code)}. Phần I: ${vn(v.g.s1)}, Phần II: ${vn(v.g.s2)}, Phần III: ${vn(v.g.s3)}${r.tl ? ', tự luận: ' + vn(r.tl) : ''}</text><text x="200" y="-7" text-anchor="end" font-size="15" font-weight="700" fill="#fff">${vn(v.total)}</text></svg>`;
      const im = new Image(), u = URL.createObjectURL(new Blob([s], { type: 'image/svg+xml' })); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = 1080; c.height = 1651; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1080, 1651); x.drawImage(im, 0, 0, 1080, 1651); URL.revokeObjectURL(u);
      let nm = fname(`${v.sbd.replace(/[?_]/g, '') || 'Khong ro SBD'} ${v.name}`); used[nm] = (used[nm] || 0) + 1; if (used[nm] > 1) nm += ' ' + used[nm]; if (r.essay) for (const [k, q] of (await TL.render(r)).entries()) z.file(`${nm} tu luan ${k + 1}.jpg`, await new Promise(t => q.toBlob(t, 'image/jpeg', .85))); if (r.omr === false) continue; z.file(nm + '.jpg', await new Promise(k => c.toBlob(k, 'image/jpeg', .82))); }
      save(await z.generateAsync({ type: 'blob' }), `Bai da cham ${fname(E.name)}.zip`); } catch (err) { toast('Chưa tạo được ảnh: ' + err.message); }
    b.disabled = false; b.textContent = 'Tải ảnh bài đã chấm';
  };
}

/* ---------- hướng dẫn ---------- */
function guide() {
  main.innerHTML = `<h1>Hướng dẫn</h1><p>Làm lần lượt các thẻ trong mỗi kỳ: Đề và đáp án, In phiếu, Chấm bài, Tự luận (nếu có), Kết quả.</p>
  <section><h2>Soạn đề Word</h2><pre>PHẦN I. Câu trắc nghiệm nhiều phương án
Câu 1. Nội dung câu hỏi
A. …    B. …    <u>C.</u> …    D. …          gạch chân hoặc tô đỏ chữ cái đúng

PHẦN II. Câu trắc nghiệm đúng sai
Câu 1. Nội dung câu hỏi
<u>a)</u> …                                   gạch chân ý đúng
b) …

PHẦN III. Câu trả lời ngắn
Câu 1. Nội dung câu hỏi
Đáp án: 2,35                          tối đa 4 ký tự</pre>
  <p>Có thể thay gạch chân bằng một dòng <b>Đáp án: C</b> hoặc <b>Đáp án: ĐSSĐ</b>. Phần sau chữ “Lời giải” chỉ xuất hiện trong bản có đáp án. Bảng đáp án đặt sau chữ HẾT cũng được đọc, và luôn bị bỏ khỏi đề học sinh. Số câu phải gõ tay, không dùng đánh số tự động của Word.</p>
  <p>Muốn khoá riêng một nhóm câu, đặt trên một dòng trước nhóm đó: <b>&lt;g0&gt;</b> giữ nguyên hết, <b>&lt;g1&gt;</b> chỉ đảo câu, <b>&lt;g2&gt;</b> chỉ đảo phương án, <b>&lt;g3&gt;</b> đảo cả hai. Môn khác Tiếng Anh có câu hỏi chung một đoạn dẫn thì dùng &lt;g0&gt; hoặc &lt;g2&gt;.</p>
  <p>Chỗ ghi “Mã đề: ....” trong đề, đầu trang hay chân trang được điền tự động.</p></section>
  <section><h2>Soạn đề Tiếng Anh</h2><pre>Read the following announcement and mark the letter A, B, C, or D … from 1 to 6.
Đoạn văn có chỗ trống (1) ______ và (2) ______ …
Question 1. A. …    <u>B.</u> …    C. …    D. …
Question 2. A. …    B. …    C. …    <u>D.</u> …</pre>
  <p>Trang tự nhận ra đề Tiếng Anh rồi chia thành từng bài theo lời dẫn. Đoạn văn luôn đi cùng câu hỏi của nó. Khi đổi chỗ các bài, số câu, số trong chỗ trống và dòng “from 1 to 6” được sửa theo.</p>
  <p>Câu điền chỗ trống không bị đảo thứ tự. Câu phát âm, trọng âm, ngữ pháp và câu sắp xếp được đảo tự do. Phương án kiểu [I], [II], [III], [IV], Paragraph 1 hay True, False giữ nguyên thứ tự.</p>
  <p>Các bài chỉ đổi chỗ trong cùng một PART hoặc PHẦN. Muốn giữ một bài đứng yên, đặt dòng <b>&lt;#g3&gt;</b> trước lời dẫn của nó. Tiếng Anh chỉ trộn từ file Word, phần viết tự luận để ở cuối đề.</p></section>
  <section><h2>Soạn đề LaTeX</h2><p>Dùng gói ex_test: mỗi câu trong môi trường ex, với \\choice, \\choiceTF, \\shortans và \\True ở phương án đúng. Hình TikZ và lời giải được giữ nguyên.</p></section>
  <section><h2>In và tô phiếu</h2><p>In tỉ lệ 100%. Các ô vuông đen phải còn nguyên. Học sinh tô kín ô bằng bút chì 2B, tẩy sạch khi sửa.</p></section>
  <section><h2>Chấm</h2><p>Bằng điện thoại: mở trang này bằng Chrome hoặc Safari, vào thẻ Chấm bài, bấm Mở camera và đưa cả tờ phiếu vào khung. Máy tự chấm khi giữ yên. Bằng máy scan: quét 200 dpi trở lên rồi tải cả file PDF.</p><p>Bài có ô tô mờ, tô thừa hoặc SBD lạ được đánh dấu “Xem lại”. Thầy cô mở bài đó, bấm thẳng vào ô tròn để sửa.</p></section>
  <section><h2>Chấm tự luận</h2><p>Vào thẻ Tự luận, nhập barem theo mẫu, rồi tải ảnh hoặc PDF bài làm. Dùng giấy làm bài in từ thẻ In phiếu thì trang tự ghép đúng em theo SBD. Giấy thường vẫn dùng được, chỉ cần xếp ảnh theo thứ tự.</p><p>Khi chấm, kéo trên ảnh để khoanh chỗ sai, bấm điểm cho từng ý, ghi nhận xét rồi bấm Duyệt. Lỗi được đánh số từ trên xuống, ghi chú nằm ở lề phải khi tải ảnh bài chấm.</p><p>AI chấm nháp là phần tuỳ chọn. Không cần khoá vẫn dùng được: bấm “Chấm bằng ứng dụng AI” trong từng bài. AI hay sai nhất ở khâu đọc chữ viết tay, nên ý nào nó phân vân hoặc hai lượt chấm lệch nhau thì để trống chờ thầy cô quyết. Bài chưa duyệt thì chưa có tổng điểm.</p></section>
  <section><h2>Dữ liệu nằm ở đâu</h2><p>Mọi thứ lưu trong trình duyệt của máy đang dùng, không gửi đi đâu, trừ khi thầy cô bật AI chấm nháp: lúc đó ảnh bài tự luận và barem được gửi tới Google. Vì vậy điện thoại và máy tính không tự thấy dữ liệu của nhau. Muốn chuyển, bấm “Sao lưu ra file” ở máy này rồi “Khôi phục từ file” ở máy kia. Xoá dữ liệu trình duyệt là mất kỳ kiểm tra, nên sao lưu sau mỗi đợt chấm.</p></section>`;
}

route(); navigator.storage?.persist?.();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
