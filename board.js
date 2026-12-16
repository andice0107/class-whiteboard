/* 共用畫板繪圖核心：固定 1600x900 畫布、物件模型、畫筆、局部橡皮擦、上一步 */
window.WB = (function () {
  'use strict';
  var W = 1600, H = 900;
  function uid() { return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /* 筆種：t 空白=原子筆、hl=螢光筆（半透明）、mk=麥克筆、lz=雷射筆（不存檔，幾秒後消失） */
  function drawStroke(ctx, o, fade) {
    var p = o.p, n = p.length / 2;
    ctx.save();
    if (o.t === 'hl') { ctx.globalAlpha = 0.5; ctx.globalCompositeOperation = 'multiply'; }
    if (o.t === 'lz') { ctx.globalAlpha = fade == null ? 1 : fade; ctx.shadowColor = o.c; ctx.shadowBlur = 14; }
    ctx.strokeStyle = o.c; ctx.lineWidth = o.w; ctx.lineCap = o.t === 'hl' || o.t === 'mk' ? 'square' : 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    if (n === 1) { ctx.fillStyle = o.c; ctx.arc(p[0], p[1], o.w / 2, 0, Math.PI * 2); ctx.fill(); ctx.restore(); return; }
    ctx.moveTo(p[0], p[1]);
    for (var i = 1; i < n - 1; i++) {
      var mx = (p[i * 2] + p[i * 2 + 2]) / 2, my = (p[i * 2 + 1] + p[i * 2 + 3]) / 2;
      ctx.quadraticCurveTo(p[i * 2], p[i * 2 + 1], mx, my);
    }
    ctx.lineTo(p[n * 2 - 2], p[n * 2 - 1]);
    ctx.stroke();
    if (o.t === 'lz') { ctx.shadowBlur = 0; ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1, o.w / 3); ctx.stroke(); }
    ctx.restore();
  }
  /* 圖片庫：id → dataURL；所有畫板共用 */
  var imgs = {}, imgEls = {}, imgWait = [];
  var fontSt = {};
  function ensureFont(id) {
    if (!id || fontSt[id] || !imgs[id]) return; fontSt[id] = 1;
    try { var ff = new FontFace('wbf-' + id, 'url(' + imgs[id] + ')'); ff.load().then(function () { document.fonts.add(ff); fontSt[id] = 2; imgWait.forEach(function (f) { f(id); }); }).catch(function () { fontSt[id] = 3; }); } catch (e) { fontSt[id] = 3; }
  }
  function ffam(id) { return /^fn[A-Za-z0-9_]+$/.test(id || '') ? "'wbf-" + id + "',sans-serif" : ''; }
  function ffs(o) { return o && /^fn[A-Za-z0-9_]+$/.test(o.ff || '') && typeof document !== 'undefined' && document.fonts ? '"wbf-' + o.ff + '",' : ''; }
  function htmlOf(d) { var i = d.indexOf(','); if (i < 0) return d; var head = d.slice(0, i), body = d.slice(i + 1); if (!/;base64$/i.test(head)) { try { return decodeURIComponent(body); } catch (x) { return body; } } try { var bin = atob(body), u = new Uint8Array(bin.length); for (var k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k); return new TextDecoder('utf-8').decode(u); } catch (x) { return ''; } }
  function setImg(id, d) { imgs[id] = d; delete imgEls[id]; if (/^fn/.test(id)) ensureFont(id); imgWait.forEach(function (f) { f(id); }); }
  function imgEl(id) {
    if (imgEls[id]) return imgEls[id];
    if (!imgs[id]) return null;
    var im = new Image(); im.onload = function () { imgWait.forEach(function (f) { f(id); }); }; im.src = imgs[id]; imgEls[id] = im; return im;
  }
  function missingImgs(objs) { var m = {}; objs.forEach(function (o) { if ((o.k === 'i' || (o.k === 'v' && o.src)) && !imgs[o.src]) m[o.src] = 1; if (o.hf && !imgs[o.hf]) m[o.hf] = 1; if (o.ff && !imgs[o.ff]) m[o.ff] = 1; if (o.rt) o.rt.forEach(function (ln) { (ln || []).forEach(function (r) { if (r.f && !imgs[r.f]) m[r.f] = 1; }); }); }); return Object.keys(m); }
  var URL_RE = /(https?:\/\/[^\s<>"'，。、；！？）」』]+|www\.[^\s<>"'，。、；！？）」』]+)/g;
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function linkify(t) {
    return esc(t || '').replace(URL_RE, function (u) { var h = /^www\./.test(u) ? 'https://' + u : u; return '<a href="' + h + '" target="_blank" rel="noopener">' + u + '</a>'; }).replace(/\n/g, '<br>');
  }
  /* 逐行對齊：o.als 是每一段（以換行分開）的對齊，'l' 靠左、'c' 置中、'r' 靠右、'' 跟著整個框 */
  var ALM = { l: 'left', c: 'center', r: 'right' };
  function okColor(c) { return /^#[0-9a-f]{6}$/i.test(c || '') ? c : ''; }
  /* 直式（上下排）分數：文字框裡的一小段 {t:'5/8', fr:1} 或 {t:'2又1/3', fr:1} */
  function frParse(t) { var m = /^\s*(?:(\d+)\s*(?:又|\s)\s*)?(\d+)\s*\/\s*(\d+)\s*$/.exec(String(t == null ? '' : t)); return m ? { w: m[1] || '', n: m[2], d: m[3] } : null; }
  function frSay(t) { var p = frParse(t); return p ? (p.w ? p.w + '又' : '') + p.d + '分之' + p.n : String(t == null ? '' : t); }
  function frHtml(t, style) {
    var p = frParse(t); if (!p) return '';
    return '<span class="wbfr" contenteditable="false" data-fr="' + esc(String(t).trim()) + '"' + (style ? ' style="' + style + '"' : '') + '>' + (p.w ? '<span class="wbfr-w">' + p.w + '</span>' : '') + '<span class="wbfr-s"><span class="wbfr-n">' + p.n + '</span><span class="wbfr-d">' + p.d + '</span></span></span>';
  }
  function runHtml(r) {
    var h = linkify(r.t), st = [];
    if (r.b) st.push('font-weight:700'); if (r.i) st.push('font-style:italic'); if (r.u) st.push('text-decoration:underline'); if (okColor(r.c)) st.push('color:' + r.c); if (okColor(r.h)) st.push('background-color:' + r.h + ';border-radius:3px'); if (/^fn[A-Za-z0-9_]+$/.test(r.f || '')) { st.push('font-family:' + ffam(r.f)); ensureFont(r.f); }
    if (r.fr && frParse(r.t)) return frHtml(r.t, st.join(';'));
    return st.length ? '<span style="' + st.join(';') + '">' + h + '</span>' : h;
  }
  function lineHtml(o) {
    var ps = String(o.txt || '').split('\n');
    return '<div class="lns">' + ps.map(function (p, i) {
      var a = o.als && o.als[i], runs = o.rt && Array.isArray(o.rt[i]) ? o.rt[i] : null;
      var inner = runs && runs.length ? runs.map(function (r) { return runHtml({ t: String(r.t == null ? '' : r.t), b: r.b, i: r.i, u: r.u, c: r.c, h: r.h, f: r.f, fr: r.fr }); }).join('') : linkify(p);
      return '<div class="ln"' + (a && ALM[a] ? ' data-al="' + a + '" style="text-align:' + ALM[a] + '"' : '') + '>' + (inner || '<br>') + '</div>';
    }).join('') + '</div>';
  }
  function lineAl(o, i, def) { var a = o.als && o.als[i]; return a && ALM[a] ? ALM[a] : def; }
  /* 數線：數值的鍵（避免小數誤差）與標示（小數／分數／帶分數） */
  function nlKey(v) { return String(Math.round(v * 1e6) / 1e6); }
  function nlDen(o) { var st = o.st || 1; if (o.den) return o.den; if (st >= 1) return 1; var d = Math.round(1 / st); return Math.abs(1 / st - d) < 0.02 ? d : 1; }
  function nlText(o, v) {
    if (o.lf === 'f' || o.lf === 'm' || o.lf === 'b') {
      var d = nlDen(o), n = Math.round(v * d);
      if (d > 1 && Math.abs(v * d - n) < 1e-4) {
        if (o.lf === 'm') { var wh = Math.trunc(n / d), rm = Math.abs(n % d); return rm ? (wh ? wh + ' ' : (n < 0 ? '-' : '')) + rm + '/' + d : String(wh); }
        return n === 0 ? '0' : n + '/' + d;
      }
    }
    return String(Math.round(v * 1000) / 1000);
  }
  function nlLabel(L, poly, o, v, x, y, fs, key) {
    var s = nlText(o, v), m = /^(-?\d+ )?(-?\d+)\/(\d+)$/.exec(s);
    if (!m) { L.push({ t: 'x', x: x, y: y, s: s, fs: fs, nv: key }); return; }
    var f2 = fs * 0.75, bw = Math.max(m[2].length, m[3].length) * f2 * 0.62 + 4, cx = x;
    if (m[1]) { var wtxt = m[1].trim(), ww = wtxt.length * fs * 0.58, gap = fs * 0.12, tot = ww + gap + bw, sx0 = x - tot / 2; L.push({ t: 'x', x: sx0 + ww / 2, y: y, s: wtxt, fs: fs, nv: key }); cx = sx0 + ww + gap + bw / 2; }
    L.push({ t: 'x', x: cx, y: y - f2 * 0.62, s: m[2], fs: f2, nv: key });
    var bl = poly([[cx - bw / 2, y], [cx + bw / 2, y]], false); bl.sw = 2; bl.nv = key;
    L.push({ t: 'x', x: cx, y: y + f2 * 0.62, s: m[3], fs: f2, nv: key });
  }
  /* 弧線箭頭的標示：jt 自訂文字；jn 不顯示；jv（每 1px 代表多少）自動算跨距 */
  function arcLabel(o) {
    if (o.jn) return '';
    if (o.jt) return String(o.jt);
    if (!o.jv) return '';
    var v = Math.round(o.w * o.jv * 1e6) / 1e6, d = o.jd || 1, s;
    if (d > 1 && Math.abs(v * d - Math.round(v * d)) < 1e-3 && Math.abs(v - Math.round(v)) > 1e-6) s = Math.round(v * d) + '/' + d; else s = String(Math.round(v * 1000) / 1000);
    return (o.jl ? '−' : '+') + s;
  }
  /* 分數條／分數圓：顏色與標示 */
  var FR_COL = ['#f08c00', '#e8590c', '#e03131', '#c2255c', '#9c36b5', '#5f3dc4', '#1971c2', '#0c8599', '#099268', '#2f9e44', '#66a80f', '#e6a700'];
  function frColor(d) { return FR_COL[(Math.max(1, d) - 1) % FR_COL.length]; }
  function frText(o) {
    var d = o.d || 1, n = o.n || 1, v = n / d;
    if (o.lb === 'h') return '';
    if (o.lb === '%') return +(v * 100).toFixed(1) + '%';
    if (o.lb === 'd') return String(Math.round(v * 1000) / 1000);
    if (o.lb === 'deg') return +(v * 360).toFixed(1) + '°';
    return n + '/' + d;
  }
  /* 置中畫一個標示：a/b 寫成上下分數 */
  function frLabel(L, poly, s, x, y, fs, col) {
    var m = /^(\d+)\/(\d+)$/.exec(s);
    if (!m) { L.push({ t: 'x', x: x, y: y, s: s, fs: fs, col: col }); return; }
    var f2 = fs * 0.9, bw = Math.max(m[1].length, m[2].length) * f2 * 0.62 + 4;
    L.push({ t: 'x', x: x, y: y - f2 * 0.62, s: m[1], fs: f2, col: col });
    var bl = poly([[x - bw / 2, y], [x + bw / 2, y]], false); bl.sw = Math.max(1.5, f2 / 12); bl.col = col;
    L.push({ t: 'x', x: x, y: y + f2 * 0.62, s: m[2], fs: f2, col: col });
  }
  /* 時鐘的時間一律用「從 0:00 起算的秒數」，加減分鐘時時針才會跟著正確前進或倒退 */
  function clockSec(o) {
    if (o.ts != null) return ((Math.round(o.ts) % 86400) + 86400) % 86400;
    return (((o.hh == null ? 3 : o.hh) % 12) * 3600 + (o.mm || 0) * 60 + (o.ss || 0));
  }
  function clockAng(o) { var T = clockSec(o) % 43200, d = Math.PI / 180; return { h: T / 120 * d, m: (T % 3600) / 10 * d, s: (T % 60) * 6 * d }; }
  function clockGeo(o) {
    var w = o.w, h = o.h, dm = o.dm || 'a';
    if (dm === 'd') return { R: 0, cx: w / 2, cy: h / 2, D: [0, 0, w, h] };
    if (dm === 'b') { var R0 = Math.min(w, h / 1.32) / 2, k = (o.on === 'min' || o.ga) ? 1.2 : 1, R = R0 / k; return { R: R, cx: w / 2, cy: R0, D: [w * 0.12, R0 * 2 + h * 0.04, w * 0.76, Math.max(20, h - R0 * 2 - h * 0.06)] }; }
    return { R: Math.min(w, h) / 2, cx: w / 2, cy: h / 2, D: null };
  }

  /* ── 數位教具：數字方塊（平面／立體）、自訂長方體、連結方塊、展開數字卡 ── */
  var B10_COL = { 1: '#f08c00', 10: '#1c7ed6', 100: '#2f9e44', 1000: '#7950f2' };
  var B10_DX = 0.42, B10_DY = 0.32;
  function shade(hex, f) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return hex;
    var n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    function t(c) { return Math.max(0, Math.min(255, Math.round(f > 0 ? c + (255 - c) * f : c * (1 + f)))); }
    return '#' + ((1 << 24) + (t(r) << 16) + (t(g) << 8) + t(b)).toString(16).slice(1);
  }
  function b10Dims(u, d3) {
    if (!d3) return u === 100 ? [10, 10, 0] : u === 10 ? [10, 1, 0] : [1, 1, 0];
    return u === 1000 ? [10, 10, 10] : u === 100 ? [10, 10, 1] : u === 10 ? [1, 10, 1] : [1, 1, 1];
  }
  /* 方塊的幾何：U＝一小格邊長；前面那一面左上角在 (0, c*dy) */
  function b10Box(o) {
    var a = o.a || 1, b = o.b || 1, c = o.shape === 'lcube' ? 1 : (o.c || 0), U = o.w / (a + B10_DX * c);
    return { a: a, b: b, c: c, U: U, dx: B10_DX * U, dy: B10_DY * U, fy: c * B10_DY * U };
  }
  function b10Val(o) { if (o.shape === 'lcube') return 1; if (o.shape !== 'b10') return 0; return o.u || (o.a || 1) * (o.b || 1) * Math.max(1, o.c || 1); }
  /* 數位框架裡的圓片：圓心落在框內的都算 */
  function tfKids(f, objs) { return (objs || []).filter(function (q) { if (q.shape !== 'ctr' || q.hd) return false; var cx = q.x + q.w / 2, cy = q.y + q.h / 2; return cx > f.x && cx < f.x + f.w && cy > f.y && cy < f.y + f.h; }); }
  /* 線段在自己框裡的兩端；寬或高只有 1 的（水平線、垂直線）當成剛好水平、垂直 */
  function lineLocal(o) { var w = o.w, h = o.h, x0 = w <= 1 ? w / 2 : 0, x1 = w <= 1 ? w / 2 : w, y0 = h <= 1 ? h / 2 : 0, y1 = h <= 1 ? h / 2 : h; return o.dir === -1 ? [[x0, y1], [x1, y0]] : [[x0, y0], [x1, y1]]; }
  /* 線段、箭頭的兩個端點（畫板座標）：[起點, 終點（箭頭尖）] */
  function lineEnds(o) {
    var w = o.w, h = o.h, P = lineLocal(o), a0 = P[0], a1 = P[1], th = (o.r || 0) * Math.PI / 180, c = Math.cos(th), sn = Math.sin(th);
    return [a0, a1].map(function (q) { var lx = (o.fx ? w - q[0] : q[0]) - w / 2, ly = q[1] - h / 2; return [o.x + w / 2 + lx * c - ly * sn, o.y + h / 2 + lx * sn + ly * c]; });
  }
  /* 由起點 T、終點 H 算回線段的位置大小 */
  function lineFrom(T, H) { var dx = H[0] - T[0], dy = H[1] - T[1], r2 = function (v) { return Math.round(v * 10000) / 10000; }; return { x: r2(Math.min(T[0], H[0])), y: r2(Math.min(T[1], H[1])), w: r2(Math.max(1, Math.abs(dx))), h: r2(Math.max(1, Math.abs(dy))), r: 0, fx: dx < 0, dir: dy >= 0 ? 1 : -1 }; }
  function isLine(o) { return o && o.k === 'g' && (o.shape === 'line' || o.shape === 'arrow'); }
  /* 和別條線端點接起來的地方：[{ j: 接點, a: 這條線另一端, b: 那條線另一端, q: 那條線 }] */
  function lineJoints(o, objs) {
    var E = lineEnds(o), out = [];
    (objs || []).forEach(function (q) {
      if (q.id === o.id || q.hd || !isLine(q)) return; var F = lineEnds(q);
      for (var i = 0; i < 2; i++) for (var k = 0; k < 2; k++) if (Math.hypot(E[i][0] - F[k][0], E[i][1] - F[k][1]) < 1.5) out.push({ j: [(E[i][0] + F[k][0]) / 2, (E[i][1] + F[k][1]) / 2], a: E[1 - i], b: F[1 - k], q: q });
    });
    return out;
  }
  function lineAngTxt(d) { return Math.round(d) + '°'; }
  /* 位值板（進位／借位）：cols 欄，由左到右 10^(lo+cols-1)…10^lo；圓點 pvd：v＝位值、ng＝負數（粉色） */
  var PVOBJS = null;
  function pvtPl(t, i) { var n = t.cols || 3; return Math.pow(10, (t.lo || 0) + n - 1 - i); }
  function pvtGeo(t) {
    var n = t.cols || 3, cw = t.w / n, th = Math.max(14, t.h * 0.12), bw = Math.max(6, th * 0.55), cells = [];
    for (var i = 0; i < n; i++) { var x0 = i * cw + (i ? bw / 2 : bw), x1 = (i + 1) * cw - (i < n - 1 ? bw / 2 : bw); cells.push({ x0: x0, x1: x1, y0: th, y1: t.h - th, pl: pvtPl(t, i) }); }
    var ds = Math.round(Math.max(12, Math.min(cells[0].x1 - cells[0].x0, t.h - 2 * th) / 5.4) * 100) / 100;
    return { n: n, cw: cw, th: th, bw: bw, cells: cells, ds: ds };
  }
  function pvdIn(t, q) { var cx = q.x + q.w / 2, cy = q.y + q.h / 2; return cx > t.x && cx < t.x + t.w && cy > t.y && cy < t.y + t.h; }
  function pvtKids(t, objs) { return (objs || []).filter(function (q) { return q.shape === 'pvd' && !q.hd && pvdIn(t, q); }); }
  function pvtCol(t, cx, cy) { if (t.r || cx <= t.x || cx >= t.x + t.w || cy <= t.y || cy >= t.y + t.h) return -1; return Math.max(0, Math.min((t.cols || 3) - 1, Math.floor((cx - t.x) / (t.w / (t.cols || 3))))); }
  function pvtCounts(t, objs) { var n = t.cols || 3, c = []; for (var i = 0; i < n; i++) c.push(0); pvtKids(t, objs).forEach(function (q) { var i = pvtCol(t, q.x + q.w / 2, q.y + q.h / 2); if (i >= 0) c[i] += (q.ng ? -1 : 1) * (q.v ? Math.max(1, Math.round(q.v / pvtPl(t, i))) : 0); }); return c; }
  function pvtVal(t, objs) { return pvtKids(t, objs).reduce(function (s, q) { return s + (q.ng ? -1 : 1) * (q.v || 0); }, 0); }
  /* 數位卡片：1～9 橘、10～99 藍、100～999 綠、1000 以上紫 */
  function ncCol(v) { v = Math.abs(v); return v >= 1000 ? '#7048e8' : v >= 100 ? '#2f9e44' : v >= 10 ? '#1c7ed6' : '#f08c00'; }
  function ncTxt(v) { v = Math.round(+v || 0); var s = String(Math.abs(v)); if (s.length >= 4) s = s.replace(/\B(?=(\d{3})+(?!\d))/g, ','); return (v < 0 ? '−' : '') + s; }
  /* 切分規則：10、100、1000 → 10 張小一級；2～9 → 一張張 1；其他超過 10 → 最大的整十／整百／整千一張＋剩下的一張 */
  function ncSplit(v) {
    var a = Math.abs(v), sg = v < 0 ? -1 : 1, out = [], i;
    if (a <= 1) return [];
    if (a < 10) { for (i = 0; i < a; i++) out.push(sg); return out; }
    var p = Math.pow(10, String(a).length - 1);
    if (a === p) { for (i = 0; i < 10; i++) out.push(sg * p / 10); return out; }
    return [sg * p, sg * (a - p)];
  }
  function pvcDigits(v) { v = Math.max(0, Math.round(+v || 0)); var s = String(v), out = []; for (var i = 0; i < s.length; i++) { var pl = Math.pow(10, s.length - 1 - i); if (+s[i] || s.length === 1) out.push([+s[i], pl]); } return out; }
  function compHinge(o) { return Math.max(70, o.w * 0.42); }
  function circPts(cx, cy, R, a0, a1, n) { var out = []; for (var i = 0; i <= n; i++) { var a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; out.push([cx + R * Math.cos(a), cy + R * Math.sin(a)]); } return out; }
  /* 幾何圖形：在 0..w,0..h 的框內產生點 */
  function shapeGeo(o) {
    var w = o.w, h = o.h, sh = o.shape, L = [];
    function poly(pts, closed) { var it = { t: 'p', pts: pts, c: closed !== false }; L.push(it); return it; }
    if (sh === 'rect' || sh === 'square') poly([[0, 0], [w, 0], [w, h], [0, h]]);
    else if (sh === 'ellipse' || sh === 'circle') L.push({ t: 'e' });
    else if (sh === 'tri') poly([[w / 2, 0], [w, h], [0, h]]);
    else if (sh === 'rtri') poly([[0, 0], [w, h], [0, h]]);
    else if (sh === 'trap') poly([[w * 0.25, 0], [w * 0.75, 0], [w, h], [0, h]]);
    else if (sh === 'para') poly([[w * 0.25, 0], [w, 0], [w * 0.75, h], [0, h]]);
    else if (sh === 'rhom') poly([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]);
    else if (sh === 'poly') { var n = o.n || 5, pts = []; for (var i = 0; i < n; i++) { var a = -Math.PI / 2 + i * 2 * Math.PI / n; pts.push([w / 2 + Math.cos(a) * w / 2, h / 2 + Math.sin(a) * h / 2]); } poly(pts); }
    else if (sh === 'fbar') {
      poly([[0, 0], [w, 0], [w, h], [0, h]]);
      var fbt = frText(o); if (fbt) frLabel(L, poly, fbt, w / 2, h / 2, Math.max(10, Math.min(h * 0.34, w * 0.32 / Math.max(1, fbt.length * 0.35))), '#fff');
    }
    else if (sh === 'fpie') {
      var PR = w / 2, fd = Math.max(1, o.d || 1), fn = o.n || 1, half = 180 * fn / fd;
      if (fn >= fd) poly(circPts(w / 2, h / 2, PR, 0, 360, 72).slice(0, 72));
      else poly([[w / 2, h / 2]].concat(circPts(w / 2, h / 2, PR, -90 - half, -90 + half, Math.max(6, Math.ceil(half / 3)))));
      var fpt = frText(o);
      if (fpt) { var kr = fn >= fd ? 0 : (half >= 90 ? 0.45 : 0.62), chord = fn >= fd ? PR : 2 * PR * kr * Math.sin(Math.min(Math.PI / 2, half * Math.PI / 180)); frLabel(L, poly, fpt, w / 2, h / 2 - PR * kr, Math.max(10, Math.min(PR * 0.22, chord * 0.42 / Math.max(1, fpt.length * 0.3))), '#fff'); }
    }
    else if (sh === 'b10' || sh === 'lcube') {
      var BX = b10Box(o), U = BX.U, A = BX.a, Bq = BX.b, C = BX.c, dx = BX.dx, dy = BX.dy, fy = BX.fy, fc0 = o.fc || B10_COL[o.u] || '#f08c00';
      var ln = function (pts, col, sw) { var it = poly(pts, false); it.col = col; it.sw = sw; return it; };
      var edge = shade(fc0, -0.45), grid = shade(fc0, 0.55);
      var fr = poly([[0, fy], [A * U, fy], [A * U, fy + Bq * U], [0, fy + Bq * U]]); fr.fl = fc0; fr.col = edge; fr.sw = 1.5;
      if (C > 0) {
        var tp = poly([[0, fy], [A * U, fy], [A * U + C * dx, fy - C * dy], [C * dx, fy - C * dy]]); tp.fl = shade(fc0, 0.3); tp.col = edge; tp.sw = 1.5;
        var rs = poly([[A * U, fy], [A * U + C * dx, fy - C * dy], [A * U + C * dx, fy - C * dy + Bq * U], [A * U, fy + Bq * U]]); rs.fl = shade(fc0, -0.22); rs.col = edge; rs.sw = 1.5;
      }
      if (sh === 'b10') {
        var gw = U >= 6 ? 1 : 0.6, i2;
        for (i2 = 1; i2 < A; i2++) { ln([[i2 * U, fy], [i2 * U, fy + Bq * U]], grid, gw); if (C) ln([[i2 * U, fy], [i2 * U + C * dx, fy - C * dy]], grid, gw); }
        for (i2 = 1; i2 < Bq; i2++) { ln([[0, fy + i2 * U], [A * U, fy + i2 * U]], grid, gw); if (C) ln([[A * U, fy + i2 * U], [A * U + C * dx, fy - C * dy + i2 * U]], grid, gw); }
        for (i2 = 1; i2 < C; i2++) { ln([[i2 * dx, fy - i2 * dy], [A * U + i2 * dx, fy - i2 * dy]], grid, gw); ln([[A * U + i2 * dx, fy - i2 * dy], [A * U + i2 * dx, fy - i2 * dy + Bq * U]], grid, gw); }
      } else {
        /* 連結方塊：正面、側面各一個凹洞 */
        var hole = shade(fc0, -0.35), hp = [], hs = [], k2;
        for (k2 = 0; k2 < 24; k2++) { var an = k2 / 24 * Math.PI * 2, cxh = 0.5 + 0.26 * Math.cos(an), cyh = 0.5 + 0.26 * Math.sin(an); hp.push([cxh * U, fy + cyh * U]); hs.push([U + cxh * dx, fy - cxh * dy + cyh * U]); }
        var h1 = poly(hp); h1.fl = hole; h1.col = 'none'; var h2 = poly(hs); h2.fl = shade(hole, -0.2); h2.col = 'none';
      }
    }
    else if (sh === 'tframe') {
      /* 數位框架：cols×rows 格，圓片可以放進格子 */
      var TC = o.cols || 5, TR = o.rows || 2, tcw = w / TC, tch = h / TR, tbw = Math.max(3, Math.min(8, Math.min(tcw, tch) * 0.07));
      var tf0 = poly([[0, 0], [w, 0], [w, h], [0, h]]); tf0.fl = o.fc || '#ffffff'; tf0.col = 'none';
      for (var ti = 1; ti < TC; ti++) { var tl = poly([[ti * tcw, 0], [ti * tcw, h]], false); tl.col = '#adb5bd'; tl.sw = 2; }
      for (var tj = 1; tj < TR; tj++) { var tl2 = poly([[0, tj * tch], [w, tj * tch]], false); tl2.col = '#adb5bd'; tl2.sw = 2; }
      if (TC === 10 || (TC > 5 && TC % 5 === 0)) for (var t5 = 5; t5 < TC; t5 += 5) { var tl3 = poly([[t5 * tcw, 0], [t5 * tcw, h]], false); tl3.col = o.sc || '#1f2333'; tl3.sw = tbw * 0.6; }
      var tfo = poly([[0, 0], [w, 0], [w, h], [0, h]]); tfo.col = o.sc || '#1f2333'; tfo.sw = tbw; tfo.fl = 'none';
    }
    else if (sh === 'ncard') {
      var nr = Math.min(w, h) * 0.12, ncp = [], nq = [[w - nr, nr, -90], [w - nr, h - nr, 0], [nr, h - nr, 90], [nr, nr, 180]];
      nq.forEach(function (c) { ncp = ncp.concat(circPts(c[0], c[1], nr, c[2], c[2] + 90, 5)); });
      var nc0 = poly(ncp); nc0.fl = o.fc || ncCol(o.v || 0); nc0.col = shade(o.fc || ncCol(o.v || 0), -0.3); nc0.sw = 1.5;
      var nt = ncTxt(o.v || 0); L.push({ t: 'x', x: w / 2, y: h / 2, s: nt, fs: Math.min(h * 0.5, w * 0.86 / Math.max(1, nt.length) / 0.56), col: '#ffffff' });
    }
    else if (sh === 'pvt') {
      var PG = pvtGeo(o), PCOL = o.fc || '#6f42c1', pcn = PVOBJS ? pvtCounts(o, PVOBJS) : null, pr = Math.min(PG.th * 0.6, 12);
      var pq = [], pcs = [[w - pr, pr, -90], [w - pr, h - pr, 0], [pr, h - pr, 90], [pr, pr, 180]];
      pcs.forEach(function (c) { pq = pq.concat(circPts(c[0], c[1], pr, c[2], c[2] + 90, 5)); });
      var pf = poly(pq); pf.fl = PCOL; pf.col = 'none';
      PG.cells.forEach(function (c, i) {
        var pc = poly([[c.x0, c.y0], [c.x1, c.y0], [c.x1, c.y1], [c.x0, c.y1]]); pc.fl = '#ffffff'; pc.col = 'none';
        var mx = (c.x0 + c.x1) / 2, lb = ncTxt(c.pl);
        L.push({ t: 'x', x: mx, y: h - PG.th / 2, s: lb, fs: Math.min(PG.th * 0.72, (c.x1 - c.x0) * 0.9 / Math.max(1, lb.length) / 0.6), col: '#ffffff' });
        if (pcn) { var ct = String(pcn[i]).replace('-', '−'); L.push({ t: 'x', x: mx, y: PG.th / 2, s: ct, fs: PG.th * 0.8, col: '#ffffff' }); }
      });
    }
    else if (sh === 'pvd') {
      var dfc = o.ng ? '#d6336c' : '#1c7ed6', dd0 = poly(circPts(w / 2, h / 2, Math.min(w, h) / 2, 0, 360, 48).slice(0, 48)); dd0.fl = dfc; dd0.col = shade(dfc, -0.25); dd0.sw = 1.5;
      if (o.v) { var dt = (o.ng ? '-' : '') + ncTxt(o.v); L.push({ t: 'x', x: w / 2, y: h / 2, s: dt, fs: Math.min(h * 0.5, w * 0.8 / Math.max(1, dt.length) / 0.58), col: '#ffffff' }); }
    }
    else if (sh === 'ctr') { var cc0 = poly(circPts(w / 2, h / 2, Math.min(w, h) / 2, 0, 360, 48).slice(0, 48)); cc0.fl = o.fc || '#f08c00'; cc0.col = shade(o.fc || '#f08c00', -0.25); cc0.sw = 1.5; }
    else if (sh === 'pvc') {
      /* 展開數字卡：合起來是一張 555；展開是 500／50／5 一張疊一張 */
      var DG = pvcDigits(o.v == null ? 0 : o.v), PC = { 1: '#e8590c', 10: '#1971c2', 100: '#2b8a3e', 1000: '#6741d9' }, rows = o.ex ? DG.length : 1, rh = h / rows;
      var mxl = DG.length ? String(DG[0][0] * DG[0][1]).length : 1, sv = String(Math.max(0, Math.round(+o.v || 0)));
      var fsv = Math.min(rh * 0.62, w * 0.84 / Math.max(1, o.ex ? mxl : sv.length) / 0.6), cw = fsv * 0.6, rx = w / 2 + (mxl - 1) * cw / 2 + cw / 2;
      for (var ri = 0; ri < rows; ri++) {
        var cr0 = poly([[0, ri * rh], [w, ri * rh], [w, (ri + 1) * rh], [0, (ri + 1) * rh]]); cr0.fl = '#ffffff'; cr0.col = '#495057'; cr0.sw = 2;
        var tx = o.ex ? String(DG[ri][0] * DG[ri][1]) : sv;
        for (var ci = 0; ci < tx.length; ci++) { var pl = Math.pow(10, tx.length - 1 - ci); L.push({ t: 'x', x: rx - (tx.length - ci) * cw + cw / 2, y: (ri + 0.5) * rh, s: tx[ci], fs: fsv, col: o.ex ? (PC[DG[ri][1]] || '#111') : (PC[pl] || '#111') }); }
      }
    }
    else if (sh === 'angle') {
      /* 角度工具：頂點在中心，a1、a2 是兩條邊的方向（逆時針、0° 朝右） */
      var AL = w / 2, acx = w / 2, acy = h / 2, a1 = o.a1 == null ? 0 : o.a1, a2 = o.a2 == null ? 60 : o.a2, span = ((a2 - a1) % 360 + 360) % 360;
      var ar0 = Math.max(26, AL * 0.28), sec = [[acx, acy]].concat(circPts(acx, acy, ar0, -a1, -a1 - span, Math.max(4, Math.ceil(span / 4))));
      var sp0 = poly(sec); sp0.fl = o.fc || '#ffd8a8'; sp0.col = 'none';
      poly(circPts(acx, acy, ar0, -a1, -a1 - span, Math.max(4, Math.ceil(span / 4))), false).sw = 2;
      [a1, a2].forEach(function (aa) {
        var ex = acx + AL * 0.96 * Math.cos(-aa * Math.PI / 180), ey = acy + AL * 0.96 * Math.sin(-aa * Math.PI / 180), rr2 = -aa * Math.PI / 180, hl2 = 16;
        poly([[acx, acy], [ex, ey]], false); poly([[acx, acy], [ex, ey]], false).hit = 1;
        poly([[ex - hl2 * Math.cos(rr2 - 0.4), ey - hl2 * Math.sin(rr2 - 0.4)], [ex, ey], [ex - hl2 * Math.cos(rr2 + 0.4), ey - hl2 * Math.sin(rr2 + 0.4)]], false);
      });
      if (!o.hl) { var mid = (-a1 - span / 2) * Math.PI / 180, lr = ar0 + Math.max(22, AL * 0.12); L.push({ t: 'x', x: acx + lr * Math.cos(mid), y: acy + lr * Math.sin(mid), s: Math.round(span) + '°', fs: Math.max(14, Math.min(40, AL * 0.13)), col: o.sc || '#111', halo: 1 }); }
    }
    else if (sh === 'carc') {
      /* 圓規畫出的圓／弧：a0 起始角（畫面角度，順時針），as 掃過的角度 */
      var CR2 = w / 2, as = o.as == null ? 360 : o.as, full = Math.abs(as) >= 359.5;
      var cpts = full ? circPts(w / 2, h / 2, CR2, 0, 360, 96) : circPts(w / 2, h / 2, CR2, o.a0 || 0, (o.a0 || 0) + as, Math.max(8, Math.ceil(Math.abs(as) / 3)));
      poly(cpts, false); poly(cpts, false).hit = 1;
      if (o.cm !== false) { poly([[w / 2 - 7, h / 2], [w / 2 + 7, h / 2]], false).sw = 2; poly([[w / 2, h / 2 - 7], [w / 2, h / 2 + 7]], false).sw = 2; }
    }
    else if (sh === 'compass') {
      /* 圓規：針腳在中心，筆尖在右邊中點，鉸鏈在上方 */
      var CRr = w / 2, ccx2 = w / 2, ccy2 = h / 2, hy = compHinge(o), hx = ccx2 + CRr / 2;
      var lg1 = poly([[ccx2, ccy2], [hx - 6, ccy2 - hy]], false); lg1.sw = 9; lg1.col = '#868e96';
      var lg2 = poly([[hx + 6, ccy2 - hy], [w - 4, ccy2 - 10]], false); lg2.sw = 9; lg2.col = '#868e96';
      poly([[ccx2, ccy2], [hx - 6, ccy2 - hy]], false).hit = 1; poly([[hx + 6, ccy2 - hy], [w - 4, ccy2 - 10]], false).hit = 1;
      var nd = poly([[ccx2 - 3, ccy2 - 12], [ccx2, ccy2], [ccx2 + 3, ccy2 - 12]]); nd.fl = '#495057'; nd.col = '#495057'; nd.sw = 1;
      var pc2 = poly([[w - 10, ccy2 - 22], [w, ccy2], [w + 2, ccy2 - 20]]); pc2.fl = o.pc || '#1971c2'; pc2.col = o.pc || '#1971c2'; pc2.sw = 1;
      L.push({ t: 'c', x: hx, y: ccy2 - hy, r: 10, fl: '#495057', col: '#343a40', sw: 2 });
      L.push({ t: 'c', x: hx, y: ccy2 - hy - 26, r: 12, fl: '#fff', col: '#495057', sw: 3 });
    }
    else if (sh === 'arc') {
      /* 弧線箭頭：兩端在框的底邊（往下的在頂邊），箭頭尖在右端（jl 時在左端） */
      var dn = !!o.dn, ey = dn ? 0 : h, sx = o.jl ? w : 0, ex = o.jl ? 0 : w, apts = [];
      for (var aq = 0; aq <= 32; aq++) { var at = aq / 32; apts.push([sx + (ex - sx) * at, ey + (dn ? 1 : -1) * 4 * h * at * (1 - at)]); }
      poly(apts, false);
      var atg = Math.atan2(apts[32][1] - apts[29][1], apts[32][0] - apts[29][0]), ahl = Math.max(12, (o.sw || 3) * 4);
      poly([[ex - ahl * Math.cos(atg - 0.45), ey - ahl * Math.sin(atg - 0.45)], [ex, ey], [ex - ahl * Math.cos(atg + 0.45), ey - ahl * Math.sin(atg + 0.45)]], false);
      var alb = arcLabel(o);
      if (alb) { var afs = Math.max(12, Math.min(o.jfs || 30, w / (alb.length * 0.6 + 0.4))); L.push({ t: 'x', x: w / 2, y: dn ? h + afs * 0.75 : -afs * 0.75, s: alb, fs: afs, col: o.sc || '#e03131', halo: true }); }
    }
    else if (sh === 'line' || sh === 'arrow') {
      var LLc = lineLocal(o), a0 = LLc[0], a1 = LLc[1];
      poly([a0, a1], false);
      if (sh === 'arrow') { var ang = Math.atan2(a1[1] - a0[1], a1[0] - a0[0]), hl = Math.max(14, (o.sw || 3) * 4); poly([[a1[0] - hl * Math.cos(ang - 0.45), a1[1] - hl * Math.sin(ang - 0.45)], a1, [a1[0] - hl * Math.cos(ang + 0.45), a1[1] - hl * Math.sin(ang + 0.45)]], false); }
      if (PVOBJS) {
        /* 夾角度數：這條線打開 ang，或接著的那條打開而且輪到這條來畫（避免畫兩次） */
        var lth = (o.r || 0) * Math.PI / 180, lc = Math.cos(-lth), ls = Math.sin(-lth);
        var toL = function (P) { var dx = P[0] - (o.x + w / 2), dy = P[1] - (o.y + h / 2), lx = dx * lc - dy * ls, ly = dx * ls + dy * lc; if (o.fx) lx = -lx; return [lx + w / 2, ly + h / 2]; };
        lineJoints(o, PVOBJS).forEach(function (J) {
          var q = J.q; if (!o.ang && !q.ang) return; if (q.ang && (!o.ang || q.id < o.id)) return;
          var t1 = Math.atan2(J.a[1] - J.j[1], J.a[0] - J.j[0]), t2 = Math.atan2(J.b[1] - J.j[1], J.b[0] - J.j[0]), dt = t2 - t1;
          while (dt > Math.PI) dt -= 2 * Math.PI; while (dt < -Math.PI) dt += 2 * Math.PI;
          var la = Math.hypot(J.a[0] - J.j[0], J.a[1] - J.j[1]), lb = Math.hypot(J.b[0] - J.j[0], J.b[1] - J.j[1]), R = Math.max(14, Math.min(42, la * 0.4, lb * 0.4)), deg = Math.abs(dt) * 180 / Math.PI;
          var col = o.angc || '#e03131', pts = [];
          if (Math.round(deg) === 90) { var u1 = [Math.cos(t1), Math.sin(t1)], u2 = [Math.cos(t2), Math.sin(t2)], R2 = R * 0.6; pts = [[J.j[0] + u1[0] * R2, J.j[1] + u1[1] * R2], [J.j[0] + (u1[0] + u2[0]) * R2, J.j[1] + (u1[1] + u2[1]) * R2], [J.j[0] + u2[0] * R2, J.j[1] + u2[1] * R2]]; }
          else for (var ai = 0; ai <= 24; ai++) { var aa = t1 + dt * ai / 24; pts.push([J.j[0] + R * Math.cos(aa), J.j[1] + R * Math.sin(aa)]); }
          var ap = poly(pts.map(toL), false); ap.col = col; ap.sw = 2.5;
          var bm = t1 + dt / 2, fs0 = 22, lr = R + fs0 * 0.95, lp = toL([J.j[0] + lr * Math.cos(bm), J.j[1] + lr * Math.sin(bm)]);
          L.push({ t: 'x', x: lp[0], y: lp[1], s: lineAngTxt(deg), fs: fs0, col: col, halo: true, nf: true });
        });
      }
    } else if (sh === 'grid') {
      poly([[0, 0], [w, 0], [w, h], [0, h]]);
      var r = o.rows || 2, c = o.cols || 2;
      for (var y = 1; y < r; y++) poly([[0, h * y / r], [w, h * y / r]], false);
      for (var x = 1; x < c; x++) poly([[w * x / c, 0], [w * x / c, h]], false);
    }
    else if (sh === 'ruler') {
      var rn = o.n || 15, fsr = Math.max(10, Math.min(28, h * 0.26));
      poly([[0, 0], [w, 0], [w, h], [0, h]]);
      for (var ri = 0; ri <= rn * 10; ri++) {
        var rx = w * ri / (rn * 10), rl = ri % 10 === 0 ? h * 0.5 : ri % 5 === 0 ? h * 0.36 : h * 0.22;
        poly([[rx, 0], [rx, rl]], false);
        if (ri % 10 === 0) L.push({ t: 'x', x: rx, y: h * 0.5 + fsr * 0.8, s: String(ri / 10), fs: fsr });
      }
    } else if (sh === 'protr') {
      var pcx = w / 2, pcy = h, R = Math.min(w / 2, h), arc = [], pd, fsp = Math.max(9, Math.min(20, R * 0.075));
      for (pd = 0; pd <= 180; pd += 3) arc.push([pcx + R * Math.cos(pd * Math.PI / 180), pcy - R * Math.sin(pd * Math.PI / 180)]);
      poly(arc);
      for (pd = 0; pd <= 180; pd += 2) {
        var pl = pd % 10 === 0 ? R * 0.14 : pd % 5 === 0 ? R * 0.1 : R * 0.06, pc = Math.cos(pd * Math.PI / 180), ps = Math.sin(pd * Math.PI / 180);
        poly([[pcx + R * pc, pcy - R * ps], [pcx + (R - pl) * pc, pcy - (R - pl) * ps]], false);
        if (pd % 10 === 0) {
          L.push({ t: 'x', x: pcx + R * 0.8 * pc, y: pcy - R * 0.8 * ps, s: String(pd), fs: fsp, halo: 1 });
          L.push({ t: 'x', x: pcx + R * 0.62 * pc, y: pcy - R * 0.62 * ps, s: String(180 - pd), fs: fsp * 0.85, halo: 1 });
        }
      }
      for (pd = 0; pd <= 180; pd += 10) poly([[pcx, pcy], [pcx + R * Math.cos(pd * Math.PI / 180), pcy - R * Math.sin(pd * Math.PI / 180)]], false).sw = Math.max(0.6, (o.sw || 3) * 0.45);
      poly([[pcx - R * 0.06, pcy], [pcx + R * 0.06, pcy]], false); poly([[pcx, pcy - R * 0.06], [pcx, pcy]], false);
    } else if (sh === 'zycell') {
      var zr = Math.max(1, o.rows || 1), zc = h / zr, zi, zd;
      poly([[0, 0], [w, 0], [w, h], [0, h]]);
      poly([[zc, 0], [zc, h]], false);
      for (zi = 1; zi < zr; zi++) poly([[0, zc * zi], [w, zc * zi]], false).sw = Math.max(1, (o.sw || 3) * 0.7);
      for (zi = 0; zi < zr; zi++) {
        zd = poly([[zc / 2, zc * zi], [zc / 2, zc * (zi + 1)]], false); zd.sw = 1; zd.dash = '7 6';
        zd = poly([[0, zc * (zi + 0.5)], [zc, zc * (zi + 0.5)]], false); zd.sw = 1; zd.dash = '7 6';
      }
    } else if (sh === 'sq45' || sh === 'sq30') {
      var TP = [[0, 0], [0, h], [w, h]];
      poly(TP);
      var ta = Math.hypot(w, 0), tb = Math.hypot(w, h), tc = h, tp = ta + tb + tc, icx = (w * TP[0][0] + tb * TP[1][0] + tc * TP[2][0]) / tp, icy = (w * TP[0][1] + tb * TP[1][1] + tc * TP[2][1]) / tp;
      poly(TP.map(function (v) { return [icx + (v[0] - icx) * 0.5, icy + (v[1] - icy) * 0.5]; })).sw = Math.max(0.8, (o.sw || 3) * 0.5);
      var ucm = 40 * w / (o.n ? o.n * 40 : 600), tk;
      for (tk = 0; tk * ucm / 2 <= w + 0.01; tk++) { var tx = tk * ucm / 2, tl = tk % 2 === 0 ? 14 : 8; poly([[tx, h], [tx, h - tl]], false).sw = 1; if (tk % 2 === 0 && tk > 0) L.push({ t: 'x', x: tx, y: h - 24, s: String(tk / 2), fs: 12, halo: 1 }); }
      for (tk = 1; tk * ucm / 2 <= h + 0.01; tk++) { var ty = h - tk * ucm / 2, tl2 = tk % 2 === 0 ? 14 : 8; poly([[0, ty], [tl2, ty]], false).sw = 1; }
      poly([[0, h - 18], [18, h - 18], [18, h]], false).sw = 1;
    } else if (sh === 'numline') {
      var nmin = o.nmin == null ? 0 : o.nmin, nmax = o.nmax == null ? 10 : o.nmax, st = o.st || 1, mg = o.gm != null ? o.gm : w * 0.05, ly = o.gm != null ? Math.round(h * 0.4) : h * 0.4, fsn = Math.max(12, Math.min(34, h * 0.3));
      if (nmax <= nmin) nmax = nmin + 1;
      var NX = function (v) { return o.gs ? mg + (v - nmin) / st * o.gs : mg + (w - 2 * mg) * (v - nmin) / (nmax - nmin); };
      poly([[0, ly], [w, ly]], false);
      if (o.ae !== 'none') { poly([[w - 14, ly - 8], [w, ly], [w - 14, ly + 8]], false); if (o.ae !== 'right') poly([[14, ly - 8], [0, ly], [14, ly + 8]], false); }
      var seg = Math.abs(NX(nmin + st) - NX(nmin));
      fsn = Math.min(fsn, Math.max(11, seg * (o.lf === 'm' ? 0.55 : 0.78)));
      var cnt = Math.min(60, Math.floor((nmax - nmin) / st + 1e-9)), tky = ly + h * 0.16, sub = o.sub || 0, hidK = {};
      (o.hid || []).forEach(function (v) { hidK[nlKey(v)] = 1; });
      for (var ni = 0; ni <= cnt; ni++) {
        var nv = nmin + ni * st, nx = NX(nv);
        poly([[nx, ly - h * 0.16], [nx, tky]], false);
        if (sub > 1 && ni < cnt) for (var sj = 1; sj < sub; sj++) { var sx = NX(nv + st * sj / sub); poly([[sx, ly - h * 0.08], [sx, ly + h * 0.08]], false).sw = Math.max(1, (o.sw || 3) * 0.6); }
        if (o.nh) continue;
        var frq = o.lf === 'f' || o.lf === 'm' || o.lf === 'b', lyc = tky + fsn * (frq ? 1.3 : 0.9), key = nlKey(nv), lyu = ly - h * 0.16 - fsn * 0.75;
        if (hidK[key]) {
          var cw = Math.min(fsn * 1.5, seg * 0.9), chh = fsn * (frq ? 2.2 : 1.25);
          if (o.lf === 'b') { var cu = poly([[nx - cw / 2, lyu - fsn * 0.6], [nx + cw / 2, lyu - fsn * 0.6], [nx + cw / 2, lyu + fsn * 0.6], [nx - cw / 2, lyu + fsn * 0.6]]); cu.fl = '#ffe066'; cu.col = '#e0a800'; cu.sw = 2; cu.nv = key; L.push({ t: 'x', x: nx, y: lyu, s: '?', fs: fsn * 0.8, col: '#8a6100', nv: key }); }
          var cv = poly([[nx - cw / 2, lyc - chh / 2], [nx + cw / 2, lyc - chh / 2], [nx + cw / 2, lyc + chh / 2], [nx - cw / 2, lyc + chh / 2]]); cv.fl = '#ffe066'; cv.col = '#e0a800'; cv.sw = 2; cv.nv = key;
          L.push({ t: 'x', x: nx, y: lyc, s: '?', fs: fsn * 0.9, col: '#8a6100', nv: key });
          continue;
        }
        nlLabel(L, poly, o, nv, nx, lyc, fsn, key);
        /* 小數＋分數對照：上面寫小數，下面寫分數 */
        if (o.lf === 'b') L.push({ t: 'x', x: nx, y: lyu, s: String(Math.round(nv * 1000) / 1000), fs: fsn * 0.85, nv: key, col: '#1864ab' });
      }
      (o.jp || []).forEach(function (J) {
        var ax = NX(J.a), bx = NX(J.b), dn = !!J.dn, dx = bx - ax, ah = Math.min(110, Math.max(18, Math.abs(dx) * 0.35)), col = J.c || '#e03131';
        var y0 = dn ? tky + fsn * (o.nh ? 0.4 : (o.lf === 'f' || o.lf === 'm' || o.lf === 'b' ? 2.6 : 1.7)) : ly - h * 0.16 - 2, sg = dn ? 1 : -1, pts = [];
        for (var q = 0; q <= 24; q++) { var tq = q / 24; pts.push([ax + dx * tq, y0 + sg * 4 * ah * tq * (1 - tq)]); }
        var ar = poly(pts, false); ar.col = col; ar.sw = Math.max(2, (o.sw || 3) * 0.9);
        var tg = Math.atan2(pts[24][1] - pts[22][1], pts[24][0] - pts[22][0]), hl = 13;
        var hd = poly([[bx - hl * Math.cos(tg - 0.45), y0 - hl * Math.sin(tg - 0.45)], [bx, y0], [bx - hl * Math.cos(tg + 0.45), y0 - hl * Math.sin(tg + 0.45)]], false); hd.col = col; hd.sw = ar.sw;
        var jfs = Math.max(10, Math.min(fsn * 0.8, Math.abs(dx) / (String(J.t || '').length * 0.6 + 0.4)));
        if (J.t) L.push({ t: 'x', x: (ax + bx) / 2, y: y0 + sg * (ah + jfs * 0.7), s: J.t, fs: jfs, col: col, halo: true });
      });
      (o.pts || []).forEach(function (P) {
        var px = NX(P.v), col = P.c || '#1971c2';
        L.push({ t: 'c', x: px, y: ly, r: Math.max(7, (o.sw || 3) * 2.4), fl: P.ho ? '#ffffff' : col, col: col, sw: 3 });
        if (P.t) L.push({ t: 'x', x: px, y: ly - h * 0.16 - fsn * 0.6, s: P.t, fs: fsn * 0.8, col: col, halo: true });
      });
    } else if (sh === 'clock') {
      /* 時鐘：dm 'a' 指針、'd' 數位、'b' 兩種；hs 顯示哪些指針（h 時、m 分、s 秒） */
      var CG = clockGeo(o), ccx = CG.cx, ccy = CG.cy, CR = CG.R, T = clockSec(o), ck, fsc = Math.max(12, CR * 0.2), hs = o.hs == null ? 'hm' : o.hs;
      var eLbl = null, PX = function (deg, r) { var a = deg * Math.PI / 180; return [ccx + r * Math.sin(a), ccy - r * Math.cos(a)]; };
      if (CG.R > 0) {
        poly(circPts(ccx, ccy, CR, 0, 360, 96).slice(0, 96));
        var HA = clockAng(o), hdeg = HA.h * 180 / Math.PI, mdeg = HA.m * 180 / Math.PI;
        /* 經過時間：60 分鐘內塗分針掃過的範圍，超過就塗時針掃過的範圍 */
        if (o.es != null) {
          var dur = ((T - o.es) % 86400 + 86400) % 86400, es = o.es, useM = dur <= 3600;
          var d0 = useM ? (es % 3600) / 10 : (es % 43200) / 120, d1 = d0 + (useM ? dur / 10 : dur / 120);
          if (dur > 0) { var sec = poly([[ccx, ccy]].concat(circPts(ccx, ccy, CR * (useM ? 0.9 : 0.6), d0 - 90, d1 - 90, Math.max(6, Math.ceil((d1 - d0) / 4))))); sec.fl = useM ? 'rgba(64,192,87,.32)' : 'rgba(250,176,5,.38)'; sec.col = 'none'; }
          var gp = PX(d0, CR * (useM ? 0.68 : 0.45)), gh = poly([[ccx, ccy], gp], false); gh.col = '#868e96'; gh.dash = '7 6'; gh.sw = useM ? 3 : 5;
          var dh = Math.floor(dur / 3600), dmn = Math.floor(dur / 60) % 60, dsc = dur % 60;
          var etx = '經過 ' + (dh ? dh + ' 小時 ' : '') + (dmn || !dh ? dmn + ' 分' : '') + (dsc && hs.indexOf('s') >= 0 ? ' ' + dsc + ' 秒' : '');
          var efs = Math.max(12, CR * 0.1), ew = etx.length * efs * 0.95 + 16, ey = ccy + CR * 0.44;
          var eb = poly([[ccx - ew / 2, ey - efs * 0.75], [ccx + ew / 2, ey - efs * 0.75], [ccx + ew / 2, ey + efs * 0.75], [ccx - ew / 2, ey + efs * 0.75]]); eb.fl = 'rgba(255,255,255,.92)'; eb.col = '#2b8a3e'; eb.sw = 1.5;
          eLbl = { t: 'x', x: ccx, y: ey, s: etx, fs: efs, col: '#2b8a3e' };
        }
        var tk = o.tk || 'all';
        for (ck = 0; ck < 60; ck++) { if (tk === 'none' || (tk === 'hour' && ck % 5)) continue; var cl = ck % 5 === 0 ? CR * 0.09 : CR * 0.04; poly([PX(ck * 6, CR * 0.97), PX(ck * 6, CR * 0.97 - cl)], false); }
        if (!o.nn) for (ck = 1; ck <= 12; ck++) { var np = PX(ck * 30, CR * 0.76); L.push({ t: 'x', x: np[0], y: np[1], s: String(ck), fs: fsc }); }
        /* 外圈分鐘數字／內圈 24 時制 */
        if (o.on === 'min') for (ck = 0; ck < 12; ck++) { var mp = PX(ck * 30, CR * 1.13); L.push({ t: 'x', x: mp[0], y: mp[1], s: String(ck * 5), fs: Math.max(11, CR * 0.1), col: '#c2255c', halo: 1 }); }
        if (o.on === '24') for (ck = 1; ck <= 12; ck++) { var p24 = PX(ck * 30, CR * (o.nn ? 0.76 : 0.57)); L.push({ t: 'x', x: p24[0], y: p24[1], s: String(ck + 12), fs: Math.max(10, CR * 0.1), col: '#c2255c' }); }
        if (o.ga) {
          /* 刻度角度：從起點刻度（g0 分）往右（順時針）或往左數，每一小格 6°，每 5 小格 30° */
          var g0 = o.g0 || 0, gdir = o.gd === 'ccw' ? -1 : 1, g5 = o.g5 !== false, gcol = '#1971c2', gk0 = o.on === 'min' ? 0.14 : 0;
          var gl = poly([[ccx, ccy], PX(g0 * 6, CR * 0.97)], false); gl.col = gcol; gl.sw = 2; gl.dash = '6 5';
          for (var gk = 0; gk < 60; gk++) {
            var rel = (((gk - g0) * gdir) % 60 + 60) % 60; if (g5 && rel % 5) continue;
            var gpp = PX(gk * 6, CR * ((g5 ? 1.13 : (gk % 5 ? 1.09 : 1.15)) + gk0));
            L.push({ t: 'x', x: gpp[0], y: gpp[1], s: (rel * 6) + '°', fs: g5 ? Math.max(12, CR * 0.1) : Math.max(9, CR * (gk % 5 ? 0.05 : 0.07)), col: rel === 0 ? '#e03131' : gcol, halo: 1 });
          }
        }
        /* 兩針夾角（取 180° 以內那一邊） */
        if (o.ha) {
          var dA = ((mdeg - hdeg) % 360 + 360) % 360, from = hdeg, span = dA;
          if (dA > 180) { from = mdeg; span = 360 - dA; }
          var arr = CR * 0.24, apts = circPts(ccx, ccy, arr, from - 90, from + span - 90, Math.max(4, Math.ceil(span / 4)));
          var asec = poly([[ccx, ccy]].concat(apts)); asec.fl = 'rgba(253,126,20,.35)'; asec.col = '#e8590c'; asec.sw = 2;
          var lp = PX(from + span / 2, arr + CR * 0.13);
          L.push({ t: 'x', x: lp[0], y: lp[1], s: (Math.round(span * 10) / 10) + '°', fs: Math.max(12, CR * 0.11), col: '#d9480f', halo: 1 });
        }
        if (hs.indexOf('h') >= 0) L.push({ t: 'p', pts: [[ccx, ccy], PX(hdeg, CR * 0.45)], c: false, sw: Math.max(5, CR * 0.04) });
        if (hs.indexOf('m') >= 0) L.push({ t: 'p', pts: [[ccx, ccy], PX(mdeg, CR * 0.68)], c: false, sw: Math.max(3, CR * 0.025) });
        if (hs.indexOf('s') >= 0) { var sdeg = HA.s * 180 / Math.PI; L.push({ t: 'p', pts: [PX(sdeg + 180, CR * 0.12), PX(sdeg, CR * 0.8)], c: false, sw: Math.max(1.5, CR * 0.012), col: '#e03131' }); }
        L.push({ t: 'p', pts: [[ccx, ccy], [ccx + 0.1, ccy]], c: false, sw: Math.max(8, CR * 0.07) });
        if (eLbl) L.push(eLbl);
      }
      if (CG.D) {
        var DB = CG.D, dr = poly([[DB[0], DB[1]], [DB[0] + DB[2], DB[1]], [DB[0] + DB[2], DB[1] + DB[3]], [DB[0], DB[1] + DB[3]]]); dr.fl = '#fff'; dr.sw = Math.max(2, (o.sw || 3));
        if (o.dh) {
          /* 數位答案蓋住：點一下翻開 */
          var cv = poly([[DB[0] + 4, DB[1] + 4], [DB[0] + DB[2] - 4, DB[1] + 4], [DB[0] + DB[2] - 4, DB[1] + DB[3] - 4], [DB[0] + 4, DB[1] + DB[3] - 4]]); cv.fl = '#ffe066'; cv.col = '#e0a800'; cv.sw = 2; cv.dc = 1;
          L.push({ t: 'x', x: DB[0] + DB[2] / 2, y: DB[1] + DB[3] / 2, s: '? 點一下看答案', fs: Math.min(DB[3] * 0.45, DB[2] / 8), col: '#8a6100', dc: 1 });
        } else {
          var hh2 = Math.floor(T / 3600) % 12, mm2 = Math.floor(T / 60) % 60, ss2 = T % 60, p2 = function (v) { return (v < 10 ? '0' : '') + v; };
          if (o.h24) hh2 = Math.floor(T / 3600) % 24; else if (hh2 === 0) hh2 = 12;
          var dtx = (o.dp && !o.h24 ? (Math.floor(T / 3600) % 24 < 12 ? '上午 ' : '下午 ') : '') + hh2 + ':' + p2(mm2) + (hs.indexOf('s') >= 0 ? ':' + p2(ss2) : '');
          L.push({ t: 'x', x: DB[0] + DB[2] / 2, y: DB[1] + DB[3] / 2, s: dtx, fs: Math.min(DB[3] * 0.62, DB[2] / (dtx.length * 0.58 + 0.4)), dc: 1 });
        }
      }
    }
    return L;
  }
  function shapeSvg(o) {
    var g = shapeGeo(o), fill = o.fill ? (o.fc || '#ffd6e0') : 'none', sw = o.sw || 3, out = '';
    g.forEach(function (it, i) {
      var f = (i === 0 && it.c !== false) ? fill : 'none';
      var nva = (it.nv != null ? ' data-nv="' + it.nv + '"' : '') + (it.dc ? ' data-dc="1"' : '');
      if (it.t === 'x') { out += '<text' + nva + (it.nf && o.fx ? ' transform="translate(' + (2 * it.x).toFixed(1) + ',0) scale(-1,1)"' : '') + ' x="' + it.x.toFixed(1) + '" y="' + it.y.toFixed(1) + '" font-size="' + it.fs.toFixed(1) + '" text-anchor="middle" dominant-baseline="central" stroke="' + (it.halo ? '#fff' : 'none') + '" stroke-width="3" stroke-linejoin="round" paint-order="stroke" fill="' + (it.col || o.sc || '#111') + '">' + esc(it.s) + '</text>'; return; }
      if (it.t === 'c') { out += '<circle cx="' + it.x.toFixed(1) + '" cy="' + it.y.toFixed(1) + '" r="' + it.r.toFixed(1) + '" fill="' + it.fl + '" stroke="' + it.col + '" stroke-width="' + it.sw + '"/>'; return; }
      if (it.hit) { out += '<polyline points="' + it.pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '" fill="none" stroke="transparent" stroke-width="22" class="hit"/>'; return; }
      if (it.fl) f = it.fl;
      if (it.t === 'e') out += '<ellipse cx="' + o.w / 2 + '" cy="' + o.h / 2 + '" rx="' + o.w / 2 + '" ry="' + o.h / 2 + '" fill="' + fill + '"/>';
      else out += '<polyline points="' + it.pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + (it.c ? ' ' + it.pts[0][0].toFixed(1) + ',' + it.pts[0][1].toFixed(1) : '') + '" fill="' + f + '"' + (it.sw ? ' stroke-width="' + it.sw.toFixed(1) + '"' : '') + (it.dash ? ' stroke-dasharray="' + it.dash + '"' : '') + (it.col ? ' stroke="' + it.col + '"' : '') + nva + '/>';
    });
    return '<svg width="' + o.w + '" height="' + o.h + '" viewBox="0 0 ' + o.w + ' ' + o.h + '" style="overflow:visible;opacity:' + (o.op == null ? 1 : o.op) + '" stroke="' + (o.sc || '#111') + '" stroke-width="' + sw + '" stroke-linejoin="round" stroke-linecap="round">' + out + '</svg>';
  }
  function drawShape(ctx, o) {
    ctx.save(); ctx.translate(-o.w / 2, -o.h / 2); ctx.globalAlpha = o.op == null ? 1 : o.op;
    ctx.strokeStyle = o.sc || '#111'; ctx.lineWidth = o.sw || 3; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    shapeGeo(o).forEach(function (it, i) {
      if (it.hit) return;
      if (it.t === 'c') { ctx.save(); ctx.beginPath(); ctx.arc(it.x, it.y, it.r, 0, Math.PI * 2); ctx.fillStyle = it.fl; ctx.fill(); ctx.lineWidth = it.sw; ctx.strokeStyle = it.col; ctx.stroke(); ctx.restore(); return; }
      if (it.t === 'x') { ctx.save(); ctx.fillStyle = it.col || o.sc || '#111'; ctx.font = it.fs + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; var tx0 = it.x; if (it.nf && o.fx) { ctx.translate(2 * it.x, 0); ctx.scale(-1, 1); } if (it.halo) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.strokeText(it.s, tx0, it.y); } ctx.fillText(it.s, tx0, it.y); ctx.restore(); return; }
      ctx.lineWidth = it.sw || o.sw || 3; ctx.setLineDash(it.dash ? it.dash.split(' ').map(Number) : []);
      ctx.beginPath();
      if (it.t === 'e') ctx.ellipse(o.w / 2, o.h / 2, Math.max(1, o.w / 2), Math.max(1, o.h / 2), 0, 0, Math.PI * 2);
      else { ctx.moveTo(it.pts[0][0], it.pts[0][1]); for (var j = 1; j < it.pts.length; j++) ctx.lineTo(it.pts[j][0], it.pts[j][1]); if (it.c) ctx.closePath(); }
      if (i === 0 && o.fill && it.c !== false) { ctx.fillStyle = o.fc || '#ffd6e0'; ctx.fill(); }
      if (it.fl) { ctx.fillStyle = it.fl; ctx.fill(); }
      if (it.col !== 'none') { ctx.save(); if (it.col) ctx.strokeStyle = it.col; ctx.stroke(); ctx.restore(); }
    });
    ctx.restore();
  }
  function imgFilter(o) { var f = o.fl; if (!f) return ''; var r = []; if (f.b != null && f.b !== 100) r.push('brightness(' + f.b + '%)'); if (f.c != null && f.c !== 100) r.push('contrast(' + f.c + '%)'); if (f.g) r.push('grayscale(100%)'); return r.join(' '); }
  function drawObj(ctx, o) {
    ctx.save();
    ctx.translate(o.x + o.w / 2, o.y + o.h / 2); ctx.rotate((o.r || 0) * Math.PI / 180); if (o.fx) ctx.scale(-1, 1);
    if (o.k === 'i') { var im = imgEl(o.src); if (im && im.complete && im.naturalWidth) { var cr = o.cr || [0, 0, 0, 0], nw = im.naturalWidth, nh = im.naturalHeight, fs = imgFilter(o); if (fs) { try { ctx.filter = fs; } catch (x) {} } var rd = Math.min(o.rd || 0, o.w / 2, o.h / 2); if (o.op != null) ctx.globalAlpha *= o.op;
            if (rd > 0) { ctx.beginPath(); ctx.moveTo(-o.w / 2 + rd, -o.h / 2); ctx.arcTo(o.w / 2, -o.h / 2, o.w / 2, o.h / 2, rd); ctx.arcTo(o.w / 2, o.h / 2, -o.w / 2, o.h / 2, rd); ctx.arcTo(-o.w / 2, o.h / 2, -o.w / 2, -o.h / 2, rd); ctx.arcTo(-o.w / 2, -o.h / 2, o.w / 2, -o.h / 2, rd); ctx.closePath(); ctx.save(); ctx.clip(); }
            ctx.drawImage(im, cr[0] * nw, cr[1] * nh, nw * (1 - cr[0] - cr[2]), nh * (1 - cr[1] - cr[3]), -o.w / 2, -o.h / 2, o.w, o.h);
            if (rd > 0) ctx.restore();
            if (o.bd) { try { ctx.filter = 'none'; } catch (x) {} var bw = o.bw || 4; ctx.lineWidth = bw; ctx.strokeStyle = o.bd; if (rd > 0) { ctx.stroke(); } else ctx.strokeRect(-o.w / 2 + bw / 2, -o.h / 2 + bw / 2, o.w - bw, o.h - bw); } } else { ctx.fillStyle = '#eef1f7'; ctx.fillRect(-o.w / 2, -o.h / 2, o.w, o.h); } }
    else if (o.k === 'g') { drawShape(ctx, o); if (o.txt) { var gfs = o.fs || 32; ctx.globalAlpha = 1; ctx.fillStyle = o.tc || '#111'; ctx.font = gfs + 'px ' + ffs(o) + '"PingFang TC","Noto Sans TC",sans-serif'; ctx.textBaseline = 'middle'; var gl = String(o.txt).split('\n'); gl.forEach(function (l, i) { var gal = lineAl(o, i, o.al || 'center'); ctx.textAlign = gal; var gx = gal === 'center' ? 0 : gal === 'right' ? o.w / 2 - 8 : -o.w / 2 + 8; ctx.fillText(l, gx, (i - (gl.length - 1) / 2) * gfs * (o.lh || 1.3), o.w - 12); }); } }
    else if (o.k === 'v') { ctx.fillStyle = '#111'; ctx.fillRect(-o.w / 2, -o.h / 2, o.w, o.h); ctx.fillStyle = '#e53935'; var r0 = Math.min(o.w, o.h) * 0.14; ctx.beginPath(); ctx.moveTo(-r0 * 0.7, -r0); ctx.lineTo(r0 * 1.1, 0); ctx.lineTo(-r0 * 0.7, r0); ctx.closePath(); ctx.fill(); }
    else if (o.k === 'n') {
      ctx.fillStyle = o.c || '#fff3a6'; ctx.shadowColor = 'rgba(0,0,0,.18)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3; ctx.fillRect(-o.w / 2, -o.h / 2, o.w, o.h); ctx.shadowColor = 'transparent';
      var nfs = o.fs || 28; ctx.fillStyle = '#333'; ctx.font = nfs + 'px ' + ffs(o) + '"PingFang TC","Noto Sans TC",sans-serif'; ctx.textBaseline = 'top';
      String(o.txt || '').split('\n').forEach(function (l, i) { var nal = lineAl(o, i, o.al || 'left'); ctx.textAlign = nal; var nx = nal === 'center' ? 0 : nal === 'right' ? o.w / 2 - 12 : -o.w / 2 + 12; ctx.fillText(l, nx, -o.h / 2 + 12 + i * nfs * (o.lh || 1.35), o.w - 24); });
    }
    else if (o.k === 't') {
      if (o.bd) { ctx.strokeStyle = o.bd; ctx.lineWidth = o.bw || 3; ctx.strokeRect(-o.w / 2, -o.h / 2, o.w, o.h); }
      var fs = o.fs || 36; ctx.fillStyle = o.c || '#111'; ctx.font = fs + 'px ' + ffs(o) + '"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif'; ctx.textBaseline = 'top';
      var lines = String(o.txt || '').split('\n');
      if (!o.v) { lines.forEach(function (l, i) { var tal = lineAl(o, i, o.al || 'left'); ctx.textAlign = tal; var tx = tal === 'center' ? 0 : tal === 'right' ? o.w / 2 - 8 : -o.w / 2 + 8; ctx.fillText(l, tx, -o.h / 2 + 6 + i * fs * (o.lh || 1.35), o.w - 16); }); }
      else lines.forEach(function (l, i) { var x = o.w / 2 - 8 - (i + 1) * fs * (o.lh || 1.35); Array.from(l).forEach(function (ch, j) { ctx.fillText(ch, x, -o.h / 2 + 6 + j * fs * 1.1); }); });
    }
    ctx.restore();
  }
  /* 畫整張畫板；scale = 畫布像素 / 1600；full=true 時連圖片文字一起畫（縮圖用） */
  function render(ctx, objs, scale, bg, full, vp) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); } else ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.setTransform(scale, 0, 0, scale, vp ? -vp.x * scale : 0, vp ? -vp.y * scale : 0);
    PVOBJS = objs;
    if (full) for (var j = 0; j < objs.length; j++) if (objs[j].k !== 's') drawObj(ctx, objs[j]);
    for (var i = 0; i < objs.length; i++) { var o = objs[i]; if (o.k === 's') drawStroke(ctx, o); }
  }
  /* 把稀疏的點補密，讓局部擦除準確 */
  function densify(p, step) {
    if (p.length <= 2) return p.slice();
    var out = [p[0], p[1]];
    for (var i = 2; i < p.length; i += 2) {
      var x0 = out[out.length - 2], y0 = out[out.length - 1], x1 = p[i], y1 = p[i + 1];
      var d = Math.hypot(x1 - x0, y1 - y0), k = Math.floor(d / step);
      for (var j = 1; j <= k; j++) { var t = j * step / d; if (t < 1) out.push(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t)); }
      if (out[out.length - 2] !== x1 || out[out.length - 1] !== y1) out.push(x1, y1);
    }
    return out;
  }
  /* 用圓形 (x,y,r) 擦一條筆劃，回傳 null(沒碰到) 或剩下的片段陣列 */
  function eraseStroke(o, x, y, r) {
    var p = o.p, rr = r + o.w / 2, hit = false, segs = [], cur = [];
    for (var i = 0; i < p.length; i += 2) {
      var inside = (p[i] - x) * (p[i] - x) + (p[i + 1] - y) * (p[i + 1] - y) <= rr * rr;
      if (inside) { hit = true; if (cur.length) { segs.push(cur); cur = []; } }
      else cur.push(p[i], p[i + 1]);
    }
    if (!hit) return null;
    if (cur.length) segs.push(cur);
    return segs.filter(function (s) { return s.length >= 4; }).map(function (s) { var f = { id: uid(), k: 's', by: o.by, c: o.c, w: o.w, p: s }; if (o.t) f.t = o.t; return f; });
  }
  /* del 和 add 有同一個 id 時是「修改」，原地替換、不改變上下層順序 */
  function applyOp(objs, op) {
    var addIds = {}; (op.add || []).forEach(function (o) { addIds[o.id] = o; });
    if (op.del && op.del.length) {
      var dm = {}; op.del.forEach(function (id) { if (!addIds[id]) dm[id] = 1; });
      for (var i = objs.length - 1; i >= 0; i--) if (dm[objs[i].id]) objs.splice(i, 1);
    }
    (op.add || []).forEach(function (o) {
      for (var j = 0; j < objs.length; j++) if (objs[j].id === o.id) { objs[j] = o; return; }
      objs.push(o);
    });
    if (op.ord) applyOrd(objs, op.ord);
    return objs;
  }
  /* 圖層順序：只重排「物件」（非筆劃），筆劃的位置不動 */
  function applyOrd(objs, ids) {
    var slots = [], map = {};
    objs.forEach(function (o, i) { if (o.k !== 's') { slots.push(i); map[o.id] = o; } });
    var seq = ids.filter(function (id) { return map[id]; });
    if (seq.length !== slots.length) { var have = {}; seq.forEach(function (id) { have[id] = 1; }); slots.forEach(function (i) { if (!have[objs[i].id]) seq.push(objs[i].id); }); }
    var objsCopy = seq.map(function (id) { return map[id]; });
    slots.forEach(function (i, j) { objs[i] = objsCopy[j]; });
  }
  /* 互動畫板 */
  function view(host, opt) {
    var stage = document.createElement('div'); stage.className = 'wb-stage';
    var base = document.createElement('canvas'), top = document.createElement('canvas');
    base.className = 'wb-base'; top.className = 'wb-top';
    var bgl = document.createElement('div'); bgl.className = 'wb-bgl';
    var layer = document.createElement('div'); layer.className = 'wb-objs';
    var sel = document.createElement('div'); sel.className = 'wb-sel';
    var vlayer = document.createElement('div'); vlayer.className = 'wb-objs wb-vids';
    var hov = document.createElement('div'); hov.className = 'wb-sel wb-hov';
    stage.appendChild(bgl); stage.appendChild(layer); stage.appendChild(base); stage.appendChild(top); stage.appendChild(vlayer); stage.appendChild(hov); stage.appendChild(sel); host.appendChild(stage);
    var bctx = base.getContext('2d'), tctx = top.getContext('2d');
    var V = { objs: [], bid: null, tool: { mode: 'pen', color: '#111', width: 4 }, editable: false, hist: {} };
    var scale = 1, dpr = 1, dirty = true, lives = {}, mine = null, erasing = null, shaping = null, zooming = null, lasso = null, lassoPid = null, lassoBase = null, lassoRect = false;
    V.vp = { x: 0, y: 0, z: 1 };
    function S_() { return scale * V.vp.z; }
    function applyVp() {
      var s = S_();
      [bgl, layer, vlayer, hov, sel].forEach(function (l) { l.style.transform = 'scale(' + s + ') translate(' + (-V.vp.x) + 'px,' + (-V.vp.y) + 'px)'; });
      stage.style.setProperty('--inv', 1 / s);
      stage.classList.toggle('zoomed', V.vp.z > 1.001);
      dirty = true;
    }
    /* 背景：'' 空白、'dots' 格點、'grid' 格線（每格 40） */
    V.bg = '';
    V.bc = ''; V.setBc = function (c) { V.bc = okColor(c); bgl.style.backgroundColor = V.bc; dirty = true; };
    /* 格點／格線可帶間距，例如 'grid:20'（預設 40） */
    V.gz = 40;
    V.setBg = function (b) {
      var bp = String(b || '').split(':'), z = +bp[1], lv = +bp[2];
      V.bg = bp[0]; V.gz = (V.bg === 'dots' || V.bg === 'grid') && z > 0 ? z : 40;
      V.glv = lv >= 1 && lv <= 6 ? Math.round(lv) : 3;
      var GC = [null, ['#e3e7f1', '#b5bfd3', '#8b97b1'], ['#d7dde9', '#9da9c3', '#6f7c99'], ['#cdd3e3', '#8795b5', '#56627f'], ['#b9c1d5', '#6b7a9c', '#414c68'], ['#a3adc6', '#54627f', '#2f3850'], ['#8b97b1', '#3f4a63', '#1f2638']][V.glv];
      bgl.className = 'wb-bgl' + (V.bg ? ' bg-' + V.bg : '');
      var gz = V.gz;
      if (V.bg === 'dots') { var rr = Math.max(0.8, Math.min(2, gz / 12)); bgl.style.backgroundImage = 'radial-gradient(circle,' + GC[2] + ' ' + rr + 'px,transparent ' + (rr + 0.4) + 'px)'; bgl.style.backgroundSize = gz + 'px ' + gz + 'px'; bgl.style.backgroundPosition = (-gz / 2) + 'px ' + (-gz / 2) + 'px'; }
      else if (V.bg === 'grid') { bgl.style.backgroundImage = 'linear-gradient(' + GC[1] + ' 1px,transparent 1px),linear-gradient(90deg,' + GC[1] + ' 1px,transparent 1px),linear-gradient(' + GC[0] + ' 1px,transparent 1px),linear-gradient(90deg,' + GC[0] + ' 1px,transparent 1px)'; bgl.style.backgroundSize = (gz * 5) + 'px ' + (gz * 5) + 'px,' + (gz * 5) + 'px ' + (gz * 5) + 'px,' + gz + 'px ' + gz + 'px,' + gz + 'px ' + gz + 'px'; bgl.style.backgroundPosition = ''; }
      else { bgl.style.backgroundImage = ''; bgl.style.backgroundSize = ''; bgl.style.backgroundPosition = ''; }
      dirty = true;
    };
    V.setViewport = function (vp) {
      vp = vp || { x: 0, y: 0, z: 1 }; var z = Math.max(1, Math.min(8, +vp.z || 1));
      V.vp = { z: z, x: Math.max(0, Math.min(W - W / z, +vp.x || 0)), y: Math.max(0, Math.min(H - H / z, +vp.y || 0)) };
      applyVp();
    };

    function fit() {
      var cw = host.clientWidth, ch = host.clientHeight; if (!cw || !ch) return;
      scale = Math.min(cw / W, ch / H); dpr = window.devicePixelRatio || 1;
      var w = Math.floor(W * scale), h = Math.floor(H * scale);
      stage.style.width = w + 'px'; stage.style.height = h + 'px';
      [base, top].forEach(function (c) { c.width = Math.floor(w * dpr); c.height = Math.floor(h * dpr); c.style.width = w + 'px'; c.style.height = h + 'px'; });
      applyVp();
    }
    var ro = window.ResizeObserver ? new ResizeObserver(fit) : null; if (ro) ro.observe(host); else window.addEventListener('resize', fit);
    function frame() {
      var sd = S_() * dpr;
      if (dirty) { dirty = false; render(bctx, V.objs, sd, null, false, V.vp); drawObjs(); }
      tctx.setTransform(1, 0, 0, 1, 0, 0); tctx.clearRect(0, 0, top.width, top.height);
      tctx.setTransform(sd, 0, 0, sd, -V.vp.x * sd, -V.vp.y * sd);
      var now = Date.now();
      for (var k in lives) {
        var lv = lives[k], age = now - lv.t, lz = lv.o.t === 'lz';
        if (age > (lz ? 3000 : 4000)) delete lives[k];
        else drawStroke(tctx, lv.o, lz ? Math.min(1, (3000 - age) / 800) : null);
      }
      if (mine) drawStroke(tctx, mine);
      if (compDraw) { var cd = compDraw; tctx.save(); tctx.strokeStyle = cd.c; tctx.lineWidth = cd.sw; tctx.lineCap = 'round'; tctx.beginPath(); tctx.arc(cd.cx, cd.cy, cd.R, cd.a0 * Math.PI / 180, (cd.a0 + cd.as) * Math.PI / 180, cd.as < 0); tctx.stroke(); tctx.restore(); }
      if (shaping && shaping.o) { var so = shaping.o; tctx.save(); tctx.translate(so.x + so.w / 2, so.y + so.h / 2); drawShape(tctx, so); tctx.restore(); }
      if (lasso && lasso.length > 2) { tctx.save(); tctx.strokeStyle = '#3157d5'; tctx.lineWidth = 2 / S_(); tctx.setLineDash([8 / S_(), 5 / S_()]); tctx.fillStyle = 'rgba(49,87,213,.08)'; tctx.beginPath(); tctx.moveTo(lasso[0], lasso[1]); for (var li = 2; li < lasso.length; li += 2) tctx.lineTo(lasso[li], lasso[li + 1]); tctx.closePath(); tctx.fill(); tctx.stroke(); tctx.restore(); }
      if (V.multi && (V.tool.mode === 'lasso' || V.tool.mode === 'select')) { tctx.save(); tctx.strokeStyle = 'rgba(49,87,213,.55)'; tctx.lineWidth = 1.5 / S_(); tctx.setLineDash([4 / S_(), 4 / S_()]); members().forEach(function (o) { var q = bboxOf(o); tctx.strokeRect(q[0], q[1], q[2] - q[0], q[3] - q[1]); }); tctx.restore(); }
      if (zooming && zooming.b) { var zb = zooming.b; tctx.strokeStyle = '#3157d5'; tctx.lineWidth = 2 / S_(); tctx.setLineDash([8 / S_(), 5 / S_()]); tctx.strokeRect(zb[0], zb[1], zb[2], zb[3]); tctx.fillStyle = 'rgba(49,87,213,.08)'; tctx.fillRect(zb[0], zb[1], zb[2], zb[3]); tctx.setLineDash([]); }
      if (erasing && erasing.cx != null) { tctx.strokeStyle = '#e44'; tctx.lineWidth = 2 / S_(); tctx.setLineDash([6, 4]); tctx.beginPath(); tctx.arc(erasing.cx, erasing.cy, erasing.r, 0, Math.PI * 2); tctx.stroke(); tctx.setLineDash([]); }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);


    /* ---------- 圖片、文字框（DOM 圖層，連結可以點） ---------- */
    var els = {}, editing = null;
    imgWait.push(function () { dirty = true; });
    function drawObjs() {
      var seen = {}, prevL = null, prevV = null; PVOBJS = V.objs;
      V.objs.forEach(function (o) {
        if (o.k === 's') return;
        seen[o.id] = 1;
        var e = els[o.id];
        if (!e) {
          e = document.createElement('div'); e.className = 'wb-obj wb-' + o.k; e.dataset.id = o.id;
          if (o.k === 'i') e.appendChild(document.createElement('img'));
          else if (o.k === 'g') e.appendChild(document.createElement('div')).className = 'wb-svg';
          else if (o.k === 'v' && o.hf) {
            /* 網頁動畫（.html）：放在隔離的小視窗裡播放，老師和學生都看得到 */
            var hfr = document.createElement('iframe'); hfr.setAttribute('sandbox', 'allow-scripts allow-pointer-lock'); hfr.allow = 'autoplay; fullscreen'; hfr.className = 'wb-hframe'; e.appendChild(hfr);
            var hw = document.createElement('div'); hw.className = 'wb-vposter wb-hwait'; hw.textContent = '🎬 動畫載入中…'; e.appendChild(hw);
            e._hload = function (force) { var d = imgs[o.hf]; if (!d) { hw.style.display = ''; return; } if (hfr._d === d && !force) return; hfr._d = d; hw.style.display = 'none'; hfr.srcdoc = htmlOf(d); };
            e._hload();
            e.appendChild(document.createElement('div')).className = 'wb-vbar';
            e.lastChild.textContent = '🖐️ 拖這條移動動畫';
          }
          else if (o.k === 'v' && o.vf) {
            /* 上傳的影片檔：老師端用內建播放器播放；學生端看到預覽圖（影片檔不傳給學生） */
            if (opt.vfUrl) {
              var vd = document.createElement('video'); vd.controls = true; vd.playsInline = true; vd.preload = 'metadata'; vd.setAttribute('playsinline', ''); vd.onpointerdown = function (ev) { ev.stopPropagation(); }; e.appendChild(vd);
              var vm = document.createElement('div'); vm.className = 'wb-vmiss'; vm.hidden = true; vm.textContent = '找不到影片檔，點這裡重新選擇：' + (o.vn || ''); vm.onclick = function () { opt.vfRelink && opt.vfRelink(o.id); }; vm.onpointerdown = function (ev) { ev.stopPropagation(); }; e.appendChild(vm);
              e._vload = function () { opt.vfUrl(o.vf, function (u) { if (u) { vd.src = u; vm.hidden = true; vd.style.display = ''; } else { vm.hidden = false; vd.style.display = 'none'; } }); };
              e._vload();
            } else {
              var vp = document.createElement('div'); vp.className = 'wb-vposter'; vp.textContent = '🎬 老師正在用自己的畫面播放影片'; e.appendChild(vp);
            }
            e.appendChild(document.createElement('div')).className = 'wb-vbar';
            e.lastChild.textContent = '🖐️ 拖這條移動影片';
          }
          else if (o.k === 'v') {
            var fr = document.createElement('iframe'); fr.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; fr.allowFullscreen = true;
            if (o.dr) fr.src = 'https://drive.google.com/file/d/' + encodeURIComponent(o.dr) + '/preview';
            else {
              fr.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(o.yt) + '?enablejsapi=1&playsinline=1&rel=0&modestbranding=1' + (o.st ? '&start=' + o.st : '') + '&origin=' + encodeURIComponent(location.origin);
              fr.onload = function () { try { fr.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: o.id, channel: 'widget' }), '*'); } catch (x) {} };
            }
            e.appendChild(fr);
            var cv = document.createElement('div'); cv.className = 'wb-vcover'; if (!o.dr) cv.style.backgroundImage = 'url(https://i.ytimg.com/vi/' + encodeURIComponent(o.yt) + '/hqdefault.jpg)';
            cv.textContent = '🔒 老師還沒開放播放'; e.appendChild(cv);
            e.appendChild(document.createElement('div')).className = 'wb-vbar';
            e.lastChild.textContent = '🖐️ 拖這條移動影片';
          }
          else e.appendChild(document.createElement('div')).className = 'wb-txt';
          if (o.k === 'g') e.appendChild(document.createElement('div')).className = 'wb-txt wb-gt';
          els[o.id] = e;
        }
        e.style.left = o.x + 'px'; e.style.top = o.y + 'px'; e.style.width = o.w + 'px'; e.style.height = o.h + 'px';
        e.style.transform = 'rotate(' + (o.r || 0) + 'deg)' + (o.fx ? ' scaleX(-1)' : '');
        e.classList.toggle('sel', V.sel === o.id);
        e.classList.toggle('mine', !!(opt.canEdit && opt.canEdit(o)));
        e.classList.toggle('lk', !!o.lk); e.classList.toggle('csrc', !!o.cs && !o.lk);
        e.classList.toggle('shit', o.k === 'g' && /^(fpie|angle|carc|compass|b10|lcube|ctr|pvd)$/.test(o.shape));
        e.classList.toggle('hd', !!o.hd && !!opt.showHidden); e.style.display = (o.hd && !opt.showHidden) ? 'none' : '';
        if (o.k === 'i') { var im = e.firstChild, src = imgs[o.src] || ''; if (o.an) gifRender(e, o, im, src); else if (im.getAttribute('src') !== src) { if (src) im.src = src; else im.removeAttribute('src'); } e.classList.toggle('loading', !src);
          var cr = o.cr, st = im.style;
          if (cr && (cr[0] || cr[1] || cr[2] || cr[3])) { var fw = o.w / (1 - cr[0] - cr[2]), fh = o.h / (1 - cr[1] - cr[3]); st.position = 'absolute'; st.width = fw + 'px'; st.height = fh + 'px'; st.left = (-cr[0] * fw) + 'px'; st.top = (-cr[1] * fh) + 'px'; }
          else { st.position = ''; st.width = ''; st.height = ''; st.left = ''; st.top = ''; }
          st.filter = imgFilter(o);
          e.style.opacity = o.op != null ? o.op : ''; e.style.borderRadius = o.rd ? o.rd + 'px' : '';
          var bd = e.querySelector('.wb-ibd');
          if (o.bd) { if (!bd) { bd = document.createElement('div'); bd.className = 'wb-ibd'; e.appendChild(bd); } bd.style.border = (o.bw || 4) + 'px solid ' + o.bd; bd.style.borderRadius = o.rd ? o.rd + 'px' : ''; }
          else if (bd) bd.remove(); }
        else if (o.k === 'v' && o.hf) { if (e._hload) { if (e._hn !== o.hn) { e._hn = o.hn; e._hload(true); } else e._hload(); } }
        else if (o.k === 'v' && o.vf) { var pv = e.querySelector('.wb-vposter'); if (pv) { var ps = imgs[o.src] || ''; if (pv._s !== ps) { pv._s = ps; pv.style.backgroundImage = ps ? 'url(' + ps + ')' : ''; } } }
        else if (o.k === 'v') { e.classList.toggle('sp', !!o.sp); var vc = e.querySelector('.wb-vcover'); if (vc) vc.style.display = (opt.lockVideos && !o.sp && !e._tplay) ? '' : 'none'; /* iframe 不重建，避免影片重新載入 */ }
        else {
          if (o.k === 'g') { var sv = shapeSvg(o); if (e.firstChild._h !== sv) { e.firstChild.innerHTML = sv; e.firstChild._h = sv; } }
          var t = o.k === 'g' ? e.lastChild : e.firstChild; t.style.fontSize = (o.fs || (o.k === 'n' ? 28 : o.k === 'g' ? 32 : 36)) + 'px';
          if (o.k === 't') e.style.border = o.bd ? (o.bw || 3) + 'px solid ' + o.bd : '';
          if (o.k === 'g') t.style.color = o.tc || '#111'; else
          if (o.k === 'n') { e.style.background = o.c || '#fff3a6'; t.style.color = '#333'; } else t.style.color = o.c || '#111';
          t.classList.toggle('vert', !!o.v); t.style.fontFamily = ffam(o.ff); if (o.ff) ensureFont(o.ff); t.style.lineHeight = o.lh > 0 ? String(o.lh) : '';
          var al = o.al || (o.k === 'g' ? 'center' : 'left'); t.style.textAlign = al; if (o.k === 'g') t.style.justifyContent = al === 'left' ? 'flex-start' : al === 'right' ? 'flex-end' : 'center';
          if (editing !== o.id) { var h = ((o.als || o.rt) && !o.v && o.txt ? lineHtml(o) : linkify(o.txt)) || (o.k === 'g' ? '' : '<span class="ph">' + (o.k === 'n' ? '（點兩下寫字）' : '（點兩下輸入文字）') + '</span>'); if (t._h !== h) { t.innerHTML = h; t._h = h; } }
        }
        var L = o.k === 'v' ? vlayer : layer, pv = o.k === 'v' ? prevV : prevL, want = pv ? pv.nextSibling : L.firstChild;
        if (want !== e) L.insertBefore(e, want); /* 只有順序不對才移動，避免打字時失去焦點 */
        if (o.k === 'v') prevV = e; else prevL = e;
      });
      for (var id in els) if (!seen[id]) { els[id].remove(); delete els[id]; if (V.sel === id) select(null); }
      drawSel();
    }
    function find(id) { for (var i = 0; i < V.objs.length; i++) if (V.objs[i].id === id) return V.objs[i]; return null; }
    function select(id) { if (V.sel === id) return; finishEdit(); if (id && V.multi) V.setMulti(null); V.sel = id; dirty = true; opt.onSelect && opt.onSelect(id ? find(id) : null); }
    V.select = select;
    function drawSel() {
      if (hovId && (hovId === V.sel || !find(hovId))) hovHide();
      if (V.multi && (V.tool.mode === 'lasso' || V.tool.mode === 'select')) {
        var list = members(); if (!list.length) { V.setMulti(null); sel.innerHTML = ''; return; }
        var lk = list.some(function (o) { return o.lk; }), gk = 'G' + (lk ? 'L' : '') + V.multi.join(',');
        if (sel._id !== gk) {
          sel.innerHTML = '<div class="box mgrp' + (lk ? ' lk' : '') + '"><i class="gm" data-h="gmove"></i>' + (lk ? '<i class="lkb" data-h="gmenu">🔒</i>' : '<i class="h nw" data-h="gnw"></i><i class="h ne" data-h="gne"></i><i class="h sw" data-h="gsw"></i><i class="h se" data-h="gse"></i><i class="rot" data-h="grot">⟳</i>') + '<i class="mnu" data-h="gmenu">⋯</i><span class="szl"></span></div>';
          sel._id = gk;
        }
        var gb = groupBox(list), bx = sel.firstChild, pad = 6;
        bx.style.left = (gb[0] - pad) + 'px'; bx.style.top = (gb[1] - pad) + 'px'; bx.style.width = (gb[2] - gb[0] + pad * 2) + 'px'; bx.style.height = (gb[3] - gb[1] + pad * 2) + 'px'; bx.style.transform = '';
        bx.querySelector('.szl').textContent = '已圈選 ' + list.length + ' 個' + (lk ? '（有鎖定）' : '');
        return;
      }
      var o = V.sel && find(V.sel);
      if (!o || V.tool.mode !== 'select') { sel.innerHTML = ''; sel._id = null; return; }
      var spk = opt.onSpeak && o.txt && /^[tng]$/.test(o.k) && !(o.k === 'g' && o.shape === 'zycell') ? '<i class="spk" data-h="spk" title="唸出這個文字框">🔊</i>' : '';
      var key = o.id + (o.lk ? 'L' : '') + (o.ls ? 'Z' : '') + (o.cs ? 'C' : '') + (opt.onContext ? 'M' : '') + (spk ? 'S' : '');
      if (sel._id !== key) {
        sel.innerHTML = (o.lk || o.ls || o.cs) ? '<div class="box lk' + (o.lk ? '' : o.cs ? ' cs' : ' ls') + '"><i class="lkb" data-h="menu">' + (o.lk ? '🔒' : o.cs ? '♾️' : '📐') + '</i>' + spk + (opt.onContext ? '<i class="mnu" data-h="menu">⋯</i>' : '') + '<span class="szl"></span></div>'
          : '<div class="box">' + spk + (isLine(o) ? '<i class="h xh lep" data-h="lp0" title="拖這個端點：另一端不動，可以轉方向、改長短。按住 Alt（Mac：Option）拖接點，接著的線會一起動"></i><i class="h xh lep" data-h="lp1" title="拖這個端點：另一端不動，可以轉方向、改長短。按住 Alt（Mac：Option）拖接點，接著的線會一起動"></i>' : '<i class="h nw" data-h="nw"></i><i class="h ne" data-h="ne"></i><i class="h sw" data-h="sw"></i><i class="h se" data-h="se"></i>') + (o.k === 't' || o.shape === 'tframe' ? '<i class="h eg-n" data-h="n"></i><i class="h eg-s" data-h="s"></i><i class="h eg-e" data-h="e"></i><i class="h eg-w" data-h="w"></i>' : '') + (o.shape === 'numline' ? '<i class="h nl" data-h="nl" title="往左右拉：增加或減少左邊的數字"></i><i class="h nr" data-h="nr" title="往左右拉：增加或減少右邊的數字"></i>' : '') + (o.shape === 'angle' ? '<i class="h xh" data-h="ag1" title="拖這裡轉動一條邊"></i><i class="h xh" data-h="ag2" title="拖這裡轉動另一條邊"></i>' : '') + (o.shape === 'clock' ? '<i class="h xh ckh" data-h="ckh" title="拖時針"></i><i class="h xh ckm" data-h="ckm" title="拖分針"></i><i class="h xh cks" data-h="cks" title="拖秒針"></i>' : '') + (o.shape === 'compass' ? '<i class="h xh cpen" data-h="cpen" title="拖筆尖：改半徑（不會畫線）"></i><i class="h xh cdraw" data-h="cdraw" title="拖這個把手轉圈：畫出圓或弧"></i>' : '') + '<i class="rot" data-h="rot">⟳</i>' + (opt.onContext ? '<i class="mnu" data-h="menu">⋯</i>' : '') + '<span class="szl"></span></div>';
        sel._id = key;
      }
      var b = sel.firstChild;
      b.style.left = o.x + 'px'; b.style.top = o.y + 'px'; b.style.width = o.w + 'px'; b.style.height = o.h + 'px';
      b.style.transform = 'rotate(' + (o.r || 0) + 'deg)';
      xhPlace(o, b);
      var lb = b.querySelector('.szl');
      var gz0 = V.gz || 40;
      if (lb) lb.textContent = /^(b10|lcube|tframe|pvt)$/.test(o.shape) ? gridLen(o) : V.bg ? gridLen(o) || '寬 ' + +(o.w / gz0).toFixed(1) + ' 格 × 高 ' + +(o.h / gz0).toFixed(1) + ' 格　位置 (' + +(o.x / gz0).toFixed(1) + ', ' + +(o.y / gz0).toFixed(1) + ')' : '';
      if (isLine(o)) lineLabelPlace(o, b);
    }
    /* 分數條碰到別的分數條會吸過去（接在左右或上下）；分數圓靠近別的分數圓時圓心會對齊 */
    /* 數字方塊、連結方塊：同一種（平面／立體、同樣小格大小）靠近時正面貼齊（左右接、上下疊） */
    function blkMagnet(O, pt) {
      if ((O.shape !== 'b10' && O.shape !== 'lcube') || O.r) return;
      var M = 16, best = null, BO = b10Box(O), ow = BO.a * BO.U, oh = BO.b * BO.U, ofy = pt.y + BO.fy;
      V.objs.forEach(function (q) {
        if (q.id === O.id || q.hd || q.r || (q.shape !== 'b10' && q.shape !== 'lcube')) return;
        var BQ = b10Box(q); if ((q.shape === 'lcube') !== (O.shape === 'lcube') || (!BQ.c) !== (!BO.c) || Math.abs(BQ.U - BO.U) > 1) return;
        var qx = q.x, qy = q.y + BQ.fy, qw = BQ.a * BQ.U, qh = BQ.b * BQ.U, c = [];
        [qy, qy + qh - oh].forEach(function (ty) { if (Math.abs(ofy - ty) < M) { c.push([Math.abs(pt.x - (qx + qw)) + Math.abs(ofy - ty), qx + qw, ty]); c.push([Math.abs(pt.x + ow - qx) + Math.abs(ofy - ty), qx - ow, ty]); } });
        [qx, qx + qw - ow].forEach(function (tx) { if (Math.abs(pt.x - tx) < M) { c.push([Math.abs(ofy - (qy + qh)) + Math.abs(pt.x - tx), tx, qy + qh]); c.push([Math.abs(ofy + oh - qy) + Math.abs(pt.x - tx), tx, qy - oh]); } });
        c.forEach(function (z) { if (z[0] < M && (!best || z[0] < best.d)) best = { d: z[0], x: z[1], y: z[2] - BO.fy }; });
      });
      if (best) { pt.x = Math.round(best.x * 100) / 100; pt.y = Math.round(best.y * 100) / 100; }
    }
    /* 圓片拖到數位框架上：貼到最近的格子正中間 */
    function ctrMagnet(O, pt) {
      if (O.shape !== 'ctr') return;
      var cx = pt.x + O.w / 2, cy = pt.y + O.h / 2;
      for (var i = V.objs.length - 1; i >= 0; i--) {
        var f = V.objs[i]; if (f.shape !== 'tframe' || f.hd || f.r) continue;
        if (cx < f.x || cx > f.x + f.w || cy < f.y || cy > f.y + f.h) continue;
        var cw = f.w / (f.cols || 5), ch = f.h / (f.rows || 2), ci = Math.min((f.cols || 5) - 1, Math.floor((cx - f.x) / cw)), cj = Math.min((f.rows || 2) - 1, Math.floor((cy - f.y) / ch));
        var dn = Math.round(Math.min(cw, ch) * 0.76 * 100) / 100; pt.w = dn; pt.h = dn;
        pt.x = Math.round((f.x + (ci + 0.5) * cw - dn / 2) * 100) / 100; pt.y = Math.round((f.y + (cj + 0.5) * ch - dn / 2) * 100) / 100; return;
      }
    }
    function ncMagnet(O, pt) {
      if (O.shape !== 'ncard' || O.r) return;
      var M = 14, best = null;
      V.objs.forEach(function (q) {
        if (q.id === O.id || q.shape !== 'ncard' || q.hd || q.r || Math.abs(q.h - O.h) > 1) return;
        var c = [];
        if (Math.abs(pt.y - q.y) < M) { c.push([Math.abs(pt.x - (q.x + q.w)), q.x + q.w, q.y]); c.push([Math.abs(pt.x + O.w - q.x), q.x - O.w, q.y]); }
        if (Math.abs(pt.x - q.x) < M) { c.push([Math.abs(pt.y - (q.y + q.h)), q.x, q.y + q.h]); c.push([Math.abs(pt.y + O.h - q.y), q.x, q.y - O.h]); }
        c.forEach(function (z) { if (z[0] < M && (!best || z[0] < best.d)) best = { d: z[0], x: z[1], y: z[2] }; });
      });
      if (best) { pt.x = best.x; pt.y = best.y; }
    }
    /* 線段端點互相吸住：找離 P 最近的別條線的端點 */
    function lineSnap(P, exId, exList) {
      var M = 16, best = null;
      V.objs.forEach(function (q) { if (q.id === exId || q.hd || !isLine(q) || (exList && exList.indexOf(q.id) >= 0)) return; lineEnds(q).forEach(function (e) { var d = Math.hypot(e[0] - P[0], e[1] - P[1]); if (d < M && (!best || d < best.d)) best = { d: d, p: e }; }); });
      return best;
    }
    function lineMagnet(O, pt) {
      if (!isLine(O)) return;
      var n = clone(O); n.x = pt.x; n.y = pt.y; var best = null;
      lineEnds(n).forEach(function (e) { var sn = lineSnap(e, O.id); if (sn && (!best || sn.d < best.d)) best = { d: sn.d, dx: sn.p[0] - e[0], dy: sn.p[1] - e[1] }; });
      if (best) { pt.x = Math.round((pt.x + best.dx) * 100) / 100; pt.y = Math.round((pt.y + best.dy) * 100) / 100; }
    }
    function frMagnet(O, pt) {
      blkMagnet(O, pt); ctrMagnet(O, pt); ncMagnet(O, pt); lineMagnet(O, pt);
      if (O.shape !== 'fbar' && O.shape !== 'fpie') return;
      var M = 16, best = null;
      V.objs.forEach(function (q) {
        if (q.id === O.id || q.shape !== O.shape || q.hd) return;
        if (O.shape === 'fpie') { var dc = Math.hypot(pt.x + O.w / 2 - q.x - q.w / 2, pt.y + O.h / 2 - q.y - q.h / 2); if (dc < 28 && Math.abs(q.w - O.w) < 2 && (!best || dc < best.d)) best = { d: dc, x: q.x + q.w / 2 - O.w / 2, y: q.y + q.h / 2 - O.h / 2 }; return; }
        if (O.r || q.r) return;
        var c = [];
        if (Math.abs(pt.y - q.y) < M) { c.push([Math.abs(pt.x - (q.x + q.w)), q.x + q.w, q.y]); c.push([Math.abs(pt.x + O.w - q.x), q.x - O.w, q.y]); }
        if (Math.abs(pt.x - q.x) < M) { c.push([Math.abs(pt.y - (q.y + q.h)), q.x, q.y + q.h]); c.push([Math.abs(pt.y + O.h - q.y), q.x, q.y - O.h]); }
        c.forEach(function (z) { if (z[0] < M && (!best || z[0] < best.d)) best = { d: z[0], x: z[1], y: z[2] }; });
      });
      if (best) { pt.x = best.x; pt.y = best.y; }
    }
    /* 角度工具與圓規的特殊把手位置（框內的座標） */
    /* 線段的「長幾格」標籤：放在線的旁邊、避開夾角那一側，不會蓋住度數 */
    function lineLabelPlace(o, b) {
      var lb = b.querySelector('.szl'); if (!lb || !lb.textContent) return;
      var E = lineEnds(o), dx = E[1][0] - E[0][0], dy = E[1][1] - E[0][1], len = Math.hypot(dx, dy) || 1, u = [dx / len, dy / len], n = [-u[1], u[0]], J = lineJoints(o, V.objs), bis = [0, 0], t = 0.5, at = [0, 0];
      J.forEach(function (q) { var ua = [q.a[0] - q.j[0], q.a[1] - q.j[1]], ub = [q.b[0] - q.j[0], q.b[1] - q.j[1]], la = Math.hypot(ua[0], ua[1]) || 1, lb2 = Math.hypot(ub[0], ub[1]) || 1; bis[0] += ua[0] / la + ub[0] / lb2; bis[1] += ua[1] / la + ub[1] / lb2; if (Math.hypot(q.j[0] - E[0][0], q.j[1] - E[0][1]) < 2) at[0] = 1; else at[1] = 1; });
      if (at[0] && !at[1]) t = 0.7; else if (at[1] && !at[0]) t = 0.3;
      var LW = lb.offsetWidth || 80, LH = lb.offsetHeight || 22, inv = 1 / Math.max(0.2, (V.vp && V.vp.z) || 1);
      /* 標籤在線的哪一邊：先避開夾角；如果那一邊是上面（旋轉鈕和⋯在上面），而且離接點夠遠，就改放夾角那一邊 */
      var sg = J.length ? (n[0] * bis[0] + n[1] * bis[1] > 0 ? -1 : 1) : (n[1] < 0 || (n[1] === 0 && n[0] < 0) ? -1 : 1);
      var halfAlong = Math.abs(u[0]) * LW / 2 + Math.abs(u[1]) * LH / 2, nearJ = Math.min(at[0] ? t * len : 1e9, at[1] ? (1 - t) * len : 1e9) - halfAlong;
      var up = n[1] * sg < -0.5, extra = 0;
      if (up && J.length) { if (nearJ > 75 * inv) sg = -sg; else extra = 50 * inv; }
      else if (up) extra = 50 * inv;
      var off = 12 * inv + Math.abs(n[0]) * LW / 2 + Math.abs(n[1]) * LH / 2 + extra;
      var px = E[0][0] + dx * t + n[0] * sg * off, py = E[0][1] + dy * t + n[1] * sg * off;
      var th = -(o.r || 0) * Math.PI / 180, cx = o.x + o.w / 2, cy = o.y + o.h / 2, rx = px - cx, ry = py - cy;
      lb.style.left = (rx * Math.cos(th) - ry * Math.sin(th) + o.w / 2) + 'px'; lb.style.top = (rx * Math.sin(th) + ry * Math.cos(th) + o.h / 2) + 'px'; lb.style.marginTop = '0'; lb.style.transform = 'translate(-50%,-50%)';
    }
    function xhPlace(o, b) {
      var hs = b.querySelectorAll('.xh'); if (!hs.length) return;
      var pos2 = [];
      if (isLine(o)) { var LLx = lineLocal(o), la0 = LLx[0], la1 = LLx[1]; [la0, la1].forEach(function (q) { pos2.push([o.fx ? o.w - q[0] : q[0], q[1]]); }); }
      if (o.shape === 'angle') { var AL = o.w / 2; [o.a1 == null ? 0 : o.a1, o.a2 == null ? 60 : o.a2].forEach(function (a) { pos2.push([AL + AL * 0.96 * Math.cos(-a * Math.PI / 180), AL + AL * 0.96 * Math.sin(-a * Math.PI / 180)]); }); }
      if (o.shape === 'clock') {
        var CG = clockGeo(o), A = clockAng(o), hsel = o.hs == null ? 'hm' : o.hs;
        [['h', 0.45], ['m', 0.68], ['s', 0.8]].forEach(function (z, k) { var show = CG.R > 0 && hsel.indexOf(z[0]) >= 0; hs2(k, show); pos2.push([CG.cx + CG.R * z[1] * Math.sin(A[z[0]]), CG.cy - CG.R * z[1] * Math.cos(A[z[0]])]); });
      }
      function hs2(k, show) { if (hs[k]) hs[k].style.display = show ? '' : 'none'; }
      if (o.shape === 'compass') { pos2.push([o.w, o.h / 2]); pos2.push([o.w * 0.75, o.h / 2 - compHinge(o) - 26]); }
      for (var i = 0; i < hs.length && i < pos2.length; i++) { hs[i].style.left = pos2[i][0] + 'px'; hs[i].style.top = pos2[i][1] + 'px'; }
    }
    /* 改物件：final=false 只同步不記上一步 */
    /* 格線背景下的長度：線段、箭頭量幾格長；數線顯示每一小段幾格 */
    function gridLen(o) {
      if (o.k !== 'g') return '';
      var gz = V.gz || 40;
      if (o.shape === 'numline' && o.gs) { var rt = o.gs / gz; return rt >= 0.999 ? '數線每一小段 = ' + +rt.toFixed(1) + ' 格' : '1 格 = 數線 ' + +(1 / rt).toFixed(1) + ' 小段'; }
      if (o.shape === 'b10' || o.shape === 'lcube') return '🔢 ' + b10Val(o);
      if (o.shape === 'pvt') return '🔢 合起來 = ' + ncTxt(pvtVal(o, V.objs));
      if (o.shape === 'tframe') return '🔢 ' + tfKids(o, V.objs).length + ' / ' + (o.cols || 5) * (o.rows || 2) + ' 格';
      if (o.shape === 'arc') return '↷ 跨 ' + +(o.w / gz).toFixed(1) + ' 格';
      if (o.shape === 'compass' || o.shape === 'carc') return '⟟ 半徑 ' + +(o.w / 2 / gz).toFixed(2) + ' 格';
      if (o.shape !== 'line' && o.shape !== 'arrow') return '';
      var a = o.w <= 1 ? 0 : o.w / gz, b = o.h <= 1 ? 0 : o.h / gz, f = function (v) { return +v.toFixed(1); };
      if (!a || !b) return '📏 長 ' + f(a + b) + ' 格';
      var hy = Math.hypot(a, b), ex = Math.abs(hy - Math.round(hy)) < 0.001;
      return '📏 長' + (ex ? ' ' : '約 ') + f(hy) + ' 格（橫 ' + f(a) + ' 格、直 ' + f(b) + ' 格）';
    }
    /* 數線對齊 40px 格子：左右留 1 格，每一小段是整數格，軸線落在格線上 */
    function numGrid(o, rescale) {
      var nmin = o.nmin == null ? 0 : o.nmin, nmax = o.nmax == null ? 10 : o.nmax, st = o.st || 1;
      var cnt = Math.max(1, Math.min(60, Math.floor((nmax - nmin) / st + 1e-9)));
      var gz = V.gz || 40, gs = o.gs || gz;
      if (rescale) gs = gs >= gz - 0.01 ? gz * Math.max(1, Math.round((o.w - 80) / cnt / gz)) : gs;
      var ly = Math.round(o.h * 0.4), sn = function (v) { return Math.round(v * 1000) / 1000; };
      return { gm: 40, gs: sn(gs), w: sn(80 + cnt * gs), x: sn(Math.round((o.x + 40) / gz) * gz - 40), y: sn(Math.round((o.y + ly) / gz) * gz - ly) };
    }
    V.numGrid = numGrid;
    var dragStart = null;
    /* 數線改了每格／大小：屬於它的弧線箭頭重算「每 1px 代表多少」，上面的 +2 會變成 +20 */
    function nlArcs(nl) {
      var nmin = nl.nmin == null ? 0 : nl.nmin, nmax = nl.nmax == null ? 10 : nl.nmax, st = nl.st || 1, mg = nl.gm != null ? nl.gm : nl.w * 0.05;
      var cnt = Math.max(1, Math.min(60, Math.floor((nmax - nmin) / st + 1e-9))), seg = nl.gs || (nl.w - 2 * mg) * st / Math.max(st, nmax - nmin);
      var jv = st / seg, den = (nl.lf === 'f' || nl.lf === 'm' || nl.lf === 'b') && st < 1 ? Math.round(1 / st) : 1;
      var ay = nl.y + (nl.gm != null ? Math.round(nl.h * 0.4) : nl.h * 0.4), out = [];
      V.objs.forEach(function (a) {
        if (a.shape !== 'arc' || !a.jv) return;
        var mine = a.nl === nl.id;
        if (!a.nl) { var ey = a.dn ? a.y : a.y + a.h; mine = Math.abs(ey - ay) < 1 && a.x >= nl.x - 1 && a.x + a.w <= nl.x + nl.w + 1; if (!mine && a.dn) mine = ey > ay && ey - ay < nl.h * 1.6 + 60 && a.x >= nl.x - 1 && a.x + a.w <= nl.x + nl.w + 1; }
        if (!mine || (Math.abs(a.jv - jv) < 1e-9 && (a.jd || 1) === den && a.nl === nl.id)) return;
        var b = {}; for (var k in a) b[k] = a[k]; b.jv = jv; b.jd = den; b.nl = nl.id; out.push([a, b]);
      });
      return out;
    }
    function change(o, patch, final, orig, noSend) {
      var n = {}; for (var k in o) n[k] = o[k]; for (var k2 in patch) n[k2] = patch[k2];
      var i = V.objs.indexOf(o); V.objs[i] = n; dirty = true;
      if (final) {
        var before = orig || o, adds = [n], rems = [before];
        if (n.shape === 'numline') nlArcs(n).forEach(function (pr) { var j = V.objs.indexOf(pr[0]); if (j >= 0) { V.objs[j] = pr[1]; adds.push(pr[1]); rems.push(pr[0]); } });
        if (opt.onOp) { hist().push({ add: adds, rem: rems }); opt.onOp(V.bid, { del: adds.map(function (q) { return q.id; }), add: adds }); }
      }
      else if (opt.onOp && !noSend) opt.onOp(V.bid, { del: [n.id], add: [n] }, true);
      opt.onSelect && V.sel === n.id && opt.onSelect(n);
      return n;
    }
    V.change = function (patch) { var o = V.sel && find(V.sel); if (o) change(o, patch, true); };
    V.changeById = function (id, patch) { var o = find(id); if (o) change(o, patch, true); };
    V.addObj = function (o) { V.objs.push(o); dirty = true; commit([o], []); select(o.id); };
    /* 一次拿掉一些物件、放上另一些（拆開／合起來），算同一步，可以上一步復原 */
    V.swapObjs = function (rem, add) {
      if (!rem.length && !add.length) return;
      V.setMulti(null); select(null);
      applyOp(V.objs, { del: rem.map(function (o) { return o.id; }) }); add.forEach(function (o) { V.objs.push(o); }); dirty = true; commit(add, rem);
      if (add.length === 1) select(add[0].id); else if (add.length) V.setMulti(add.map(function (o) { return o.id; }));
    };
    V.addObjs = function (list) { list.forEach(function (o) { V.objs.push(o); }); dirty = true; commit(list, []); if (list.length === 1) select(list[0].id); };
    V.deleteSel = function () { if (V.multi) return V.groupOp('del'); var o = V.sel && find(V.sel); if (!o || o.lk || o.cs) return; select(null); applyOp(V.objs, { del: [o.id] }); dirty = true; commit([], [o]); };
    /* ---------- 圈選：多個物件一起操作 ---------- */
    V.multi = null;
    var DEF_FS = { t: 36, n: 28, g: 32 };
    function bboxOf(o) {
      if (o.k === 's') {
        var x1 = 1e9, y1 = 1e9, x2 = -1e9, y2 = -1e9, p = o.p, hw = (o.w || 4) / 2;
        for (var i = 0; i < p.length; i += 2) { if (p[i] < x1) x1 = p[i]; if (p[i] > x2) x2 = p[i]; if (p[i + 1] < y1) y1 = p[i + 1]; if (p[i + 1] > y2) y2 = p[i + 1]; }
        return [x1 - hw, y1 - hw, x2 + hw, y2 + hw];
      }
      var cx = o.x + o.w / 2, cy = o.y + o.h / 2, a = (o.r || 0) * Math.PI / 180, c = Math.abs(Math.cos(a)), sn = Math.abs(Math.sin(a));
      var hw2 = (o.w * c + o.h * sn) / 2, hh = (o.w * sn + o.h * c) / 2;
      return [cx - hw2, cy - hh, cx + hw2, cy + hh];
    }
    function members() { if (!V.multi) return []; var r = []; V.multi.forEach(function (id) { var o = find(id); if (o) r.push(o); }); return r; }
    function groupBox(list) {
      list = list || members(); if (!list.length) return null;
      var b = [1e9, 1e9, -1e9, -1e9];
      list.forEach(function (o) { var q = bboxOf(o); b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[2]); b[3] = Math.max(b[3], q[3]); });
      return b;
    }
    V.groupBox = function () { return groupBox(); };
    V.members = members;
    /* T = { cx, cy, k(縮放), a(旋轉度), dx, dy, flip } */
    function xform(o, T) {
      var k = T.k == null ? 1 : T.k, a = (T.a || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
      function mp(x, y) {
        if (T.flip) x = 2 * T.cx - x;
        var dx = (x - T.cx) * k, dy = (y - T.cy) * k;
        return [T.cx + dx * ca - dy * sa + (T.dx || 0), T.cy + dx * sa + dy * ca + (T.dy || 0)];
      }
      var n = clone(o);
      if (o.k === 's') {
        var np = []; for (var i = 0; i < o.p.length; i += 2) { var q = mp(o.p[i], o.p[i + 1]); np.push(Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10); }
        n.p = np; if (k !== 1) n.w = Math.max(0.5, Math.round(o.w * k * 10) / 10);
        return n;
      }
      var c = mp(o.x + o.w / 2, o.y + o.h / 2), w = o.w * k, h = o.h * k;
      n.x = Math.round(c[0] - w / 2); n.y = Math.round(c[1] - h / 2); n.w = Math.max(1, Math.round(w)); n.h = Math.max(1, Math.round(h));
      var r = o.r || 0; if (T.flip) { r = -r; n.fx = !o.fx; }
      n.r = Math.round((((r + (T.a || 0)) % 360) + 360) % 360);
      if (k !== 1) {
        if (DEF_FS[o.k]) n.fs = Math.max(6, Math.round((o.fs || DEF_FS[o.k]) * k));
        if (o.k === 'g' && o.sw) n.sw = Math.max(1, Math.round(o.sw * k * 10) / 10);
        if (o.k === 't' && o.bd) n.bw = Math.max(1, Math.round((o.bw || 3) * k * 10) / 10);
      }
      return n;
    }
    function replaceAll(news) { news.forEach(function (n) { for (var i = 0; i < V.objs.length; i++) if (V.objs[i].id === n.id) { V.objs[i] = n; break; } }); dirty = true; }
    /* 位值板：圓點放進某一欄就變成那一欄的數；往小的欄拉＝借位（拆成 10 個），往大的欄拉＝進位（要剛好湊滿 10 個才能換） */
    function pvFind(cx, cy) {
      for (var i = V.objs.length - 1; i >= 0; i--) { var t = V.objs[i]; if (t.shape !== 'pvt' || t.hd) continue; var c = pvtCol(t, cx, cy); if (c >= 0) return { t: t, i: c, g: pvtGeo(t) }; }
      return null;
    }
    function pvDot(src, d, cx, cy) {
      var c = d.g.cells[d.i], ds = d.g.ds, r = ds / 2 + 2, n = clone(src);
      cx = Math.max(d.t.x + c.x0 + r, Math.min(d.t.x + c.x1 - r, cx)); cy = Math.max(d.t.y + c.y0 + r, Math.min(d.t.y + c.y1 - r, cy));
      n.w = ds; n.h = ds; n.x = Math.round((cx - ds / 2) * 100) / 100; n.y = Math.round((cy - ds / 2) * 100) / 100; n.v = c.pl; n.r = 0; return n;
    }
    function pvSlots(d, gone, placed, k, nx, ny) {
      /* 欄裡找 k 個空位（靠近 nx, ny 先放） */
      var c = d.g.cells[d.i], ds = d.g.ds, sp = ds * 1.15, X0 = d.t.x + c.x0, Y0 = d.t.y + c.y0, mc = Math.max(1, Math.floor((c.x1 - c.x0 - 4) / sp)), mr = Math.max(1, Math.floor((c.y1 - c.y0 - 4) / sp));
      var ox = X0 + (c.x1 - c.x0 - mc * sp) / 2 + sp / 2, oy = Y0 + (c.y1 - c.y0 - mr * sp) / 2 + sp / 2, sl = [], out = [];
      var occ = V.objs.filter(function (q) { return q.shape === 'pvd' && !gone[q.id] && pvdIn(d.t, q); }).map(function (q) { return [q.x + q.w / 2, q.y + q.h / 2]; }).concat(placed);
      for (var j = 0; j < mr; j++) for (var i = 0; i < mc; i++) sl.push([ox + i * sp, oy + j * sp]);
      var fr = sl.filter(function (z) { return !occ.some(function (q) { return Math.abs(q[0] - z[0]) < sp * 0.55 && Math.abs(q[1] - z[1]) < sp * 0.55; }); });
      if (nx != null) fr.sort(function (a, b) { return Math.hypot(a[0] - nx, a[1] - ny) - Math.hypot(b[0] - nx, b[1] - ny); });
      for (var q = 0; q < k; q++) out.push(fr[q] || [X0 + ds / 2 + 3 + Math.random() * (c.x1 - c.x0 - ds - 6), Y0 + ds / 2 + 3 + Math.random() * (c.y1 - c.y0 - ds - 6)]);
      out.forEach(function (z) { placed.push(z); }); return out;
    }
    /* moved：[{o: 拖之前, n: 拖之後}]；回傳 null（沒變化）或 { fin: 最後的圓點們, ids: 拖之後的 id } */
    function pvResolve(moved) {
      var fin = [], gone = {}, placed = [], ups = {}, msg = [], made = 0, any = false;
      moved.forEach(function (m) { gone[m.n.id] = 1; });
      moved.forEach(function (m) {
        var q = m.n, d = pvFind(q.x + q.w / 2, q.y + q.h / 2);
        if (!d) { fin.push(q); return; }
        var pl = d.g.cells[d.i].pl;
        if (!q.v || q.v === pl) { var nd = pvDot(q, d, q.x + q.w / 2, q.y + q.h / 2); placed.push([nd.x + nd.w / 2, nd.y + nd.h / 2]); fin.push(nd); any = true; return; }
        if (q.v > pl) {
          var k = Math.round(q.v / pl);
          if (made + k > 300) { fin.push(m.o); msg.push('一次拆成 ' + k + ' 個太多了，請一欄一欄往下拉'); any = true; return; }
          made += k; any = true;
          pvSlots(d, gone, placed, k, q.x + q.w / 2, q.y + q.h / 2).forEach(function (z) { var nd = pvDot(q, d, z[0], z[1]); nd.id = uid(); fin.push(nd); });
          msg.push('借位：1 個 ' + ncTxt(q.v) + ' 拆成 ' + k + ' 個 ' + ncTxt(pl)); return;
        }
        var key = d.t.id + '|' + d.i + '|' + q.v + '|' + (q.ng ? 1 : 0); (ups[key] = ups[key] || { d: d, pl: pl, v: q.v, list: [] }).list.push(m); any = true;
      });
      Object.keys(ups).forEach(function (key) {
        var U = ups[key], r = Math.round(U.pl / U.v), n = U.list.length, qn = Math.floor(n / r);
        if (!qn) { U.list.forEach(function (m) { fin.push(m.o); }); msg.push('要湊滿 ' + r + ' 個 ' + ncTxt(U.v) + ' 才能進位成 1 個 ' + ncTxt(U.pl) + '（現在只拉了 ' + n + ' 個）'); return; }
        var cx = 0, cy = 0; U.list.forEach(function (m) { cx += m.n.x + m.n.w / 2; cy += m.n.y + m.n.h / 2; }); cx /= n; cy /= n;
        pvSlots(U.d, gone, placed, qn, cx, cy).forEach(function (z) { var nd = pvDot(U.list[0].n, U.d, z[0], z[1]); nd.id = uid(); fin.push(nd); });
        U.list.slice(qn * r).forEach(function (m) { fin.push(m.o); });
        msg.push('進位：' + qn * r + ' 個 ' + ncTxt(U.v) + ' 合成 ' + qn + ' 個 ' + ncTxt(U.pl) + (n > qn * r ? '，多的 ' + (n - qn * r) + ' 個放回原位' : ''));
      });
      if (!any) return null;
      if (msg.length && opt.onHint) opt.onHint(msg.join('；'));
      return { fin: fin, ids: moved.map(function (m) { return m.n.id; }) };
    }
    function pvCommit(R, others, origs) {
      var add = others.concat(R.fin), del = R.ids.concat(others.map(function (o) { return o.id; }));
      applyOp(V.objs, { del: del, add: add }); dirty = true;
      hist().push({ add: add, rem: origs }); if (hist().length > 80) hist().shift(); V.redoH[V.bid] = [];
      opt.onOp && opt.onOp(V.bid, { del: del.concat(origs.map(function (o) { return o.id; })).filter(function (v, i, a) { return a.indexOf(v) === i; }), add: add });
      return add;
    }
    function groupCommit(news, origs) {
      replaceAll(news);
      hist().push({ add: news, rem: origs }); if (hist().length > 80) hist().shift();
      opt.onOp && opt.onOp(V.bid, { del: news.map(function (o) { return o.id; }), add: news });
    }
    /* 群組：同一個 gp 的物件一起被選取、一起動 */
    function expand(ids) {
      if (!ids || !ids.length) return ids;
      var gs = {}, out = ids.slice(); ids.forEach(function (id) { var o = find(id); if (o && o.gp) gs[o.gp] = 1; });
      if (!Object.keys(gs).length) return out;
      V.objs.forEach(function (o) { if (o.gp && gs[o.gp] && out.indexOf(o.id) < 0) out.push(o.id); });
      return out;
    }
    V.expandGroup = expand;
    V.setMulti = function (ids) { ids = expand(ids); V.multi = ids && ids.length ? ids : null; sel._id = null; dirty = true; opt.onMulti && opt.onMulti(V.multi ? V.multi.length : 0); };
    V.groupOp = function (kind, val) {
      var list = members(); if (!list.length) return;
      var b = groupBox(list), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, locked = list.some(function (o) { return o.lk || o.cs; });
      if ((kind === 'rot' || kind === 'flip' || kind === 'scale' || kind === 'color') && list.some(function (o) { return o.ls; })) { opt.onHint && opt.onHint('📐 圈到的物件裡有「只鎖大小樣式」的，只能移動；要先解除才能縮放、旋轉或改顏色'); return; }
      if (kind === 'ls' || kind === 'cs') { var fl = list.filter(function (o) { return kind === 'ls' || o.k !== 's'; }); groupCommit(fl.map(function (o) { var n = clone(o); if (val) n[kind] = true; else delete n[kind]; return n; }), fl); sel._id = null; return; }
      if (kind === 'grp') { if (list.length < 2) return; var gid = 'G' + uid(); groupCommit(list.map(function (o) { var n = clone(o); n.gp = gid; return n; }), list); return; }
      if (kind === 'ungrp') { groupCommit(list.filter(function (o) { return o.gp; }).map(function (o) { var n = clone(o); delete n.gp; return n; }), list.filter(function (o) { return o.gp; })); return; }
      if (kind === 'mv') { groupCommit(list.filter(function (o) { return o.k !== 's' && o.k !== 'v'; }).map(function (o) { var n = clone(o); if (val) n.mv = true; else delete n.mv; return n; }), list.filter(function (o) { return o.k !== 's' && o.k !== 'v'; })); return; }
      if (kind === 'lock') { groupCommit(list.map(function (o) { var n = clone(o); if (val) n.lk = true; else delete n.lk; return n; }), list); sel._id = null; return; }
      if (kind === 'hide') { groupCommit(list.filter(function (o) { return o.k !== 's'; }).map(function (o) { var n = clone(o); if (val) n.hd = true; else delete n.hd; return n; }), list.filter(function (o) { return o.k !== 's'; })); return; }
      if (kind === 'dup') {
        var gmap = {};
        var cp = list.map(function (o) { var n = xform(o, { cx: 0, cy: 0, dx: 40, dy: 40 }); n.id = uid(); delete n.lk; delete n.cs; if (o.gp) { gmap[o.gp] = gmap[o.gp] || ('G' + uid()); n.gp = gmap[o.gp]; } return n; });
        cp.forEach(function (n) { V.objs.push(n); }); dirty = true; commit(cp, []); V.setMulti(cp.map(function (n) { return n.id; })); return;
      }
      if (locked) return opt.onLockedHint && opt.onLockedHint();
      if (kind === 'del') { V.setMulti(null); applyOp(V.objs, { del: list.map(function (o) { return o.id; }) }); dirty = true; commit([], list); return; }
      var T = { cx: cx, cy: cy };
      if (kind === 'rot') T.a = val; else if (kind === 'flip') T.flip = true; else if (kind === 'scale') T.k = val;
      if (kind === 'color') { groupCommit(list.map(function (o) { var n = clone(o); if (o.k === 's' && o.t !== 'hl') n.c = val; else if (o.k === 't') n.c = val; else if (o.k === 'g' && o.shape !== 'zycell') { if (o.txt) n.tc = val; else n.sc = val; } return n; }), list); return; }
      groupCommit(list.map(function (o) { return xform(o, T); }), list);
    };
    var gdrag = null;
    function groupDown(e, h) {
      if (h === 'gmenu') { if (opt.onGroupMenu) opt.onGroupMenu(e.clientX, e.clientY); return; }
      var list = members(); if (!list.length) return;
      if (h !== 'gmove' && h !== 'gmenu' && !V.locked && !list.some(function (o) { return o.lk || o.cs; }) && list.some(function (o) { return o.ls; })) { opt.onHint && opt.onHint('📐 圈到的物件裡有「只鎖大小樣式」的，只能移動，不能縮放或旋轉'); return; }
      if (V.locked || list.some(function (o) { return o.lk || o.cs; })) {
        /* 鎖住時不能拖動：但「點一下」要能取消多選，或改選底下那一個物件 */
        if (h !== 'gmove') { opt.onLockedHint && opt.onLockedHint(); return; }
        if (e.button !== 0) return;
        var st = { pid: e.pointerId, p: pos(e), t: Date.now() };
        var up = function (ev) {
          if (ev.pointerId !== st.pid) return; window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true);
          var q = pos(ev); if (ev.type === 'pointerup' && Math.hypot(q[0] - st.p[0], q[1] - st.p[1]) < 6) { if (Date.now() - st.t < 450) clickGroup(st.p); } else opt.onLockedHint && opt.onLockedHint();
        };
        window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true); return;
      }
      var b = groupBox(list), origs = {}; list.forEach(function (o) { origs[o.id] = o; });
      var anc = { gnw: [b[2], b[3]], gne: [b[0], b[3]], gsw: [b[2], b[1]], gse: [b[0], b[1]] }[h];
      var cor = { gnw: [b[0], b[1]], gne: [b[2], b[1]], gsw: [b[0], b[3]], gse: [b[2], b[3]] }[h];
      gdrag = { btn: e.button, t0: Date.now(), h: h, p: pos(e), b: b, origs: origs, anc: anc, cor: cor, id: e.pointerId, moved: false, cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2 };
      try { stage.setPointerCapture(e.pointerId); } catch (x) {}
    }
    function groupMove(e) {
      var G = gdrag, p = pos(e);
      if (!G.moved && Math.abs(p[0] - G.p[0]) + Math.abs(p[1] - G.p[1]) < 4) return;
      G.moved = true; var T;
      if (G.h === 'gmove') {
        var dx = p[0] - G.p[0], dy = p[1] - G.p[1];
        if (V.bg) { var GG = V.gz / 2; for (var gi in G.origs) { var gq = G.origs[gi]; if (gq.shape === 'line' || gq.shape === 'arrow' || gq.shape === 'arc') GG = V.gz; } dx = Math.round((G.b[0] + dx) / GG) * GG - G.b[0]; dy = Math.round((G.b[1] + dy) / GG) * GG - G.b[1]; }
        T = { cx: 0, cy: 0, dx: dx, dy: dy };
      } else if (G.h === 'grot') {
        var a = (Math.atan2(p[1] - G.cy, p[0] - G.cx) - Math.atan2(G.p[1] - G.cy, G.p[0] - G.cx)) * 180 / Math.PI;
        var sn = Math.round(a / 15) * 15; if (Math.abs(a - sn) < 3) a = sn;
        T = { cx: G.cx, cy: G.cy, a: Math.round(a) };
      } else {
        var vx = G.cor[0] - G.anc[0], vy = G.cor[1] - G.anc[1], L = vx * vx + vy * vy || 1;
        var k = Math.max(0.08, ((p[0] - G.anc[0]) * vx + (p[1] - G.anc[1]) * vy) / L);
        T = { cx: G.anc[0], cy: G.anc[1], k: k };
      }
      G.T = T;
      var news = []; for (var id in G.origs) news.push(xform(G.origs[id], T));
      replaceAll(news); G.news = news;
      if (Date.now() - lastSync > 150) { lastSync = Date.now(); opt.onOp && opt.onOp(V.bid, { del: news.map(function (o) { return o.id; }), add: news }, true); }
    }
    /* 多選時在選取範圍裡「點一下」：點到物件就只選那一個，點到空白處就取消多選 */
    function clickGroup(p) {
      var hit = objAt(p[0], p[1]) || strokeAt(p[0], p[1]);
      if (hit && opt.canEdit && !opt.canEdit(hit)) hit = null;
      V.setMulti(null); sel._id = null;
      if (hit) { if (hit.k === 's' || hit.gp) V.setMulti([hit.id]); else select(hit.id); }
      dirty = true;
    }
    function groupUp() {
      var G = gdrag; gdrag = null; if (!G.moved && G.h === 'gmove') { if (G.btn === 0 && Date.now() - G.t0 < 450) clickGroup(G.p); return; } if (!G.moved || !G.news) return;
      var origs = []; for (var id in G.origs) origs.push(G.origs[id]);
      if (G.h === 'gmove' && G.news.some(function (n) { return n.shape === 'pvd'; })) {
        var pm = [], po = []; G.news.forEach(function (n) { if (n.shape === 'pvd') pm.push({ o: G.origs[n.id], n: n }); else po.push(n); });
        var PR = pvResolve(pm);
        if (PR) { var pa = pvCommit(PR, po, origs); sel._id = null; V.setMulti(pa.map(function (q) { return q.id; }).filter(function (id) { return find(id); })); return; }
      }
      groupCommit(G.news, origs); sel._id = null;
    }
    var lastSync = 0;
    function addHeld(e) { var k = V.addKey || 'shift'; return k === 'shift' ? e.shiftKey : k === 'ctrl' ? e.ctrlKey : k === 'meta' ? e.metaKey : k === 'alt' ? e.altKey : false; }
    /* 圈選形狀：V.selShape＝'free' 不規則／'rect' 矩形；按住 V.selAlt 那個鍵就暫時用另一種 */
    function rectSel(e) { var k = V.selAlt || 'alt', held = k === 'shift' ? e.shiftKey : k === 'ctrl' ? e.ctrlKey : k === 'meta' ? e.metaKey : k === 'alt' ? e.altKey : false; return (V.selShape === 'rect') !== !!held; }
    function onDown(e) {
      if (opt.mergedSelect && V.tool.mode === 'select' && V.editable && !V.locked && addHeld(e) && !(e.target.dataset && /^(g?(nw|ne|sw|se|rot|menu)|gmenu)$/.test(e.target.dataset.h || ''))) {
        e.preventDefault();
        var ap = pos(e), aoe = e.target.closest && e.target.closest('.wb-obj');
        var ao = aoe ? find(aoe.dataset.id) : (objAt(ap[0], ap[1]) || strokeAt(ap[0], ap[1]));
        if (ao && opt.canEdit && !opt.canEdit(ao)) ao = null;
        var base = V.multi ? V.multi.slice() : (V.sel ? [V.sel] : []);
        if (ao) {
          var ix = base.indexOf(ao.id); if (ix >= 0) base.splice(ix, 1); else base.push(ao.id);
          if (V.sel) select(null);
          V.setMulti(base);
        } else {
          if (V.sel) select(null);
          lassoBase = base; lasso = [ap[0], ap[1]]; lassoPid = e.pointerId; lassoRect = rectSel(e);
          try { stage.setPointerCapture(e.pointerId); } catch (x) {}
        }
        return;
      }
      var gh = e.target.dataset && e.target.dataset.h;
      if (gh && gh.charAt(0) === 'g' && V.multi) { e.preventDefault(); groupDown(e, gh); return; }
      if (V.tool.mode !== 'select' || V.locked) return;
      var h = e.target.dataset && e.target.dataset.h, oe = e.target.closest('.wb-obj');
      var o = h ? find(V.sel) : (oe ? find(oe.dataset.id) : null);
      if (o && opt.canEdit && !opt.canEdit(o)) o = null;
      if (!o) {
        select(null);
        if (opt.mergedSelect && !h && V.editable) {
          var pp = pos(e), so = strokeAt(pp[0], pp[1]);
          e.preventDefault();
          if (so) { V.setMulti([so.id]); groupDown(e, 'gmove'); return; }
          V.setMulti(null); lasso = [pp[0], pp[1]]; lassoPid = e.pointerId; lassoRect = rectSel(e);
          try { stage.setPointerCapture(e.pointerId); } catch (x) {}
        }
        return;
      }
      if (o.gp && !h && V.editable && !V.locked && editing !== o.id) {
        var gm = V.multi && V.multi.indexOf(o.id) >= 0 ? V.multi : expand([o.id]);
        if (gm.length > 1 && gm.every(function (id) { var q = find(id); return q && (!opt.canEdit || opt.canEdit(q)); })) { e.preventDefault(); if (V.sel) select(null); if (gm !== V.multi) V.setMulti(gm); groupDown(e, 'gmove'); return; }
      }
      if (editing === o.id) return;
      e.preventDefault();
      if (h === 'menu') { if (opt.onContext) opt.onContext(o, e.clientX, e.clientY); return; }
      if (h === 'spk') { if (opt.onSpeak) opt.onSpeak(o); return; }
      var nvEl = !h && e.target.closest && e.target.closest('[data-nv]');
      var dcEl = !h && e.target.closest && e.target.closest('[data-dc]');
      if (dcEl && o.shape === 'clock' && (V.sel === o.id || o.lk) && V.editable && !V.locked && (!opt.canEdit || opt.canEdit(o))) nvEl = null;
      nvTap = nvEl && o.shape === 'numline' && (V.sel === o.id || o.lk) && V.editable && !V.locked && (!opt.canEdit || opt.canEdit(o)) ? { id: o.id, v: +nvEl.getAttribute('data-nv'), pid: e.pointerId, p: pos(e) } : null;
      if (dcEl && o.shape === 'clock' && (V.sel === o.id || o.lk) && V.editable && !V.locked && (!opt.canEdit || opt.canEdit(o))) nvTap = { id: o.id, dc: 1, pid: e.pointerId, p: pos(e) };
      if (!h) select(o.id);
      if (o.lk) { if ((o.an || ((o.k === 't' || o.k === 'n' || o.k === 'g') && o.txt && opt.onTextClick)) && !h && e.button === 0 && !V.locked && (!opt.canEdit || opt.canEdit(o))) { var lp = pos(e); lkTap = { id: o.id, pid: e.pointerId, x: lp[0], y: lp[1] }; } return; }
      if (o.ls && h) return;
      if (o.cs) {
        /* 拖拉複製：原來那個不動，拖出來的是一個新的 */
        if (h || e.button !== 0) return;
        var cn = clone(o); cn.id = uid(); delete cn.cs; delete cn.hd; V.objs.push(cn); dirty = true;
        var cp0 = pos(e);
        dragStart = { o: cn, orig: cn, h: 'move', p: cp0, cx: cn.x + cn.w / 2, cy: cn.y + cn.h / 2, th: (cn.r || 0) * Math.PI / 180, moved: false, link: null, id: e.pointerId, cs: o.id };
        try { stage.setPointerCapture(e.pointerId); } catch (x) {}
        return;
      }
      var p = pos(e), cx = o.x + o.w / 2, cy = o.y + o.h / 2, th = (o.r || 0) * Math.PI / 180;
      dragStart = { o: o, orig: o, h: h || 'move', p: p, cx: cx, cy: cy, th: th, moved: false, link: e.target.closest('a'), id: e.pointerId };
      try { stage.setPointerCapture(e.pointerId); } catch (x) {}
    }
    var lkTap = null, nvTap = null, compDraw = null;
    /* 唸讀打開時：滑鼠移到文字框上，不用點，就出現虛線框和角落的 🔊 */
    var hovId = null, hovT = null;
    function hovHide() { clearTimeout(hovT); hovT = null; if (hovId) { hovId = null; hov.innerHTML = ''; } }
    function hovShow(o) {
      clearTimeout(hovT); hovT = null;
      if (hovId !== o.id) { hovId = o.id; hov.innerHTML = '<div class="box hv"><i class="spk" title="唸出這個文字框">🔊</i></div>'; hov.firstChild.firstChild.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); ev.preventDefault(); var q = find(hovId); if (q && opt.onSpeak) opt.onSpeak(q); }); }
      var bx = hov.firstChild; bx.style.left = o.x + 'px'; bx.style.top = o.y + 'px'; bx.style.width = o.w + 'px'; bx.style.height = o.h + 'px'; bx.style.transform = 'rotate(' + (o.r || 0) + 'deg)';
    }
    function hovCheck(e) {
      if (!(opt.ttsHover && opt.ttsHover()) || !opt.onSpeak || e.pointerType !== 'mouse' || e.buttons || dragStart || gdrag || lassoPid != null || V.tool.mode !== 'select' || editing) return hovHide();
      if (hov.contains(e.target)) { clearTimeout(hovT); hovT = null; return; }
      var hp = pos(e), oe = e.target.closest && e.target.closest('.wb-obj'), o = oe ? find(oe.dataset.id) : objAt(hp[0], hp[1], ['t', 'n', 'g']);
      if (o && o.txt && /^[tng]$/.test(o.k) && !(o.k === 'g' && o.shape === 'zycell') && o.id !== V.sel && !(V.multi && V.multi.indexOf(o.id) >= 0)) return hovShow(o);
      if (hovId && !hovT) hovT = setTimeout(hovHide, 700);
    }
    stage.addEventListener('pointerleave', function () { if (hovId && !hovT) hovT = setTimeout(hovHide, 700); });
    stage.addEventListener('pointerover', function (e) { if (e.target && e.target.tagName === 'IFRAME') hovCheck(e); });
    function onMove(e) {
      hovCheck(e);
      if (gdrag && e.pointerId === gdrag.id) return groupMove(e);
      if (lassoPid != null && e.pointerId === lassoPid) { var lp = pos(e), ln = lasso.length; if (lassoRect) { if (Math.abs(lasso[0] - lp[0]) + Math.abs(lasso[1] - lp[1]) >= 3) lasso = [lasso[0], lasso[1], lp[0], lasso[1], lp[0], lp[1], lasso[0], lp[1]]; } else if (Math.abs(lasso[ln - 2] - lp[0]) + Math.abs(lasso[ln - 1] - lp[1]) >= 3) lasso.push(lp[0], lp[1]); dirty = true; return; }
      if (opt.mergedSelect && !dragStart && V.tool.mode === 'select' && e.pointerType === 'mouse' && !e.buttons) {
        var hp = pos(e), onObj = e.target.closest && e.target.closest('.wb-obj,.wb-sel i');
        stage.style.cursor = !onObj && strokeAt(hp[0], hp[1]) ? 'pointer' : '';
      }
      var D = dragStart; if (!D || e.pointerId !== D.id) return;
      var p = pos(e), o = find(D.o.id); if (!o) { dragStart = null; return; }
      if (!D.moved && Math.abs(p[0] - D.p[0]) + Math.abs(p[1] - D.p[1]) < 4) return;
      if (D.cs && !D.moved) select(o.id);
      D.moved = true;
      var patch;
      if (D.h === 'move') patch = { x: D.orig.x + p[0] - D.p[0], y: D.orig.y + p[1] - D.p[1] };
      else if (D.h === 'rot') {
        var a = Math.atan2(p[1] - D.cy, p[0] - D.cx) * 180 / Math.PI + 90; a = (a + 360) % 360;
        var sn = Math.round(a / 45) * 45; if (Math.abs(a - sn) < 4) a = sn % 360;
        if (D.orig.shape === 'fpie') { var stp = 360 / Math.max(1, D.orig.d || 1), sn2 = Math.round(a / stp) * stp; if (Math.abs(a - sn2) < 7) a = sn2 % 360; patch = { r: Math.round(a * 1000) / 1000 }; }
        else patch = { r: Math.round(a) };
      } else if (D.h === 'nl' || D.h === 'nr') {
        var O = D.orig, nm0 = O.nmin == null ? 0 : O.nmin, nx0 = O.nmax == null ? 10 : O.nmax, st0 = O.st || 1, n0 = Math.max(1, Math.round((nx0 - nm0) / st0)), sp = (O.w * 0.9) / n0;
        var gsn = V.bg && !O.r ? numGrid(O) : null;
        if (gsn) { O = Object.assign({}, O, gsn); sp = O.gs; }
        var ddx = p[0] - D.cx, ddy = p[1] - D.cy, lx2 = ddx * Math.cos(-D.th) - ddy * Math.sin(-D.th);
        var kk = D.h === 'nr' ? Math.round((lx2 - O.w / 2) / sp) : Math.round((-lx2 - O.w / 2) / sp);
        if (gsn) kk = D.h === 'nr' ? Math.round((p[0] - O.x - O.w) / sp) : Math.round((O.x - p[0]) / sp);
        var nn = Math.max(1, Math.min(60, n0 + kk)), nw2 = Math.round(sp * nn / 0.9), off = (nw2 - O.w) / 2 * (D.h === 'nr' ? 1 : -1);
        var ncx2 = D.cx + off * Math.cos(D.th), ncy2 = D.cy + off * Math.sin(D.th);
        patch = { x: Math.round(ncx2 - nw2 / 2), y: Math.round(ncy2 - O.h / 2), w: nw2 };
        if (D.h === 'nr') patch.nmax = nm0 + nn * st0; else patch.nmin = nx0 - nn * st0;
        if (gsn) { var nw3 = 2 * O.gm + nn * O.gs; patch = { gm: O.gm, gs: O.gs, w: nw3, y: O.y, x: D.h === 'nr' ? O.x : O.x + O.w - nw3 }; if (D.h === 'nr') patch.nmax = nm0 + nn * st0; else patch.nmin = nx0 - nn * st0; }
      } else if (D.h === 'ag1' || D.h === 'ag2') {
        var lxa = (p[0] - D.cx) * Math.cos(-D.th) - (p[1] - D.cy) * Math.sin(-D.th), lya = (p[0] - D.cx) * Math.sin(-D.th) + (p[1] - D.cy) * Math.cos(-D.th);
        var aa = Math.round(Math.atan2(-lya, lxa) * 180 / Math.PI); aa = (aa + 360) % 360;
        var a15 = Math.round(aa / 15) * 15; if (Math.abs(aa - a15) <= 2) aa = a15 % 360;
        patch = D.h === 'ag1' ? { a1: aa } : { a2: aa };
      } else if (D.h === 'ckh' || D.h === 'ckm' || D.h === 'cks') {
        /* 拖指針：其他指針跟著動（分針、秒針轉過 12 會進位或退位） */
        var CG2 = clockGeo(D.orig), lcx = CG2.cx - D.orig.w / 2, lcy = CG2.cy - D.orig.h / 2;
        var qx = (p[0] - D.cx) * Math.cos(-D.th) - (p[1] - D.cy) * Math.sin(-D.th) - lcx, qy = (p[0] - D.cx) * Math.sin(-D.th) + (p[1] - D.cy) * Math.cos(-D.th) - lcy;
        var ang = (Math.atan2(qx, -qy) * 180 / Math.PI + 360) % 360, cur = clockSec(o), base = Math.floor(cur / 43200) * 43200, T0 = cur % 43200, nt;
        if (D.h === 'ckh') nt = base + Math.round(ang * 2) * 60 + (T0 % 60);
        else if (D.h === 'ckm') { var mnew = Math.round(ang / 6) % 60, mcur = Math.floor(cur / 60) % 60, dmn = mnew - mcur; if (dmn > 30) dmn -= 60; if (dmn < -30) dmn += 60; nt = cur + dmn * 60; }
        else { var snew = Math.round(ang / 6) % 60, scur = cur % 60, dsn = snew - scur; if (dsn > 30) dsn -= 60; if (dsn < -30) dsn += 60; nt = cur + dsn; }
        patch = { ts: ((nt % 86400) + 86400) % 86400 };
      } else if (D.h === 'cpen') {
        var pp = p; if (V.bg) pp = [Math.round(p[0] / V.gz) * V.gz, Math.round(p[1] / V.gz) * V.gz];
        var rr = Math.max(20, Math.hypot(pp[0] - D.cx, pp[1] - D.cy)), th2 = Math.atan2(pp[1] - D.cy, pp[0] - D.cx) * 180 / Math.PI;
        patch = { x: D.cx - rr, y: D.cy - rr, w: rr * 2, h: rr * 2, r: Math.round(((th2 % 360) + 360) % 360 * 10) / 10 };
      } else if (D.h === 'cdraw') {
        var ap2 = Math.atan2(p[1] - D.cy, p[0] - D.cx) * 180 / Math.PI;
        if (D.la == null) { D.la = Math.atan2(D.p[1] - D.cy, D.p[0] - D.cx) * 180 / Math.PI; D.sweep = 0; }
        var dd = ap2 - D.la; while (dd > 180) dd -= 360; while (dd < -180) dd += 360; D.la = ap2;
        D.sweep = Math.max(-360, Math.min(360, D.sweep + dd));
        var ra = (D.orig.r || 0) + D.sweep;
        compDraw = { cx: D.cx, cy: D.cy, R: D.orig.w / 2, a0: D.orig.r || 0, as: D.sweep, c: D.orig.pc || '#1971c2', sw: D.orig.pw || 3 };
        patch = { r: Math.round(((ra % 360) + 360) % 360 * 10) / 10 };
      } else if (D.h === 'lp0' || D.h === 'lp1') {
        /* 拖線段的一個端點：另一端不動（像圓規一樣可以轉方向），靠近別條線的端點會吸住接起來 */
        var LE = lineEnds(D.orig), lmi = D.h === 'lp1' ? 1 : 0, lfx = LE[1 - lmi], lnp = [p[0], p[1]];
        /* 按住 Alt（Mac：Option）拖接點：和這個端點接著的線一起動（各自另一端不動） */
        if (D.jk === undefined) {
          D.jk = null;
          if (e.altKey) {
            var jl = []; V.objs.forEach(function (q) { if (q.id === D.orig.id || q.hd || q.lk || !isLine(q) || (opt.canEdit && !opt.canEdit(q))) return; var F = lineEnds(q); for (var k = 0; k < 2; k++) if (Math.hypot(F[k][0] - LE[lmi][0], F[k][1] - LE[lmi][1]) < 1.5) { jl.push({ o: q, k: k }); return; } });
            if (jl.length) { D.jk = jl; D.kids = jl.map(function (z) { return z.o; }); opt.onHint && opt.onHint('🔗 接點一起拖動（' + (jl.length + 1) + ' 條線）'); }
          }
        }
        var lsn = lineSnap(lnp, D.orig.id, D.jk ? D.jk.map(function (z) { return z.o.id; }) : null);
        /* 固定的那一端如果和別條線接著：夾角吸到整數度（接近 15° 的倍數再吸過去），長度不變 */
        var ljo = null; V.objs.forEach(function (q) { if (ljo || q.id === D.orig.id || q.hd || !isLine(q)) return; var F = lineEnds(q); for (var k = 0; k < 2; k++) if (Math.hypot(F[k][0] - lfx[0], F[k][1] - lfx[1]) < 1.5) { ljo = F[1 - k]; return; } });
        /* 方向接近水平或垂直（3° 以內）就先吸正，延長出去一定沿著水平線、垂直線走 */
        var lab = Math.atan2(lnp[1] - lfx[1], lnp[0] - lfx[0]) * 180 / Math.PI, lax = Math.round(lab / 90) * 90, lLen = Math.hypot(lnp[0] - lfx[0], lnp[1] - lfx[1]);
        if (D.jk && !lsn) {
          /* 一起拖接點：每條線的另一端都當成支點，方向接近水平／垂直就鎖住那個座標，讓每條線都保持正；
             只鎖住一個方向時，沿著那條線找讓夾角是整數度的位置 */
          var jq = lnp.slice(), jfix = [lfx].concat(D.jk.map(function (z) { return lineEnds(z.o)[1 - z.k]; })), jX = null, jY = null;
          jfix.forEach(function (F) { var a = Math.atan2(jq[1] - F[1], jq[0] - F[0]) * 180 / Math.PI, ax = Math.round(a / 90) * 90; if (Math.abs(a - ax) <= 3) { if (ax % 180 === 0) { if (jY == null) jY = F[1]; } else if (jX == null) jX = F[0]; } });
          if (jX != null && jY != null) lnp = [jX, jY];
          else if (jX != null || jY != null) {
            var jp = jX != null ? [jX, jq[1]] : [jq[0], jY], jdone = false;
            if (ljo) {
              var jr = Math.atan2(ljo[1] - lfx[1], ljo[0] - lfx[0]), jc = Math.atan2(jp[1] - lfx[1], jp[0] - lfx[0]), jd = (jc - jr) * 180 / Math.PI; while (jd > 180) jd -= 360; while (jd < -180) jd += 360;
              var j15 = Math.round(jd / 15) * 15, jdeg = Math.abs(jd - j15) <= 3 ? j15 : Math.round(jd), jan = jr + jdeg * Math.PI / 180, cs = Math.cos(jan), sn2 = Math.sin(jan), tt = null;
              if (jX != null && Math.abs(cs) > 1e-6) tt = (jX - lfx[0]) / cs; else if (jY != null && Math.abs(sn2) > 1e-6) tt = (jY - lfx[1]) / sn2;
              if (tt != null && tt > 4) { var ip = [lfx[0] + tt * cs, lfx[1] + tt * sn2]; if (Math.hypot(ip[0] - jp[0], ip[1] - jp[1]) < 40) { lnp = ip; jdone = true; } }
            }
            if (!jdone) { if (V.bg) { if (jX != null) jp[1] = Math.round(jp[1] / V.gz) * V.gz; else jp[0] = Math.round(jp[0] / V.gz) * V.gz; } lnp = jp; }
          }
          else if (V.bg) lnp = [Math.round(jq[0] / V.gz) * V.gz, Math.round(jq[1] / V.gz) * V.gz];
        }
        else if (lsn) lnp = lsn.p.slice();
        else if (Math.abs(lab - lax) <= 3) {
          if (V.bg) { var lst = Math.abs(lfx[0] / V.gz - Math.round(lfx[0] / V.gz)) < 0.01 && Math.abs(lfx[1] / V.gz - Math.round(lfx[1] / V.gz)) < 0.01 ? V.gz : V.gz / 2; lLen = Math.max(lst, Math.round(lLen / lst) * lst); }
          var lrad = lax * Math.PI / 180; lnp = [lfx[0] + Math.round(Math.cos(lrad)) * lLen, lfx[1] + Math.round(Math.sin(lrad)) * lLen];
        }
        else if (ljo) {
          var lref = Math.atan2(ljo[1] - lfx[1], ljo[0] - lfx[0]), lcur = Math.atan2(lnp[1] - lfx[1], lnp[0] - lfx[0]), lrel = (lcur - lref) * 180 / Math.PI;
          while (lrel > 180) lrel -= 360; while (lrel < -180) lrel += 360;
          var l15 = Math.round(lrel / 15) * 15, ldeg = Math.abs(lrel - l15) <= 3 ? l15 : Math.round(lrel), lL = Math.hypot(lnp[0] - lfx[0], lnp[1] - lfx[1]);
          if (V.bg) lL = Math.max(V.gz / 2, Math.round(lL / (V.gz / 2)) * (V.gz / 2));
          var lan = lref + ldeg * Math.PI / 180; lnp = [lfx[0] + lL * Math.cos(lan), lfx[1] + lL * Math.sin(lan)];
        }
        else if (V.bg) lnp = [Math.round(lnp[0] / V.gz) * V.gz, Math.round(lnp[1] / V.gz) * V.gz];
        else { if (Math.abs(lnp[0] - lfx[0]) < 6) lnp[0] = lfx[0]; if (Math.abs(lnp[1] - lfx[1]) < 6) lnp[1] = lfx[1]; }
        if (Math.hypot(lnp[0] - lfx[0], lnp[1] - lfx[1]) < 4) return;
        patch = lmi ? lineFrom(lfx, lnp) : lineFrom(lnp, lfx);
        if (D.jk) { var jns = Date.now() - lastSync > 150; D.jk.forEach(function (z) { var kq = find(z.o.id); if (!kq) return; var F0 = lineEnds(z.o); change(kq, z.k ? lineFrom(F0[0], lnp) : lineFrom(lnp, F0[1]), false, null, !jns); }); }
      } else if ((D.orig.k === 't' || D.orig.shape === 'tframe') && /^[nsew]$/.test(D.h)) {
        /* 文字框的邊中間控制點：只改框的大小，字不動 */
        var ddx2 = p[0] - D.cx, ddy2 = p[1] - D.cy, cc = Math.cos(-D.th), ss = Math.sin(-D.th), lx3 = ddx2 * cc - ddy2 * ss, ly3 = ddx2 * ss + ddy2 * cc;
        var ew = D.h === 'e' || D.h === 'w', sgn = (D.h === 'e' || D.h === 's') ? 1 : -1, nW = D.orig.w, nH = D.orig.h, mx3 = 0, my3 = 0;
        if (ew) { var o3 = -sgn * D.orig.w / 2; nW = Math.max(30, sgn * (lx3 - o3)); mx3 = o3 + sgn * nW / 2; }
        else { var o4 = -sgn * D.orig.h / 2; nH = Math.max(30, sgn * (ly3 - o4)); my3 = o4 + sgn * nH / 2; }
        var ncx3 = D.cx + mx3 * Math.cos(D.th) - my3 * Math.sin(D.th), ncy3 = D.cy + mx3 * Math.sin(D.th) + my3 * Math.cos(D.th);
        patch = { x: Math.round(ncx3 - nW / 2), y: Math.round(ncy3 - nH / 2), w: Math.round(nW), h: Math.round(nH) };
      } else {
        var sx = D.h.indexOf('e') >= 0 ? 1 : -1, sy = D.h.indexOf('s') >= 0 ? 1 : -1;
        var dx = p[0] - D.cx, dy = p[1] - D.cy, c = Math.cos(-D.th), s2 = Math.sin(-D.th);
        var lx = dx * c - dy * s2, ly = dx * s2 + dy * c;
        var ox = -sx * D.orig.w / 2, oy = -sy * D.orig.h / 2;
        var mn = D.orig.k === 'g' ? 2 : 30, w = Math.max(mn, sx * (lx - ox)), hh = Math.max(mn, sy * (ly - oy));
        if (D.orig.k === 'i' || D.orig.k === 't' || D.orig.ar || (D.orig.k === 'g' && (D.orig.shape === 'square' || D.orig.shape === 'circle' || D.orig.shape === 'tframe'))) { var k = Math.max(w / D.orig.w, hh / D.orig.h); w = D.orig.w * k; hh = D.orig.h * k; }
        var mx = ox + sx * w / 2, my = oy + sy * hh / 2, c2 = Math.cos(D.th), s3 = Math.sin(D.th);
        var ncx = D.cx + mx * c2 - my * s3, ncy = D.cy + mx * s3 + my * c2;
        patch = { x: Math.round(ncx - w / 2), y: Math.round(ncy - hh / 2), w: Math.round(w), h: Math.round(hh) };
        if (D.orig.k === 't') patch.fs = Math.max(6, Math.round((D.orig.fs || 36) * w / D.orig.w));
      }
      if (V.bg && D.orig.shape === 'numline' && !D.orig.r && D.h !== 'rot' && D.h !== 'nl' && D.h !== 'nr') {
        /* 數線：原點和每一格都貼在格點／格線交叉點上 */
        var nq = numGrid(Object.assign({}, D.orig, patch), D.h !== 'move');
        for (var nk in nq) patch[nk] = nq[nk];
      } else if (V.bg && D.h !== 'rot' && D.h !== 'nl' && D.h !== 'nr' && !/^(ag1|ag2|cpen|cdraw|ckh|ckm|cks|lp0|lp1)$/.test(D.h) && !(D.orig.k === 't' && /^(nw|ne|sw|se)$/.test(D.h))) {
        var G = (D.orig.shape === 'line' || D.orig.shape === 'arrow' || D.orig.shape === 'arc') ? V.gz : V.gz / 2, sn = function (v) { return Math.round(v / G) * G; };
        if (D.h === 'move' && /^(compass|carc|angle|fpie)$/.test(D.orig.shape)) { var Gc = V.gz; patch.x = Math.round((patch.x + D.orig.w / 2) / Gc) * Gc - D.orig.w / 2; patch.y = Math.round((patch.y + D.orig.h / 2) / Gc) * Gc - D.orig.h / 2; }
        else if (D.h === 'move' && D.orig.shape === 'arc') { patch.x = sn(patch.x); patch.y = D.orig.dn ? sn(patch.y) : sn(patch.y + D.orig.h) - D.orig.h; }
        else if (D.h === 'move') { patch.x = sn(patch.x); patch.y = sn(patch.y); }
        else if (D.orig.k !== 'i' && !D.orig.r && !D.orig.ar && D.orig.shape !== 'tframe' && D.orig.shape !== 'pvt') { var x2 = sn(patch.x + patch.w), y2 = sn(patch.y + patch.h); patch.x = sn(patch.x); patch.y = sn(patch.y); patch.w = Math.max(G, x2 - patch.x); patch.h = Math.max(G, y2 - patch.y); }
      }
      if (D.orig.shape === 'tframe' && /^[nsew]$/.test(D.h) && patch.w) {
        /* 數位框架：拉邊或角＝增減格子數，格子大小不變 */
        var tcs = D.orig.w / (D.orig.cols || 5), tco = Math.max(1, Math.min(20, Math.round(patch.w / tcs))), tro = Math.max(1, Math.min(10, Math.round(patch.h / tcs)));
        var tW = Math.round(tco * tcs * 100) / 100, tH = Math.round(tro * tcs * 100) / 100;
        patch = { cols: tco, rows: tro, w: tW, h: tH, x: D.h.indexOf('w') >= 0 ? D.orig.x + D.orig.w - tW : D.orig.x, y: D.h.indexOf('n') >= 0 ? D.orig.y + D.orig.h - tH : D.orig.y };
      }
      if (D.h === 'move') frMagnet(D.orig, patch);
      var sync = Date.now() - lastSync > 150; if (sync) lastSync = Date.now();
      if (!D.cs && (D.orig.shape === 'tframe' || D.orig.shape === 'pvt') && (D.h === 'move' || /^(nw|ne|sw|se)$/.test(D.h))) {
        /* 搬框架時，框裡的圓片一起走；拉角落等比例縮放時，圓片跟著變大變小、留在原來那一格 */
        if (!D.kids) D.kids = (D.orig.shape === 'pvt' ? pvtKids : tfKids)(D.orig, V.objs).filter(function (q) { return !q.lk; });
        var kk2 = (patch.w || D.orig.w) / D.orig.w, nfx = patch.x, nfy = patch.y, ncs = (patch.w || D.orig.w) / (D.orig.cols || 5), nd = Math.round(ncs * 0.76 * 100) / 100;
        D.kids.forEach(function (k0) { var kq = find(k0.id); if (!kq) return; var kcx = nfx + (k0.x + k0.w / 2 - D.orig.x) * kk2, kcy = nfy + (k0.y + k0.h / 2 - D.orig.y) * kk2, dd2 = D.h === 'move' ? k0.w : D.orig.shape === 'pvt' ? Math.round(k0.w * kk2 * 100) / 100 : nd; change(kq, { x: Math.round((kcx - dd2 / 2) * 100) / 100, y: Math.round((kcy - dd2 / 2) * 100) / 100, w: dd2, h: dd2 }, false, null, !sync); });
      }
      D.o = change(o, patch, false, null, !sync);
    }
    function onUp(e) {
      if (gdrag && e.pointerId === gdrag.id) return groupUp();
      if (lassoPid != null && e.pointerId === lassoPid) { lassoPid = null; var poly = lasso; lasso = null; dirty = true; var lb = lassoBase; lassoBase = null; if (poly && poly.length >= 6) { var got = lassoPick(poly); if (lb) got.forEach(function (id) { if (lb.indexOf(id) < 0) lb.push(id); }); V.setMulti(lb || got); } else if (lb) V.setMulti(lb); return; }
      if (nvTap && e.pointerId === nvTap.pid) {
        /* 數線：已選取時點一下數字＝蓋住，點黃色方塊＝翻開 */
        var nt = nvTap, nq = pos(e), no = find(nt.id); nvTap = null;
        if (no && nt.dc && Math.hypot(nq[0] - nt.p[0], nq[1] - nt.p[1]) < 8) { if (dragStart && dragStart.id === e.pointerId) dragStart = null; lkTap = null; change(no, { dh: !no.dh }, true); return; }
        if (no && !nt.dc && Math.hypot(nq[0] - nt.p[0], nq[1] - nt.p[1]) < 8) {
          var hk = nlKey(nt.v), hl = (no.hid || []).filter(function (v) { return nlKey(v) !== hk; });
          if (hl.length === (no.hid || []).length) hl.push(nt.v);
          if (dragStart && dragStart.id === e.pointerId) dragStart = null;
          lkTap = null; change(no, { hid: hl }, true); return;
        }
      }
      if (lkTap && e.pointerId === lkTap.pid) { var lt = lkTap, lq = pos(e); lkTap = null; var lo = find(lt.id); if (lo && lo.lk && Math.hypot(lq[0] - lt.x, lq[1] - lt.y) < 8) { if (lo.an) gifToggle(lo); else if (opt.onTextClick) opt.onTextClick(lo); } return; }
      var D = dragStart; if (!D || e.pointerId !== D.id) return; dragStart = null;
      var o = find(D.o.id);
      if (D.h === 'cdraw') {
        var cd2 = compDraw; compDraw = null; dirty = true;
        if (o) change(o, {}, true, D.orig);
        if (cd2 && Math.abs(cd2.as) > 2) {
          var co = { id: uid(), k: 'g', by: opt.me, shape: 'carc', x: cd2.cx - cd2.R, y: cd2.cy - cd2.R, w: cd2.R * 2, h: cd2.R * 2, r: 0, fx: false, a0: cd2.a0, as: Math.round(cd2.as * 10) / 10, sc: cd2.c, sw: cd2.sw, fill: false, op: 1, cm: true };
          V.objs.splice(Math.max(0, V.objs.indexOf(o)), 0, co); dirty = true; commit([co], []);
        }
        return;
      }
      if (D.cs) {
        if (!o) return;
        if (!D.moved) { applyOp(V.objs, { del: [o.id] }); dirty = true; return; }
        var cfin = [o];
        if (o.shape === 'pvd') { var CR = pvResolve([{ o: D.orig, n: o }]); if (CR) cfin = CR.fin.filter(function (q) { return q !== D.orig; }); }
        applyOp(V.objs, { del: [o.id], add: cfin }); dirty = true; select(null);
        if (cfin.length) { hist().push({ add: cfin, rem: [] }); if (hist().length > 80) hist().shift(); V.redoH[V.bid] = []; }
        opt.onOp && opt.onOp(V.bid, { del: [o.id], add: cfin });
        if (cfin.length === 1) select(cfin[0].id);
        return;
      }
      if (!D.moved) { if (D.link && D.h === 'move') window.open(D.link.href, '_blank', 'noopener'); else if (o && o.an && D.h === 'move' && e.button === 0) gifToggle(o); else if (o && (o.k === 't' || o.k === 'n' || o.k === 'g') && o.txt && D.h === 'move' && e.button === 0 && opt.onTextClick) opt.onTextClick(o); return; }
      if (o && D.kids && D.kids.length) {
        var kAdd = [o], kRem = [D.orig];
        D.kids.forEach(function (k0) { var kq = find(k0.id); if (kq) { kAdd.push(kq); kRem.push(k0); } });
        if (opt.onOp) { hist().push({ add: kAdd, rem: kRem }); opt.onOp(V.bid, { del: kAdd.map(function (q) { return q.id; }), add: kAdd }); }
        return;
      }
      if (o && o.shape === 'pvd' && D.h === 'move') { var PR1 = pvResolve([{ o: D.orig, n: o }]); if (PR1) { select(null); var pa1 = pvCommit(PR1, [], [D.orig]); if (pa1.length === 1 && pa1[0].id === o.id) select(o.id); return; } }
      if (o) change(o, {}, true, D.orig);
    }
    /* 學生：沒有拖拉權限時，點一下動圖在自己這邊播放／暫停 */
    stage.addEventListener('click', function (e) {
      if (!opt.gifLocal) return;
      var p = pos(e), o = objAt(p[0], p[1], ['i']); if (!o || !o.an || !o.sp || (opt.canEdit && opt.canEdit(o))) return;
      gifToggle(o);
    });
    stage.addEventListener('pointerdown', onDown);
    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerup', onUp); stage.addEventListener('pointercancel', onUp);
    /* 物件命中測試（含旋轉） */
    function objAt(x, y, kinds) {
      for (var i = V.objs.length - 1; i >= 0; i--) {
        var o = V.objs[i]; if (o.k === 's' || (kinds && kinds.indexOf(o.k) < 0)) continue;
        var cx = o.x + o.w / 2, cy = o.y + o.h / 2, a = -(o.r || 0) * Math.PI / 180, dx = x - cx, dy = y - cy;
        var lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a), m = 6;
        if (Math.abs(lx) <= o.w / 2 + m && Math.abs(ly) <= o.h / 2 + m) return o;
      }
      return null;
    }
    V.objAt = objAt;
    function strokeAt(x, y) {
      for (var i = V.objs.length - 1; i >= 0; i--) {
        var o = V.objs[i]; if (o.k !== 's' || (opt.canEdit && !opt.canEdit(o))) continue;
        var p = o.p, r = (o.w || 4) / 2 + 7;
        if (p.length === 2 && Math.hypot(p[0] - x, p[1] - y) <= r) return o;
        for (var j = 0; j + 3 < p.length; j += 2) {
          var ax = p[j], ay = p[j + 1], bx = p[j + 2], by = p[j + 3], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0;
          if (Math.hypot(ax + t * dx - x, ay + t * dy - y) <= r) return o;
        }
      }
      return null;
    }
    function lassoPick(poly) {
      return V.objs.filter(function (o) {
        if (opt.canEdit && !opt.canEdit(o)) return false;
        if (o.k === 's') { var inn = 0, tot = 0; for (var i = 0; i < o.p.length; i += 2) { tot++; if (inPoly(o.p[i], o.p[i + 1], poly)) inn++; } return tot && inn / tot >= 0.5; }
        return inPoly(o.x + o.w / 2, o.y + o.h / 2, poly);
      }).map(function (o) { return o.id; });
    }
    /* GIF 動圖：預設停在畫面上，點一下才播放，再點一下就暫停（停在當時那一格） */
    function gifPlaying(e, o) { return e._lp != null ? e._lp : !!o.pl; }
    function gifRender(e, o, im, src) {
      if (e._osp !== !!o.sp) { e._osp = !!o.sp; if (!o.sp) e._lp = null; }
      if (e._opl !== !!o.pl) { e._opl = !!o.pl; e._lp = null; } /* 老師改了狀態：以老師為準 */
      var want = gifPlaying(e, o);
      if (e._gsrc !== src) {
        e._gsrc = src; e._poster = null; e._want = null; im.removeAttribute('src');
        if (src) { var t = new Image(); t.onload = function () { try { var cv = document.createElement('canvas'); cv.width = t.naturalWidth; cv.height = t.naturalHeight; cv.getContext('2d').drawImage(t, 0, 0); e._poster = cv.toDataURL('image/png'); } catch (x) {} if (e._gsrc === src && !e._want) { e._want = false; if (e._poster) im.src = e._poster; else im.src = src; } }; t.src = src; }
      }
      if (!src) { e.classList.toggle('loading', true); return; }
      if (e._want == null) { if (want) { e._want = true; im.src = src; } } /* 還沒做好第一格封面時，先等 */
      else if (want !== e._want) {
        if (want) { e._want = true; im.removeAttribute('src'); im.src = src; }
        else { try { var cv2 = document.createElement('canvas'); cv2.width = im.naturalWidth || 1; cv2.height = im.naturalHeight || 1; cv2.getContext('2d').drawImage(im, 0, 0); e._poster = cv2.toDataURL('image/png'); } catch (x) {} e._want = false; if (e._poster) im.src = e._poster; }
      }
      e.classList.toggle('gif-paused', !want); e.classList.add('gif');
    }
    function gifToggle(o) {
      if (opt.gifLocal) { var e = els[o.id]; if (!e) return; e._lp = !gifPlaying(e, o); dirty = true; V.render && V.render(); }
      else change(o, { pl: !o.pl }, true);
    }
    var taps = [];
    var lastDbl = 0, lastTap = null;
    stage.addEventListener('dblclick', function (e) { if (Date.now() - lastDbl < 800) return; dbl(e); });
    /* iPad／手機：瀏覽器常常不會送出 dblclick，所以自己判斷「連點兩下」 */
    stage.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' || !V.editable || V.locked || !e.isPrimary) return;
      var p = pos(e), now = Date.now(), oo = objAt(p[0], p[1], ['t', 'n', 'g']);
      if (oo && (oo.lk || oo.ls || oo.cs || (opt.canEdit && !opt.canEdit(oo)))) oo = null;
      if (lastTap && oo && now - lastTap.t < 450 && lastTap.id === oo.id && Math.hypot(p[0] - lastTap.x, p[1] - lastTap.y) < 40) {
        lastTap = null; lastDbl = now; e.preventDefault(); e.stopImmediatePropagation();
        /* iPad 要在手指「放開」的那一刻才允許跳出鍵盤，所以等 pointerup 再開始編輯 */
        var pe = e, go = function () { window.removeEventListener('pointerup', go, true); window.removeEventListener('pointercancel', go, true); dbl(pe, oo); };
        window.addEventListener('pointerup', go, true); window.addEventListener('pointercancel', go, true); return;
      }
      lastTap = oo ? { id: oo.id, t: now, x: p[0], y: p[1] } : null;
    }, true);
    function dbl(e, oo) {
      if (!V.editable || V.locked) return;
      var p = pos(e), oe = e.target.closest && e.target.closest('.wb-t,.wb-n,.wb-g');
      var o = oo || (oe ? find(oe.dataset.id) : objAt(p[0], p[1], ['t', 'n', 'g']));
      if (!o || o.lk || o.ls || o.cs || (opt.canEdit && !opt.canEdit(o))) return;
      /* 用畫筆點兩下時，先把點出來的小點收回 */
      var now = Date.now(), tid = taps.filter(function (t) { return now - t.t < 900; }).map(function (t) { return t.id; }); taps = [];
      if (tid.length) {
        applyOp(V.objs, { del: tid }); var h = hist();
        while (h.length && h[h.length - 1].add.length === 1 && tid.indexOf(h[h.length - 1].add[0].id) >= 0) h.pop();
        opt.onOp && opt.onOp(V.bid, { del: tid, add: [] }, true); dirty = true;
      }
      if (V.tool.mode !== 'select' && opt.onWantSelect) opt.onWantSelect();
      V.editText(o.id);
    }
    stage.addEventListener('contextmenu', function (e) {
      if (!opt.onContext) return;
      e.preventDefault();
      if (!V.editable) return;
      var p = pos(e);
      if (V.multi && opt.onGroupMenu) { var gb = groupBox(); if (gb && p[0] >= gb[0] - 8 && p[0] <= gb[2] + 8 && p[1] >= gb[1] - 8 && p[1] <= gb[3] + 8) return opt.onGroupMenu(e.clientX, e.clientY); }
      var o = objAt(p[0], p[1]);
      if (o && opt.canEdit && !opt.canEdit(o)) o = null;
      if (o && o.gp && opt.onGroupMenu) { var gm2 = expand([o.id]); if (gm2.length > 1) { select(null); V.setMulti(gm2); return opt.onGroupMenu(e.clientX, e.clientY); } }
      opt.onContext(o, e.clientX, e.clientY);
    });
    var zHeld = false;
    window.addEventListener('keydown', function (e) { if ((e.key === 'z' || e.key === 'Z') && !e.ctrlKey && !e.metaKey && !/INPUT|TEXTAREA/.test(e.target.tagName) && !e.target.isContentEditable) zHeld = true; });
    window.addEventListener('keyup', function (e) { if (e.key === 'z' || e.key === 'Z') zHeld = false; });
    window.addEventListener('blur', function () { zHeld = false; });
    if (opt.wheelZoom) stage.addEventListener('wheel', function (e) {
      var r = top.getBoundingClientRect();
      var zk = V.zoomKey || 'ctrl';
      if (e.ctrlKey || V.wheelPlain || (zk === 'alt' && e.altKey) || (zk === 'meta' && e.metaKey) || (zk === 'shift' && e.shiftKey) || (zk === 'z' && zHeld)) {
        e.preventDefault();
        var p = pos(e), z = Math.max(1, Math.min(8, V.vp.z * Math.exp(-e.deltaY * 0.0022)));
        var ox = (e.clientX - r.left) / scale, oy = (e.clientY - r.top) / scale;
        V.setViewport({ z: z, x: p[0] - ox / z, y: p[1] - oy / z });
      } else if (V.vp.z > 1.001) {
        e.preventDefault();
        var dx = e.shiftKey ? e.deltaY : e.deltaX, dy = e.shiftKey ? 0 : e.deltaY;
        V.setViewport({ z: V.vp.z, x: V.vp.x + dx / S_(), y: V.vp.y + dy / S_() });
      } else return;
      opt.onViewport && opt.onViewport(V.vp);
    }, { passive: false });
    /* 局部放大時移動畫布：按住「移動鍵」＋滑鼠拖曳（滑鼠中鍵也行）；觸控用兩指拖曳 */
    var panHeld = false, pan = null, touches = {};
    function typing(e) { return /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable; }
    function isPanKey(e) { var k = V.panKey || 'space'; return k === 'space' ? e.code === 'Space' : k === 'alt' ? e.key === 'Alt' : (e.key || '').toLowerCase() === 'x'; }
    function setPanHeld(b) { panHeld = b; stage.classList.toggle('pan-ready', b && V.vp.z > 1.001); }
    function stopPan() { pan = null; stage.classList.remove('panning'); }
    if (opt.wheelZoom) {
      window.addEventListener('keydown', function (e) { if (!typing(e) && isPanKey(e) && !e.ctrlKey && !e.metaKey) { if (V.vp.z > 1.001 && e.code === 'Space') e.preventDefault(); setPanHeld(true); } });
      window.addEventListener('keyup', function (e) { if (isPanKey(e)) setPanHeld(false); });
      window.addEventListener('blur', function () { setPanHeld(false); stopPan(); });
      stage.addEventListener('pointerdown', function (e) {
        if (V.vp.z <= 1.001) return;
        if (e.pointerType === 'touch') {
          touches[e.pointerId] = [e.clientX, e.clientY];
          var ids = Object.keys(touches);
          if (ids.length >= 2) {
            /* 第二根手指放下：放掉手上正在畫的，改成移動畫布 */
            mine = null; erasing = null; shaping = null; zooming = null; lasso = null; gdrag = null; pid = null; dirty = true;
            e.stopPropagation(); e.preventDefault();
            var a = touches[ids[0]], b = touches[ids[1]];
            pan = { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, vx: V.vp.x, vy: V.vp.y, touch: true };
            stage.classList.add('panning');
          }
          return;
        }
        if ((panHeld && e.button === 0) || e.button === 1) {
          e.stopPropagation(); e.preventDefault();
          pan = { x: e.clientX, y: e.clientY, vx: V.vp.x, vy: V.vp.y };
          stage.classList.add('panning');
        }
      }, true);
      window.addEventListener('pointermove', function (e) {
        if (e.pointerType === 'touch' && touches[e.pointerId]) touches[e.pointerId] = [e.clientX, e.clientY];
        if (!pan) return;
        var cx = e.clientX, cy = e.clientY;
        if (pan.touch) { var ks = Object.keys(touches); if (ks.length < 2) return; cx = (touches[ks[0]][0] + touches[ks[1]][0]) / 2; cy = (touches[ks[0]][1] + touches[ks[1]][1]) / 2; }
        V.setViewport({ z: V.vp.z, x: pan.vx - (cx - pan.x) / S_(), y: pan.vy - (cy - pan.y) / S_() });
        opt.onViewport && opt.onViewport(V.vp);
      });
      function upP(e) { delete touches[e.pointerId]; if (pan && (!pan.touch || Object.keys(touches).length < 2)) stopPan(); }
      window.addEventListener('pointerup', upP); window.addEventListener('pointercancel', upP);
    }
    stage.addEventListener('click', function (e) { if (V.tool.mode === 'select' && e.target.closest('a')) e.preventDefault(); });
    V.editText = function (id) {
      if (!els[id]) drawObjs();
      var o = find(id), e = els[id]; if (!o || (o.k !== 't' && o.k !== 'n' && o.k !== 'g') || !e) return;
      if (editing === id && e._bar) return;   /* 已經在編輯這個框：不要再開第二條工具條 */
      select(id); editing = id; var t = o.k === 'g' ? e.lastChild : e.firstChild;
      t.contentEditable = 'true'; t._h = null; e.classList.add('editing');
      var tail = t;
      if (o.v) t.textContent = o.txt || '';
      else {
        t.innerHTML = o.txt ? lineHtml(o) : '<div class="lns"><div class="ln"><br></div></div>'; tail = t.querySelector('.lns').lastChild;
        var bar = document.createElement('div'); bar.className = 'edit-al';
        var hold = false;
        function mk(tag, cls, txt, title) { var x = document.createElement(tag); if (cls) x.className = cls; if (txt) x.textContent = txt; if (title) x.title = title; return x; }
        function keep(x) { x.onmousedown = function (ev) { if (x.tagName !== 'INPUT') ev.preventDefault(); ev.stopPropagation(); }; x.onpointerdown = function (ev) { ev.stopPropagation(); }; return x; }
        function cmd(c, v) { try { document.execCommand('styleWithCSS', false, true); } catch (x) {} document.execCommand(c, false, v); }
        var saved = null;
        function saveSel() { var sl2 = getSelection(); saved = sl2 && sl2.rangeCount && t.contains(sl2.getRangeAt(0).commonAncestorContainer) ? sl2.getRangeAt(0).cloneRange() : null; }
        function restoreSel() { t.focus(); if (saved) { var sl3 = getSelection(); sl3.removeAllRanges(); sl3.addRange(saved); } }
        function colorize(c) { restoreSel(); cmd('foreColor', c); saveSel(); }
        var r1 = mk('div', 'eal-r');
        r1.appendChild(mk('span', 'eal-l', '選取文字：'));
        [['bold', 'B', '粗體（Ctrl+B）', 'eb'], ['italic', 'I', '斜體（Ctrl+I）', 'ei'], ['underline', 'U', '底線（Ctrl+U）', 'eu']].forEach(function (z) {
          var b = keep(mk('button', z[3], z[1], z[2])); b.type = 'button'; b.onclick = function (ev) { ev.preventDefault(); ev.stopPropagation(); cmd(z[0]); }; r1.appendChild(b);
        });
        r1.appendChild(mk('span', 'eal-l', '　整行：'));
        [['l', '⬅'], ['c', '↔'], ['r', '➡']].forEach(function (z) {
          var b = keep(mk('button', '', z[1], { l: '這幾行靠左', c: '這幾行置中', r: '這幾行靠右' }[z[0]])); b.type = 'button';
          b.onclick = function (ev) { ev.preventDefault(); ev.stopPropagation(); alignLines(t, z[0]); }; r1.appendChild(b);
        });
        /* 直式分數：反白「5/8」或「2又1/3」，按一下變成上下排的分數（整個分數是一個字，按退格鍵就整個刪掉） */
        var frb = keep(mk('button', '', '½ 直式分數', '反白像 5/8 或 2又1/3 的字，按一下變成上下排的分數；唸讀會唸成「八分之五」')); frb.type = 'button'; frb.style.fontSize = '12px'; frb.style.padding = '0 8px';
        frb.onclick = function (ev) {
          ev.preventDefault(); ev.stopPropagation(); saveSel();
          var s0 = saved && !saved.collapsed ? saved.toString().trim() : '';
          if (!s0) { opt.toast && opt.toast('請先反白像 5/8 或 2又1/3 的字，再按「直式分數」'); return; }
          if (!frParse(s0)) { opt.toast && opt.toast('反白的字要像 5/8（分子/分母）或 2又1/3（帶分數）這樣'); return; }
          restoreSel(); cmd('insertHTML', frHtml(s0, '')); saveSel();
        };
        r1.appendChild(frb);
        /* 複製格式／貼上格式：把一段字的樣子（粗斜底線、字色、底色、字型）複製，貼到別段字 */
        function rgbHex(c) { var m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(c || ''); if (!m || (m[4] != null && +m[4] === 0)) return ''; return '#' + [m[1], m[2], m[3]].map(function (x) { return ('0' + (+x).toString(16)).slice(-2); }).join(''); }
        var fcp = keep(mk('button', '', '🖌 複製格式', '複製反白文字（或游標所在文字）的粗斜體、底線、字色、底色、字型')); fcp.type = 'button'; fcp.style.fontSize = '12px'; fcp.style.padding = '0 8px';
        fcp.onclick = function (ev) {
          ev.preventDefault(); ev.stopPropagation(); saveSel(); restoreSel();
          var st = function (n) { try { return !!document.queryCommandState(n); } catch (x) { return false; } }, qv = function (n) { try { return document.queryCommandValue(n); } catch (x) { return ''; } };
          var ff = /wbf-([\w-]+)/.exec(qv('fontName') || '');
          V.fmtClip = { obj: null, run: { b: st('bold'), i: st('italic'), u: st('underline'), c: rgbHex(qv('foreColor')), h: rgbHex(qv('hiliteColor') || qv('backColor')), f: ff ? ff[1] : '' } };
          opt.toast && opt.toast('🖌 已複製格式。選取另一段文字按「貼上格式」，或在文字框按右鍵「貼上格式」');
        };
        var fps = keep(mk('button', '', '🖌 貼上格式', '把剛剛複製的格式套在反白的文字上')); fps.type = 'button'; fps.style.fontSize = '12px'; fps.style.padding = '0 8px';
        fps.onclick = function (ev) {
          ev.preventDefault(); ev.stopPropagation(); var F = V.fmtClip; if (!F) { opt.toast && opt.toast('請先在別的文字上按「🖌 複製格式」'); return; }
          saveSel(); if (!saved || saved.collapsed) { opt.toast && opt.toast('請先用滑鼠反白要套用格式的文字'); return; }
          restoreSel(); var R = F.run || {}, st2 = function (n) { try { return !!document.queryCommandState(n); } catch (x) { return false; } };
          [['bold', R.b], ['italic', R.i], ['underline', R.u]].forEach(function (z) { if (st2(z[0]) !== !!z[1]) cmd(z[0]); });
          cmd('foreColor', R.c || (F.obj && F.obj.col) || hexOf(getComputedStyle(t).color) || '#111111');
          cmd('hiliteColor', R.h || 'transparent'); saveSel();
          function go(ok) { hold = false; restoreSel(); if (ok) { cmd('fontName', R.f ? 'wbf-' + R.f : 'sans-serif'); } saveSel(); }
          if (R.f && opt.ensureFont) { hold = true; opt.ensureFont(R.f, go); } else go(true);
        };
        bar.appendChild(r1);
        var r2 = mk('div', 'eal-r'); r2.appendChild(mk('span', 'eal-l', '字色：'));
        ['#111111', '#555555', '#e53935', '#f08c00', '#f5c400', '#16a34a', '#1e63d6', '#8e44ad', '#ff4fa3', '#8b5a2b', '#ffffff'].forEach(function (c) {
          var b = keep(mk('button', 'eal-dot', '', c)); b.type = 'button'; b.style.background = c; b.onclick = function (ev) { ev.preventDefault(); ev.stopPropagation(); cmd('foreColor', c); }; r2.appendChild(b);
        });
        var ci = keep(mk('input', 'eal-pick', '', '自選顏色')); ci.type = 'color'; ci.value = '#3157d5';
        ci.onmousedown = function (ev) { ev.stopPropagation(); saveSel(); hold = true; };   /* 按下去就要先鎖住編輯狀態，不然游標一離開文字框，工具列就消失、調色盤打不開 */
        ci.onclick = function () { saveSel(); hold = true; };
        ci.onchange = function () { hold = false; colorize(ci.value); };
        window.addEventListener('focus', function fb() { window.removeEventListener('focus', fb); setTimeout(function () { if (hold) { hold = false; restoreSel(); } }, 400); });
        r2.appendChild(ci);
        if (window.EyeDropper) { var eb = keep(mk('button', 'eal-eye', '💧吸色', '吸取畫面上任何地方的顏色，套用到選取的文字')); eb.type = 'button'; eb.onclick = function (ev) { ev.preventDefault(); ev.stopPropagation(); saveSel(); hold = true; new window.EyeDropper().open().then(function (rs) { hold = false; colorize(rs.sRGBHex); }).catch(function () { hold = false; restoreSel(); }); }; r2.appendChild(eb); }
        bar.appendChild(r2);
        var r3 = mk('div', 'eal-r'); r3.appendChild(mk('span', 'eal-l', '底色：'));
        function hilite(c) { restoreSel(); cmd('hiliteColor', c); saveSel(); }
        ['#fff176', '#b9f6ca', '#a5d8ff', '#ffc2d6', '#ffd8a8', '#e0e0e0'].forEach(function (c) {
          var b = keep(mk('button', 'eal-dot', '', '標示底色')); b.type = 'button'; b.style.background = c; b.onclick = function (ev) { ev.preventDefault(); ev.stopPropagation(); cmd('hiliteColor', c); }; r3.appendChild(b);
        });
        var hi = keep(mk('input', 'eal-pick', '', '自選底色')); hi.type = 'color'; hi.value = '#fff176';
        hi.onmousedown = function (ev) { ev.stopPropagation(); saveSel(); hold = true; };
        hi.onclick = function () { saveSel(); hold = true; };
        hi.onchange = function () { hold = false; hilite(hi.value); };
        window.addEventListener('focus', function fb2() { window.removeEventListener('focus', fb2); setTimeout(function () { if (hold) { hold = false; restoreSel(); } }, 400); });
        r3.appendChild(hi);
        var hn = keep(mk('button', '', '✕ 去除底色', '把選取文字的底色拿掉')); hn.type = 'button'; hn.style.fontSize = '12px'; hn.style.padding = '0 8px'; hn.onclick = function (ev) { ev.preventDefault(); ev.stopPropagation(); cmd('hiliteColor', 'transparent'); }; r3.appendChild(hn);
        bar.appendChild(r3);
        var r4 = mk('div', 'eal-r'); r4.appendChild(mk('span', 'eal-l', '字型：'));
        var fpop = null;
        function closeFpop() { if (fpop) { fpop.remove(); fpop = null; } }
        var fbtn = keep(mk('button', '', '選字型 ▾', '選取的文字改用這個字型（每個字型都有範字）')); fbtn.type = 'button'; fbtn.style.fontSize = '12px'; fbtn.style.padding = '0 8px';
        fbtn.onclick = function (ev) {
          ev.preventDefault(); ev.stopPropagation(); if (fpop) return closeFpop();
          saveSel(); if (!saved || saved.collapsed) { opt.toast && opt.toast('請先用滑鼠反白要換字型的文字，再按「選字型」'); return; }
          fpop = mk('div', 'fl-pop'); fpop.onmousedown = function (e2) { e2.preventDefault(); e2.stopPropagation(); }; fpop.onpointerdown = function (e2) { e2.stopPropagation(); };
          if (opt.fontList) opt.fontList(fpop, '', function (fv) {
            function go(ok) { hold = false; if (ok) { restoreSel(); cmd('fontName', fv ? 'wbf-' + fv : 'sans-serif'); opt.toast && opt.toast('已套用字型'); } else restoreSel(); }
            closeFpop(); if (fv && opt.ensureFont) { hold = true; opt.ensureFont(fv, go); } else go(true);
          });
          document.body.appendChild(fpop);
          var br = bar.getBoundingClientRect(), ph = fpop.offsetHeight, top = br.top - ph - 6; if (top < 6) top = br.bottom + 6;
          fpop.style.left = Math.max(6, Math.min(innerWidth - fpop.offsetWidth - 6, br.left)) + 'px'; fpop.style.top = Math.max(6, Math.min(innerHeight - ph - 6, top)) + 'px';
        };
        r4.appendChild(fbtn);
        var fclose = bar.remove.bind(bar); bar.remove = function () { closeFpop(); fclose(); };
        if (opt.uploadFont) {
          var ub = keep(mk('button', '', '⬆ 上傳字型', '上傳字型檔（.ttf .otf .woff .woff2），上傳後就能選')); ub.type = 'button'; ub.style.fontSize = '12px'; ub.style.padding = '0 8px';
          ub.onclick = function (ev) { ev.preventDefault(); ev.stopPropagation(); saveSel(); hold = true; opt.uploadFont(function (f) { hold = false; if (f) { restoreSel(); cmd('fontName', 'wbf-' + f.id); } else restoreSel(); }); };
          r4.appendChild(ub);
        }
        r4.appendChild(fcp); r4.appendChild(fps);
        bar.appendChild(r4);
        t._hold = function () { return hold; };
        /* 保險：調色盤、字型、吸色這類小視窗被關掉卻沒有選顏色時，編輯狀態不會自己解鎖——按 Esc 或點旁邊一定要能結束編輯 */
        var unstick = function (ev) {
          if (editing === null) { bar.remove(); return; }   /* 編輯已經結束但工具條還在（物件被重畫時會這樣）：直接收掉 */
          if (ev.type === 'keydown') { if (ev.key !== 'Escape') return; }
          else if (ev.target && ev.target.closest && (bar.contains(ev.target) || t.contains(ev.target) || ev.target.closest('.fl-pop,.fl-win,.edit-al'))) return;
          hold = false; finishEdit();
        };
        document.addEventListener('keydown', unstick, true); document.addEventListener('pointerdown', unstick, true);
        var fclose2 = bar.remove.bind(bar); bar.remove = function () { document.removeEventListener('keydown', unstick, true); document.removeEventListener('pointerdown', unstick, true); fclose2(); };
        document.body.appendChild(bar); e._bar = bar;
        try { document.execCommand('styleWithCSS', false, true); } catch (x) {}
        var rr = e.getBoundingClientRect(), bw = bar.offsetWidth, bh = bar.offsetHeight; bar.style.left = Math.max(6, Math.min(innerWidth - bw - 6, rr.left)) + 'px'; bar.style.top = (rr.top - bh - 8 < 6 ? Math.min(innerHeight - bh - 6, rr.bottom + 8) : rr.top - bh - 8) + 'px';
      }
      t.focus();
      var r = document.createRange(); r.selectNodeContents(tail); r.collapse(false); var sl = getSelection(); sl.removeAllRanges(); sl.addRange(r);
      t.onblur = function () { if (t._hold && t._hold()) return; finishEdit(); };
      t.onpaste = function (ev) { var tx = (ev.clipboardData || window.clipboardData).getData('text/plain'); ev.preventDefault(); document.execCommand('insertText', false, tx); };
      t.onkeydown = function (k) { if (k.key === 'Escape') t.blur(); k.stopPropagation(); };
    };
    function alignLines(t, a) {
      var w = t.querySelector('.lns'); if (!w) return;
      var sl = getSelection(), rg = sl && sl.rangeCount ? sl.getRangeAt(0) : null, inside = rg && w.contains(rg.commonAncestorContainer);
      Array.prototype.forEach.call(w.childNodes, function (c) {
        if (c.nodeType !== 1) return;
        if (!inside || rg.intersectsNode(c)) { c.dataset.al = a; c.style.textAlign = ALM[a]; }
      });
    }
    var colorCtx = null;
    function hexOf(c) { try { colorCtx = colorCtx || document.createElement('canvas').getContext('2d'); colorCtx.fillStyle = '#000000'; colorCtx.fillStyle = c; var v = colorCtx.fillStyle; return /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : ''; } catch (x) { return ''; } }
    /* 把編輯中的畫面讀回「每一段、每一小段文字的樣式」 */
    function readRich(w) {
      var paras = [], cur = null, brk = false;
      function start(al) { cur = { runs: [], al: al || '' }; paras.push(cur); brk = false; }
      function push(text, st) {
        if (!text) return; if (brk || !cur) start(cur ? cur.al : '');
        var l = cur.runs[cur.runs.length - 1];
        if (l && !l.fr && !st.fr && !!l.b === !!st.b && !!l.i === !!st.i && !!l.u === !!st.u && (l.c || '') === (st.c || '') && (l.h || '') === (st.h || '') && (l.f || '') === (st.f || '')) l.t += text;
        else { var r = { t: text }; if (st.b) r.b = 1; if (st.i) r.i = 1; if (st.u) r.u = 1; if (st.c) r.c = st.c; if (st.h) r.h = st.h; if (st.f) r.f = st.f; if (st.fr) r.fr = 1; cur.runs.push(r); }
      }
      function styleOf(n, st) {
        var q = { b: st.b, i: st.i, u: st.u, c: st.c, h: st.h, f: st.f }, tg = n.tagName;
        if (tg === 'B' || tg === 'STRONG') q.b = 1; if (tg === 'I' || tg === 'EM') q.i = 1; if (tg === 'U') q.u = 1;
        if (tg === 'FONT' && n.getAttribute('color')) q.c = hexOf(n.getAttribute('color'));
        var cs = n.style; if (cs) {
          if (cs.fontWeight) q.b = (cs.fontWeight === 'bold' || +cs.fontWeight >= 600) ? 1 : 0;
          if (cs.fontStyle) q.i = cs.fontStyle === 'italic' ? 1 : 0;
          var td = cs.textDecorationLine || cs.textDecoration || ''; if (td) q.u = td.indexOf('underline') >= 0 ? 1 : 0;
          if (cs.color) q.c = hexOf(cs.color);
          if (cs.backgroundColor) q.h = hexOf(cs.backgroundColor);
          if (cs.fontFamily) { var fm = /wbf-(fn[A-Za-z0-9_]+)/.exec(cs.fontFamily); q.f = fm ? fm[1] : ''; }
        }
        return q;
      }
      function walk(n, st) {
        Array.prototype.forEach.call(n.childNodes, function (c) {
          if (c.nodeType === 3) { c.textContent.split('\n').forEach(function (part, k) { if (k > 0) brk = true; push(part, st); }); }
          else if (c.nodeType === 1) {
            if (c.classList && c.classList.contains('wbfr')) { var fq = styleOf(c, st); fq.fr = 1; push(c.getAttribute('data-fr') || c.textContent, fq); }
            else if (c.tagName === 'BR') { if (c.nextSibling) brk = true; }
            else if (c.tagName === 'DIV' || c.tagName === 'P') { if (cur && cur.runs.length) brk = true; walk(c, styleOf(c, st)); brk = true; }
            else walk(c, styleOf(c, st));
          }
        });
      }
      Array.prototype.forEach.call(w.childNodes, function (c) {
        start(c.nodeType === 1 && c.dataset ? c.dataset.al : '');
        if (c.nodeType === 3) push(c.textContent, {});
        else if (c.nodeType === 1) walk(c, styleOf(c, {}));
      });
      return paras;
    }
    function finishEdit() {
      if (!editing) { [].slice.call(document.querySelectorAll('.edit-al')).forEach(function (b0) { b0.remove(); }); return; }
      var id = editing; editing = null;
      [].slice.call(document.querySelectorAll('.edit-al')).forEach(function (b0) { b0.remove(); });
      var e = els[id], o = find(id); if (!e || !o) return;
      var t = o.k === 'g' ? e.lastChild : e.firstChild; t.contentEditable = 'false'; e.classList.remove('editing'); t.onblur = null;
      if (e._bar) { e._bar.remove(); e._bar = null; }
      [].slice.call(document.querySelectorAll('.edit-al')).forEach(function (b0) { b0.remove(); });   /* 保險：不管工具條掛在哪個舊畫面上，一律收掉 */
      var w = o.v ? null : t.querySelector('.lns'), txt, als = null, rt = null;
      if (w) {
        var rd = readRich(w);
        while (rd.length > 1 && !rd[rd.length - 1].runs.length) rd.pop();
        txt = rd.map(function (q) { return q.runs.map(function (r) { return r.t; }).join(''); }).join('\n');
        var as = rd.map(function (q) { return q.al; }); if (as.some(function (x) { return x; })) als = as;
        if (rd.some(function (q) { return q.runs.some(function (r) { return r.b || r.i || r.u || r.c || r.h || r.f || r.fr; }); })) rt = rd.map(function (q) { return q.runs; });
      } else txt = t.innerText.replace(/\n$/, '');
      t._h = null;
      var alsOld = JSON.stringify(o.als || null), alsNew = JSON.stringify(als), rtOld = JSON.stringify(o.rt || null), rtNew = JSON.stringify(rt);
      if (txt !== (o.txt || '') || alsOld !== alsNew || rtOld !== rtNew) change(o, { txt: txt, als: als, rt: rt }, true); else dirty = true;
    }
    V.finishEdit = finishEdit;
    /* YouTube 影片控制 */
    V.vt = {};
    function frameOf(id) { var e = els[id]; return e && e.querySelector('iframe'); }
    var vpend = {}, vready = {};
    V.video = function (id, cmd, at) {
      if (cmd === 'play' && els[id] && !els[id]._tplay) { els[id]._tplay = true; dirty = true; }
      var f = frameOf(id);
      if (!f || !vready[id]) { vpend[id] = { cmd: cmd, at: at, ts: Date.now() }; if (!f) dirty = true; return; }
      function post(func, args) { try { f.contentWindow.postMessage(JSON.stringify({ event: 'command', func: func, args: args || [] }), '*'); } catch (x) {} }
      if (at != null) post('seekTo', [at, true]);
      if (cmd === 'play') { post('playVideo'); } else if (cmd === 'pause') post('pauseVideo');
    };
    window.addEventListener('message', function (ev) {
      if (!/youtube/.test(ev.origin)) return;
      var d; try { d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data; } catch (x) { return; }
      if (!d || (!d.info && d.event !== 'onReady')) return;
      for (var id in els) {
        var f = els[id].querySelector('iframe');
        if (f && f.contentWindow === ev.source) {
          if (!vready[id]) {
            vready[id] = 1;
            var pd = vpend[id]; delete vpend[id];
            if (pd) { var at = pd.at; if (pd.cmd === 'play' && at != null) at += (Date.now() - pd.ts) / 1000; V.video(id, pd.cmd, at); }
          }
          if (!d.info) break;
          var st = V.vt[id] || (V.vt[id] = {}), now2 = Date.now();
          if (d.info.currentTime != null) {
            var exp = st.t == null ? null : st.s === 1 ? st.t + (now2 - (st.at || now2)) / 1000 : st.t;
            var ps = d.info.playerState == null ? st.s : d.info.playerState;
            if (opt.onVideo && exp != null && Math.abs(d.info.currentTime - exp) > 2 && (ps === 1 || ps === 2) && ps === st.s) opt.onVideo(id, ps === 1 ? 'play' : 'pause', d.info.currentTime);
            st.t = d.info.currentTime; st.at = now2;
          }
          if (d.info.playerState != null && d.info.playerState !== st.s) {
            var prev = st.s; st.s = d.info.playerState;
            if (opt.onVideo && !st.mute && (st.s === 1 || (st.s === 2 && prev === 1))) opt.onVideo(id, st.s === 1 ? 'play' : 'pause', st.t || 0);
          }
          break;
        }
      }
    });

    function pos(e) { var r = top.getBoundingClientRect(), s = S_(); return [Math.round((e.clientX - r.left) / s + V.vp.x), Math.round((e.clientY - r.top) / s + V.vp.y)]; }
    V.redoH = {};
    function redoS() { return V.redoH[V.bid] || (V.redoH[V.bid] = []); }
    function hist() { return V.hist[V.bid] || (V.hist[V.bid] = []); }
    function commit(add, rem) {
      if (!add.length && !rem.length) return;
      hist().push({ add: add, rem: rem }); if (hist().length > 80) hist().shift();
      V.redoH[V.bid] = [];
      opt.onOp && opt.onOp(V.bid, { del: rem.map(function (o) { return o.id; }), add: add });
    }
    var lastLive = 0, pid = null;
    top.addEventListener('pointerdown', function (e) {
      if (!V.editable || pid != null) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pid = e.pointerId; top.setPointerCapture(pid); e.preventDefault();
      var p = pos(e);
      if (V.tool.mode === 'pen') {
        var pt = V.tool.pen || '', bw = V.tool.width;
        mine = { id: uid(), k: 's', by: opt.me, c: V.tool.color, w: pt === 'hl' ? bw * 3 + 6 : pt === 'mk' ? bw * 2 + 2 : pt === 'lz' ? Math.max(4, bw) : bw, p: p };
        if (pt) mine.t = pt;
      } else if (V.tool.mode === 'erase') {
        erasing = { r: V.tool.eraser || 18, orig: {}, made: {}, removed: [], cx: p[0], cy: p[1] };
        eraseAt(p[0], p[1]);
      } else if (V.tool.mode === 'shape') {
        shaping = { p: p, o: null };
      } else if (V.tool.mode === 'zoom') {
        zooming = { p: p, b: null };
      } else if (V.tool.mode === 'lasso') {
        V.setMulti(null); lasso = [p[0], p[1]];
      }
    });
    function inPoly(x, y, P) {
      var c = false; for (var i = 0, j = P.length - 2; i < P.length; j = i, i += 2) { var xi = P[i], yi = P[i + 1], xj = P[j], yj = P[j + 1]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; }
      return c;
    }
    function shapeFrom(a, b) {
      var T = V.tool.shape || {}, sh = T.shape || 'rect';
      if (V.bg && (sh === 'line' || sh === 'arrow' || sh === 'arc')) { var gz = V.gz; a = [Math.round(a[0] / gz) * gz, Math.round(a[1] / gz) * gz]; b = [Math.round(b[0] / gz) * gz, Math.round(b[1] / gz) * gz]; }
      var dx = b[0] - a[0], dy = b[1] - a[1];
      if (sh === 'square' || sh === 'circle' || (sh === 'poly' && T.even !== false)) { var m = Math.max(Math.abs(dx), Math.abs(dy)); dx = (dx < 0 ? -1 : 1) * m; dy = (dy < 0 ? -1 : 1) * m; }
      var x = Math.min(a[0], a[0] + dx), y = Math.min(a[1], a[1] + dy), w = Math.abs(dx), h = Math.abs(dy);
      var o = { id: uid(), k: 'g', by: opt.me, shape: sh, x: x, y: y, w: Math.max(1, w), h: Math.max(1, h), r: 0, fx: false, sc: T.sc || '#111111', sw: T.sw || 3, fill: !!T.fill, fc: T.fc || '#ffd6e0', op: T.op == null ? 1 : T.op };
      if (sh === 'poly') o.n = T.n || 5;
      if (sh === 'grid') { o.rows = T.rows || 3; o.cols = T.cols || 3; }
      if (sh === 'line' || sh === 'arrow') o.dir = dx * dy >= 0 ? 1 : -1;
      if (sh === 'arc') { o.jl = dx < 0; o.fill = false; if (V.bg) o.jv = 1 / V.gz; }
      return o;
    }
    function eraseAt(x, y) {
      var E = erasing, changed = false;
      for (var i = V.objs.length - 1; i >= 0; i--) {
        var o = V.objs[i]; if (o.k !== 's' || !(opt.canErase ? opt.canErase(o) : true)) continue;
        var res = eraseStroke(o, x, y, E.r); if (!res) continue;
        changed = true;
        V.objs.splice(i, 1);
        if (E.made[o.id]) delete E.made[o.id]; else E.removed.push(o);
        res.forEach(function (f) { E.made[f.id] = f; V.objs.splice(i, 0, f); });
      }
      if (changed) dirty = true;
    }
    top.addEventListener('pointermove', function (e) {
      if (e.pointerId !== pid) { if (erasing == null && V.editable && V.tool.mode === 'erase') {} return; }
      var evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e]; if (!evs.length) evs = [e];
      evs.forEach(function (ev) {
        var p = pos(ev);
        if (lasso) { var ln = lasso.length; if (Math.abs(lasso[ln - 2] - p[0]) + Math.abs(lasso[ln - 1] - p[1]) >= 3) lasso.push(p[0], p[1]); }
        else if (shaping) { shaping.o = shapeFrom(shaping.p, p); }
        else if (zooming) { zooming.b = [Math.min(zooming.p[0], p[0]), Math.min(zooming.p[1], p[1]), Math.abs(p[0] - zooming.p[0]), Math.abs(p[1] - zooming.p[1])]; }
        else if (mine) { var n = mine.p.length; if (Math.abs(mine.p[n - 2] - p[0]) + Math.abs(mine.p[n - 1] - p[1]) >= 2) mine.p.push(p[0], p[1]); }
        else if (erasing) {
          var px = erasing.cx, py = erasing.cy, d = Math.hypot(p[0] - px, p[1] - py), st = Math.max(1, Math.ceil(d / (erasing.r / 2)));
          for (var j = 1; j <= st; j++) eraseAt(px + (p[0] - px) * j / st, py + (p[1] - py) * j / st);
          erasing.cx = p[0]; erasing.cy = p[1];
        }
      });
      if (mine && Date.now() - lastLive > 90) { lastLive = Date.now(); opt.onLive && opt.onLive(V.bid, mine); }
    });
    function end(e) {
      if (e.pointerId !== pid) return; pid = null;
      if (lasso) {
        var poly = lasso; lasso = null; dirty = true;
        if (poly.length < 6) return;
        V.setMulti(lassoPick(poly));
        return;
      }
      if (shaping) {
        var so = shaping.o; shaping = null;
        if (so && (so.w > 6 || so.h > 6)) { V.objs.push(so); dirty = true; commit([so], []); }
        return;
      }
      if (zooming) {
        var zb = zooming.b, zp = zooming.p; zooming = null; var nv;
        if (zb && zb[2] > 20 && zb[3] > 20) { var z = Math.min(W / zb[2], H / zb[3]); z = Math.min(8, V.vp.z > 0 ? z : 1); nv = { z: z, x: zb[0] + zb[2] / 2 - W / z / 2, y: zb[1] + zb[3] / 2 - H / z / 2 }; }
        else { var z2 = Math.min(8, V.vp.z * 2); nv = { z: z2, x: zp[0] - W / z2 / 2, y: zp[1] - H / z2 / 2 }; }
        V.setViewport(nv); opt.onViewport && opt.onViewport(V.vp);
        return;
      }
      if (mine && mine.t === 'lz') {
        var lo = mine; mine = null; lives[lo.id] = { o: lo, t: Date.now() };
        opt.onLive && opt.onLive(V.bid, lo);
      } else if (mine) {
        var o = mine; mine = null; o.p = densify(o.p, 5);
        var xs = o.p.filter(function (v, i) { return i % 2 === 0; }), ys = o.p.filter(function (v, i) { return i % 2 === 1; });
        if (Math.max.apply(null, xs) - Math.min.apply(null, xs) < 10 && Math.max.apply(null, ys) - Math.min.apply(null, ys) < 10) taps.push({ id: o.id, t: Date.now() });
        V.objs.push(o); dirty = true; commit([o], []);
      } else if (erasing) {
        var E = erasing; erasing = null;
        var add = Object.keys(E.made).map(function (k) { return E.made[k]; });
        commit(add, E.removed);
      }
    }
    top.addEventListener('pointerup', end); top.addEventListener('pointercancel', end);
    top.addEventListener('touchstart', function (e) { if (V.editable) e.preventDefault(); }, { passive: false });

    V.load = function (bid, objs) { finishEdit(); V.sel = null; V.multi = null; lasso = null; gdrag = null; dragStart = null; opt.onMulti && opt.onMulti(0); if (opt.onSelect) opt.onSelect(null); V.bid = bid; V.objs = objs; lives = {}; mine = null; erasing = null; shaping = null; zooming = null; dirty = true; };
    V.find = find;
    V.apply = function (bid, op) { if (bid !== V.bid) return; applyOp(V.objs, op); (op.add || []).forEach(function (o) { delete lives[o.id]; }); dirty = true; if (opt.canEdit) cancelDragIfDenied(); };
    V.live = function (bid, o) { if (bid !== V.bid) return; lives[o.id] = { o: o, t: Date.now() }; };
    V.clearLives = function () { lives = {}; };
    V.undo = function () {
      var h = hist(), e;
      while ((e = h.pop())) {
        if (e.ord) { applyOrd(V.objs, e.ord.a); dirty = true; opt.onOp && opt.onOp(V.bid, { ord: e.ord.a }); redoS().push(e); return true; }
        var ids = {}; V.objs.forEach(function (o) { ids[o.id] = 1; });
        var del = e.add.filter(function (o) { return ids[o.id]; });
        if (!del.length && !e.rem.length) continue;
        applyOp(V.objs, { del: del.map(function (o) { return o.id; }), add: e.rem }); dirty = true;
        opt.onOp && opt.onOp(V.bid, { del: del.map(function (o) { return o.id; }), add: e.rem });
        redoS().push({ add: del, rem: e.rem });
        return true;
      }
      return false;
    };
    /* 下一步：把剛剛「上一步」復原的動作重做回來 */
    V.redo = function () {
      var rs = redoS(), e;
      while ((e = rs.pop())) {
        if (e.ord) { applyOrd(V.objs, e.ord.b); dirty = true; opt.onOp && opt.onOp(V.bid, { ord: e.ord.b }); hist().push(e); return true; }
        var ids = {}; V.objs.forEach(function (o) { ids[o.id] = 1; });
        var del = e.rem.filter(function (o) { return ids[o.id]; });
        if (!del.length && !e.add.length) continue;
        applyOp(V.objs, { del: del.map(function (o) { return o.id; }), add: e.add }); dirty = true;
        opt.onOp && opt.onOp(V.bid, { del: del.map(function (o) { return o.id; }), add: e.add });
        hist().push({ add: e.add, rem: e.rem });
        return true;
      }
      return false;
    };
    V.canRedo = function () { return redoS().length > 0; };
    /* 圖層：mode = front 置頂／back 置底／up 上移一層／down 下移一層；ids 可以是多個物件 */
    V.layerIds = function () { return V.objs.filter(function (o) { return o.k !== 's'; }).map(function (o) { return o.id; }); };
    V.reorder = function (ids, mode) {
      var old = V.layerIds(), sel = {}; ids.forEach(function (i) { sel[i] = 1; });
      var picked = old.filter(function (i) { return sel[i]; }); if (!picked.length) return false;
      var cur = old.slice(), n;
      if (mode === 'front') cur = old.filter(function (i) { return !sel[i]; }).concat(picked);
      else if (mode === 'back') cur = picked.concat(old.filter(function (i) { return !sel[i]; }));
      else if (mode === 'up') { for (n = cur.length - 2; n >= 0; n--) if (sel[cur[n]] && !sel[cur[n + 1]]) { var t = cur[n]; cur[n] = cur[n + 1]; cur[n + 1] = t; } }
      else if (mode === 'down') { for (n = 1; n < cur.length; n++) if (sel[cur[n]] && !sel[cur[n - 1]]) { var t2 = cur[n]; cur[n] = cur[n - 1]; cur[n - 1] = t2; } }
      if (cur.join() === old.join()) return false;
      applyOrd(V.objs, cur); dirty = true;
      hist().push({ ord: { a: old, b: cur } }); if (hist().length > 80) hist().shift(); V.redoH[V.bid] = [];
      opt.onOp && opt.onOp(V.bid, { ord: cur });
      return true;
    };
    V.canUndo = function () { return hist().length > 0; };
    /* 全消除：老師清全部筆劃；學生只清自己的 */
    V.clear = function (all) {
      var rem = V.objs.filter(function (o) { return o.k === 's' && (all || o.by === opt.me); });
      if (!rem.length) return false;
      applyOp(V.objs, { del: rem.map(function (o) { return o.id; }) }); dirty = true; commit([], rem); return true;
    };
    V.clearAll = function () {
      var rem = V.objs.slice(); if (!rem.length) return false;
      select(null); applyOp(V.objs, { del: rem.map(function (o) { return o.id; }) }); dirty = true; commit([], rem); return true;
    };
    /* 權限被收回時：馬上中斷正在進行的拖動（手指還按著也一樣），並請外面重新同步 */
    function dragAllowed() {
      var ids = dragStart ? [dragStart.o.id] : gdrag ? Object.keys(gdrag.origs) : [];
      return ids.every(function (id) { var q = find(id); return q && (!opt.canEdit || opt.canEdit(q)); });
    }
    function cancelDragIfDenied() {
      if (!(dragStart || gdrag)) return;
      if (V.editable && dragAllowed()) return;
      if (dragStart && dragStart.cs) applyOp(V.objs, { del: [dragStart.o.id] });
      dragStart = null; gdrag = null; dirty = true; if (V.sel) select(null); if (V.multi) V.setMulti(null);
      opt.onDragCancel && opt.onDragCancel();
    }
    V.setEditable = function (b) {
      V.editable = b; cancelDragIfDenied(); var m = V.tool.mode, draw = b && (m === 'pen' || m === 'erase' || m === 'shape' || m === 'zoom' || m === 'lasso');
      top.style.pointerEvents = draw ? 'auto' : 'none';
      top.style.cursor = m === 'erase' ? 'cell' : m === 'zoom' ? 'zoom-in' : 'crosshair'; top.style.touchAction = draw ? 'none' : 'auto';
      stage.classList.toggle('selecting', b && m === 'select' && !V.locked);
      stage.classList.toggle('own-select', b && m === 'select' && !!opt.canEdit);
      stage.style.touchAction = b && m === 'select' ? 'none' : '';
      if (m !== 'select') { finishEdit(); if (V.sel) select(null); }
      if (m !== 'lasso' && m !== 'select' && V.multi) V.setMulti(null);
      dirty = true;
    };
    V.setLocked = function (b) { V.locked = b; if (b) select(null); V.setEditable(V.editable); };
    V.setTool = function (t) { for (var k in t) V.tool[k] = t[k]; V.setEditable(V.editable); };
    V.refit = fit;
    fit();
    return V;
  }
  return { frParse: frParse, frSay: frSay, lineJoints: function (o, objs) { return isLine(o) ? lineJoints(o, objs) : []; }, pvtGeo: pvtGeo, pvtKids: pvtKids, pvtVal: pvtVal, pvtPl: pvtPl, ncSplit: ncSplit, ncCol: ncCol, ncTxt: ncTxt, tfKids: tfKids, b10Box: b10Box, b10Val: b10Val, b10Dims: b10Dims, B10_COL: B10_COL, B10_DX: B10_DX, B10_DY: B10_DY, pvcDigits: pvcDigits, clockSec: clockSec, frColor: frColor, ensureFont: ensureFont, reloadVideo: function (id) { var e = null; document.querySelectorAll('.wb-obj').forEach(function (x) { if (x.dataset.id === id) e = x; }); if (e && e._vload) e._vload(); }, ffam: ffam, W: W, H: H, uid: uid, clone: clone, render: render, imgEl: imgEl, applyOp: applyOp, view: view, imgs: imgs, setImg: setImg, missingImgs: missingImgs, onImg: function (f) { imgWait.push(f); }, linkify: linkify, shapeSvg: shapeSvg };
})();
