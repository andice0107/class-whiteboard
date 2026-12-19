/* Andice的共用畫板・老師端：老師這台是總管，保存所有頁面、小組畫板與學生名單 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var HAS_TTS = !!(window.speechSynthesis && window.SpeechSynthesisUtterance);
  var TTS = { pron: [], marks: { mode: 'skip', off: {}, items: [] }, on: false, rate: 1, voice: '', dir: 'h', q: [], i: 0, st: 'idle', gen: 0 };
  try { var tt0 = JSON.parse(localStorage.getItem('wb-tts') || 'null'); if (tt0) { TTS.rate = Math.max(0.5, Math.min(1.6, +tt0.rate || 1)); TTS.voice = tt0.voice || ''; TTS.dir = tt0.dir === 'v' ? 'v' : 'h'; TTS.sym = !!tt0.sym; }
  try { var pr0 = JSON.parse(localStorage.getItem('wb-pron') || '[]'); if (Array.isArray(pr0)) TTS.pron = pr0.filter(function (r) { return r && r[0]; }).map(function (r) { return [String(r[0]), String(r[1] == null ? '' : r[1])]; }); } catch (e) {} } catch (e) {}
  try { var mk0 = JSON.parse(localStorage.getItem('wb-tts-marks') || 'null'); if (mk0) marksSet(mk0); } catch (e) {}
  function marksSet(m) {
    var o = { mode: m && m.mode === 'say' ? 'say' : 'skip', off: {}, items: [] };
    if (m && m.off) Object.keys(m.off).forEach(function (k) { if (m.off[k]) o.off[k] = 1; });
    if (m && Array.isArray(m.items)) m.items.forEach(function (r) { if (r && r[0] && !o.items.some(function (x) { return x[0] === String(r[0]); })) o.items.push([String(r[0]), r[1] === 'say' ? 'say' : 'skip']); });
    TTS.marks = o;
  }
  var COLORS = ['#111111', '#e53935', '#1e63d6', '#16a34a', '#f08c00', '#8e44ad', '#ff4fa3', '#ffffff'];
  var PALETTE = ['#111111', '#555555', '#e53935', '#f08c00', '#f5c400', '#16a34a', '#1e63d6', '#8e44ad', '#ff4fa3', '#8b5a2b', '#ffffff',
    '#ffd6e0', '#ffe5c2', '#fff3a6', '#d9f5d0', '#cfe8ff', '#e6d9ff', '#ffcccc', '#c8f0ec'];
  var NOTE_COLORS = [['#fff3a6', '黃'], ['#ffd6e5', '粉紅'], ['#cfe8ff', '藍'], ['#d4f5d0', '綠'], ['#e6d9ff', '紫'], ['#ffe0c2', '橙']];
  var WIDTHS = [3, 6, 12];
  var PENS = [['', '✏️', '原子筆'], ['hl', '🖍️', '螢光筆'], ['mk', '🖊️', '麥克筆'], ['lz', '🔴', '雷射筆']];
  var S, net, tv = { kind: 'page' }, online = {}, lastSent = {};

  function fresh(keep) {
    var p = { id: WB.uid(), objs: [], bg: '' };
    return {
      v: 2, code: WBNet.code(),
      pages: keep && S ? S.pages : [p], cur: keep && S ? S.cur : p.id,
      mode: 'present', cast: null, assignAll: null,
      groups: {}, students: {}, penAll: true, noteAll: false, wallShow: false, show: {},
      lock: keep && S ? S.lock : false, workMins: keep && S ? S.workMins : 3, workEnd: null, zoom: null,
      pagesOpen: false, projName: keep && S ? S.projName : ''
    };
  }

  /* ---------- 儲存：全部存在這台裝置的 IndexedDB（容量大，頁數不設上限） ---------- */
  var idb = null;
  function idbOpen(cb) {
    if (idb) return cb(idb);
    try {
      var r = indexedDB.open('wb-imgs', 3);
      r.onupgradeneeded = function () { var db = r.result; if (!db.objectStoreNames.contains('i')) db.createObjectStore('i'); if (!db.objectStoreNames.contains('s')) db.createObjectStore('s'); if (!db.objectStoreNames.contains('v')) db.createObjectStore('v'); };
      r.onsuccess = function () { idb = r.result; cb(idb); }; r.onerror = function () { cb(null); };
    } catch (e) { cb(null); }
  }
  var idbWarnAt = 0;
  function idbFail() { if (Date.now() - idbWarnAt < 120000) return; idbWarnAt = Date.now(); toast('⚠ 這台電腦無法自動儲存目前的畫板（空間不足或瀏覽器限制），請先按「專案」存成專案檔或存到雲端', false, true, true); }
  function idbPut(store, k, v) { idbOpen(function (db) { if (!db) return idbFail(); try { var tx = db.transaction(store, 'readwrite'); tx.objectStore(store).put(v, k); tx.onerror = tx.onabort = idbFail; } catch (e) { idbFail(); } }); }
  function idbGet(store, k, cb) { idbOpen(function (db) { if (!db) return cb(null); try { var q = db.transaction(store).objectStore(store).get(k); q.onsuccess = function () { cb(q.result); }; q.onerror = function () { cb(null); }; } catch (e) { cb(null); } }); }
  function idbLoadImgs(cb) {
    idbOpen(function (db) {
      if (!db) return cb();
      var rq = db.transaction('i').objectStore('i').openCursor();
      rq.onsuccess = function () { var c = rq.result; if (c) { WB.imgs[c.key] = c.value; c.continue(); } else cb(); };
      rq.onerror = function () { cb(); };
    });
  }
  var saveT = null;
  function logOp(bid, op) {
    var where = bid && bid.slice(0, 2) === 'P:' ? '第 ' + pageNo(bid.slice(2)) + ' 頁：' : '共作：' + gname(bid.slice(2)) + '：';
    function nm(o) { return o.k === 's' ? '筆劃' : (KIND[o.k] || '物件').replace(/^\S+\s/, ''); }
    if (op.ord) return note('課程', where + '調整圖層順序');
    var old = objsOf(bid) || [], dels = (op.del || []).map(function (id) { return old.filter(function (o) { return o.id === id; })[0]; }).filter(Boolean), adds = op.add || [];
    var delIds = (op.del || []), addIds = adds.map(function (o) { return o.id; });
    var modify = adds.length && delIds.length && adds.every(function (o) { return delIds.indexOf(o.id) >= 0; });
    if (modify) return note('課程', where + (adds[0].k === 's' ? '修改筆劃' : '修改／移動' + nm(adds[0]) + (adds.length > 1 ? '等 ' + adds.length + ' 個物件' : '')));
    if (adds.length && !dels.length) return note('課程', where + '新增' + nm(adds[0]) + (adds.length > 1 ? '等 ' + adds.length + ' 個' : ''));
    if (dels.length && !adds.length) return note('課程', where + '刪除' + nm(dels[0]) + (dels.length > 1 ? '等 ' + dels.length + ' 個' : ''));
    if (adds.length || dels.length) note('課程', where + '修改物件（新增 ' + adds.length + '、刪除 ' + dels.length + '）');
  }
  function save() { autoCloud(); if (saveT) return; saveT = setTimeout(function () { saveT = null; idbPut('s', 'S', JSON.stringify(S)); }, 600); }
  /* 存過雲端專案後：有修改就自動同步（停手 6 秒後送出，內容沒變就不送） */
  var autoT = null, autoLast = null, autoBusy = false, autoMsgAt = 0;
  function autoSig() { try { return JSON.stringify(projectData()); } catch (e) { return null; } }
  function autoCloud() {
    if (autoT) clearTimeout(autoT);
    if (!S || !S.myPid || typeof fbUser === 'undefined' || !fbUser) return;
    autoT = setTimeout(function () {
      autoT = null; if (!S || !S.myPid || !fbUser) return;
      if (autoBusy) return autoCloud();
      var str = autoSig(); if (str == null || str === autoLast) return;
      var pid = S.myPid, nm = S.projName, n = S.pages.length; autoBusy = true;
      cloud.set('wb-proj-' + pid + '.json', JSON.parse(str)).then(function () {
        return listPatch(function (l) { var oc = l[pid] && l[pid].cat; l[pid] = { name: nm || '未命名', at: Date.now(), n: n }; if (oc) l[pid].cat = oc; });
      }).then(function () { autoLast = str; autoBusy = false; toast('☁️ 已自動存到雲端專案「' + (nm || '未命名') + '」', true); })
        .catch(function (e) { autoBusy = false; var nl = e && e.message === 'need-login', big = Date.now() - autoMsgAt > 120000; if (big) autoMsgAt = Date.now();
          if (nl) toast('⚠ Google 雲端連線過期了，專案沒有自動存到雲端', !big, true, true, '🔑 重新連線 Google', function () { drvLogin(false); });
          else toast('⚠ 自動存到雲端失敗（網路問題，之後會再試）', !big, true, true); autoCloud(); });
    }, 6000);
  }

  /* ---------- 通知記錄（系統／課程）：從這次登入開始記，重新登入就重記 ---------- */
  var NOTES = []; try { NOTES = JSON.parse(sessionStorage.getItem('wb-notes') || '[]') || []; } catch (e) { NOTES = []; }
  var notesT = null;
  var netT = null, netWarned = false, netWasUp = false;
  function note(type, msg, flash) {
    var now = Date.now(), last = NOTES[NOTES.length - 1];
    if (last && last.m === msg && last.ty === type && now - last.at < 15000) { last.n = (last.n || 1) + 1; last.at = now; }
    else NOTES.push({ at: now, ty: type, m: msg, n: 1 });
    if (flash) NOTES[NOTES.length - 1].f = 1;
    if (NOTES.length > 400) NOTES.splice(0, NOTES.length - 400);
    notesDot();
    if (!notesT) notesT = setTimeout(function () { notesT = null; try { sessionStorage.setItem('wb-notes', JSON.stringify(NOTES)); } catch (e) {} }, 1000);
  }
  var notesSeen = 0; try { notesSeen = +sessionStorage.getItem('wb-notes-seen') || 0; } catch (e) {}
  function notesDot() {
    var b = $('b-proj'); if (!b) return; var un = NOTES.some(function (n) { return n.f && n.at > notesSeen; }), d = b.querySelector('.note-dot');
    if (un && !d) { d = document.createElement('span'); d.className = 'note-dot'; d.title = '有新通知，按「專案」查看'; b.appendChild(d); } else if (!un && d) d.remove();
  }
  function notesSee() { notesSeen = Date.now(); try { sessionStorage.setItem('wb-notes-seen', notesSeen); } catch (e) {} notesDot(); }
  function notesReset() { NOTES = []; try { sessionStorage.removeItem('wb-notes'); } catch (e) {} }
  /* quiet=true：只記錄，不在畫面上跳出來 */
  /* flash：橘點要不要閃。預設只有「系統」且不是 quiet 的才閃；學生狀態另外指定 */
  /* 重要通知：停在畫面上方，要自己按 ✕（或 40 秒後）才消失，免得上課沒看到 */
  function alertCard(msg, label, fn) {
    var bx = $('alert-box'); if (!bx) { bx = document.createElement('div'); bx.id = 'alert-box'; bx.className = 'alert-box'; document.body.appendChild(bx); }
    var ex = bx.querySelectorAll('.alert-card'); for (var i = 0; i < ex.length; i++) if (ex[i].dataset.m === msg) { ex[i].remove(); }
    var c = document.createElement('div'); c.className = 'alert-card'; c.dataset.m = msg;
    var s = document.createElement('span'); s.className = 'alert-m'; s.textContent = msg; c.appendChild(s);
    if (label) { var b1 = document.createElement('button'); b1.className = 'btn sm primary'; b1.textContent = label; b1.onclick = function () { c.remove(); fn(); }; c.appendChild(b1); }
    var b2 = document.createElement('button'); b2.className = 'btn sm'; b2.textContent = '✕'; b2.title = '知道了'; b2.onclick = function () { c.remove(); }; c.appendChild(b2);
    bx.appendChild(c); while (bx.children.length > 3) bx.firstChild.remove();
    setTimeout(function () { if (c.parentNode) c.remove(); }, 40000);
  }
  function toast(t, quiet, flash, sticky, label, fn) {
    var sys = /雲端|專案|存|Google|登入|失敗|連線|網路|⚠️|錯誤|金鑰|下載|連不到/.test(t);
    note(sys ? '系統' : '課程', String(t).replace(/^[^\u4e00-\u9fffA-Za-z0-9「（(]+/, ''), flash != null ? flash : (sys && !quiet));
    if (quiet) return;
    if (sticky) return alertCard(String(t), label, fn);
    var x = $('toast'); x.textContent = t; x.classList.add('on'); clearTimeout(x._t); x._t = setTimeout(function () { x.classList.remove('on'); }, 2800); }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function btn(cls, html, fn) { var b = el('button', cls, html); b.onclick = fn; return b; }
  function page(pid) { for (var i = 0; i < S.pages.length; i++) if (S.pages[i].id === pid) return S.pages[i]; return null; }
  function pageIdx(pid) { for (var i = 0; i < S.pages.length; i++) if (S.pages[i].id === pid) return i; return -1; }
  function pageNo(pid) { var i = pageIdx(pid); return i < 0 ? '?' : i + 1; }
  function members(gid) { return Object.keys(S.students).filter(function (s) { return S.students[s].gid === gid; }).sort(); }
  function customGroups() { return Object.keys(S.groups).filter(function (g) { return S.groups[g].custom; }).sort(function (a, b) { return (+a.slice(1)) - (+b.slice(1)); }); }
  function liveGroups() {
    return customGroups().filter(function (g) { return members(g).length; }).concat(Object.keys(S.groups).filter(function (g) { return !S.groups[g].custom && members(g).length; }).sort(function (a, b) { return members(a)[0] < members(b)[0] ? -1 : 1; }));
  }
  function gname(gid) {
    if (gid === 'T') return '老師';
    var g = S.groups[gid]; if (!g) return gid;
    if (g.custom) return g.name || ('第 ' + gid.slice(1) + ' 組');
    var m = members(gid); return m[0] || gid;
  }
  function objsOf(bid) {
    if (!bid) return null;
    if (bid.slice(0, 2) === 'P:') { var p = page(bid.slice(2)); return p ? p.objs : null; }
    var g = S.groups[bid.slice(2)]; return g && g.cur ? g.boards[g.cur] : null;
  }
  function bgOf(bid) {
    if (!bid) return '';
    if (bid.slice(0, 2) === 'P:') { var p = page(bid.slice(2)); return p ? p.bg || '' : ''; }
    var g = S.groups[bid.slice(2)], q = g && g.cur && page(g.cur); return q ? q.bg || '' : '';
  }
  function penOK(sid) { var st = S.students[sid]; if (!st) return false; return st.pen == null ? S.penAll : st.pen; }
  function noteOK(gid) { var g = S.groups[gid]; if (!g) return false; return g.note == null ? S.noteAll : g.note; }

  /* ---------- 學生看到的畫面 ---------- */
  function castBid() { if (!S.cast) return null; if (S.cast.src === 'T') return 'P:' + S.cur; var g = S.groups[S.cast.src]; return g && g.cur ? 'G:' + S.cast.src : null; }
  function viewFor(sid) {
    var st = S.students[sid], gid = st.gid, g = S.groups[gid], cb = castBid();
    var isSrc = S.cast && S.cast.src === gid;
    var target = cb && !isSrc && (!S.cast.to || S.cast.to.indexOf(gid) >= 0);
    var end = S.mode === 'work' ? S.workEnd : null;
    if (target) return { bid: cb, pen: false, note: false, mv: false, title: '📽️ 老師正在分享' + (S.cast.src === 'T' ? '老師' : '「' + gname(S.cast.src) + '」') + '的畫面', mode: S.mode, end: end, vp: S.cast.src === 'T' ? S.zoom : null };
    var mayWork = g && g.cur && page(g.cur) && (S.mode === 'work' || isSrc);
    if (mayWork) {
      var free = !g.lock && !(isSrc && S.cast.pen === false);
      return { bid: 'G:' + gid, pen: free && penOK(sid), note: free && noteOK(gid), mv: free && hasMv('G:' + gid), title: (isSrc ? '📽️ 你們的畫面正在分享給大家・' : '✏️ 作業時間・') + '第 ' + pageNo(g.cur) + ' 頁' + (g.custom ? '（' + gname(gid) + '）' : '') + (g.lock ? '・🔒 老師暫停操作' : ''), mode: S.mode, end: end, vp: null };
    }
    return { bid: 'P:' + S.cur, pen: false, note: false, mv: S.mode === 'present' && !S.lock && hasMv('P:' + S.cur), title: S.mode === 'work' ? '⏳ 老師還沒有指派畫板給你，先看老師的畫面' : S.mode === 'show' ? '📽️ 簡報中：看老師的畫面' : '🧑‍🏫 上課中：看老師的畫面', mode: S.mode, end: end, vp: S.mode !== 'work' ? S.zoom : null };
  }
  function hasMv(bid) { return (objsOf(bid) || []).some(function (o) { return o.mv && o.k !== 's' && o.k !== 'v' && !o.lk; }); }
  function genOf(bid) { if (bid.slice(0, 2) === 'G:') { var g = S.groups[bid.slice(2)]; return g ? g.cur : ''; } return ''; }
  function pgMeta(sid, v) {
    var st = S.students[sid], g = st && S.groups[st.gid];
    if (g && g.pages && g.pages.length > 1 && v.bid === 'G:' + st.gid && g.pages.indexOf(g.cur) >= 0) return { pgn: g.pages.indexOf(g.cur) + 1, pgt: g.pages.length, pgf: !!g.free };
    return { pgn: 0, pgt: 0, pgf: false };
  }
  /* 學生自己換頁（只有老師開放「學生可自己換頁」的組別才有效） */
  function studentGoto(sid, d) {
    var st = S.students[sid], g = st && S.groups[st.gid];
    if (!g || !g.free || !g.pages || S.mode !== 'work' || g.lock) return;
    var i = g.pages.indexOf(g.cur) + (d > 0 ? 1 : -1); if (i < 0 || i >= g.pages.length) return;
    assign(st.gid, g.pages[i]); renderTask();
  }
  /* 老師一鍵讓（勾選的／全部的）組別換到上一頁或下一頁 */
  function stepAllPages(d, gids) {
    var n = 0;
    gids.forEach(function (gid) { var g = S.groups[gid]; if (!g || !g.pages) return; var i = g.pages.indexOf(g.cur) + d; if (i < 0 || i >= g.pages.length) return; assign(gid, g.pages[i], true); n++; });
    save(); refreshAll(); renderPages(); renderTask(); toast(n ? '已讓 ' + n + ' 組換到' + (d > 0 ? '下一頁' : '上一頁') : '沒有可以換頁的組別（已經是' + (d > 0 ? '最後' : '第一') + '頁了，或還沒有指派多頁）');
  }
  function bcOf(bid) {
    if (!bid) return '';
    var p0 = bid.slice(0, 2) === 'P:' ? page(bid.slice(2)) : (function () { var g = S.groups[bid.slice(2)]; return g && g.cur && page(g.cur); })();
    return p0 && /^#[0-9a-f]{6}$/i.test(p0.bc || '') ? p0.bc : '';
  }
  function metaKey(v) { return [v.pen, v.note, v.mv, v.title, v.mode, v.end, JSON.stringify(v.vp), bgOf(v.bid), bcOf(v.bid)].join('|'); }
  /* 學生會定時回報「我現在看到的版本」，跟老師端對不上（例如漏收了換頁訊息）就自動補送，不用學生重整 */
  function vkHash(str) { var h = 5381; for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  var resyncAt = {}, miss = {}, acked = {}, syncPend = {}, syncBad = {}, syncT = null, syncRound = 0, inForce = false;
  /* 換頁（整個畫面重送）後自動確認：幾秒後點名還沒收到的學生，收到了就消掉 */
  function syncSoon() { if (syncT) return; syncRound = 0; syncT = setTimeout(syncReport, 2200); }
  function syncReport() {
    syncT = null;
    var ids = Object.keys(syncPend), bad = ids.filter(function (s) { var L = lastSent[s]; return online[s] && (!L || acked[s] !== L.vk); });
    ids.forEach(function (s) { if (bad.indexOf(s) < 0) delete syncPend[s]; });
    var was = Object.keys(syncBad).length; syncBad = {}; bad.forEach(function (s) { syncBad[s] = 1; });
    renderRoster();
    if (bad.length) {
      toast('⏳ ' + bad.length + ' 位學生還沒收到畫面：' + bad.slice(0, 6).map(stuLabel).join('、') + (bad.length > 6 ? '…' : '') + '（會自動補送；也可在「👥 學生」按「強制同步」）', false, true, bad.length > 2);
      if (++syncRound < 5) syncT = setTimeout(syncReport, 3000); else syncPend = {};
    } else if (ids.length) { toast(was ? '✅ 剛剛沒收到的學生都收到了' : '✅ 全班 ' + ids.length + ' 位都收到畫面了', false, true); syncPend = {}; }
  }
  /* 送出換頁／指派後，學生會馬上回報「收到了」；一下子沒收到回報就立刻再送，不用等下一次定時回報 */
  function ackWatch(sid, vk, size, tries) {
    setTimeout(function () {
      var L = lastSent[sid]; if (!L || L.vk !== vk || acked[sid] === vk || !online[sid] || Date.now() - online[sid] > 15000 || tries >= 3) return;
      refresh(sid, true, tries + 1);
    }, 700 + size * 50 + tries * 500);
  }
  function checkPing(sid, d) {
    var L = lastSent[sid]; if (d.vk === undefined) return;
    if (L && d.vk === L.vk) acked[sid] = d.vk;   /* 舊版學生頁面不會回報，略過 */
    var now = Date.now(), bad = false;
    if (!L) bad = true;
    else if (d.vk !== L.vk) bad = true;
    else if (typeof d.n === 'number' && d.n !== (objsOf(L.bid) || []).length) { miss[sid] = (miss[sid] || 0) + 1; if (miss[sid] >= 3) bad = true; }
    else miss[sid] = 0;
    if (bad && (!resyncAt[sid] || now - resyncAt[sid] > 6000)) { resyncAt[sid] = now; miss[sid] = 0; refresh(sid, true); }
  }
  function refresh(sid, force, tries) {
    var st = S.students[sid]; if (!st || !online[sid]) return;
    var v = viewFor(sid), L = lastSent[sid], m = { cid: st.cid, bid: v.bid, pen: v.pen, note: v.note, mv: !!v.mv, title: v.title, mode: v.mode, left: v.end ? Math.max(0, v.end - Date.now()) : null, vp: v.vp, bg: bgOf(v.bid), bc: bcOf(v.bid) };
    var pgx = pgMeta(sid, v); m.pgn = pgx.pgn; m.pgt = pgx.pgt; m.pgf = pgx.pgf;
    var vk = vkHash(v.bid + '|' + genOf(v.bid) + '|' + metaKey(v) + '|' + pgx.pgn + '/' + pgx.pgt + pgx.pgf); m.vk = vk; m.n = (objsOf(v.bid) || []).length;
    var did = 0;
    if (force || !L || L.bid !== v.bid || L.gen !== genOf(v.bid)) { m.t = 'view'; m.objs = objsOf(v.bid) || []; net.send(m, sid); did = 1 + Math.ceil(JSON.stringify(m.objs).length / 48000); if (!inForce && L && (L.bid !== v.bid || L.gen !== genOf(v.bid))) { syncPend[sid] = vk; syncSoon(); }   /* 真的換了頁才確認 */
      if (V && V.bid === v.bid) m.objs.forEach(function (o) { var vs = o.k === 'v' && V.vt[o.id]; if (vs && vs.s === 1) net.send({ t: 'vid', bid: v.bid, id: o.id, cmd: 'play', at: vs.t || 0 }, sid); }); }
    else if (L.key !== metaKey(v) + '|' + pgx.pgn + '/' + pgx.pgt + pgx.pgf) { m.t = 'meta'; net.send(m, sid); did = 1; }
    lastSent[sid] = { vk: vk, bid: v.bid, gen: genOf(v.bid), key: metaKey(v) + '|' + pgx.pgn + '/' + pgx.pgt + pgx.pgf, pen: v.pen, note: v.note, mv: !!v.mv };
    if (did) ackWatch(sid, vk, did, tries || 0);
  }
  /* 🔄 強制同步：把每位在線學生該看的畫面完整重送，並確認他們都回報收到了，沒收到的點名出來 */
  function forceSync() {
    var on = Object.keys(S.students).filter(function (s) { return online[s] && Date.now() - online[s] < 20000; });
    if (!on.length) return toast('目前沒有在線的學生');
    on.forEach(function (s) { delete acked[s]; resyncAt[s] = 0; });
    inForce = true; on.forEach(function (s) { refresh(s, true); }); inForce = false;
    toast('🔄 正在把畫面同步給 ' + on.length + ' 位學生…', true);
    setTimeout(function () {
      var bad = on.filter(function (s) { var L = lastSent[s]; return !L || acked[s] !== L.vk; });
      if (!bad.length) toast('✅ ' + on.length + ' 位學生都確認收到了', false, true);
      else toast('⚠ ' + (on.length - bad.length) + ' 位已收到；這幾位沒有回應：' + bad.map(stuLabel).join('、') + '（可能網路中斷或平板休眠，再按一次同步，或請他重新整理）', false, true, true);
    }, 3500);
  }
  function refreshAll(force) { Object.keys(S.students).forEach(function (s) { refresh(s, force); }); }
  /* 學生離開畫布提醒 */
  var away = {}, awayHide = {};
  function setAway(sid, a) {
    if (!!away[sid] === a) return;
    if (a) { away[sid] = Date.now(); delete awayHide[sid]; toast('⚠ ' + stuLabel(sid) + ' 離開畫布了', false, true); } else { if (away[sid]) toast('✅ ' + stuLabel(sid) + ' 回到畫布了', false, true); delete away[sid]; }
    awayDraw(); renderRoster();
  }
  function awayDraw() {
    var bx = $('away-box'); if (!bx) { bx = el('div', 'away-box'); bx.id = 'away-box'; document.body.appendChild(bx); }
    bx.innerHTML = '';
    var ids = Object.keys(away).filter(function (s) { return S.students[s] && !awayHide[s]; });
    ids.slice(0, 4).forEach(function (s) {
      var it = el('div', 'away-it'); it.appendChild(el('span', '', '⚠ ' + esc(stuLabel(s)) + ' 離開畫布了')); it.appendChild(el('span', 'grow'));
      it.appendChild(btn('btn sm primary', '🔔 叫他回來', function () { nudgeStu(s); }));
      it.appendChild(btn('btn sm', '✕', function () { awayHide[s] = 1; awayDraw(); })).title = '先不要提醒';
      bx.appendChild(it);
    });
    if (ids.length > 4) bx.appendChild(el('div', 'away-it', '還有 ' + (ids.length - 4) + ' 位離開畫布（看「學生」名單）'));
  }
  function nudgeStu(s) { if (net) net.send({ t: 'nudge' }, s); toast('🔔 已提醒 ' + stuLabel(s) + ' 回到畫布'); }
  function viewers(bid) { return Object.keys(S.students).filter(function (s) { return online[s] && lastSent[s] && lastSent[s].bid === bid; }); }
  function distribute(bid, msg, except) {
    var vs = viewers(bid).filter(function (s) { return s !== except; });
    if (!vs.length) return;
    if (except) msg.from = except;
    msg.bid = bid;
    if (vs.length > 3) { net.send(msg, '*'); return; }
    vs.forEach(function (s) { net.send(msg, s); });
  }

  /* ---------- 連線 ---------- */
  function connect() {
    if (net) net.close();
    online = {}; lastSent = {};
    net = WBNet.open({ code: S.code, role: 'host', onMessage: onMsg, onStatus: function (s) {
      $('h-net').className = 'dot ' + s;
      if (s === 'online') { clearTimeout(netT); if (netWarned) { netWarned = false; toast('✅ 教室連線恢復了，學生會自動重新連上', false, true, true); } netWasUp = true; }
      else if (netWasUp && !netT && !netWarned) netT = setTimeout(function () { netT = null; netWarned = true; toast('⚠ 教室連線中斷了，學生暫時收不到你的畫面（會自動重連，請檢查網路）', false, true, true); }, 8000);
      if (s === 'online' && WBNet.LOCAL) net.send({ t: 'hostup' }, '*');
    }, onLine: function () { setTimeout(function () { net.send({ t: 'hostup' }, '*'); }, 300); } });
    $('h-code').textContent = S.code;
  }
  function num(v, d) { v = +v; return isFinite(v) ? Math.round(v) : d; }
  function cleanNote(o, sid) {
    var c = NOTE_COLORS.map(function (x) { return x[0]; }).indexOf(o.c) >= 0 ? o.c : NOTE_COLORS[0][0];
    return { id: String(o.id), k: 'n', by: sid, x: num(o.x, 600), y: num(o.y, 300), w: Math.max(60, Math.min(900, num(o.w, 220))), h: Math.max(60, Math.min(900, num(o.h, 220))), r: ((num(o.r, 0) % 360) + 360) % 360, fx: false, c: c, txt: String(o.txt || '').slice(0, 400), fs: Math.max(14, Math.min(80, num(o.fs, 28))) };
  }
  function onMsg(d) {
    if (!d || !d.sid || !/^\d{1,6}$/.test(d.sid)) return;
    var sid = d.sid, st = S.students[sid];
    if (d.t === 'join') {
      if (!st) {
        var gid = 'g' + sid;
        st = S.students[sid] = { gid: gid, pen: null, cid: d.cid };
        if (!S.groups[gid]) S.groups[gid] = { name: '', boards: {}, cur: null };
        if (S.assignAll && page(S.assignAll) && !S.groups[gid].cur) assign(gid, S.assignAll, true);
      } else if (st.cid !== d.cid) {
        if (online[sid] && Date.now() - online[sid] < 20000) { toast('⚠ 學號 ' + sid + ' 已經有人在用，另一台裝置想加入被擋下了', false, true, true); net.send({ t: 'taken', cid: d.cid }, sid); return; }
        net.send({ t: 'replaced', cid: st.cid }, sid); toast('🔄 ' + stuLabel(sid) + ' 換了裝置重新加入', false, true);
        st.cid = d.cid;
      }
      if (!online[sid]) toast('👋 ' + stuLabel(sid) + ' 進入教室', false, true);
      online[sid] = Date.now(); delete lastSent[sid];
      net.send({ t: 'welcome', cid: d.cid, sid: sid }, sid);
      if (CD) cdSend(sid);
      if (POLL) pollSend(sid);
      refresh(sid, true); save(); renderRoster(); renderTask(); return;
    }
    if (!st || st.cid !== d.cid) { if (st) net.send({ t: 'replaced', cid: d.cid }, sid); return; }
    var was = online[sid]; online[sid] = Date.now();
    if (!was) { refresh(sid, true); renderRoster(); renderTask(); }
    if (d.t === 'ping') { checkPing(sid, d); return; }
    if (d.t === 'vote') { pollVote(sid, d); return; }
    if (d.t === 'away') { setAway(sid, !!d.a); return; }
    if (d.t === 'goto') { studentGoto(sid, +d.d); return; }
    var L = lastSent[sid];
    if (d.t === 'op') {
      if (!L || d.bid !== L.bid || (!L.pen && !L.note && !L.mv)) { refresh(sid, true); return; }
      var objs = objsOf(d.bid); if (!objs) return;
      var op = d.op || {}, byId = {}; objs.forEach(function (o) { byId[o.id] = o; });
      var addIds = {}; (op.add || []).forEach(function (o) { if (o && o.id) addIds[o.id] = 1; });
      var del = (op.del || []).filter(function (id) {
        var o = byId[id]; if (!o) return false;
        if (o.mv && L.mv && o.k !== 's' && o.k !== 'v' && !o.lk && addIds[id]) return true;
        if (o.by === 'T') return false;
        if (o.k === 's') return L.pen; if (o.k === 'n') return L.note && o.by === sid; return false;
      });
      var add = [];
      (op.add || []).forEach(function (o) {
        if (!o || !o.id) return;
        var ex = byId[o.id];
        if (ex && ex.mv && L.mv && ex.k !== 's' && ex.k !== 'v' && !ex.lk) {
          var nm = WB.clone(ex), cl2 = function (v, a, z, dflt) { v = +v; return isFinite(v) ? Math.max(a, Math.min(z, Math.round(v))) : dflt; };
          nm.x = cl2(o.x, -600, 2200, ex.x); nm.y = cl2(o.y, -600, 1500, ex.y); nm.w = cl2(o.w, 20, 2400, ex.w); nm.h = cl2(o.h, 20, 1600, ex.h);
          nm.r = ((cl2(o.r, -3600, 3600, ex.r || 0) % 360) + 360) % 360; add.push(nm); return;
        }
        if (o.k === 's' && L.pen && o.by !== 'T' && Array.isArray(o.p) && o.p.length < 20000 && (!ex || ex.k === 's'))
          add.push({ id: String(o.id), k: 's', by: String(o.by), c: '#111111', w: Math.min(12, Math.max(1, +o.w || 4)), p: o.p });
        else if (o.k === 'n' && L.note && (!ex || (ex.k === 'n' && ex.by === sid))) add.push(cleanNote(o, sid));
      });
      var clean = { del: del.filter(function (id) { return !addIds[id] || add.some(function (a) { return a.id === id; }); }), add: add };
      WB.applyOp(objs, clean);
      if (V.bid === d.bid) V.apply(d.bid, clean);
      distribute(d.bid, { t: 'op', op: clean }, sid);
      boardChanged(d.bid); save();
    } else if (d.t === 'live') {
      if (!L || !L.pen || d.bid !== L.bid || !d.o) return;
      d.o.c = '#111111';
      distribute(d.bid, { t: 'live', o: d.o }, sid);
      if (V.bid === d.bid) V.live(d.bid, d.o);
    } else if (d.t === 'needimg' && Array.isArray(d.ids)) {
      d.ids.slice(0, 20).forEach(function (id) {
        if (!WB.imgs[id]) return;
        /* 大圖正在分段傳送時，學生重複要圖就先不理，免得塞車（漏掉的段落學生會自己補要） */
        var key = sid + '|' + id, tt = imgSentAt[key], need = 20000 + WB.imgs[id].length / 48000 * 40;
        if (tt && Date.now() - tt < need) return; imgSentAt[key] = Date.now();
        net.send({ t: 'img', cid: st.cid, id: id, d: WB.imgs[id] }, sid);
      });
    } else if (d.t === 'sync') refresh(sid, true);
  }
  var imgSentAt = {};
  setInterval(function () {
    var now = Date.now(), ch = false;
    for (var s in online) if (now - online[s] > 25000) { toast('📴 ' + stuLabel(s) + ' 斷線了（可能關掉頁面、沒網路或沒電）', false, true); delete online[s]; delete lastSent[s]; delete away[s]; ch = true; }
    if (ch) { renderRoster(); renderTask(); }
  }, 5000);

  /* ---------- 老師的畫板 ---------- */
  var mvCache = {};
  var V = WB.view($('board-host'), {
    me: 'T', canErase: function () { return true; },
    onOp: function (bid, op, temp) {
      if (!temp) { try { logOp(bid, op); } catch (e) {} }
      WB.applyOp(objsOf(bid) || [], op);
      distribute(bid, { t: 'op', op: op });
      boardChanged(bid); save(); if (!temp) renderTools();
      if (!temp) { var nmv = hasMv(bid); if (mvCache[bid] !== nmv) { mvCache[bid] = nmv; refreshAll(); } }
      if (layerBox && !temp) layersDraw();
    },
    ttsHover: function () { return !TTS.on && S.mode !== 'show'; },
    onSpeak: function (o) { if (!HAS_TTS) return toast('這個瀏覽器沒有語音功能，請改用電腦版 Chrome 或 Edge，或 iPad 的 Safari'); if (TTS.st === 'playing' && TTS.spkId === o.id) { ttsStop(); TTS.spkId = null; return; } TTS.spkId = o.id; ttsSpeakObj(o); },
    vfUrl: function (id, cb) { vfUrl(id, cb); },
    vfRelink: function (oid) { vfRelink(oid); },
    onSelect: function (o) { if (o) fmtPick(o); if (pop && pop._obj && (!o || pop._obj !== o.id)) closePop(); if (layerBox) layersDraw(); },
    fonts: function () { return S.fonts || []; },
    uploadFont: function (cb) { fontUpload(cb); },
    ensureFont: function (id, cb) { fontEnsure(id, cb); },
    fontList: function (box, cur, pick) { fontListUI(box, cur, pick); },
    toast: function (m) { toast(m, true); },
    onContext: function (o, x, y) { if (S.mode === 'show') return; objMenu(o, x, y); },
    onWantSelect: function () { setMode('select'); },
    onGroupMenu: function (x, y) { if (S.mode === 'show') return; groupMenu(x, y); },
    onHint: function (t) { toast(t); },
    onLockedHint: function () { toast(S.lock ? '🔒 物件目前全部鎖定，要先到「畫布物件」解除全部鎖定' : '🔒 圈到的物件裡有鎖定的，按「⋯」可以一次解除鎖定'); },
    onMulti: function (n) { if (n) toast('⭕ 圈到 ' + n + ' 個物件：拖曳移動、拉角落等比例縮放、⟳ 旋轉，按「⋯」或右鍵有更多功能'); },
    wheelZoom: true, mergedSelect: true, showHidden: true,
    onLive: function (bid, o) { distribute(bid, { t: 'live', o: o }); },
    onVideo: function (id, cmd, at) { distribute(V.bid, { t: 'vid', id: id, cmd: cmd, at: at }); },
    onTextClick: function (o) { if (TTS.on && S.mode !== 'show') ttsSpeakObj(o); },
    onViewport: function (vp) {
      if (tv.kind !== 'page') return;
      S.zoom = vp.z > 1.001 ? { x: Math.round(vp.x), y: Math.round(vp.y), z: +vp.z.toFixed(3) } : null; save();
      if (!vpT) vpT = setTimeout(function () { vpT = null; refreshAll(); renderCtx(); }, 120);
    }
  });
  var vpT = null;
  var tool = { mode: 'select', pen: '', color: COLORS[1], width: WIDTHS[1], shape: { shape: 'rect', sc: '#111111', sw: 3, fill: false, fc: '#ffd6e0', op: 1, n: 5, rows: 3, cols: 3 } };
  V.setTool(tool); V.setEditable(true);
  (function () { var et = V.editText; V.editText = function (id) { clearTimeout(fmtT); if (fmtArmed) fmtDisarm(); return et.apply(V, arguments); }; })();
  /* 放大鏡快捷鍵：Mac 預設 Option（Ctrl 會被 Mac 系統拿去放大螢幕），Windows 預設 Ctrl */
  var IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  var ZKEYS = IS_MAC ? [['alt', '⌥ Option'], ['meta', '⌘ Command'], ['shift', '⇧ Shift'], ['z', 'Z 鍵'], ['ctrl', '⌃ Control']] : [['ctrl', 'Ctrl'], ['alt', 'Alt'], ['shift', 'Shift'], ['z', 'Z 鍵']];
  var ZK_TEST = {}; try { ZK_TEST = JSON.parse(localStorage.getItem('wb-zktest') || '{}') || {}; } catch (e) {}
  /* 已知的衝突：這個畫板自己或瀏覽器常用的組合 */
  var APP_USED = IS_MAC ? { ctrl: '可能被系統縮放佔用', shift: '瀏覽器拿來左右捲動' } : { shift: '瀏覽器拿來左右捲動' };
  var SEL_IC = '<svg class="sel-ic" viewBox="0 0 32 32" width="26" height="26"><rect x="3" y="3" width="17" height="15" fill="none" stroke="#c62828" stroke-width="2.4" stroke-dasharray="4 2.6"/><path d="M12 10 L28 22 L21 23 L25 30 L22 31.5 L18 24.5 L13 29 Z" fill="#a31515" stroke="#fff" stroke-width="1"/></svg>';
  var AKEYS = IS_MAC ? [['shift', '⇧ Shift'], ['meta', '⌘ Command'], ['alt', '⌥ Option']] : [['shift', 'Shift'], ['ctrl', 'Ctrl'], ['alt', 'Alt']];
  function akName(k) { var f = AKEYS.filter(function (x) { return x[0] === k; })[0]; return f ? f[1] : k; }
  try { V.addKey = localStorage.getItem('wb-addkey') || ''; } catch (e) { V.addKey = ''; }
  if (!AKEYS.some(function (x) { return x[0] === V.addKey; })) V.addKey = 'shift';
  /* 圈選形狀與「暫時換另一種」的鍵 */
  var SKEYS = IS_MAC ? [['alt', '⌥ Option'], ['meta', '⌘ Command'], ['ctrl', '⌃ Control'], ['shift', '⇧ Shift']] : [['alt', 'Alt'], ['ctrl', 'Ctrl'], ['shift', 'Shift']];
  function skName(k) { var f = SKEYS.filter(function (x) { return x[0] === k; })[0]; return f ? f[1] : k; }
  try { V.selShape = localStorage.getItem('wb-selshape') === 'rect' ? 'rect' : 'free'; V.selAlt = localStorage.getItem('wb-selalt') || ''; } catch (e) { V.selShape = 'free'; V.selAlt = ''; }
  function selAltFix() { if (!SKEYS.some(function (x) { return x[0] === V.selAlt; }) || V.selAlt === V.addKey) V.selAlt = SKEYS.filter(function (x) { return x[0] !== V.addKey; })[0][0]; }
  selAltFix();
  function selShapeName(k) { return k === 'rect' ? '▭ 矩形' : '〰 不規則形'; }
  function selPanel(anchor) {
    if (!anchor) return;
    openPop(anchor, function (p) {
      p.appendChild(el('div', 'pop-h', '選取工具'));
      p.appendChild(el('p', 'hint', '👆 物件上按住左鍵：拖拉移動<br>⬚ 空白處按住拖曳：圈選多個物件（含筆劃），可以選不規則形或矩形<br>➕ 按住多選鍵再點物件：一個一個加進來，再點一次會取消；按住多選鍵圈選會加到原本選的裡面'));
      p.appendChild(el('div', 'pop-l tag t3', '⬚ 圈選的形狀'));
      var rs = el('div', 'pop-row');
      [['free', '〰 不規則形（自由畫一圈）'], ['rect', '▭ 矩形（拉一個方框）']].forEach(function (z) { rs.appendChild(btn('btn sm' + (V.selShape === z[0] ? ' primary' : ''), z[1], function () { V.selShape = z[0]; try { localStorage.setItem('wb-selshape', z[0]); } catch (e) {} toast('⬚ 圈選改成：' + selShapeName(z[0]) + '；按住 ' + skName(V.selAlt) + ' 再拖就暫時用' + selShapeName(z[0] === 'rect' ? 'free' : 'rect')); renderTools(); selPanel($('toolbar').querySelector('[data-selb]')); })); });
      p.appendChild(rs);
      p.appendChild(el('div', 'pop-sub', '按住這個鍵再拖：暫時換成另一種（現在是' + selShapeName(V.selShape === 'rect' ? 'free' : 'rect') + '）'));
      var rk = el('div', 'pop-row');
      SKEYS.forEach(function (k) { var used = k[0] === V.addKey, b = btn('btn sm' + (V.selAlt === k[0] ? ' primary' : ''), k[1] + (used ? '（多選鍵在用）' : ''), function () { if (used) return toast('這個鍵已經是多選鍵了，請選別的'); V.selAlt = k[0]; try { localStorage.setItem('wb-selalt', k[0]); } catch (e) {} toast('按住 ' + k[1] + ' 再拖：暫時換另一種圈選形狀'); renderTools(); selPanel($('toolbar').querySelector('[data-selb]')); }); if (used) b.style.opacity = '.5'; rk.appendChild(b); });
      p.appendChild(rk);
      p.appendChild(el('div', 'pop-l tag t1', '➕ 多選鍵：按住這個鍵再點物件'));
      var r = el('div', 'pop-row');
      AKEYS.forEach(function (k) { r.appendChild(btn('btn sm' + (V.addKey === k[0] ? ' primary' : ''), k[1], function () { V.addKey = k[0]; try { localStorage.setItem('wb-addkey', k[0]); } catch (e) {} selAltFix(); try { localStorage.setItem('wb-selalt', V.selAlt); } catch (e) {} toast('➕ 多選鍵改成：按住 ' + k[1] + ' 再點物件'); renderTools(); selPanel($('toolbar').querySelector('[data-selb]')); })); });
      p.appendChild(r);
      p.appendChild(el('p', 'hint', '這個設定只存在這台電腦。'));
      p.appendChild(el('div', 'pop-l tag t2', '🗂 圖層：調整物件的上下關係'));
      p.appendChild(btn('btn', '🗂 開啟圖層面板', function () { closePop(); if (!layerBox) layersPanel(); }));
    });
  }
  function zkName(k) { var f = ZKEYS.filter(function (x) { return x[0] === k; })[0]; return f ? f[1] : k; }
  try { V.zoomKey = localStorage.getItem('wb-zoomkey') || ''; } catch (e) { V.zoomKey = ''; }
  try { V.panKey = localStorage.getItem('wb-pankey') || 'space'; } catch (e) { V.panKey = 'space'; }
  try { V.wheelPlain = localStorage.getItem('wb-wheelplain') === '1'; } catch (e) { V.wheelPlain = false; }
  if (!ZKEYS.some(function (x) { return x[0] === V.zoomKey; })) V.zoomKey = IS_MAC ? 'alt' : 'ctrl';

  function curBid() { return tv.kind === 'group' ? 'G:' + tv.gid : 'P:' + S.cur; }
  function showBoard() {
    if (tv.kind === 'group' && !(S.groups[tv.gid] && S.groups[tv.gid].cur)) tv = { kind: 'page' };
    var bid = curBid();
    V.load(bid, objsOf(bid));
    V.setBg(bgOf(bid)); V.setBc(bcOf(bid));
    V.setViewport(tv.kind === 'page' ? S.zoom : null);
    renderCtx(); renderPages(); renderTools(); renderNav();
  }
  function renderCtx() {
    renderPgNav();
    var c = $('ctx-bar'); c.innerHTML = '';
    if (tv.kind === 'group') {
      var g = S.groups[tv.gid];
      c.className = 'ctx-bar collab';
      c.appendChild(btn('btn sm', '◀', function () { stepGroup(-1); })); c.appendChild(btn('btn sm', '▶', function () { stepGroup(1); }));
      c.appendChild(el('span', 'ctx-t', '🤝 正在和 <b>' + esc(groupLabel(tv.gid)) + '</b> 一起畫（第 ' + pageNo(g.cur) + ' 頁）'));
      c.appendChild(btn('btn sm' + (g.lock ? ' danger' : ''), g.lock ? '🔒 已鎖定這組操作' : '🔓 鎖定這組操作', function () { toggleLock(tv.gid); }));
      c.appendChild(btn('btn sm', '⬅️ 回到我的畫板', function () { tv = { kind: 'page' }; showBoard(); }));
    } else {
      c.className = 'ctx-bar';
      var txt = S.mode === 'work' ? '✏️ 學生在自己的畫板作答，你正在看第 ' + pageNo(S.cur) + ' 頁' : '全班看第 ' + pageNo(S.cur) + ' / ' + S.pages.length + ' 頁';
      c.appendChild(el('span', '', txt));
      if (S.zoom) {
        c.appendChild(el('span', 'zoom-tag', '🔍 ' + S.zoom.z.toFixed(1) + ' 倍' + (S.mode !== 'work' ? '（學生同步）' : '')));
        c.appendChild(btn('btn sm', '還原大小', function () { V.setViewport(null); S.zoom = null; save(); refreshAll(); renderCtx(); }));
      }
    }
    if (S.cast) {
      var cs = el('div', 'cast-bar');
      cs.appendChild(el('span', '', '📽️ 正在把 <b>' + gname(S.cast.src) + '</b> 的畫面投影給' + (S.cast.to ? ' ' + S.cast.to.map(gname).join('、') : (S.cast.src === 'T' ? '全部組別' : '其他組'))));
      if (S.cast.src !== 'T') cs.appendChild(btn('btn sm' + (S.cast.pen === false ? ' danger' : ' primary'), S.cast.pen === false ? '🚫 被分享的組不能畫' : '✏️ 被分享的組可以繼續畫', function () { S.cast.pen = S.cast.pen === false; save(); refreshAll(); renderCtx(); renderTask(); }));
      cs.appendChild(btn('btn sm' + (S.mode === 'work' ? ' primary' : ''), S.mode === 'work' ? '▶ 繼續作業（停止分享）' : '⏹ 停止投影', stopCast));
      c.appendChild(cs);
    }
  }

  /* ---------- 工具列 ---------- */
  function setMode(m) { tool.mode = m; V.setTool(tool); renderTools(); }
  var pop = null;
  var fontWin = null;
  function closeFontWin() { if (fontWin) { fontWin.remove(); fontWin = null; } }
  function closePop() { closeFontWin(); if (pop) { pop.remove(); pop = null; } }
  document.addEventListener('pointerdown', function (e) { if (pop && !(e.target.closest && e.target.closest('.fl-win')) && !pop.contains(e.target) && !e.target.closest('[data-pop]')) closePop(); }, true);
  function openPop(anchor, build) {
    var wasHov = pop && pop.classList.contains('hov') ? pop._hk : null;
    if (anchor && !anchor.isConnected && anchor.dataset && anchor.dataset.tk) anchor = tbAnchor(anchor.dataset.tk) || anchor;
    closePop(); pop = el('div', 'pop'); build(pop); document.body.appendChild(pop);
    if (wasHov && CAN_HOVER) markHov(wasHov);
    var r = anchor.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight, x, y;
    if (anchor.closest('.toolbar')) { x = r.left > innerWidth / 2 ? r.left - pw - 10 : r.right + 10; y = r.top + r.height / 2 - ph / 2; }
    else { x = r.left + r.width / 2 - pw / 2; y = r.top - ph - 8; if (y < 8) y = r.bottom + 8; }
    pop.style.left = Math.max(8, Math.min(innerWidth - pw - 8, x)) + 'px'; pop.style.top = Math.max(8, Math.min(innerHeight - ph - 8, y)) + 'px';
  }
  function openPopAt(x, y, build) {
    closePop(); pop = el('div', 'pop'); build(pop); document.body.appendChild(pop);
    var pw = pop.offsetWidth, ph = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(innerWidth - pw - 8, x + 4)) + 'px'; pop.style.top = Math.max(8, Math.min(innerHeight - ph - 8, y + 4)) + 'px';
    return pop;
  }
  function renderTools() {
    var t = $('toolbar'); t.innerHTML = '';
    var TKS = ['swap'].concat(TB_DEF.map(function (x) { return x[0]; }).filter(function (k) { return k !== 'zoom' || tv.kind === 'page'; })), tki = 0;
    function add(b, title) { if (title) b.title = title; b.dataset.tk = TKS[tki++]; t.appendChild(b); return b; }
    var sw = add(btn('tb-swap', '⇄', function () { setSwap(!document.body.classList.contains('swap')); }), '工具欄和頁面欄左右互換');
    var pk = PENS.filter(function (x) { return x[0] === (tool.pen || ''); })[0] || PENS[0];
    var pb = add(btn('tb' + (tool.mode === 'pen' ? ' on' : ''), '<span class="pen-ic" style="--c:' + tool.color + '">' + pk[1] + '</span><small>' + pk[2] + ' ▾</small>', function () { if (tool.mode !== 'pen') setMode('pen'); penPanel(pb); }), '點一下選筆種、顏色、粗細'); pb.dataset.pop = 1;
    var cs = el('div', 'tcell colors three');
    COLORS.slice(0, 3).forEach(function (c) { var b = btn('sw' + (tool.mode === 'pen' && tool.color === c ? ' on' : ''), '', function () { tool.color = c; if (tool.pen === 'lz' || tool.pen === 'hl') tool.pen = ''; setMode('pen'); }); b.style.background = c; b.title = { '#111111': '黑', '#e53935': '紅', '#1e63d6': '藍' }[c]; cs.appendChild(b); });
    add(cs);
    var eb = add(btn('tb' + (tool.mode === 'erase' ? ' on' : ''), '🧽<small>橡皮擦 ▾</small>', function () { setMode('erase'); eraserPanel(tbAnchor('erase')); }), '橡皮擦（含清除筆劃）：移上來或按一下展開'); eb.dataset.pop = 1;
    add(btn('tb' + (tool.mode === 'select' || tool.mode === 'lasso' ? ' on' : ''), SEL_IC + '<small>選取 ▾</small>', function () {
      var was = tool.mode === 'select'; setMode('select');
      if (was) return selPanel($('toolbar').querySelector('[data-selb]'));
      if (S.lock) toast('🔒 物件目前全部鎖定，要先到「畫布物件」解除全部鎖定'); else toast('👆 物件上按住可拖拉；空白處拖曳可圈選；按住 ' + akName(V.addKey) + ' 點物件可以多選（再點一次「選取」可設定）');
    }), '選取：點物件拖拉、空白處拖曳圈選、按住 ' + akName(V.addKey) + ' 點物件多選'); var sbx = $('toolbar').lastChild; sbx.dataset.selb = 1; sbx.dataset.pop = 1;
    var sb = add(btn('tb' + (tool.mode === 'shape' ? ' on' : ''), '🔷<small>圖形</small>', function () { shapePanel(sb); })); sb.dataset.pop = 1;
    var ib = add(btn('tb', '➕<small>插入 ▾</small>', function () { insertPanel(ib); }), '便利貼、文字、連結、影片、圖片、貼上、背景'); ib.dataset.pop = 1;
    var ob = add(btn('tb' + (allLocked() ? ' on warn' : ''), (allLocked() ? '🔒' : '🗂️') + '<small>畫布物件 ▾</small>' + (allLocked() ? '<i class="lk-badge">🔒</i>' : ''), function () { objectsPanel(tbAnchor('lock')); }), '畫布物件：全部鎖定／解鎖、圖層（置頂、置底…）；移上來就會展開'); ob.dataset.pop = 1;
    lockBadge();
    if (tv.kind === 'page') { var zb = add(btn('tb' + (tool.mode === 'zoom' ? ' on' : ''), '🔍<small>放大鏡</small>', function () { setMode('zoom'); zoomPanel($('toolbar').querySelector('[data-zoom]')); }), '快捷鍵：按住 ' + zkName(V.zoomKey) + '＋滑鼠滾輪'); zb.dataset.pop = 1; zb.dataset.zoom = 1; }
    var cb = add(btn('tb', '🎲<small>課堂 ▾</small>', function () { classPanel(cb); }), '隨機點名、抽籤、分組抽籤、倒數計時、隱藏與揭曉'); cb.dataset.pop = 1;
    var ab = add(btn('tb', '🎬<small>動作 ▾</small>', function () { actionPanel(ab); }), '上一步、下一步（滑鼠移上來就會展開；平板按一下）'); ab.dataset.pop = 1; ab.dataset.act = 1;
    ab.disabled = false; ab.classList.toggle('dim', !V.canUndo() && !V.canRedo());
    var rdb = add(btn('tb' + (TTS.on ? ' on' : ''), '🔊<small>唸讀 ▾</small>', function () { readPanel(rdb); }), '唸讀文字框：打開後，在「選取」狀態點文字框就會唸出來'); rdb.dataset.pop = 1;
    add(btn('tb danger', '🗑️<small>全清除</small>', function () {
      if (!V.objs.length) return toast('這一頁已經是空白的');
      confirmBox('要把這一頁全部清空嗎？（筆劃、圖片、文字、圖形、便利貼、影片都會清掉；按「上一步」可以復原）', '全部清除', function () { V.clearAll(); renderTools(); });
    }));
    orderTools(); zoomHud();
  }
  /* 工具欄順序：預設照下面的排，可以在「🎨 顯示設定」調整；登入 Google 後跟著帳號走 */
  var TB_DEF = [['pen', '✏️ 筆'], ['colors', '🎨 黑紅藍三色'], ['erase', '🧽 橡皮擦（含清除筆劃）'], ['select', '選取（移動／圈選）'], ['shape', '🔷 圖形'], ['insert', '➕ 插入'], ['lock', '🗂️ 畫布物件（全部鎖定、圖層）'], ['zoom', '🔍 放大鏡'], ['class', '🎲 課堂'], ['action', '🎬 動作（上一步／下一步）'], ['read', '🔊 唸讀文字框'], ['clearall', '🗑️ 全清除']];
  var TBO = []; try { TBO = JSON.parse(localStorage.getItem('wb-tborder') || '[]') || []; } catch (e) { TBO = []; }
  function tbOrder() {
    var keys = TB_DEF.map(function (x) { return x[0]; }), out = TBO.filter(function (k) { return keys.indexOf(k) >= 0; });
    keys.forEach(function (k, i) { if (out.indexOf(k) < 0) { var prev = i ? out.indexOf(keys[i - 1]) : -1; out.splice(prev + 1, 0, k); } });
    return out;
  }
  function tbAnchor(k) { return $('toolbar').querySelector('[data-tk="' + k + '"]'); }
  function orderTools() {
    var t = $('toolbar'), byK = {};
    Array.prototype.slice.call(t.children).forEach(function (c) { if (c.dataset.tk) byK[c.dataset.tk] = c; });
    tbOrder().forEach(function (k) { if (byK[k]) t.appendChild(byK[k]); });
    [['pen', penPanel], ['zoom', zoomPanel], ['erase', eraserPanel], ['lock', objectsPanel], ['shape', shapePanel], ['insert', insertPanel], ['class', classPanel], ['action', actionPanel], ['read', readPanel]].forEach(function (z) {
      var b = byK[z[0]]; if (!b) return; var ho = hoverOpen(z[0], z[1]); b.onmouseenter = function (e) { if (CAN_HOVER) ho(e); }; b.onmouseleave = function (e) { if (CAN_HOVER) hovLeave(e); };
    });
  }
  function savePrefs() {
    try { localStorage.setItem('wb-tborder', JSON.stringify(TBO)); } catch (e) {}
    if (typeof fbUser !== 'undefined' && fbUser) { try { cloud.set('wb-prefs.json', { tborder: TBO, ui: UI, at: Date.now() }).catch(function () {}); } catch (e) {} }
  }
  function loadPrefs(u) {
    if (!u) return;
    cloud.get('wb-prefs.json').then(function (v) {
      if (!v) { savePrefs(); return; }  /* 雲端還沒有設定：把這台的設定存上去 */
      if (Array.isArray(v.tborder)) TBO = v.tborder; else TBO = [];
      if (v.ui && typeof v.ui === 'object') UI = v.ui;
      try { localStorage.setItem('wb-tborder', JSON.stringify(TBO)); localStorage.setItem('wb-ui', JSON.stringify(UI)); } catch (e) {}
      applyUI(); renderTools(); toast('☁️ 已載入你的工具欄順序與顯示設定');
    }).catch(function () {});
  }
  function orderPanel(wrap) {
    wrap.innerHTML = '';
    var cur = tbOrder(), names = {}; TB_DEF.forEach(function (x) { names[x[0]] = x[1]; });
    cur.forEach(function (k, i) {
      var r = el('div', 'ord-row'); r.appendChild(el('span', 'ord-n', names[k]));
      var up = btn('btn sm', '▲', function () { if (i < 1) return; cur.splice(i - 1, 0, cur.splice(i, 1)[0]); TBO = cur; savePrefs(); renderTools(); orderPanel(wrap); }); up.disabled = i === 0;
      var dn = btn('btn sm', '▼', function () { if (i >= cur.length - 1) return; cur.splice(i + 1, 0, cur.splice(i, 1)[0]); TBO = cur; savePrefs(); renderTools(); orderPanel(wrap); }); dn.disabled = i === cur.length - 1;
      r.appendChild(up); r.appendChild(dn); wrap.appendChild(r);
    });
    wrap.appendChild(btn('btn', '↺ 恢復預設順序', function () { TBO = []; savePrefs(); renderTools(); orderPanel(wrap); }));
  }
  var CAN_HOVER = !!(window.matchMedia && matchMedia('(hover:hover) and (pointer:fine)').matches);
  /* 不只看瀏覽器怎麼回答：滑鼠真的在畫面上移動就開啟「碰到就彈出」，手指或觸控筆點畫面就改回「按一下展開」 */
  document.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse') CAN_HOVER = true; }, true);
  document.addEventListener('pointerdown', function (e) { if (e.pointerType === 'touch' || e.pointerType === 'pen') CAN_HOVER = false; else if (e.pointerType === 'mouse') CAN_HOVER = true; }, true);
  var actT = null, hovT = null;
  function markHov(k) { if (!pop) return; pop.classList.add('hov'); pop._hk = k; pop.onmouseenter = function () { clearTimeout(actT); }; pop.onmouseleave = hovLeave; }
  $('toolbar').addEventListener('pointerdown', function () { if (pop && pop.classList.contains('hov')) { pop.classList.remove('hov'); pop._hk = null; } }, true);
  function hovLeave() { clearTimeout(hovT); clearTimeout(actT); actT = setTimeout(function () { if (pop && pop.classList.contains('hov')) closePop(); }, 350); }
  function hoverOpen(key, fn) {
    return function () {
      clearTimeout(actT); clearTimeout(hovT);
      hovT = setTimeout(function () { var a = tbAnchor(key); if (!a || (pop && pop._hk === key)) return; fn(a); markHov(key); }, 140);
    };
  }
  function actionPanel(anchor) {
    openPop(anchor, function (p) {
      p.classList.add('act-pop');
      var r = el('div', 'act-row');
      var u = btn('btn act-b', '↩️ 上一步', function () { V.undo(); renderTools(); actionPanel(ab_()); });
      var d = btn('btn act-b', '↪️ 下一步', function () { V.redo(); renderTools(); actionPanel(ab_()); });
      u.disabled = !V.canUndo(); d.disabled = !V.canRedo();
      r.appendChild(u); r.appendChild(d); p.appendChild(r);
    });
  }
  function allLocked() { return !!S.lock || (V.objs.length > 0 && V.objs.every(function (o) { return o.lk; })); }
  /* 放大鏡：畫布右上角顯示目前倍率，並有一鍵恢復 100% */
  function zoomHud() {
    var host = $('board-host'), h = $('zoom-hud'), on = tool.mode === 'zoom' && tv.kind === 'page';
    if (!h) {
      h = el('div', 'zoom-hud'); h.id = 'zoom-hud';
      h.appendChild(el('span', 'zh-v', '')); h.appendChild(btn('btn sm', '恢復 100%', function () { V.setViewport(null); S.zoom = null; save(); refreshAll(); renderCtx(); zoomHud(); }));
      host.appendChild(h);
    }
    h.hidden = !on; if (!on) return;
    var pc = Math.round((V.vp && V.vp.z || 1) * 100); h.firstChild.textContent = '🔍 目前放大 ' + pc + '%'; h.lastChild.disabled = pc <= 100;
  }
  setInterval(function () { try { zoomHud(); } catch (e) {} }, 250);
  function lockBadge() {
    var host = $('board-host'), b = $('lock-badge');
    if (!b) { b = el('div', 'lock-badge'); b.id = 'lock-badge'; b.textContent = '🔒'; b.title = '物件已全部鎖定，無法操作（到左邊「畫布物件」可解除）'; host.appendChild(b); }
    b.hidden = !allLocked();
  }
  function objectsPanel(anchor) {
    openPop(anchor, function (p) {
      p.classList.add('objmenu');
      p.appendChild(el('div', 'pop-h', '🗂️ 畫布物件'));
      var al = allLocked();
      p.appendChild(el('div', 'pop-l tag t1', '🔒 鎖定與學生拖動'));
      p.appendChild(btn('mi', al ? '🔓 解除全部鎖定<br><small>目前所有物件都鎖住了</small>' : '🔒 全部鎖定<br><small>鎖住後不會誤拖物件</small>', function () {
        if (al) {
          S.lock = false; save(); V.setLocked(false); refreshAll();
          if (V.objs.some(function (o) { return o.lk; })) { V.setMulti(V.objs.map(function (o) { return o.id; })); V.groupOp('lock', false); V.setMulti(null); }
        } else { S.lock = true; save(); V.setLocked(true); refreshAll(); }
        renderTools();
        toast(allLocked() ? '🔒 已鎖定所有物件，不會被不小心移動' : '🔓 已解除全部鎖定');
        objectsPanel(tbAnchor('lock'));
      }));
      var mvIds = V.objs.filter(function (o) { return o.mv && o.k !== 's' && o.k !== 'v'; }).map(function (o) { return o.id; });
      if (mvIds.length) p.appendChild(btn('mi danger', '🛑 收回學生拖動權（' + mvIds.length + ' 個物件）<br><small>學生馬上不能再拖這一頁的物件</small>', function () {
        V.select(null); V.setMulti(mvIds); V.groupOp('mv', false); V.setMulti(null); renderTools(); toast('🛑 已收回學生拖動權'); objectsPanel(tbAnchor('lock'));
      }));
      p.appendChild(el('div', 'pop-l tag t2', '🗂 圖層（先在畫布上選一個物件）'));
      var ids = (V.multi && V.multi.length ? V.multi : V.sel ? [V.sel] : []).filter(function (id) { var o = V.find(id); return o && o.k !== 's'; });
      var r = el('div', 'pop-row');
      [['⤒ 置頂', 'front'], ['↑ 上移', 'up'], ['↓ 下移', 'down'], ['⤓ 置底', 'back']].forEach(function (z) {
        var b = btn('btn sm', z[0], function () { V.reorder(ids, z[1]); renderTools(); objectsPanel(tbAnchor('lock')); }); b.disabled = !ids.length || allLocked(); r.appendChild(b);
      });
      p.appendChild(r);
      if (!ids.length) p.appendChild(el('p', 'hint', '目前沒有選取物件'));
      p.appendChild(btn('mi', '🗂 開啟圖層面板<br><small>列出這一頁所有物件，可以點選、調順序</small>', function () { closePop(); if (!layerBox) layersPanel(); }));
    });
  }
  function eraserPanel(anchor) {
    openPop(anchor, function (p) {
      p.appendChild(el('div', 'pop-h', '🧽 橡皮擦'));
      p.appendChild(el('div', 'pop-l tag t2', '📏 大小（按一下就會切換成橡皮擦）'));
      var r = el('div', 'pop-row');
      [[10, '小'], [18, '中'], [32, '大'], [56, '特大']].forEach(function (z) { r.appendChild(btn('btn sm' + ((tool.eraser || 18) === z[0] && tool.mode === 'erase' ? ' primary' : ''), z[1], function () { tool.eraser = z[0]; setMode('erase'); eraserPanel(tbAnchor('erase')); })); });
      p.appendChild(r);
      p.appendChild(el('div', 'pop-l tag t5', '🧹 整頁清除'));
      p.appendChild(btn('mi', '🧹 清除這一頁所有筆劃<br><small>圖片、文字、圖形、便利貼會留著；按「上一步」可以復原</small>', function () {
        closePop();
        if (!V.objs.some(function (o) { return o.k === 's'; })) return toast('這一頁沒有筆劃');
        V.clear(true); renderTools(); toast('🧹 已清除這一頁所有筆劃（按「上一步」可以復原）');
      }));
    });
  }
  function ab_() { return $('toolbar').querySelector('[data-act]'); }
  function penPanel(anchor) {
    openPop(anchor, function (p) {
      p.appendChild(el('div', 'pop-h', '✏️ 選筆'));
      p.appendChild(el('div', 'pop-l tag t1', '🖊 筆的種類'));
      var r = el('div', 'pop-row pen-types');
      PENS.forEach(function (x) {
        r.appendChild(btn('shp' + ((tool.pen || '') === x[0] ? ' on' : ''), '<span>' + x[1] + '</span><small>' + x[2] + '</small>', function () {
          tool.pen = x[0];
          if (x[0] === 'hl' && ['#fff35c', '#7dff8a', '#7fd8ff', '#ff9ad5', '#ffb347'].indexOf(tool.color) < 0) tool.color = '#fff35c';
          if (x[0] === 'lz' && tool.color !== '#ff2a2a' && tool.color !== '#16a34a' && tool.color !== '#1e63d6') tool.color = '#ff2a2a';
          if ((x[0] === '' || x[0] === 'mk') && ['#fff35c', '#7dff8a', '#7fd8ff', '#ff9ad5', '#ffb347', '#ff2a2a'].indexOf(tool.color) >= 0) tool.color = '#111111';
          setMode('pen'); penPanel(anchor);
        }));
      });
      p.appendChild(r);
      if (tool.pen === 'lz') p.appendChild(el('div', 'pop-l', '雷射筆畫過的線會留約 3 秒後消失，學生畫面也看得到，不會留在畫板上。'));
      p.appendChild(el('div', 'pop-l tag t3', '🎨 顏色'));
      var list = tool.pen === 'hl' ? ['#fff35c', '#7dff8a', '#7fd8ff', '#ff9ad5', '#ffb347'] : tool.pen === 'lz' ? ['#ff2a2a', '#16a34a', '#1e63d6'] : PALETTE;
      p.appendChild(swatches(list, tool.color, function (c) { tool.color = c; setMode('pen'); penPanel(anchor); }));
      p.appendChild(el('div', 'pop-l tag t2', '📏 粗細'));
      var ws = el('div', 'pop-row');
      WIDTHS.forEach(function (w, i) { ws.appendChild(btn('btn sm' + (tool.width === w ? ' primary' : ''), ['細', '中', '粗'][i], function () { tool.width = w; setMode('pen'); penPanel(anchor); })); });
      p.appendChild(ws);
    });
  }
  /* 格點／格線的間距存在背景字串裡，例如 'grid:20'；40 是預設 */
  var BGZ = [6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 120, 160, 200, 300, 400];
  function bgStr(base, z, lv) {
    if (base !== 'dots' && base !== 'grid') return base;
    var zs = z && Math.abs(z - 40) > 0.001 ? String(Math.round(z * 1000) / 1000) : '', ls = lv && lv !== 3 ? ':' + lv : '';
    return zs || ls ? base + ':' + zs + ls : base;
  }
  function bgWithSize(base, z) { return bgStr(base, z, V.glv); }
  /* 換格子間距：這一頁已對齊格子的數線跟著等比例放大縮小，保持「一小段＝幾格」不變 */
  function setGridSize(base, z) {
    var old = V.gz || 40; setBg(bgWithSize(base, z));
    V.objs.slice().forEach(function (o) {
      if (o.shape !== 'numline' || !o.gs || o.r || o.lk) return;
      var q = {}; for (var k in o) q[k] = o[k]; q.gs = o.gs * V.gz / old; V.changeById(o.id, V.numGrid(q));
    });
  }
  function setBg(b) {
    var pid = tv.kind === 'group' ? S.groups[tv.gid].cur : S.cur, p = page(pid); if (!p) return;
    p.bg = b; save(); V.setBg(b); renderTools(); refreshAll(); boardChanged('P:' + pid);
  }
  function bcAsk(c) {
    modal(function (box) {
      box.appendChild(el('h3', '', '🎨 畫布底色要套用到哪裡？'));
      var pv = el('div', 'bc-prev'); pv.style.background = c || '#ffffff'; pv.textContent = c ? '預覽：' + c : '預覽：白色'; box.appendChild(pv);
      box.appendChild(el('p', 'hint', '「全部頁面」會改掉現有每一頁，之後新增的頁面也會用這個顏色（直到你再改）。'));
      var mb = el('div', 'modal-btns');
      mb.appendChild(btn('btn', '取消', closeModal));
      mb.appendChild(btn('btn', '只改這一頁', function () { closeModal(); setBc(c); toast('這一頁的底色已改'); }));
      mb.appendChild(btn('btn primary', '全部頁面（含之後新增）', function () { closeModal(); setBcAll(c); toast('已套用到全部 ' + S.pages.length + ' 頁，之後新增的頁面也會用這個底色'); }));
      box.appendChild(mb);
    });
  }
  function setBcAll(c) {
    S.defBc = c || ''; S.pages.forEach(function (p) { p.bc = c || ''; }); save();
    var cp = tv.kind === 'group' ? S.groups[tv.gid].cur : S.cur, pg = page(cp); V.setBc(pg ? pg.bc : ''); refreshAll(); S.pages.forEach(function (p) { boardChanged('P:' + p.id); });
  }
  function setBc(c) {
    var pid = tv.kind === 'group' ? S.groups[tv.gid].cur : S.cur, p = page(pid); if (!p) return;
    p.bc = c || ''; save(); V.setBc(p.bc); refreshAll(); boardChanged('P:' + pid);
  }
  function swatches(list, curC, fn, cls) {
    var w = el('div', 'swatches' + (cls ? ' ' + cls : ''));
    list.forEach(function (c) { var b = btn('sw' + (curC === c ? ' on' : ''), '', function () { fn(c); }); b.style.background = c; b.title = c; w.appendChild(b); });
    /* 自選顏色（調色盤）與吸色（可以吸畫面上或整個電腦螢幕上任何地方的顏色，需電腦版 Chrome／Edge） */
    var pk = el('input', 'sw-pick'); pk.type = 'color'; pk.title = '自選顏色（調色盤）'; pk.value = /^#[0-9a-f]{6}$/i.test(curC || '') ? curC : '#3157d5';
    pk.onchange = function () { fn(pk.value); };
    w.appendChild(pk);
    if (window.EyeDropper) w.appendChild(btn('sw-eye', '💧吸色', function () {
      new window.EyeDropper().open().then(function (r) { fn(r.sRGBHex); }).catch(function () {});
    })).title = '吸取畫面上（甚至整個電腦螢幕）任何地方的顏色';
    return w;
  }
  var SHAPES = [['rect', '▭', '長方形'], ['square', '□', '正方形'], ['circle', '○', '圓形'], ['ellipse', '⬭', '橢圓'], ['tri', '△', '三角形'], ['rtri', '◺', '直角三角形'], ['trap', '⏢', '梯形'], ['para', '▱', '平行四邊形'], ['rhom', '◇', '菱形'], ['line', '╱', '直線'], ['arrow', '↗', '箭頭'], ['arc', '⤻', '弧線箭頭'], ['grid', '▦', '格子']];
  function shapePanel(anchor) {
    var T = tool.shape;
    openPop(anchor, function (p) {
      p.classList.add('shape-pop');
      p.appendChild(el('div', 'pop-h', '🔷 幾何圖形（選好後在畫板上拖曳畫出來）'));
      p.appendChild(el('div', 'pop-l tag t2', '🔷 基本圖形'));
      var g = el('div', 'shape-grid');
      SHAPES.forEach(function (s) { var b = btn('shp' + (T.shape === s[0] ? ' on' : ''), '<span>' + s[1] + '</span><small>' + s[2] + '</small>', function () { T.shape = s[0]; setMode('shape'); shapePanel(anchor); }); g.appendChild(b); });
      p.appendChild(g);
      p.appendChild(el('div', 'pop-l tag t2', '⬡ 正多邊形（3～12 邊）'));
      var g2 = el('div', 'shape-grid polys');
      for (var n = 3; n <= 12; n++) (function (n) { g2.appendChild(btn('shp sm' + (T.shape === 'poly' && T.n === n ? ' on' : ''), '<span>' + n + '</span><small>正' + n + '邊形</small>', function () { T.shape = 'poly'; T.n = n; setMode('shape'); shapePanel(anchor); })); })(n);
      p.appendChild(g2);
      if (T.shape === 'grid') {
        var gr = el('div', 'pop-row');
        gr.appendChild(el('span', '', '格子'));
        var ri = el('input', 'num'); ri.type = 'number'; ri.min = 1; ri.max = 20; ri.value = T.rows; ri.onchange = function () { T.rows = Math.max(1, Math.min(20, +ri.value || 1)); };
        var ci = el('input', 'num'); ci.type = 'number'; ci.min = 1; ci.max = 20; ci.value = T.cols; ci.onchange = function () { T.cols = Math.max(1, Math.min(20, +ci.value || 1)); };
        gr.appendChild(ri); gr.appendChild(el('span', '', '列 ×')); gr.appendChild(ci); gr.appendChild(el('span', '', '行'));
        p.appendChild(gr);
      }
      p.appendChild(el('div', 'pop-l tag t1', '📏 線條粗細與透明度'));
      p.appendChild(slider('粗細', 1, 20, 1, T.sw, function (v) { T.sw = v; }));
      p.appendChild(slider('透明度', 0.1, 1, 0.05, T.op, function (v) { T.op = v; }, function (v) { return Math.round(v * 100) + '%'; }));
      p.appendChild(el('div', 'pop-l tag t3', '🎨 線條顏色與填色'));
      p.appendChild(el('div', 'pop-l', '線條顏色'));
      p.appendChild(swatches(PALETTE, T.sc, function (c) { T.sc = c; shapePanel(anchor); }));
      var fr = el('div', 'pop-row');
      var fc = el('input'); fc.type = 'checkbox'; fc.checked = T.fill; fc.id = 'fillchk'; fc.onchange = function () { T.fill = fc.checked; shapePanel(anchor); };
      var lb = el('label', '', ' 填滿顏色'); lb.htmlFor = 'fillchk'; fr.appendChild(fc); fr.appendChild(lb); p.appendChild(fr);
      if (T.fill) p.appendChild(swatches(PALETTE, T.fc, function (c) { T.fc = c; shapePanel(anchor); }));
    });
  }
  function slider(label, mn, mx, step, val, fn, fmt) {
    var r = el('div', 'pop-row slider');
    r.appendChild(el('span', 'pop-l', label));
    var minus = btn('btn sm', '－', function () { i.value = Math.max(mn, +i.value - step); upd(); });
    var i = el('input'); i.type = 'range'; i.min = mn; i.max = mx; i.step = step; i.value = val;
    var plus = btn('btn sm', '＋', function () { i.value = Math.min(mx, +i.value + step); upd(); });
    var out = el('span', 'val');
    function upd() { var v = +i.value; out.textContent = fmt ? fmt(v) : v; fn(v); }
    i.oninput = upd; out.textContent = fmt ? fmt(+val) : val;
    r.appendChild(minus); r.appendChild(i); r.appendChild(plus); r.appendChild(out);
    return r;
  }
  function zoomPanel(anchor) {
    if (!anchor) return;
    openPop(anchor, function (p) {
      p.appendChild(el('div', 'pop-h', '🔍 放大鏡'));
      p.appendChild(el('p', 'hint', '在畫板上框出要放大的地方（點一下是放大兩倍）' + (S.mode !== 'work' ? '，學生畫面會一起放大' : '') + '。'));
      var wp = btn('btn sm' + (V.wheelPlain ? ' primary' : ''), '', function () { V.wheelPlain = !V.wheelPlain; try { localStorage.setItem('wb-wheelplain', V.wheelPlain ? '1' : '0'); } catch (e) {} wp.className = 'btn sm' + (V.wheelPlain ? ' primary' : ''); wp.textContent = wpLabel(); toast(V.wheelPlain ? '🖱️ 單純轉滾輪就會放大縮小（移動畫面請用兩指拖、中鍵拖，或按住移動鍵拖）' : '已關閉：要按住快捷鍵再轉滾輪才會放大'); });
      function wpLabel() { return V.wheelPlain ? '🖱️ 單純轉滾輪放大：開（按一下關閉）' : '🖱️ 單純轉滾輪放大：關（沒有鍵盤時可開）'; }
      wp.textContent = wpLabel(); p.appendChild(wp);
      p.appendChild(el('div', 'pop-l', '開啟後不用按任何鍵，滾輪直接放大縮小；這時放大後要移動畫面，請用平板兩指拖、滑鼠中鍵拖，或按住移動鍵＋拖曳。只存在這台裝置。'));
      p.appendChild(el('div', 'pop-l tag t2', '⌨️ 快捷鍵：按住這個鍵＋轉滑鼠滾輪'));
      var r = el('div', 'pop-row zk-row'), bt = {};
      function badge(k) { var st = ZK_TEST[k], c = APP_USED[k]; return st === 'ok' ? '<i class="zk ok">✅ 可用</i>' : st === 'bad' ? '<i class="zk bad">⛔ 被佔用</i>' : c ? '<i class="zk warn">⚠️ ' + c + '</i>' : '<i class="zk">未測試</i>'; }
      ZKEYS.forEach(function (k) { bt[k[0]] = r.appendChild(btn('btn sm zk-b' + (V.zoomKey === k[0] ? ' primary' : ''), k[1] + badge(k[0]), function () { V.zoomKey = k[0]; try { localStorage.setItem('wb-zoomkey', k[0]); } catch (e) {} toast('🔍 快捷鍵改成：按住 ' + k[1] + '＋滑鼠滾輪' + (ZK_TEST[k[0]] === 'bad' ? '（這個鍵剛剛測出來被佔用了）' : '')); renderTools(); zoomPanel($('toolbar').querySelector('[data-zoom]')); })); });
      p.appendChild(r);
      p.appendChild(el('div', 'pop-l tag t3', '✋ 放大後移動畫布：按住這個鍵＋拖曳畫布（平板用兩根手指拖）'));
      var pr = el('div', 'pop-row');
      [['space', '空白鍵'], ['alt', IS_MAC ? 'Option' : 'Alt'], ['x', 'X 鍵']].forEach(function (k) { pr.appendChild(btn('btn sm' + ((V.panKey || 'space') === k[0] ? ' primary' : ''), k[1], function () { V.panKey = k[0]; try { localStorage.setItem('wb-pankey', k[0]); } catch (e) {} toast('✋ 移動畫布的鍵：' + k[1]); zoomPanel(anchor); })); });
      p.appendChild(pr);
      /* 自動偵測：按住某個鍵在測試框轉滾輪，網頁收得到就是可用；按住了卻收不到滾輪，就是被系統或其他程式佔用 */
      var pad = el('div', 'zk-pad', '🧪 <b>自動偵測</b>：把滑鼠移到這個框裡，按住上面任一個鍵，轉一下滾輪再放開。<br>網頁收得到就標「✅ 可用」；收不到（被 Mac／Windows 或其他程式拿走）就標「⛔ 被佔用」。');
      var held = null, got = false, heldAt = 0;
      function keyOf(e) { return e.key === 'Control' ? 'ctrl' : e.key === 'Alt' ? 'alt' : e.key === 'Meta' ? 'meta' : e.key === 'Shift' ? 'shift' : (e.key === 'z' || e.key === 'Z') ? 'z' : null; }
      function mark(k, v) { ZK_TEST[k] = v; try { localStorage.setItem('wb-zktest', JSON.stringify(ZK_TEST)); } catch (x) {} var f = ZKEYS.filter(function (x) { return x[0] === k; })[0]; if (f && bt[k]) bt[k].innerHTML = f[1] + badge(k); }
      function kd(e) { var k = keyOf(e); if (!k || !bt[k] || !pad.matches(':hover')) return; if (held !== k) { held = k; got = false; heldAt = Date.now(); pad.classList.add('on'); pad.dataset.k = '按住 ' + zkName(k) + ' 中…現在轉一下滾輪'; } }
      function ku(e) { var k = keyOf(e); if (!k || k !== held) return; pad.classList.remove('on'); held = null; if (!got && Date.now() - heldAt < 700) { pad.dataset.k = '按住久一點，一邊按住一邊轉滾輪'; } else if (!got) { mark(k, 'bad'); pad.dataset.k = '⛔ 按住 ' + zkName(k) + ' 時網頁收不到滾輪，被佔用了' + (V.zoomKey === k ? '，請換一個鍵' : ''); } }
      pad.addEventListener('wheel', function (e) {
        e.preventDefault();
        var k = held || (e.ctrlKey ? 'ctrl' : e.altKey ? 'alt' : e.metaKey ? 'meta' : e.shiftKey ? 'shift' : null);
        if (!k || !bt[k]) { pad.dataset.k = '先按住一個鍵再轉滾輪'; return; }
        var ok = k === 'z' ? !!held : (k === 'ctrl' ? e.ctrlKey : k === 'alt' ? e.altKey : k === 'meta' ? e.metaKey : e.shiftKey);
        if (ok) { got = true; mark(k, 'ok'); pad.dataset.k = '✅ ' + zkName(k) + '＋滾輪可以用'; }
      }, { passive: false });
      window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
      var mo = new MutationObserver(function () { if (!document.body.contains(pad)) { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); mo.disconnect(); } });
      mo.observe(document.body, { childList: true });
      p.appendChild(pad);
      p.appendChild(el('p', 'hint', (IS_MAC ? 'Mac 的 Control＋滾輪會被系統拿去放大整個螢幕，所以預設用 Option。觸控板兩指開合也可以放大。' : '') + '放大後直接轉滾輪可以上下移動畫面。這個設定只存在這台電腦。'));
    });
  }
  function groupMenu(x, y) {
    var list = V.members(); if (!list.length) return;
    var lk = list.some(function (o) { return o.lk; });
    openPopAt(x, y, function (p) {
      p.classList.add('objmenu');
      p.appendChild(el('div', 'pop-h', '⭕ 已圈選 ' + list.length + ' 個物件'));
      var P = p, SECS = {};
      function go(key, title, tone) { if (!SECS[key]) { var s = el('div', 'msec'); s.appendChild(el('div', 'pop-l tag ' + (tone || 't2'), title)); SECS[key] = s; P.appendChild(s); } p = SECS[key]; }
      function mi(h, fn, cls) { var b = btn('mi' + (cls ? ' ' + cls : ''), h, function () { fn(); }); p.appendChild(b); return b; }
      go('glock', '🔒 鎖定', 't1'); go('base', '⚙️ 基本設定（群組、圖層、隱藏）', 't0'); if (list.some(function (o) { return /^(b10|lcube|pvc|ncard)$/.test(o.shape); })) go('num', '🔢 數位', 't3'); if (list.some(function (o) { return o.shape === 'fbar' || o.shape === 'fpie'; })) go('gfr', '🍰 分數條、分數圓', 't3'); go('size', '📐 大小、旋轉、顏色', 't3'); go('stu', '👩‍🎓 學生權限', 't2'); go('cp', '📋 複製、剪下、刪除', 't5');
      var blks = list.filter(function (o) { return o.shape === 'b10' || o.shape === 'lcube'; }), pvcs = list.filter(function (o) { return o.shape === 'pvc'; });
      if (blks.length || pvcs.length >= 2) {
        go('num', '🔢 數位', 't3');
        if (blks.length) {
          var tot = 0, cnt = {}; blks.forEach(function (o) { tot += WB.b10Val(o); if (o.shape === 'b10' && o.u) { var key = o.u + (o.d3 ? 'd' : 'p'); cnt[key] = (cnt[key] || 0) + 1; } });
          p.appendChild(el('div', 'pop-l', '合計：' + tot + (blks.some(function (o) { return o.shape === 'lcube'; }) ? '（連結方塊 ' + blks.filter(function (o) { return o.shape === 'lcube'; }).length + ' 個）' : '')));
          Object.keys(cnt).forEach(function (key) { var u = parseInt(key, 10), d3 = /d$/.test(key); if (cnt[key] >= 10 && u * 10 <= (d3 ? 1000 : 100)) mi('🧲 把 10 個「' + u + '」合成 1 個「' + (u * 10) + '」' + (d3 ? '（立體）' : '（平面）'), function () { closePop(); blkMerge(list, u, d3); }); if (cnt[key] >= 100 && u * 100 <= (d3 ? 1000 : 100)) mi('🧲 把 100 個「' + u + '」直接合成 1 個「' + (u * 100) + '」', function () { closePop(); blkMerge(list, u, d3, 100); }); });
        }
        if (pvcs.length >= 2) { var sum = 0; pvcs.forEach(function (o) { sum += +o.v || 0; }); if (sum <= 9999) mi('🃏 數字卡疊成一張（' + pvcs.map(function (o) { return o.v; }).join('＋') + '＝' + sum + '）', function () { closePop(); var b0 = pvcs[0], rh = b0.h / (b0.ex ? WB.pvcDigits(b0.v || 0).length : 1), mx = Infinity, my = Infinity; pvcs.forEach(function (o) { mx = Math.min(mx, o.x); my = Math.min(my, o.y); }); V.swapObjs(pvcs, [pvcObj(sum, false, rh, Math.round(mx), Math.round(my))]); renderTools(); }); }
      }
      var ncs = list.filter(function (o) { return o.shape === 'ncard'; });
      var glines = list.filter(function (o) { return o.k === 'g' && (o.shape === 'line' || o.shape === 'arrow'); });
      if (glines.length) { go('glang', '📐 線段夾角', 't2'); var gang = glines.some(function (o) { return o.ang; }); mi(gang ? '📐 隱藏夾角度數' : '📐 顯示接起來的地方的夾角度數', function () { closePop(); glines.forEach(function (o) { V.changeById(o.id, { ang: !gang }); }); V.setMulti(list.map(function (o) { return o.id; })); renderTools(); }); }
      var frs = list.filter(function (o) { return o.k === 'g' && (o.shape === 'fbar' || o.shape === 'fpie') && !o.lk; });
      if (frs.length) {
        go('gfr', '🍰 分數條、分數圓', 't3');
        if (frs.length >= 2) { var fD = 1, fN = 0; frs.forEach(function (o) { var d = o.d || 1; fD = fD / frGcd(fD, d) * d; }); frs.forEach(function (o) { fN += (o.n || 1) * fD / (o.d || 1); }); var fg2 = frGcd(fN, fD); mi('🧲 聚合成一塊（' + frs.map(function (o) { return (o.n || 1) + '/' + o.d; }).join('＋') + '＝' + (fg2 > 1 ? fN + '/' + fD + '＝' : '') + fN / fg2 + '/' + fD / fg2 + (frs[0].shape === 'fpie' && fN > fD ? '，超過 1 會先合成完整的圓' : '') + '）', function () { closePop(); frMerge(frs); }); }
        var frow = el('div', 'pop-row'); frow.appendChild(el('span', '', '✂️ 每塊都切成'));
        [2, 3, 4].forEach(function (k) { frow.appendChild(btn('btn sm', k + ' 份', function () { closePop(); var out = [], rem = [], bad = false; frs.forEach(function (o) { if (frTooThin(o, k)) { bad = true; return; } rem.push(o); out = out.concat(frSplitPieces(o, k)); }); if (bad) toast('有的切得太細、畫面上會看不到，那幾塊沒切'); if (rem.length) { V.swapObjs(rem, out); renderTools(); } })); });
        p.appendChild(frow);
      }
      if (ncs.length >= 2) { go('num', '🔢 數位', 't3'); var nsum = 0; ncs.forEach(function (o) { nsum += +o.v || 0; }); mi('🧲 聚合成一張（' + ncs.map(function (o) { return WB.ncTxt(o.v); }).join('＋') + '＝' + WB.ncTxt(nsum) + '）', function () { closePop(); ncMerge(ncs); }); }
      if (ncs.length && ncs.some(function (o) { return Math.abs(o.v) > 1; })) { go('num', '🔢 數位', 't3'); mi('✂️ 全部切分（每張往下切一層）', function () { closePop(); ncSplitMany(ncs); }); }
      var bigB = list.filter(function (o) { return o.shape === 'b10' && o.u >= 10; });
      if (bigB.length) { go('num', '🔢 數位', 't3'); mi('🔨 全部拆開（每塊拆成 10 個小一級的）', function () { closePop(); var rem = [], add = []; bigB.forEach(function (o) { rem.push(o); add = add.concat(blkKids(o)); }); V.swapObjs(rem, add); toast('已拆成 ' + add.length + ' 塊'); renderTools(); }); }
      go('stu');
      var mvl = list.filter(function (o) { return o.k !== 's' && o.k !== 'v'; });
      if (mvl.length) { var mvOn = mvl.every(function (o) { return o.mv; }); mi(mvOn ? '👩‍🎓 學生可以拖動：開（按一下全部關閉）' : '👩‍🎓 開放學生拖動這些物件（移動、縮放、旋轉）', function () { closePop(); V.groupOp('mv', !mvOn); renderTools(); }); }
      go('base');
      var grpd = list.some(function (o) { return o.gp; }), oneGrp = list.length >= 2 && list.every(function (o) { return o.gp && o.gp === list[0].gp; });
      if (list.length >= 2 && !oneGrp) mi('🔗 組成群組（之後一起移動、縮放、旋轉）', function () { closePop(); V.groupOp('grp'); toast('🔗 已組成群組（' + list.length + ' 個物件）'); renderTools(); });
      if (grpd) mi('✂️ 解除群組（可以分開編輯）', function () { closePop(); V.groupOp('ungrp'); toast('已解除群組'); renderTools(); });
      var gsec0 = p; go('glock', '🔒 鎖定', 't1');
      mi(lk ? '🔓 全部解除鎖定' : '🔒 全部鎖定', function () { closePop(); V.groupOp('lock', !lk); renderTools(); });
      var gls = list.some(function (o) { return o.ls; }), gcs = list.some(function (o) { return o.cs; });
      mi(gls ? '📐 全部解除「只鎖大小和樣式」' : '📐 全部只鎖大小和樣式（還是可以移動）', function () { closePop(); V.groupOp('ls', !gls); renderTools(); });
      mi(gcs ? '♾️ 全部取消「拖拉複製」' : '♾️ 全部設成拖拉複製（留在原地，拖一個出來就多一個）', function () { closePop(); V.groupOp('cs', !gcs); V.setMulti(null); renderTools(); });
      p = gsec0;
      var lids = list.filter(function (o) { return o.k !== 's'; }).map(function (o) { return o.id; });
      if (lids.length) { var lr = el('div', 'pop-row'); lr.appendChild(el('span', '', '圖層')); [['⤒ 置頂', 'front'], ['↑ 上移', 'up'], ['↓ 下移', 'down'], ['⤓ 置底', 'back']].forEach(function (z) { lr.appendChild(btn('btn sm', z[0], function () { V.reorder(lids, z[1]); })); }); p.appendChild(lr); }
      var hdn = list.some(function (o) { return o.hd; });
      mi(hdn ? '👁 全部揭曉給學生看' : '🙈 全部先隱藏（學生看不到）', function () { closePop(); V.groupOp('hide', !hdn); renderTools(); });

      if (!lk) {
        go('size');
        p.appendChild(el('div', 'pop-l', '大小（整組等比例縮放）'));
        var r = el('div', 'pop-row');
        [['縮小 20%', 0.8], ['縮小 10%', 0.9], ['放大 10%', 1.1], ['放大 20%', 1.2]].forEach(function (z) { r.appendChild(btn('btn sm', z[0], function () { V.groupOp('scale', z[1]); renderTools(); })); });
        p.appendChild(r);
        p.appendChild(el('div', 'pop-l', '旋轉'));
        r = el('div', 'pop-row');
        [['↺ 15°', -15], ['↻ 15°', 15], ['↻ 90°', 90], ['↻ 180°', 180]].forEach(function (z) { r.appendChild(btn('btn sm', z[0], function () { V.groupOp('rot', z[1]); renderTools(); })); });
        r.appendChild(btn('btn sm', '↔️ 鏡像', function () { V.groupOp('flip'); renderTools(); }));
        p.appendChild(r);
        p.appendChild(el('div', 'pop-l', '顏色（筆劃、文字、圖形線條一起換）'));
        p.appendChild(swatches(PALETTE, null, function (c) { V.groupOp('color', c); renderTools(); }));
      }
      go('cp');
      var gcp = el('div', 'pop-row'); p.appendChild(gcp); p = gcp;
      mi('📄 原頁複製', function () { closePop(); V.groupOp('dup'); renderTools(); });
      mi('📋 拷貝（可以貼到別頁）', function () { closePop(); copyObjs(false); });
      if (!lk) mi('✂️ 剪下（可以貼到別頁）', function () { closePop(); copyObjs(true); });
      if (!lk) { gcp.appendChild(el('span', 'grow')); mi('🗑️ 全部刪除', function () { closePop(); V.groupOp('del'); renderTools(); }, 'danger'); }
      p = P; [].slice.call(P.querySelectorAll('.msec')).forEach(function (s) { if (s.children.length < 2) s.remove(); });
    });
  }
  var IC_PROTR = '<svg width="26" height="16" viewBox="0 0 26 16" style="vertical-align:-2px"><path d="M1 15A12 12 0 0 1 25 15Z" fill="#d0ebff" stroke="#1c3d6e" stroke-width="1.5"/><path d="M13 15V4M13 15L5 6.5M13 15L21 6.5M13 15L2.5 11M13 15L23.5 11" stroke="#1c3d6e" stroke-width="1"/></svg>';
  var IC_SQ45 = '<svg width="20" height="20" viewBox="0 0 20 20" style="vertical-align:-3px"><path d="M2 2V18H18Z" fill="#ffe8cc" stroke="#333" stroke-width="1.5"/><path d="M2 14H6V18" fill="none" stroke="#333" stroke-width="1"/></svg>';
  var IC_SQ30 = '<svg width="26" height="16" viewBox="0 0 26 16" style="vertical-align:-2px"><path d="M1.5 1.5V14.5H24.5Z" fill="#d3f9d8" stroke="#333" stroke-width="1.5"/><path d="M1.5 11H5V14.5" fill="none" stroke="#333" stroke-width="1"/></svg>';
  var BGS = [['', '⬜ 空白'], ['dots', '⁙ 格點'], ['grid', '▦ 格線'], ['tian', '田 田字格'], ['zy', 'ㄅ 國字注音格'], ['paper', '✎ 作文稿紙'], ['ruled', '≡ 橫線']];
  var ZYN = 1;
  function addZyCell(n) {
    var cs = Math.min(110, Math.floor(800 / n)), w = Math.round(cs * 1.35), hh = cs * n, c = center(w, hh); toSelect();
    V.addObj({ id: WB.uid(), k: 'g', by: 'T', shape: 'zycell', rows: n, ar: true, x: c.x, y: Math.max(20, c.y), w: w, h: hh, r: 0, fx: false, sc: '#2f9e44', sw: 3, fill: false, op: 1 }); renderTools();
  }
  function addAid(kind) {
    var D = {
      ruler: { w: 900, h: 90, n: 15, fill: true, fc: '#fff3bf', op: 0.92, sc: '#333333', sw: 1.5 },
      protr: { w: 640, h: 330, fill: true, fc: '#d0ebff', op: 0.8, sc: '#1c3d6e', sw: 1.5 },
      sq45: { w: 560, h: 560, ar: true, n: 14, fill: true, fc: '#ffe8cc', op: 0.8, sc: '#333333', sw: 2 },
      sq30: { w: 640, h: 370, ar: true, n: 16, fill: true, fc: '#d3f9d8', op: 0.8, sc: '#333333', sw: 2 },
      numline: { w: 1000, h: 110, nmin: 0, nmax: 10, st: 1, fill: false, op: 1, sc: '#111111', sw: 3 },
      clock: { w: 380, h: 380, hh: 3, mm: 0, fill: true, fc: '#ffffff', op: 1, sc: '#111111', sw: 3 },
      angle: { w: 480, h: 480, ar: true, a1: 0, a2: 60, fill: false, fc: '#ffd8a8', op: 1, sc: '#343a40', sw: 3 },
      compass: { w: 320, h: 320, ar: true, fill: false, op: 1, sc: '#495057', sw: 3, pc: '#1971c2', pw: 3 }
    }[kind], c = center(D.w, D.h); toSelect();
    var o = { id: WB.uid(), k: 'g', by: 'T', shape: kind, x: c.x, y: c.y, r: 0, fx: false };
    for (var k in D) o[k] = D[k];
    if (kind === 'numline' && (V.bg === 'dots' || V.bg === 'grid')) { var ng = V.numGrid(o); for (var k3 in ng) o[k3] = ng[k3]; }
    if ((kind === 'angle' || kind === 'compass') && V.bg) { var gz = V.gz || 40; if (kind === 'compass') { var cr = Math.max(2, Math.round(160 / gz)) * gz; o.w = o.h = cr * 2; } o.x = Math.round((o.x + o.w / 2) / gz) * gz - o.w / 2; o.y = Math.round((o.y + o.h / 2) / gz) * gz - o.h / 2; }
    V.addObj(o); renderTools();
  }
  /* ── 數位：數字方塊（平面 1／10／100、立體 1／10／100／1000）、自訂長方體、連結方塊、展開數字卡 ── */
  var CUB = [3, 4, 2], PVN = '345', LC_COLS = ['#f08c00', '#1c7ed6', '#2f9e44', '#e03131', '#fab005', '#7950f2'];
  function blkObj(u, d3, dims, U, fc, x, y) {
    var a = dims[0], b = dims[1], c = dims[2] || 0;
    return { id: WB.uid(), k: 'g', by: 'T', shape: 'b10', u: u, d3: !!d3, a: a, b: b, c: c, ar: true, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, w: Math.round((a + WB.B10_DX * c) * U * 100) / 100, h: Math.round((b + WB.B10_DY * c) * U * 100) / 100, r: 0, fx: false, fill: true, fc: fc || WB.B10_COL[u] || '#15aabf', sc: '#333333', sw: 1.5, op: 1 };
  }
  function blkU() { return (V.gz || 40) / 2; }
  function addBlock(u, d3) {
    toSelect(); var U = blkU(), o = blkObj(u, d3, WB.b10Dims(u, d3), U), c = center(o.w, o.h);
    o.x = Math.round(c.x / U) * U; o.y = Math.round(c.y / U) * U; V.addObj(o); renderTools();
  }
  function addCuboid() {
    toSelect(); var U = blkU(), o = blkObj(0, true, CUB, U, '#15aabf'), c = center(o.w, o.h);
    o.x = Math.round(c.x / U) * U; o.y = Math.round(c.y / U) * U; V.addObj(o); renderTools();
  }
  function addLcube(fc, n) {
    toSelect(); var U = 60, list = [], ww = (1 + WB.B10_DX) * U, hh = (1 + WB.B10_DY) * U, c = center(U * n + ww - U, hh);
    for (var i = 0; i < n; i++) list.push({ id: WB.uid(), k: 'g', by: 'T', shape: 'lcube', a: 1, b: 1, c: 1, ar: true, x: Math.round(c.x + i * U), y: Math.round(c.y), w: Math.round(ww * 100) / 100, h: Math.round(hh * 100) / 100, r: 0, fx: false, fill: true, fc: fc, sc: '#333333', sw: 1.5, op: 1 });
    if (n === 1) V.addObj(list[0]); else V.addObjs(list);
    renderTools();
  }
  function pvcObj(v, ex, rowH, x, y) {
    var len = String(v).length, n = ex ? WB.pvcDigits(v).length : 1;
    return { id: WB.uid(), k: 'g', by: 'T', shape: 'pvc', v: v, ex: !!ex, x: x, y: y, w: Math.round(rowH * (0.45 + len * 0.55)), h: Math.round(rowH * n), r: 0, fx: false, fill: true, fc: '#ffffff', sc: '#495057', sw: 2, op: 1 };
  }
  function addPvc(txt) {
    var v = parseInt(String(txt).replace(/[^\d]/g, ''), 10); if (isNaN(v) || v > 9999) { toast('請打 0～9999 的整數'); return false; }
    toSelect(); var o = pvcObj(v, false, 90, 0, 0), c = center(o.w, o.h); o.x = Math.round(c.x); o.y = Math.round(c.y); V.addObj(o); renderTools(); return true;
  }
  /* 把一塊拆成 10 塊小一級的（10→10 個 1，100→10 條 10，1000→10 片 100） */
  function blkSplit(o, all) {
    var kids = blkKids(o); if (!kids.length) return;
    if (all) { var out = []; kids.forEach(function (k) { if (k.u >= 10) out = out.concat(blkKids(k)); else out.push(k); }); kids = out; }
    V.swapObjs([o], kids); toast('已拆成 ' + kids.length + ' 個「' + kids[0].u + '」，可以一個一個拖開'); renderTools();
  }
  function blkKids(o) {
    var u = o.u; if (!u || u < 10) return [];
    var d3 = !!o.d3, cd = WB.b10Dims(u / 10, d3), pd = [o.a || 1, o.b || 1, o.c || 0], BX = WB.b10Box(o), U = BX.U, ax = 0;
    for (var i = 0; i < 3; i++) if (pd[i] !== cd[i]) ax = i;
    var X0 = o.x, Y0 = o.y + BX.fy, kids = [];
    for (var k = 0; k < 10; k++) {
      var off = [0, 0, 0]; off[ax] = k * cd[ax];
      var fx = X0 + off[0] * U + off[2] * BX.dx, ft = Y0 + off[1] * U - off[2] * BX.dy;
      var n = blkObj(u / 10, d3, cd, U, o.fc === WB.B10_COL[u] ? null : o.fc, fx, ft - cd[2] * WB.B10_DY * U); n._o = off; kids.push(n);
    }
    kids.sort(function (p, q) { return (q._o[2] - p._o[2]) || (q._o[1] - p._o[1]) || (p._o[0] - q._o[0]); });
    kids.forEach(function (n) { delete n._o; });
    return kids;
  }
  /* 圈選的方塊中，同樣大小的 10 個合成 1 個大一級的 */
  function blkMerge(list, u, d3, f) {
    f = f || 10;
    var pick = list.filter(function (o) { return o.shape === 'b10' && o.u === u && !!o.d3 === d3; }), U = WB.b10Box(pick[0]).U;
    pick = pick.filter(function (o) { return Math.abs(WB.b10Box(o).U - U) < 1; }).slice(0, f); if (pick.length < f) return;
    var mx = Infinity, my = Infinity; pick.forEach(function (o) { var B = WB.b10Box(o); mx = Math.min(mx, o.x); my = Math.min(my, o.y + B.fy); });
    var nd = WB.b10Dims(u * f, d3), n = blkObj(u * f, d3, nd, U, pick[0].fc === WB.B10_COL[u] ? null : pick[0].fc, mx, my - nd[2] * WB.B10_DY * U);
    V.swapObjs(pick, [n]); toast('🧲 ' + f + ' 個「' + u + '」合成 1 個「' + (u * f) + '」'); renderTools();
  }
  /* ── 數位框架（十格框）＋計數圓片 ── */
  var CTR_COLS = ['#f08c00', '#c2255c', '#1c7ed6', '#2f9e44', '#fab005', '#7950f2'], CTR_C = '#f08c00';
  function tfCell(f) { return f.w / (f.cols || 5); }
  function ctrObj(f, c, i, j) { var cs = tfCell(f), d = Math.round(cs * 0.76 * 100) / 100; return { id: WB.uid(), k: 'g', by: 'T', shape: 'ctr', ar: true, x: Math.round((f.x + (i + 0.5) * cs - d / 2) * 100) / 100, y: Math.round((f.y + (j + 0.5) * (f.h / (f.rows || 2)) - d / 2) * 100) / 100, w: d, h: d, r: 0, fx: false, fill: true, fc: c, sc: '#333333', sw: 1.5, op: 1 }; }
  function addTframe(cols, rows) {
    toSelect(); var cs = 80, o = { id: WB.uid(), k: 'g', by: 'T', shape: 'tframe', cols: cols, rows: rows, x: 0, y: 0, w: cols * cs, h: rows * cs, r: 0, fx: false, fill: true, fc: '#ffffff', sc: '#1f2333', sw: 3, op: 1 }, c = center(o.w, o.h);
    var gz = V.gz || 40; o.x = Math.round(c.x / gz) * gz; o.y = Math.round(c.y / gz) * gz; V.addObj(o); renderTools();
  }
  function addCtr(c) {
    toSelect(); var d = 61, cc = center(d, d); V.addObj({ id: WB.uid(), k: 'g', by: 'T', shape: 'ctr', ar: true, x: Math.round(cc.x), y: Math.round(cc.y), w: d, h: d, r: 0, fx: false, fill: true, fc: c, sc: '#333333', sw: 1.5, op: 1 }); renderTools();
  }
  /* 空格放圓片：n＝要放幾個（null＝全部空格），clear＝先清掉框裡原有的 */
  function tfFill(f, c, n, clear) {
    var kids = WB.tfKids(f, V.objs), cols = f.cols || 5, rows = f.rows || 2, cs = tfCell(f), ch = f.h / rows, used = {}, add = [];
    if (!clear) kids.forEach(function (q) { var i = Math.floor((q.x + q.w / 2 - f.x) / cs), j = Math.floor((q.y + q.h / 2 - f.y) / ch); used[i + ',' + j] = 1; });
    for (var j = 0; j < rows; j++) for (var i = 0; i < cols; i++) { if (n != null && add.length >= n) break; if (!used[i + ',' + j]) add.push(ctrObj(f, c, i, j)); }
    V.swapObjs(clear ? kids : [], add); V.select(f.id); renderTools();
  }
  /* ── 位值板（進位／借位）＋正負圓點 ── */
  var PVT_N = '123', PVT_NG = false;
  function pvdObj(t, v, ng, cx, cy, d) { return { id: WB.uid(), k: 'g', by: 'T', shape: 'pvd', ar: true, v: v, ng: ng || undefined, x: Math.round((cx - d / 2) * 100) / 100, y: Math.round((cy - d / 2) * 100) / 100, w: d, h: d, r: 0, fx: false, fill: true, sc: '#333333', sw: 1.5, op: 1 }; }
  function addPvt(cols) {
    toSelect(); var cw = 190, o = { id: WB.uid(), k: 'g', by: 'T', shape: 'pvt', cols: cols, lo: 0, x: 0, y: 0, w: cols * cw, h: 236, r: 0, fx: false, fill: true, fc: '#6f42c1', sc: '#6f42c1', sw: 2, op: 1 }, c = center(o.w, o.h);
    o.x = Math.round(c.x); o.y = Math.round(c.y); V.addObj(o); renderTools();
  }
  function addPvd(ng) { toSelect(); var d = 40, cc = center(d, d); V.addObj({ id: WB.uid(), k: 'g', by: 'T', shape: 'pvd', ar: true, ng: ng || undefined, x: Math.round(cc.x), y: Math.round(cc.y), w: d, h: d, r: 0, fx: false, fill: true, sc: '#333333', sw: 1.5, op: 1 }); renderTools(); }
  /* 每一欄的圓點重新排整齊：list＝[{v, ng}] 依欄分好 */
  function pvtArrange(t, per) {
    var G = WB.pvtGeo(t), out = [];
    per.forEach(function (list, i) {
      var c = G.cells[i], ds = G.ds, sp = ds * 1.15, mc = Math.max(1, Math.floor((c.x1 - c.x0 - 4) / sp)), mr = Math.max(1, Math.floor((c.y1 - c.y0 - 4) / sp));
      var ox = t.x + c.x0 + (c.x1 - c.x0 - mc * sp) / 2 + sp / 2, oy = t.y + c.y0 + (c.y1 - c.y0 - mr * sp) / 2 + sp / 2;
      list.forEach(function (z, k) { var j = k % (mc * mr), lay = Math.floor(k / (mc * mr)); out.push(pvdObj(t, c.pl, z.ng, ox + (j % mc) * sp + lay * 4, oy + Math.floor(j / mc) * sp + lay * 4, ds)); });
    });
    return out;
  }
  function pvtKidsByCol(t) {
    var G = WB.pvtGeo(t), per = G.cells.map(function () { return []; });
    WB.pvtKids(t, V.objs).forEach(function (q) { var i = Math.max(0, Math.min(G.n - 1, Math.floor((q.x + q.w / 2 - t.x) / G.cw))), k = q.v ? Math.max(1, Math.round(q.v / G.cells[i].pl)) : 1; for (var r = 0; r < k; r++) per[i].push({ ng: q.ng }); });
    per.forEach(function (l) { l.sort(function (a, b) { return (a.ng ? 1 : 0) - (b.ng ? 1 : 0); }); });
    return per;
  }
  function pvtPut(t, n, ng, clear) {
    var G = WB.pvtGeo(t), per = clear ? G.cells.map(function () { return []; }) : pvtKidsByCol(t), a = Math.abs(n), top = G.cells[0].pl;
    if (a >= top * 10) { toast('這個位值板最大只到 ' + WB.ncTxt(top * 10 - 1) + '，請先加欄位'); return; }
    G.cells.forEach(function (c, i) { var dgt = Math.floor(a / c.pl) % 10; for (var k = 0; k < dgt; k++) per[i].push({ ng: ng }); });
    if (per.some(function (l) { return l.length > 40; })) { toast('有一欄超過 40 個圓點，太擠了'); return; }
    V.swapObjs(WB.pvtKids(t, V.objs), pvtArrange(t, per)); V.select(t.id); renderTools();
  }
  /* ── 數位卡片：可以切分、聚合 ── */
  var NCN = '25';
  function ncObj(v, x, y, H) { H = H || 64; var len = WB.ncTxt(v).length; return { id: WB.uid(), k: 'g', by: 'T', shape: 'ncard', v: v, ar: true, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, w: Math.round(H * Math.max(1, (len * 0.56 + 0.3) / 1.2) * 100) / 100, h: H, r: 0, fx: false, fill: true, sc: '#333333', sw: 1.5, op: 1 }; }
  function addNcard(v) { v = parseInt(String(v).replace(/[^\d-]/g, ''), 10); if (isNaN(v) || Math.abs(v) > 9999 || v === 0) { toast('請打 1～9999 的整數'); return false; } toSelect(); var o = ncObj(v, 0, 0), c = center(o.w, o.h); o.x = Math.round(c.x); o.y = Math.round(c.y); V.addObj(o); renderTools(); return true; }
  /* 切開：一樣大的排成每行 5 張；一大一小（例如 10＋6）就左右排 */
  function ncLay(o, vals) {
    /* 一樣的數字排成一欄一欄（每欄 5 張），不同的數字往右接著排；例如 8 張 10＋1 張 5 */
    var H = o.h, kids = [], gap = Math.round(H * 0.06), x = o.x, y = o.y + H + gap * 3, i = 0;
    while (i < vals.length) {
      var j = i; while (j < vals.length && vals[j] === vals[i]) j++;
      var cw = ncObj(vals[i], 0, 0, H).w, per = j - i > 50 ? 10 : 5;
      for (var k = i; k < j; k++) { var n = ncObj(vals[k], x + Math.floor((k - i) / per) * (cw + gap), y + ((k - i) % per) * (H + gap), H); kids.push(n); }
      x += Math.ceil((j - i) / per) * (cw + gap) + gap * 2; i = j;
    }
    var mxr = 0; kids.forEach(function (n) { mxr = Math.max(mxr, n.x + n.w); }); if (mxr > WB.W - 20) { var sh = Math.min(mxr - (WB.W - 20), kids[0].x - 20); kids.forEach(function (n) { n.x -= sh; }); }
    var mby = 0; kids.forEach(function (n) { mby = Math.max(mby, n.y + n.h); }); if (mby > WB.H - 20) { var sv = mby - (WB.H - 20); kids.forEach(function (n) { n.y = Math.max(10, n.y - sv); }); }
    return kids;
  }
  function ncTens(v) { var a = Math.abs(v), sg = v < 0 ? -1 : 1, out = []; for (var i = 0; i < Math.floor(a / 10); i++) out.push(sg * 10); if (a % 10) out.push(sg * (a % 10)); return out; }
  function ncSplitTens(o) { var vals = ncTens(o.v || 0); var kids = ncLay(o, vals); V.swapObjs([o], kids); toast('已切成 ' + Math.floor(Math.abs(o.v) / 10) + ' 張 10' + (Math.abs(o.v) % 10 ? '＋1 張 ' + Math.abs(o.v) % 10 : '')); renderTools(); }
  function ncSplitObj(o, all) {
    var vals = WB.ncSplit(o.v || 0); if (!vals.length) { toast('1 已經不能再切了'); return; }
    var kids = ncLay(o, vals);
    if (all) { var ones = [], sg = o.v < 0 ? -1 : 1; for (var q = 0; q < Math.abs(o.v); q++) ones.push(sg); kids = ncLay(o, ones); }
    var sm = {}; kids.forEach(function (k) { sm[k.v] = (sm[k.v] || 0) + 1; });
    V.swapObjs([o], kids); toast('已切成 ' + kids.length + ' 張' + (kids.length > 6 ? '：' + Object.keys(sm).sort(function (a, b) { return b - a; }).map(function (v) { return sm[v] + ' 張 ' + WB.ncTxt(+v); }).join('＋') : '：' + kids.map(function (k) { return WB.ncTxt(k.v); }).join('＋'))); renderTools();
  }
  /* 一次切好幾張：每張切出來的排成一欄一欄（每欄 5 張），放在圈選範圍的下面，不會疊在一起 */
  function ncSplitMany(list) {
    var src = list.filter(function (o) { return Math.abs(o.v) > 1; }).sort(function (a, b) { return (a.x - b.x) || (a.y - b.y); }); if (!src.length) return;
    var H = src[0].h, gap = Math.round(H * 0.06), x = Infinity, y0 = -Infinity, add = [];
    list.forEach(function (o) { x = Math.min(x, o.x); y0 = Math.max(y0, o.y + o.h); }); y0 += gap * 3;
    var x0 = Math.max(20, Math.min(x, 900)); x = x0;
    src.forEach(function (o) {
      var vals = WB.ncSplit(o.v), cw = 0, i;
      for (i = 0; i < vals.length; i++) { var n = ncObj(vals[i], 0, 0, H); cw = Math.max(cw, n.w); }
      var bw = Math.ceil(vals.length / 5) * (cw + gap), bh = Math.min(5, vals.length) * (H + gap);
      if (x + bw > WB.W - 20 && x > x0) { x = x0; y0 += 5 * (H + gap) + gap * 4; }
      if (x + bw > WB.W - 20) x = Math.max(20, WB.W - 20 - bw);
      for (i = 0; i < vals.length; i++) { var n2 = ncObj(vals[i], x + Math.floor(i / 5) * (cw + gap), y0 + (i % 5) * (H + gap), H); add.push(n2); }
      x += bw + gap * 4;
    });
    /* 超出畫布下緣就整批往上移 */
    var by = 0; add.forEach(function (n) { by = Math.max(by, n.y + n.h); });
    if (by > WB.H - 20) { var ty = Math.min(by - (WB.H - 20), Math.min.apply(null, add.map(function (n) { return n.y; })) - 20); if (ty > 0) add.forEach(function (n) { n.y = Math.round((n.y - ty) * 100) / 100; }); }
    V.swapObjs(src, add); toast('已切成 ' + add.length + ' 張'); renderTools();
  }
  function ncMerge(list) {
    var sum = 0, mx = Infinity, my = Infinity; list.forEach(function (o) { sum += +o.v || 0; mx = Math.min(mx, o.x); my = Math.min(my, o.y); });
    if (!sum || Math.abs(sum) > 9999) { toast(sum ? '加起來超過 9999，不能合成' : '加起來是 0'); return; }
    V.swapObjs(list, [ncObj(sum, mx, my, list[0].h)]); toast('🧲 合成一張 ' + WB.ncTxt(sum)); renderTools();
  }
  /* ── 分數條／分數圓：切分、聚合、約分 ── */
  function frGcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a || 1; }
  function frTxt(n, d) { return n + '/' + d; }
  function frPiece(o, n, d, cx, cy, r) {
    /* 由「中心點＋旋轉角」放一塊；分數條寬度依塊的大小，分數圓大小不變 */
    var q = WB.clone(o); q.id = WB.uid(); q.n = n; q.d = d; q.fc = WB.frColor(d); delete q.lk; delete q.gp;
    if (o.shape === 'fbar') { var unit = o.w * (o.d || 1) / (o.n || 1); q.w = Math.round(unit * n / d * 100) / 100; q.x = Math.round((cx - q.w / 2) * 100) / 100; q.y = Math.round((cy - q.h / 2) * 100) / 100; q.r = r || 0; }
    else { q.r = Math.round((((r || 0) % 360) + 360) % 360 * 1000) / 1000; }
    return q;
  }
  /* 一塊平均切成 k 份，每份的寫法：分子能整除就分母不變（12/12 切 2 份＝6/12），不能整除才擴分（12/12 切 5 份＝12/60） */
  function frPart(n, d, k) { var g = frGcd(n, k), m = k / g; return [n / g, d * m]; }
  /* 切得太細就看不到了：分數圓每塊至少 1°，分數條每塊至少 4 點寬 */
  function frTooThin(o, k) { return o.shape === 'fpie' ? 360 * (o.n || 1) / (o.d || 1) / k < 1 : o.w / k < 4; }
  function frSplitPieces(o, k) {
    var n = o.n || 1, d = o.d || 1, parts, nd, out = [];
    if (!k) { parts = n; nd = [1, d]; } else { parts = k; nd = frPart(n, d, k); }
    var th = (o.r || 0) * Math.PI / 180, cx = o.x + o.w / 2, cy = o.y + o.h / 2;
    for (var i = 0; i < parts; i++) {
      if (o.shape === 'fbar') { var off = -o.w / 2 + o.w / parts * (i + 0.5); out.push(frPiece(o, nd[0], nd[1], cx + off * Math.cos(th), cy + off * Math.sin(th), o.r || 0)); }
      else { var A = 360 * n / d, a0 = (o.r || 0) - A / 2; out.push(frPiece(o, nd[0], nd[1], 0, 0, a0 + A / parts * (i + 0.5))); }
    }
    return out;
  }
  function frSplit(o, k) {
    if (k && frTooThin(o, k)) { toast('切得太細，畫面上會看不到了'); return; }
    var out = frSplitPieces(o, k);
    V.swapObjs([o], out); toast('✂️ ' + frTxt(o.n || 1, o.d || 1) + ' 切成 ' + out.length + ' 塊 ' + frTxt(out[0].n, out[0].d)); renderTools();
  }
  /* 改成等值分數：大小不變，只換分子分母的寫法 */
  function frSetEq(o, n, d) { if (n === (o.n || 1) && d === (o.d || 1)) return; var on = o.n || 1, od = o.d || 1; V.changeById(o.id, { n: n, d: d, fc: WB.frColor(d) }); toast('🟰 ' + frTxt(on, od) + ' ＝ ' + frTxt(n, d)); renderTools(); }
  function frReduce(o) { var g = frGcd(o.n || 1, o.d || 1); if (g < 2) return; V.changeById(o.id, { n: (o.n || 1) / g, d: (o.d || 1) / g, fc: WB.frColor((o.d || 1) / g) }); toast('約分：' + frTxt(o.n, o.d) + ' ＝ ' + frTxt((o.n || 1) / g, (o.d || 1) / g)); renderTools(); }
  function frSum(list) {
    var D = 1, N = 0; list.forEach(function (o) { var d = o.d || 1; D = D / frGcd(D, d) * d; });
    list.forEach(function (o) { N += (o.n || 1) * D / (o.d || 1); });
    var g = frGcd(N, D); return { N: N, D: D, n: N / g, d: D / g };
  }
  /* 好幾塊合成一塊，結果自動約成最簡分數（1/4＋1/4＝1/2）；分數圓超過 1 時：湊得出一整圈的先合成完整的圓（1/1），剩下的扇形不動 */
  function frMerge(list) {
    var kind = list[0].shape;
    if (list.some(function (o) { return o.shape !== kind; })) { toast('分數條和分數圓不能合在一起'); return; }
    var S = frSum(list);
    if (S.D > 100000) { toast('分母太大了，不能合成'); return; }
    if (kind === 'fbar') {
      var b0 = list.slice().sort(function (a, b) { return a.x - b.x; })[0], unit = b0.w * (b0.d || 1) / (b0.n || 1), wN = unit * S.n / S.d;
      V.swapObjs(list, [frPiece(b0, S.n, S.d, b0.x + wN / 2, b0.y + b0.h / 2, 0)]); toast('🧲 合成一塊 ' + frTxt(S.n, S.d) + (S.N !== S.n ? '（' + frTxt(S.N, S.D) + ' 約分）' : '')); renderTools(); return;
    }
    if (list.some(function (o) { return Math.abs(o.w - list[0].w) > 1; })) { toast('分數圓要一樣大才能合起來'); return; }
    if (S.n <= S.d) {
      var md = function (v) { return ((v % 360) + 360) % 360; }, sOf = function (o) { return md((o.r || 0) - 180 * (o.n || 1) / (o.d || 1)); }, eOf = function (o) { return md(sOf(o) + 360 * (o.n || 1) / (o.d || 1)); };
      var srt = list.slice().sort(function (a, b) { return sOf(a) - sOf(b); }), head = srt.filter(function (o) { return !list.some(function (q) { var dd = Math.abs(md(eOf(q) - sOf(o))); return q !== o && Math.min(dd, 360 - dd) < 0.5; }); })[0] || srt[0];
      var st0 = (head.r || 0) - 180 * (head.n || 1) / (head.d || 1);
      V.swapObjs(list, [frPiece(head, S.n, S.d, 0, 0, st0 + 180 * S.n / S.d)]); toast('🧲 合成一塊 ' + frTxt(S.n, S.d) + (S.N !== S.n ? '（' + frTxt(S.N, S.D) + ' 約分）' : '')); renderTools(); return;
    }
    /* 超過 1：一次找出剛好湊成一整圈的那幾塊（用公分母算），合成 1/1；能湊幾圈就合幾圈 */
    var D = S.D, units = list.map(function (o) { return (o.n || 1) * D / (o.d || 1); }), left = list.map(function (o, i) { return i; }), circles = [], used = [];
    while (true) {
      var sumL = 0; left.forEach(function (i) { sumL += units[i]; }); if (sumL < D) break;
      var reach = {}; reach[0] = []; var found = null;
      for (var li = 0; li < left.length && !found; li++) {
        var idx = left[li], ks = Object.keys(reach).map(Number).sort(function (a, b) { return b - a; });
        for (var kk = 0; kk < ks.length; kk++) { var t = ks[kk] + units[idx]; if (t > D || reach[t]) continue; reach[t] = reach[ks[kk]].concat([idx]); if (t === D) { found = reach[t]; break; } }
      }
      if (!found) break;
      circles.push(found); left = left.filter(function (i) { return found.indexOf(i) < 0; }); found.forEach(function (i) { used.push(i); });
    }
    var add = [], rem = [];
    circles.forEach(function (grp, ci) { var f0 = list[grp[0]], q = frPiece(f0, 1, 1, 0, 0, 0); q.x = f0.x + ci * (f0.w + 30); q.y = f0.y; add.push(q); grp.forEach(function (i) { rem.push(list[i]); }); });
    if (!circles.length) {
      /* 沒有哪幾塊剛好湊成一整圈（例如 2/3＋2/3）：合成一個完整的圓＋剩下的一塊 */
      var f1 = list[0], c1 = frPiece(f1, 1, 1, 0, 0, 0), lf = S.n - S.d, ld = S.d, lg = frGcd(lf, ld); c1.x = f1.x; c1.y = f1.y; add.push(c1);
      var lp = frPiece(f1, lf / lg, ld / lg, 0, 0, 180 * lf / ld); lp.x = f1.x + f1.w + 30; lp.y = f1.y; add.push(lp); rem = list.slice();
      if (lf / ld > 1) { toast('合起來超過 2 個圓，請分次合'); return; }
    }
    V.swapObjs(rem, add);
    toast('🧲 合起來是 ' + frTxt(S.n, S.d) + '：合成 ' + add.filter(function (q) { return q.n === 1 && q.d === 1; }).length + ' 個完整的圓（1/1）' + (left.length && circles.length ? '，剩下 ' + left.length + ' 塊扇形湊不成一整圈，留在原地' : !circles.length ? '，剩下 ' + frTxt(add[1].n, add[1].d) : ''));
    renderTools();
  }
  /* 分數條／分數圓：一整組（d 塊）或只放一塊 */
  var FR_ONE = false, FR_LB = 'f';
  function addFraction(kind, d, wall) {
    toSelect();
    var list = [], gz = V.gz || 40, W = 720;
    if (kind === 'fbar') {
      var rows = wall ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [d], bh = wall ? 52 : 64, c = center(W, bh * rows.length);
      if (V.bg) { c.x = Math.round(c.x / gz) * gz; c.y = Math.round(c.y / gz) * gz; }
      rows.forEach(function (dd, ri) {
        var n = FR_ONE && !wall ? 1 : dd;
        for (var i = 0; i < n; i++) list.push({ id: WB.uid(), k: 'g', by: 'T', shape: 'fbar', d: dd, n: 1, lb: FR_LB, x: c.x + W / dd * i, y: c.y + bh * ri, w: W / dd, h: bh, r: 0, fx: false, fill: true, fc: WB.frColor(dd), op: 1, sc: '#ffffff', sw: 2 });
      });
    } else {
      var D2 = 320, c2 = center(D2, D2);
      if (V.bg) { c2.x = Math.round((c2.x + D2 / 2) / gz) * gz - D2 / 2; c2.y = Math.round((c2.y + D2 / 2) / gz) * gz - D2 / 2; }
      var n2 = FR_ONE ? 1 : d;
      for (var j = 0; j < n2; j++) list.push({ id: WB.uid(), k: 'g', by: 'T', shape: 'fpie', d: d, n: 1, lb: FR_LB === 'deg' || FR_LB !== 'deg' ? FR_LB : 'f', x: c2.x, y: c2.y, w: D2, h: D2, ar: true, r: Math.round(360 / d * j * 1000) / 1000, fx: false, fill: true, fc: WB.frColor(d), op: 1, sc: '#ffffff', sw: 2 });
    }
    V.addObjs(list);
    if (list.length > 1) V.setMulti(list.map(function (o) { return o.id; }));
    renderTools();
  }
  function insertPanel(anchor) {
    openPop(anchor, function (p) {
      p.classList.add('ins-pop');
      p.appendChild(el('div', 'pop-l tag t1', '📝 便利貼（點顏色就貼上）'));
      var r = el('div', 'pop-row');
      NOTE_COLORS.forEach(function (c) { var b = btn('note-sw', c[1], function () { closePop(); addNote(c[0]); }); b.style.background = c[0]; r.appendChild(b); });
      p.appendChild(r);
      p.appendChild(el('div', 'pop-l tag t2', '🔤 文字・連結・影片'));
      r = el('div', 'pop-row');
      r.appendChild(btn('btn', '🔤 橫式文字', function () { closePop(); addText('', false); }));
      r.appendChild(btn('btn', '↕️ 直式文字', function () { closePop(); addText('', true); }));
      r.appendChild(btn('btn', '🔗 連結', function () { closePop(); addLinkBox(); }));
      r.appendChild(btn('btn', '🎬 影片（網址）', function () { closePop(); addLinkBox(true); }));
      r.appendChild(btn('btn', '🎬 上傳網頁動畫（.html）', function () { closePop(); var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.html,.htm,text/html'; inp.onchange = function () { if (inp.files[0]) addHtmlFile(inp.files[0]); }; inp.click(); }));
      r.appendChild(btn('btn', '🎞 上傳影片檔', function () { closePop(); var inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'video/*,.mp4,.mov,.webm'; inp.onchange = function () { if (inp.files[0]) addVideoFile(inp.files[0]); }; inp.click(); }));
      p.appendChild(r);
      p.appendChild(el('div', 'pop-l tag t3', '🖼️ 圖片'));
      r = el('div', 'pop-row');
      r.appendChild(btn('btn', '🖼️ 選擇圖片檔', function () { closePop(); $('file-in').click(); }));
      r.appendChild(btn('btn', '📋 貼上（Ctrl+V）', function () { closePop(); pasteButton(); }));
      r.appendChild(btn('btn', '📄 匯入 PDF／多張圖片成頁面', function () { closePop(); $('pdf-in').click(); }));
      p.appendChild(r);
      p.appendChild(el('div', 'pop-l tag t5', '📐 教具（放上去可以拖、縮放、旋轉）'));
      r = el('div', 'pop-row');
      [['ruler', '📏 直尺'], ['protr', IC_PROTR + ' 量角器'], ['sq45', IC_SQ45 + ' 三角板 45°'], ['sq30', IC_SQ30 + ' 三角板 30°60°'], ['numline', '↔️ 數線'], ['clock', '🕒 時鐘'], ['angle', '∠ 角度'], ['compass', '⟟ 圓規']].forEach(function (b) { r.appendChild(btn('btn', b[1], function () { closePop(); addAid(b[0]); })); });
      p.appendChild(r);
      p.appendChild(el('div', 'pop-l tag t5', '🍰 分數（點分母就放上去；條和圓靠近同類會自動吸附對齊）'));
      p.appendChild(el('div', 'pop-sub', '分數條（一整條切成幾塊）')); r = el('div', 'pop-row'); r.appendChild(el('span', '', '分數條'));
      for (var fd = 1; fd <= 12; fd++) (function (d) { var b = btn('btn sm', d === 1 ? '1' : '1/' + d, function () { closePop(); addFraction('fbar', d); }); b.style.background = WB.frColor(d); b.style.color = '#fff'; r.appendChild(b); })(fd);
      r.appendChild(btn('btn sm', '🧱 整面分數牆', function () { closePop(); addFraction('fbar', 0, true); }));
      p.appendChild(r);
      p.appendChild(el('div', 'pop-sub', '分數圓（一整個圓切成幾塊扇形）')); r = el('div', 'pop-row'); r.appendChild(el('span', '', '分數圓'));
      for (var fd2 = 1; fd2 <= 12; fd2++) (function (d) { var b = btn('btn sm', d === 1 ? '1' : '1/' + d, function () { closePop(); addFraction('fpie', d); }); b.style.background = WB.frColor(d); b.style.color = '#fff'; r.appendChild(b); })(fd2);
      p.appendChild(r);
      p.appendChild(el('div', 'pop-sub', '放法與標示')); 
      r = el('div', 'pop-row');
      r.appendChild(btn('btn sm' + (!FR_ONE ? ' primary' : ''), '放一整組', function () { FR_ONE = false; insertPanel(anchor); }));
      r.appendChild(btn('btn sm' + (FR_ONE ? ' primary' : ''), '只放一塊', function () { FR_ONE = true; insertPanel(anchor); }));
      r.appendChild(el('span', '', '標示'));
      [['f', '½'], ['%', '%'], ['d', '0.5'], ['deg', '角度°'], ['h', '隱藏']].forEach(function (z) { r.appendChild(btn('btn sm' + (FR_LB === z[0] ? ' primary' : ''), z[1], function () { FR_LB = z[0]; insertPanel(anchor); })); });
      p.appendChild(r);
      p.appendChild(el('div', 'pop-l tag t5', '🔢 數位（數字方塊、連結方塊、數位框架、位值板、數位卡片、展開數字卡）'));
      p.appendChild(el('div', 'pop-sub', '🟧 數字方塊（選取按「⋯」拆開；圈選 10 個可以合起來）')); r = el('div', 'pop-row'); r.appendChild(el('span', '', '平面方塊'));
      [1, 10, 100].forEach(function (u) { var b = btn('btn sm', String(u), function () { closePop(); addBlock(u, false); }); b.style.background = WB.B10_COL[u]; b.style.color = '#fff'; r.appendChild(b); });
      p.appendChild(r); r = el('div', 'pop-row'); r.appendChild(el('span', '', '立體方塊'));
      [1, 10, 100, 1000].forEach(function (u) { var b = btn('btn sm', String(u), function () { closePop(); addBlock(u, true); }); b.style.background = WB.B10_COL[u]; b.style.color = '#fff'; r.appendChild(b); });
      p.appendChild(r);
      p.appendChild(el('div', 'pop-sub', '🧊 自訂長方體')); r = el('div', 'pop-row'); r.appendChild(el('span', '', '長×高×寬（各 1～10）'));
      CUB.forEach(function (v0, ix) { var ci = el('input', 'num'); ci.type = 'number'; ci.min = 1; ci.max = 10; ci.value = v0; ci.style.width = '52px'; ci.onchange = function () { CUB[ix] = Math.max(1, Math.min(10, Math.round(+ci.value) || 1)); ci.value = CUB[ix]; }; r.appendChild(ci); if (ix < 2) r.appendChild(el('span', '', '×')); });
      var cb0 = btn('btn sm', '放上去', function () { closePop(); addCuboid(); }); cb0.style.background = '#15aabf'; cb0.style.color = '#fff'; r.appendChild(cb0);
      p.appendChild(r);
      p.appendChild(el('div', 'pop-sub', '🔗 連結方塊（點顏色放 1 個，靠近會接起來）')); r = el('div', 'pop-row');
      LC_COLS.forEach(function (c) { var b = btn('btn sm', '■', function () { closePop(); addLcube(c, 1); }); b.style.color = c; b.style.fontSize = '20px'; r.appendChild(b); });
      r.appendChild(btn('btn sm', '一次放 10 個', function () { closePop(); addLcube(LC_COLS[0], 10); }));
      p.appendChild(r);
      p.appendChild(el('div', 'pop-sub', '▦ 數位框架＋計數圓片（圓片拖進框會自動排好）')); r = el('div', 'pop-row'); r.appendChild(el('span', '', '框架'));
      [['5 格', 5, 1], ['10 格', 5, 2], ['20 格', 10, 2]].forEach(function (z) { r.appendChild(btn('btn sm', '▦ ' + z[0], function () { closePop(); addTframe(z[1], z[2]); })); });
      r.appendChild(el('span', '', '　圓片'));
      CTR_COLS.forEach(function (c) { var b = btn('btn sm', '●', function () { closePop(); addCtr(c); }); b.style.color = c; b.style.fontSize = '20px'; r.appendChild(b); });
      p.appendChild(r);
      p.appendChild(el('div', 'pop-sub', '🟪 位值板＋正負圓點（教進位、借位：圓點拉到哪一欄就變成那個數）')); r = el('div', 'pop-row'); r.appendChild(el('span', '', '位值板'));
      [['百十個', 3], ['十個', 2], ['千百十個', 4], ['萬千百十個', 5]].forEach(function (z) { r.appendChild(btn('btn sm', '🟪 ' + z[0], function () { closePop(); addPvt(z[1]); })); });
      r.appendChild(el('span', '', '　圓點'));
      [[false, '#1c7ed6', '● 正'], [true, '#d6336c', '● 負']].forEach(function (z) { var b = btn('btn sm', z[2], function () { closePop(); addPvd(z[0]); }); b.style.background = z[1]; b.style.color = '#fff'; r.appendChild(b); });
      p.appendChild(r);
      p.appendChild(el('div', 'pop-sub', '🔢 數位卡片（可以切分、圈選聚合）')); r = el('div', 'pop-row');
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 100, 1000].forEach(function (v) { var b = btn('btn sm', WB.ncTxt(v), function () { closePop(); addNcard(v); }); b.style.background = WB.ncCol(v); b.style.color = '#fff'; r.appendChild(b); });
      var nci = el('input', 'num'); nci.type = 'text'; nci.value = NCN; nci.style.width = '64px'; nci.oninput = function () { NCN = nci.value; };
      var ncGo = function () { if (addNcard(nci.value)) closePop(); }; nci.onkeydown = function (ev) { if (ev.key === 'Enter') ncGo(); };
      r.appendChild(nci); r.appendChild(btn('btn sm primary', '放上去', ncGo));
      p.appendChild(r);
      p.appendChild(el('div', 'pop-sub', '🃏 展開數字卡（555 ⇄ 500＋50＋5）')); r = el('div', 'pop-row'); r.appendChild(el('span', '', '數字 0～9999'));
      var pvi = el('input', 'num'); pvi.type = 'text'; pvi.value = PVN; pvi.style.width = '80px'; pvi.oninput = function () { PVN = pvi.value; };
      var pvGo = function () { if (addPvc(pvi.value)) closePop(); };
      pvi.onkeydown = function (ev) { if (ev.key === 'Enter') pvGo(); };
      r.appendChild(pvi); r.appendChild(btn('btn sm primary', '放上去', pvGo));
      p.appendChild(r);
      p.appendChild(el('div', 'pop-l tag t5', '🈶 國字注音格（綠線，只能等比縮放）'));
      r = el('div', 'pop-row');
      r.appendChild(btn('btn sm', '－', function () { ZYN = Math.max(1, ZYN - 1); insertPanel(anchor); }));
      r.appendChild(el('b', 'zyn', ZYN + ' 格'));
      r.appendChild(btn('btn sm', '＋', function () { ZYN = Math.min(12, ZYN + 1); insertPanel(anchor); }));
      r.appendChild(btn('btn primary', '貼上', function () { closePop(); addZyCell(ZYN); }));
      p.appendChild(r);
      p.appendChild(el('div', 'pop-l tag t4', '▦ 畫布背景（移動物件時會對齊格子）'));
      r = el('div', 'pop-row');
      BGS.forEach(function (b) { r.appendChild(btn('btn' + ((V.bg || '') === b[0] ? ' primary' : ''), b[1], function () { closePop(); setBg(bgWithSize(b[0], V.gz)); })); });
      p.appendChild(r);
      if (V.bg === 'dots' || V.bg === 'grid') {
        r = el('div', 'pop-row'); r.appendChild(el('span', '', '格子間距'));
        var zi = 0; BGZ.forEach(function (z, i) { if (z <= V.gz + 0.001) zi = i; });
        r.appendChild(btn('btn sm', '－ 變密', function () { setGridSize(V.bg, V.gz > BGZ[zi] + 0.001 ? BGZ[zi] : BGZ[Math.max(0, zi - 1)]); insertPanel(anchor); }));
        r.appendChild(el('b', 'zyn', +V.gz.toFixed(1) + (Math.abs(V.gz - 40) < 0.001 ? '（標準）' : '')));
        r.appendChild(btn('btn sm', '＋ 變疏', function () { setGridSize(V.bg, BGZ[Math.min(BGZ.length - 1, zi + 1)]); insertPanel(anchor); }));
        if (Math.abs(V.gz - 40) > 0.001) r.appendChild(btn('btn sm', '回標準', function () { setGridSize(V.bg, 40); insertPanel(anchor); }));
        p.appendChild(r);
        r = el('div', 'pop-row'); r.appendChild(el('span', '', V.bg === 'dots' ? '格點濃淡' : '格線濃淡'));
        [[1, '最淡'], [2, '淡'], [3, '標準'], [4, '濃'], [5, '較濃'], [6, '最濃']].forEach(function (lv) {
          r.appendChild(btn('btn sm' + (V.glv === lv[0] ? ' primary' : ''), lv[1], function () { setBg(bgStr(V.bg, V.gz, lv[0])); insertPanel(anchor); }));
        });
        p.appendChild(r);
      }
      p.appendChild(btn('mi', '🔤 字型庫（上傳、刪除字型）', function () { closePop(); fontLibModal(); }));
      p.appendChild(el('div', 'pop-l tag t4', '🎨 畫布底色（這一頁；底色太深時請把筆改成淺色）'));
      p.appendChild(swatches(['#ffffff', '#fff8e1', '#fffde7', '#e8f5e9', '#e3f2fd', '#fce4ec', '#f3e5f5', '#eceff1', '#37474f', '#1b1b1b'], V.bc || '#ffffff', function (c) { closePop(); bcAsk(c === '#ffffff' ? '' : c); }));
      p.appendChild(btn('btn sm', '↺ 改回白色', function () { closePop(); bcAsk(''); }));
      p.appendChild(el('div', 'pop-l', '學生能不能貼便利貼，在「📋 任務指派」每一組設定。'));
    });
  }
  function notePanel(anchor) {
    openPop(anchor, function (p) {
      p.appendChild(el('div', 'pop-h', '📝 貼一張便利貼'));
      var r = el('div', 'pop-row');
      NOTE_COLORS.forEach(function (c) { var b = btn('note-sw', c[1], function () { closePop(); addNote(c[0]); }); b.style.background = c[0]; r.appendChild(b); });
      p.appendChild(r);
      p.appendChild(el('div', 'pop-l', '學生能不能貼便利貼，在「📋 任務指派」每一組設定。'));
    });
  }

  /* 物件右鍵選單 */
  var KIND = { i: '🖼️ 圖片', t: '🔤 文字框', g: '🔷 圖形', n: '📝 便利貼', v: '🎬 影片' };
  /* 畫布空白處按右鍵：貼上 */
  function blankMenu(x, y) {
    closePop(); if (V.sel) V.select(null); if (V.multi) V.setMulti(null);
    openPopAt(x, y, function (m) {
      m.classList.add('menu');
      var h = el('div', 'pop-h'); h.appendChild(el('span', '', '畫布')); m.appendChild(h);
      var M = m; m = el('div', 'msec'); m.appendChild(el('div', 'pop-l tag t2', '📋 貼上')); M.appendChild(m);
      if (objClip) m.appendChild(btn('mi', '📋 貼上物件（' + objClip.objs.length + ' 個，' + (objClip.cut ? '剛剪下的' : '剛拷貝的') + '）', function () { closePop(); pasteObjs(); }));
      m.appendChild(btn('mi', '🖼 貼上剪貼簿裡的圖片或文字', function () { closePop(); pasteButton(); }));
      if (!objClip) m.appendChild(el('div', 'pop-l', '想把物件搬到別頁：先選取物件按「剪下」或「拷貝」，再到那一頁的空白處按右鍵「貼上」。'));
      m = M;
    });
  }
  /* ---------- 複製格式（格式刷）：文字框 → 文字框 ---------- */
  var fmtArmed = false, fmtSrc = null, fmtT = null, fmtBox = false;
  try { fmtBox = localStorage.getItem('wb-fmtbox') === '1'; } catch (e) {}
  function fmtBoxSet(v) { fmtBox = !!v; try { localStorage.setItem('wb-fmtbox', fmtBox ? '1' : '0'); } catch (e) {} }
  var FMT_BOX = { t: ['bd', 'bw'], n: ['c'], g: ['sc', 'sw', 'fill', 'fc', 'op'] };
  function fmtIsText(o) { return !!o && (o.k === 't' || o.k === 'n' || (o.k === 'g' && o.shape !== 'zycell')); }
  function fmtColKey(o) { return o.k === 't' ? 'c' : o.k === 'g' ? 'tc' : ''; }
  function fmtFromObj(o) {
    var r0 = null; (o.rt || []).some(function (ln) { return (ln || []).some(function (r) { if (r && r.t) { r0 = r; return true; } return false; }); });
    var ck = fmtColKey(o);
    var bx = { k: o.k }; (FMT_BOX[o.k] || []).forEach(function (f) { bx[f] = o[f]; });
    return { box: bx, obj: { fs: o.fs || 0, ff: o.ff || '', lh: o.lh || 0, al: o.al || '', col: ck ? (o[ck] || '') : '' },
      run: { b: !!(r0 && r0.b), i: !!(r0 && r0.i), u: !!(r0 && r0.u), c: (r0 && r0.c) || '', h: (r0 && r0.h) || '', f: (r0 && r0.f) || '' } };
  }
  function fmtApply(o, F) {
    if (!fmtIsText(o) || !F) return false;
    var R = F.run || {}, flags = !!(R.b || R.i || R.u || R.c || R.h || R.f), patch = {};
    if (F.obj) { patch.fs = F.obj.fs || 0; patch.ff = F.obj.ff || ''; patch.lh = F.obj.lh || 0; patch.al = F.obj.al || ''; patch.als = null; var ck = fmtColKey(o); if (ck && F.obj.col) patch[ck] = F.obj.col; }
    var lines = o.rt || String(o.txt || '').split('\n').map(function (l) { return l ? [{ t: l }] : []; });
    var hasFr = lines.some(function (ln) { return (ln || []).some(function (r) { return r && r.fr; }); });   /* 直式分數要留著 */
    patch.rt = (flags || hasFr) ? lines.map(function (ln) { return (ln || []).map(function (r) { var q = { t: r.t }; if (r.fr) q.fr = 1; if (R.b) q.b = 1; if (R.i) q.i = 1; if (R.u) q.u = 1; if (R.c) q.c = R.c; if (R.h) q.h = R.h; if (R.f) q.f = R.f; return q; }); }) : null;
    if (fmtBox && F.box && F.box.k === o.k) (FMT_BOX[o.k] || []).forEach(function (f) { patch[f] = F.box[f] === undefined ? null : F.box[f]; });
    if (V.sel !== o.id) V.select(o.id);
    V.change(patch); return true;
  }
  function fmtHint(on) {
    var h = $('fmt-hint'); document.body.classList.toggle('fmt-armed', !!on);
    if (!on) { if (h) h.remove(); return; }
    if (h) return; h = el('div', ''); h.id = 'fmt-hint';
    h.appendChild(el('span', '', '🖌 已複製格式，點要套用的文字框（Esc 取消）'));
    var tb = btn('btn sm', '', function () { fmtBoxSet(!fmtBox); tb.textContent = fmtBox ? '✅ 連框線、底色一起' : '☐ 連框線、底色一起'; });
    tb.textContent = fmtBox ? '✅ 連框線、底色一起' : '☐ 連框線、底色一起'; h.appendChild(tb);
    h.appendChild(btn('btn sm', '✕ 取消', function () { fmtDisarm(); }));
    document.body.appendChild(h);
  }
  function fmtDisarm() { fmtArmed = false; clearTimeout(fmtT); fmtHint(false); }
  function fmtPick(o) {   /* 複製格式後，點到另一個文字框：稍等一下（要是接著雙擊編輯就不整框套用），再套上去 */
    if (!fmtArmed || !fmtIsText(o) || o.id === fmtSrc) return;
    clearTimeout(fmtT); fmtT = setTimeout(function () { if (!fmtArmed || V.sel !== o.id) return; var t = V.find(o.id); if (t && !t.lk && fmtApply(t, V.fmtClip)) { toast('🖌 已套用格式'); fmtDisarm(); } else if (t && t.lk) toast('這個文字框被鎖住了，不能改'); }, 420);
  }
  function objMenu(o, x, y) {
    if (!o) { blankMenu(x, y); return; }
    if (tool.mode !== 'select') setMode('select');
    if (V.sel !== o.id) V.select(o.id);
    o = V.find(o.id); if (!o) return;
    var p = openPopAt(x, y, function (m) {
      m.classList.add('menu', 'objmenu');
      function row() { var r = el('div', 'pop-row'); m.appendChild(r); return r; }
      function again() { var n = V.find(o.id); if (n) objMenu(n, x, y); else closePop(); renderTools(); }
      function chg(patch) { V.change(patch); again(); }
      var h = el('div', 'pop-h'); h.appendChild(el('span', '', KIND[o.k] || '物件')); m.appendChild(h);
      /* 分類區塊：go(代號, 標題) 之後的列都放進那個區塊；區塊依第一次出現的順序排列 */
      var M = m, SECS = {}, NUMK = o.k === 'g' && /^(b10|lcube|pvc|tframe|ctr|ncard|pvt|pvd)$/.test(o.shape);
      function go(key, title, tone) { if (!SECS[key]) { var s = el('div', 'msec'); s.appendChild(el('div', 'pop-l tag ' + (tone || 't2'), title)); SECS[key] = s; M.appendChild(s); } m = SECS[key]; }
      go('lock', '🔒 鎖定', 't1');
      m.appendChild(btn('mi' + (o.lk ? ' on' : ''), o.lk ? '🔓 解除鎖定這個物件' : '🔒 鎖定這個物件（不會被移動或修改）', function () { chg({ lk: !o.lk }); }));
      if (!o.lk) {
        m.appendChild(btn('mi' + (o.ls ? ' on' : ''), o.ls ? '📐 解除「只鎖大小和樣式」' : '📐 只鎖大小和樣式（還是可以移動）', function () { chg({ ls: !o.ls }); }));
        m.appendChild(btn('mi' + (o.cs ? ' on' : ''), o.cs ? '♾️ 取消「拖拉複製」' : '♾️ 設成拖拉複製（它留在原地，拖一個出來就多一個）', function () { chg({ cs: !o.cs }); }));
      }
      if (o.lk) m.appendChild(el('div', 'pop-l', '解除鎖定後才能移動、縮放、修改。'));
      else if (o.cs) m.appendChild(el('div', 'pop-l', '這個物件會固定在原地。從它身上往外拖，就會拖出一個一模一樣的新物件，可以一直拖。點一下它再按左上角的 ♾️ 或「⋯」可以取消。'));
      else if (o.ls) m.appendChild(el('div', 'pop-l', '現在只能移動，不能縮放、旋轉、改字或改樣式；解除後才能修改。'));
      go('base', '⚙️ 基本設定', 't0');
      var lyr = row(); lyr.appendChild(el('span', '', '圖層'));
      [['⤒ 置頂', 'front'], ['↑ 上移', 'up'], ['↓ 下移', 'down'], ['⤓ 置底', 'back']].forEach(function (z) { lyr.appendChild(btn('btn sm', z[0], function () { V.reorder([o.id], z[1]); again(); })); });
      lyr.appendChild(btn('btn sm', '🗂', function () { closePop(); if (!layerBox) layersPanel(); }));
      if (o.k !== 's') m.appendChild(btn('mi' + (o.hd ? ' on' : ''), o.hd ? '👁 揭曉給學生看' : '🙈 先隱藏（學生看不到，之後再揭曉）', function () { chg({ hd: o.hd ? false : true }); }));
      if (o.txt && /^[tng]$/.test(o.k)) m.appendChild(btn('mi', '🔊 唸讀這個物件', function () { closePop(); ttsSpeakObj(o); }));
      if (o.lk) return;
      if (o.cs) return;
      if (o.ls) {
        go('zcp', '📋 複製、刪除', 't5'); var rls = row();
        rls.appendChild(btn('btn sm', '📄 原頁複製', function () { var n = WB.clone(o); n.id = WB.uid(); n.x += 40; n.y += 40; closePop(); V.addObj(n); renderTools(); }));
        var dls = btn('btn sm danger', '🗑 刪除', function () { closePop(); V.deleteSel(); renderTools(); }); dls.style.marginLeft = 'auto'; rls.appendChild(dls);
        return;
      }
      if (o.k === 'g' && (o.shape === 'clock' || o.shape === 'numline')) {
        if (o.shape === 'clock') go('ck1', '🕒 時間設定', 't2'); else go('nl1', '↔️ 範圍與每格', 't2');
        var ra = row();
        if (o.shape === 'clock') {
          /* 一律用總秒數加減：分－5 在 3:00 會變成 2:55，時針跟著往回走 */
          var T = WB.clockSec(o), addT = function (d) { chg({ ts: (((T + d) % 86400) + 86400) % 86400 }); };
          ra.appendChild(btn('btn sm', '時－', function () { addT(-3600); }));
          ra.appendChild(btn('btn sm', '時＋', function () { addT(3600); }));
          ra.appendChild(btn('btn sm', '分－5', function () { addT(-300); }));
          ra.appendChild(btn('btn sm', '分－1', function () { addT(-60); }));
          ra.appendChild(btn('btn sm', '分＋1', function () { addT(60); }));
          ra.appendChild(btn('btn sm', '分＋5', function () { addT(300); }));
          if ((o.hs || 'hm').indexOf('s') >= 0) { ra.appendChild(btn('btn sm', '秒－1', function () { addT(-1); })); ra.appendChild(btn('btn sm', '秒＋1', function () { addT(1); })); }
          m.appendChild(el('div', 'pop-l', '（選取時鐘後也可以直接拖指針尖端的黃點，其他指針會跟著動）'));
          var rti = row(); rti.appendChild(el('span', '', '輸入時間'));
          var tin = el('input', 'num'); tin.type = 'text'; tin.placeholder = '例如 3:05、15:40、下午 2:30'; tin.style.width = '180px';
          var tApply = function () {
            var t = tin.value.trim().replace(/：/g, ':').replace(/點/g, ':').replace(/分/g, ':').replace(/秒/g, ''), pm = /下午|晚上|pm/i.test(t), am = /上午|早上|am/i.test(t);
            var mm2 = /(\d{1,2})\s*:\s*(\d{1,2})?(?:\s*:\s*(\d{1,2}))?/.exec(t) || /(\d{1,2})()()/.exec(t);
            if (!mm2) { toast('看不懂這個時間，請打像 3:05 或 15:40'); return; }
            var hh = +mm2[1], mi = +(mm2[2] || 0), se = +(mm2[3] || 0);
            if (hh > 23 || mi > 59 || se > 59) { toast('時間超出範圍'); return; }
            if (pm && hh < 12) hh += 12; if (am && hh === 12) hh = 0;
            chg({ ts: hh * 3600 + mi * 60 + se });
          };
          tin.onkeydown = function (ev) { if (ev.key === 'Enter') tApply(); };
          rti.appendChild(tin); rti.appendChild(btn('btn sm primary', '設定', tApply));
          var rq = row(); rq.appendChild(el('span', '', '🎲 隨機出題'));
          [['整點', 60], ['半點', 30], ['5 分', 5], ['1 分', 1]].forEach(function (z) { rq.appendChild(btn('btn sm', z[0], function () { var step = z[1] * 60, n = Math.floor(43200 / step), t = Math.floor(Math.random() * n) * step; if (t === T % 43200) t = (t + step) % 43200; var pt = { ts: t, es: null }; if ((o.dm || 'a') !== 'a') pt.dh = true; chg(pt); })); });
          if ((o.dm || 'a') !== 'a') rq.appendChild(btn('btn sm' + (o.dh ? ' primary' : ''), o.dh ? '🙈 數位已蓋住（點開）' : '🙈 蓋住數位答案', function () { chg({ dh: !o.dh }); }));
          m.appendChild(el('div', 'pop-l', '（數位時鐘蓋住時，選取時鐘後點黃色方塊也能翻開；點數字可以再蓋住）'));
          go('ck2', '📐 數學輔助（夾角、經過時間、刻度角度）', 't3');
          var rha = row(); rha.appendChild(el('span', '', '兩針夾角'));
          rha.appendChild(btn('btn sm' + (o.ha ? ' primary' : ''), o.ha ? '☑ 顯示' : '☐ 顯示', function () { chg({ ha: !o.ha }); }));
          var rel2 = row(); rel2.appendChild(el('span', '', '⏱ 經過時間'));
          rel2.appendChild(btn('btn sm' + (o.es != null ? ' primary' : ''), o.es != null ? '重新從現在算起' : '把現在設成開始時間', function () { chg({ es: T }); }));
          if (o.es != null) { var e0 = o.es, ph = function (v) { return (v < 10 ? '0' : '') + v; }; rel2.appendChild(el('span', '', '開始 ' + (Math.floor(e0 / 3600) % 24) + ':' + ph(Math.floor(e0 / 60) % 60))); rel2.appendChild(btn('btn sm', '清除', function () { chg({ es: null }); })); }
          m.appendChild(el('div', 'pop-l', '（設好開始時間後，撥指針或按分＋5，鐘面會塗出經過的範圍並寫「經過幾小時幾分」；60 分鐘內塗分針走過的、超過就塗時針走過的）'));
          go('ck3', '🎨 鐘面外觀', 't1');
          var ron = row(); ron.appendChild(el('span', '', '外圈數字'));
          [['', '不要'], ['min', '分鐘 0、5、10…55'], ['24', '24 時制 13～24']].forEach(function (z) { ron.appendChild(btn('btn sm' + ((o.on || '') === z[0] ? ' primary' : ''), z[1], function () { chg({ on: z[0] }); })); });
          var rtk = row(); rtk.appendChild(el('span', '', '進階鐘面'));
          [['all', '全部刻度'], ['hour', '只留整點刻度'], ['none', '不要刻度']].forEach(function (z) { rtk.appendChild(btn('btn sm' + ((o.tk || 'all') === z[0] ? ' primary' : ''), z[1], function () { chg({ tk: z[0] }); })); });
          rtk.appendChild(btn('btn sm' + (o.nn ? ' primary' : ''), o.nn ? '☑ 拿掉 1～12' : '☐ 拿掉 1～12', function () { chg({ nn: !o.nn }); }));
          go('ck2');
          var rga = row(); rga.appendChild(el('span', '', '刻度角度'));
          rga.appendChild(btn('btn sm' + (o.ga ? ' primary' : ''), o.ga ? '☑ 顯示' : '☐ 顯示', function () { chg({ ga: !o.ga }); }));
          if (o.ga) {
            rga.appendChild(btn('btn sm' + (o.gd !== 'ccw' ? ' primary' : ''), '往右數（順時針）', function () { chg({ gd: 'cw' }); }));
            rga.appendChild(btn('btn sm' + (o.gd === 'ccw' ? ' primary' : ''), '往左數（逆時針）', function () { chg({ gd: 'ccw' }); }));
            rga.appendChild(btn('btn sm' + (o.g5 !== false ? ' primary' : ''), '每 5 小格（30°）', function () { chg({ g5: true }); }));
            rga.appendChild(btn('btn sm' + (o.g5 === false ? ' primary' : ''), '每 1 小格（6°）', function () { chg({ g5: false }); }));
            var rg0 = row(); rg0.appendChild(el('span', '', '起點在第幾分的刻度（0～59，紅色 0°）'));
            var g0i = el('input', 'num'); g0i.type = 'number'; g0i.min = 0; g0i.max = 59; g0i.value = o.g0 || 0; g0i.style.width = '64px';
            var g0Apply = function () { var v = Math.round(+g0i.value); if (isNaN(v)) return; chg({ g0: ((v % 60) + 60) % 60 }); };
            g0i.onkeydown = function (ev) { if (ev.key === 'Enter') g0Apply(); };
            rg0.appendChild(g0i); rg0.appendChild(btn('btn sm', '套用', g0Apply));
            rg0.appendChild(btn('btn sm', '起點＝分針', function () { chg({ g0: Math.round(T / 60) % 60 }); }));
            rg0.appendChild(btn('btn sm', '起點＝時針', function () { chg({ g0: Math.round((T % 43200) / 720) % 60 }); }));
          }
          go('ck3');
          var rk1 = row(); rk1.appendChild(el('span', '', '顯示'));
          [['a', '🕒 一般時鐘'], ['d', '🔢 數位時鐘'], ['b', '兩種對照']].forEach(function (z) { rk1.appendChild(btn('btn sm' + ((o.dm || 'a') === z[0] ? ' primary' : ''), z[1], function () { var nh = z[0] === 'a' ? o.w : z[0] === 'b' ? Math.round(o.w * 1.32) : Math.round(o.w * 0.32), cy = o.y + o.h / 2; chg({ dm: z[0], h: nh, y: Math.round(cy - nh / 2) }); })); });
          var rk2 = row(); rk2.appendChild(el('span', '', '指針'));
          var hsv = o.hs == null ? 'hm' : o.hs;
          [['h', '時針'], ['m', '分針'], ['s', '秒針（紅色）']].forEach(function (z) { var on = hsv.indexOf(z[0]) >= 0; rk2.appendChild(btn('btn sm' + (on ? ' primary' : ''), (on ? '☑ ' : '☐ ') + z[1], function () { var nv = on ? hsv.replace(z[0], '') : hsv + z[0]; chg({ hs: ['h', 'm', 's'].filter(function (c) { return nv.indexOf(c) >= 0; }).join('') }); })); });
          if ((o.dm || 'a') !== 'a') {
            var rk3 = row(); rk3.appendChild(el('span', '', '數位'));
            rk3.appendChild(btn('btn sm' + (!o.h24 ? ' primary' : ''), '12 小時制', function () { chg({ h24: false }); }));
            rk3.appendChild(btn('btn sm' + (o.h24 ? ' primary' : ''), '24 小時制', function () { chg({ h24: true }); }));
            if (!o.h24) rk3.appendChild(btn('btn sm' + (o.dp ? ' primary' : ''), (o.dp ? '☑' : '☐') + ' 顯示上午／下午', function () { chg({ dp: !o.dp }); }));
          }
        } else {
          var nn = o.nmin == null ? 0 : o.nmin, nx = o.nmax == null ? 10 : o.nmax, ns = o.st || 1, chg0 = chg;
          var cntN = Math.max(1, Math.min(60, Math.floor((nx - nn) / ns + 1e-9)));
          /* 有格點／格線背景（或數線已對齊格子）：改範圍後維持每一小段是整數格 */
          chg = function (pt) { if ((V.bg || o.gs) && !o.r) { var q = {}; for (var k0 in o) q[k0] = o[k0]; for (var k1 in pt) q[k1] = pt[k1]; var g = V.numGrid(q); for (var k2 in g) pt[k2] = g[k2]; } chg0(pt); };
          ra.appendChild(btn('btn sm', '起點－', function () { chg({ nmin: nn - ns }); }));
          ra.appendChild(btn('btn sm', '起點＋', function () { if (nn + ns < nx) chg({ nmin: nn + ns }); }));
          ra.appendChild(btn('btn sm', '終點－', function () { if (nx - ns > nn) chg({ nmax: nx - ns }); }));
          ra.appendChild(btn('btn sm', '終點＋', function () { chg({ nmax: nx + ns }); }));
          var rb = row();
          [['每格 1', 1], ['每格 2', 2], ['每格 5', 5], ['每格 10', 10], ['每格 0.5', 0.5, 'd'], ['每格 0.1', 0.1, 'd']].forEach(function (z) { rb.appendChild(btn('btn sm' + (Math.abs(ns - z[1]) < 1e-9 && !(z[2] && (o.lf === 'f' || o.lf === 'm')) ? ' primary' : ''), z[0], function () { var pt = { st: z[1], nmax: Math.round((nn + cntN * z[1]) * 1e6) / 1e6 }; if (z[2]) pt.lf = ''; chg(pt); })); });
          var rb2 = row(); rb2.appendChild(el('span', '', '分數'));
          [2, 3, 4, 5, 6, 7, 8, 9, 10].forEach(function (d) { var v = 1 / d, on = Math.abs(ns - v) < 1e-9 && (o.lf === 'f' || o.lf === 'm' || o.lf === 'b'); rb2.appendChild(btn('btn sm' + (on ? ' primary' : ''), '每格 1/' + d, function () { var pt = { st: v, nmax: Math.round((nn + cntN * v) * 1e6) / 1e6 }; if (o.lf !== 'f' && o.lf !== 'm' && o.lf !== 'b') pt.lf = 'f'; chg(pt); })); });
          var rs = row(); rs.appendChild(el('span', '', '從哪個數字開始'));
          var si = el('input', 'num'); si.type = 'number'; si.step = 'any'; si.value = nn; si.style.width = '80px';
          var applyStart = function () { var v = parseFloat(si.value); if (isNaN(v)) return; chg({ nmin: v, nmax: Math.round((v + cntN * ns) * 1e6) / 1e6 }); };
          si.onkeydown = function (ev) { if (ev.key === 'Enter') applyStart(); };
          rs.appendChild(si); rs.appendChild(btn('btn sm primary', '套用', applyStart));
          go('nl2', '🔢 數字顯示', 't3');
          var rh = row(); rh.appendChild(el('span', '', '數線上'));
          rh.appendChild(btn('btn sm' + (!o.nh ? ' primary' : ''), '顯示數字', function () { chg({ nh: false }); }));
          rh.appendChild(btn('btn sm' + (o.nh ? ' primary' : ''), '只有刻度', function () { chg({ nh: true }); }));
          go('nl3', '📏 刻度、箭頭與格子', 't1');
          m.appendChild(el('div', 'pop-l', '對齊背景格子：數線一小段 ＝（會改這一頁的格子間距）'));
          var rg = row(), gs0 = o.gs || V.gz, curR = (V.bg === 'dots' || V.bg === 'grid') ? gs0 / V.gz : 0;
          [['10 格', 10], ['5 格', 5], ['4 格', 4], ['2 格', 2], ['1 格', 1], ['½ 格', 0.5], ['⅕ 格', 0.2], ['1/10 格', 0.1]].forEach(function (z) {
            rg.appendChild(btn('btn sm' + (curR && Math.abs(curR - z[1]) < 0.01 ? ' primary' : ''), z[0], function () {
              var base = V.bg === 'dots' ? 'dots' : 'grid', gs = gs0, gz = gs / z[1];
              if (gz < 6) { gz = 6; gs = gz * z[1]; }
              setBg(bgWithSize(base, gz)); chg({ gs: gs, gm: 40 });
            }));
          });
          m.appendChild(el('div', 'pop-l', '（1/10 格＝1 格裡有 10 小段；10 格＝一小段跨 10 格）'));
          /* ── 仿 Polypad 數線：標示方式、小刻度、箭頭、蓋數字、標點、跳躍 ── */
          var pn = function (t) { t = String(t).trim().replace(/／/g, '/').replace(/－/g, '-'); var mm = /^(-?)(\d+)\s+(\d+)\/(\d+)$/.exec(t); if (mm) return (mm[1] ? -1 : 1) * (+mm[2] + mm[3] / mm[4]); mm = /^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(t); if (mm) return mm[1] / mm[2]; var v = parseFloat(t); return isNaN(v) ? null : v; };
          var inp = function (val, wd, ph) { var i = el('input', 'num'); i.type = 'text'; i.value = val; i.style.width = (wd || 64) + 'px'; if (ph) i.placeholder = ph; return i; };
          var fmt = function (v) { var d = Math.round(1 / ns); if ((o.lf === 'f' || o.lf === 'm' || o.lf === 'b') && ns < 1 && Math.abs(v * d - Math.round(v * d)) < 1e-6 && Math.abs(v - Math.round(v)) > 1e-9) return Math.round(v * d) + '/' + d; return String(Math.round(v * 1000) / 1000); };
          go('nl2');
          var rl = row(); rl.appendChild(el('span', '', '數字寫法'));
          [['', '整數／小數'], ['f', '分數'], ['m', '帶分數'], ['b', '小數＋分數對照（上小數、下分數）']].forEach(function (z) { rl.appendChild(btn('btn sm' + ((o.lf || '') === z[0] ? ' primary' : ''), z[1], function () { chg({ lf: z[0] }); })); });
          go('nl3');
          var rt = row(); rt.appendChild(el('span', '', '小刻度（每一小段再分）'));
          [[0, '不分'], [2, '2'], [4, '4'], [5, '5'], [10, '10']].forEach(function (z) { rt.appendChild(btn('btn sm' + ((o.sub || 0) === z[0] ? ' primary' : ''), z[1], function () { chg({ sub: z[0] }); })); });
          var re = row(); re.appendChild(el('span', '', '兩端箭頭'));
          [['', '兩端'], ['right', '只有右端'], ['none', '不要']].forEach(function (z) { re.appendChild(btn('btn sm' + ((o.ae || '') === z[0] ? ' primary' : ''), z[1], function () { chg({ ae: z[0] }); })); });
          go('nl4', '🎓 教學互動（蓋數字、標點、跳躍）', 't4');
          m.appendChild(el('div', 'pop-l', '🙈 蓋住數字（選取數線後，點數字＝蓋住，點黃色方塊＝翻開）'));
          var rcv = row(), allV = []; for (var ai2 = 0; ai2 <= cntN; ai2++) allV.push(Math.round((nn + ai2 * ns) * 1e6) / 1e6);
          rcv.appendChild(btn('btn sm', '全部蓋住', function () { chg({ hid: allV.slice() }); }));
          rcv.appendChild(btn('btn sm', '隨機蓋 3 個', function () { var a = allV.slice(); for (var q = a.length - 1; q > 0; q--) { var r9 = Math.floor(Math.random() * (q + 1)), t9 = a[q]; a[q] = a[r9]; a[r9] = t9; } chg({ hid: a.slice(0, Math.min(3, a.length)) }); }));
          rcv.appendChild(btn('btn sm', '全部打開', function () { chg({ hid: [] }); }));
          m.appendChild(el('div', 'pop-l', '📍 在數線上標點（可打 3、2.5、1/4、1 1/2）'));
          var rp = row(), pv = inp('', 64, '數字'), pt2 = inp('', 50, '名稱');
          rp.appendChild(pv); rp.appendChild(pt2);
          var addPt = function (ho) { var v = pn(pv.value); if (v == null) { toast('請先打要標的數字'); return; } chg({ pts: (o.pts || []).concat([{ v: v, ho: ho, t: pt2.value.trim().slice(0, 6), c: ['#1971c2', '#e03131', '#2f9e44', '#f08c00', '#9c36b5'][(o.pts || []).length % 5] }]) }); };
          rp.appendChild(btn('btn sm primary', '● 實心點', function () { addPt(false); }));
          rp.appendChild(btn('btn sm', '○ 空心點', function () { addPt(true); }));
          if ((o.pts || []).length) rp.appendChild(btn('btn sm', '清除標點', function () { chg({ pts: [] }); }));
          m.appendChild(el('div', 'pop-l', '↷ 跳躍箭頭（加減法、倍數、數數）'));
          var rj = row(), ja = inp(fmt(nn), 56), js = inp(fmt(ns), 50), jn = inp('3', 36);
          rj.appendChild(el('span', '', '從')); rj.appendChild(ja); rj.appendChild(el('span', '', '每次跳')); rj.appendChild(js); rj.appendChild(el('span', '', '（往左打負數）跳')); rj.appendChild(jn); rj.appendChild(el('span', '', '次'));
          var rj2 = row();
          var addJ = function (dn) { closePop();
            var a = pn(ja.value), d = pn(js.value), n = Math.max(1, Math.min(30, parseInt(jn.value, 10) || 1)); if (a == null || !d) { toast('請打起點和每次跳多少'); return; }
            var cols = ['#e03131', '#1971c2', '#2f9e44', '#f08c00', '#9c36b5'], c = cols[(V.objs.filter(function (q2) { return q2.shape === 'arc'; }).length) % 5];
            var O = V.find(o.id) || o, mg = O.gm != null ? O.gm : O.w * 0.05, n0 = O.nmin == null ? 0 : O.nmin, n1 = O.nmax == null ? 10 : O.nmax;
            var NX = function (v) { return O.x + (O.gs ? mg + (v - n0) / ns * O.gs : mg + (O.w - 2 * mg) * (v - n0) / (n1 - n0)); };
            var ly = O.gm != null ? Math.round(O.h * 0.4) : O.h * 0.4, gz = V.gz || 40, pxv = Math.abs(NX(n0 + ns) - NX(n0)) / ns;
            var fsn = Math.max(12, Math.min(34, O.h * 0.3)), base = O.y + ly, dny = base + Math.ceil((O.h * 0.16 + fsn * (o.lf ? 2.4 : 1.6)) / gz) * gz;
            var den = (o.lf === 'f' || o.lf === 'm' || o.lf === 'b') && ns < 1 ? Math.round(1 / ns) : 1, ids = [];
            for (var q = 0; q < n; q++) {
              var x1 = NX(a + d * q), x2 = NX(a + d * (q + 1)), wd = Math.abs(x2 - x1), ah = Math.max(gz, Math.round(Math.min(120, Math.max(30, wd * 0.4)) / gz) * gz);
              var ao = { id: WB.uid(), k: 'g', by: 'T', shape: 'arc', x: Math.min(x1, x2), y: dn ? dny : base - ah, w: wd, h: ah, r: 0, fx: false, sc: c, sw: 3, fill: false, op: 1, jl: x2 < x1, dn: dn, jv: 1 / pxv, jd: den, nl: o.id };
              V.addObj(ao); ids.push(ao.id);
            }
            V.select(o.id); toast('已加上 ' + n + ' 個弧線箭頭，可以個別拖拉、拉角落伸縮');
          };
          rj2.appendChild(btn('btn sm primary', '加在上方', function () { addJ(false); }));
          rj2.appendChild(btn('btn sm', '加在下方', function () { addJ(true); }));
          if ((o.jp || []).length) rj2.appendChild(btn('btn sm', '清除舊的（不能拖的）跳躍', function () { chg({ jp: [] }); }));
        }
      }
      if (o.k === 'g' && (o.shape === 'b10' || o.shape === 'lcube')) {
        go('blk', o.shape === 'lcube' ? '🧊 連結方塊' : '🔢 數字方塊（這一塊＝' + WB.b10Val(o) + '）', 't2');
        if (o.shape === 'b10' && o.u >= 10) { var rbk = row(); rbk.appendChild(btn('btn sm primary', '🔨 拆成 10 個「' + (o.u / 10) + '」', function () { closePop(); blkSplit(V.find(o.id) || o); })); if (o.u === 100) rbk.appendChild(btn('btn sm', '🔨 直接拆成 100 個「1」', function () { closePop(); blkSplit(V.find(o.id) || o, true); })); }
        if (o.shape === 'b10' && !o.u) {
          var BXc = WB.b10Box(o);
          [['長', 'a'], ['高', 'b'], ['寬', 'c']].forEach(function (z) {
            var rcu = row(), cv = o[z[1]] || 1; rcu.appendChild(el('span', '', z[0] + ' ' + cv + ' 格'));
            var setD = function (nv) { nv = Math.max(1, Math.min(10, nv)); var q = { a: o.a, b: o.b, c: o.c }; q[z[1]] = nv; var pt = {}; pt[z[1]] = nv; pt.w = Math.round((q.a + WB.B10_DX * q.c) * BXc.U * 100) / 100; pt.h = Math.round((q.b + WB.B10_DY * q.c) * BXc.U * 100) / 100; pt.y = Math.round((o.y + BXc.fy + o.b * BXc.U - q.b * BXc.U - q.c * BXc.dy) * 100) / 100; chg(pt); };
            rcu.appendChild(btn('btn sm', '－', function () { setD(cv - 1); })); rcu.appendChild(btn('btn sm', '＋', function () { setD(cv + 1); }));
          });
        }
        var rbc = row(); rbc.appendChild(el('span', '', '顏色'));
        (o.shape === 'lcube' ? LC_COLS : [WB.B10_COL[o.u] || '#15aabf'].concat(LC_COLS.filter(function (c) { return c !== WB.B10_COL[o.u]; })).concat(['#15aabf'])).forEach(function (c) { var b = btn('btn sm' + ((o.fc || '') === c ? ' primary' : ''), '■', function () { chg({ fc: c, fill: true }); }); b.style.color = c; b.style.fontSize = '18px'; rbc.appendChild(b); });
        m.appendChild(el('div', 'pop-l', o.shape === 'lcube' ? '拖到別的連結方塊旁邊（左右或上下）會自動接起來；圈選起來可以數一數共幾個。' : '拖到同一種方塊旁邊（左右或上下）會自動貼齊；圈選很多塊時，選單會算出合計，同樣大小有 10 個就能合成大一級的。'));
      }
      if (o.k === 'g' && o.shape === 'tframe') {
        var tcol = o.cols || 5, trow = o.rows || 2, tcs = o.w / tcol, tkids = WB.tfKids(o, V.objs);
        go('tf', '▦ 數位框架（' + tcol + '×' + trow + '＝' + tcol * trow + ' 格，已放 ' + tkids.length + ' 個）', 't2');
        var setTF = function (c2, r2) { c2 = Math.max(1, Math.min(20, c2)); r2 = Math.max(1, Math.min(10, r2)); chg({ cols: c2, rows: r2, w: Math.round(c2 * tcs * 100) / 100, h: Math.round(r2 * tcs * 100) / 100 }); };
        m.appendChild(el('div', 'pop-l', '① 格子數量（拉右邊、下面的小圓點也能增減；拉四個角＝整個框放大縮小）'));
        var rtq = row(); rtq.appendChild(el('span', '', '快速'));
        [['5 格', 5, 1], ['10 格', 5, 2], ['20 格', 10, 2], ['100 格', 10, 10]].forEach(function (z) { rtq.appendChild(btn('btn sm' + (tcol === z[1] && trow === z[2] ? ' primary' : ''), z[0], function () { setTF(z[1], z[2]); })); });
        var rtf = row(); rtf.appendChild(el('span', '', '每排 ' + tcol + ' 格')); rtf.appendChild(btn('btn sm', '－', function () { setTF(tcol - 1, trow); })); rtf.appendChild(btn('btn sm', '＋', function () { setTF(tcol + 1, trow); }));
        rtf.appendChild(el('span', '', '　共 ' + trow + ' 排')); rtf.appendChild(btn('btn sm', '－', function () { setTF(tcol, trow - 1); })); rtf.appendChild(btn('btn sm', '＋', function () { setTF(tcol, trow + 1); }));
        m.appendChild(el('div', 'pop-l', '② 放圓片（先選顏色）'));
        var rtc = row(); rtc.appendChild(el('span', '', '顏色'));
        CTR_COLS.forEach(function (c) { var b = btn('btn sm' + (CTR_C === c ? ' primary' : ''), '●', function () { CTR_C = c; again(); }); b.style.color = c; b.style.fontSize = '18px'; rtc.appendChild(b); });
        var rtfl = row();
        rtfl.appendChild(btn('btn sm primary', '⚡ 一鍵填滿空格', function () { closePop(); tfFill(V.find(o.id) || o, CTR_C, null, false); }));
        rtfl.appendChild(btn('btn sm', '🧹 清空圓片', function () { closePop(); var f = V.find(o.id) || o; V.swapObjs(WB.tfKids(f, V.objs), []); V.select(f.id); renderTools(); }));
        var rtn = row(); rtn.appendChild(el('span', '', '只放'));
        var tni = el('input', 'num'); tni.type = 'number'; tni.min = 0; tni.max = tcol * trow; tni.value = Math.min(7, tcol * trow); tni.style.width = '60px';
        var tnGo = function () { var n = Math.max(0, Math.min(tcol * trow, Math.round(+tni.value) || 0)); closePop(); tfFill(V.find(o.id) || o, CTR_C, n, true); };
        tni.onkeydown = function (ev) { if (ev.key === 'Enter') tnGo(); };
        rtn.appendChild(tni); rtn.appendChild(el('span', '', '個')); rtn.appendChild(btn('btn sm primary', '放', tnGo));
        m.appendChild(el('div', 'pop-l', '「只放」會先清空，再從第一格排起。圓片拖到框上會自動貼進格子、變成剛好的大小；搬動或縮放框時，圓片會跟著。'));
        go('tfl', '🎨 框的顏色', 't3');
        var rtb = row(); rtb.appendChild(el('span', '', '框線'));
        ['#1f2333', '#1971c2', '#e03131', '#2f9e44', '#f08c00'].forEach(function (c) { var b = btn('btn sm' + ((o.sc || '#1f2333') === c ? ' primary' : ''), '■', function () { chg({ sc: c }); }); b.style.color = c; b.style.fontSize = '18px'; rtb.appendChild(b); });
        rtb.appendChild(el('span', '', '　底色'));
        ['#ffffff', '#fff9db', '#e7f5ff', '#ebfbee'].forEach(function (c) { var b = btn('btn sm' + ((o.fc || '#ffffff') === c ? ' primary' : ''), '■', function () { chg({ fc: c, fill: true }); }); b.style.color = c === '#ffffff' ? '#ced4da' : c; b.style.fontSize = '18px'; rtb.appendChild(b); });
      }
      if (o.k === 'g' && (o.shape === 'line' || o.shape === 'arrow')) {
        var ljs = WB.lineJoints(o, V.objs);
        go('lang', '📐 夾角度數', 't2');
        m.appendChild(btn('mi' + (o.ang ? ' on' : ''), o.ang ? '📐 隱藏夾角度數' : '📐 顯示夾角度數（和別條線接起來的地方）', function () { chg({ ang: !o.ang }); }));
        if (o.ang) { var rac = row(); rac.appendChild(el('span', '', '顏色')); ['#e03131', '#1971c2', '#2f9e44', '#f08c00', '#111111'].forEach(function (c) { var b = btn('btn sm' + ((o.angc || '#e03131') === c ? ' primary' : ''), '■', function () { chg({ angc: c }); }); b.style.color = c; b.style.fontSize = '18px'; rac.appendChild(b); }); }
        m.appendChild(el('div', 'pop-l', ljs.length ? '這條線有 ' + ljs.length + ' 個地方和別條線接起來。拉沒接的那一端轉動，度數會跟著變；按住 ' + (IS_MAC ? '⌥ Option' : 'Alt') + ' 拖接點上的黃點，接著的線會一起動。' : '這條線還沒和別條線接起來：把端點拖到別條線的端點附近就會吸住，接起來才會顯示度數。'));
      }
      if (o.k === 'g' && o.shape === 'pvt') {
        var PG = WB.pvtGeo(o), pcol = o.cols || 3;
        go('pvt', '🟪 位值板（合起來 = ' + WB.ncTxt(WB.pvtVal(o, V.objs)) + '）', 't2');
        m.appendChild(el('div', 'pop-l', '① 欄位'));
        var rpc = row(); rpc.appendChild(el('span', '', '欄數'));
        [[2, '十個'], [3, '百十個'], [4, '千百十個'], [5, '萬千百十個']].forEach(function (z) { rpc.appendChild(btn('btn sm' + (pcol === z[0] ? ' primary' : ''), z[1], function () { var cw = o.w / pcol; chg({ cols: z[0], w: Math.round(cw * z[0] * 100) / 100 }); })); });
        m.appendChild(el('div', 'pop-l', '② 放圓點（依數字自動放好，例如 123＝1 個 100、2 個 10、3 個 1）'));
        var rpn = row(); rpn.appendChild(el('span', '', '數字'));
        var pni = el('input', 'num'); pni.type = 'text'; pni.value = PVT_N; pni.style.width = '80px'; pni.oninput = function () { PVT_N = pni.value; };
        rpn.appendChild(pni);
        [[false, '#1c7ed6', '正（藍）'], [true, '#d6336c', '負（粉）']].forEach(function (z) { var b = btn('btn sm', (PVT_NG === z[0] ? '✔ ' : '') + z[2], function () { PVT_NG = z[0]; again(); }); b.style.background = z[1]; b.style.color = '#fff'; if (PVT_NG !== z[0]) b.style.opacity = '.55'; rpn.appendChild(b); });
        var pnGo = function (clr) { var n = parseInt(String(pni.value).replace(/[^\d]/g, ''), 10); if (isNaN(n) || n < 1) { toast('請打 1 以上的整數'); return; } closePop(); pvtPut(V.find(o.id) || o, n, PVT_NG, clr); };
        pni.onkeydown = function (ev) { if (ev.key === 'Enter') pnGo(true); };
        var rpg = row();
        rpg.appendChild(btn('btn sm primary', '清空後放', function () { pnGo(true); }));
        rpg.appendChild(btn('btn sm', '加進去', function () { pnGo(false); }));
        var rpt = row();
        rpt.appendChild(btn('btn sm', '🧹 排整齊', function () { closePop(); var t = V.find(o.id) || o; V.swapObjs(WB.pvtKids(t, V.objs), pvtArrange(t, pvtKidsByCol(t))); V.select(t.id); renderTools(); }));
        rpt.appendChild(btn('btn sm', '🗑 清空圓點', function () { closePop(); var t = V.find(o.id) || o; V.swapObjs(WB.pvtKids(t, V.objs), []); V.select(t.id); renderTools(); }));
        m.appendChild(el('div', 'pop-l', '上方數字＝這一欄有幾個（藍色算正、粉色算負），下方是這一欄代表的數。往右邊的欄拉＝借位（1 個拆成 10 個）；圈選 10 個往左邊的欄拉＝進位（合成 1 個），不到 10 個會彈回去。'));
        go('pvtc', '🎨 框的顏色', 't3');
        var rpk = row(); rpk.appendChild(el('span', '', '框'));
        ['#6f42c1', '#1971c2', '#2f9e44', '#e8590c', '#495057'].forEach(function (c) { var b = btn('btn sm' + ((o.fc || '#6f42c1') === c ? ' primary' : ''), '■', function () { chg({ fc: c, sc: c }); }); b.style.color = c; b.style.fontSize = '18px'; rpk.appendChild(b); });
      }
      if (o.k === 'g' && o.shape === 'pvd') {
        go('pvd', '● 圓點' + (o.v ? ' ' + WB.ncTxt(o.v) : '（還沒放進位值板）') + (o.ng ? '，負數' : '，正數'), 't2');
        var rpd = row(); rpd.appendChild(el('span', '', '正負'));
        [[false, '#1c7ed6', '● 正（藍）'], [true, '#d6336c', '● 負（粉）']].forEach(function (z) { var b = btn('btn sm', (!!o.ng === z[0] ? '✔ ' : '') + z[2], function () { chg({ ng: z[0] }); }); b.style.background = z[1]; b.style.color = '#fff'; if (!!o.ng !== z[0]) b.style.opacity = '.55'; rpd.appendChild(b); });
        m.appendChild(el('div', 'pop-l', '拉進位值板的哪一欄就變成那個數。往右邊（較小）的欄拉會拆成 10 個；圈選 10 個一起往左邊（較大）的欄拉才會合成 1 個。'));
      }
      if (o.k === 'g' && o.shape === 'ctr') {
        go('ctr', '● 計數圓片', 't2');
        var rcc2 = row(); rcc2.appendChild(el('span', '', '顏色'));
        CTR_COLS.forEach(function (c) { var b = btn('btn sm' + ((o.fc || '') === c ? ' primary' : ''), '●', function () { chg({ fc: c, fill: true }); }); b.style.color = c; b.style.fontSize = '18px'; rcc2.appendChild(b); });
        m.appendChild(el('div', 'pop-l', '拖到數位框架上會自動貼進格子正中間，大小也會自動變成剛好。'));
      }
      if (o.k === 'g' && o.shape === 'ncard') {
        go('nc', '🔢 數位卡片 ' + WB.ncTxt(o.v || 0), 't2');
        var sv2 = WB.ncSplit(o.v || 0), rnc = row();
        if (sv2.length) {
          rnc.appendChild(btn('btn sm primary', '✂️ 切分（變成 ' + (sv2.length > 2 && sv2.every(function (v) { return v === sv2[0]; }) ? sv2.length + ' 張 ' + WB.ncTxt(sv2[0]) : sv2.map(WB.ncTxt).join('＋')) + '）', function () { closePop(); ncSplitObj(V.find(o.id) || o); }));
          if (Math.abs(o.v) > 10 && Math.abs(o.v) <= 1000 && !(sv2.length > 2 && Math.abs(sv2[0]) === 10)) rnc.appendChild(btn('btn sm', '切成 ' + Math.floor(Math.abs(o.v) / 10) + ' 張 10' + (Math.abs(o.v) % 10 ? '＋1 張 ' + Math.abs(o.v) % 10 : ''), function () { closePop(); ncSplitTens(V.find(o.id) || o); }));
          if (Math.abs(o.v) > 1 && Math.abs(o.v) <= 100 && !(sv2.length > 2 && Math.abs(sv2[0]) === 1)) rnc.appendChild(btn('btn sm', '一直切到全部是 1（' + Math.abs(o.v) + ' 張）', function () { closePop(); ncSplitObj(V.find(o.id) || o, true); }));
        } else rnc.appendChild(el('span', '', '1 已經是最小的卡片'));
        var rnv = row(); rnv.appendChild(el('span', '', '改數字'));
        var nvi = el('input', 'num'); nvi.type = 'text'; nvi.value = o.v; nvi.style.width = '70px';
        var nvGo = function () { var v = parseInt(String(nvi.value).replace(/[^\d-]/g, ''), 10); if (isNaN(v) || !v || Math.abs(v) > 9999) { toast('請打 1～9999 的整數'); return; } var n = ncObj(v, o.x, o.y, o.h); chg({ v: v, w: n.w }); };
        nvi.onkeydown = function (ev) { if (ev.key === 'Enter') nvGo(); };
        rnv.appendChild(nvi); rnv.appendChild(btn('btn sm', '套用', nvGo));
        m.appendChild(el('div', 'pop-l', '10、100、1000 會切成 10 張小一級的；2～9 切成一張張 1；其他超過 10 的（例如 16）先切成 10＋6，再往下切；也可以直接切成幾張 10（例如 85＝8 張 10＋1 張 5）。圈選好幾張按「⋯」可以聚合成一張。卡片靠近會自動貼齊。'));
      }
      if (o.k === 'g' && o.shape === 'pvc') {
        go('pvc', '🃏 展開數字卡', 't2');
        var rpv = row(); rpv.appendChild(el('span', '', '數字'));
        var pvv = el('input', 'num'); pvv.type = 'text'; pvv.value = o.v == null ? 0 : o.v; pvv.style.width = '80px';
        var rowH = o.h / (o.ex ? WB.pvcDigits(o.v || 0).length : 1);
        var pvSet = function () { var v = parseInt(String(pvv.value).replace(/[^\d]/g, ''), 10); if (isNaN(v) || v > 9999) { toast('請打 0～9999 的整數'); return; } var n = pvcObj(v, o.ex, rowH, o.x, o.y); chg({ v: v, w: n.w, h: n.h }); };
        pvv.onkeydown = function (ev) { if (ev.key === 'Enter') pvSet(); };
        rpv.appendChild(pvv); rpv.appendChild(btn('btn sm primary', '套用', pvSet));
        var rpx = row();
        rpx.appendChild(btn('btn sm' + (!o.ex ? ' primary' : ''), '合起來（' + (o.v || 0) + '）', function () { chg({ ex: false, h: Math.round(rowH) }); }));
        rpx.appendChild(btn('btn sm' + (o.ex ? ' primary' : ''), '展開（' + WB.pvcDigits(o.v || 0).map(function (d) { return d[0] * d[1]; }).join('＋') + '）', function () { chg({ ex: true, h: Math.round(rowH * WB.pvcDigits(o.v || 0).length) }); }));
        var rps = row();
        rps.appendChild(btn('btn sm', '✂️ 拆成分開的卡', function () {
          closePop(); var DG = WB.pvcDigits(o.v || 0); if (DG.length < 2) { toast('只有一位數，不用拆'); return; }
          var kids = DG.map(function (d, i) { var n = pvcObj(d[0] * d[1], false, rowH, 0, 0); n.x = Math.round(o.x + o.w - n.w + i * 30); n.y = Math.round(o.y + i * rowH * 1.15); return n; });
          V.swapObjs([o], kids); toast('已拆成 ' + kids.length + ' 張，圈選起來可以再疊成一張'); renderTools();
        }));
        m.appendChild(el('div', 'pop-l', '各位數用不同顏色：千位紫、百位綠、十位藍、個位橘（跟數字方塊同色系）。'));
      }
      if (o.k === 'g' && (o.shape === 'fbar' || o.shape === 'fpie')) {
        go('frs', '✂️ 切分、約分（' + (o.n || 1) + '/' + o.d + '）', 't3');
        var rfs = row(); rfs.appendChild(el('span', '', '每塊切成'));
        [2, 3, 4, 5, 6, 10].forEach(function (k) { var pk = frPart(o.n || 1, o.d || 1, k); var b = btn('btn sm', k + ' 份（每份 ' + pk[0] + '/' + pk[1] + '）', function () { closePop(); frSplit(V.find(o.id) || o, k); }); if (frTooThin(o, k)) b.disabled = true; rfs.appendChild(b); });
        var rfk = row(); rfk.appendChild(el('span', '', '或自己打份數')); var fki = el('input', 'num'); fki.type = 'number'; fki.min = 2; fki.value = 8; fki.style.width = '60px'; var fkGo = function () { var k = Math.round(+fki.value) || 0; if (k < 2) return toast('請打 2 以上的整數'); closePop(); frSplit(V.find(o.id) || o, k); }; fki.onkeydown = function (ev) { if (ev.key === 'Enter') fkGo(); }; rfk.appendChild(fki); rfk.appendChild(el('span', '', '份')); rfk.appendChild(btn('btn sm primary', '切', fkGo));
        if ((o.n || 1) > 1) { var rfu = row(); rfu.appendChild(btn('btn sm primary', '🔨 拆成 ' + o.n + ' 塊 1/' + o.d, function () { closePop(); frSplit(V.find(o.id) || o, 0); })); var fg = frGcd(o.n, o.d); if (fg > 1) rfu.appendChild(btn('btn sm', '約分：' + o.n + '/' + o.d + ' ＝ ' + (o.n / fg) + '/' + (o.d / fg), function () { closePop(); frReduce(V.find(o.id) || o); })); }
        m.appendChild(el('div', 'pop-l', '切出來的會排在原來的位置。圈選好幾塊後按「⋯」可以「🧲 聚合成一塊」，結果會自動約成最簡分數，例如 1/4＋1/4＝1/2、1/2＋1/4＝3/4。'));
        var eN = o.n || 1, eD = o.d || 1, eg = frGcd(eN, eD), ea = eN / eg, eb = eD / eg;
        go('freq', '🟰 等值分數（' + eN + '/' + eD + '）', 't3');
        var req = row(); req.appendChild(el('span', '', '改成'));
        for (var ek = 1; ek <= 8; ek++) (function (k) { var nn = ea * k, dd = eb * k; req.appendChild(btn('btn sm' + (nn === eN && dd === eD ? ' primary' : ''), nn + '/' + dd + (k === 1 ? '（最簡）' : ''), function () { closePop(); frSetEq(V.find(o.id) || o, nn, dd); })); })(ek);
        var rec = row(); rec.appendChild(el('span', '', '自己打：分子'));
        var eni = el('input', 'num'); eni.type = 'number'; eni.min = 1; eni.style.width = '64px';
        var edi = el('input', 'num'); edi.type = 'number'; edi.min = 1; edi.style.width = '64px';
        var emsg = el('div', 'pop-l', '只要打分子或分母其中一個，另一個會自動算好。');
        var eFill = function (from) { var v = Math.round(+(from === 'n' ? eni.value : edi.value)); if (!v || v < 1) { emsg.textContent = '只要打分子或分母其中一個，另一個會自動算好。'; return; } var base = from === 'n' ? ea : eb; if (v % base) { (from === 'n' ? edi : eni).value = ''; emsg.textContent = '⚠ ' + (from === 'n' ? '分子' : '分母') + '要是 ' + base + ' 的倍數（' + base + '、' + base * 2 + '、' + base * 3 + '…），才會和 ' + eN + '/' + eD + ' 一樣大'; return; } var k = v / base; if (from === 'n') edi.value = eb * k; else eni.value = ea * k; emsg.textContent = '＝ ' + ea * k + '/' + eb * k + '，按「套用」就改好'; };
        eni.oninput = function () { eFill('n'); }; edi.oninput = function () { eFill('d'); };
        var eGo = function () { var nn = Math.round(+eni.value), dd = Math.round(+edi.value); if (!nn || !dd || nn * eb !== dd * ea) { emsg.textContent = '⚠ 先打一個分子或分母（要是 ' + ea + ' 或 ' + eb + ' 的倍數）'; return; } closePop(); frSetEq(V.find(o.id) || o, nn, dd); };
        eni.onkeydown = edi.onkeydown = function (ev) { if (ev.key === 'Enter') eGo(); };
        rec.appendChild(eni); rec.appendChild(el('span', '', '分母')); rec.appendChild(edi); rec.appendChild(btn('btn sm primary', '套用', eGo));
        m.appendChild(emsg);
        go('fr', '🍰 ' + (o.shape === 'fbar' ? '分數條' : '分數圓') + ' ' + (o.n || 1) + '/' + o.d + ' 的標示', 't2');
        var rf = row(), LBS = [['f', '分數'], ['%', '百分比'], ['d', '小數'], ['deg', '角度°'], ['h', '隱藏']];
        LBS.forEach(function (z) { rf.appendChild(btn('btn sm' + ((o.lb || 'f') === z[0] ? ' primary' : ''), z[1], function () { chg({ lb: z[0] }); })); });
        var rf2 = row(); rf2.appendChild(el('span', '', '這一頁全部分數條、分數圓一起改成'));
        LBS.forEach(function (z) { rf2.appendChild(btn('btn sm', z[1], function () { V.objs.slice().forEach(function (q) { if ((q.shape === 'fbar' || q.shape === 'fpie') && !q.lk && (q.lb || 'f') !== z[0]) V.changeById(q.id, { lb: z[0] }); }); again(); })); });
      }
      if (o.k === 'g' && o.shape === 'angle') {
        go('ang', '∠ 角度', 't2');
        m.appendChild(el('div', 'pop-l', '（拖兩條邊尖端的黃點可以轉動，接近 15° 的倍數會吸住）'));
        var rg1 = row(); rg1.appendChild(el('span', '', '直接設成'));
        [30, 45, 60, 90, 120, 135, 180, 270].forEach(function (a) { rg1.appendChild(btn('btn sm', a + '°', function () { var a1 = o.a1 || 0; chg({ a2: (a1 + a) % 360 }); })); });
        var rg2 = row();
        rg2.appendChild(btn('btn sm' + (!o.hl ? ' primary' : ''), '顯示度數', function () { chg({ hl: false }); }));
        rg2.appendChild(btn('btn sm' + (o.hl ? ' primary' : ''), '藏起度數（讓學生量）', function () { chg({ hl: true }); }));
        rg2.appendChild(btn('btn sm', '底邊擺平', function () { var sp = (((o.a2 || 0) - (o.a1 || 0)) % 360 + 360) % 360; chg({ a1: 0, a2: sp, r: 0 }); }));
      }
      if (o.k === 'g' && o.shape === 'compass') {
        go('cmp', '⟟ 圓規', 't2');
        m.appendChild(el('div', 'pop-l', '拖藍框中間＝搬針腳；拖右邊黃點（筆尖）＝改半徑；拖上方綠色把手轉圈＝畫圓或弧'));
        var rc1 = row();
        rc1.appendChild(btn('btn sm primary', '⭕ 直接畫一整圈', function () { var R = o.w / 2; V.addObj({ id: WB.uid(), k: 'g', by: 'T', shape: 'carc', x: o.x, y: o.y, w: o.w, h: o.h, r: 0, fx: false, a0: o.r || 0, as: 360, sc: o.pc || '#1971c2', sw: o.pw || 3, fill: false, op: 1, cm: true }); V.select(o.id); again(); }));
        var rc2 = row(); rc2.appendChild(el('span', '', '筆的顏色'));
        ['#1971c2', '#e03131', '#2f9e44', '#111111', '#f08c00', '#9c36b5'].forEach(function (c) { var b = btn('btn sm' + ((o.pc || '#1971c2') === c ? ' primary' : ''), '●', function () { chg({ pc: c }); }); b.style.color = c; rc2.appendChild(b); });
        var rc3 = row(); rc3.appendChild(el('span', '', '筆的粗細'));
        [2, 3, 5, 8].forEach(function (w) { rc3.appendChild(btn('btn sm' + ((o.pw || 3) === w ? ' primary' : ''), String(w), function () { chg({ pw: w }); })); });
      }
      if (o.k === 'g' && o.shape === 'carc') {
        go('carc', '⭕ 圓規畫的圓／弧', 't2');
        var rcc = row();
        rcc.appendChild(btn('btn sm' + (o.cm !== false ? ' primary' : ''), '顯示圓心', function () { chg({ cm: true }); }));
        rcc.appendChild(btn('btn sm' + (o.cm === false ? ' primary' : ''), '不顯示圓心', function () { chg({ cm: false }); }));
      }
      if (o.k === 'g' && o.shape === 'ruler') {
        go('rul', '📏 直尺', 't2');
        m.appendChild(el('div', 'pop-l', '長度（公分）'));
        var rr1 = row();
        [10, 15, 20, 30].forEach(function (n) { rr1.appendChild(btn('btn sm' + ((o.n || 15) === n ? ' primary' : ''), n + ' 公分', function () { chg({ n: n, w: Math.round(o.w / (o.n || 15) * n) }); })); });
        if (V.bg === 'dots' || V.bg === 'grid') rr1.appendChild(btn('btn sm', '1 公分＝1 格（對齊格子）', function () { var gz = V.gz || 40, n = o.n || 15; chg({ w: n * gz, r: 0, x: Math.round(o.x / gz) * gz, y: Math.round(o.y / gz) * gz }); }));
      }
      if (o.k === 'g' && o.shape === 'arc') {
        go('arc', '⤻ 弧線箭頭', 't2');
        m.appendChild(el('div', 'pop-l', '（拖角落可伸縮，有格點／格線時兩端會貼在格點上）'));
        var ra1 = row();
        ra1.appendChild(btn('btn sm' + (!o.jl ? ' primary' : ''), '往右 →', function () { chg({ jl: false }); }));
        ra1.appendChild(btn('btn sm' + (o.jl ? ' primary' : ''), '← 往左', function () { chg({ jl: true }); }));
        ra1.appendChild(btn('btn sm' + (!o.dn ? ' primary' : ''), '拱在上方', function () { chg({ dn: false }); }));
        ra1.appendChild(btn('btn sm' + (o.dn ? ' primary' : ''), '拱在下方', function () { chg({ dn: true }); }));
        var ra2 = row(); ra2.appendChild(el('span', '', '標示'));
        ra2.appendChild(btn('btn sm' + (!o.jn && !o.jt ? ' primary' : ''), o.jv ? '自動（跟著長度變）' : '自動（每格算 1）', function () { var pt = { jn: false, jt: '' }; if (!o.jv) { pt.jv = 1 / (V.gz || 40); pt.jd = 1; } chg(pt); }));
        ra2.appendChild(btn('btn sm' + (o.jn ? ' primary' : ''), '不顯示', function () { chg({ jn: true }); }));
        var jti = el('input', 'num'); jti.type = 'text'; jti.placeholder = '自己打字'; jti.value = o.jt || ''; jti.style.width = '90px';
        var jtApply = function () { chg({ jt: jti.value.trim().slice(0, 12), jn: false }); };
        jti.onkeydown = function (ev) { if (ev.key === 'Enter') jtApply(); };
        ra2.appendChild(jti); ra2.appendChild(btn('btn sm', '套用', jtApply));
      }
      if (o.k === 'g' && o.shape === 'zycell') {
        go('zy', '🈶 國字注音格', 't2');
        m.appendChild(el('div', 'pop-l', '格數（往下增減，格子大小不變，框線固定綠色）'));
        var rz2 = row(), zr = o.rows || 1, cs0 = o.h / zr;
        rz2.appendChild(btn('btn sm', '－ 少一格', function () { if (zr > 1) chg({ rows: zr - 1, h: Math.round(cs0 * (zr - 1)) }); }));
        rz2.appendChild(el('b', '', zr + ' 格'));
        rz2.appendChild(btn('btn sm', '＋ 多一格', function () { if (zr < 20) chg({ rows: zr + 1, h: Math.round(cs0 * (zr + 1)) }); }));
      }
      if (o.k === 't' || o.k === 'n' || (o.k === 'g' && o.shape !== 'zycell' && !NUMK)) {
        go('txt', '✏️ 文字（打字、大小、字型、行距、對齊）', 't1');
        var r1 = row();
        r1.appendChild(btn('btn sm primary', '✏️ ' + (o.k === 'g' ? '在圖形裡打字' : '編輯文字'), function () { closePop(); V.editText(o.id); }));
        r1.appendChild(btn('btn sm', 'A－', function () { chg({ fs: Math.max(14, (o.fs || 32) - 6) }); }));
        r1.appendChild(btn('btn sm', 'A＋', function () { chg({ fs: Math.min(160, (o.fs || 32) + 6) }); }));
        if (o.k === 't') {
          r1.appendChild(btn('btn sm' + (!o.v ? ' primary' : ''), '橫式', function () { if (o.v) chg({ v: false, w: o.h, h: o.w }); }));
          r1.appendChild(btn('btn sm' + (o.v ? ' primary' : ''), '直式', function () { if (!o.v) chg({ v: true, w: o.h, h: o.w }); }));
        }
      }
      if (fmtIsText(o) && !NUMK) {
        var fm = row(); fm.appendChild(el('span', '', '格式刷'));
        fm.appendChild(btn('btn sm', '🖌 複製格式', function () { V.fmtClip = fmtFromObj(o); fmtSrc = o.id; fmtArmed = true; fmtHint(true); closePop(); }));
        var fb = btn('btn sm' + (fmtBox ? ' primary' : ''), (fmtBox ? '✅' : '☐') + ' 連框線、底色', function () { fmtBoxSet(!fmtBox); again(); }); fb.title = '打勾後，複製格式會連框線、便利貼顏色、圖形的線條與填色一起帶過去（只對同一種物件有用）'; fm.appendChild(fb);
        if (V.fmtClip) fm.appendChild(btn('btn sm', '貼上格式到這個框', function () { if (fmtApply(V.find(o.id) || o, V.fmtClip)) { toast('🖌 已套用格式'); fmtDisarm(); again(); } }));
      }
      if (o.k === 't' || o.k === 'n' || (o.k === 'g' && o.shape !== 'zycell' && !NUMK)) {
        var fr = row(); fr.appendChild(el('span', '', '字型'));
        var fcur = (S.fonts || []).filter(function (f) { return f.id === o.ff; })[0];
        fr.appendChild(el('b', '', esc(fcur ? fcur.name : '預設字型')));
        fr.appendChild(btn('btn sm primary', '選字型 ▸', function () {
          openFontWin(M, o.ff || '', function (fv) { if (!fv) return chg({ ff: '' }); fontEnsure(fv, function (ok) { if (ok) chg({ ff: fv }); }); });
        }));
        fr.appendChild(btn('btn sm', '⬆ 上傳', function () { fontUpload(function (f) { if (f) chg({ ff: f.id }); }); }));
        fr.appendChild(btn('btn sm', '🔤 字型庫', function () { closePop(); fontLibModal(); }));
      }
      if (o.k === 't' || o.k === 'n' || (o.k === 'g' && o.shape !== 'zycell' && !NUMK)) {
        var lr = row(), lh0 = o.lh || 1.35; lr.appendChild(el('span', '', '行距'));
        lr.appendChild(btn('btn sm', '－ 窄一點', function () { chg({ lh: Math.max(0.8, Math.round((lh0 - 0.1) * 10) / 10) }); }));
        lr.appendChild(el('b', '', lh0.toFixed(1) + ' 倍'));
        lr.appendChild(btn('btn sm', '＋ 寬一點', function () { chg({ lh: Math.min(4, Math.round((lh0 + 0.1) * 10) / 10) }); }));
        if (o.lh) lr.appendChild(btn('btn sm', '↺ 預設', function () { chg({ lh: 0 }); }));
      }
      function alignRow(def) {
        var cur = o.al || def, ar = row(); ar.appendChild(el('span', '', '文字對齊'));
        [['left', '⬅ 靠左'], ['center', '↔ 置中'], ['right', '➡ 靠右']].forEach(function (z) { ar.appendChild(btn('btn sm' + (cur === z[0] ? ' primary' : ''), z[1], function () { chg({ al: z[0], als: null }); })); });
      }
      if (o.k === 't') {
        if (!o.v) { go('txt'); alignRow('left'); }
        go('look', '🎨 顏色與框線', 't3');
        m.appendChild(el('div', 'pop-l', '文字顏色'));
        m.appendChild(swatches(PALETTE.slice(0, 11), o.c || '#111111', function (c) { chg({ c: c }); }, 'mini'));
        m.appendChild(el('div', 'pop-l', '邊框'));
        var rb = row();
        rb.appendChild(btn('btn sm' + (!o.bd ? ' primary' : ''), '無邊框', function () { chg({ bd: null }); }));
        rb.appendChild(swatches(PALETTE.slice(0, 11), o.bd, function (c) { chg({ bd: c }); }, 'mini'));
        if (o.bd) { rb.appendChild(btn('btn sm', '框－', function () { chg({ bw: Math.max(1, (o.bw || 3) - 1) }); })); rb.appendChild(btn('btn sm', '框＋', function () { chg({ bw: Math.min(20, (o.bw || 3) + 1) }); })); }
      }
      if (o.k === 'n') { go('txt'); alignRow('left'); go('look', '🎨 便利貼顏色', 't3'); m.appendChild(el('div', 'pop-l', '便利貼顏色')); m.appendChild(swatches(NOTE_COLORS.map(function (x) { return x[0]; }), o.c, function (c) { chg({ c: c }); }, 'mini')); }
      if (o.k === 'g' && o.shape !== 'zycell' && !NUMK) {
        go('look', '🎨 顏色、線條粗細、濃淡', 't3');
        m.appendChild(el('div', 'pop-l', '線條顏色'));
        m.appendChild(swatches(PALETTE, o.sc, function (c) { chg({ sc: c }); }, 'mini'));
        m.appendChild(el('div', 'pop-l', '填滿顏色'));
        var rf = row(); rf.appendChild(btn('btn sm' + (!o.fill ? ' primary' : ''), '不填色', function () { chg({ fill: false }); }));
        rf.appendChild(swatches(PALETTE, o.fill ? o.fc : null, function (c) { chg({ fill: true, fc: c }); }, 'mini'));
        var rl = row();
        rl.appendChild(btn('btn sm', '線－', function () { chg({ sw: Math.max(1, (o.sw || 3) - 1) }); }));
        rl.appendChild(btn('btn sm', '線＋', function () { chg({ sw: Math.min(30, (o.sw || 3) + 1) }); }));
        rl.appendChild(btn('btn sm', '淡一點', function () { chg({ op: Math.max(0.1, +((o.op == null ? 1 : o.op) - 0.15).toFixed(2)) }); }));
        rl.appendChild(btn('btn sm', '濃一點', function () { chg({ op: Math.min(1, +((o.op == null ? 1 : o.op) + 0.15).toFixed(2)) }); }));
        if (o.txt) { go('txt'); alignRow('center'); go('look'); m.appendChild(el('div', 'pop-l', '圖形裡的文字顏色')); m.appendChild(swatches(PALETTE.slice(0, 11), o.tc || '#111111', function (c) { chg({ tc: c }); }, 'mini')); }
      }
      if (o.k === 'i') {
        go('img', '🖼️ 圖片編輯', 't3');
        var ie = row(), fl0 = o.fl || {}, hasCr = o.cr && (o.cr[0] || o.cr[1] || o.cr[2] || o.cr[3]);
        if (o.an) m.appendChild(el('div', 'pop-l', '🎞️ 這是動圖：為了不弄壞動畫，不能裁切、調色、去背；可以移動、縮放、旋轉、透明度、圓角、框線。'));
        else { ie.appendChild(btn('btn sm primary', '✂️ 裁切', function () { closePop(); cropModal(o); }));
        ie.appendChild(btn('btn sm' + (fl0.g ? ' primary' : ''), '⚫ 黑白', function () { chg({ fl: Object.assign({}, fl0, { g: !fl0.g }) }); })); }
        var ib1 = row(), cb = fl0.b == null ? 100 : fl0.b, cc = fl0.c == null ? 100 : fl0.c;
        ib1.appendChild(el('span', '', '亮度 ' + cb + '%'));
        ib1.appendChild(btn('btn sm', '－', function () { chg({ fl: Object.assign({}, fl0, { b: Math.max(30, cb - 10) }) }); }));
        ib1.appendChild(btn('btn sm', '＋', function () { chg({ fl: Object.assign({}, fl0, { b: Math.min(200, cb + 10) }) }); }));
        var ib2 = row();
        ib2.appendChild(el('span', '', '對比 ' + cc + '%'));
        ib2.appendChild(btn('btn sm', '－', function () { chg({ fl: Object.assign({}, fl0, { c: Math.max(30, cc - 10) }) }); }));
        ib2.appendChild(btn('btn sm', '＋', function () { chg({ fl: Object.assign({}, fl0, { c: Math.min(250, cc + 10) }) }); }));
        var ib3 = row(), opv = o.op == null ? 100 : Math.round(o.op * 100), rdv = o.rd || 0;
        ib3.appendChild(el('span', '', '透明度 ' + opv + '%'));
        ib3.appendChild(btn('btn sm', '－', function () { chg({ op: Math.max(0.1, +((opv - 10) / 100).toFixed(2)) }); }));
        ib3.appendChild(btn('btn sm', '＋', function () { chg({ op: Math.min(1, +((opv + 10) / 100).toFixed(2)) }); }));
        var ib4 = row();
        ib4.appendChild(el('span', '', '圓角 ' + rdv));
        ib4.appendChild(btn('btn sm', '－', function () { chg({ rd: Math.max(0, rdv - 20) }); }));
        ib4.appendChild(btn('btn sm', '＋', function () { chg({ rd: Math.min(600, rdv + 20) }); }));
        ib4.appendChild(btn('btn sm', '變圓形', function () { chg({ rd: 600 }); }));
        m.appendChild(el('div', 'pop-l', '框線'));
        var ib5 = row(); ib5.appendChild(btn('btn sm' + (!o.bd ? ' primary' : ''), '無框', function () { chg({ bd: null }); }));
        ib5.appendChild(swatches(PALETTE.slice(0, 11), o.bd, function (c) { chg({ bd: c }); }, 'mini'));
        if (o.bd) { ib5.appendChild(btn('btn sm', '框－', function () { chg({ bw: Math.max(1, (o.bw || 4) - 2) }); })); ib5.appendChild(btn('btn sm', '框＋', function () { chg({ bw: Math.min(40, (o.bw || 4) + 2) }); })); }
        if (o.an) { ib1.remove(); ib2.remove(); }
        if (o.an) { m.appendChild(btn('btn sm' + (o.sp ? ' primary' : ''), o.sp ? '👩‍🎓 學生可以自己點播放／暫停：開' : '👩‍🎓 學生可以自己點播放／暫停：關', function () { var nv = !o.sp; chg({ sp: nv }); propagateSp(o, nv); })); m.appendChild(el('div', 'pop-l', '關閉時學生只能看你播放或暫停的畫面；開啟後學生可以點動圖，只影響他自己的畫面。指派作業前先設好；作業中要進共做畫面才能改學生那一份。')); }
        if (!o.an) m.appendChild(btn('mi', '🪄 去背（去掉背景色，例如白底）', function () { closePop(); bgModal(o); }));
        m.appendChild(btn('mi', '🗜 壓縮圖像（檔案變小，格式不變）', function () { closePop(); compressModal(o); }));
        if (hasCr || o.fl || o.op != null || o.rd || o.bd || o.src0) m.appendChild(btn('mi', '↩️ 恢復原圖（取消裁切、色彩、框線、去背等所有調整）', function () { restoreImg(o); again(); }));
      }
      go('rot', '↻ 旋轉與鏡像', 't4');
      var ra = row(); ra.appendChild(el('span', 'pop-l', '角度'));
      var ai = el('input', 'num'); ai.type = 'number'; ai.min = 0; ai.max = 360; ai.value = o.r || 0;
      ai.onchange = function () { var v = Math.round(+ai.value) || 0; v = +ai.value === 360 ? 360 : ((v % 360) + 360) % 360; chg({ r: v }); };
      ra.appendChild(ai); ra.appendChild(el('span', '', '度'));
      [[-15, '↺15°'], [15, '↻15°'], [90, '↻90°']].forEach(function (a) { ra.appendChild(btn('btn sm', a[1], function () { chg({ r: (((o.r || 0) + a[0]) % 360 + 360) % 360 }); })); });
      if (o.k !== 'n' && o.k !== 'v') ra.appendChild(btn('btn sm' + (o.fx ? ' primary' : ''), '🪞 鏡像', function () { chg({ fx: !o.fx }); }));
      if (o.k === 'v') go('vid', '🎬 影片', 't2');
      if (o.k === 'v' && o.hf) {
        m.appendChild(el('div', 'pop-l', '🎬 網頁動畫：' + esc(o.vn || '') + '・' + fmtMB(o.vs || 0)));
        var rh = row();
        rh.appendChild(btn('btn sm primary', '🔄 從頭播放', function () { closePop(); chg({ hn: (o.hn || 0) + 1 }); toast('🔄 動畫從頭播放（學生畫面也會）'); }));
        rh.appendChild(btn('btn sm', '📐 16:9', function () { chg({ h: Math.round(o.w * 9 / 16) }); }));
        rh.appendChild(btn('btn sm', '📐 4:3', function () { chg({ h: Math.round(o.w * 3 / 4) }); }));
        rh.appendChild(btn('btn sm', '⛶ 放滿這一頁', function () { chg({ x: 0, y: 0, w: 1600, h: 900, r: 0 }); }));
        rh.appendChild(btn('btn sm', '🔁 換一個網頁檔', function () { closePop(); hfRelink(o.id); }));
        m.appendChild(el('div', 'pop-l', '動畫直接在框裡播放，學生的畫面也會播放。動畫裡有按鈕的話，可以直接點。要搬動時先選取，拖上方藍色的「拖這條移動動畫」。'));
      }
      else if (o.k === 'v' && o.vf) { m.appendChild(el('div', 'pop-l', '🎞 ' + esc(o.vn || '影片檔') + '・' + fmtMB(o.vs || 0) + '・' + (o.sv === 'proj' ? '存在專案裡' : '存在這台電腦'))); m.appendChild(btn('btn sm', '🔁 重新選擇影片檔', function () { closePop(); vfRelink(o.id); })); m.appendChild(el('div', 'pop-l', '這種影片只在你的畫面播放，學生的平板上看到預覽圖。')); }
      else if (o.k === 'v') m.appendChild(el('div', 'pop-l', o.dr ? '🎬 雲端硬碟影片：直接在影片上按播放。這種影片學生不會跟著同步，學生要自己點播放（先開放下面的開關）。' : '🎬 直接按影片上的播放、暫停或拖時間軸，學生的這部影片會跟著同步。'));
      go('stu', '👩‍🎓 學生權限', 't2');
      if (o.k === 'v' && !o.vf && !o.hf) { var spb = btn('btn sm' + (o.sp ? ' primary' : ''), o.sp ? '👩‍🎓 學生可以自己點開播放：開' : '👩‍🎓 學生可以自己點開播放：關', function () { var nv = !o.sp; chg({ sp: nv }); propagateSp(o, nv); }); m.appendChild(spb); m.appendChild(el('div', 'pop-l', '關閉時學生只看到影片的封面圖、不能點；你按播放時學生那邊還是會跟著播放。指派作業前先設好；作業中要進共做畫面才能改學生那一份。')); }
      if (o.k !== 'v' && o.k !== 's') m.appendChild(btn('mi' + (o.mv ? ' on' : ''), o.mv ? '👩‍🎓 學生可以拖動這個物件：開（按一下關閉）' : '👩‍🎓 學生可以拖動這個物件：關（按一下開放）', function () { chg({ mv: o.mv ? false : true }); }));
      go('cp', '📋 複製、剪下、刪除', 't5');
      var rz = row();
      rz.appendChild(btn('btn sm', '📄 原頁複製', function () { var n = WB.clone(o); n.id = WB.uid(); n.x += 40; n.y += 40; delete n.lk; delete n.cs; closePop(); V.addObj(n); renderTools(); }));
      rz.appendChild(btn('btn sm', '📋 拷貝', function () { closePop(); V.select(o.id); copyObjs(false); }));
      if (!o.lk) rz.appendChild(btn('btn sm', '✂️ 剪下', function () { closePop(); V.select(o.id); copyObjs(true); }));
      rz.appendChild(el('span', 'grow'));
      rz.appendChild(btn('btn sm danger', '🗑 刪除', function () { closePop(); V.deleteSel(); renderTools(); }));
      m = M; [].slice.call(M.querySelectorAll('.msec')).forEach(function (s) { if (s.children.length < 2) s.remove(); });
    });
    p._obj = o.id;
  }
  /* ---------- 圖片裁切 ---------- */
  function cropFrame(o, cr) {
    var c0 = o.cr || [0, 0, 0, 0], fw = o.w / (1 - c0[0] - c0[2]), fh = o.h / (1 - c0[1] - c0[3]);
    var w = fw * (1 - cr[0] - cr[2]), h = fh * (1 - cr[1] - cr[3]);
    var dx = (cr[0] - c0[0]) * fw + w / 2 - o.w / 2, dy = (cr[1] - c0[1]) * fh + h / 2 - o.h / 2;
    if (o.fx) dx = -dx;
    var a = (o.r || 0) * Math.PI / 180, cx = o.x + o.w / 2 + dx * Math.cos(a) - dy * Math.sin(a), cy = o.y + o.h / 2 + dx * Math.sin(a) + dy * Math.cos(a);
    return { x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w: Math.round(w), h: Math.round(h) };
  }
  function restoreImg(o) { var f = cropFrame(o, [0, 0, 0, 0]); if (V.sel !== o.id) V.select(o.id); V.change({ x: f.x, y: f.y, w: f.w, h: f.h, cr: null, fl: null, op: null, rd: null, bd: null, bw: null, src: o.src0 || o.src, src0: null }); }
  function cropModal(o) {
    var src = WB.imgs[o.src]; if (!src) return toast('圖片還沒載入好，請稍等一下');
    modal(function (box) {
      box.classList.add('crop-modal');
      box.appendChild(el('h3', '', '✂️ 裁切圖片'));
      box.appendChild(el('p', 'hint', '拖白框裡面可以移動，拖四個角的圓點調整大小。框外的部分會被裁掉（之後可以用「恢復原圖」找回來）。'));
      var wrap = el('div', 'crop-wrap'), im = new Image(); wrap.appendChild(im);
      var sh = [0, 1, 2, 3].map(function () { var d = el('div', 'crop-sh'); wrap.appendChild(d); return d; });
      var bx = el('div', 'crop-box'); wrap.appendChild(bx);
      var hs = ['nw', 'ne', 'sw', 'se'].map(function (k) { var d = el('div', 'crop-h'); d.dataset.k = k; wrap.appendChild(d); return d; });
      var c = (o.cr || [0, 0, 0, 0]).slice(), W = 1, H = 1, MIN = 0.06;
      function draw() {
        var l = c[0] * W, t = c[1] * H, r = W - c[2] * W, b = H - c[3] * H;
        bx.style.cssText = 'left:' + l + 'px;top:' + t + 'px;width:' + (r - l) + 'px;height:' + (b - t) + 'px';
        function pos(d, x, y, w, h) { d.style.left = x + 'px'; d.style.top = y + 'px'; d.style.width = w + 'px'; d.style.height = h + 'px'; }
        pos(sh[0], 0, 0, W, t); pos(sh[1], 0, b, W, H - b); pos(sh[2], 0, t, l, b - t); pos(sh[3], r, t, W - r, b - t);
        hs.forEach(function (d) { var k = d.dataset.k; d.style.left = ((k[1] === 'w' ? l : r) - 13) + 'px'; d.style.top = ((k[0] === 'n' ? t : b) - 13) + 'px'; });
      }
      function drag(el0, fn) {
        el0.addEventListener('pointerdown', function (e) {
          e.preventDefault(); e.stopPropagation(); el0.setPointerCapture(e.pointerId);
          var sx = e.clientX, sy = e.clientY, c0 = c.slice();
          function mv(ev) { fn((ev.clientX - sx) / W, (ev.clientY - sy) / H, c0); draw(); }
          function up() { el0.removeEventListener('pointermove', mv); el0.removeEventListener('pointerup', up); el0.removeEventListener('pointercancel', up); }
          el0.addEventListener('pointermove', mv); el0.addEventListener('pointerup', up); el0.addEventListener('pointercancel', up);
        });
      }
      var cl = function (v, a, z) { return Math.max(a, Math.min(z, v)); };
      drag(bx, function (dx, dy, c0) {
        var w = 1 - c0[0] - c0[2], h = 1 - c0[1] - c0[3], l = cl(c0[0] + dx, 0, 1 - w), t = cl(c0[1] + dy, 0, 1 - h);
        c = [l, t, 1 - w - l, 1 - h - t];
      });
      hs.forEach(function (d) {
        var k = d.dataset.k;
        drag(d, function (dx, dy, c0) {
          c = c0.slice();
          if (k[1] === 'w') c[0] = cl(c0[0] + dx, 0, 1 - c0[2] - MIN); else c[2] = cl(c0[2] - dx, 0, 1 - c0[0] - MIN);
          if (k[0] === 'n') c[1] = cl(c0[1] + dy, 0, 1 - c0[3] - MIN); else c[3] = cl(c0[3] - dy, 0, 1 - c0[1] - MIN);
        });
      });
      im.onload = function () { W = im.clientWidth; H = im.clientHeight; draw(); };
      im.src = src; box.appendChild(wrap);
      var rowb = el('div', 'modal-btns');
      rowb.appendChild(btn('btn', '取消', closeModal));
      rowb.appendChild(btn('btn', '全選（不裁）', function () { c = [0, 0, 0, 0]; draw(); }));
      rowb.appendChild(btn('btn primary', '✅ 完成裁切', function () {
        closeModal();
        var f = cropFrame(o, c), none = !(c[0] || c[1] || c[2] || c[3]);
        if (V.sel !== o.id) V.select(o.id);
        V.change({ x: f.x, y: f.y, w: f.w, h: f.h, cr: none ? null : c.map(function (v) { return +v.toFixed(4); }) }); renderTools();
      }));
      box.appendChild(rowb);
    });
  }
  /* ---------- 圖片去背（從四邊把相近背景色變透明） ---------- */
  function bgModal(o) {
    var src = WB.imgs[o.src]; if (!src) return toast('圖片還沒載入好，請稍等一下');
    modal(function (box) {
      box.appendChild(el('h3', '', '🪄 去背'));
      box.appendChild(el('p', 'hint', '會從圖片邊緣開始，把和邊角相近的顏色變透明（適合白底圖）。調「力道」直到剛好。去背後可用「恢復原圖」還原。'));
      var im = new Image(), tol = 40, cv = document.createElement('canvas'), wr = el('div', 'bg-prev'), id0 = null, rdy = false;
      wr.appendChild(cv); box.appendChild(wr);
      var lab = el('div', '', ''), sl = el('input'); sl.type = 'range'; sl.min = 5; sl.max = 160; sl.value = tol;
      var rw = el('div', 'row'); rw.appendChild(el('span', '', '力道 ')); rw.appendChild(sl); rw.appendChild(lab); box.appendChild(rw);
      function run() {
        if (!rdy) return; var W = cv.width, H = cv.height, d = new Uint8ClampedArray(id0.data), t = tol * tol * 3;
        var c0 = [d[0], d[1], d[2]], seen = new Uint8Array(W * H), st = [];
        function ok(p) { var i = p * 4, dr = d[i] - c0[0], dg = d[i + 1] - c0[1], db = d[i + 2] - c0[2]; return dr * dr + dg * dg + db * db <= t; }
        function push(p) { if (!seen[p] && ok(p)) { seen[p] = 1; st.push(p); } }
        for (var x = 0; x < W; x++) { push(x); push((H - 1) * W + x); } for (var y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
        while (st.length) { var p = st.pop(), px = p % W; d[p * 4 + 3] = 0; if (px > 0) push(p - 1); if (px < W - 1) push(p + 1); if (p >= W) push(p - W); if (p < W * H - W) push(p + W); }
        cv.getContext('2d').putImageData(new ImageData(d, W, H), 0, 0); lab.textContent = tol;
      }
      im.onload = function () {
        var k = Math.min(1, 1000 / Math.max(im.width, im.height)); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
        var g = cv.getContext('2d'); g.drawImage(im, 0, 0, cv.width, cv.height); id0 = g.getImageData(0, 0, cv.width, cv.height); rdy = true; run();
      };
      im.src = src; sl.oninput = function () { tol = +sl.value; run(); };
      var rowb = el('div', 'modal-btns');
      rowb.appendChild(btn('btn', '取消', closeModal));
      rowb.appendChild(btn('btn primary', '✅ 套用去背', function () {
        var d = cv.toDataURL('image/png'), nid = 'im' + WB.uid(); WB.setImg(nid, d); idbPut('i', nid, d); closeModal();
        if (V.sel !== o.id) V.select(o.id); V.change({ src: nid, src0: o.src0 || o.src }); renderTools();
      }));
      box.appendChild(rowb);
    });
  }
  /* ---------- 壓縮圖像：原檔是什麼格式，壓完還是什麼格式（JPG→JPG、PNG→PNG、GIF→GIF） ---------- */
  var gifencLib = null;
  function loadGifenc() {
    if (gifencLib) return Promise.resolve(gifencLib);
    return fetch('vendor/gifenc/gifenc.js').then(function (r) { if (!r.ok) throw new Error('x'); return r.text(); }).then(function (t) {
      var ex = {}; new Function('exports', 'module', t)(ex, { exports: ex }); gifencLib = ex; return ex;
    });
  }
  function kb(n) { return n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function dataBytes(d) { var i = d.indexOf(','); return Math.round((d.length - i - 1) * 3 / 4); }
  function blobToDataUrl(b) { return new Promise(function (ok, bad) { var fr = new FileReader(); fr.onload = function () { ok(fr.result); }; fr.onerror = bad; fr.readAsDataURL(b); }); }
  function compressGif(src, opt, token, isLive, onProg) {
    if (typeof ImageDecoder === 'undefined') return Promise.reject(new Error('nodec'));
    return Promise.all([loadGifenc(), fetch(src).then(function (r) { return r.arrayBuffer(); })]).then(function (rs) {
      var lib = rs[0], dec = new ImageDecoder({ data: rs[1], type: 'image/gif' });
      return dec.tracks.ready.then(function () {
        var n = dec.tracks.selectedTrack.frameCount, enc = lib.GIFEncoder(), cv = document.createElement('canvas'), g = null, pend = 0, wrote = 0, W = 0, H = 0, i = 0;
        function flush(data, delay) {
          var pal = lib.quantize(data, opt.colors, { format: 'rgba4444', oneBitAlpha: true }), idx = lib.applyPalette(data, pal, 'rgba4444');
          var ti = -1; for (var k = 0; k < pal.length; k++) if (pal[k].length > 3 && pal[k][3] === 0) { ti = k; break; }
          enc.writeFrame(idx, W, H, { palette: pal, delay: Math.max(20, delay), repeat: 0, dispose: 2, transparent: ti >= 0, transparentIndex: ti >= 0 ? ti : 0 }); wrote++;
        }
        var held = null, heldDelay = 0;
        function step() {
          if (!isLive(token)) { dec.close(); return Promise.resolve(null); }
          if (i >= n) {
            if (held) flush(held, heldDelay); dec.close(); enc.finish();
            return Promise.resolve(new Blob([enc.bytes()], { type: 'image/gif' }));
          }
          var idx0 = i++; onProg(idx0 + 1, n);
          return dec.decode({ frameIndex: idx0 }).then(function (r) {
            var im = r.image, dl = (im.duration || 100000) / 1000;
            if (!g) { var sc = opt.scale / 100; W = Math.max(8, Math.round(im.displayWidth * sc)); H = Math.max(8, Math.round(im.displayHeight * sc)); cv.width = W; cv.height = H; g = cv.getContext('2d', { willReadFrequently: true }); }
            var keep = idx0 % opt.skip === 0;
            if (keep) { g.clearRect(0, 0, W, H); g.drawImage(im, 0, 0, W, H); var d = g.getImageData(0, 0, W, H).data; if (held) flush(held, heldDelay); held = new Uint8ClampedArray(d); heldDelay = dl; }
            else heldDelay += dl;
            im.close();
            return new Promise(function (ok) { setTimeout(ok, 0); }).then(step);
          });
        }
        return step();
      });
    });
  }
  function compressStill(src, mime, opt) {
    return new Promise(function (ok, bad) {
      var im = new Image(); im.onload = function () {
        var sc = opt.scale / 100, w = Math.max(8, Math.round(im.naturalWidth * sc)), h = Math.max(8, Math.round(im.naturalHeight * sc)), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        var g = cv.getContext('2d'); if (mime === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); } g.drawImage(im, 0, 0, w, h);
        cv.toBlob(function (b) { b ? blobToDataUrl(b).then(function (d) { ok({ blob: b, data: d }); }) : bad(new Error('blob')); }, mime, mime === 'image/jpeg' ? opt.q / 100 : undefined);
      }; im.onerror = function () { bad(new Error('img')); }; im.src = src;
    });
  }
  function compressModal(o) {
    var src = WB.imgs[o.src]; if (!src) return toast('圖片還沒載入好，請稍等一下');
    var mm = /^data:([^;,]+)/.exec(src), mime = mm ? mm[1].toLowerCase() : 'image/jpeg';
    if (mime === 'image/jpg') mime = 'image/jpeg';
    var isGif = mime === 'image/gif', isPng = mime === 'image/png', isJpg = mime === 'image/jpeg';
    if (!isGif && !isPng && !isJpg) return toast('這種格式（' + mime + '）不能壓縮');
    var fname = isGif ? 'GIF' : isPng ? 'PNG' : 'JPG', orig = dataBytes(src);
    var opt = { scale: isGif ? 60 : 75, q: 70, colors: 128, skip: 1 }, token = 0, result = null, timer = null;
    modal(function (box) {
      box.appendChild(el('h3', '', '🗜 壓縮圖像'));
      box.appendChild(el('p', 'hint', '格式維持 ' + fname + '，不會變成別種格式。' + (isGif ? '動圖會保留動畫；顏色和格數減少會讓畫質下降。壓縮要一點時間，請稍等。' : isPng ? '縮小尺寸可減少檔案大小，畫質不會變差（無損）。' : '縮小尺寸、降低品質都可以讓檔案變小。') + '壓完可用「恢復原圖」還原。'));
      var info = el('div', 'cmp-info', ''), prev = el('div', 'bg-prev'), pim = new Image(); pim.style.maxWidth = '100%'; pim.style.maxHeight = '40vh'; prev.appendChild(pim); pim.src = src;
      box.appendChild(prev); box.appendChild(info);
      function slider(label, key, min, max, step, fmt) {
        var r = el('div', 'row'), s = el('input'), l = el('span', '', ''); s.type = 'range'; s.min = min; s.max = max; s.step = step; s.value = opt[key];
        function sh() { l.textContent = fmt(+s.value); } sh(); s.oninput = function () { opt[key] = +s.value; sh(); sched(); };
        r.appendChild(el('span', '', label + ' ')); r.appendChild(s); r.appendChild(l); box.appendChild(r);
      }
      slider('尺寸', 'scale', 10, 100, 5, function (v) { return v + '%'; });
      if (isJpg) slider('品質', 'q', 20, 95, 5, function (v) { return v + '%'; });
      if (isGif) { slider('顏色數', 'colors', 16, 256, 16, function (v) { return v + ' 色'; }); slider('跳格', 'skip', 1, 4, 1, function (v) { return v === 1 ? '保留全部格' : '每 ' + v + ' 格留 1 格'; }); }
      var rowb = el('div', 'modal-btns'), ok = btn('btn primary', '✅ 套用壓縮', apply); ok.disabled = true;
      rowb.appendChild(btn('btn', '取消', closeModal)); rowb.appendChild(ok); box.appendChild(rowb);
      function live(t) { return t === token && !$('modal').hidden; }
      function sched() { ok.disabled = true; result = null; token++; info.textContent = '原本 ' + kb(orig) + '　…調整中'; clearTimeout(timer); timer = setTimeout(run, 500); }
      function run() {
        var t = ++token; info.textContent = '原本 ' + kb(orig) + '　計算中…';
        var p = isGif ? compressGif(src, opt, t, live, function (a, b) { if (live(t)) info.textContent = '原本 ' + kb(orig) + '　計算中… 第 ' + a + ' / ' + b + ' 格'; }).then(function (b) { return b && blobToDataUrl(b).then(function (d) { return { blob: b, data: d }; }); }) : compressStill(src, mime, opt);
        p.then(function (r) {
          if (!r || !live(t)) return; result = r; pim.src = r.data;
          var nb = r.blob.size, pct = Math.round((1 - nb / orig) * 100);
          info.textContent = '原本 ' + kb(orig) + ' → 壓縮後 ' + kb(nb) + (pct > 0 ? '（省 ' + pct + '%）' : '（沒有變小，請再調低尺寸或品質）'); ok.disabled = false;
        }).catch(function (e) {
          if (!live(t)) return;
          info.textContent = e && e.message === 'nodec' ? '⚠ 這個瀏覽器不支援壓縮 GIF（需要電腦版 Chrome 或 Edge）' : '⚠ 壓縮失敗，請換一個設定再試';
        });
      }
      function apply() {
        if (!result) return; var d = result.data, nid = 'im' + WB.uid(); WB.setImg(nid, d); idbPut('i', nid, d); closeModal();
        if (V.sel !== o.id) V.select(o.id); V.change({ src: nid, src0: o.src0 || o.src }); renderTools(); toast('🗜 已壓縮：' + kb(orig) + ' → ' + kb(result.blob.size));
      }
      run();
    });
  }
  document.addEventListener('keydown', function (e) {
    var ed = document.activeElement && (document.activeElement.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
    /* Esc：一次關一層（先關跳出視窗，再關小選單，再關圖層面板，最後關提示卡） */
    if (e.key === 'Escape' && !e.isComposing) {
      if (!$('modal').hidden) { e.preventDefault(); closeModal(); return; }
      if (pop) { closePop(); return; }
      if (fmtArmed) { fmtDisarm(); return; }
      if (layerBox) { layerBox.parentNode.removeChild(layerBox); layerBox = null; return; }
      if (!$('task').hidden) { $('task').hidden = true; return; }
      if (!$('side').hidden) { $('side').hidden = true; V.refit(); return; }
      var acs = document.querySelectorAll('#alert-box .alert-card'); if (acs.length) { acs[acs.length - 1].remove(); return; }
      if (pgPeek) { pgPeek = false; pgNoPeek = lastM.slice(); renderPages(); return; }
      if (S.pagesOpen && S.mode !== 'show' && !ed) { S.pagesOpen = false; pgPeek = false; save(); renderPages(); setTimeout(V.refit, 50); return; }
    }
    var mkm = !ed && $('modal').hidden ? mkMatch(e) : null; if (mkm) { e.preventDefault(); gotoMode(mkm); return; }
    var pgd = !ed && $('modal').hidden && S.mode !== 'work' && tv.kind === 'page' && MK.on ? pgKeyMatch(e) : 0;
    if (pgd) {
      e.preventDefault(); closePop();
      var pi = pageIdx(S.cur) + pgd;
      if (pi < 0 || pi >= S.pages.length) return toast(pi < 0 ? '已經是第一頁' : '已經是最後一頁');
      goPage(pi); return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'c' || e.key === 'C' || e.key === 'x' || e.key === 'X') && !ed && S && S.mode !== 'show' && $('modal').hidden && selObjs().length) {
      e.preventDefault(); copyObjs(e.key === 'x' || e.key === 'X'); return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'a' || e.key === 'A') && !ed && S && S.mode !== 'show' && $('modal').hidden) {
      e.preventDefault(); if (!V.objs.length) return toast('這一頁沒有物件可以選');
      closePop(); setMode('select'); V.select(null); V.setMulti(V.objs.map(function (o) { return o.id; })); renderTools(); toast('已全選這一頁的 ' + V.objs.length + ' 個物件'); return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'g' || e.key === 'G') && !ed && S.mode !== 'show' && $('modal').hidden && V.multi) {
      e.preventDefault(); if (e.shiftKey) { V.groupOp('ungrp'); toast('已解除群組'); } else if (V.multi.length > 1) { V.groupOp('grp'); toast('🔗 已組成群組（' + V.multi.length + ' 個物件）'); } renderTools(); return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y' || ((e.key === 'z' || e.key === 'Z') && e.shiftKey)) && !ed) { e.preventDefault(); V.redo(); renderTools(); }
    else if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !ed) { e.preventDefault(); V.undo(); renderTools(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && !ed && (V.sel || V.multi)) { e.preventDefault(); if (V.multi) { closePop(); V.groupOp('del'); renderTools(); return; } var so = V.find(V.sel); if (so && so.lk) return toast('🔒 這個物件鎖定了，要先解除鎖定'); if (so && so.cs) return toast('♾️ 這個物件設成「拖拉複製」了，要先取消才能刪除'); closePop(); V.deleteSel(); renderTools(); }
    else if (e.key === 'Escape') { closePop(); if (document.fullscreenElement && S.mode === 'show') {} }
    else if (S.mode === 'show' && !ed && $('modal').hidden && /^(ArrowRight|ArrowDown|PageDown| )$/.test(e.key)) { e.preventDefault(); flip(1); }
    else if (S.mode === 'show' && !ed && $('modal').hidden && /^(ArrowLeft|ArrowUp|PageUp)$/.test(e.key)) { e.preventDefault(); flip(-1); }
  });

    /* ---------- 唸讀文字框（瀏覽器內建語音；同一個聲音調快慢，不會變聲） ---------- */
  function ttsSave() { try { localStorage.setItem('wb-tts', JSON.stringify({ rate: TTS.rate, voice: TTS.voice, dir: TTS.dir, sym: !!TTS.sym })); } catch (e) {} }
  function ttsVoices() { try { return speechSynthesis.getVoices().filter(function (v) { return /^zh/i.test(v.lang) || /chinese|國語|中文|普通話|台灣|臺灣/i.test(v.name); }); } catch (e) { return []; } }
  function ttsPick() {
    var vs = ttsVoices(); if (!vs.length) return null;
    if (TTS.voice) { var f = vs.filter(function (v) { return v.name === TTS.voice; })[0]; if (f) return f; }
    var tw = vs.filter(function (v) { return /zh[-_]TW/i.test(v.lang); });
    return tw.filter(function (v) { return /google/i.test(v.name); })[0] || tw.filter(function (v) { return /natural|online/i.test(v.name); })[0] || tw[0] || vs[0];
  }
  var MARK_GROUPS = [
    ['circle', '圈圈數字　①②③…', /[①-⑳㉑-㉟㊱-㊿⓪-⓿❶-➓]/g],
    ['pnum', '括號數字符號　⑴⑵㈠㈡…', /[⑴-⒇㈠-㈩]/g],
    ['dot', '帶點數字　⒈⒉…', /[⒈-⒛]/g],
    ['sup', '上標數字　¹²³…', /[⁰¹²³⁴-⁹]/g]
  ];
  var MARK_GROUP_NAMES = { wr: '寫出來的括號數字　(1) （1） 【1】…', ln: '行首編號　1. 1、' };
  function ttsMarks(text) {
    var M = TTS.marks, hold = [];
    M.items.forEach(function (r) { if (r[1] === 'say') { var ph = String.fromCharCode(0xE000 + hold.length); hold.push([ph, r[0]]); text = text.split(r[0]).join(ph); } });   /* 指定要唸的先收起來 */
    M.items.forEach(function (r) { if (r[1] === 'skip') text = text.split(r[0]).join(' '); });
    if (M.mode === 'skip') {
      MARK_GROUPS.forEach(function (g) { if (!M.off[g[0]]) text = text.replace(g[2], ' '); });
      if (!M.off.wr) {
        for (var k = 0; k < 2; k++) text = text.replace(/(^|[^0-9A-Za-z])[(（\[［〔【]\d{1,2}[)）\]］〕】]/gm, '$1 ');
        text = text.replace(/^([ \t　]*)[（(][一二三四五六七八九十]{1,3}[）)]/gm, '$1 ');
      }
      if (!M.off.ln) text = text.replace(/^([ \t　]*)\d{1,2}[.、．](?!\d)/gm, '$1 ');
    }
    hold.forEach(function (h) { text = text.split(h[0]).join(h[1]); });
    return text;
  }
  function marksSave() {
    try { localStorage.setItem('wb-tts-marks', JSON.stringify(TTS.marks)); } catch (e) {}
    if (fbUser) { try { cloud.set('wb-tts-marks.json', { marks: TTS.marks, at: Date.now() }).catch(function () {}); } catch (e) {} }
  }
  function marksModal() {
    modal(function (box) {
      box.appendChild(el('h3', '', '🔣 選項符號清單'));
      box.appendChild(el('p', 'hint', '唸讀時，這些符號可以「略過」（換成一個空格）或「唸出來」。只改唸的聲音，畫面上的字不會變。'));
      var gl = el('div', 'pron-list');
      function drawG() {
        gl.innerHTML = '';
        var all = MARK_GROUPS.map(function (g) { return [g[0], g[1]]; }); all.splice(3, 0, ['wr', MARK_GROUP_NAMES.wr], ['ln', MARK_GROUP_NAMES.ln]);
        all.forEach(function (g) {
          var on = !TTS.marks.off[g[0]], row = el('div', 'pron-row');
          row.appendChild(btn('btn sm' + (on ? ' primary' : ''), on ? '✅ 處理' : '不處理', function () { if (on) TTS.marks.off[g[0]] = 1; else delete TTS.marks.off[g[0]]; marksSave(); drawG(); }));
          row.appendChild(el('span', '', esc(g[1]))); gl.appendChild(row);
        });
      }
      box.appendChild(el('div', 'pop-l', '內建的符號（可以整組關掉）'));
      box.appendChild(gl);
      box.appendChild(el('div', 'pop-l', '我自己加的符號'));
      var list = el('div', 'pron-list');
      function draw() {
        list.innerHTML = '';
        if (!TTS.marks.items.length) list.appendChild(el('p', 'hint', '目前沒有。'));
        TTS.marks.items.forEach(function (r, i) {
          var row = el('div', 'pron-row');
          row.appendChild(el('b', '', esc(r[0]))); row.appendChild(el('span', 'grow'));
          row.appendChild(btn('btn sm', r[1] === 'say' ? '🔊 唸出' : '🔇 略過', function () { r[1] = r[1] === 'say' ? 'skip' : 'say'; marksSave(); draw(); }));
          row.appendChild(btn('btn sm', '✏️ 改', function () { a.value = r[0]; act = r[1]; actB(); TTS.marks.items.splice(i, 1); marksSave(); draw(); a.focus(); }));
          row.appendChild(btn('btn sm ghost del', '🗑', function () { TTS.marks.items.splice(i, 1); marksSave(); draw(); }));
          list.appendChild(row);
        });
      }
      box.appendChild(list);
      var ar = el('div', 'pop-row'), a = el('input', 'num'), act = 'skip';
      a.placeholder = '符號或文字'; a.style.width = '40%';
      var ab = btn('btn sm', '🔇 略過', function () { act = act === 'say' ? 'skip' : 'say'; actB(); });
      function actB() { ab.textContent = act === 'say' ? '🔊 唸出' : '🔇 略過'; }
      ar.appendChild(a); ar.appendChild(ab);
      ar.appendChild(btn('btn sm primary', '新增', function () {
        var f = a.value.trim(); if (!f) return toast('請先填符號');
        var ex = TTS.marks.items.filter(function (r) { return r[0] === f; })[0]; if (ex) ex[1] = act; else TTS.marks.items.push([f, act]);
        a.value = ''; marksSave(); draw();
      }));
      box.appendChild(ar);
      box.appendChild(el('p', 'hint', '選「唸出」的符號，就算屬於上面的內建符號也會唸。' + (fbUser ? '已登入 Google：清單會跟著帳號走。' : '沒有登入 Google 時，清單只存在這台電腦的這個瀏覽器。')));
      var mb = el('div', 'modal-btns'); mb.appendChild(btn('btn primary', '完成', closeModal)); box.appendChild(mb);
      drawG(); draw();
      if (fbUser) cloud.get('wb-tts-marks.json').then(function (v) {
        if (!v || !v.marks || !Array.isArray(v.marks.items)) return; var ch = false;
        v.marks.items.forEach(function (r) { if (r && r[0] && !TTS.marks.items.some(function (x) { return x[0] === String(r[0]); })) { TTS.marks.items.push([String(r[0]), r[1] === 'say' ? 'say' : 'skip']); ch = true; } });
        if (ch) { try { localStorage.setItem('wb-tts-marks', JSON.stringify(TTS.marks)); } catch (e) {} draw(); }
      }).catch(function () {});
    });
  }
  function ttsChunks(text) {
    var out = [];
    if (!TTS.sym) text = String(text || '').replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d\ufe0e\ufe0f\u20e3\p{So}]/gu, '');   /* 預設不唸 emoji 和符號 */
    text = String(text || '').replace(/[\u2190-\u21ff\u27f0-\u27ff\u2900-\u297f\u2b00-\u2b0d\u2b60-\u2b6f\u2794-\u27bf]/g, function (ch) { return TTS.marks && TTS.marks.items && TTS.marks.items.some(function (r) { return r[0] === ch && r[1] === 'say'; }) ? ch : '，'; }).replace(/\s*，(\s*，)*\s*/g, '，');   /* 箭頭（→ ← ⇒…）不唸，改成逗號讓聲音停頓一下（空格語音會直接略過） */
    text = ttsMarks(String(text || ''));   /* 選項符號：略過或唸出 */
    TTS.pron.slice().sort(function (a, b) { return b[0].length - a[0].length; }).forEach(function (r) { if (r[0]) text = text.split(r[0]).join(r[1]); });   /* 讀音修正：只改唸的聲音，畫面上的字不變 */
    String(text || '').split('\n').forEach(function (line) {
      (line.match(/[^。！？!?；;]+[。！？!?；;]*/g) || []).forEach(function (s) {
        s = s.trim(); if (!s) return;
        while (s.length > 28) { var cut = Math.max(s.lastIndexOf('，', 28), s.lastIndexOf(',', 28), s.lastIndexOf('、', 28), s.lastIndexOf('：', 28), s.lastIndexOf(' ', 28)); if (cut < 8) cut = Math.min(s.length - 1, 40); out.push(s.slice(0, cut + 1)); s = s.slice(cut + 1).trim(); }
        if (s) out.push(s);
      });
    });
    return out.filter(function (s) { return /[一-鿿A-Za-z0-9]/.test(s); });
  }
  function ttsNext() {
    if (TTS.st !== 'playing') return; if (TTS.i >= TTS.q.length) { TTS.st = 'idle'; ttsBar(); return; }
    var g = TTS.gen, full = TTS.q[TTS.i], off = TTS.off || 0; TTS.off = 0; TTS.pos = off;
    var u = new SpeechSynthesisUtterance(full.slice(off)), v = ttsPick();
    u.onboundary = function (ev) { if (g === TTS.gen && ev && typeof ev.charIndex === 'number') TTS.pos = off + ev.charIndex; };
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'zh-TW';
    u.rate = TTS.rate;
    u.onend = function () { if (g !== TTS.gen || TTS.st !== 'playing') return; TTS.i++; ttsNext(); ttsBar(); };
    u.onerror = function (ev) { if (g !== TTS.gen) return; if (ev && (ev.error === 'canceled' || ev.error === 'interrupted')) return; TTS.i++; ttsNext(); };
    setTimeout(function () { if (g === TTS.gen && TTS.st === 'playing') speechSynthesis.speak(u); }, 60);
    ttsBar();
  }
  function ttsRun(chunks) {
    if (!HAS_TTS) return toast('這個瀏覽器不支援唸讀');
    TTS.gen++; speechSynthesis.cancel(); TTS.q = chunks; TTS.i = 0; TTS.off = 0; TTS.pos = 0;
    if (!chunks.length) { TTS.st = 'idle'; ttsBar(); return toast('這個框裡沒有可以唸的文字'); }
    TTS.st = 'playing'; ttsNext();
  }
  function ttsSpeakObj(o) {
    var lines = String(o.txt || '').split('\n');
    if (o.rt && !o.v) lines = lines.map(function (l, i) { var rs = Array.isArray(o.rt[i]) ? o.rt[i] : null; return rs && rs.some(function (r) { return r && r.fr; }) ? rs.map(function (r) { return r.fr ? WB.frSay(r.t) : String(r.t == null ? '' : r.t); }).join('') : l; });   /* 直式分數唸成「八分之五」 */
    if (o.v && TTS.dir === 'h') lines.reverse();   /* 直式框第一行在最右邊；選「橫向」就改成由左往右唸 */
    ttsRun(ttsChunks(lines.join('\n')));
  }
  function ttsSelectedText() {
    var sl = getSelection(); if (!sl || sl.isCollapsed) return '';
    var n = sl.anchorNode; n = n && (n.nodeType === 1 ? n : n.parentNode); if (!n || !n.closest || !n.closest('.wb-obj.editing')) return '';
    var rg = sl.getRangeAt(0), fg = rg.cloneContents();
    if (!fg.querySelector || !fg.querySelector('.wbfr')) return sl.toString().trim();
    [].slice.call(fg.querySelectorAll('.wbfr')).forEach(function (f) { f.replaceWith(document.createTextNode(WB.frSay(f.getAttribute('data-fr') || ''))); });   /* 反白裡有直式分數：唸成「八分之五」 */
    [].slice.call(fg.querySelectorAll('.ln')).forEach(function (d) { d.appendChild(document.createTextNode('\n')); });
    return fg.textContent.trim();
  }
  function ttsPause() { if (TTS.st !== 'playing') return; TTS.st = 'paused'; TTS.gen++; speechSynthesis.cancel(); TTS.off = TTS.pos > 0 && TTS.pos < (TTS.q[TTS.i] || '').length ? TTS.pos : 0; ttsBar(); }
  function ttsResume() { if (TTS.st !== 'paused') return; TTS.st = 'playing'; TTS.gen++; speechSynthesis.cancel(); ttsNext(); }
  function ttsReplay() { if (!TTS.q.length) return; TTS.gen++; speechSynthesis.cancel(); TTS.i = 0; TTS.off = 0; TTS.pos = 0; TTS.st = 'playing'; ttsNext(); }
  function ttsGo(i) { if (!TTS.q.length) return; TTS.i = Math.max(0, Math.min(TTS.q.length - 1, i)); TTS.gen++; speechSynthesis.cancel(); TTS.off = 0; TTS.pos = 0; TTS.st = 'playing'; ttsNext(); }
  function ttsStop() { TTS.gen++; try { speechSynthesis.cancel(); } catch (e) {} TTS.st = 'idle'; ttsBar(); }
  function ttsSetRate(r) {
    TTS.rate = Math.max(0.5, Math.min(1.6, Math.round(r * 20) / 20)); ttsSave();
    if (TTS.st === 'playing') { TTS.gen++; speechSynthesis.cancel(); TTS.off = TTS.pos > 0 && TTS.pos < (TTS.q[TTS.i] || '').length ? TTS.pos : 0; ttsNext(); }   /* 立刻用新速度接著唸 */
    ttsBar();
  }
  function ttsBar() {
    var b = $('tts-bar'), show = TTS.st !== 'idle';
    if (!b) {
      b = el('div', 'tts-bar'); b.id = 'tts-bar'; document.body.appendChild(b);
      b.addEventListener('pointerdown', function (e) {
        e.stopPropagation();
        if (e.target.closest && e.target.closest('button,input,select')) return;
        var r = b.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
        b.style.transform = 'none'; b.style.bottom = 'auto'; b.style.left = r.left + 'px'; b.style.top = r.top + 'px';
        function mv(ev) { var x = Math.max(0, Math.min(innerWidth - 60, ev.clientX - dx)), y = Math.max(0, Math.min(innerHeight - 40, ev.clientY - dy)); b.style.left = x + 'px'; b.style.top = y + 'px'; ev.preventDefault(); }
        function up() { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up); try { sessionStorage.setItem('wb-ttsbar', JSON.stringify([parseFloat(b.style.left), parseFloat(b.style.top)])); } catch (e2) {} }
        document.addEventListener('pointermove', mv, { passive: false }); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
        e.preventDefault();
      });
      try { var bp = JSON.parse(sessionStorage.getItem('wb-ttsbar') || 'null'); if (bp) { b.style.transform = 'none'; b.style.bottom = 'auto'; b.style.left = Math.min(bp[0], innerWidth - 80) + 'px'; b.style.top = Math.min(bp[1], innerHeight - 50) + 'px'; } } catch (e) {}
    }
    b.hidden = !show; if (!show) return;
    if (b.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') return;   /* 正在選第幾句時不重畫，免得選單被關掉 */
    b.innerHTML = '';
    var r1 = el('div', 'tts-r'), r2 = el('div', 'tts-r');
    var grip = el('span', 'tts-grip', '⠿'); grip.title = '按住這裡（或空白處）可以拖動唸讀條'; r1.appendChild(grip);
    r1.appendChild(el('span', 'tts-st', (TTS.st === 'paused' ? '⏸' : '🔊') + Math.min(TTS.i + 1, TTS.q.length) + '/' + TTS.q.length));
    r1.appendChild(btn('btn sm', '⏮上句', function () { ttsGo(TTS.i - 1); }));
    r1.appendChild(btn('btn sm' + (TTS.st === 'paused' ? ' primary' : ''), TTS.st === 'paused' ? '▶繼續' : '⏸暫停', function () { TTS.st === 'paused' ? ttsResume() : ttsPause(); }));
    r1.appendChild(btn('btn sm', '下句⏭', function () { ttsGo(TTS.i + 1); }));
    r1.appendChild(btn('btn sm', '↻重讀', ttsReplay));
    r1.appendChild(btn('btn sm', '⏹停止', ttsStop));
    var gsel = el('select', 'tts-go'); gsel.title = '選要從第幾句開始唸';
    TTS.q.forEach(function (c, k) { var op = el('option', '', (k + 1) + '.' + c.slice(0, 4)); op.value = k; if (k === TTS.i) op.selected = true; gsel.appendChild(op); });
    gsel.onchange = function () { var k = +gsel.value; gsel.blur(); ttsGo(k); };
    r2.appendChild(gsel);
    r2.appendChild(el('span', 'tts-st', '速度'));
    r2.appendChild(btn('btn sm', '－', function () { ttsSetRate(TTS.rate - 0.1); }));
    r2.appendChild(el('b', 'tts-rate', TTS.rate.toFixed(2).replace(/0$/, '') + '×'));
    r2.appendChild(btn('btn sm', '＋', function () { ttsSetRate(TTS.rate + 0.1); }));
    b.appendChild(r1); b.appendChild(r2);
  }
  /* 編輯中反白文字：打開唸讀時，只唸反白的部分 */
  document.addEventListener('pointerup', function () {
    if (!TTS.on) return;
    setTimeout(function () { var t = ttsSelectedText(); if (t) ttsRun(ttsChunks(t)); }, 200);
  }, true);
  var PRON_SAMPLE = [['銀行', '銀航'], ['校長', '校掌'], ['音樂', '音月'], ['快樂', '快悅'], ['重複', '蟲複'], ['重新', '蟲新'], ['好奇', '浩奇'], ['參加', '餐加'], ['因為', '因衛'], ['為了', '衛了'], ['轉動', '賺動']];
  function pronSave() {
    try { localStorage.setItem('wb-pron', JSON.stringify(TTS.pron)); } catch (e) {}
    if (fbUser) { try { cloud.set('wb-pron.json', { rules: TTS.pron, at: Date.now() }).catch(function () {}); } catch (e) {} }
  }
  function pronModal() {
    modal(function (box) {
      box.appendChild(el('h3', '', '🔧 讀音修正'));
      box.appendChild(el('p', 'hint', '唸讀遇到某個詞唸錯時，在這裡寫「這個詞」要「改唸成什麼」（找一個讀音一樣的字）。只會改唸的聲音，畫面上的字不會變。例如 銀行 → 銀航。'));
      var list = el('div', 'pron-list');
      function draw() {
        list.innerHTML = '';
        if (!TTS.pron.length) list.appendChild(el('p', 'hint', '目前沒有任何修正。'));
        TTS.pron.forEach(function (r, i) {
          var row = el('div', 'pron-row');
          row.appendChild(el('b', '', esc(r[0]))); row.appendChild(el('span', '', '→'));
          row.appendChild(el('b', '', esc(r[1]) || '（不唸）')); row.appendChild(el('span', 'grow'));
          row.appendChild(btn('btn sm', '▶ 試聽', function () { if (!HAS_TTS) return; ttsRun(ttsChunks(r[0])); }));
          row.appendChild(btn('btn sm ghost del', '🗑', function () { TTS.pron.splice(i, 1); pronSave(); draw(); renderTools(); }));
          list.appendChild(row);
        });
      }
      box.appendChild(list);
      var ar = el('div', 'pop-row'), a = el('input', 'num'), b = el('input', 'num');
      a.placeholder = '這個詞'; b.placeholder = '改唸成'; a.style.width = '38%'; b.style.width = '38%';
      ar.appendChild(a); ar.appendChild(el('span', '', '→')); ar.appendChild(b);
      function add() {
        var f = a.value.trim(), t = b.value.trim(); if (!f) return toast('請先填「這個詞」');
        var ex = TTS.pron.filter(function (r) { return r[0] === f; })[0]; if (ex) ex[1] = t; else TTS.pron.push([f, t]);
        a.value = ''; b.value = ''; pronSave(); draw(); renderTools();
      }
      ar.appendChild(btn('btn sm primary', '新增', add));
      box.appendChild(ar);
      var br = el('div', 'pop-row');
      br.appendChild(btn('btn sm', '加入常見多音字範例', function () { PRON_SAMPLE.forEach(function (s0) { if (!TTS.pron.some(function (r) { return r[0] === s0[0]; })) TTS.pron.push(s0.slice()); }); pronSave(); draw(); renderTools(); toast('已加入範例，不需要的可以刪掉'); }));
      box.appendChild(br);
      box.appendChild(el('p', 'hint', fbUser ? '已登入 Google：修正表會存在你自己的雲端硬碟，換電腦也在。' : '沒有登入 Google 時，修正表只存在這台電腦的這個瀏覽器。登入後（「💾 專案」→ 我的專案）才會跟著帳號走。'));
      var mb = el('div', 'modal-btns'); mb.appendChild(btn('btn primary', '完成', closeModal)); box.appendChild(mb);
      draw();
      if (fbUser) cloud.get('wb-pron.json').then(function (v) {
        if (!v || !Array.isArray(v.rules)) return; var ch = false;
        v.rules.forEach(function (r) { if (r && r[0] && !TTS.pron.some(function (x) { return x[0] === String(r[0]); })) { TTS.pron.push([String(r[0]), String(r[1] == null ? '' : r[1])]); ch = true; } });
        if (ch) { try { localStorage.setItem('wb-pron', JSON.stringify(TTS.pron)); } catch (e) {} draw(); renderTools(); }
      }).catch(function () {});
    });
  }
  function readPanel(anchor) {
    openPop(anchor, function (p) {
      p.appendChild(el('div', 'pop-h', '🔊 唸讀文字框'));
      if (!HAS_TTS) { p.appendChild(el('p', 'hint', '這個瀏覽器沒有語音功能，請改用電腦版 Chrome 或 Edge，或 iPad 的 Safari。')); return; }
      p.appendChild(el('div', 'pop-l tag t1', '🔘 開關'));
      p.appendChild(btn('mi' + (TTS.on ? ' on' : ''), TTS.on ? '✅ 唸讀功能：開（按一下關閉）' : '唸讀功能：關（按一下打開）', function () { TTS.on = !TTS.on; if (!TTS.on) ttsStop(); renderTools(); toast(TTS.on ? '🔊 唸讀已打開：在「選取」狀態點文字框就會唸；編輯中反白文字只唸反白的' : '唸讀已關閉'); readPanel(tbAnchor('read')); }));
      p.appendChild(el('p', 'hint', '打開後，點文字框（便利貼、圖形裡的字也可以）會唸出框裡全部文字；點兩下進入編輯後反白幾個字，只會唸反白的。每次重新整理網頁，這個開關會回到關閉。'));
      p.appendChild(el('div', 'pop-l tag t2', '↕️ 唸讀順序'));
      var dr = el('div', 'pop-row');
      [['h', '橫向（由上到下）'], ['v', '直向（由右到左）']].forEach(function (z) { dr.appendChild(btn('btn sm' + (TTS.dir === z[0] ? ' primary' : ''), z[1], function () { TTS.dir = z[0]; ttsSave(); readPanel(tbAnchor('read')); })); });
      p.appendChild(dr);
      p.appendChild(el('p', 'hint', '直式文字框請選「直向」，會從最右邊那一行開始唸；橫式文字框選哪個都是由上到下。'));
      p.appendChild(el('div', 'pop-l tag t3', '🔣 符號與讀音'));
      p.appendChild(btn('mi' + (TTS.sym ? ' on' : ''), TTS.sym ? '✅ 唸出符號與 emoji：是（按一下改成不唸）' : '唸出符號與 emoji：否（按一下改成要唸）', function () { TTS.sym = !TTS.sym; ttsSave(); readPanel(tbAnchor('read')); }));
      p.appendChild(btn('mi' + (TTS.marks.mode === 'say' ? ' on' : ''), TTS.marks.mode === 'say' ? '✅ 選項符號 ①②（1）：唸出（按一下改成略過）' : '選項符號 ①②（1）：略過（按一下改成唸出）', function () { TTS.marks.mode = TTS.marks.mode === 'say' ? 'skip' : 'say'; marksSave(); closePop(); renderTools(); }));
      p.appendChild(btn('mi', '🔣 編輯符號清單…', function () { closePop(); marksModal(); }));
      p.appendChild(btn('mi', '🔧 讀音修正（多音字唸錯時用）' + (TTS.pron.length ? '・' + TTS.pron.length + ' 條' : ''), function () { closePop(); pronModal(); }));
      p.appendChild(el('div', 'pop-l tag t4', '🗣 速度與聲音'));
      p.appendChild(el('div', 'pop-l', '速度（同一個聲音變快變慢）'));
      var sr = el('div', 'pop-row'), sl = el('input'), sv = el('b', 'tts-rate', TTS.rate.toFixed(2).replace(/0$/, '') + '×');
      sl.type = 'range'; sl.min = 0.5; sl.max = 1.6; sl.step = 0.05; sl.value = TTS.rate; sl.oninput = function () { sv.textContent = (+sl.value).toFixed(2).replace(/0$/, '') + '×'; }; sl.onchange = function () { ttsSetRate(+sl.value); };
      sr.appendChild(sl); sr.appendChild(sv); p.appendChild(sr);
      p.appendChild(el('div', 'pop-l', '聲音'));
      var vs = ttsVoices(), sel = el('select'), cur = ttsPick();
      if (!vs.length) sel.appendChild(el('option', '', '（這台電腦找不到中文語音）'));
      vs.forEach(function (v) { var op = el('option', '', v.name + '（' + v.lang + '）'); op.value = v.name; if (cur && cur.name === v.name) op.selected = true; sel.appendChild(op); });
      sel.onchange = function () { TTS.voice = sel.value; ttsSave(); };
      p.appendChild(sel);
      p.appendChild(btn('btn sm', '▶ 試聽', function () { TTS.on = true; ttsRun(['你好，這是試聽的聲音。']); renderTools(); }));
      p.appendChild(el('p', 'hint', '預設選「Google 國語（臺灣）」，沒有的話改用這台電腦上最接近的中文語音。iPad 的 Safari 只有系統內建的中文語音。'));
    });
  }
  /* ---------- 上傳字型：字型檔存在老師端，用到的字型會像圖片一樣傳給學生 ---------- */
  /* 讀字型檔裡的名稱（優先中文名）。TTC（字型集合檔）瀏覽器不能直接用，這裡把裡面每一個字型拆成獨立字型 */
  function sfntNames(ab, off) {
    var dv = new DataView(ab), out = {};
    try {
      var nt = dv.getUint16(off + 4);
      for (var i = 0; i < nt; i++) {
        var r = off + 12 + i * 16;
        if (String.fromCharCode(dv.getUint8(r), dv.getUint8(r + 1), dv.getUint8(r + 2), dv.getUint8(r + 3)) === 'name') {
          var to = dv.getUint32(r + 8), cnt = dv.getUint16(to + 2), so = to + dv.getUint16(to + 4);
          for (var k = 0; k < cnt; k++) {
            var q = to + 6 + k * 12, pid = dv.getUint16(q), lid = dv.getUint16(q + 4), nid = dv.getUint16(q + 6), len = dv.getUint16(q + 8), no = dv.getUint16(q + 10);
            if (pid !== 3 || (nid !== 1 && nid !== 4 && nid !== 16)) continue;
            var str = ''; for (var c = 0; c < len; c += 2) str += String.fromCharCode(dv.getUint16(so + no + c));
            var zh = lid === 0x0404 || lid === 0x0c04 || lid === 0x1004 || lid === 0x0804;
            out[(zh ? 'z' : 'e') + nid + (zh && lid !== 0x0404 ? 'x' : '')] = str;
          }
          break;
        }
      }
    } catch (e) {}
    return out;
  }
  function pickFontName(nm) { return nm.z4 || nm.z16 || nm.z1 || nm.z4x || nm.z16x || nm.z1x || nm.e4 || nm.e16 || nm.e1 || ''; }
  function ttcSplit(ab) {
    var dv = new DataView(ab), n = dv.getUint32(8), outs = [];
    for (var f = 0; f < n; f++) {
      var off = dv.getUint32(12 + f * 4), nt = dv.getUint16(off + 4), hl = 12 + nt * 16, tabs = [], total = hl;
      for (var i = 0; i < nt; i++) { var r = off + 12 + i * 16, len = dv.getUint32(r + 12); tabs.push({ r: r, o: dv.getUint32(r + 8), l: len, np: total }); total += (len + 3) & ~3; }
      var buf = new Uint8Array(total), src = new Uint8Array(ab), nd = new DataView(buf.buffer);
      buf.set(src.subarray(off, off + hl), 0);
      tabs.forEach(function (t, i) { buf.set(src.subarray(t.o, t.o + t.l), t.np); nd.setUint32(12 + i * 16 + 8, t.np); });
      outs.push(buf.buffer);
    }
    return outs;
  }
  function readAs(f, how) { return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.onerror = function () { rej(fr.error); }; fr[how](f); }); }
  /* 把一個字型檔（可能含多個字型）加進字型庫，回傳新增的字型清單 */
  function fontIngest(f) {
    var base = f.name.replace(/\.[^.]+$/, '');
    return readAs(f, 'readAsArrayBuffer').then(function (ab) {
      var u = new Uint8Array(ab, 0, 4), isTtc = String.fromCharCode(u[0], u[1], u[2], u[3]) === 'ttcf', woff = /^wOF/.test(String.fromCharCode(u[0], u[1], u[2]));
      var bufs = isTtc ? ttcSplit(ab) : [ab], made = [], seq = Promise.resolve();
      bufs.forEach(function (bf, i) {
        seq = seq.then(function () {
          var nm = woff ? '' : pickFontName(sfntNames(bf, 0)), name = nm || (bufs.length > 1 ? base + '-' + (i + 1) : base);
          return readAs(new Blob([bf]), 'readAsDataURL').then(function (d) {
            var id = 'fn' + WB.uid();
            return new FontFace('wbf-' + id, 'url(' + d + ')').load().then(function () {
              WB.setImg(id, d); idbPut('i', id, d); S.fonts = S.fonts || []; var ent = { id: id, name: name, file: base, size: bf.byteLength }; S.fonts.push(ent); save(); made.push(ent);
              return fbUser ? fontCloudPut(ent) : null;
            }).catch(function () {});
          });
        });
      });
      return seq.then(function () { return made; });
    });
  }
  function fontUpload(cb) {
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.ttf,.otf,.ttc,.woff,.woff2,font/*'; var done = false;
    function fin(v) { if (done) return; done = true; cb(v); }
    inp.onchange = function () {
      var f = inp.files && inp.files[0]; if (!f) return fin(null);
      if (f.size > 15 * 1048576) toast('字型檔很大（' + (f.size / 1048576).toFixed(0) + ' MB），讀取需要幾秒，傳給學生也會比較久', true);
      fontIngest(f).then(function (made) {
        if (!made.length) { toast('這個字型檔讀不出來，請確認是 .ttf .otf .ttc .woff 或 .woff2'); return fin(null); }
        toast('✅ 已加入字型「' + made.map(function (m) { return m.name; }).join('、') + '」' + (fbUser ? '（同步到雲端字型庫中）' : '（沒登入 Google，只存在這台電腦）'));
        fin(made[0]);
      }).catch(function () { toast('這個字型檔讀不出來'); fin(null); });
    };
    inp.addEventListener('cancel', function () { fin(null); });
    inp.click();
  }
  /* ---------- 字型庫：字型存在你自己的 Google 雲端硬碟（切成小塊存），每台電腦登入後都有 ---------- */
  var FCH = 3000000;
  function idbDel(store, k) { idbOpen(function (db) { if (!db) return; try { db.transaction(store, 'readwrite').objectStore(store).delete(k); } catch (e) {} }); }
  function fontIndexPatch(fn) { return cloud.get('wb-fonts.json').then(function (v) { v = v && v.fonts ? v : { fonts: {} }; fn(v.fonts); return cloud.set('wb-fonts.json', v); }); }
  function fontCloudPut(ent) {
    var d = WB.imgs[ent.id]; if (!d || !fbUser) return Promise.resolve();
    var n = Math.ceil(d.length / FCH), seq = Promise.resolve();
    for (var i = 0; i < n; i++) (function (i) { seq = seq.then(function () { return cloud.set('wb-font-' + ent.id + '-' + i + '.json', { d: d.slice(i * FCH, (i + 1) * FCH) }); }); })(i);
    return seq.then(function () { return fontIndexPatch(function (f) { f[ent.id] = { name: ent.name, file: ent.file, size: ent.size || Math.round(d.length * 0.75), n: n }; }); })
      .then(function () { ent.cloud = true; save(); toast('☁️ 字型「' + ent.name + '」已存進雲端字型庫', true); if (fontLibOpen()) fontLibModal(true); })
      .catch(function (e) { cloudErr(e); });
  }
  function fontCloudGet(id, n) {
    var seq = Promise.resolve(''), i;
    for (i = 0; i < n; i++) (function (i) { seq = seq.then(function (acc) { return cloud.get('wb-font-' + id + '-' + i + '.json').then(function (v) { if (!v || typeof v.d !== 'string') throw new Error('missing'); return acc + v.d; }); }); })(i);
    return seq;
  }
  function fontEnsure(id, cb, quiet) {
    if (!id || WB.imgs[id]) return cb(true);
    var ent = (S.fonts || []).filter(function (f) { return f.id === id; })[0];
    if (!fbUser || !ent) { toast('這個字型檔不在這台電腦，也沒有連上雲端，沒辦法使用'); return cb(false); }
    if (!quiet) toast('☁️ 正在從雲端字型庫下載「' + ent.name + '」（字型檔大時要等一下，下載好會自動套用）…', true);
    cloud.get('wb-fonts.json').then(function (v) {
      var e2 = v && v.fonts && v.fonts[id]; if (!e2) throw new Error('nofont');
      return fontCloudGet(id, e2.n || 1);
    }).then(function (d) { WB.setImg(id, d); idbPut('i', id, d); if (!quiet) toast('✅ 字型「' + ent.name + '」下載好了', true); cb(true); })
      .catch(function (er) { var why = er && er.message === 'need-login' ? 'Google 連線過期，請重新連線' : er && er.message === 'nofont' ? '雲端找不到這個字型' : /429|403/.test(er && er.message || '') ? '雲端太忙（下載太快被限流）' : '網路或雲端錯誤'; if (!quiet) toast('下載字型「' + ent.name + '」失敗（' + why + '）'); cb(false, why, er && er.message); });
  }
  function fontLibSync(cb) {
    if (!fbUser) return cb && cb();
    cloud.get('wb-fonts.json').then(function (v) {
      var fl = v && v.fonts || {}; S.fonts = S.fonts || []; var ch = false;
      var tomb = fontTomb();
      Object.keys(fl).forEach(function (id) {
        if (tomb[id]) { fontCloudRemove(id, fl[id].n || 1); return; }   /* 你刪過的字型：不再加回來，並補刪雲端殘留 */
        var e = S.fonts.filter(function (f) { return f.id === id; })[0];
        if (!e) { S.fonts.push({ id: id, name: fl[id].name, file: fl[id].file, size: fl[id].size, cloud: true }); ch = true; } else if (!e.cloud) { e.cloud = true; ch = true; }
      });
      S.fonts.forEach(function (e) { if (e.cloud && !fl[e.id]) { e.cloud = false; ch = true; } });
      if (ch) save(); cb && cb();
    }).catch(function () { cb && cb(); });
  }
  function fontTomb() { try { return JSON.parse(localStorage.getItem('wb-fontdel') || '{}') || {}; } catch (e) { return {}; } }
  function fontTombSet(id, on) { var t = fontTomb(); if (on) t[id] = 1; else delete t[id]; try { localStorage.setItem('wb-fontdel', JSON.stringify(t)); } catch (e) {} }
  function fontCloudRemove(id, n) {
    if (!fbUser) return Promise.resolve();
    return fontIndexPatch(function (f) { delete f[id]; }).then(function () {
      var seq = Promise.resolve();
      for (var i = 0; i < n; i++) (function (i) { seq = seq.then(function () { return cloud.remove('wb-font-' + id + '-' + i + '.json'); }); })(i);
      return seq;
    }).then(function () { fontTombSet(id, false); }).catch(function () {});
  }
  function fontDelete(ent, done) {
    var used = 0;
    S.pages.forEach(function (p) { p.objs.forEach(function (o) { if (o.ff === ent.id) used++; else if (o.rt && JSON.stringify(o.rt).indexOf('"f":"' + ent.id + '"') >= 0) used++; }); });
    confirmBox('要把字型「' + esc(ent.name) + '」從字型庫刪除嗎？' + (used ? '目前有 ' + used + ' 個文字框用到它，刪掉後會改回預設字型。' : '') + (ent.cloud ? '雲端字型庫裡的也會一起刪掉，救不回來。' : ''), '刪除', function () {
      S.pages.forEach(function (p) { p.objs.forEach(function (o) { if (o.ff === ent.id) delete o.ff; if (o.rt) o.rt.forEach(function (ln) { (ln || []).forEach(function (r) { if (r.f === ent.id) delete r.f; }); }); }); });
      S.fonts = S.fonts.filter(function (f) { return f.id !== ent.id; });
      delete WB.imgs[ent.id]; idbDel('i', ent.id); save();
      S.pages.forEach(function (p) { boardChanged('P:' + p.id); }); showBoard();
      toast('已刪除字型「' + ent.name + '」');
      if (fbUser && ent.cloud) {
        fontTombSet(ent.id, true);
        cloud.get('wb-fonts.json').then(function (v) { return v && v.fonts && v.fonts[ent.id] ? v.fonts[ent.id].n || 1 : 1; }).catch(function () { return 1; })
          .then(function (n) { return fontCloudRemove(ent.id, n); }).then(function () { done && done(); });
      } else done && done();
    });
  }
  /* 批次匯入：選一個放字型的資料夾，依關鍵字勾選，已在字型庫（同名）的自動跳過 */
  var fontBatchInp = null;
  var FB_KEYS = '標楷, 文鼎, 書法, 字嗨, Zihi';
  function fontBatchPick() {
    var inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true; inp.setAttribute('webkitdirectory', ''); inp.setAttribute('directory', '');
    fontBatchInp = inp;   /* 留著這個選檔元素，避免檔案參照被瀏覽器回收 */
    inp.onchange = function () {
      var all = Array.prototype.slice.call(inp.files || []).filter(function (f) { return /\.(ttf|otf|ttc|woff2?)$/i.test(f.name); });
      if (!all.length) return toast('這個資料夾裡沒有找到字型檔（.ttf .otf .ttc .woff）');
      fontBatchModal(all);
    };
    inp.click();
  }
  function fontBatchModal(all) {
    var rows = [], keysIn;
    function baseName(f) { return f.name.replace(/\.[^.]+$/, ''); }
    function have(f) { return (S.fonts || []).some(function (x) { return x.file === baseName(f) || x.name === baseName(f); }); }
    function keys() { return keysIn.value.split(/[,，、\s]+/).filter(Boolean).map(function (k) { return k.toLowerCase(); }); }
    function match(f) { var p = ((f.webkitRelativePath || '') + '/' + f.name).toLowerCase(); return keys().some(function (k) { return p.indexOf(k) >= 0; }); }
    modal(function (box) {
      box.classList.add('fontlib');
      box.appendChild(el('h3', '', '📁 批次匯入字型'));
      box.appendChild(el('p', 'hint', '找到 ' + all.length + ' 個字型檔。系統依「關鍵字」自動勾選（比對資料夾名稱和檔名），同名字型已在字型庫的會跳過。可以改關鍵字，也可以手動勾選。'));
      var kr = el('div', 'pop-row'); kr.appendChild(el('span', '', '關鍵字')); keysIn = el('input', 'num'); keysIn.style.width = '70%'; keysIn.value = FB_KEYS; kr.appendChild(keysIn); box.appendChild(kr);
      var list = el('div', 'pron-list'); box.appendChild(list);
      var sum = el('p', 'hint', ''); box.appendChild(sum);
      function total() { var n = 0, sz = 0; rows.forEach(function (r) { if (r.cb.checked) { n++; sz += r.f.size; } }); sum.textContent = '已勾選 ' + n + ' 個，共 ' + (sz / 1048576).toFixed(1) + ' MB' + (fbUser ? '（會同時存進雲端字型庫，需要一些時間）' : '（沒登入 Google，只存在這台電腦）'); }
      function draw(reset) {
        list.innerHTML = ''; rows = [];
        all.slice().sort(function (a, b) { return (match(b) ? 1 : 0) - (match(a) ? 1 : 0) || a.name.localeCompare(b.name); }).forEach(function (f) {
          var dup = have(f), r = el('label', 'pron-row'), cb = el('input'); cb.type = 'checkbox'; cb.checked = !dup && match(f); cb.disabled = dup; cb.onchange = total;
          r.appendChild(cb); r.appendChild(el('b', '', esc(baseName(f)))); r.appendChild(el('span', 'hint', (f.size / 1048576).toFixed(1) + ' MB' + (dup ? '・已在字型庫' : '') + (/\.ttc$/i.test(f.name) ? '・TTC（會拆成裡面的每個字型）' : '')));
          list.appendChild(r); rows.push({ f: f, cb: cb });
        });
        total();
      }
      keysIn.onchange = function () { draw(); };
      draw();
      var mb = el('div', 'modal-btns'), prog = el('span', 'hint', '');
      mb.appendChild(btn('btn', '取消', closeModal));
      mb.appendChild(btn('btn primary', '開始匯入', function () {
        var todo = rows.filter(function (r) { return r.cb.checked; }).map(function (r) { return r.f; });
        if (!todo.length) return toast('沒有勾選任何字型');
        var okN = 0, bad = [], i = 0;
        function next() {
          if (i >= todo.length) { closeModal(); toast('✅ 匯入完成：成功 ' + okN + ' 個' + (bad.length ? '，讀不出來 ' + bad.length + ' 個（' + bad.slice(0, 5).join('、') + (bad.length > 5 ? '…' : '') + '）' : ''), true); fontLibModal(); return; }
          var f = todo[i++]; prog.textContent = '匯入中 ' + i + '/' + todo.length + '：' + baseName(f);
          fontIngest(f).then(function (made) { if (made.length) okN += made.length; else bad.push(baseName(f)); next(); }).catch(function () { bad.push(baseName(f)); next(); });
        }
        mb.querySelectorAll('button').forEach(function (b) { b.disabled = true; }); next();
      }));
      box.appendChild(prog); box.appendChild(mb);
    });
  }
  /* 右鍵選單裡的「選字型」：另開一個小視窗（可關閉），一次看得到 5 個以上的字型和範字 */
  function openFontWin(menuEl, cur, pick) {
    closeFontWin();
    var w = el('div', 'fl-win'), hd = el('div', 'fl-win-h'); fontWin = w;
    hd.appendChild(el('b', '', '🔤 選字型（點一下就套用）')); hd.appendChild(el('span', 'grow'));
    hd.appendChild(btn('btn sm', '✕ 關閉', closeFontWin)); w.appendChild(hd);
    var list = el('div', 'fl-list'); w.appendChild(list);
    fontListUI(list, cur, function (id) { closeFontWin(); pick(id); });
    w.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    document.body.appendChild(w);
    var r = menuEl.getBoundingClientRect(), ww = w.offsetWidth, wh = w.offsetHeight;
    var left = r.right + 8 + ww <= innerWidth - 6 ? r.right + 8 : Math.max(6, r.left - ww - 8);
    if (left < 6 || left + ww > innerWidth - 6) left = Math.max(6, Math.min(innerWidth - ww - 6, r.left + 20));
    w.style.left = left + 'px'; w.style.top = Math.max(6, Math.min(innerHeight - wh - 6, r.top)) + 'px';
  }
  var FONT_SAMPLE = '國語學習 ㄅㄆㄇㄈ ABC 123';
  function fontListUI(box, cur, pick) {
    fontFixNames();
    [{ id: '', name: '（預設字型）' }].concat(S.fonts || []).forEach(function (it) {
      var b = el('button', 'fl-item' + ((cur || '') === it.id ? ' on' : '')), have = !it.id || !!WB.imgs[it.id];
      b.type = 'button'; b.appendChild(el('b', '', esc(it.name) + (have ? '' : '（雲端，點了才下載）')));
      var sm = el('span', 'fl-s', FONT_SAMPLE); if (it.id && have) { WB.ensureFont(it.id); sm.style.fontFamily = WB.ffam(it.id); }
      b.appendChild(sm); b.onclick = function () { pick(it.id); }; box.appendChild(b);
    });
  }
  /* 舊的字型：從字型檔裡讀出中文名稱（只做一次） */
  function fontFixNames() {
    (S.fonts || []).forEach(function (e) {
      if (e.nz || !WB.imgs[e.id]) return; e.nz = 1;
      try {
        var d = WB.imgs[e.id], b64 = d.slice(d.indexOf(',') + 1), bin = atob(b64), n = bin.length, u = new Uint8Array(n); for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
        if (String.fromCharCode(u[0], u[1], u[2]) === 'wOF') return;
        var nm = pickFontName(sfntNames(u.buffer, 0)); if (nm && nm !== e.name) { if (!e.file) e.file = e.name; e.name = nm; }
      } catch (er) {}
    }); save();
  }
  /* ---------- 匯出（備份）：把字型庫的字型存成檔案 ---------- */
  function fontBytes(f) { return new Promise(function (res) { fontEnsure(f.id, function (ok) { if (!ok) return res(null); fetch(WB.imgs[f.id]).then(function (r) { return r.arrayBuffer(); }).then(function (ab) { res(new Uint8Array(ab)); }).catch(function () { res(null); }); }, true); }); }
  function fontExt(u) { var t = String.fromCharCode(u[0], u[1], u[2], u[3]); return t === 'OTTO' ? '.otf' : t === 'wOFF' ? '.woff' : t === 'wOF2' ? '.woff2' : '.ttf'; }
  function fontFileName(f, u) { return String(f.file || f.name).replace(/[\\\/:*?"<>|]/g, '_') + fontExt(u); }
  function saveBlob(blob, name) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); URL.revokeObjectURL(a.href); }, 5000); }
  function fontExportOne(f) {
    toast('準備匯出「' + f.name + '」…', true);
    fontBytes(f).then(function (u) { if (!u) return toast('匯出失敗：這個字型檔不在這台電腦，也下載不到'); saveBlob(new Blob([u]), fontFileName(f, u)); toast('✅ 已下載「' + f.name + '」', true); });
  }
  var CRCT = null;
  function crc32(u) { if (!CRCT) { CRCT = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRCT[n] = c >>> 0; } } var r = 0xFFFFFFFF; for (var i = 0; i < u.length; i++) r = CRCT[(r ^ u[i]) & 255] ^ (r >>> 8); return (r ^ 0xFFFFFFFF) >>> 0; }
  function zipStore(files) {   /* 不壓縮的 zip（字型本來就壓縮過，不壓縮最穩） */
    var parts = [], cen = [], off = 0, enc = new TextEncoder(), d = new Date();
    var dt = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(), tm = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    files.forEach(function (f) {
      var nm = enc.encode(f.name), crc = crc32(f.data), h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, tm, true); h.setUint16(12, dt, true);
      h.setUint32(14, crc, true); h.setUint32(18, f.data.length, true); h.setUint32(22, f.data.length, true); h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), nm, f.data);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, tm, true); c.setUint16(14, dt, true);
      c.setUint32(16, crc, true); c.setUint32(20, f.data.length, true); c.setUint32(24, f.data.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
      cen.push(new Uint8Array(c.buffer), nm); off += 30 + nm.length + f.data.length;
    });
    var cl = 0; cen.forEach(function (x) { cl += x.length; });
    var e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cl, true); e.setUint32(16, off, true);
    return new Blob(parts.concat(cen, [new Uint8Array(e.buffer)]), { type: 'application/zip' });
  }
  function fontExportAll() {
    var list = (S.fonts || []).slice(), out = [], used = {}, i = 0, bad = 0;
    if (!list.length) return toast('字型庫是空的');
    function next() {
      if (i >= list.length) {
        if (!out.length) return toast('匯出失敗：沒有任何字型可以匯出');
        saveBlob(zipStore(out), '共用畫板字型備份_' + stamp() + '.zip'); toast('✅ 已匯出 ' + out.length + ' 個字型' + (bad ? '，' + bad + ' 個失敗' : '') + '（zip 內是原始字型檔，TTC 已拆成個別字型）', true); return;
      }
      var f = list[i++]; toast('📦 打包字型 ' + i + '/' + list.length + '：' + f.name, true);
      fontBytes(f).then(function (u) {
        if (!u) bad++; else { var nm = fontFileName(f, u), k = 1, base = nm; while (used[nm]) { nm = base.replace(/(\.[^.]+)$/, '-' + (++k) + '$1'); } used[nm] = 1; out.push({ name: nm, data: u }); }
        next();
      });
    }
    next();
  }
  function fontDownloadAll() {
    var todo = (S.fonts || []).filter(function (f) { return !WB.imgs[f.id]; }), i = 0, fails = [], stopped = false;
    if (!todo.length) return toast('字型都已經在這台電腦了');
    function summary() {
      if (fontLibOpen()) fontLibModal(true);
      if (!fails.length) return toast('✅ 全部下載完成（' + todo.length + ' 個）', true);
      modal(function (box) {
        box.appendChild(el('h3', '', '⬇ 下載結果'));
        box.appendChild(el('p', '', '成功 ' + (i - fails.length) + ' 個，沒有下載到的有 ' + fails.length + ' 個' + (stopped ? '，還有 ' + (todo.length - i) + ' 個沒開始下載' : '') + '：'));
        var ul = el('div', 'pron-list'); fails.forEach(function (x) { var r = el('div', 'pron-row'); r.appendChild(el('b', '', esc(x[0]))); r.appendChild(el('span', 'grow')); r.appendChild(el('span', 'hint', esc(x[1]))); ul.appendChild(r); }); box.appendChild(ul);
        var mb = el('div', 'modal-btns');
        mb.appendChild(btn('btn', '關閉', function () { closeModal(); if (fontLibOpen()) return; fontLibModal(); }));
        mb.appendChild(btn('btn primary', '只重新下載沒成功的', function () { closeModal(); fontDownloadAll(); }));
        box.appendChild(mb);
      });
    }
    function one(f, tries) {
      toast('⬇ 下載字型 ' + (i) + '/' + todo.length + '：' + f.name + (tries ? '（重試 ' + tries + '）' : ''), true);
      fontEnsure(f.id, function (ok, why, code) {
        if (ok) return next();
        if (code === 'need-login') { fails.push([f.name, why]); stopped = true; toast('⚠ Google 連線過期了，請先重新連線再按一次「全部下載」', false, true, true, '🔑 重新連線 Google', function () { drvLogin && drvLogin(); }); return summary(); }
        if (tries < 3) return setTimeout(function () { one(f, tries + 1); }, 1500 * (tries + 1) * (tries + 1));   /* 太快被雲端擋住時，等一下再試 */
        fails.push([f.name, why]); next();
      }, true);
    }
    function next() {
      if (i >= todo.length) return summary();
      var f = todo[i++]; one(f, 0);
    }
    next();
  }
  function fontLibOpen() { var m = $('modal'); return !!(m && !m.hidden && m.querySelector('.fontlib')); }
  function fontLibModal(redraw) {
    function build(box) {
      box.classList.add('fontlib');
      box.appendChild(el('h3', '', '🔤 字型庫'));
      box.appendChild(el('p', 'hint', fbUser ? '已登入 Google：上傳的字型會存在你自己的雲端硬碟，每台電腦登入後都能選。用不到的字型按 🗑 刪除，雲端的也會一起刪掉、釋放空間。' : '沒有登入 Google 時，字型只存在這台電腦的這個瀏覽器。登入後（「💾 專案」→ 我的專案）才能存進雲端字型庫、換電腦也在。'));
      var list = el('div', 'pron-list'); box.appendChild(list);
      S.fonts = S.fonts || []; fontFixNames();
      if (!S.fonts.length) list.appendChild(el('p', 'hint', '字型庫是空的，按下面「上傳字型」加入。'));
      S.fonts.forEach(function (f) {
        var row = el('div', 'pron-row'), have = !!WB.imgs[f.id], sz = f.size || (have ? Math.round(WB.imgs[f.id].length * 0.75) : 0);
        row.appendChild(el('b', '', esc(f.name))); if (have) { WB.ensureFont(f.id); var sp = el('span', 'fl-s', FONT_SAMPLE); sp.style.fontFamily = WB.ffam(f.id); sp.style.fontSize = '20px'; row.appendChild(sp); } row.appendChild(el('span', 'hint', (sz ? (sz / 1048576).toFixed(1) + ' MB・' : '') + (f.cloud ? '☁️已在雲端' : '只在這台電腦') + (have ? '' : '・未下載')));
        row.appendChild(el('span', 'grow'));
        if (fbUser && !f.cloud && have) row.appendChild(btn('btn sm', '☁️ 存到雲端', function () { toast('正在上傳到雲端…', true); fontCloudPut(f); }));
        row.appendChild(btn('btn sm', '⬇ 匯出', function () { fontExportOne(f); }));
        row.appendChild(btn('btn sm ghost del', '🗑', function () { closeModal(); fontDelete(f, function () { fontLibModal(); }); }));
        list.appendChild(row);
      });
      var mb = el('div', 'modal-btns');
      mb.appendChild(btn('btn', '⬆ 上傳字型', function () { fontUpload(function (f) { if (f) setTimeout(function () { fontLibModal(true); }, 200); }); }));
      if (fbUser && S.fonts.some(function (f) { return !WB.imgs[f.id]; })) mb.appendChild(btn('btn', '⬇ 全部下載到這台電腦', fontDownloadAll));
      if (S.fonts.length) mb.appendChild(btn('btn', '📦 全部匯出成 zip（備份）', fontExportAll));
      mb.appendChild(btn('btn', '📁 批次匯入（選資料夾）', fontBatchPick));
      mb.appendChild(btn('btn primary', '完成', closeModal)); box.appendChild(mb);
    }
    if (redraw) closeModal();
    modal(build);
    if (fbUser && !redraw) fontLibSync(function () { if (fontLibOpen()) fontLibModal(true); });
  }
  /* ---------- 加入圖片、文字、便利貼、連結 ---------- */
  function center(w, h) {
    var vp = V.vp, cx = vp.x + WB.W / vp.z / 2, cy = vp.y + WB.H / vp.z / 2;
    return { x: Math.round(cx - w / 2 + (Math.random() * 60 - 30)), y: Math.round(cy - h / 2 + (Math.random() * 40 - 20)) };
  }
  function toSelect() { tool.mode = 'select'; V.setTool(tool); if (S.lock) { S.lock = false; save(); V.setLocked(false); refreshAll(); } }
  function addText(txt, vert) {
    var w = vert ? 140 : 520, h = vert ? 420 : 120, c = center(w, h);
    toSelect();
    V.addObj({ id: WB.uid(), k: 't', by: 'T', x: c.x, y: c.y, w: w, h: h, r: 0, fx: false, txt: txt, v: !!vert, fs: 36, c: '#111111' });
    renderTools();
    if (!txt) setTimeout(function () { V.editText(V.sel); }, 30);
  }
  function ytId(t) {
    var m = String(t || '').trim().match(/^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})([^\s]*)$/);
    if (!m) return null; var st = (m[2].match(/[?&#]t=(\d+)/) || [])[1];
    return { yt: m[1], st: st ? +st : 0 };
  }
  /* Google 雲端硬碟的影片連結：https://drive.google.com/file/d/代號/view、…/open?id=代號 */
  function driveId(t) {
    var s = String(t || '').trim(); if (!/^(?:https?:\/\/)?(?:drive|docs)\.google\.com\//.test(s)) return null;
    var m = s.match(/\/file\/(?:u\/\d+\/)?d\/([\w-]{10,})/) || s.match(/[?&]id=([\w-]{10,})/);
    return m ? { dr: m[1] } : null;
  }
  function addSmart(t) { var y = ytId(t) || driveId(t); if (y) addVideo(y); else addText(t, false); }
  /* ---------- 上傳影片檔（只在老師這邊播放；學生看到預覽圖） ---------- */
  var VF_PROJ_MAX = 30 * 1048576, VF_MAX = 150 * 1048576, vfUrls = {};
  function vfUrl(id, cb) {
    if (vfUrls[id]) return cb(vfUrls[id]);
    var d = WB.imgs[id];
    function done(bl) { if (!bl) return cb(null); vfUrls[id] = URL.createObjectURL(bl); cb(vfUrls[id]); }
    if (typeof d === 'string' && d.indexOf('data:') === 0) { try { fetch(d).then(function (r) { return r.blob(); }).then(done).catch(function () { cb(null); }); } catch (e) { cb(null); } return; }
    idbGet('v', id, function (bl) { done(bl && bl.size ? bl : null); });
  }
  function vfPoster(file, cb) {   /* 抓影片畫面當預覽圖，順便量出長寬 */
    var u = URL.createObjectURL(file), v = document.createElement('video'), fin = false;
    v.muted = true; v.preload = 'metadata'; v.playsInline = true;
    function end(r) { if (fin) return; fin = true; URL.revokeObjectURL(u); cb(r); }
    v.onloadedmetadata = function () { try { v.currentTime = Math.min(1, (v.duration || 2) / 4); } catch (e) { end(null); } };
    v.onseeked = function () {
      try {
        var k = Math.min(1, 640 / Math.max(v.videoWidth, 1)), cv = document.createElement('canvas'); cv.width = Math.max(2, Math.round(v.videoWidth * k)); cv.height = Math.max(2, Math.round(v.videoHeight * k));
        cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height); end({ d: cv.toDataURL('image/jpeg', 0.7), w: v.videoWidth, h: v.videoHeight, dur: v.duration });
      } catch (e) { end(null); }
    };
    v.onerror = function () { end(null); }; setTimeout(function () { end(null); }, 15000); v.src = u;
  }
  function fmtMB(n) { return (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' MB'; }
  function addVideoFile(file, replaceId) {
    if (!file || !(/^video\//.test(file.type) || /\.(mp4|m4v|webm|mov|ogv)$/i.test(file.name))) return toast('這不是影片檔（支援 MP4、WebM、MOV）');
    if (file.size > VF_MAX) return toast('⚠ 這支影片 ' + fmtMB(file.size) + '，超過上限 150 MB，請先壓縮');
    function store(mode) {
      closeModal(); toast('🎬 正在處理影片…', true);
      vfPoster(file, function (po) {
        if (!po) { if (!/^video\//.test(file.type)) return toast('這支影片打不開，可能格式不支援（建議用 MP4）'); po = { d: '', w: 1280, h: 720 }; }
        var vf = replaceId ? (V.find(replaceId) || {}).vf : 'vf' + WB.uid();
        function put(cb2) { if (mode === 'proj') { var fr = new FileReader(); fr.onload = function () { WB.setImg(vf, fr.result); idbPut('i', vf, fr.result); delete vfUrls[vf]; cb2(); }; fr.readAsDataURL(file); } else { idbPut('v', vf, file); delete WB.imgs[vf]; delete vfUrls[vf]; cb2(); } }
        put(function () {
          if (replaceId) { var ro = V.find(replaceId); if (ro) { V.select(replaceId); V.change({ vn: file.name, vs: file.size, sv: mode }); WB.reloadVideo(replaceId); toast('✅ 已重新選好影片', false, true); } return; }
          var pid = null; if (po.d) { pid = 'im' + WB.uid(); WB.setImg(pid, po.d); idbPut('i', pid, po.d); }
          var w = 640, ar = po.w / Math.max(po.h, 1); if (ar < 1) w = Math.round(640 * ar * 1.2); var hh = Math.round(w / ar), c = center(w, hh);
          toSelect(); var vid0 = WB.uid();
          V.addObj({ id: vid0, vk: vid0, k: 'v', by: 'T', x: c.x, y: c.y, w: w, h: hh, r: 0, fx: false, vf: vf, vn: file.name, vs: file.size, sv: mode, src: pid || undefined });
          renderTools(); toast('🎬 已加入影片「' + file.name + '」。點播放鍵就能播放，學生那邊看到預覽圖', false, true);
        });
      });
    }
    if (replaceId) { var ro0 = V.find(replaceId); store(ro0 && ro0.sv === 'proj' && file.size <= VF_PROJ_MAX ? 'proj' : 'pc'); return; }
    modal(function (box) {
      box.appendChild(el('h3', '', '🎬 這支影片要怎麼存？'));
      box.appendChild(el('p', '', '「' + esc(file.name) + '」・' + fmtMB(file.size)));
      var okProj = file.size <= VF_PROJ_MAX;
      var b1 = btn('btn' + (okProj ? ' primary' : ''), '📁 存進專案（跟著專案走）', function () { store('proj'); }); b1.style.display = 'block'; b1.style.margin = '6px 0'; if (!okProj) { b1.disabled = true; b1.title = '超過 30 MB 不能存進專案'; } box.appendChild(b1);
      box.appendChild(el('p', 'hint', okProj ? '換電腦打開專案，影片也在。專案檔會變大。' : '這支影片超過 30 MB，只能選下面的方式。'));
      var b2 = btn('btn' + (okProj ? '' : ' primary'), '💻 只存在這台電腦的瀏覽器', function () { store('pc'); }); b2.style.display = 'block'; b2.style.margin = '6px 0'; box.appendChild(b2);
      box.appendChild(el('p', 'hint', '最多 150 MB，不會放進專案檔。換電腦或清除瀏覽器資料後，影片框會提示你重新選一次檔案。'));
      box.appendChild(el('p', 'hint', '兩種方式都只在你的畫面播放；學生的平板上看到影片的預覽圖。'));
      var row = el('div', 'modal-btns'); row.appendChild(btn('btn', '取消', closeModal)); box.appendChild(row);
    });
  }
  var HF_MAX = 15 * 1048576;
  function addHtmlFile(file, replaceId) {
    if (!file || !/\.html?$/i.test(file.name) && file.type !== 'text/html') return toast('這不是網頁檔（要選 .html 檔）');
    if (file.size > HF_MAX) return toast('⚠ 這個網頁檔 ' + fmtMB(file.size) + '，超過上限 15 MB');
    var fr = new FileReader();
    fr.onload = function () {
      var d = String(fr.result || '').replace(/^data:[^;,]*/, 'data:text/html'), id = 'hf' + WB.uid(); WB.setImg(id, d); idbPut('i', id, d);
      if (replaceId) { var ro = V.find(replaceId); if (ro) { V.changeById(replaceId, { hf: id, vn: file.name, vs: file.size, hn: (ro.hn || 0) + 1 }); toast('✅ 已換成「' + file.name + '」', false, true); } return; }
      var c = center(960, 540); toSelect(); var vid0 = WB.uid();
      V.addObj({ id: vid0, vk: vid0, k: 'v', by: 'T', x: c.x, y: c.y, w: 960, h: 540, r: 0, fx: false, hf: id, vn: file.name, vs: file.size });
      renderTools(); toast('🎬 已加入網頁動畫「' + file.name + '」，學生畫面也會播放', false, true);
    };
    fr.onerror = function () { toast('這個檔案讀不出來'); };
    fr.readAsDataURL(file);
  }
  function hfRelink(oid) { var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.html,.htm,text/html'; inp.onchange = function () { if (inp.files[0]) addHtmlFile(inp.files[0], oid); }; inp.click(); }
  function vfRelink(oid) {
    var o = V.find(oid); if (!o) return;
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'video/*,.mp4,.mov,.webm';
    inp.onchange = function () { var f = inp.files[0]; if (f) { if (o.vn && f.name !== o.vn && !confirm('你選的檔案是「' + f.name + '」，原本是「' + o.vn + '」，要換成這個嗎？')) return; addVideoFile(f, oid); } };
    inp.click();
  }
  function addVideo(y) {
    var c = center(640, 360); toSelect();
    var vid0 = WB.uid(); V.addObj({ id: vid0, vk: vid0, k: 'v', by: 'T', x: c.x, y: c.y, w: 640, h: 360, r: 0, fx: false, yt: y.yt, dr: y.dr, st: y.st || 0 });
    renderTools(); toast(y.dr ? '🎬 已加入雲端硬碟影片。請確認該檔案的共用設定是「知道連結的人都能檢視」，學生才看得到' : '🎬 已加入影片。你按播放／暫停時，學生的影片會跟著同步');
  }
  function addNote(color) {
    var c = center(220, 220); toSelect();
    V.addObj({ id: WB.uid(), k: 'n', by: 'T', x: c.x, y: c.y, w: 220, h: 220, r: 0, fx: false, c: color, txt: '', fs: 28 });
    renderTools(); setTimeout(function () { V.editText(V.sel); }, 30);
  }
  function addLinkBox(video) {
    modal(function (box) {
      box.appendChild(el('h3', '', video ? '🎬 加入影片（YouTube 或 Google 雲端硬碟）' : '🔗 加入連結'));
      box.appendChild(el('p', '', video ? '把 YouTube 或 Google 雲端硬碟的影片網址貼在下面，畫板上會出現可以播放的影片框。雲端硬碟的檔案要先設成「知道連結的人都能檢視」。' : '把網址貼在下面，畫板上會出現可以點的連結；YouTube 網址會自動變成影片框。'));
      var i = el('input', 'wide-in'); i.placeholder = 'https://…'; box.appendChild(i);
      var row = el('div', 'modal-btns');
      row.appendChild(btn('btn', '取消', closeModal));
      row.appendChild(btn('btn primary', '加入', function () {
        var u = i.value.trim(); if (!u) return; if (!/^https?:\/\//.test(u) && !/^www\./.test(u)) u = 'https://' + u;
        closeModal(); addSmart(u);
      }));
      box.appendChild(row); setTimeout(function () { i.focus(); }, 30);
    });
  }
  function addImageFile(file) {
    if (!file || !/^image\//.test(file.type)) return toast('這不是圖片檔');
    if (file.type === 'image/gif') return addGifFile(file);
    var fr = new FileReader();
    fr.onload = function () {
      var im = new Image();
      im.onload = function () {
        var k = Math.min(1, 1600 / Math.max(im.width, im.height)), w = Math.round(im.width * k), h = Math.round(im.height * k);
        var cv = document.createElement('canvas'); cv.width = w; cv.height = h; var cx = cv.getContext('2d');
        cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); cx.drawImage(im, 0, 0, w, h);
        var q = 0.85, d = cv.toDataURL('image/jpeg', q);
        while (d.length > 450000 && q > 0.4) { q -= 0.12; d = cv.toDataURL('image/jpeg', q); }
        var id = 'im' + WB.uid(); WB.setImg(id, d); idbPut('i', id, d);
        var f = Math.min(1, (WB.W * 0.7) / w, (WB.H * 0.7) / h), ww = Math.round(w * f), hh = Math.round(h * f), c = center(ww, hh);
        toSelect();
        V.addObj({ id: WB.uid(), k: 'i', by: 'T', x: c.x, y: c.y, w: ww, h: hh, r: 0, fx: false, src: id });
        renderTools(); toast('🖼️ 已加入圖片，可以拖角落調整大小');
      };
      im.onerror = function () { toast('這張圖片打不開'); };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  }
  /* GIF 動圖：不轉成 JPEG，原樣放進畫布（會一直循環播放） */
  var GIF_WARN = 1536 * 1024, GIF_MAX = 20 * 1048576;
  function addGifFile(file) {
    if (file.size > GIF_MAX) return toast('⚠ 這個 GIF 太大了（' + (file.size / 1048576).toFixed(1) + ' MB，超過上限 20 MB），請先壓縮或改用影片');
    var fr = new FileReader();
    fr.onload = function () {
      var im = new Image();
      im.onload = function () {
        var w = im.naturalWidth, h2 = im.naturalHeight, id = 'im' + WB.uid(); WB.setImg(id, fr.result); idbPut('i', id, fr.result);
        var f = Math.min(1, (WB.W * 0.7) / w, (WB.H * 0.7) / h2), ww = Math.round(w * f), hh = Math.round(h2 * f), c = center(ww, hh);
        toSelect();
        V.addObj({ id: WB.uid(), k: 'i', by: 'T', x: c.x, y: c.y, w: ww, h: hh, r: 0, fx: false, src: id, an: 1 });
        renderTools(); toast(file.size > GIF_WARN ? '🎞️ 已加入動圖（' + (file.size / 1048576).toFixed(1) + ' MB，同步給學生會比較慢，建議到「圖片編輯」按「🗜 壓縮圖像」）' : '🎞️ 已加入動圖，會一直循環播放');
      };
      im.onerror = function () { toast('這張 GIF 打不開'); };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  }
  /* 從網站直接把圖片拖到畫布：抓得到就放進來，被網站擋住就提示另存 */
  function addImageUrl(url) {
    if (!/^https?:\/\//.test(url)) return;
    toast('正在抓圖片…');
    fetch(url).then(function (r) { if (!r.ok) throw new Error('x'); return r.blob(); }).then(function (b) {
      if (!/^image\//.test(b.type)) throw new Error('t'); addImageFile(new File([b], 'web', { type: b.type }));
    }).catch(function () { toast('⚠ 這個網站不讓直接抓圖片。請在圖片上按右鍵「另存圖片」，再把檔案拖進來'); });
  }
  document.addEventListener('paste', function (e) {
    var a = document.activeElement; if (a && (a.isContentEditable || /INPUT|TEXTAREA/.test(a.tagName))) return;
    var items = (e.clipboardData && e.clipboardData.items) || [];
    for (var i = 0; i < items.length; i++) if (items[i].type.indexOf('image/') === 0) { e.preventDefault(); addImageFile(items[i].getAsFile()); return; }
    var t = e.clipboardData && e.clipboardData.getData('text/plain');
    if (objClip && (!t || !t.trim() || t.indexOf(CLIP_MARK) === 0)) { e.preventDefault(); pasteObjs(); return; }
    if (t && t.trim()) { e.preventDefault(); addSmart(t.trim()); }
  });
  /* ---------- 物件剪下／拷貝／貼上（可以貼到別頁） ---------- */
  var objClip = null, CLIP_MARK = 'wb-obj:';
  function selObjs() {
    if (V.multi) return V.multi.map(function (id) { return V.objs.filter(function (o) { return o.id === id; })[0]; }).filter(Boolean);
    var o = V.sel && V.objs.filter(function (x) { return x.id === V.sel; })[0]; return o ? [o] : [];
  }
  function copyObjs(cut) {
    var list = selObjs(); if (!list.length) return toast('請先選取要' + (cut ? '剪下' : '拷貝') + '的物件');
    if (cut && list.some(function (o) { return o.lk; })) return toast('有鎖定的物件，請先解除鎖定才能剪下');
    objClip = { objs: list.map(function (o) { return WB.clone(o); }), pid: V.bid, cut: !!cut, n: 0 };
    try { navigator.clipboard.writeText(CLIP_MARK + Date.now()).catch(function () {}); } catch (x) {}
    if (cut) { if (V.multi) V.groupOp('del'); else V.deleteSel(); renderTools(); }
    toast((cut ? '✂️ 已剪下 ' : '📋 已拷貝 ') + list.length + ' 個物件，切到要放的頁面按 Ctrl+V（或「插入 → 貼上」）');
  }
  function pasteObjs() {
    if (!objClip) return false; if (V.locked) { toast('這一頁目前不能編輯'); return true; }
    var off = (objClip.pid === V.bid && !objClip.cut ? 40 : 0) + 40 * objClip.n++, gm = {}, ids = [];
    objClip.objs.forEach(function (o) {
      var n = WB.clone(o); n.id = WB.uid(); n.by = 'T'; n.x = (n.x || 0) + off; n.y = (n.y || 0) + off; delete n.lk; delete n.cs;
      if (n.pts) n.pts = n.pts.map(function (p) { return p; });
      if (o.gp) { gm[o.gp] = gm[o.gp] || ('G' + WB.uid()); n.gp = gm[o.gp]; }
      V.addObj(n); ids.push(n.id);
    });
    if (ids.length > 1) V.setMulti(ids);
    renderTools(); toast('📋 已貼上 ' + ids.length + ' 個物件'); return true;
  }
  function pasteButton() {
    if (!navigator.clipboard || !navigator.clipboard.read) { if (pasteObjs()) return; toast('這台裝置請直接按 Ctrl+V（Mac 按 ⌘+V）貼上'); return; }
    navigator.clipboard.read().then(function (items) {
      for (var i = 0; i < items.length; i++) {
        var it = items[i], img = it.types.filter(function (t) { return t.indexOf('image/') === 0; })[0];
        if (img) return it.getType(img).then(function (b) { addImageFile(new File([b], 'paste', { type: img })); });
      }
      for (var j = 0; j < items.length; j++) if (items[j].types.indexOf('text/plain') >= 0) return items[j].getType('text/plain').then(function (b) { return b.text(); }).then(function (t) { if (t.indexOf(CLIP_MARK) === 0 && pasteObjs()) return; if (t.trim()) addSmart(t.trim()); });
      if (pasteObjs()) return; toast('剪貼簿裡沒有圖片或文字');
    }).catch(function () { if (pasteObjs()) return; toast('沒有權限讀取剪貼簿，請改按 Ctrl+V（Mac 按 ⌘+V）'); });
  }
  $('pdf-in').onchange = function () { importPages(this.files); this.value = ''; };
  $('file-in').onchange = function () { [].forEach.call(this.files, addImageFile); this.value = ''; };
  $('board-host').addEventListener('dragover', function (e) { e.preventDefault(); });
  /* 拖檔案進來時，網頁動畫、影片的小視窗先不接收，檔案才會掉到畫板上 */
  var dragT = null;
  document.addEventListener('dragenter', function (e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) { document.body.classList.add('drag-file'); clearTimeout(dragT); } }, true);
  document.addEventListener('dragover', function () { clearTimeout(dragT); dragT = setTimeout(function () { document.body.classList.remove('drag-file'); }, 400); }, true);
  ['drop', 'dragend'].forEach(function (ev) { document.addEventListener(ev, function () { clearTimeout(dragT); document.body.classList.remove('drag-file'); }, true); });
  $('board-host').addEventListener('drop', function (e) { e.preventDefault(); var dfs = e.dataTransfer.files || []; var vfs = [].filter.call(dfs, function (f) { return /^video\//.test(f.type) || /\.(mp4|m4v|webm|mov|ogv)$/i.test(f.name); }); if (vfs.length) { addVideoFile(vfs[0]); return; }
    var hfs = [].filter.call(dfs, function (f) { return /\.html?$/i.test(f.name) || f.type === 'text/html'; }); if (hfs.length) { hfs.forEach(function (f) { addHtmlFile(f); }); return; }
    var pj = [].filter.call(dfs, function (f) { return isProjFile(f); }); if (pj.length) { openProjFile(pj[0]); return; }
    if (!dfs.length) { var u = (e.dataTransfer.getData('text/uri-list') || '').split('\n')[0].trim(); if (!u) { var m = /<img[^>]+src=["']([^"']+)/i.exec(e.dataTransfer.getData('text/html') || ''); u = m ? m[1] : ''; } if (u) addImageUrl(u); return; } [].forEach.call(dfs, addImageFile); });
  WB.onImg(function () { S.pages.forEach(function (p) { boardChanged('P:' + p.id); }); for (var g in taskThumbs) boardChanged('G:' + g); });

  /* ---------- 頁面欄（可收合，每頁有 ⋯ 選單） ---------- */
  var thumbs = {}, pgPeek = false, pgT = null;
  var pgNoPeek = null, lastM = [0, 0];
  document.addEventListener('pointermove', function (e) { lastM = [e.clientX, e.clientY]; }, true);
  function pgPeekOn() {
    clearTimeout(pgT); if (S.pagesOpen || pgPeek) return;
    if (pgNoPeek) { if (Math.hypot(lastM[0] - pgNoPeek[0], lastM[1] - pgNoPeek[1]) < 50) return; pgNoPeek = null; } pgPeek = true; renderPages(); }
  function pgPeekLeave() { clearTimeout(pgT); if (!pgPeek) return; pgT = setTimeout(function () { pgPeek = false; renderPages(); }, 1000); }
  /* 自動收摺的保險：滑鼠移到網頁動畫、影片這類內嵌畫面上時，外面的頁面收不到「滑鼠離開」，
     工具列重畫時舊按鈕也收不到；所以另外看滑鼠現在在哪裡，離開了就照時間收起來 */
  var swOut = { pop: null, pg: null, nav: null };
  function swInside(t, sel) { return !!(t && t.closest && t.closest(sel)); }
  function hoverSweep(t) {
    var hp = pop && pop.classList.contains('hov');
    if (hp && !(pop.contains(t) || swInside(t, '[data-pop]'))) { if (!swOut.pop) swOut.pop = setTimeout(function () { swOut.pop = null; var lt = swLast; if (pop && pop.classList.contains('hov') && !(pop.contains(lt) || swInside(lt, '[data-pop]'))) closePop(); }, 400); }
    else if (swOut.pop) { clearTimeout(swOut.pop); swOut.pop = null; }
    if (pgPeek && !S.pagesOpen && !swInside(t, '#pages,#pages-open')) { if (!swOut.pg) { swOut.pg = 1; pgPeekLeave(); } }
    else if (swOut.pg) { swOut.pg = null; clearTimeout(pgT); }
    ['pg-nav', 'show-nav'].forEach(function (id) {
      var n = document.getElementById(id); if (!n || !n.classList.contains('open') || !n._later) return;
      if (!n.contains(t)) { if (!n._sw) { n._sw = 1; n._later(); } } else n._sw = 0;
    });
  }
  var swLast = null;
  ['pointermove', 'pointerover'].forEach(function (ev) { document.addEventListener(ev, function (e) { if (e.pointerType && e.pointerType !== 'mouse') return; swLast = e.target; hoverSweep(e.target); }, true); });
  /* 點進網頁動畫或 YouTube 影片時，外面的頁面收不到點擊：開著的選單照樣要關掉 */
  window.addEventListener('blur', function () {
    setTimeout(function () {
      var ae = document.activeElement; if (!ae || ae.tagName !== 'IFRAME') return;
      swLast = ae; closePop(); hoverSweep(ae);
    }, 0);
  });
  function pgPeekWire() {
    ['pages', 'pages-open'].forEach(function (id) { var e = $(id); e.addEventListener('mouseenter', function () { if (CAN_HOVER) pgPeekOn(); }); e.addEventListener('mouseleave', function () { if (CAN_HOVER) pgPeekLeave(); }); });
  }
  function renderPages() {
    renderPgNav();
    var box = $('pages'); box.innerHTML = '';
    if (S.pagesOpen) pgPeek = false;
    document.body.classList.toggle('pages-closed', !S.pagesOpen);
    document.body.classList.toggle('pages-peek', !S.pagesOpen && pgPeek);
    $('pages-open').hidden = !!S.pagesOpen;
    if (!S.pagesOpen && !pgPeek) { V.refit(); return; }
    var h = el('div', 'pages-h'); h.appendChild(el('span', '', '頁面（' + S.pages.length + '）'));
    h.appendChild(btn('ic', '🔲', allThumbs)).title = '看全部頁面的縮圖';
    h.appendChild(btn('ic swap-b', '⇄', function () { setSwap(!document.body.classList.contains('swap')); })).title = '頁面欄和工具欄左右互換';
    if (pgPeek && !S.pagesOpen) h.appendChild(btn('ic', '📌', function () { S.pagesOpen = true; save(); renderPages(); setTimeout(V.refit, 50); })).title = '固定打開頁面欄（不會自動收起）';
    else h.appendChild(btn('ic', document.body.classList.contains('swap') ? '▶' : '◀', function () { S.pagesOpen = false; pgPeek = false; save(); renderPages(); setTimeout(V.refit, 50); })).title = '收起頁面欄';
    box.appendChild(h);
    var list = el('div', 'pg-list');
    S.pages.forEach(function (p, i) {
      var card = el('div', 'pg' + (p.id === S.cur && tv.kind === 'page' ? ' on' : ''));
      var cv = el('canvas'); cv.width = 160; cv.height = 90; thumbs[p.id] = cv; drawThumb(cv, p.objs);
      card.appendChild(el('span', 'pg-no', i + 1));
      card.appendChild(cv);
      var tags = [];
      if (p.id === S.cur) tags.push(S.mode !== 'work' ? '學生看這頁' : '老師畫面');
      var ag = liveGroups().filter(function (g) { return S.groups[g].cur === p.id; }).length;
      if (ag) tags.push('指派 ' + ag + ' 組');
      if (tags.length) card.appendChild(el('span', 'pg-tag', tags.join('・')));
      card.onclick = function (e) { if (e.target.closest('.pg-menu')) return; S.cur = p.id; S.zoom = null; tv = { kind: 'page' }; save(); refreshAll(); showBoard(); };
      var mb = btn('pg-menu', '⋯', function (e) { e.stopPropagation(); pageMenu(mb, p); }); mb.title = '更多動作'; mb.dataset.pop = 1;
      card.appendChild(mb);
      list.appendChild(card);
    });
    box.appendChild(list);
    box.appendChild(btn('pg-add', '＋ 新增一頁', function () { newPage(S.cur); }));
  }
  function setSwap(b) { document.body.classList.toggle('swap', b); try { localStorage.setItem('wb-swap', b ? '1' : ''); } catch (e) {} $('pages-open').firstChild.textContent = b ? '◀' : '▶'; renderPages(); closePop(); setTimeout(V.refit, 50); toast(b ? '⇄ 頁面欄在右邊、工具欄在左邊' : '⇄ 頁面欄在左邊、工具欄在右邊'); }
  try { if (localStorage.getItem('wb-swap')) { document.body.classList.add('swap'); $('pages-open').firstChild.textContent = '◀'; } } catch (e) {}
  pgPeekWire();
  $('pages-open').onclick = function () { S.pagesOpen = true; save(); renderPages(); setTimeout(V.refit, 50); };
  /* 快速選頁：畫板下方浮動的 ◀ 頁碼/總頁數 ▶ ＋（不佔畫板空間） */
  function goPage(i) {
    i = Math.max(0, Math.min(S.pages.length - 1, i)); if (S.pages[i].id === S.cur && tv.kind === 'page') return;
    S.cur = S.pages[i].id; S.zoom = null; tv = { kind: 'page' }; save(); refreshAll(); showBoard(); renderPages(); renderCtx(); renderNav();
  }
  function renderPgNav() {
    var host = $('board-host'), n = $('pg-nav');
    if (!n) { n = el('div', 'pg-nav'); n.id = 'pg-nav'; host.appendChild(n); }
    n.hidden = S.mode === 'show' || tv.kind !== 'page';
    if (n.hidden) return;
    if (!n._w) {
      n._w = 1;
      var tmr = null;
      n._open = function () { clearTimeout(tmr); n.classList.add('open'); };
      n._shut = function () { clearTimeout(tmr); if (document.activeElement && document.activeElement.classList.contains('pn-in')) return; n.classList.remove('open'); };
      n._later = function () { clearTimeout(tmr); tmr = setTimeout(n._shut, 2000); };
      n.addEventListener('mouseenter', function () { if (CAN_HOVER) n._open(); });
      n.addEventListener('mouseleave', function () { n._later(); });
      n.addEventListener('pointerdown', function () { n._open(); });
      n.addEventListener('pointerup', function () { n._later(); });
      n.addEventListener('keydown', function () { n._open(); n._later(); });
    }
    var i = pageIdx(S.cur), tot = S.pages.length;
    n.innerHTML = '';
    var a = btn('pn-b', '‹', function () { goPage(pageIdx(S.cur) - 1); }); a.disabled = i <= 0; a.title = '上一頁'; n.appendChild(a);
    var inp = el('input', 'pn-in'); inp.type = 'text'; inp.inputMode = 'numeric'; inp.value = String(i + 1); inp.title = '點一下輸入頁碼，按 Enter 跳到那一頁';
    inp.onfocus = function () { inp.select(); };
    inp.onkeydown = function (e) { e.stopPropagation(); if (e.key === 'Enter') { var v = parseInt(inp.value, 10); if (v >= 1 && v <= S.pages.length) goPage(v - 1); else { toast('頁碼要在 1 到 ' + S.pages.length + ' 之間'); inp.value = String(pageIdx(S.cur) + 1); } inp.blur(); } else if (e.key === 'Escape') { inp.value = String(pageIdx(S.cur) + 1); inp.blur(); } };
    inp.onblur = function () { inp.value = String(pageIdx(S.cur) + 1); };
    n.appendChild(inp); n.appendChild(el('span', 'pn-t', '/ ' + tot));
    var b = btn('pn-b', '›', function () { goPage(pageIdx(S.cur) + 1); }); b.disabled = i >= tot - 1; b.title = '下一頁'; n.appendChild(b);
    n.appendChild(btn('pn-b pn-add', '＋', function () { newPage(S.cur); })).title = '在這一頁後面立刻加一張空白頁';
    n.appendChild(btn('pn-b pn-min', '⌄', function (e) { n._shut(); })).title = '收摺（滑鼠離開 2 秒也會自動收摺）';
    n.appendChild(el('span', 'pn-grip'));
  }
  function allThumbs(keepSel) {
    var sel = Array.isArray(keepSel) ? keepSel : [];
    modal(function (box) {
      box.classList.add('ov-box');
      var hd = el('div', 'help-top'); hd.appendChild(el('h3', '', '🔲 全部頁面（' + S.pages.length + '）')); hd.appendChild(btn('btn', '✕ 關閉', closeModal)); box.appendChild(hd);
      var tools = el('div', 'th-tools'); box.appendChild(tools);
      box.appendChild(el('p', 'hint', '點縮圖跳到那一頁；勾右上角的小框可以多選；按住 ⠿ 拖曳可以把頁面（選了多頁就一起）移到想要的位置。'));
      var g = el('div', 'th-grid'); box.appendChild(g);
      var cards = [];
      function tdraw() {
        tools.innerHTML = '';
        tools.appendChild(btn('btn sm', sel.length === S.pages.length ? '☐ 取消全選' : '☑ 全選', function () { sel = sel.length === S.pages.length ? [] : S.pages.map(function (p) { return p.id; }); paint(); }));
        var d = btn('btn sm danger', '🗑 刪除選取的頁面' + (sel.length ? '（' + sel.length + '）' : ''), function () {
          if (!sel.length) return;
          if (sel.length >= S.pages.length) return toast('至少要留下一頁');
          var ids = sel.slice();
          confirmBox('要刪除選取的 ' + ids.length + ' 頁嗎？（指派到這些頁的組別作答內容也會一起刪除，刪掉就救不回來）', '刪除', function () { ids.forEach(delPage); toast('已刪除 ' + ids.length + ' 頁'); allThumbs([]); });
        }); d.disabled = !sel.length; tools.appendChild(d);
        tools.appendChild(el('span', 'hint', sel.length ? '已選 ' + sel.length + ' 頁' : '還沒有選頁面'));
      }
      function paint() {
        tdraw();
        cards.forEach(function (c) { var on = sel.indexOf(c._pid) >= 0; c.classList.toggle('sel', on); c._ck.textContent = on ? '☑' : '☐'; });
      }
      S.pages.forEach(function (p, i) {
        var c = el('div', 'th-card' + (p.id === S.cur ? ' on' : '')); c._pid = p.id; var cv = el('canvas'); cv.width = 240; cv.height = 135; drawThumb(cv, p.objs);
        c.appendChild(cv); c.appendChild(el('span', 'th-no', String(i + 1)));
        var ck = el('button', 'th-ck', '☐'); ck.title = '勾選'; c._ck = ck;
        ck.onclick = function (e) { e.stopPropagation(); var k = sel.indexOf(p.id); if (k >= 0) sel.splice(k, 1); else sel.push(p.id); paint(); };
        c.appendChild(ck);
        var hdl = el('span', 'th-hd', '⠿'); hdl.title = '按住拖曳來移動位置'; c.appendChild(hdl);
        c.onclick = function () { closeModal(); goPage(i); };
        hdl.onpointerdown = function (e) { e.preventDefault(); e.stopPropagation(); startDrag(e, p.id); };
        g.appendChild(c); cards.push(c);
      });
      var add = el('button', 'th-card th-add', '＋<br><small>新增一頁</small>'); add.onclick = function () { closeModal(); newPage(S.cur); };
      g.appendChild(add);
      function startDrag(e, pid) {
        var moving = sel.indexOf(pid) >= 0 ? S.pages.map(function (x) { return x.id; }).filter(function (id) { return sel.indexOf(id) >= 0; }) : [pid];
        var ghost = el('div', 'th-ghost', '⠿ ' + moving.length + ' 頁'); document.body.appendChild(ghost);
        var tgt = null, side = 0;
        cards.forEach(function (c) { c.classList.toggle('mv', moving.indexOf(c._pid) >= 0); });
        function mark() { cards.forEach(function (c) { c.classList.remove('drop-b', 'drop-a'); }); if (tgt) tgt.classList.add(side < 0 ? 'drop-b' : 'drop-a'); }
        function mv(ev) {
          ghost.style.left = (ev.clientX + 10) + 'px'; ghost.style.top = (ev.clientY + 10) + 'px';
          var gb = g.getBoundingClientRect(); if (ev.clientY < gb.top + 30) g.scrollTop -= 14; else if (ev.clientY > gb.bottom - 30) g.scrollTop += 14;
          var t = document.elementFromPoint(ev.clientX, ev.clientY); t = t && t.closest ? t.closest('.th-card') : null;
          if (t && t._pid && moving.indexOf(t._pid) < 0) { var r = t.getBoundingClientRect(); tgt = t; side = ev.clientX < r.left + r.width / 2 ? -1 : 1; } else if (t && t.classList.contains('th-add')) { tgt = cards[cards.length - 1]; side = 1; if (moving.indexOf(tgt._pid) >= 0) tgt = null; } else tgt = null;
          mark();
        }
        function up() {
          document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
          ghost.remove();
          if (!tgt) { cards.forEach(function (c) { c.classList.remove('mv', 'drop-b', 'drop-a'); }); return; }
          var mset = {}; moving.forEach(function (id) { mset[id] = 1; });
          var mp = S.pages.filter(function (x) { return mset[x.id]; }), rest = S.pages.filter(function (x) { return !mset[x.id]; });
          var ti = rest.map(function (x) { return x.id; }).indexOf(tgt._pid); if (ti < 0) return;
          rest.splice.apply(rest, [side < 0 ? ti : ti + 1, 0].concat(mp));
          S.pages.length = 0; rest.forEach(function (x) { S.pages.push(x); });
          save(); renderPages(); refreshAll(); renderPgNav(); toast('已移動 ' + mp.length + ' 頁'); allThumbs(sel);
        }
        document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
        mv(e);
      }
      paint();
    });
  }
  function newPage(after, objs, bg, bc) {
    var np = { id: WB.uid(), objs: objs || [], bg: bg || '', bc: bc === undefined ? (S.defBc || '') : (bc || '') }, idx = pageIdx(after);
    S.pages.splice(idx + 1, 0, np); S.cur = np.id; S.zoom = null; tv = { kind: 'page' }; save(); refreshAll(); showBoard();
    setTimeout(function () { var on = $('pages').querySelector('.pg.on'); if (on) on.scrollIntoView({ block: 'nearest' }); }, 30);
    return np;
  }
  function pageMenu(anchor, p) {
    var i = pageIdx(p.id);
    openPop(anchor, function (m) {
      m.classList.add('menu');
      m.appendChild(el('div', 'pop-h', '第 ' + (i + 1) + ' 頁'));
      var M = m;
      function sec(title, tone) { m = el('div', 'msec'); m.appendChild(el('div', 'pop-l tag ' + tone, title)); M.appendChild(m); }
      function item(html, fn, cls) { m.appendChild(btn('mi' + (cls ? ' ' + cls : ''), html, function () { closePop(); fn(); })); }
      sec('📽️ 顯示與同步', 't2');
      item('📽️ 顯示這一頁（老師畫面）', function () { S.cur = p.id; S.zoom = null; tv = { kind: 'page' }; save(); refreshAll(); showBoard(); });
      item('🔄 強制同步給所有學生', forceSync);
      sec('📋 指派給學生', 't3');
      item('📋 指派給組別…', function () { openTask([p.id]); });
      item('📋 直接指派給全部組別', function () { assignPages([p.id], liveGroups()); S.assignAll = p.id; save(); toast('已把第 ' + (i + 1) + ' 頁指派給全部組別' + (S.mode === 'work' ? '' : '，按「作業模式」學生才能開始操作')); });
      if (liveGroups().some(function (g) { return S.groups[g].cur === p.id; })) item('⛔ 收回這一頁的指派', function () { liveGroups().forEach(function (g) { if (S.groups[g].cur === p.id) S.groups[g].cur = null; }); if (S.assignAll === p.id) S.assignAll = null; save(); refreshAll(); renderPages(); renderTask(); });
      sec('📄 頁面管理（複製、新增、移動）', 't1');
      item('📄 複製這一頁', function () { newPage(p.id, WB.clone(p.objs).map(function (o) { o.id = WB.uid(); return o; }), p.bg, p.bc); toast('已複製成第 ' + (i + 2) + ' 頁'); });
      item('➕ 在後面新增空白頁', function () { newPage(p.id); });
      if (i > 0) item('⬆️ 往前移', function () { S.pages.splice(i, 1); S.pages.splice(i - 1, 0, p); save(); renderPages(); refreshAll(); });
      if (i < S.pages.length - 1) item('⬇️ 往後移', function () { S.pages.splice(i, 1); S.pages.splice(i + 1, 0, p); save(); renderPages(); refreshAll(); });
      sec('🎨 背景與內容', 't4');
      item('▦ 背景：' + (BGS.filter(function (x) { return x[0] === (p.bg || '').split(':')[0]; })[0] || ['', '空白'])[1].replace(/^\S+ /, '') + '（點一下換）', function () { var bi = 0; BGS.forEach(function (x, ix) { if (x[0] === (p.bg || '').split(':')[0]) bi = ix; }); p.bg = BGS[(bi + 1) % BGS.length][0]; save(); if (curBid() === 'P:' + p.id) V.setBg(p.bg); refreshAll(); boardChanged('P:' + p.id); renderTools(); });
      item('🧹 清除這一頁的筆劃', function () { confirmBox('要清除第 ' + (i + 1) + ' 頁的所有筆劃嗎？（圖片、文字、圖形、便利貼會保留）', '清除', function () { var rem = p.objs.filter(function (o) { return o.k === 's'; }).map(function (o) { return o.id; }); WB.applyOp(p.objs, { del: rem }); distribute('P:' + p.id, { t: 'op', op: { del: rem, add: [] } }); if (V.bid === 'P:' + p.id) V.apply(V.bid, { del: rem }); save(); boardChanged('P:' + p.id); }); });
      item('💾 這一頁另存成圖片', function () { var cv = document.createElement('canvas'); cv.width = 1600; cv.height = 900; WB.render(cv.getContext('2d'), p.objs, 1, p.bc || '#fff', true); var a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = 'Andice的共用畫板_第' + (i + 1) + '頁.png'; a.click(); });
      if (S.pages.length > 1) { sec('🗑️ 刪除', 't5'); item('🗑️ 刪除這一頁', function () { confirmBox('要刪除第 ' + (i + 1) + ' 頁嗎？（指派到這一頁的組別作答內容也會一起刪除，刪掉就救不回來）', '刪除', function () { delPage(p.id); }); }, 'danger'); }
      m = M;
    });
  }
  function delPage(pid) {
    var i = pageIdx(pid); if (i < 0 || S.pages.length < 2) return;
    S.pages.splice(i, 1);
    if (S.cur === pid) { S.cur = S.pages[Math.max(0, i - 1)].id; S.zoom = null; }
    if (S.assignAll === pid) S.assignAll = null;
    for (var g in S.groups) { delete S.groups[g].boards[pid]; if (S.groups[g].cur === pid) S.groups[g].cur = null; if (S.groups[g].pages) { S.groups[g].pages = S.groups[g].pages.filter(function (x) { return x !== pid; }); if (S.groups[g].pages.length < 2) S.groups[g].pages = null; } }
    save(); refreshAll(); showBoard(); renderTask();
  }
  function drawThumb(cv, objs) { WB.render(cv.getContext('2d'), objs || [], cv.width / WB.W, '#fff', true); }
  var pend = {}, pendT = null;
  function boardChanged(bid) {
    pend[bid] = 1; if (pendT) return;
    pendT = setTimeout(function () {
      pendT = null; var b = pend; pend = {};
      for (var k in b) {
        if (k.slice(0, 2) === 'P:') { var cv = thumbs[k.slice(2)], p = page(k.slice(2)); if (cv && p) drawThumb(cv, p.objs); var tp = taskPageThumbs[k.slice(2)]; if (tp && p) drawThumb(tp, p.objs); }
        else { var tc = taskThumbs[k.slice(2)]; if (tc) drawThumb(tc, objsOf(k)); }
      }
    }, 400);
  }

  /* ---------- 模式與作業計時 ---------- */
  function fmt(ms) { var s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  function renderMode() {
    $('mode-btn').textContent = '模式：' + { present: '上課', show: '簡報', work: '作業' }[S.mode] + ' ▾';
    document.body.classList.toggle('mode-work', S.mode === 'work');
    document.body.classList.toggle('mode-show', S.mode === 'show');
    V.setEditable(S.mode !== 'show');
    if (S.mode === 'show') { closePop(); if (V.sel) V.select(null); }
    renderNav(); renderPgNav();
    var tm = $('timer'); tm.innerHTML = ''; tm.className = 'timer';
    if (S.mode === 'work') {
      tm.hidden = false;
      tm.appendChild(el('span', 'clock', S.workEnd ? '⏱ ' + fmt(S.workEnd - Date.now()) : '⏱ 不限時'));
      if (S.workEnd) tm.appendChild(btn('btn sm', '＋1分', function () { S.workEnd += 60000; save(); refreshAll(); renderMode(); }));
      if (S.cast) tm.appendChild(btn('btn sm primary', '▶ 繼續作業', function () { stopCast(); })).title = '停止分享畫面，讓學生回到自己的作業';
      if (S.workEnd) tm.appendChild(btn('btn sm', '暫停', function () { endWork(false); })).title = '先暫停倒數，之後按「繼續」從剩下的時間接著做';
      tm.appendChild(btn('btn sm danger', '結束', function () { endWork(false); S.workPaused = false; S.workLeft = null; save(); renderMode(); })).title = '直接結束作業';
    } else if (canResume()) {
      tm.hidden = false; tm.className = 'timer paused';
      tm.appendChild(el('span', 'clock', '⏸ 作業暫停中' + (S.workLeft ? '（還剩 ' + fmt(S.workLeft) + '）' : '')));
      tm.appendChild(btn('btn sm primary', '繼續', resumeWork)).title = '讓學生回到剛剛的作業畫板繼續作答';
    } else tm.hidden = true;
  }
  setInterval(function () {
    if (S && S.mode === 'work' && S.workEnd) {
      var c = document.querySelector('#timer .clock'); if (c) c.textContent = '⏱ ' + fmt(S.workEnd - Date.now());
      if (Date.now() >= S.workEnd) endWork(true);
    }
  }, 500);
  var MODE_NAME = { present: '上課模式', show: '簡報模式', work: '作業模式' };
  function canResume() { return S.mode !== 'work' && S.workPaused && liveGroups().some(function (g) { return S.groups[g].cur; }); }
  function resumeWork() {
    var left = S.workLeft;
    S.mode = 'work'; S.workPaused = false; S.cast = null; S.zoom = null;
    S.workEnd = left && left > 30000 ? Date.now() + left : left === null ? null : (S.workMins ? Date.now() + S.workMins * 60000 : null);
    S.workLeft = null; if (!(tv.kind === 'group' && S.groups[tv.gid] && S.groups[tv.gid].cur)) tv = { kind: 'page' };
    save(); V.setViewport(null); renderMode(); refreshAll(); showBoard(); renderTask();
    toast('▶ 繼續作業，學生回到自己的畫板' + (S.workEnd ? '（剩 ' + fmt(S.workEnd - Date.now()) + '）' : '（不限時）'));
  }
  function endWork(auto, to) {
    var was = S.mode; to = to || 'present';
    if (was === 'work') { S.workPaused = true; S.workLeft = S.workEnd ? Math.max(0, S.workEnd - Date.now()) : null; }
    S.mode = to; S.workEnd = null;
    if (was === 'work') S.cast = null;
    if (auto) setTimeout(function () {
      modal(function (box) {
        box.appendChild(el('h3', '', '⏰ 作業時間到了'));
        box.appendChild(el('p', '', '學生已經回到老師的畫面（上課模式），他們的作答都有保留。還需要時間的話，可以讓學生繼續作業。'));
        var row = el('div', 'modal-btns');
        row.appendChild(btn('btn', '好', closeModal));
        row.appendChild(btn('btn primary', '▶ 再給 ' + (S.workMins || 3) + ' 分鐘', function () { closeModal(); S.workLeft = 0; resumeWork(); }));
        box.appendChild(row);
      });
    }, 50);
    if (to === 'show' && tv.kind !== 'page') tv = { kind: 'page' };
    save(); renderMode(); refreshAll(); showBoard(); renderTask();
    toast(was === 'work' ? (auto ? '⏰ 作業時間到了，已自動回到上課模式' : '已結束作業，切換到' + MODE_NAME[to]) : to === 'show' ? '📽️ 簡報模式：只能翻頁和播放影片，按 ← → 鍵或下方按鈕換頁' : '🧑‍🏫 上課模式：可以用所有工具，學生只能看', false, !!auto);
  }
  function flip(d) {
    var i = pageIdx(S.cur) + d; if (i < 0 || i >= S.pages.length) return toast(d > 0 ? '已經是最後一頁' : '已經是第一頁');
    S.cur = S.pages[i].id; S.zoom = null; tv = { kind: 'page' }; save(); refreshAll(); showBoard();
  }
  function renderNav() {
    var n = $('show-nav'); if (!n) return;
    n.hidden = S.mode !== 'show'; if (n.hidden) return;
    if (!n._w) {
      n._w = 1; var tmr = null;
      n._open = function () { clearTimeout(tmr); n.classList.add('open'); };
      n._shut = function () { clearTimeout(tmr); if (document.activeElement && document.activeElement.classList.contains('pn-in') && n.contains(document.activeElement)) return; n.classList.remove('open'); };
      n._later = function () { clearTimeout(tmr); tmr = setTimeout(n._shut, 2000); };
      n.addEventListener('mouseenter', function () { if (CAN_HOVER) n._open(); });
      n.addEventListener('mouseleave', function () { n._later(); });
      n.addEventListener('pointerdown', function () { n._open(); });
      n.addEventListener('pointerup', function () { n._later(); });
    }
    n.innerHTML = '';
    var i = pageIdx(S.cur);
    var a = btn('btn', '◀ 上一頁', function () { flip(-1); }); a.disabled = i <= 0; n.appendChild(a);
    var inp = el('input', 'pn-in'); inp.type = 'text'; inp.inputMode = 'numeric'; inp.value = String(i + 1); inp.title = '點一下輸入頁碼，按 Enter 跳到那一頁';
    inp.onfocus = function () { inp.select(); n._open(); };
    inp.onkeydown = function (e) { e.stopPropagation(); if (e.key === 'Enter') { var v = parseInt(inp.value, 10); if (v >= 1 && v <= S.pages.length) goPage(v - 1); else { toast('頁碼要在 1 到 ' + S.pages.length + ' 之間'); inp.value = String(pageIdx(S.cur) + 1); } inp.blur(); } else if (e.key === 'Escape') { inp.value = String(pageIdx(S.cur) + 1); inp.blur(); } };
    inp.onblur = function () { inp.value = String(pageIdx(S.cur) + 1); n._later(); };
    n.appendChild(inp); n.appendChild(el('b', 'pn-t', '/ ' + S.pages.length));
    var b = btn('btn primary', '下一頁 ▶', function () { flip(1); }); b.disabled = i >= S.pages.length - 1; n.appendChild(b);
    n.appendChild(btn('btn pn-min', '⌄', function () { n._shut(); })).title = '收摺（滑鼠離開 2 秒也會自動收摺）';
    n.appendChild(el('span', 'pn-grip'));
  }
  function startWork(mins) {
    S.workMins = mins; S.workEnd = mins ? Date.now() + mins * 60000 : null; S.mode = 'work'; S.zoom = null; S.workPaused = false; S.workLeft = null;
    if (S.cast && S.cast.src !== 'T') { /* 保留分享 */ } else S.cast = null;
    save(); V.setViewport(null); renderMode(); refreshAll(); renderCtx(); renderPages(); renderTask();
    toast('✏️ 作業模式開始' + (mins ? '，' + mins + ' 分鐘後自動回到上課模式' : '（不限時）'));
  }
  /* ---------- 模式快捷鍵（Windows／Mac 各有預設，直接按下想用的組合就能設定） ---------- */
  var MK_DEF = function () { return { on: true, pg: { s: true, key: 'arrow' }, map: { present: { c: 'Digit1', a: 1 }, show: { c: 'Digit2', a: 1 }, work: { c: 'Digit3', a: 1 } } }; };
  var MK = MK_DEF();
  try {
    var mk0 = JSON.parse(localStorage.getItem('wb-modekeys') || 'null');
    if (mk0 && mk0.map) MK = mk0;
    else if (mk0 && mk0.keys && mk0.mods) { /* 舊版（三個鍵）設定轉過來 */
      var f = {}; mk0.mods.split('+').forEach(function (x) { f[x] = 1; });
      MK = { on: mk0.on !== false, map: {} };
      ['present', 'show', 'work'].forEach(function (m) { var k = mk0.keys[m] || ''; MK.map[m] = Object.assign({ c: /^\d$/.test(k) ? 'Digit' + k : 'Key' + k.toUpperCase() }, { c0: 1 }, f.ctrl ? { k: 1 } : {}, f.alt ? { a: 1 } : {}, f.shift ? { s: 1 } : {}, f.meta ? { m: 1 } : {}); });
    }
  } catch (e) {}
  var PGK = { arrow: ['ArrowLeft', 'ArrowRight', '← →'], ud: ['ArrowUp', 'ArrowDown', '↑ ↓'], pg: ['PageUp', 'PageDown', 'PageUp PageDown'] };
  function pgNorm() { var q = MK.pg; if (!q || typeof q.m === 'string' || !('s' in q || 'a' in q || 'k' in q || 'm' in q)) { var o = q && q.m; MK.pg = { s: o ? o === 'shift' : true, a: o === 'alt', k: o === 'ctrl', m: o === 'meta', key: 'arrow' }; } if (!PGK[MK.pg.key]) MK.pg.key = 'arrow'; }
  pgNorm();
  function pgKeyMatch(e) { var q = MK.pg, ks = PGK[q.key]; if (!!q.s !== e.shiftKey || !!q.a !== e.altKey || !!q.k !== e.ctrlKey || !!q.m !== e.metaKey) return 0; return e.key === ks[0] ? -1 : e.key === ks[1] ? 1 : 0; }
  function pgLabel() { var q = MK.pg, p = []; if (q.k) p.push(IS_MAC ? '⌃' : 'Ctrl'); if (q.a) p.push(IS_MAC ? '⌥' : 'Alt'); if (q.s) p.push(IS_MAC ? '⇧' : 'Shift'); if (q.m) p.push(IS_MAC ? '⌘' : 'Win'); return p.join(IS_MAC ? '' : '＋') + (IS_MAC ? '' : '＋') + PGK[q.key][2]; }
  function mkSave() { try { localStorage.setItem('wb-modekeys', JSON.stringify(MK)); } catch (e) {} }
  function mkCode(c) { return /^Digit(\d)$/.test(c) ? RegExp.$1 : /^Key([A-Z])$/.test(c) ? RegExp.$1 : /^Numpad(\d)$/.test(c) ? '小鍵盤' + RegExp.$1 : c; }
  function mkLabel(d) {
    if (!d) return '（未設定）';
    var p = []; if (d.k) p.push(IS_MAC ? '⌃' : 'Ctrl'); if (d.a) p.push(IS_MAC ? '⌥' : 'Alt'); if (d.s) p.push(IS_MAC ? '⇧' : 'Shift'); if (d.m) p.push('⌘');
    p.push(mkCode(d.c)); return p.join(IS_MAC ? '' : '＋');
  }
  function mkName(mod) { return mkLabel(MK.map[mod]); }
  function mkMatch(e) {
    if (!MK.on) return null;
    for (var m in MK.map) { var d = MK.map[m]; if (d && e.code === d.c && !!d.k === e.ctrlKey && !!d.a === e.altKey && !!d.s === e.shiftKey && !!d.m === e.metaKey) return m; }
    return null;
  }
  function mkWarn(d) {
    if (!d.k && !d.a && !d.s && !d.m && !/^F\d+$/.test(d.c)) return '一定要搭配 Ctrl／Alt／Shift 之類的鍵，或使用 F1～F12';
    if ((d.k || d.m) && !d.a && !d.s && /^(Digit[1-9]|Key[A-Z])$/.test(d.c)) return '⚠ 這個組合瀏覽器自己會用（切分頁、新增、關閉等），不一定搶得過，建議改用 Alt 或加上 Shift';
    if (!d.k && !d.a && !d.m && d.s && /^Key[A-Z]$/.test(d.c)) return '⚠ 這樣會跟打大寫字母衝突';
    return '';
  }
  function gotoMode(m) { if (!m || m === S.mode) return; closePop(); if (m === 'work') workBox(); else endWork(false, m); }
  var mkRec = null;
  document.addEventListener('keydown', function (e) {
    if (!mkRec) return;
    if (/^(Control|Alt|Shift|Meta)(Left|Right)$/.test(e.code)) return; /* 只按修飾鍵，繼續等 */
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    var rec = mkRec; mkRec = null;
    if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) return modeKeysBox();
    var d = { c: e.code }; if (e.ctrlKey) d.k = 1; if (e.altKey) d.a = 1; if (e.shiftKey) d.s = 1; if (e.metaKey) d.m = 1;
    var w = mkWarn(d); if (w && w.charAt(0) !== '⚠') { toast(w); return modeKeysBox(); }
    for (var m in MK.map) if (m !== rec && MK.map[m] && JSON.stringify(MK.map[m]) === JSON.stringify(d)) { toast('這個組合已經給「' + ({ present: '上課', show: '簡報', work: '作業' })[m] + '」用了'); return modeKeysBox(); }
    MK.map[rec] = d; mkSave(); mkNote = w; modeKeysBox();
  }, true);
  var mkNote = '';
  function modeKeysBox() {
    mkRec = null;
    modal(function (box) {
      box.appendChild(el('h3', '', '⌨️ 模式快捷鍵（' + (IS_MAC ? 'Mac' : 'Windows') + '）'));
      box.appendChild(el('p', 'hint', '按「設定」後，直接按下你想用的組合（兩個鍵就行，例如 ' + (IS_MAC ? '⌥1' : 'Alt＋1') + '，或單獨 F1～F12）。切到作業模式會跳出「開始作業」視窗。打字或開著視窗時不會觸發。'));
      box.appendChild(btn('btn sm' + (MK.on ? ' primary' : ''), MK.on ? '快捷鍵：開' : '快捷鍵：關', function () { MK.on = !MK.on; mkSave(); modeKeysBox(); }));
      [['present', '🧑‍🏫 上課'], ['show', '📽️ 簡報'], ['work', '✏️ 作業']].forEach(function (z) {
        var row = el('div', 'pop-row'); row.appendChild(el('span', '', z[1] + '　'));
        row.appendChild(el('b', 'mk-key', mkName(z[0])));
        var b = btn('btn sm', '設定', function () { mkRec = z[0]; b.textContent = '請按下想用的組合…（Esc 取消）'; b.classList.add('primary'); });
        row.appendChild(b); box.appendChild(row);
      });
      pgNorm();
      var pgr = el('div', 'pop-row'); pgr.appendChild(el('span', '', '📄 快速換頁　按住（可多選）'));
      [['s', 'Shift', '⇧ Shift'], ['a', IS_MAC ? 'Option' : 'Alt', IS_MAC ? '⌥ Option' : 'Alt'], ['k', IS_MAC ? 'Control' : 'Ctrl', IS_MAC ? '⌃ Control' : 'Ctrl'], ['m', IS_MAC ? 'Command' : 'Win', IS_MAC ? '⌘ Command' : 'Win']].forEach(function (z) {
        pgr.appendChild(btn('btn sm' + (MK.pg[z[0]] ? ' primary' : ''), z[2], function () {
          var n = !MK.pg[z[0]], cnt = ['s', 'a', 'k', 'm'].filter(function (x) { return MK.pg[x]; }).length;
          if (!n && cnt <= 1) { mkNote = '至少要選一個鍵，才不會打字時誤觸發'; return modeKeysBox(); }
          MK.pg[z[0]] = n; mkSave(); modeKeysBox();
        }));
      });
      box.appendChild(pgr);
      var pgr2 = el('div', 'pop-row'); pgr2.appendChild(el('span', '', '再按　'));
      Object.keys(PGK).forEach(function (k) { pgr2.appendChild(btn('btn sm' + (MK.pg.key === k ? ' primary' : ''), PGK[k][2], function () { MK.pg.key = k; mkSave(); modeKeysBox(); })); });
      box.appendChild(pgr2);
      box.appendChild(el('p', 'hint', '目前：' + pgLabel() + '（前一個＝上一頁，後一個＝下一頁）。在上課和簡報模式的畫布上有效；打字或開著視窗時不會觸發。Windows 和 Mac 各自設定，記在各自的電腦。注意：Alt＋← 在 Windows 瀏覽器是「上一頁」、⌘＋← 在 Mac 也可能是，不一定搶得過，建議用 Shift 或 Control。'));
      if (mkNote) { box.appendChild(el('p', 'warn-p', mkNote)); mkNote = ''; }
      box.appendChild(btn('btn sm', '還原預設', function () { MK = MK_DEF(); mkSave(); modeKeysBox(); }));
      var rb = el('div', 'modal-btns'); rb.appendChild(btn('btn primary', '完成', closeModal)); box.appendChild(rb);
    });
  }
  function modePanel(anchor) {
    openPop(anchor, function (p) {
      p.appendChild(el('div', 'pop-h', '模式'));
      [['present', '🧑‍🏫 上課', '老師可以用所有工具，學生只能看'], ['show', '📽️ 簡報', '像 PPT 放映：只能翻頁、播放影片'], ['work', '✏️ 作業', '學生在指派的畫板上作答']].forEach(function (z) {
        p.appendChild(btn('mi' + (S.mode === z[0] ? ' on' : ''), (S.mode === z[0] ? '✓ ' : '') + z[1] + (MK.on ? ' <small>（' + mkName(z[0]) + '）</small>' : '') + '<br><small>' + z[2] + '</small>', function () {
          closePop(); if (z[0] === S.mode) return;
          if (z[0] === 'work') workBox(); else endWork(false, z[0]);
        }));
      });
      p.appendChild(btn('mi', '⌨️ 設定模式快捷鍵', function () { closePop(); modeKeysBox(); }));
    });
  }
  (function () {
    var mb = $('mode-btn'); mb.dataset.pop = 1;
    mb.onclick = function () { modePanel(mb); };
    mb.onmouseenter = function () { if (!CAN_HOVER) return; clearTimeout(actT); clearTimeout(hovT); hovT = setTimeout(function () { if (pop && pop._hk === 'mode') return; modePanel(mb); markHov('mode'); }, 140); }; mb.onmouseleave = function (e) { if (CAN_HOVER) hovLeave(e); };
  })();
  function workBox() {
    var any = liveGroups().some(function (g) { return S.groups[g].cur; });
    modal(function (box) {
      box.appendChild(el('h3', '', '✏️ 開始作業模式'));
      if (!any) box.appendChild(el('p', 'warn-p', '還沒有任何組別被指派畫板。按下開始時，會先把<b>第 ' + pageNo(S.cur) + ' 頁</b>指派給全部組別。'));
      box.appendChild(el('p', '', '作業時間（時間到會自動回到上課模式）：'));
      var r = el('div', 'pop-row'), val = S.workMins == null ? 3 : S.workMins;
      [1, 2, 3, 5, 8, 10, 15].forEach(function (m) { r.appendChild(btn('btn sm' + (val === m ? ' primary' : ''), m + ' 分', function () { val = m; i.value = m; [].forEach.call(r.children, function (c) { c.classList.toggle('primary', c === this); }, this); })); });
      var i = el('input', 'num'); i.type = 'number'; i.min = 0; i.max = 180; i.value = val; i.oninput = function () { val = Math.max(0, Math.min(180, +i.value || 0)); };
      r.appendChild(i); r.appendChild(el('span', '', '分鐘（0 = 不限時）'));
      box.appendChild(r);
      var row = el('div', 'modal-btns');
      row.appendChild(btn('btn', '取消', closeModal));
      row.appendChild(btn('btn primary', '▶ 開始作業', function () {
        if (!any) { S.assignAll = S.cur; assignPages([S.cur], liveGroups()); }
        closeModal(); startWork(val);
      }));
      box.appendChild(row);
    });
  }

  /* ---------- 指派 ---------- */
  /* 影片的「學生可自行播放」開關：老師畫布與各組作業畫板上的同一部影片連動（用 vk 辨識是同一部） */
  function propagateSp(o, val) {
    /* 找出這部影片屬於哪一頁（老師畫布的頁，或某組作業畫板複製自哪一頁），再把同一頁上同一部影片（vk 相同，或舊資料以影片網址辨識）一起改 */
    var pid = null;
    S.pages.forEach(function (p) { if (p.objs.some(function (x) { return x.id === o.id; })) pid = p.id; });
    if (!pid) Object.keys(S.groups).forEach(function (gid) { var b = S.groups[gid].boards; Object.keys(b).forEach(function (k) { if (b[k].some(function (x) { return x.id === o.id; })) pid = k; }); });
    if (!pid) return;
    var touched = {};
    function same(x) { return x.id !== o.id && (o.k === 'v' ? x.k === 'v' && ((o.vk && x.vk === o.vk) || (x.yt && x.yt === o.yt) || (x.dr && x.dr === o.dr)) : x.k === 'i' && x.an && ((o.vk && x.vk === o.vk) || (x.src && x.src === o.src))); }
    function apply(arr) { var ch = false; (arr || []).forEach(function (x) { if (same(x) && !!x.sp !== val) { if (val) x.sp = true; else delete x.sp; ch = true; } }); return ch; }
    var pg = page(pid); if (pg && apply(pg.objs)) boardChanged('P:' + pid);
    Object.keys(S.groups).forEach(function (gid) { var g = S.groups[gid]; if (g.boards[pid] && apply(g.boards[pid])) { touched[gid] = 1; boardChanged('G:' + gid); } });
    save();
    Object.keys(touched).forEach(function (gid) { members(gid).forEach(function (s) { refresh(s, true); }); });
  }
  function assign(gid, pid, quiet) {
    var g = S.groups[gid], p = page(pid); if (!g || !p) return;
    p.objs.forEach(function (o) { if ((o.k === 'v' || o.an) && !o.vk) o.vk = o.id; });
    if (!g.boards[pid]) g.boards[pid] = WB.clone(p.objs).map(function (o) { o.by = 'T'; o.id = WB.uid(); return o; });
    g.cur = pid;
    if (!quiet) { save(); members(gid).forEach(function (s) { refresh(s); }); boardChanged('G:' + gid); }
    if (tv.kind === 'group' && tv.gid === gid) showBoard();
  }
  /* 勾選多頁時依序輪流分給勾選的組別 */
  function assignPages(pids, gids) {
    if (S.pgMode === 'all' && pids.length > 1) gids.forEach(function (g) { S.groups[g].pages = pids.slice(); S.groups[g].free = !!S.pgFree; assign(g, pids[0], true); });
    else gids.forEach(function (g, i) { S.groups[g].pages = null; S.groups[g].free = false; assign(g, pids[i % pids.length], true); });
    save(); refreshAll(); renderPages(); renderTask();
    gids.forEach(function (g) { boardChanged('G:' + g); });
  }
  function toggleLock(gid) {
    var g = S.groups[gid]; g.lock = !g.lock; save(); members(gid).forEach(function (s) { refresh(s); }); renderCtx(); renderTask();
    toast(g.lock ? '🔒 已鎖定「' + gname(gid) + '」的所有操作' : '🔓 「' + gname(gid) + '」可以繼續操作');
  }
  function startCast(src, to) {
    if (src !== 'T' && !(S.groups[src] && S.groups[src].cur)) return toast('這一組還沒有畫板可以分享');
    S.cast = { src: src, pen: S.cast && S.cast.src === src ? S.cast.pen : true, to: to && to.length ? to : null };
    save(); refreshAll(); renderCtx(); renderTask(); renderPages(); renderMode();
    toast('📽️ 開始投影「' + gname(src) + '」的畫面' + (S.mode === 'work' ? '，要讓學生回去作答時按「▶ 繼續作業」' : ''));
  }
  function stopCast() { S.cast = null; save(); refreshAll(); renderCtx(); renderTask(); renderPages(); renderMode(); toast('⏹ 已停止投影，' + (S.mode === 'work' ? '各組回到自己的作業' : '大家回到老師的畫面')); }

  /* ---------- 任務指派區（含監控） ---------- */
  var taskThumbs = {}, taskPageThumbs = {}, tPick = { pages: {}, groups: {} };
  function openTask(pids) { if (pids) { tPick.pages = {}; pids.forEach(function (p) { tPick.pages[p] = 1; }); } $('task').hidden = false; renderTask(); }
  $('b-task').onclick = function () { openTask(); };
  function renderTask() {
    var w = $('task'); if (w.hidden) return;
    var sc = w.querySelector('.task-groups'); var st = sc ? sc.scrollTop : 0;
    w.innerHTML = ''; taskThumbs = {}; taskPageThumbs = {};
    var gids = liveGroups();
    for (var k in tPick.pages) if (!page(k)) delete tPick.pages[k];
    for (var k2 in tPick.groups) if (gids.indexOf(k2) < 0) delete tPick.groups[k2];
    var h = el('div', 'wall-h');
    h.appendChild(el('b', '', '📋 任務指派'));
    h.appendChild(el('span', 'sub', S.mode === 'work' ? '✏️ 作業模式中' + (S.workEnd ? '（剩 ' + fmt(S.workEnd - Date.now()) + '）' : '') : (MODE_NAME[S.mode] || '') + '中（學生只能看）'));
    var g1 = el('span', 'pen-all'); g1.appendChild(el('span', '', '畫面'));
    g1.appendChild(btn('btn sm' + (S.wallShow ? ' primary' : ''), '👁 全開', function () { S.wallShow = true; S.show = {}; save(); renderTask(); }));
    g1.appendChild(btn('btn sm' + (!S.wallShow ? ' primary' : ''), '🙈 全關', function () { S.wallShow = false; S.show = {}; save(); renderTask(); }));
    h.appendChild(g1);
    var g2 = el('span', 'pen-all'); g2.appendChild(el('span', '', '畫筆'));
    g2.appendChild(btn('btn sm' + (S.penAll ? ' primary' : ''), '全開', function () { setPenAll(true); }));
    g2.appendChild(btn('btn sm' + (!S.penAll ? ' danger' : ''), '全關', function () { setPenAll(false); }));
    h.appendChild(g2);
    var g3 = el('span', 'pen-all'); g3.appendChild(el('span', '', '便利貼'));
    g3.appendChild(btn('btn sm' + (S.noteAll ? ' primary' : ''), '全開', function () { S.noteAll = true; gids.forEach(function (g) { S.groups[g].note = null; }); save(); refreshAll(); renderTask(); }));
    g3.appendChild(btn('btn sm' + (!S.noteAll ? ' danger' : ''), '全關', function () { S.noteAll = false; gids.forEach(function (g) { S.groups[g].note = null; }); save(); refreshAll(); renderTask(); }));
    h.appendChild(g3);
    h.appendChild(el('span', 'grow'));
    h.appendChild(btn('btn', '✕ 關閉', function () { w.hidden = true; }));
    w.appendChild(h);

    var body = el('div', 'task-body');
    /* 左：畫板 */
    var left = el('div', 'task-pages');
    left.appendChild(el('div', 'task-l', '① 勾選要指派的畫板'));
    S.pages.forEach(function (p, i) {
      var r = el('label', 'tp' + (tPick.pages[p.id] ? ' on' : ''));
      var cb = el('input'); cb.type = 'checkbox'; cb.checked = !!tPick.pages[p.id];
      cb.onchange = function () { if (cb.checked) tPick.pages[p.id] = 1; else delete tPick.pages[p.id]; renderTask(); };
      r.appendChild(cb); r.appendChild(el('b', '', i + 1));
      var cv = el('canvas'); cv.width = 128; cv.height = 72; taskPageThumbs[p.id] = cv; drawThumb(cv, p.objs); r.appendChild(cv);
      left.appendChild(r);
    });
    body.appendChild(left);
    /* 右：組別 */
    var right = el('div', 'task-right');
    var tl = el('div', 'task-l'); tl.appendChild(el('span', '', '② 勾選組別'));
    tl.appendChild(btn('btn sm', '全選', function () { gids.forEach(function (g) { tPick.groups[g] = 1; }); renderTask(); }));
    tl.appendChild(btn('btn sm', '全不選', function () { tPick.groups = {}; renderTask(); }));
    tl.appendChild(el('span', 'hint', '點縮圖可以進去和那一組一起畫（學生看到的畫面不會改變）'));
    right.appendChild(tl);
    var grid = el('div', 'wall-grid task-groups');
    if (!gids.length) grid.appendChild(el('p', 'empty', '還沒有學生加入教室。'));
    gids.forEach(function (gid) {
      var g = S.groups[gid], ms = members(gid), on = ms.some(function (s) { return online[s]; });
      var shown = S.show[gid] != null ? S.show[gid] : S.wallShow;
      var src = S.cast && S.cast.src === gid, tgt = S.cast && !src && (!S.cast.to || S.cast.to.indexOf(gid) >= 0);
      var tile = el('div', 'tile' + (on ? '' : ' off') + (src ? ' casting' : '') + (tPick.groups[gid] ? ' picked' : '') + (g.lock ? ' locked' : ''));
      var th = el('div', 'tile-h');
      var cb = el('input'); cb.type = 'checkbox'; cb.checked = !!tPick.groups[gid]; cb.onchange = function () { if (cb.checked) tPick.groups[gid] = 1; else delete tPick.groups[gid]; renderTask(); };
      th.appendChild(cb);
      th.appendChild(el('span', 'dot ' + (on ? 'online' : 'offline')));
      th.appendChild(el('b', '', gname(gid)));
      if (g.custom) th.appendChild(el('span', 'mems', ms.join('、')));
      th.appendChild(el('span', 'grow'));
      var eye = btn('ic', shown ? '👁' : '🙈', function (e) { e.stopPropagation(); S.show[gid] = !shown; save(); renderTask(); }); eye.title = shown ? '蓋住這一格' : '打開這一格'; th.appendChild(eye);
      tile.appendChild(th);
      var bd = el('div', 'tile-b');
      if (!g.cur) bd.appendChild(el('div', 'tile-msg', '尚未指派畫板'));
      else if (!shown) bd.appendChild(el('div', 'tile-msg mask', '🙈 已蓋住'));
      else { var cv = el('canvas'); cv.width = 320; cv.height = 180; taskThumbs[gid] = cv; drawThumb(cv, g.boards[g.cur]); bd.appendChild(cv); }
      if (g.cur) bd.appendChild(el('span', 'tile-pg', '第 ' + pageNo(g.cur) + ' 頁'));
      if (src) bd.appendChild(el('span', 'tile-badge', '📽️ 投影中'));
      else if (tgt) bd.appendChild(el('span', 'tile-badge gray', '正在看投影'));
      if (g.lock) bd.appendChild(el('span', 'tile-badge red', '🔒 已鎖定'));
      bd.onclick = function () { if (!g.cur) return toast('這一組還沒有指派畫板'); tv = { kind: 'group', gid: gid }; w.hidden = true; showBoard(); };
      tile.appendChild(bd);
      var ft = el('div', 'tile-f');
      if (g.pages && g.pages.length > 1) {
        var pgr = el('div', 'tile-pgc'); var gi = g.pages.indexOf(g.cur);
        var pb1 = btn('btn sm', '◀', function () { stepAllPages(-1, [gid]); }); pb1.disabled = gi <= 0; pb1.title = '這一組換到上一頁';
        var pb2 = btn('btn sm', '▶', function () { stepAllPages(1, [gid]); }); pb2.disabled = gi >= g.pages.length - 1; pb2.title = '這一組換到下一頁';
        pgr.appendChild(pb1);
        var sel2 = el('select'); g.pages.forEach(function (pid, k) { var o2 = new Option('第 ' + pageNo(pid) + ' 頁', pid); if (pid === g.cur) o2.selected = true; sel2.appendChild(o2); });
        sel2.title = '直接指定這一組現在看哪一頁'; sel2.onchange = function () { assign(gid, sel2.value); renderTask(); };
        pgr.appendChild(sel2); pgr.appendChild(pb2); ft.appendChild(pgr);
      }
      var pon = ms.every(penOK);
      ft.appendChild(btn('pen-tg sm' + (pon ? ' on' : ''), pon ? '✏️ 畫筆' : '🚫 畫筆', function () { setPen(ms, !pon); })).title = '開關這一組的畫筆';
      var non = noteOK(gid);
      ft.appendChild(btn('pen-tg sm' + (non ? ' on' : ''), non ? '📝 便利貼' : '🚫 便利貼', function () { g.note = !non; if (g.note === S.noteAll) g.note = null; save(); members(gid).forEach(function (s) { refresh(s); }); renderTask(); })).title = '開關這一組的便利貼';
      ft.appendChild(btn('pen-tg sm' + (g.lock ? '' : ' on'), g.lock ? '🔒 鎖定中' : '🔓 可操作', function () { toggleLock(gid); })).title = '鎖定這一組所有操作（畫筆、便利貼）';
      ft.appendChild(btn('ic', src ? '⏹' : '📽️', function () { if (src) stopCast(); else startCast(gid, null); })).title = src ? '停止投影' : '把這一組的畫面投影給其他組看';
      tile.appendChild(ft);
      grid.appendChild(tile);
    });
    right.appendChild(grid);
    body.appendChild(right);
    w.appendChild(body);

    /* 下：動作 */
    var pk = Object.keys(tPick.pages).sort(function (a, b) { return pageIdx(a) - pageIdx(b); }), gk = gids.filter(function (g) { return tPick.groups[g]; });
    var bar = el('div', 'task-bar');
    var a1 = btn('btn primary', '③ 把勾選的 ' + pk.length + ' 頁指派給勾選的 ' + gk.length + ' 組', function () {
      assignPages(pk, gk); toast('✅ 已指派' + (S.mode === 'work' ? '，學生可以開始操作' : '；按「作業模式」學生才能開始操作'));
    });
    a1.disabled = !pk.length || !gk.length; bar.appendChild(a1);
    if (pk.length > 1) {
      var pm = el('span', 'pg-mode');
      pm.appendChild(btn('btn sm' + (S.pgMode !== 'all' ? ' primary' : ''), '輪流分給各組', function () { S.pgMode = 'rr'; save(); renderTask(); })).title = '第 1 組拿第一頁、第 2 組拿第二頁…，每組只有一頁';
      pm.appendChild(btn('btn sm' + (S.pgMode === 'all' ? ' primary' : ''), '每組都拿到全部勾選頁', function () { S.pgMode = 'all'; save(); renderTask(); })).title = '每一組都有這幾頁，可以依序換頁';
      if (S.pgMode === 'all') {
        var fl = el('label', '', '<input type="checkbox"' + (S.pgFree ? ' checked' : '') + '> 學生可以自己換頁'); fl.firstChild.onchange = function () { S.pgFree = this.checked; save(); };
        pm.appendChild(fl);
      }
      bar.appendChild(pm);
    }
    var multi = gids.filter(function (g) { return S.groups[g].pages; });
    if (multi.length) {
      var sp = el('span', 'pg-step'); sp.appendChild(el('span', '', '📖 換頁（' + (gk.length ? '勾選的組' : '全部多頁組別') + '）：'));
      sp.appendChild(btn('btn sm', '◀ 上一頁', function () { stepAllPages(-1, gk.length ? gk : multi); }));
      sp.appendChild(btn('btn sm', '下一頁 ▶', function () { stepAllPages(1, gk.length ? gk : multi); }));
      bar.appendChild(sp);
    }
    var a2 = btn('btn', '⛔ 收回勾選組別的指派', function () { gk.forEach(function (g) { S.groups[g].cur = null; S.groups[g].pages = null; S.groups[g].free = false; }); save(); refreshAll(); renderPages(); renderTask(); });
    a2.disabled = !gk.length; bar.appendChild(a2);
    bar.appendChild(el('span', 'grow'));
    var cast = el('span', 'cast-ctl');
    cast.appendChild(el('span', '', '📽️ 投影：'));
    cast.appendChild(btn('btn sm' + (S.cast && S.cast.src === 'T' ? ' primary' : ''), '老師畫面 → ' + (gk.length ? '勾選的組' : '全部組'), function () { startCast('T', gk); }));
    if (gk.length === 1) cast.appendChild(btn('btn sm' + (S.cast && S.cast.src === gk[0] ? ' primary' : ''), '「' + gname(gk[0]) + '」→ 其他組', function () { startCast(gk[0], null); }));
    if (S.cast) cast.appendChild(btn('btn sm danger', '⏹ 停止投影', stopCast));
    bar.appendChild(cast);
    if (S.mode !== 'work') bar.appendChild(btn('btn warn', '▶ 開始作業模式', workBox));
    w.appendChild(bar);
    var ng = w.querySelector('.task-groups'); if (ng) ng.scrollTop = st;
  }
  setInterval(function () { var s = document.querySelector('#task .sub'); if (s && S.mode === 'work' && S.workEnd) s.textContent = '✏️ 作業模式中（剩 ' + fmt(S.workEnd - Date.now()) + '）'; }, 1000);

  /* ---------- 學生名單、分組、畫筆權限 ---------- */
  function setPenAll(b) { S.penAll = b; for (var s in S.students) S.students[s].pen = null; save(); refreshAll(); renderRoster(); renderTask(); toast(b ? '✏️ 已開放全部學生的畫筆' : '🚫 已關閉全部學生的畫筆'); }
  function kick(sid) {
    var st = S.students[sid]; if (!st) return;
    net.send({ t: 'kicked', cid: st.cid }, sid);
    var gid = st.gid; delete S.students[sid]; delete online[sid]; delete lastSent[sid]; delete picked[sid]; delete away[sid];
    if (gid === 'g' + sid && S.groups[gid]) delete S.groups[gid];
    afterRegroup(); toast('已把學號 ' + sid + ' 移出教室');
  }
  function togglePen(sid) { S.students[sid].pen = !penOK(sid); if (S.students[sid].pen === S.penAll) S.students[sid].pen = null; save(); refresh(sid); renderRoster(); renderTask(); }
  function setPen(sids, b) { sids.forEach(function (s) { S.students[s].pen = b === S.penAll ? null : b; }); save(); sids.forEach(function (s) { refresh(s); }); renderRoster(); renderTask(); }
  var picked = {};
  function newGroup() {
    if (customGroups().length >= 30) { toast('最多只能有 30 組'); return null; }
    var n = 1; while (S.groups['c' + n]) n++;
    S.groups['c' + n] = { name: '第 ' + n + ' 組', boards: {}, cur: null, custom: true };
    return 'c' + n;
  }
  function afterRegroup() {
    if (S.cast && S.cast.src !== 'T' && !(S.groups[S.cast.src] && members(S.cast.src).length)) S.cast = null;
    if (tv.kind === 'group' && !(S.groups[tv.gid] && members(tv.gid).length)) tv = { kind: 'page' };
    save(); refreshAll(); renderRoster(); renderTask(); showBoard();
  }
  function moveTo(sids, gid) {
    var g = S.groups[gid]; if (!g) return;
    var room = 30 - members(gid).filter(function (s) { return sids.indexOf(s) < 0; }).length, moved = 0;
    sids.forEach(function (s) { if (moved >= room) return; S.students[s].gid = gid; moved++; });
    if (moved < sids.length) toast('一組最多 30 人，有 ' + (sids.length - moved) + ' 位沒有移過去');
    if (!g.cur && S.assignAll && page(S.assignAll)) assign(gid, S.assignAll, true);
    afterRegroup();
  }
  function personal(sids) {
    sids.forEach(function (s) {
      var gid = 'g' + s; S.students[s].gid = gid;
      if (!S.groups[gid]) S.groups[gid] = { name: '', boards: {}, cur: null };
      if (!S.groups[gid].cur && S.assignAll && page(S.assignAll)) assign(gid, S.assignAll, true);
    });
  }
  function personalAll() { personal(Object.keys(S.students)); customGroups().forEach(function (g) { delete S.groups[g]; }); afterRegroup(); }
  function autoGroups(n) {
    customGroups().forEach(function (g) { delete S.groups[g]; });
    var ids = Object.keys(S.students).sort();
    for (var i = ids.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = ids[i]; ids[i] = ids[j]; ids[j] = t; }
    var gs = []; for (var k = 0; k < n; k++) gs.push(newGroup());
    ids.forEach(function (s, i) { S.students[s].gid = gs[i % n]; });
    gs.forEach(function (g) { if (S.assignAll && page(S.assignAll)) assign(g, S.assignAll, true); });
    afterRegroup();
  }
  function autoBox() {
    modal(function (box) {
      var total = Object.keys(S.students).length;
      box.appendChild(el('h3', '', '🎲 自動分組'));
      box.appendChild(el('p', '', '把 ' + total + ' 位學生隨機分成幾組？（原本的分組會取消，各組畫板會清空重來）'));
      var i = el('input', 'wide-in'); i.type = 'number'; i.min = 1; i.max = 30; i.value = Math.min(30, Math.max(1, Math.ceil(total / 4))); box.appendChild(i);
      var row = el('div', 'modal-btns');
      row.appendChild(btn('btn', '取消', closeModal));
      row.appendChild(btn('btn primary', '開始分組', function () { var n = Math.round(+i.value); if (!(n >= 1 && n <= 30)) return toast('組數要在 1～30 之間'); if (Math.ceil(total / n) > 30) return toast('這樣一組會超過 30 人，請多分幾組'); closeModal(); autoGroups(n); toast('已分成 ' + n + ' 組'); }));
      box.appendChild(row);
    });
  }
  function renameGroup(gid) {
    modal(function (box) {
      box.appendChild(el('h3', '', '✏️ 組名'));
      var i = el('input', 'wide-in'); i.value = gname(gid); i.maxLength = 12; box.appendChild(i);
      var row = el('div', 'modal-btns');
      row.appendChild(btn('btn', '取消', closeModal));
      row.appendChild(btn('btn primary', '確定', function () { S.groups[gid].name = i.value.trim() || gname(gid); save(); closeModal(); refreshAll(); renderRoster(); renderTask(); }));
      box.appendChild(row); setTimeout(function () { i.select(); }, 30);
    });
  }
  function renderRoster() {
    var ids = Object.keys(S.students).sort();
    $('h-count').textContent = ids.filter(function (s) { return online[s]; }).length + '/' + ids.length;
    var side = $('side'); if (side.hidden) return;
    var sc = side.scrollTop; side.innerHTML = '';
    for (var k in picked) if (!S.students[k]) delete picked[k];
    var h = el('div', 'side-h'); h.appendChild(el('b', '', '👥 學生與分組')); h.appendChild(el('span', 'grow'));
    var sa = el('label', 'side-auto'); var sci = el('input'); sci.type = 'checkbox'; sci.checked = SIDE_AUTO; sci.onchange = function () { SIDE_AUTO = sci.checked; try { localStorage.setItem('wb-sideauto', SIDE_AUTO ? '1' : '0'); } catch (e) {} sideTick(); toast(SIDE_AUTO ? '這個欄位沒有操作 3 秒後會自動收起' : '這個欄位不會自動收起'); };
    sa.appendChild(sci); sa.appendChild(document.createTextNode(' 3 秒自動收起')); sa.title = '沒有操作 3 秒後自動收起，滑鼠移進來或正在輸入時不會收'; h.appendChild(sa);
    h.appendChild(btn('x', '✕', function () { side.hidden = true; V.refit(); })); side.appendChild(h);
    var sy = el('div', 'pen-all'); sy.appendChild(el('span', '', '學生沒看到畫面？')); sy.appendChild(btn('btn sm primary', '🔄 強制同步', forceSync)); side.appendChild(sy);
    var pr = el('div', 'pen-all'); pr.appendChild(el('span', '', '全部學生的畫筆'));
    pr.appendChild(btn('btn sm' + (S.penAll ? ' primary' : ''), '全開', function () { setPenAll(true); }));
    pr.appendChild(btn('btn sm' + (!S.penAll ? ' danger' : ''), '全關', function () { setPenAll(false); }));
    side.appendChild(pr);
    var ga = el('div', 'grp-acts');
    ga.appendChild(btn('btn sm', '＋ 新增一組', function () { if (newGroup()) { save(); renderRoster(); renderTask(); } }));
    ga.appendChild(btn('btn sm', '🎲 自動分組', autoBox));
    ga.appendChild(btn('btn sm', '📋 匯入名單', rosterModal));
    ga.appendChild(btn('btn sm', '↺ 恢復一人一組', function () { confirmBox('要取消所有分組、恢復成一人一組嗎？（各組共用的畫板會被刪除）', '恢復一人一組', personalAll); }));
    side.appendChild(ga);
    var pk = Object.keys(picked);
    if (pk.length) {
      var bar = el('div', 'bulk');
      bar.appendChild(el('b', '', '已勾選 ' + pk.length + ' 人'));
      bar.appendChild(btn('btn sm primary', '✏️ 開畫筆', function () { setPen(pk, true); }));
      bar.appendChild(btn('btn sm danger', '🚫 關畫筆', function () { setPen(pk, false); }));
      var sel = el('select'); sel.appendChild(new Option('移到…', ''));
      customGroups().forEach(function (g) { sel.appendChild(new Option(gname(g) + '（' + members(g).length + '人）', g)); });
      sel.appendChild(new Option('＋ 新的一組', '_new'));
      sel.appendChild(new Option('各自一人一組', '_self'));
      sel.onchange = function () {
        var v = sel.value; if (!v) return;
        picked = {};
        if (v === '_self') { personal(pk); afterRegroup(); return; }
        if (v === '_new') { v = newGroup(); if (!v) return; }
        moveTo(pk, v);
      };
      bar.appendChild(sel);
      bar.appendChild(btn('btn sm', '取消勾選', function () { picked = {}; renderRoster(); }));
      side.appendChild(bar);
    }
    if (!ids.length) side.appendChild(el('p', 'empty', '還沒有學生加入。按上方「教室代碼」顯示 QR code 給學生掃。'));
    function row(s) {
      var r = el('div', 'stu' + (online[s] ? '' : ' off') + (picked[s] ? ' picked' : ''));
      var cb = el('input'); cb.type = 'checkbox'; cb.checked = !!picked[s]; cb.onchange = function () { if (cb.checked) picked[s] = 1; else delete picked[s]; renderRoster(); };
      r.appendChild(cb);
      r.appendChild(el('span', 'dot ' + (online[s] ? 'online' : 'offline')));
      if (syncBad[s] && online[s]) r.appendChild(el('span', 'away-tag', '⏳ 還沒收到畫面'));
      r.appendChild(el('b', '', s + (ROSTER[s] ? ' ' + esc(ROSTER[s]) : '')));
      if (away[s] && online[s]) { r.appendChild(el('span', 'away-tag', '⚠ 離開畫布')); r.appendChild(btn('btn sm', '🔔', function () { nudgeStu(s); })).title = '叫他回到畫布'; }
      r.appendChild(el('span', 'grow'));
      r.appendChild(btn('pen-tg' + (penOK(s) ? ' on' : ''), penOK(s) ? '✏️ 可畫' : '🚫 不可畫', function () { togglePen(s); }));
      var k = btn('kick', '✕', function () { confirmBox('要把學號 ' + s + ' 移出教室嗎？（打錯學號或不在班上的人可以用這個移除；之後他用正確的教室代碼還是可以再加入）', '移出教室', function () { kick(s); }); });
      k.title = '移出教室'; r.appendChild(k);
      return r;
    }
    customGroups().forEach(function (g) {
      var ms = members(g), sec = el('div', 'grp'), gh = el('div', 'grp-h');
      var all = el('input'); all.type = 'checkbox'; all.checked = ms.length > 0 && ms.every(function (s) { return picked[s]; });
      all.onchange = function () { ms.forEach(function (s) { if (all.checked) picked[s] = 1; else delete picked[s]; }); renderRoster(); };
      gh.appendChild(all);
      var nm = btn('gname', '👥 ' + gname(g), function () { renameGroup(g); }); nm.title = '點一下改組名'; gh.appendChild(nm);
      gh.appendChild(el('span', 'cnt', ms.length + ' 人'));
      gh.appendChild(el('span', 'grow'));
      if (ms.length) { var on = ms.every(penOK); gh.appendChild(btn('pen-tg' + (on ? ' on' : ''), on ? '✏️ 整組可畫' : '🚫 整組', function () { setPen(ms, !on); })); }
      else gh.appendChild(btn('ic', '🗑', function () { delete S.groups[g]; save(); renderRoster(); renderTask(); }));
      sec.appendChild(gh);
      if (!ms.length) sec.appendChild(el('p', 'empty sm', '還沒有人。勾選學生後用「移到…」放進這一組。'));
      ms.forEach(function (s) { sec.appendChild(row(s)); });
      side.appendChild(sec);
    });
    var solo = ids.filter(function (s) { var g = S.groups[S.students[s].gid]; return !g || !g.custom; });
    if (solo.length) {
      var sec = el('div', 'grp solo'), gh = el('div', 'grp-h');
      var all = el('input'); all.type = 'checkbox'; all.checked = solo.every(function (s) { return picked[s]; });
      all.onchange = function () { solo.forEach(function (s) { if (all.checked) picked[s] = 1; else delete picked[s]; }); renderRoster(); };
      gh.appendChild(all); gh.appendChild(el('b', '', '🙋 一人一組')); gh.appendChild(el('span', 'cnt', solo.length + ' 人'));
      sec.appendChild(gh);
      solo.forEach(function (s) { sec.appendChild(row(s)); });
      side.appendChild(sec);
    }
    side.appendChild(el('p', 'hint', '按學號右邊的 ✕ 可以把那位學生移出教室。畫筆權限只在「作業模式」有作用；上課和簡報模式時學生一律只能看。同一組的人會一起畫同一塊畫板。'));
    side.scrollTop = sc;
  }
  /* 學生與分組欄：沒有操作 3 秒後自動收起（可關掉）；滑鼠在裡面、正在輸入或點選時不收 */
  var SIDE_AUTO = true; try { SIDE_AUTO = localStorage.getItem('wb-sideauto') !== '0'; } catch (e) {}
  var sideT = null;
  function sideTick() {
    clearTimeout(sideT); var side = $('side');
    if (!SIDE_AUTO || side.hidden) return;
    sideT = setTimeout(function () {
      if (side.hidden) return;
      var busy = side.matches(':hover') || side.contains(document.activeElement) || !$('modal').hidden || Object.keys(picked).length;
      if (busy) return sideTick();
      side.hidden = true; V.refit();
    }, 3000);
  }
  ['pointermove', 'pointerdown', 'wheel', 'keydown', 'focusin', 'scroll'].forEach(function (ev) { $('side').addEventListener(ev, sideTick, true); });
  $('b-roster').onclick = function () { $('side').hidden = !$('side').hidden; renderRoster(); setTimeout(V.refit, 30); sideTick(); };

  /* ---------- 專案：存檔／開啟 ---------- */
  function projectData() {
    var used = {}, fu = {};
    S.pages.forEach(function (p) { p.objs.forEach(function (o) { if (o.k === 'i') used[o.src] = WB.imgs[o.src]; if (o.k === 'v' && o.src && WB.imgs[o.src]) used[o.src] = WB.imgs[o.src]; if (o.k === 'v' && o.vf && o.sv === 'proj' && WB.imgs[o.vf]) used[o.vf] = WB.imgs[o.vf]; if (o.hf && WB.imgs[o.hf]) used[o.hf] = WB.imgs[o.hf]; if (o.ff) fu[o.ff] = 1; if (o.rt) o.rt.forEach(function (ln) { (ln || []).forEach(function (r) { if (r.f) fu[r.f] = 1; }); }); }); });
    var fl = (S.fonts || []).filter(function (f) { return fu[f.id] && WB.imgs[f.id]; });
    fl.forEach(function (f) { used[f.id] = WB.imgs[f.id]; });
    var d = { app: 'class-whiteboard', v: 1, name: S.projName || '', savedAt: new Date().toISOString(), pages: S.pages, imgs: used, fonts: fl, defBc: S.defBc || '' };
    if (S.projPron && S.projPron.length) d.pron = S.projPron;   /* 這個專案帶來的讀音修正，跟著專案走 */
    return d;
  }
  function loadProject(d) {
    if (!d || d.app !== 'class-whiteboard' || !Array.isArray(d.pages) || !d.pages.length) { toast('這不是「Andice的共用畫板」的專案檔'); return false; }
    Object.keys(d.imgs || {}).forEach(function (id) { if (d.imgs[id]) { WB.setImg(id, d.imgs[id]); idbPut('i', id, d.imgs[id]); } });
    S.defBc = /^#[0-9a-f]{6}$/i.test(d.defBc || '') ? d.defBc : '';
    S.projPron = Array.isArray(d.pron) ? d.pron.filter(function (r) { return r && r[0]; }).map(function (r) { return [String(r[0]), String(r[1] == null ? '' : r[1])]; }) : [];
    if (S.projPron.length) {
      var addN = 0; S.projPron.forEach(function (r) { if (!TTS.pron.some(function (x) { return x[0] === r[0]; })) { TTS.pron.push(r.slice()); addN++; } });
      if (addN) pronSave();
      toast('這個專案帶來 ' + S.projPron.length + ' 條讀音修正，' + (addN ? '已加入' : '你原本都有設定了'));
    }
    S.fonts = S.fonts || []; (d.fonts || []).forEach(function (f) { if (f && f.id && !S.fonts.some(function (x) { return x.id === f.id; })) S.fonts.push({ id: f.id, name: f.name || '字型' }); });
    S.pages = d.pages.map(function (p) { return { id: p.id || WB.uid(), objs: p.objs || [], bg: p.bg || '', bc: p.bc || '' }; });
    S.cur = S.pages[0].id; S.projName = d.name || ''; S.zoom = null; S.assignAll = null; S.cast = null; S.cloudKey = null; S.myPid = null;
    for (var g in S.groups) { S.groups[g].boards = {}; S.groups[g].cur = null; }
    if (S.mode === 'work') { S.mode = 'present'; S.workEnd = null; }
    tv = { kind: 'page' }; V.hist = {}; save(); renderAll(); refreshAll(true);
    return true;
  }
  /* 專案名稱太長被截掉時：滑鼠移到那一列就馬上浮出完整名稱 */
  var nmTipEl = null;
  function nameTip(row, b, full) {
    function hide() { if (nmTipEl) { nmTipEl.remove(); nmTipEl = null; } }
    row.addEventListener('mouseenter', function () {
      hide(); if (b.scrollWidth <= b.clientWidth + 1) return;
      nmTipEl = el('div', 'name-tip'); nmTipEl.textContent = full; document.body.appendChild(nmTipEl);
      var r = b.getBoundingClientRect(), w = nmTipEl.offsetWidth, h = nmTipEl.offsetHeight;
      nmTipEl.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left - 6)) + 'px';
      nmTipEl.style.top = (r.top - h - 6 < 8 ? r.bottom + 6 : r.top - h - 6) + 'px';
    });
    row.addEventListener('mouseleave', hide);
    row.addEventListener('pointerdown', hide);
  }
  function stamp() { var d = new Date(); return d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2) + '-' + ('0' + d.getHours()).slice(-2) + ('0' + d.getMinutes()).slice(-2); }
  /* ---------- 專案另存成 PDF 或圖片 ---------- */
  function exBgImage(bg) {   /* 把頁面背景（格點、格線、田字格…）畫成一張圖：借用畫板背景層的樣式 */
    return new Promise(function (res) {
      var key = String(bg || '').split(':')[0]; if (!key) return res(null);
      var bgl = document.querySelector('#board-host .wb-bgl'); if (!bgl) return res(null);
      var old = V.bg ? (V.bg + ':' + (V.gz || 40) + ':' + (V.glv || 3)) : '';
      var curP = S.pages.filter(function (p) { return 'P:' + p.id === V.bid; })[0]; if (curP) old = curP.bg || '';
      V.setBg(bg); var cs = getComputedStyle(bgl);
      var st = 'width:' + WB.W + 'px;height:' + WB.H + 'px;background-image:' + cs.backgroundImage + ';background-size:' + cs.backgroundSize + ';background-position:' + cs.backgroundPosition + ';background-repeat:' + cs.backgroundRepeat;
      V.setBg(old);
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + WB.W + '" height="' + WB.H + '"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="' + st.replace(/"/g, "'") + '"></div></foreignObject></svg>';
      var im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { res(null); };
      im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  }
  function exPageCanvas(p, sc) {
    var ids = {}; (p.objs || []).forEach(function (o) { if (o.src) ids[o.src] = 1; });
    var waits = Object.keys(ids).map(function (id) { return new Promise(function (res) { var im = WB.imgEl(id); if (!im || (im.complete && im.naturalWidth)) return res(); im.addEventListener('load', function () { res(); }); im.addEventListener('error', function () { res(); }); setTimeout(res, 8000); }); });
    return Promise.all(waits).then(function () { return exBgImage(p.bg); }).then(function (bgIm) {
      var cv = document.createElement('canvas'); cv.width = WB.W * sc; cv.height = WB.H * sc; var ctx = cv.getContext('2d');
      WB.render(ctx, p.objs || [], sc, p.bc || '#fff', true);
      if (bgIm) {   /* 背景線畫在最底層：先畫底色＋背景，再把內容疊上去 */
        var c2 = document.createElement('canvas'); c2.width = cv.width; c2.height = cv.height; var x2 = c2.getContext('2d');
        x2.fillStyle = p.bc || '#fff'; x2.fillRect(0, 0, c2.width, c2.height); x2.drawImage(bgIm, 0, 0, c2.width, c2.height);
        var c3 = document.createElement('canvas'); c3.width = cv.width; c3.height = cv.height; WB.render(c3.getContext('2d'), p.objs || [], sc, null, true);
        x2.drawImage(c3, 0, 0); return c2;
      }
      return cv;
    });
  }
  function exB64ToBytes(d) { var b = atob(d.split(',')[1]), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function exMakePdf(jpgs) {   /* 自己組一個最簡單的 PDF：每頁一張 JPEG 圖 */
    var parts = [], off = 0, xref = [], enc = new TextEncoder();
    function put(x) { var u = typeof x === 'string' ? enc.encode(x) : x; parts.push(u); off += u.length; }
    var n = jpgs.length, PW = 960, PH = 540;
    put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    function obj(id, body) { xref[id] = off; put(id + ' 0 obj\n'); body(); put('\nendobj\n'); }
    obj(1, function () { put('<< /Type /Catalog /Pages 2 0 R >>'); });
    obj(2, function () { var k = []; for (var i = 0; i < n; i++) k.push((3 + i * 3) + ' 0 R'); put('<< /Type /Pages /Count ' + n + ' /Kids [' + k.join(' ') + '] >>'); });
    jpgs.forEach(function (j, i) {
      var pid = 3 + i * 3, iid = pid + 1, cid = pid + 2, cs = 'q ' + PW + ' 0 0 ' + PH + ' 0 0 cm /Im0 Do Q';
      obj(pid, function () { put('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PW + ' ' + PH + '] /Resources << /XObject << /Im0 ' + iid + ' 0 R >> >> /Contents ' + cid + ' 0 R >>'); });
      obj(iid, function () { put('<< /Type /XObject /Subtype /Image /Width ' + j.w + ' /Height ' + j.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + j.b.length + ' >>\nstream\n'); put(j.b); put('\nendstream'); });
      obj(cid, function () { put('<< /Length ' + cs.length + ' >>\nstream\n' + cs + '\nendstream'); });
    });
    var total = 3 + n * 3, xo = off, s = 'xref\n0 ' + total + '\n0000000000 65535 f \n';
    for (var i = 1; i < total; i++) s += ('0000000000' + xref[i]).slice(-10) + ' 00000 n \n';
    put(s + 'trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xo + '\n%%EOF');
    return new Blob(parts, { type: 'application/pdf' });
  }
  var exCrcT = null;
  function exCrc(u) { if (!exCrcT) { exCrcT = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; exCrcT[n] = c >>> 0; } } var c = 0xFFFFFFFF; for (var i = 0; i < u.length; i++) c = exCrcT[(c ^ u[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function exMakeZip(files) {   /* 不壓縮的 zip（圖片本來就壓縮過了），檔名用 UTF-8 */
    var enc = new TextEncoder(), parts = [], cen = [], off = 0;
    function le(v, n) { var a = new Uint8Array(n); for (var i = 0; i < n; i++) a[i] = (v >>> (8 * i)) & 255; return a; }
    files.forEach(function (f) {
      var nm = enc.encode(f.name), crc = exCrc(f.data), sz = f.data.length;
      var lh = [le(0x04034b50, 4), le(20, 2), le(0x0800, 2), le(0, 2), le(0, 2), le(0x21, 2), le(crc, 4), le(sz, 4), le(sz, 4), le(nm.length, 2), le(0, 2), nm];
      cen.push([le(0x02014b50, 4), le(20, 2), le(20, 2), le(0x0800, 2), le(0, 2), le(0, 2), le(0x21, 2), le(crc, 4), le(sz, 4), le(sz, 4), le(nm.length, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(off, 4), nm]);
      lh.forEach(function (x) { parts.push(x); off += x.length; }); parts.push(f.data); off += sz;
    });
    var cs = off, cl = 0; cen.forEach(function (c) { c.forEach(function (x) { parts.push(x); cl += x.length; }); });
    [le(0x06054b50, 4), le(0, 2), le(0, 2), le(files.length, 2), le(files.length, 2), le(cl, 4), le(cs, 4), le(0, 2)].forEach(function (x) { parts.push(x); });
    return new Blob(parts, { type: 'application/zip' });
  }
  function exDownload(blob, name) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); URL.revokeObjectURL(a.href); }, 5000); }
  function exportPages(kind, range) {
    var pages = range === 'cur' ? S.pages.filter(function (p) { return p.id === S.cur; }) : S.pages.slice();
    if (!pages.length) return toast('沒有可以存的頁面');
    var base = (S.projName || 'Andice的共用畫板') + '_' + stamp(), out = [], i = 0;
    toast('⏳ 正在製作' + (kind === 'pdf' ? ' PDF' : '圖片') + '（共 ' + pages.length + ' 頁）…', true);
    function nextP() {
      if (i >= pages.length) return finish();
      var p = pages[i], no = S.pages.indexOf(p) + 1;
      exPageCanvas(p, 2).then(function (cv) {
        if (kind === 'pdf') out.push({ b: exB64ToBytes(cv.toDataURL('image/jpeg', 0.9)), w: cv.width, h: cv.height });
        else out.push({ name: base + '_第' + no + '頁.png', data: exB64ToBytes(cv.toDataURL('image/png')) });
        i++; toast('⏳ 已完成 ' + i + ' / ' + pages.length + ' 頁…', true); setTimeout(nextP, 10);
      }).catch(function (e) { toast('⚠ 第 ' + no + ' 頁畫不出來：' + (e && e.message || e)); });
    }
    function finish() {
      if (kind === 'pdf') exDownload(exMakePdf(out), base + '.pdf');
      else if (out.length === 1) exDownload(new Blob([out[0].data], { type: 'image/png' }), out[0].name);
      else exDownload(exMakeZip(out), base + '_圖片.zip');
      toast('✅ 已下載' + (kind === 'pdf' ? ' PDF（' + out.length + ' 頁）' : (out.length === 1 ? '圖片' : ' ' + out.length + ' 張圖片（壓縮檔，打開就看得到）')), false, true);
    }
    nextP();
  }
  function saveProjectFile() {
    var blob = new Blob([JSON.stringify(projectData())], { type: 'application/json' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (S.projName || 'Andice的共用畫板專案') + '_' + stamp() + '.wbproj.json'; document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 4000);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); toast('💾 已下載專案檔', true);
  }
  var CLOUD = 'https://yining-med-tracker-default-rtdb.firebaseio.com/wb/';
  function newKey() { var a = 'abcdefghijkmnpqrstuvwxyz23456789', k = '', r = new Uint32Array(20); crypto.getRandomValues(r); for (var i = 0; i < 20; i++) k += a[r[i] % a.length]; return k; }
  function fmtKey(k) { return String(k).match(/.{1,5}/g).join('-'); }
  function cleanKey(k) { return String(k || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function cloudSave(fresh) {
    var key = (!fresh && S.cloudKey) || newKey(), data = projectData();
    toast('☁️ 正在存到雲端…', true);
    fetch(CLOUD + key + '.json', { method: 'PUT', body: JSON.stringify(data) }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      S.cloudKey = key; save();
      modal(function (box) {
        box.appendChild(el('h3', '', '☁️ 已存到雲端'));
        box.appendChild(el('p', '', '在別台電腦打開老師端，按「💾 專案」→「🔑 用金鑰開啟」，輸入這組金鑰就能打開這份專案。之後再按「更新雲端存檔」會存在同一組金鑰。'));
        var kb = btn('cloud-key big', '<span>' + fmtKey(key) + '</span><em>📋 點一下複製金鑰</em>', function () { copy(fmtKey(key)); kb.querySelector('em').textContent = '✅ 已複製，記得收好（例如貼到備忘錄）'; });
        box.appendChild(kb);
        box.appendChild(el('p', 'hint', '⚠️ 拿到金鑰的人都能打開和修改這份專案，請不要公開分享。'));
        var row = el('div', 'modal-btns'); row.appendChild(btn('btn primary', '好', closeModal)); box.appendChild(row);
      });
    }).catch(function () { toast('☁️ 存到雲端失敗，請檢查網路後再試一次'); });
  }
  function cloudOpenBox() {
    modal(function (box) {
      box.appendChild(el('h3', '', '🔑 用金鑰開啟雲端專案'));
      box.appendChild(el('p', '', '輸入存到雲端時拿到的金鑰（有沒有打 - 都可以）。目前的畫板頁面會被取代，需要的話請先存檔。'));
      var i = el('input', 'wide-in'); i.placeholder = '例如 ab3de-fgh45-…'; i.autocomplete = 'off'; box.appendChild(i);
      var row = el('div', 'modal-btns');
      row.appendChild(btn('btn', '取消', closeModal));
      row.appendChild(btn('btn primary', '開啟', function () {
        var key = cleanKey(i.value); if (key.length < 16) return toast('金鑰不對，請再檢查一次');
        toast('☁️ 正在讀取…');
        fetch(CLOUD + key + '.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
          if (!d) return toast('找不到這組金鑰的專案，請再檢查一次');
          if (loadProject(d)) { S.cloudKey = key; save(); closeModal(); toast('☁️ 已打開雲端專案「' + (d.name || '未命名') + '」'); }
        }).catch(function () { toast('讀取失敗，請檢查網路或金鑰'); });
      }));
      box.appendChild(row); setTimeout(function () { i.focus(); }, 30);
    });
  }
  /* ---------- 我的專案：Google 登入，存到「老師自己的 Google 雲端硬碟」的隱藏資料夾（appDataFolder），不佔用別人的空間 ---------- */
  var G_CID = '733833835927-1n03r327o4ki9clvr1l6dvu52lln02u9.apps.googleusercontent.com';
  var G_SCOPE = 'https://www.googleapis.com/auth/drive.appdata openid email profile';
  var drv = { tok: null, exp: 0, user: null, ready: false, tc: null, loading: false };
  var fbUser = null; /* 相容舊程式：有登入就是真值 */
  try { var sv = JSON.parse(sessionStorage.getItem('wb-gtok') || 'null'); if (sv && sv.exp > Date.now() + 60000) { drv.tok = sv.tok; drv.exp = sv.exp; drv.user = sv.user; fbUser = sv.user; } } catch (e) {}
  var expWarned = false;
  setInterval(function () { if (fbUser && drv.exp) { var left = drv.exp - Date.now(); if (left > 0 && left < 300000 && !expWarned) { expWarned = true; toast('⚠ Google 雲端連線 5 分鐘內會到期，到期後不會自動存專案，請重新連線', false, true, true, '🔑 重新連線 Google', function () { drvLogin(false); }); } else if (left >= 300000) expWarned = false; } }, 30000);
  function drvStateChanged() {
    fbUser = drv.tok && drv.exp > Date.now() ? drv.user : null;
    var pb = document.querySelector('.my-proj'); if (pb) pb.replaceWith(myProjectsSection());
    $('b-proj').innerHTML = '💾 專案' + (fbUser ? ' <span class="me-dot" title="已連上你的 Google 雲端">●</span>' : ''); notesDot();
    if (fbUser && !drv.fontSynced) { drv.fontSynced = true; try { fontLibSync(); } catch (e) {} }
  }
  function drvLoadGis(cb) {
    if (window.google && google.accounts && google.accounts.oauth2) return cb(true);
    if (drv.loading) { setTimeout(function () { drvLoadGis(cb); }, 400); return; }
    drv.loading = true;
    var s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = function () { drv.loading = false; cb(!!(window.google && google.accounts)); };
    s.onerror = function () { drv.loading = false; cb(false); };
    document.head.appendChild(s);
  }
  /* 要登入／重新連線：必須在使用者按下按鈕時呼叫（瀏覽器才不會擋視窗） */
  function drvLogin(silent) {
    drvLoadGis(function (ok) {
      if (!ok) return toast('連不到 Google 登入服務，請檢查網路');
      if (!drv.tc) drv.tc = google.accounts.oauth2.initTokenClient({
        client_id: G_CID, scope: G_SCOPE,
        callback: function (r) {
          if (!r || r.error || !r.access_token) { if (r && r.error && r.error !== 'popup_closed_by_user' && r.error !== 'access_denied') toast('Google 登入失敗：' + r.error); else if (r && r.error === 'access_denied') toast('沒有同意授權，所以無法連到你的雲端'); return; }
          drv.tok = r.access_token; drv.exp = Date.now() + (+r.expires_in || 3600) * 1000;
          fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + drv.tok } }).then(function (x) { return x.json(); }).catch(function () { return {}; }).then(function (u) {
            drv.user = { name: u.name || u.email || '已登入', email: u.email || '' }; drv.ready = true;
            try { sessionStorage.setItem('wb-gtok', JSON.stringify({ tok: drv.tok, exp: drv.exp, user: drv.user })); localStorage.setItem('wb-gwho', drv.user.email || '1'); } catch (e) {}
            notesReset(); note('系統', '已登入 Google 雲端（' + (drv.user.email || drv.user.name) + '）'); drvStateChanged(); loadPrefs(drv.user);
          });
        },
        error_callback: function () {}
      });
      var hint = ''; try { hint = localStorage.getItem('wb-gwho') || ''; } catch (e) {}
      drv.tc.requestAccessToken({ prompt: silent ? '' : 'select_account', hint: hint && hint.indexOf('@') > 0 ? hint : undefined });
    });
  }
  function drvLogout() {
    try { if (drv.tok && window.google && google.accounts) google.accounts.oauth2.revoke(drv.tok, function () {}); } catch (e) {}
    notesReset(); note('系統', '已登出 Google 雲端');
    drv.tok = null; drv.exp = 0; drv.user = null; try { sessionStorage.removeItem('wb-gtok'); localStorage.removeItem('wb-gwho'); } catch (e) {}
    drvStateChanged();
  }
  function drvFetch(url, opt) {
    if (!drv.tok || drv.exp < Date.now() + 30000) { drv.tok = null; drvStateChanged(); return Promise.reject(new Error('need-login')); }
    opt = opt || {}; opt.headers = Object.assign({ Authorization: 'Bearer ' + drv.tok }, opt.headers || {});
    return fetch(url, opt).then(function (r) { if (r.status === 401) { drv.tok = null; drvStateChanged(); throw new Error('need-login'); } if (!r.ok) throw new Error('drive-' + r.status); return r; });
  }
  var DAPI = 'https://www.googleapis.com/drive/v3/files', DUP = 'https://www.googleapis.com/upload/drive/v3/files';
  function dFind(name) {
    return drvFetch(DAPI + '?spaces=appDataFolder&fields=files(id)&pageSize=1&q=' + encodeURIComponent("name='" + name + "' and trashed=false")).then(function (r) { return r.json(); }).then(function (j) { return j.files && j.files[0] ? j.files[0].id : null; });
  }
  var cloud = {
    get: function (name) { return dFind(name).then(function (id) { if (!id) return null; return drvFetch(DAPI + '/' + id + '?alt=media').then(function (r) { return r.json(); }); }); },
    set: function (name, val) {
      return dFind(name).then(function (id) {
        function up(i) { return drvFetch(DUP + '/' + i + '?uploadType=media', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(val) }); }
        if (id) return up(id);
        return drvFetch(DAPI, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name, parents: ['appDataFolder'], mimeType: 'application/json' }) }).then(function (r) { return r.json(); }).then(function (f) { return up(f.id); });
      });
    },
    remove: function (name) { return dFind(name).then(function (id) { if (id) return drvFetch(DAPI + '/' + id, { method: 'DELETE' }); }); }
  };
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  var PROJ_CATS = ['國語（含學策）', '數學（含學策）', '社會技巧', '溝通訓練', '功能性動作訓練', '生活管理', '輔助科技運用', '其他'];
  var PROJ_RULES = [['社會技巧', /社會技巧|社技|人際|情緒|社交/], ['溝通訓練', /溝通|聽說|表達|對話/], ['功能性動作訓練', /功能性|動作|體能|肢體|精細|粗大|手眼|運動/], ['生活管理', /生活|管理|自理|作息|金錢|購物|整理|時間/], ['輔助科技運用', /輔助|科技|平板|電腦|打字|語音|鍵盤|AT\b/i], ['國語（含學策）', /國語|國文|語文|識字|注音|生字|成語|閱讀|寫字|作文/], ['數學（含學策）', /數學|算術|乘|除|分數|小數|面積|周長|角度|應用題|計算|單元/]];
  function autoCat(name) { name = String(name || ''); for (var i = 0; i < PROJ_RULES.length; i++) if (PROJ_RULES[i][1].test(name)) return PROJ_RULES[i][0]; return '其他'; }
  function projCat(it) { return it.cat || autoCat(it.name); }
  function catMenu(anchor, id, it) {
    openPop(anchor, function (p) {
      p.appendChild(el('div', 'pop-h', '🏷 調整分類'));
      p.appendChild(el('p', 'hint', '「' + (it.name || '未命名') + '」目前在：' + projCat(it) + (it.cat ? '（你手動指定的）' : '（依名稱自動歸類）')));
      PROJ_CATS.forEach(function (c) {
        p.appendChild(btn('mi' + (projCat(it) === c ? ' on' : ''), c, function () {
          closePop(); listPatch(function (l) { if (l[id]) l[id].cat = c; }).then(function () { var pb = document.querySelector('.my-proj'); if (pb) pb.replaceWith(myProjectsSection()); toast('已移到「' + c + '」'); }).catch(cloudErr);
        }));
      });
      if (it.cat) p.appendChild(btn('mi', '↺ 改回自動歸類', function () { closePop(); listPatch(function (l) { if (l[id]) delete l[id].cat; }).then(function () { var pb = document.querySelector('.my-proj'); if (pb) pb.replaceWith(myProjectsSection()); }).catch(cloudErr); }));
    });
  }
  function listGet() { return cloud.get('wb-list.json').then(function (v) { return v || {}; }); }
  function listPatch(fn) { return listGet().then(function (v) { fn(v); return cloud.set('wb-list.json', v); }); }
  drv.ready = true; setTimeout(drvStateChanged, 0);
  function myProjectsSection() {
    var sec = el('div', 'cloud-box my-proj');
    var fold0 = lsGet('wb-myproj-fold') === '1';
    var hdp = el('div', 'pop-h fold-h', (fold0 ? '▸ ' : '▾ ') + '☁️ 我的專案（存在你自己的 Google 雲端硬碟，每台電腦都看得到）'); hdp.title = '按一下收合／展開';
    hdp.onclick = function () { lsSet('wb-myproj-fold', fold0 ? '0' : '1'); var pb = document.querySelector('.my-proj'); if (pb) pb.replaceWith(myProjectsSection()); };
    sec.appendChild(hdp);
    if (fold0) return sec;
    if (!fbUser) {
      var had = ''; try { had = localStorage.getItem('wb-gwho') || ''; } catch (e) {}
      sec.appendChild(btn('btn primary g-login', '<b>G</b> ' + (had ? '重新連線 Google 雲端' : '用 Google 帳號登入'), function () { drvLogin(false); }));
      sec.appendChild(el('p', 'hint', '登入後，專案和工具欄順序會存進你自己 Google 雲端硬碟裡這個工具專用的隱藏資料夾（只有這個工具看得到，不會出現在你的檔案清單，也不會佔用別人的空間）。在任何一台電腦用同一個 Google 帳號登入，就能看到、打開你存過的專案。連線大約每小時需要重新按一次。'));
      return sec;
    }
    var who = el('div', 'pop-row'); who.appendChild(el('span', '', '👤 ' + (fbUser.name || fbUser.email || '已登入')));
    who.appendChild(el('span', 'grow')); who.appendChild(btn('btn sm', '登出', drvLogout));
    sec.appendChild(who);
    var acts = el('div', 'proj-acts');
    acts.appendChild(btn('btn primary', S.myPid ? '☁️ 存回「' + (S.projName || '未命名') + '」' : '☁️ 存到我的專案', function () { mySave(false); }));
    if (S.myPid) acts.appendChild(btn('btn', '另存成一份新的', function () { mySave(true); }));
    sec.appendChild(acts);
    var list = el('div', 'my-list'); list.appendChild(el('p', 'hint', '讀取專案清單中…')); sec.appendChild(list);
    listGet().then(function (v) {
      var ids = Object.keys(v).sort(function (a, b) { return (v[b].at || 0) - (v[a].at || 0); });
      list.innerHTML = '';
      if (!ids.length) { list.appendChild(el('p', 'hint', '還沒有存過專案。')); return; }
      var gf = {}; try { gf = JSON.parse(lsGet('wb-myproj-gfold') || '{}') || {}; } catch (e) {}
      var groups = {};
      ids.forEach(function (id) { var c = projCat(v[id]); (groups[c] = groups[c] || []).push(id); });
      PROJ_CATS.concat(Object.keys(groups).filter(function (c) { return PROJ_CATS.indexOf(c) < 0; })).forEach(function (cat) {
        var gi = groups[cat]; if (!gi) return;
        var closed = !!gf[cat], gh = el('div', 'proj-grp-h', (closed ? '▸ ' : '▾ ') + cat + '（' + gi.length + '）');
        gh.onclick = function () { gf[cat] = !closed; lsSet('wb-myproj-gfold', JSON.stringify(gf)); var pb = document.querySelector('.my-proj'); if (pb) pb.replaceWith(myProjectsSection()); };
        list.appendChild(gh);
        if (closed) return;
        gi.forEach(function (id) {
          var it = v[id], row = el('div', 'my-item' + (id === S.myPid ? ' on' : ''));
          var nmB = el('b', '', esc(it.name || '未命名')); row.appendChild(nmB); nameTip(row, nmB, it.name || '未命名');
          row.appendChild(el('span', 'hint', (it.n || 0) + ' 頁・' + new Date(it.at || 0).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })));
          row.appendChild(el('span', 'grow'));
          var cb = btn('btn sm ghost', '🏷', function () { catMenu(cb, id, it); }); cb.title = '調整分類（目前：' + cat + (it.cat ? '，手動指定' : '，自動歸類') + '）';
          row.appendChild(cb);
          row.appendChild(btn('btn sm', '開啟', function () { confirmBox('要開啟「' + esc(it.name || '未命名') + '」嗎？目前的畫板頁面會被取代。', '開啟', function () { myOpen(id); }); }));
          row.appendChild(btn('btn sm ghost del', '🗑', function () { confirmBox('要刪除雲端上的「' + esc(it.name || '未命名') + '」嗎？刪掉就救不回來。', '刪除', function () { cloud.remove('wb-proj-' + id + '.json').then(function () { return listPatch(function (l) { delete l[id]; }); }).then(function () { if (S.myPid === id) { S.myPid = null; save(); } toast('已刪除'); $('b-proj').click(); }).catch(cloudErr); }); }));
          list.appendChild(row);
        });
      });
    }).catch(function (e) { list.innerHTML = ''; list.appendChild(el('p', 'hint', e && e.message === 'need-login' ? '連線過期了，請按上面的「重新連線 Google 雲端」。' : '讀不到專案清單，請檢查網路。')); });
    return sec;
  }
  function cloudErr(e) { if (e && e.message === 'need-login') toast('⚠ Google 雲端連線過期了，專案不會自動存', false, true, true, '🔑 重新連線 Google', function () { drvLogin(false); }); else toast('⚠ 雲端操作失敗，請檢查網路後再試一次', false, true, true); }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function mySave(asNew) {
    if (!fbUser) return;
    if (!S.projName) S.projName = '未命名 ' + stamp();
    var pid = (!asNew && S.myPid) || WB.uid(), d = projectData(); var str0 = JSON.stringify(d);
    toast('☁️ 正在存到我的專案…', true);
    cloud.set('wb-proj-' + pid + '.json', JSON.parse(JSON.stringify(d))).then(function () {
      return listPatch(function (l) { var oc = l[pid] && l[pid].cat; l[pid] = { name: S.projName, at: Date.now(), n: S.pages.length }; if (oc) l[pid].cat = oc; });
    }).then(function () { S.myPid = pid; autoLast = str0; save(); toast('☁️ 已存到我的專案「' + S.projName + '」', true); $('b-proj').click(); })
      .catch(cloudErr);
  }
  function myOpen(pid) {
    toast('☁️ 正在打開…');
    cloud.get('wb-proj-' + pid + '.json').then(function (d) {
      if (!d) return toast('找不到這份專案');
      if (loadProject(d)) { S.myPid = pid; autoLast = autoSig(); save(); closeModal(); toast('☁️ 已打開「' + (d.name || '未命名') + '」'); }
    }).catch(cloudErr);
  }
  function notesSection() {
    var sec = el('div', 'cloud-box notes-box'), filt = '全部';
    var hd = el('div', 'pop-h', '🔔 通知記錄（從這次登入開始記，重新登入會重記）'); sec.appendChild(hd);
    var tabs = el('div', 'pop-row'), list = el('div', 'notes-list');
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    function draw() {
      tabs.innerHTML = '';
      ['全部', '系統', '課程'].forEach(function (f) { tabs.appendChild(btn('btn sm' + (filt === f ? ' primary' : ''), f + ' ' + NOTES.filter(function (n) { return f === '全部' || n.ty === f; }).length, function () { filt = f; draw(); })); });
      tabs.appendChild(el('span', 'grow')); tabs.appendChild(btn('btn sm', '清空', function () { NOTES = []; try { sessionStorage.removeItem('wb-notes'); } catch (e) {} draw(); }));
      list.innerHTML = '';
      var arr = NOTES.filter(function (n) { return filt === '全部' || n.ty === filt; }).slice().reverse();
      if (!arr.length) list.appendChild(el('p', 'hint', '目前沒有記錄。'));
      arr.forEach(function (n) { var d = new Date(n.at), r = el('div', 'note-it'); r.appendChild(el('span', 'nt-t', pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()))); r.appendChild(el('span', 'nt-tag ' + (n.ty === '系統' ? 'sys' : 'cls'), n.ty)); r.appendChild(el('span', 'nt-m', n.m + (n.n > 1 ? '（×' + n.n + '）' : ''))); list.appendChild(r); });
    }
    draw(); notesSee(); sec.appendChild(tabs); sec.appendChild(list); return sec;
  }
  function hasContent() { return S.pages.length > 1 || S.pages.some(function (p) { return p.objs.length; }); }
  $('b-proj').onclick = function () {
    modal(function (box) {
      box.classList.add('proj-box');
      box.appendChild(el('h3', '', '💾 專案'));
      box.appendChild(el('p', 'hint', '專案包含所有畫板頁面、圖片、文字、圖形、便利貼和影片（不含學生名單和作答）。'));
      var nm = el('input', 'wide-in'); nm.placeholder = '專案名稱（例如：三上數學第5課）'; nm.value = S.projName || ''; nm.oninput = function () { S.projName = nm.value.trim(); save(); };
      box.appendChild(nm);
      box.appendChild(myProjectsSection());
      box.appendChild(notesSection());
      box.appendChild(el('div', 'pop-l sec', '📁 專案檔（存在這台電腦）'));
      box.appendChild(el('p', 'hint', '💡 也可以把專案檔（.json）直接拖到畫布上或這個視窗裡打開。'));
      var r = el('div', 'proj-acts');
      r.appendChild(btn('btn primary', '💾 存成專案檔', saveProjectFile));
      r.appendChild(btn('btn', '📂 開啟專案檔', function () { $('proj-in').click(); }));
      var rx = el('div', 'proj-acts'), exRange = 'all';
      var rg = el('div', 'pop-row'); rg.appendChild(el('span', '', '🖨️ 另存成 PDF 或圖片：'));
      var rbA = btn('btn sm primary', '全部 ' + S.pages.length + ' 頁', function () { exRange = 'all'; rbA.classList.add('primary'); rbC.classList.remove('primary'); });
      var rbC = btn('btn sm', '只有目前這一頁', function () { exRange = 'cur'; rbC.classList.add('primary'); rbA.classList.remove('primary'); });
      rg.appendChild(rbA); rg.appendChild(rbC);
      rx.appendChild(btn('btn', '📄 存成 PDF', function () { exportPages('pdf', exRange); }));
      rx.appendChild(btn('btn', '🖼️ 存成圖片（PNG）', function () { exportPages('png', exRange); }));
      r.appendChild(btn('btn', '📄 開新的空白專案', function () {
        confirmBox('要開一個新的空白專案嗎？目前的畫板頁面會全部清空（建議先存成專案檔）。', '開新專案', function () { loadProject({ app: 'class-whiteboard', pages: [{ id: WB.uid(), objs: [] }], imgs: {} }); toast('已開新的空白專案'); });
      }));
      box.appendChild(r);
      box.appendChild(rg); box.appendChild(rx);
      box.appendChild(el('p', 'hint', 'PDF：每一頁畫板變成 PDF 的一頁（橫式），可以列印或傳給別人看。圖片：每一頁存成一張 PNG，好幾頁時會打包成一個壓縮檔。影片和網頁動畫只會畫出一個黑框，不會動。'));
      var cl = el('div', 'cloud-box');
      cl.appendChild(el('div', 'pop-h', '🔑 用金鑰分享：把金鑰給別人（或別台電腦）就能打開這一份'));
      if (S.cloudKey) {
        var kb = btn('cloud-key', '<span>' + fmtKey(S.cloudKey) + '</span><em>📋 點一下複製金鑰</em>', function () { copy(fmtKey(S.cloudKey)); kb.querySelector('em').textContent = '✅ 已複製，記得收好'; });
        cl.appendChild(el('div', 'pop-l', '這份專案的金鑰'));
        cl.appendChild(kb);
      }
      var cr = el('div', 'proj-acts');
      cr.appendChild(btn('btn primary', S.cloudKey ? '☁️ 更新雲端存檔' : '☁️ 存到雲端（產生金鑰）', function () { cloudSave(false); }));
      if (S.cloudKey) cr.appendChild(btn('btn', '☁️ 另存成新的金鑰', function () { cloudSave(true); }));
      cr.appendChild(btn('btn', '🔑 用金鑰開啟', cloudOpenBox));
      cl.appendChild(cr);
      box.appendChild(cl);
      var row = el('div', 'modal-btns'); row.appendChild(btn('btn', '關閉', closeModal)); box.appendChild(row);
    });
  };
  $('proj-in').onchange = function () { var f = this.files[0]; this.value = ''; openProjFile(f); };
  /* 把專案檔拖進「專案」視窗就能載入；其他地方亂放檔案不會讓瀏覽器跳走 */
  function hasFiles(e) { return e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], 'Files') >= 0; }
  window.addEventListener('dragover', function (e) { if (hasFiles(e)) e.preventDefault(); });
  function isProjFile(f) { return f && (/\.wbproj\.json$/i.test(f.name) || /\.json$/i.test(f.name)); }
  window.addEventListener('drop', function (e) {
    if (!hasFiles(e)) return; var was = e.defaultPrevented; e.preventDefault();
    if (was || !$('modal').hidden) return;
    var pj = [].filter.call(e.dataTransfer.files || [], isProjFile); if (pj.length) openProjFile(pj[0]);   /* 專案檔拖到畫面任何地方都直接開啟 */
  });
  (function () {
    var m = $('modal'), isProj = function () { return !m.hidden && $('modal-box').classList.contains('proj-box'); };
    m.addEventListener('dragover', function (e) { if (isProj() && hasFiles(e)) { e.preventDefault(); $('modal-box').classList.add('drop-on'); } });
    m.addEventListener('dragleave', function (e) { if (e.target === m || !m.contains(e.relatedTarget)) $('modal-box').classList.remove('drop-on'); });
    m.addEventListener('drop', function (e) {
      $('modal-box').classList.remove('drop-on');
      if (!isProj() || !hasFiles(e)) return; e.preventDefault();
      var fs = [].slice.call(e.dataTransfer.files || []); if (!fs.length) return;
      if (fs.length > 1) toast('一次只能開一個專案檔，先開第一個「' + fs[0].name + '」');
      openProjFile(fs[0]);
    });
  })();
  function openProjFile(f) {
    if (!f) return;
    if (f.size > 120 * 1024 * 1024) return toast('檔案太大了（超過 120 MB），打不開');
    var fr = new FileReader();
    fr.onload = function () {
      var d; try { d = JSON.parse(fr.result); } catch (e) { return toast('「' + f.name + '」不是專案檔（讀不出來）'); }
      confirmBox('要開啟「' + (d.name || f.name) + '」嗎？目前的畫板頁面會被取代（' + ((d.pages || []).length) + ' 頁）。', '開啟', function () { if (loadProject(d)) { closeModal(); toast('📂 已開啟專案'); } });
    };
    fr.readAsText(f);
  }

  /* ---------- 加入 / QR / 開新教室 ---------- */
  function joinUrl() { var base = location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, ''); return base + 'play.html' + (WBNet.LOCAL ? '?local=1' : ''); }
  function copy(t) { if (navigator.clipboard) navigator.clipboard.writeText(t).catch(function () {}); else { var a = el('textarea'); a.value = t; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); } catch (e) {} a.remove(); } }
  $('b-join').onclick = function () {
    modal(function (box) {
      box.classList.add('join-box');
      var q = qrcode(0, 'M'); q.addData(joinUrl()); q.make();
      box.appendChild(el('div', 'qr', q.createSvgTag({ cellSize: 6, margin: 1, scalable: true })));
      var r = el('div', 'join-r');
      r.appendChild(el('div', 'lbl', '① 掃 QR code 或打開連結'));
      var u = btn('url', '<span>' + joinUrl() + '</span><em>📋 點一下複製連結</em>', function () { copy(joinUrl()); u.querySelector('em').textContent = '✅ 已複製，可以貼給學生了'; });
      r.appendChild(u);
      r.appendChild(el('div', 'lbl', '② 輸入教室代碼'));
      r.appendChild(el('div', 'big-code', S.code));
      r.appendChild(el('div', 'lbl', '③ 輸入自己的學號（只能打數字，最多 6 位）'));
      var rb = el('div', 'modal-btns');
      rb.appendChild(btn('btn', '關閉', closeModal));
      rb.appendChild(btn('btn danger', '⏹ 結束課程', function () { $('b-end').click(); })).title = '結束這堂課：請所有學生離開教室';
      r.appendChild(rb);
      box.appendChild(r);
    });
  };
  function newClassroom() {
    S = fresh(false); tv = { kind: 'page' }; V.hist = {}; save(); connect(); renderAll();
    setTimeout(function () { $('b-join').click(); }, 200);
  }
  $('b-end').onclick = function () {
    var n = Object.keys(S.students).length;
    modal(function (box) {
      box.appendChild(el('h3', '', '🚪 結束上課'));
      box.appendChild(el('p', '', (n ? '教室裡的 ' + n + ' 位學生都會被請出教室，' : '') + '畫板會清空，下次上課是新的教室和新的代碼。' + (hasContent() ? '<br><b>畫板內容要留著的話，請先按「💾 先存專案檔」。</b>' : '')));
      var row = el('div', 'modal-btns');
      row.appendChild(btn('btn', '取消', closeModal));
      if (hasContent()) row.appendChild(btn('btn', '💾 先存專案檔', saveProjectFile));
      row.appendChild(btn('btn danger', '🚪 結束上課', function () {
        closeModal(); net && net.send({ t: 'closed' }, '*');
        setTimeout(function () {
          S = fresh(false); tv = { kind: 'page' }; V.hist = {}; save(); connect(); renderAll();
          modal(function (b2) {
            b2.appendChild(el('h3', '', '🚪 已結束上課'));
            b2.appendChild(el('p', '', '學生都已離開。現在是新的教室（代碼 <b>' + S.code + '</b>）和空白畫板，可以直接開始下一堂課。'));
            var r2 = el('div', 'modal-btns'); r2.appendChild(btn('btn', '好', closeModal)); r2.appendChild(btn('btn primary', '顯示 QR code', function () { $('b-join').click(); })); b2.appendChild(r2);
          });
        }, 400);
      }));
      box.appendChild(row);
    });
  };
  $('b-full').onclick = function () {
    if (document.fullscreenElement) document.exitFullscreen && document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () { toast('這台裝置不支援全螢幕'); });
    else toast('這台裝置不支援全螢幕');
  };
  /* 全螢幕時把 Esc 留給畫板用（先關視窗、選單）；要退出請按「🗗 退出」或長按 Esc。只有 Chrome／Edge 支援，Safari／Firefox 還是會直接退出全螢幕 */
  var escLocked = false;
  document.addEventListener('fullscreenchange', function () {
    var fs = !!document.fullscreenElement;
    $('b-full').innerHTML = fs ? '🗗 退出' : '⛶ 全螢幕'; setTimeout(V.refit, 100);
    try {
      if (fs && navigator.keyboard && navigator.keyboard.lock) { navigator.keyboard.lock(['Escape']).then(function () { escLocked = true; toast('全螢幕：按 Esc 先關視窗和選單；要退出請按右上「🗗 退出」或長按 Esc'); }).catch(function () {}); }
      else if (!fs && escLocked && navigator.keyboard && navigator.keyboard.unlock) { navigator.keyboard.unlock(); escLocked = false; }
    } catch (e) {}
  });

  /* ---------- 對話框 ---------- */
  function modal(build) { closePop(); var m = $('modal'), b = $('modal-box'); b.className = 'modal-box'; b.innerHTML = ''; build(b); m.hidden = false; }
  function closeModal() { $('modal').hidden = true; }
  $('modal').onclick = function (e) { if (e.target.id === 'modal') closeModal(); };
  function confirmBox(msg, ok, fn) {
    modal(function (box) {
      box.appendChild(el('p', '', msg));
      var row = el('div', 'modal-btns');
      row.appendChild(btn('btn', '取消', closeModal));
      row.appendChild(btn('btn danger', ok, function () { closeModal(); fn(); }));
      box.appendChild(row);
    });
  }

  function renderAll() { renderMode(); showBoard(); renderRoster(); renderTask(); }
  function boot(saved) {
    if (saved) { try { S = JSON.parse(saved); } catch (e) { S = null; } }
    if (!S) { try { var old = JSON.parse(localStorage.getItem('wb-host-v1')); if (old && old.pages) S = old; } catch (e) {} }
    if (!S || !S.pages || !S.pages.length) S = fresh(false);
    if (typeof S.cast === 'string') S.cast = { src: S.cast, pen: true, to: null };
    if (S.workMins == null) S.workMins = 3; S.pagesOpen = false;   /* 每次打開都先收摺，滑鼠移到左邊才浮出，離開自動收 */ if (S.noteAll == null) S.noteAll = false;
    if (S.mode === 'work' && S.workEnd && Date.now() > S.workEnd) { S.mode = 'present'; S.workEnd = null; }
    V.setLocked(!!S.lock);
    var had = Object.keys(S.students).length || hasContent();
    if (!had) { S = fresh(false); connect(); renderAll(); save(); setTimeout(function () { $('b-join').click(); }, 300); return; }
    /* 每次打開都是新教室；要接續剛剛的才選「接續」 */
    renderAll(); $('h-code').textContent = '------';
    modal(function (box) {
      box.appendChild(el('h3', '', '🖍️ 要開始新的一堂課嗎？'));
      box.appendChild(el('p', '', '開新教室會有新的教室代碼和空白畫板。如果剛剛是不小心關掉或重新整理，可以選「接續剛剛的教室」（代碼 ' + S.code + '，學生和畫板都還在）。'));
      var row = el('div', 'modal-btns col');
      row.appendChild(btn('btn big primary', '🆕 開新教室（新代碼、空白畫板）', function () { closeModal(); newClassroom(); }));
      if (hasContent()) row.appendChild(btn('btn', '💾 先把剛剛的畫板存成專案檔', saveProjectFile));
      row.appendChild(btn('btn', '↩️ 接續剛剛的教室', function () { closeModal(); connect(); renderAll(); save(); }));
      box.appendChild(row);
    });
    $('modal').onclick = function (e) { if (e.target.id === 'modal' && net) closeModal(); };
  }
  /* ---------- 🗂 圖層：調整物件的上下關係 ---------- */
  var layerBox = null;
  function layerLabel(o) {
    var base = KIND[o.k] || '物件', txt = '';
    if (o.k === 'g') { var sn = { rect: '長方形', square: '正方形', circle: '圓形', ellipse: '橢圓', tri: '三角形', rtri: '直角三角形', trap: '梯形', para: '平行四邊形', rhom: '菱形', line: '直線', arrow: '箭頭', arc: '弧線箭頭', fbar: '分數條', fpie: '分數圓', angle: '角度', compass: '圓規', carc: '圓／弧', grid: '格子', poly: '多邊形', ruler: '直尺', protr: '量角器', sq45: '三角板 45°', sq30: '三角板 30°60°', numline: '數線', clock: '時鐘', zycell: '國字注音格' }[o.shape]; base = '🔷 ' + (sn || '圖形'); }
    if (o.txt) txt = String(o.txt).replace(/\s+/g, ' ').slice(0, 12);
    return base + (txt ? '：' + txt : '');
  }
  function layersDraw() {
    if (!layerBox) return;
    var ids = V.layerIds().slice().reverse(), list = layerBox.querySelector('.lay-list'); list.innerHTML = '';
    if (!ids.length) list.appendChild(el('p', 'empty', '這一頁還沒有物件。'));
    ids.forEach(function (id, i) {
      var o = V.find(id); if (!o) return;
      var r = el('div', 'lay-row' + (V.sel === id || (V.multi && V.multi.indexOf(id) >= 0) ? ' on' : '') + (o.hd ? ' hid' : ''));
      var nm = btn('lay-n', (i === 0 ? '▲頂 ' : i === ids.length - 1 ? '▼底 ' : '') + esc(layerLabel(o)), function () { tool.mode !== 'select' && setMode('select'); V.select(id); layersDraw(); }); r.appendChild(nm);
      [['⤒', 'front', '置頂'], ['↑', 'up', '上移一層'], ['↓', 'down', '下移一層'], ['⤓', 'back', '置底']].forEach(function (z) { var b = btn('btn sm', z[0], function () { V.reorder([id], z[1]); layersDraw(); }); b.title = z[2]; r.appendChild(b); });
      list.appendChild(r);
    });
  }
  function layersPanel() {
    if (layerBox) { layerBox.parentNode.removeChild(layerBox); layerBox = null; return; }
    layerBox = el('div', 'layer-panel');
    var hd = el('div', 'lay-h'); hd.appendChild(el('b', '', '🗂 圖層（上面的蓋住下面的）')); hd.appendChild(btn('btn sm', '✕', function () { layerBox.parentNode.removeChild(layerBox); layerBox = null; })); layerBox.appendChild(hd);
    layerBox.appendChild(el('p', 'hint', '點一列可以選取那個物件；⤒置頂 ↑上移 ↓下移 ⤓置底。筆跡永遠在物件的上面，影片永遠在最上層。'));
    layerBox.appendChild(el('div', 'lay-list')); document.body.appendChild(layerBox); layersDraw();
  }
  /* ---------- 🎲 課堂工具：點名、抽籤、分組抽籤、倒數計時、隱藏／揭曉 ---------- */
  function stuLabel(sid) { var n = ROSTER[sid]; return n ? n + '（' + sid + '）' : '學號 ' + sid; }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  var drawnPool = { stu: [], lot: [] };
  /* 抽的動畫：名字快速跳動，越跳越慢，最後停在結果 */
  function spin(names, result, show, done) {
    var n = 0, total = 22;
    (function step() {
      if (n >= total) { show(result, true); done && done(); return; }
      show(names[Math.floor(Math.random() * names.length)], false); n++;
      setTimeout(step, 40 + n * n * 0.45);
    })();
  }
  function drawModal(kind) {
    var isStu = kind === 'stu', title = isStu ? '🎯 隨機點名' : '🎟️ 抽籤';
    modal(function (box) {
      box.classList.add('draw-box');
      var hd = el('div', 'help-top'); hd.appendChild(el('h3', '', title)); hd.appendChild(btn('btn', '✕ 關閉', closeModal)); box.appendChild(hd);
      var optNo = true, optOnline = true, ta = null;
      if (!isStu) {
        var saved = ''; try { saved = localStorage.getItem('wb-lottery') || ''; } catch (e) {}
        var eb2 = btn('btn', '✏️ 編輯抽籤項目（按一下才會顯示）', function () { ta.hidden = !ta.hidden; hp.hidden = ta.hidden; eb2.textContent = ta.hidden ? '✏️ 編輯抽籤項目（按一下才會顯示）' : '🙈 收起項目（避免學生一直盯著看）'; });
        box.appendChild(eb2);
        var hp = el('p', 'hint', '一行一個項目（可以是名字、題號、小組…）：'); hp.hidden = true; box.appendChild(hp);
        ta = el('textarea', 'help-ta'); ta.style.height = '110px'; ta.value = saved; ta.placeholder = '例如：\n第1題\n第2題\n第3題'; ta.hidden = true; box.appendChild(ta);
        ta.oninput = function () { try { localStorage.setItem('wb-lottery', ta.value); } catch (e) {} drawnPool.lot = []; upd(); };
      }
      var opts = el('div', 'draw-opts');
      var c1 = el('label', '', '<input type="checkbox" checked> 抽過的不再抽'); c1.firstChild.onchange = function () { optNo = this.checked; if (!optNo) drawnPool[kind] = []; upd(); };
      opts.appendChild(c1);
      if (isStu) { var c2 = el('label', '', '<input type="checkbox" checked> 只抽目前在線的學生'); c2.firstChild.onchange = function () { optOnline = this.checked; upd(); }; opts.appendChild(c2); }
      box.appendChild(opts);
      var big = el('div', 'draw-big', '？'); box.appendChild(big);
      var info = el('div', 'hint draw-info'); box.appendChild(info);
      var row = el('div', 'modal-btns');
      var go = btn('btn primary draw-go', '🎲 抽！', function () {
        var pool = poolNow(); if (!pool.length) return;
        go.disabled = true; big.classList.remove('win');
        var r = pool[Math.floor(Math.random() * pool.length)];
        spin(pool.map(lab), r, function (v, fin) { big.textContent = fin ? lab(v) : v; big.classList.toggle('win', !!fin); }, function () {
          if (optNo) drawnPool[kind].push(r); go.disabled = false; upd();
        });
      });
      row.appendChild(go);
      row.appendChild(btn('btn', '🔄 重新開始（全部可再抽）', function () { drawnPool[kind] = []; big.textContent = '？'; big.classList.remove('win'); upd(); }));
      box.appendChild(row);
      function lab(v) { return isStu ? stuLabel(v) : v; }
      function all() {
        if (isStu) { var u = {}; Object.keys(S.students).forEach(function (s) { u[s] = 1; }); if (!optOnline) Object.keys(ROSTER).forEach(function (s) { u[s] = 1; }); return Object.keys(u).filter(function (s) { return !optOnline || online[s]; }).sort(); }
        return ta.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
      }
      function poolNow() { var d = drawnPool[kind]; return all().filter(function (v) { return !optNo || d.indexOf(v) < 0; }); }
      function upd() {
        var a = all(), p = poolNow();
        info.textContent = !a.length ? (isStu ? '目前沒有學生（還沒有人加入，或取消「只抽在線」）' : '請先按上面的「編輯抽籤項目」輸入要抽的項目') : p.length ? '還有 ' + p.length + ' / ' + a.length + ' 個可以抽' + (drawnPool[kind].length ? '；已抽過：' + drawnPool[kind].map(lab).join('、') : '') : '都抽完了！按「重新開始」可以再抽';
        go.disabled = !p.length;
      }
      upd();
    });
  }
  function groupDrawModal() {
    modal(function (box) {
      box.classList.add('draw-box');
      var hd = el('div', 'help-top'); hd.appendChild(el('h3', '', '👥 分組抽籤')); hd.appendChild(btn('btn', '✕ 關閉', closeModal)); box.appendChild(hd);
      var mode = 'n', num = 4, onlyOn = true, res = null;
      var r1 = el('div', 'draw-opts');
      var sel = el('select', 'wide-in'); sel.style.width = 'auto'; sel.innerHTML = '<option value="n">分成幾組</option><option value="m">每組幾人</option>'; sel.onchange = function () { mode = sel.value; };
      var inp = el('input', 'wide-in'); inp.type = 'number'; inp.min = 1; inp.max = 30; inp.value = num; inp.style.width = '80px'; inp.oninput = function () { num = Math.max(1, Math.min(30, +inp.value || 1)); };
      r1.appendChild(sel); r1.appendChild(inp);
      var c2 = el('label', '', '<input type="checkbox" checked> 只分目前在線的學生'); c2.firstChild.onchange = function () { onlyOn = this.checked; }; r1.appendChild(c2);
      box.appendChild(r1);
      var out = el('div', 'draw-groups'); box.appendChild(out);
      var msg = el('div', 'hint'); box.appendChild(msg);
      var row = el('div', 'modal-btns');
      var apply = btn('btn primary', '✅ 套用成分組（真的分到各組）', function () {
        if (!res) return;
        customGroups().forEach(function (g) { delete S.groups[g]; });
        res.forEach(function (list) { var g = newGroup(); if (g) moveTo(list, g); });
        closeModal(); toast('✅ 已分好 ' + res.length + ' 組，可在「👥 學生」看到');
      });
      apply.disabled = true;
      row.appendChild(btn('btn', '🎲 抽籤分組', function () {
        var ids = shuffle(Object.keys(S.students).filter(function (s) { return !onlyOn || online[s]; }));
        if (!ids.length) { msg.textContent = '沒有可以分組的學生。'; return; }
        var k = mode === 'n' ? Math.min(num, ids.length) : Math.max(1, Math.ceil(ids.length / num));
        res = []; for (var i = 0; i < k; i++) res.push([]);
        ids.forEach(function (s, i) { res[i % k].push(s); });
        res.forEach(function (l) { l.sort(); });
        out.innerHTML = ''; res.forEach(function (l, i) { out.appendChild(el('div', 'draw-g', '<b>第 ' + (i + 1) + ' 組</b>（' + l.length + ' 人）<br>' + l.map(stuLabel).join('、'))); });
        msg.textContent = '這只是抽籤結果；按「套用成分組」才會真的分組（會取代目前自訂的分組）。'; apply.disabled = false;
      }));
      row.appendChild(apply); box.appendChild(row);
    });
  }
  /* 倒數計時器：老師畫面和學生畫面都會顯示 */
  var CD = null, cdBox = null;
  function cdLeft() { return !CD ? 0 : CD.paused ? CD.left : Math.max(0, CD.end - Date.now()); }
  function cdMsg() { return CD ? { t: 'cd', total: CD.total, left: cdLeft(), paused: !!CD.paused } : { t: 'cd', off: 1 }; }
  function cdSend(sid) { if (net) net.send(cdMsg(), sid || '*'); }
  var beepT = null;
  function stopBeep() { clearInterval(beepT); beepT = null; }
  function beep(n) {
    stopBeep();
    var k = 0;
    function one() {
      try {
        var AC = window.AudioContext || window.webkitAudioContext, c = new AC(), o = c.createOscillator(), g = c.createGain();
        o.frequency.value = k % 2 ? 660 : 880; o.connect(g); g.connect(c.destination);
        g.gain.setValueAtTime(0.3, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.3);
        o.start(); o.stop(c.currentTime + 0.32); setTimeout(function () { try { c.close(); } catch (e) {} }, 600);
      } catch (e) {}
      if (++k >= (n || 15)) stopBeep();
    }
    one(); beepT = setInterval(one, 400);
  }
  function cdFmt(ms) { var s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  var cdPos = null, cdScale = 1;
  function cdPlace() {
    if (!cdBox) return;
    if (!cdPos) { cdPos = { x: Math.max(0, (window.innerWidth - cdBox.offsetWidth * cdScale) / 2), y: 64 }; }
    cdBox.style.left = cdPos.x + 'px'; cdBox.style.top = cdPos.y + 'px'; cdBox.style.transform = 'scale(' + cdScale + ')';
  }
  function cdAdd(sec) {
    if (!CD) return; var ms = sec * 1000, l = cdLeft();
    stopBeep();
    if (CD.paused) CD.left = l + ms; else CD.end = Date.now() + l + ms;
    CD.total = Math.max(CD.total, l + ms); CD.fired = false; cdSend(); cdDraw();
  }
  function cdDraw() {
    if (!CD) { if (cdBox) { cdBox.remove(); cdBox = null; } return; }
    if (!cdBox) {
      cdBox = el('div', 'cd-host'); document.body.appendChild(cdBox);
      cdBox.innerHTML = '<div class="cd-r1"><span class="cd-t" title="按住可以拖動位置"></span><button class="cd-b" data-a="p" title="暫停／繼續">⏸</button><button class="cd-b" data-a="r" title="重來">↺</button><button class="cd-b" data-a="x" title="關掉計時器">✕</button></div><div class="cd-r2"><small>幫學生加：</small>' + [5, 10, 15, 20, 25, 30].map(function (s) { return '<button class="cd-b cd-add" data-add="' + s + '">＋' + s + '</button>'; }).join('') + '<small>秒</small></div><div class="cd-rs" title="按住拖曳可以縮放大小">◢</div>';
      cdBox.oncontextmenu = function (e) { e.preventDefault(); e.stopPropagation(); };
      cdBox.onclick = function (e) {
        var ad = e.target.dataset && e.target.dataset.add; if (ad) return cdAdd(+ad);
        var a = e.target.dataset && e.target.dataset.a; if (!a) return;
        stopBeep();
        if (a === 'x') { CD = null; cdSend(); cdDraw(); return; }
        if (a === 'r') { cdStart(CD.total); return; }
        if (CD.paused) { CD.paused = false; CD.end = Date.now() + CD.left; } else { CD.left = cdLeft(); CD.paused = true; }
        cdSend(); cdDraw();
      };
      cdBox.addEventListener('pointerdown', function (e) {
        var rs = e.target.classList.contains('cd-rs');
        if (e.target.closest('.cd-b')) return;
        e.preventDefault();
        var sx = e.clientX, sy = e.clientY, p0 = { x: cdPos.x, y: cdPos.y }, s0 = cdScale, w0 = cdBox.offsetWidth;
        function mv(ev) {
          if (rs) { cdScale = Math.max(0.5, Math.min(3, s0 + (ev.clientX - sx) / w0)); }
          else { cdPos = { x: Math.max(0, Math.min(window.innerWidth - 60, p0.x + ev.clientX - sx)), y: Math.max(0, Math.min(window.innerHeight - 40, p0.y + ev.clientY - sy)) }; }
          cdPlace();
        }
        function up() { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); }
        document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
      });
      cdPlace();
    }
    var l = cdLeft();
    cdBox.querySelector('.cd-t').textContent = (l <= 0 ? '⏰ 時間到！' : '⏱ ' + cdFmt(l));
    cdBox.querySelector('[data-a="p"]').textContent = CD.paused ? '▶' : '⏸';
    if (l <= 0 && !CD.nd) { CD.nd = 1; toast('⏰ 倒數計時時間到了', false, true, true); }
    cdBox.classList.toggle('hurry', l > 0 && l <= 10000); cdBox.classList.toggle('done', l <= 0);
  }
  function cdStart(ms) { CD = { total: ms, left: ms, end: Date.now() + ms, paused: false, fired: false }; cdSend(); cdDraw(); }
  setInterval(function () { if (!CD) return; if (!CD.paused && !CD.fired && cdLeft() <= 0) { CD.fired = true; beep(15); } cdDraw(); }, 250);
  function timerModal() {
    modal(function (box) {
      var hd = el('div', 'help-top'); hd.appendChild(el('h3', '', '⏱️ 倒數計時')); hd.appendChild(btn('btn', '✕ 關閉', closeModal)); box.appendChild(hd);
      box.appendChild(el('p', 'hint', '計時器會出現在畫面上方，學生的畫面也會同步顯示；時間到會連續響約 6 秒；計時器可以拖動位置、拖右下角 ◢ 縮放，也可以按「＋5…＋30」幫學生加秒數。'));
      var r = el('div', 'proj-acts');
      [1, 2, 3, 5, 10, 15, 20].forEach(function (m) { r.appendChild(btn('btn', m + ' 分鐘', function () { closeModal(); cdStart(m * 60000); })); });
      box.appendChild(r);
      var c = el('div', 'draw-opts'); c.innerHTML = '自訂：<input class="wide-in cd-m" type="number" min="0" max="180" value="0" style="width:80px"> 分 <input class="wide-in cd-s" type="number" min="0" max="59" value="30" style="width:80px"> 秒';
      c.appendChild(btn('btn primary', '▶ 開始', function () { var ms = ((+c.querySelector('.cd-m').value || 0) * 60 + (+c.querySelector('.cd-s').value || 0)) * 1000; if (ms <= 0) return toast('請輸入大於 0 的時間'); closeModal(); cdStart(ms); }));
      box.appendChild(c);
    });
  }
  /* 隱藏／揭曉：隱藏的物件學生看不到，老師這邊會半透明加虛線框 */
  function hiddenCount() { return V.objs.filter(function (o) { return o.hd; }).length; }
  function revealAll() {
    var list = V.objs.filter(function (o) { return o.hd; }); if (!list.length) return toast('這一頁沒有隱藏的物件');
    V.setMulti(list.map(function (o) { return o.id; })); V.groupOp('hide', false); V.setMulti(null); toast('👁 已揭曉 ' + list.length + ' 個物件，學生看得到了');
  }
  function classPanel(anchor) {
    openPop(anchor, function (p) {
      p.appendChild(el('div', 'pop-h', '🎲 課堂工具'));
      function mi(h, fn) { p.appendChild(btn('mi', h, function () { closePop(); fn(); })); }
      p.appendChild(el('div', 'pop-l tag t1', '🎯 點名・抽籤・分組'));
      mi('🎯 隨機點名', function () { drawModal('stu'); });
      mi('🎟️ 抽籤（自己輸入名單）', function () { drawModal('lot'); });
      mi('👥 分組抽籤', groupDrawModal);
      p.appendChild(el('div', 'pop-l tag t2', '⏱️ 計時・投票・看作業'));
      mi('⏱️ 倒數計時' + (CD ? '（進行中）' : ''), timerModal);
      mi('📊 投票／選擇題' + (POLL ? '（進行中）' : ''), function () { if (POLL) { pollDraw(); toast('投票進行中，看畫面左下角；要出新題請先按「✕ 關閉投票」'); } else pollModal(); });
      mi('👀 作業一覽（看每個人的畫板）', overviewModal);
      p.appendChild(el('div', 'pop-l tag t3', '🙈 隱藏與揭曉'));
      p.appendChild(el('div', 'pop-l', '先把答案或內容藏起來，要用時再給學生看'));
      mi('🙈 隱藏目前選取的物件', function () {
        var ids = V.multi && V.multi.length ? V.multi : V.sel ? [V.sel] : [];
        if (!ids.length) return toast('請先用「選取」點一個物件（或圈選多個），再按這個');
        if (!V.multi || !V.multi.length) V.setMulti(ids);
        V.groupOp('hide', true); toast('🙈 已隱藏，學生看不到；你這邊是半透明虛線框');
      });
      mi('👁 揭曉這一頁所有隱藏的物件（' + hiddenCount() + '）', revealAll);
    });
  }
  /* ---------- 學生名單（預先匯入，之後點名、分組都會顯示名字） ---------- */
  var ROSTER = {}; try { ROSTER = JSON.parse(localStorage.getItem('wb-roster') || '{}') || {}; } catch (e) { ROSTER = {}; }
  function saveRoster() { try { localStorage.setItem('wb-roster', JSON.stringify(ROSTER)); } catch (e) {} }
  function rosterModal() {
    modal(function (box) {
      var hd = el('div', 'help-top'); hd.appendChild(el('h3', '', '📋 匯入學生名單')); hd.appendChild(btn('btn', '✕ 關閉', closeModal)); box.appendChild(hd);
      box.appendChild(el('p', 'hint', '一行一位，格式是「學號 姓名」，中間用空白、逗號或 Tab 隔開（可以從 Excel 直接複製貼上兩欄）。例如：<br>101 王小明<br>102 李小華<br>匯入後，點名、抽籤、分組抽籤和學生名單都會顯示名字。名單會記在這台電腦，每堂課都在。'));
      var ta = el('textarea', 'help-ta'); ta.style.height = '220px';
      ta.value = Object.keys(ROSTER).sort(function (a, b) { return a - b; }).map(function (k) { return k + ' ' + ROSTER[k]; }).join('\n'); box.appendChild(ta);
      var msg = el('div', 'hint'); box.appendChild(msg);
      var row = el('div', 'modal-btns');
      row.appendChild(btn('btn primary', '💾 儲存名單', function () {
        var R = {}, bad = 0;
        ta.value.split('\n').forEach(function (ln) { ln = ln.trim(); if (!ln) return; var m = ln.match(/^(\d{1,6})[\s,，、.\t]+(.+)$/); if (m) R[m[1]] = m[2].trim(); else bad++; });
        ROSTER = R; saveRoster(); closeModal(); renderRoster(); toast('✅ 已儲存 ' + Object.keys(R).length + ' 位學生' + (bad ? '，有 ' + bad + ' 行格式不對沒有匯入' : ''));
      }));
      row.appendChild(btn('btn', '🗑 清除名單', function () { ROSTER = {}; saveRoster(); closeModal(); renderRoster(); toast('已清除名單'); }));
      box.appendChild(row);
    });
  }
  /* ---------- 即時投票／選擇題 ---------- */
  var POLL = null, pollBox = null;
  var LET = 'ABCDEF';
  function pollCounts() { var c = POLL.opts.map(function () { return 0; }); Object.keys(POLL.votes).forEach(function (s) { c[POLL.votes[s]]++; }); return c; }
  function pollMsg() {
    if (!POLL) return { t: 'poll', off: 1 };
    var m = { t: 'poll', id: POLL.id, q: POLL.q, opts: POLL.opts, open: POLL.open };
    if (POLL.show) m.res = { counts: pollCounts(), ans: POLL.ans };
    return m;
  }
  function pollTargets() { if (!POLL || !POLL.gids || !POLL.gids.length) return null; var o = []; POLL.gids.forEach(function (g) { o = o.concat(members(g)); }); return o; }
  function pollSend(sid) {
    if (!net) return;
    var to = pollTargets();
    if (!to) return net.send(pollMsg(), sid || '*');
    if (sid) { if (to.indexOf(sid) >= 0) net.send(pollMsg(), sid); return; }
    to.forEach(function (s) { net.send(pollMsg(), s); });
  }
  function pollVote(sid, d) {
    if (!POLL || !POLL.open || d.pid !== POLL.id) return;
    var tg = pollTargets(); if (tg && tg.indexOf(sid) < 0) return;
    var o = +d.o; if (!(o >= 0 && o < POLL.opts.length)) return;
    POLL.votes[sid] = o; pollDraw(); if (POLL.show) pollSend();
    var need = tg || Object.keys(online); if (!POLL.nd && need.length && need.every(function (s) { return POLL.votes[s] != null || !online[s]; })) { POLL.nd = 1; toast('🗳 全班都投票了（' + Object.keys(POLL.votes).length + ' 人）', false, true, true); }
  }
  function pollDraw() {
    if (!POLL) { if (pollBox) { pollBox.parentNode.removeChild(pollBox); pollBox = null; } return; }
    if (!pollBox) { pollBox = el('div', 'poll-host'); document.body.appendChild(pollBox); }
    var c = pollCounts(), tot = Object.keys(POLL.votes).length, mx = Math.max.apply(null, c.concat([1])), onl = Object.keys(S.students).filter(function (s) { return online[s] && (!pollTargets() || pollTargets().indexOf(s) >= 0); });
    var miss = onl.filter(function (s) { return POLL.votes[s] == null; });
    var h = '<div class="ph-q">📊 ' + esc(POLL.q || '投票') + '</div>';
    POLL.opts.forEach(function (t, i) {
      h += '<div class="ph-row' + (POLL.ans === i ? ' ok' : '') + '"><span class="ph-l">' + LET[i] + '</span><span class="ph-t">' + esc(t) + '</span><span class="ph-bar"><i style="width:' + Math.round(c[i] / mx * 100) + '%"></i></span><b>' + c[i] + '</b>' + (POLL.ans === i ? '<em>✓ 正確</em>' : '') + '</div>';
    });
    h += '<div class="ph-m">已答 ' + tot + ' 人・在線 ' + onl.length + ' 人' + (miss.length && miss.length <= 12 ? '・還沒答：' + miss.map(stuLabel).join('、') : '') + '</div>';
    h += '<div class="ph-b"><button data-a="o">' + (POLL.open ? '⏹ 結束作答' : '▶ 重新開放') + '</button><button data-a="s">' + (POLL.show ? '🙈 隱藏結果' : '📢 公布結果給學生') + '</button><button data-a="x">✕ 關閉投票</button></div>';
    pollBox.innerHTML = h;
    pollBox.onclick = function (e) {
      var a = e.target.dataset && e.target.dataset.a; if (!a) return;
      if (a === 'x') { POLL = null; pollSend(); pollDraw(); return; }
      if (a === 'o') POLL.open = !POLL.open; else POLL.show = !POLL.show;
      pollSend(); pollDraw();
    };
  }
  var QBANK = []; try { QBANK = JSON.parse(localStorage.getItem('wb-qbank') || '[]') || []; } catch (e) { QBANK = []; }
  var QREFRESH = null;
  function qSave() { try { localStorage.setItem('wb-qbank', JSON.stringify(QBANK)); } catch (e) {} }
  function csvParse(t) {
    var rows = [], r = [], f = '', q = false, i = 0;
    t = t.replace(/^\uFEFF/, '');
    for (; i < t.length; i++) {
      var c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === ',' || c === '\t') { r.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; r.push(f); f = ''; rows.push(r); r = []; }
      else f += c;
    }
    if (f || r.length) { r.push(f); rows.push(r); }
    return rows;
  }
  function qTemplate() {
    var rows = [['題號', '題型(選擇或是非)', '題目', '選項A', '選項B', '選項C', '選項D', '選項E', '選項F', '正確答案(寫A或B…；是非寫 是 或 非；可空白)'],
      [1, '選擇', '「春天來了」的「來」是哪一個字？', '來', '耒', '末', '未', '', '', 'A'],
      [2, '是非', '烏龜是哺乳類動物。', '', '', '', '', '', '', '非'],
      [3, '選擇', '下面哪個是注音符號？', 'ㄅ', 'A', '1', '甲', '', '', 'A']];
    var csv = '\uFEFF' + rows.map(function (r) { return r.map(function (x) { return '"' + String(x).replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = '題目範本.csv'; document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); URL.revokeObjectURL(a.href); }, 3000);
  }
  function qParse(text) {
    var rows = csvParse(text), out = [];
    rows.forEach(function (r, idx) {
      if (!r || r.length < 3) return; var no = (r[0] || '').trim(), q = (r[2] || '').trim();
      if (idx === 0 && /題/.test(no) && !/^\d+$/.test(no)) return;
      if (!q && !no) return;
      var tf = /是非|TF|tf/.test(r[1] || ''), opts = [], ans = -1, a = (r[9] || '').trim();
      if (tf) { opts = ['⭕', '❌']; if (/^(是|O|o|⭕|對|T|true)$/.test(a)) ans = 0; else if (/^(非|X|x|❌|錯|F|false)$/.test(a)) ans = 1; }
      else {
        for (var i = 3; i <= 8; i++) opts.push((r[i] || '').trim());
        var n = opts.length; while (n > 2 && !opts[n - 1]) n--; opts = opts.slice(0, n);
        var li = 'ABCDEF'.indexOf(a.toUpperCase().charAt(0)); if (a && li >= 0 && li < opts.length) ans = li;
      }
      out.push({ no: no || String(out.length + 1), q: q, opts: opts, ans: ans });
    });
    return out;
  }
  (function () {
    var f = document.createElement('input'); f.type = 'file'; f.id = 'q-in'; f.accept = '.csv,.txt,text/csv'; f.hidden = true; document.body.appendChild(f);
    f.onchange = function () {
      var file = f.files && f.files[0]; if (!file) return;
      var rd = new FileReader(); rd.onload = function () {
        var items = qParse(String(rd.result || ''));
        if (!items.length) return toast('讀不到題目，請用「下載題目範本」的格式編輯後再上傳');
        QBANK = items; qSave(); toast('✅ 已上傳 ' + items.length + ' 題'); if (QREFRESH) QREFRESH();
      }; rd.readAsText(file, 'utf-8');
    };
  })();
  function pollModal() {
    modal(function (box) {
      var hd = el('div', 'help-top'); hd.appendChild(el('h3', '', '📊 投票／選擇題')); hd.appendChild(btn('btn', '✕ 關閉', closeModal)); box.appendChild(hd);
      box.appendChild(el('p', 'hint', '學生的畫面會跳出作答按鈕，你這邊即時看到每個選項有幾人選、還有誰沒答。題目可以空白（口頭出題時用）。'));
      /* 對象：全班或指定小組／學生 */
      var tgt = [], tbox = el('div', 'q-tgt');
      (function () {
        var gs = liveGroups(), all = btn('btn sm primary', '👥 全班', function () { tgt = []; draw(); });
        function draw() {
          tbox.innerHTML = ''; tbox.appendChild(el('b', '', '出題對象：'));
          all.className = 'btn sm' + (tgt.length ? '' : ' primary'); tbox.appendChild(all);
          gs.forEach(function (g) { var on = tgt.indexOf(g) >= 0; tbox.appendChild(btn('btn sm' + (on ? ' primary' : ''), (on ? '✓ ' : '') + groupLabel(g), function () { if (on) tgt.splice(tgt.indexOf(g), 1); else tgt.push(g); draw(); })); });
          if (!gs.length) tbox.appendChild(el('span', 'hint', '（還沒有學生加入，現在只能選全班）'));
        }
        draw();
      })();
      box.appendChild(tbox);
      function startPoll(qq, opts, ans) {
        POLL = { id: WB.uid(), q: qq, opts: opts, votes: {}, open: true, show: false, ans: ans, gids: tgt.slice() };
        closeModal(); pollSend(); pollDraw();
        toast(tgt.length ? '📊 已送給選取的 ' + tgt.length + ' 個對象' : '📊 已送給全班');
      }
      /* 題庫：下載範本、上傳題目檔、選第幾題（清單只顯示題號和題目，不顯示選項和答案） */
      var qb = el('div', 'q-bank'); box.appendChild(qb);
      function bankDraw() {
        qb.innerHTML = ''; var top = el('div', 'draw-opts'); top.appendChild(el('b', '', '📚 題庫'));
        top.appendChild(btn('btn sm', '⬇ 下載題目範本', qTemplate));
        top.appendChild(btn('btn sm primary', '⬆ 上傳題目檔', function () { var f = $('q-in'); f.value = ''; f.click(); }));
        if (QBANK.length) top.appendChild(btn('btn sm', '🗑 清空題庫', function () { QBANK = []; qSave(); bankDraw(); }));
        qb.appendChild(top);
        if (!QBANK.length) { qb.appendChild(el('p', 'hint', '還沒有題庫。按「下載題目範本」用 Excel 編輯（一次可以放很多題），存好後按「上傳題目檔」，再從清單選第幾題出給學生。'));  return; }
        qb.appendChild(el('p', 'hint', '共 ' + QBANK.length + ' 題；清單只顯示題號和題目，選項與答案不會出現，點「出這題」就送給上面選的對象。'));
        var ls = el('div', 'q-list');
        QBANK.forEach(function (it, i) {
          var r = el('div', 'q-row'); r.appendChild(el('span', 'q-no', '第 ' + it.no + ' 題')); r.appendChild(el('span', 'q-q', it.q || '（口頭出題）'));
          r.appendChild(btn('btn sm primary', '出這題', function () { startPoll(it.q, it.opts.slice(), it.ans); })); ls.appendChild(r);
        });
        qb.appendChild(ls);
      }
      bankDraw(); QREFRESH = bankDraw;
      box.appendChild(el('p', 'hint', '— 或者現場手動出一題 —'));
      var q = el('input', 'wide-in'); q.placeholder = '題目（可以空白）'; box.appendChild(q);
      var n = 4, tf = false, ans = -1, listEl = el('div', 'poll-opts'); box.appendChild(listEl);
      var texts = [];
      function build() {
        listEl.innerHTML = '';
        var top = el('div', 'draw-opts');
        [['選擇題', false], ['是非題（⭕ ❌）', true]].forEach(function (z) { top.appendChild(btn('btn sm' + (tf === z[1] ? ' primary' : ''), z[0], function () { tf = z[1]; ans = -1; build(); })); });
        if (!tf) { top.appendChild(el('span', '', '選項數：')); [2, 3, 4, 5, 6].forEach(function (k) { top.appendChild(btn('btn sm' + (n === k ? ' primary' : ''), String(k), function () { n = k; if (ans >= n) ans = -1; build(); })); }); }
        listEl.appendChild(top);
        var cnt = tf ? 2 : n;
        for (var i = 0; i < cnt; i++) (function (i) {
          var r = el('div', 'draw-opts'); r.appendChild(el('b', '', tf ? (i ? '❌' : '⭕') : LET[i] + '.'));
          if (!tf) { var t = el('input', 'wide-in'); t.placeholder = '選項 ' + LET[i] + '（可以空白，只用字母）'; t.value = texts[i] || ''; t.oninput = function () { texts[i] = t.value; }; t.style.flex = '1'; r.appendChild(t); }
          r.appendChild(btn('btn sm' + (ans === i ? ' primary' : ''), ans === i ? '✓ 正確答案' : '設為正確答案', function () { ans = ans === i ? -1 : i; build(); }));
          listEl.appendChild(r);
        })(i);
        listEl.appendChild(el('p', 'hint', '正確答案可以不設；設了也要等你按「公布結果」學生才看得到。'));
      }
      build();
      var row = el('div', 'modal-btns');
      row.appendChild(btn('btn primary', '▶ 開始投票', function () {
        var cnt = tf ? 2 : n, opts = [];
        for (var i = 0; i < cnt; i++) opts.push(tf ? (i ? '❌' : '⭕') : (texts[i] || '').trim());
        startPoll(q.value.trim(), opts, ans);
      }));
      box.appendChild(row);
    });
  }
  /* ---------- 作業一覽：每個人／組的畫板縮圖，點一下進去看 ---------- */
  function groupLabel(gid) { var g = S.groups[gid]; if (g && g.custom) return gname(gid) + '（' + members(gid).length + ' 人）'; var m = members(gid)[0]; return m ? stuLabel(m) : gname(gid); }
  function overviewModal() {
    modal(function (box) {
      box.classList.add('ov-box');
      var hd = el('div', 'help-top'); hd.appendChild(el('h3', '', '👀 作業一覽')); hd.appendChild(btn('btn', '✕ 關閉', closeModal)); box.appendChild(hd);
      var gs = liveGroups();
      if (!gs.length) { box.appendChild(el('p', 'empty', '還沒有學生加入。')); return; }
      box.appendChild(el('p', 'hint', '點縮圖就會進到那個人（組）的畫板，可以直接和他們一起寫；進去後上方有 ◀ ▶ 可以逐一翻看。要有指派畫板（「📋 任務」）才看得到內容。'));
      var picks = [], cmpBtn = btn('btn primary', '🆚 並排比較選取的（0）', function () { compareModal(picks.slice()); }); cmpBtn.disabled = true; box.appendChild(cmpBtn);
      var grid = el('div', 'ov-grid'); box.appendChild(grid);
      gs.forEach(function (gid) {
        var g = S.groups[gid], card = el('button', 'ov-card'), cv = document.createElement('canvas'); cv.width = 320; cv.height = 180;
        var objs = g.cur ? objsOf('G:' + gid) : null, info = '';
        if (objs) {
          WB.render(cv.getContext('2d'), objs, 320 / 1600, '#fff', true);
          var mine = objs.filter(function (o) { return o.by !== 'T'; }).length;
          info = mine ? '✏️ 已寫（' + mine + '）' : '⚪ 還沒動筆';
        } else { var x = cv.getContext('2d'); x.fillStyle = '#eef1f7'; x.fillRect(0, 0, 320, 180); x.fillStyle = '#9aa3b8'; x.font = '20px sans-serif'; x.textAlign = 'center'; x.fillText('未指派畫板', 160, 95); info = '⏳ 未指派'; }
        card.appendChild(cv);
        var on = members(gid).some(function (s) { return online[s]; });
        card.appendChild(el('div', 'ov-l', '<span class="dot ' + (on ? 'online' : 'offline') + '"></span> ' + esc(groupLabel(gid)) + ' <small>' + info + '</small>'));
        var pk = el('label', 'ov-pick'); pk.innerHTML = '<input type="checkbox"> 比較'; pk.onclick = function (e) { e.stopPropagation(); }; pk.firstChild.onchange = function () { if (this.checked) picks.push(gid); else picks.splice(picks.indexOf(gid), 1); cmpBtn.disabled = picks.length < 2 || picks.length > 6; cmpBtn.textContent = '🆚 並排比較選取的（' + picks.length + '）'; }; card.appendChild(pk);
        card.onclick = function () { if (!g.cur) return toast('這位（組）還沒有指派畫板，先到「📋 任務」指派頁面'); tv = { kind: 'group', gid: gid }; closeModal(); showBoard(); };
        grid.appendChild(card);
      });
    });
  }
  function stepGroup(d) {
    var gs = liveGroups().filter(function (g) { return S.groups[g].cur; }); if (!gs.length) return;
    var i = gs.indexOf(tv.gid); i = (i + d + gs.length) % gs.length; tv = { kind: 'group', gid: gs[i] }; showBoard();
  }
  /* ---------- 匯入 PDF／多張圖片：每一頁變成一頁畫板（可以直接在上面寫） ---------- */
  function loadPdfJs() {
    return new Promise(function (ok, bad) {
      if (window.pdfjsLib) return ok(window.pdfjsLib);
      var s = document.createElement('script'); s.src = 'vendor/pdfjs/pdf.min.js';
      s.onload = function () { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js'; ok(window.pdfjsLib); };
      s.onerror = function () { bad(new Error('pdf.js 載入失敗')); }; document.head.appendChild(s);
    });
  }
  function canvasJpeg(cv) {
    var q = 0.88, d = cv.toDataURL('image/jpeg', q);
    while (d.length > 450000 && q > 0.4) { q -= 0.1; d = cv.toDataURL('image/jpeg', q); }
    return d;
  }
  function pageObjFromCanvas(cv) {
    var id = 'im' + WB.uid(), d = canvasJpeg(cv); WB.setImg(id, d); idbPut('i', id, d);
    var f = Math.min(WB.W / cv.width, WB.H / cv.height), ww = Math.round(cv.width * f), hh = Math.round(cv.height * f);
    return { id: WB.uid(), k: 'i', by: 'T', x: Math.round((WB.W - ww) / 2), y: Math.round((WB.H - hh) / 2), w: ww, h: hh, r: 0, fx: false, src: id, lk: true };
  }
  function readImageCanvas(file) {
    return new Promise(function (ok, bad) {
      var fr = new FileReader();
      fr.onload = function () {
        var im = new Image();
        im.onload = function () {
          var k = Math.min(1, 1600 / Math.max(im.width, im.height)), cv = document.createElement('canvas'); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
          var cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(im, 0, 0, cv.width, cv.height); ok(cv);
        };
        im.onerror = function () { bad(new Error('圖片讀不出來')); }; im.src = fr.result;
      };
      fr.onerror = function () { bad(new Error('讀檔失敗')); }; fr.readAsDataURL(file);
    });
  }
  function importPages(files) {
    files = [].slice.call(files); if (!files.length) return;
    var made = [], MAXP = 40;
    function stop(e) { toast('匯入沒有完成：' + (e && e.message ? e.message : '請換一個檔案再試')); }
    function finish() {
      if (!made.length) return;
      var after = S.cur; made.forEach(function (o) { after = newPage(after, [o]).id; });
      S.cur = made.length ? S.pages[pageIdx(after) - made.length + 1].id : S.cur; save(); refreshAll(); showBoard();
      toast('✅ 已匯入 ' + made.length + ' 頁，放在目前這頁的後面（圖片已鎖定，要移動請在物件上按右鍵解鎖）');
    }
    var chain = Promise.resolve();
    files.forEach(function (f) {
      chain = chain.then(function () {
        if (made.length >= MAXP) return;
        if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) {
          toast('正在讀取 PDF…');
          return loadPdfJs().then(function (lib) { return f.arrayBuffer().then(function (buf) { return lib.getDocument({ data: buf }).promise; }); }).then(function (doc) {
            var n = Math.min(doc.numPages, MAXP - made.length), p = Promise.resolve();
            if (doc.numPages > n) toast('PDF 有 ' + doc.numPages + ' 頁，一次最多匯入 ' + MAXP + ' 頁，先匯入前 ' + n + ' 頁');
            for (var i = 1; i <= n; i++) (function (i) {
              p = p.then(function () { return doc.getPage(i); }).then(function (pg) {
                var vp0 = pg.getViewport({ scale: 1 }), sc = 1600 / Math.max(vp0.width, vp0.height), vp = pg.getViewport({ scale: sc });
                var cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
                var cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
                toast('正在轉換 PDF 第 ' + i + ' / ' + n + ' 頁…');
                return pg.render({ canvasContext: cx, viewport: vp }).promise.then(function () { made.push(pageObjFromCanvas(cv)); });
              });
            })(i);
            return p;
          });
        }
        if (/^image\//.test(f.type)) return readImageCanvas(f).then(function (cv) { made.push(pageObjFromCanvas(cv)); });
        toast('「' + f.name + '」不是 PDF 或圖片，已略過（簡報請先另存成 PDF）');
      });
    });
    chain.then(finish, function (e) { stop(e); finish(); });
  }
  /* ---------- 並排比較幾位學生的畫板 ---------- */
  var cmpTimer = null;
  function compareModal(gids) {
    modal(function (box) {
      box.classList.add('cmp-box');
      var hd = el('div', 'help-top'); hd.appendChild(el('h3', '', '🆚 並排比較（' + gids.length + ' 個）')); hd.appendChild(btn('btn', '✕ 關閉', function () { clearInterval(cmpTimer); closeModal(); })); box.appendChild(hd);
      box.appendChild(el('p', 'hint', '畫面會隨學生書寫自動更新。要進去看或一起寫，請先關閉，再到「作業一覽」點那一個。'));
      var grid = el('div', 'cmp-grid cols' + (gids.length <= 2 ? gids.length : gids.length <= 4 ? 2 : 3)); box.appendChild(grid);
      var cvs = gids.map(function (gid) { var c = el('div', 'cmp-cell'), cv = document.createElement('canvas'); cv.width = 800; cv.height = 450; c.appendChild(cv); c.appendChild(el('div', 'ov-l', esc(groupLabel(gid)))); grid.appendChild(c); return cv; });
      function draw() {
        if ($('modal').hidden || !$('modal-box').classList.contains('cmp-box')) { clearInterval(cmpTimer); return; }
        gids.forEach(function (gid, i) { var g = S.groups[gid], objs = g && g.cur ? objsOf('G:' + gid) : null, cx = cvs[i].getContext('2d'); if (objs) WB.render(cx, objs, 800 / 1600, '#fff', true); else { cx.fillStyle = '#eef1f7'; cx.fillRect(0, 0, 800, 450); } });
      }
      draw(); clearInterval(cmpTimer); cmpTimer = setInterval(draw, 1500);
    });
  }
  /* ---------- ❓ 如何使用（給使用者／給AI） ---------- */
  var UI = {}; try { UI = JSON.parse(localStorage.getItem('wb-ui') || '{}') || {}; } catch (e) { UI = {}; }
  function applyUI() { document.body.classList.toggle('dark', !!UI.dark); document.body.classList.toggle('ui-big', UI.size === 'big'); document.body.classList.toggle('ui-xl', UI.size === 'xl'); setTimeout(function () { V.refit && V.refit(); }, 50); }
  function saveUI() { try { localStorage.setItem('wb-ui', JSON.stringify(UI)); } catch (e) {} applyUI(); if (typeof savePrefs === 'function' && fbUser) savePrefs(); }
  applyUI();
  var HELP_SAMPLE = {
    app: 'class-whiteboard', v: 1, name: '範本：三上國語第一課',
    pages: [
      { id: 'p1', bg: '', objs: [
        { id: 'a1', k: 't', by: 'T', x: 200, y: 280, w: 1200, h: 140, r: 0, fx: false, txt: '第一課　春天來了', v: false, fs: 80, c: '#111111' },
        { id: 'a2', k: 't', by: 'T', x: 200, y: 450, w: 1200, h: 80, r: 0, fx: false, txt: '今天我們要學：生字、造詞、朗讀', v: false, fs: 40, c: '#555555' }
      ] },
      { id: 'p2', bg: 'dots', objs: [
        { id: 'b1', k: 't', by: 'T', x: 80, y: 40, w: 900, h: 90, r: 0, fx: false, txt: '一、生字教學', v: false, fs: 56, c: '#d9480f' },
        { id: 'b2', k: 'g', by: 'T', shape: 'rect', x: 100, y: 180, w: 520, h: 300, r: 0, fx: false, sc: '#1971c2', sw: 4, fill: true, fc: '#d0ebff', op: 1, txt: '春', tc: '#111111', fs: 160 },
        { id: 'b3', k: 'n', by: 'T', x: 700, y: 180, w: 340, h: 300, r: 0, fx: false, c: '#fff3a6', txt: '想一想：春天有哪些東西？', fs: 32 }
      ] }
    ],
    imgs: {}
  };
  var HELP_PROMPT = [
    '你要幫我建立或修改「Andice的共用畫板」的專案檔（一個 JSON 檔，副檔名 .wbproj.json）。我會用畫板的「💾 專案 → 📂 開啟專案檔」直接打開它來上課，所以請只輸出一份「完整、合法、可以直接存檔」的 JSON，放在一個程式碼區塊裡，前後不要加多餘的說明（有想提醒的事請寫在區塊外的一兩句話）。',
    '',
    '【整體結構】',
    '{ "app":"class-whiteboard", "v":1, "name":"專案名稱", "pages":[ {"id":"p1","bg":"","objs":[ …物件… ]}, … ], "imgs":{} }',
    '- app 必須是 "class-whiteboard"，pages 至少一頁。',
    '- 每頁：id（本專案內不重複的短字串）、bg（背景："" 空白、"dots" 格點、"grid" 格線（可寫成 "grid:20"／"dots:60" 指定格子間距，預設 40；第三段 1～6 是濃淡，例如 "grid:40:5"，預設 3）、"tian" 田字格、"zy" 國字注音格、"paper" 作文稿紙、"ruled" 橫線）、objs（物件陣列，越後面的越在上層）。',
    '- 畫布固定 1600 × 900（左上角是 0,0，x 向右、y 向下）。物件請放在這個範圍內，四周留 40～80 的邊。',
    '',
    '【物件通用欄位】id（全專案不重複）、k（種類）、by 固定寫 "T"、x、y、w、h（位置與大小）、r（旋轉角度，通常 0）、fx（左右翻轉，通常 false）。可選 lk:true 鎖定（學生與老師都不能誤拖）、ls:true 只鎖大小和樣式（還能移動）、cs:true 拖拉複製（固定在原地，拖出來的是新的一個）；可選 hd:true 先隱藏（學生看不到，老師按揭曉才會出現，適合放答案）。',
    '',
    '【物件種類 k】',
    '1. 文字 k:"t"：txt（文字，\\n 換行）、v（true 為直式文字）、fs（字級，18～120，標題 56～80、內文 32～44）、c（文字顏色，如 "#111111"）。可選 bd（外框顏色）與 bw（外框粗細）。w、h 要夠大：高度約 ≥ 字級 ×1.4 ×行數。',
    '   文字框可選 rt（每一行一個陣列，每一小段 {t:"字", b:1 粗體, u:1 底線, c:"#字色", h:"#底色"}），txt 仍要是全部文字接起來。直式（上下排）分數：一小段寫 {t:"5/8", fr:1} 或帶分數 {t:"2又1/3", fr:1}，txt 裡同樣寫 5/8；唸讀會自動唸成「八分之五」。有分數的行建議 lh:1.9，高度要多留。',
    '2. 便利貼 k:"n"：c 只能是這六色之一 "#fff3a6"黃 "#ffd6e5"粉 "#cfe8ff"藍 "#d4f5d0"綠 "#e6d9ff"紫 "#ffe0c2"橙；txt、fs（14～80）。常用大小 w:220～340,h:220～300。',
    '3. 圖形 k:"g"：shape 可為 rect、square、circle、ellipse、tri、rtri、trap、para、rhom、line、arrow、grid、poly，以及教具 ruler（直尺，n=公分數，預設 15）、fbar（分數條，d 分母、n 分子、lb 標示 f/%/d/deg/h）、fpie（分數圓扇形，同上，ar:true，r 為旋轉角）、angle（角度，a1/a2 兩邊方向度數，ar:true）、compass（圓規，ar:true，r 為筆尖方向）、carc（圓／弧，a0 起始角、as 掃過角度，360 為整圓）、b10（數字方塊：u 為 1／10／100／1000，自訂長方體 u:0；d3 是否立體；a／b／c 為長、高、寬幾小格（平面 c:0）；w＝(a＋0.42c)×小格，h＝(b＋0.32c)×小格；ar:true，fill:true，fc 顏色）、lcube（連結方塊，a:1,b:1,c:1，ar:true，fc 顏色）、ncard（數位卡片，v 數字 1～9999，h 約 64，ar:true，顏色依大小自動）、tframe（數位框架，cols 每排格數、rows 排數，w＝cols×格寬，h＝rows×格寬，fc 底色、sc 框線色）、ctr（計數圓片，ar:true，fc 顏色，直徑約格寬的 0.76 倍，放在格子正中間）、pvt（位值板，cols 欄數 2～5，由左到右是 10^(cols-1)…1，lo:0，w 約 cols×190、h 約 236，fc／sc 框的顏色預設 \"#6f42c1\"）、pvd（位值板圓點，ar:true，v 為 1／10／100…（還沒放進位值板可省略），ng:true 為負數粉色、否則正數藍色，直徑約 40，放在位值板對應欄位的白色格子裡）、pvc（展開數字卡，v 數字 0～9999，ex:true 為展開成一張疊一張）、protr（量角器）、numline（數線，nmin／nmax／st 為起點、終點、每格；nh:true 只顯示刻度不顯示數字；lf:"f" 分數／"m" 帶分數；sub 小刻度份數；ae:"right"／"none" 箭頭；hid 被蓋住的數值陣列；pts:[{v,t,ho,c}] 標點；jp:[{a,b,t,dn,c}] 跳躍箭頭）、clock（時鐘，ts 為從 0:00 起算的秒數 0-86399，或舊式 hh 時 0-11、mm 分 0-59；dm:"a" 指針／"d" 數位／"b" 兩種對照（h 約為 w 的 1.32 倍）；hs 顯示哪些指針如 "hms"；h24、dp 數位的 24 小時制與上午下午；ha 顯示兩針夾角；es 經過時間的開始秒數；on:"min"／"24" 外圈數字；tk:"hour"／"none" 刻度；nn 拿掉 1～12；dh 蓋住數位答案；ga/g0/gd/g5 刻度角度；只用指針時 w 與 h 要相同）、sq45／sq30（三角板，要加 ar:true、n:公分數）、zycell（國字注音格，rows 為格數，h＝格數×單格高，w＝單格高×1.35，ar:true，sc 固定 \"#2f9e44\"）；sc（線色）、sw（線粗，1～12）、fill（是否填色）、fc（填色）、op（透明度 0～1，通常 1）。poly 要加 n（邊數 3～12）；grid 要加 rows、cols；line／arrow 要加 dir（1 或 -1），可加 ang:true 在和別條線端點接起來的地方顯示夾角度數（angc 度數顏色）。圖形內可放字：txt、tc（字色）、fs。',
    '4. 影片 k:"v"：YouTube 用 yt（11 碼影片代號，例如網址 youtu.be/dQw4w9WgXcQ 的 dQw4w9WgXcQ）、st（起始秒數，預設 0）；Google 雲端硬碟影片改用 dr（檔案代號，網址 /file/d/ 後面那串）。建議 w:640,h:360。',
    '5. 圖片 k:"i"：src 是圖片代號，圖片本身的 data URL 要放在最上層 imgs 裡，例如 "imgs":{"im1":"data:image/jpeg;base64,…"}。你若拿不到圖片就不要放圖片物件，改用文字或圖形，並在區塊外提醒我之後自己用「➕插入 → 圖片」補上。',
    '6. 連結：用文字物件（k:"t"），txt 直接寫完整網址（https://…）即可，畫板會變成可以點的連結。',
    '',
    '【排版原則】每頁只放一個重點；標題在上方（y 約 40～120）；內容分區擺放，物件之間不要重疊；字要大，教室後排也看得到；顏色不超過 3～4 種，對比要清楚（淺底配深字）。',
    '',
    '【修改既有專案時】我會貼上現有的專案 JSON。請保留所有未提到的頁面與物件原封不動（含 id），只改我說的部分；新增物件的 id 不可與現有的重複；最後仍然輸出完整的 JSON。',
    '',
    '【完整範本（照這個格式寫）】',
    JSON.stringify(HELP_SAMPLE, null, 1),
    '',
    '現在請依我的需求製作：'
  ].join('\n');
  function downloadSample() {
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(HELP_SAMPLE, null, 1)], { type: 'application/json' }));
    a.download = '範本專案.wbproj.json'; document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); URL.revokeObjectURL(a.href); }, 3000);
  }
  function helpModal(tab) {
    modal(function (box) {
      box.classList.add('help-box');
      var h = el('div', 'help-top');
      h.appendChild(el('h3', '', '❓ 如何使用 Andice的共用畫板'));
      h.appendChild(btn('btn', '✕ 關閉', closeModal)); box.appendChild(h);
      var tabs = el('div', 'help-tabs'), body = el('div', 'help-body');
      var tU = btn('btn', '📖 基本功能介紹', function () { helpModal('u'); });
      var tA = btn('btn', '🤖 給AI的說明', function () { helpModal('a'); });
      var tS = btn('btn', '🎨 顯示設定', function () { helpModal('s'); });
      (tab === 'a' ? tA : tab === 's' ? tS : tU).classList.add('primary'); tabs.appendChild(tU); tabs.appendChild(tA); tabs.appendChild(tS);
      box.appendChild(tabs); box.appendChild(body);
      if (tab === 's') {
        body.appendChild(el('p', 'hint', '這些設定只影響<b>老師這台電腦／平板</b>，學生的畫面不會變。設定會記在這個瀏覽器。'));
        body.appendChild(el('div', 'pop-l tag t2', '🔠 字體大小（工具欄文字、選單、說明視窗）'));
        var r1 = el('div', 'proj-acts');
        [['', '標準'], ['big', '大'], ['xl', '特大']].forEach(function (z) { r1.appendChild(btn('btn' + ((UI.size || '') === z[0] ? ' primary' : ''), z[1], function () { UI.size = z[0]; saveUI(); helpModal('s'); })); });
        body.appendChild(r1);
        body.appendChild(el('div', 'pop-l tag t4', '🧰 工具欄順序（常用的放上面；「⇄」鍵固定在最上面）'));
        var ow = el('div', 'ord-wrap'); body.appendChild(ow); orderPanel(ow);
        body.appendChild(el('p', 'hint', '登入 Google（「💾 專案」→ 我的專案）後，順序和顯示設定會存在你的帳號，換電腦登入也會一樣。'));
        body.appendChild(el('div', 'pop-l tag t3', '🌙 顏色'));
        var r2 = el('div', 'proj-acts');
        [[false, '☀️ 淺色'], [true, '🌙 深色（工具欄、選單變暗；畫布維持白色，筆跡才看得清楚）']].forEach(function (z) { r2.appendChild(btn('btn' + (!!UI.dark === z[0] ? ' primary' : ''), z[1], function () { UI.dark = z[0]; saveUI(); helpModal('s'); })); });
        body.appendChild(r2);
        return;
      }
      if (tab === 'a') {
        body.appendChild(el('p', 'hint', '想請 AI（Claude、ChatGPT、Gemini 都可以）幫你做或改上課內容時：<b>① 按下面的「複製提示詞」→ ② 貼給 AI，再接著寫你要的課程內容 → ③ 把 AI 給你的 JSON 存成檔案（副檔名要是 .wbproj.json，或直接用「💾 專案」裡的開啟）→ ④ 用「💾 專案 → 📂 開啟專案檔」打開。</b>要請 AI 修改現有專案：先用「💾 存成專案檔」下載，把檔案內容一起貼給 AI。'));
        var r = el('div', 'proj-acts');
        r.appendChild(btn('btn primary', '📋 複製給AI的提示詞（含範本）', function () { copy(HELP_PROMPT); toast('✅ 已複製，貼給 AI 就可以了'); }));
        r.appendChild(btn('btn', '⬇ 下載範本專案檔', downloadSample));
        r.appendChild(btn('btn', '📂 直接開啟範本看效果', function () { confirmBox('開啟範本會取代目前畫板的所有頁面（建議先存成專案檔）。要開啟嗎？', '開啟範本', function () { loadProject(JSON.parse(JSON.stringify(HELP_SAMPLE))); toast('已開啟範本'); }); }));
        body.appendChild(r);
        body.appendChild(el('div', 'pop-l sec', '提示詞全文（給 AI 看的；可以先預覽）'));
        var ta = el('textarea', 'help-ta'); ta.readOnly = true; ta.value = HELP_PROMPT; ta.onclick = function () { ta.select(); }; body.appendChild(ta);
        return;
      }
      body.innerHTML = HELP_USER;
    });
  }
  var HELP_USER =
    '<h4>🚀 一堂課的流程</h4><ol><li>打開老師端，看到上方的 <b>教室代碼</b>；按它會出現 QR code 和加入網址。</li><li>學生用平板／手機掃 QR code，或到學生網址輸入「教室代碼 + 學號」就能加入（學號只能數字，同一個學號不能同時在兩台裝置登入）。</li><li>你在畫板上寫、貼圖、放影片，學生的畫面會<b>即時同步</b>。</li><li>下課按「🚪 結束上課」，學生會被請出教室，下次上課是新的教室代碼。<b>要留的內容請先存成專案檔</b>。</li></ol>' +
    '<h4>🔀 三種模式（上方中間的「模式：上課」，滑鼠移上去或點一下就能切換）</h4><ul><li><b>🧑‍🏫 上課模式</b>：你可以用所有工具，學生只能看（或依你開的權限寫）。</li><li><b>📽️ 簡報模式</b>：像 PPT 放映，只能翻頁（鍵盤 ← →、空白鍵，或畫面上的按鈕）、播放影片。</li><li><b>✏️ 作業模式</b>：學生在你指派的頁面上作答，有倒數計時，時間到會提醒。作業中有「暫停」（倒數先停住）和「結束」兩個鍵，暫停後只剩「繼續」，按了從剩下的時間接著倒數。</li></ul>' +
    '<h4>🛠️ 工具欄（畫面側邊，可按「⇄」換左右）</h4><p>每次打開工具，一開始選的是「選取」（要寫字畫線再按筆）。筆、橡皮擦、圖形、插入、課堂、動作：電腦上滑鼠移上去就會浮出選單，平板和手機按一下展開。每次打開工具，頁面欄一開始就是收起來的；頁面欄收起來時，滑鼠碰到左邊的「頁面」小標籤會暫時浮出（不會改變畫板大小），滑鼠離開 1 秒後自動收回；按 📌 可固定打開。</p><ul><li><b>筆</b>：原子筆、螢光筆、麥克筆、雷射筆（雷射筆 3 秒後消失，適合指重點）；黑／紅／藍三色快選，旁邊可選更多顏色與粗細。</li><li><b>橡皮擦</b>：展開後可選大小，裡面也有<b>清除筆劃</b>（只清手寫）；<b>全清除</b>（整頁清空，可用「上一步」救回）。</li><li><b>選取</b>：點物件可移動、縮放、旋轉；在空白處拖一圈可<b>圈選多個</b>（含筆劃），一起搬、縮放、複製、刪除。圈選的形狀有兩種：<b>不規則形</b>（自由畫一圈）和<b>矩形</b>（拉一個方框），在「選取」面板的「⬚ 圈選的形狀」切換；按住切換鍵（預設 Alt，Mac 是 ⌥ Option，可在同一個面板改）再拖，就暫時用另一種形狀圈選，放開後回到原本的。物件的中心點在圈裡就會被選到。按住 Shift（可在選取面板改鍵）再點，可一個一個加選。</li><li><b>圖形</b>：長方形、圓、三角、箭頭、格子、多邊形等，可填色、可在裡面打字。</li><li><b>📏 線段接起來、拉端點轉方向</b>：選取線段或箭頭後，兩端各有一個<b>黃色圓點</b>。拖其中一個端點，另一端會固定不動，所以可以像圓規一樣轉方向、改長短（方向在水平或垂直 3° 以內會自動吸正，延長出去一定沿著水平線、垂直線走；有格點／格線時端點貼在格點上）。把端點拖到<b>別條線的端點附近會自動吸住接起來</b>；整條線拖到別條線的端點附近也會吸住。接好之後，拉沒有接的那一端，就能繞著接點旋轉。<b>一起拖動接點</b>：按住 <b>Alt</b>（Mac 是 <b>⌥ Option</b>）再拖接點上的黃色圓點，所有接在這一點的線會一起動（每條線的另一端不動），可以同時改夾角和線段長度；不按的話，只會拖動選取的那一條，接點會分開。<b>夾角度數</b>：選取接起來的線（一條或圈選兩條都可以），按右鍵或「⋯」→「📐 顯示夾角度數」，接點上會畫出角的弧線和幾度（一律顯示整數度；90° 會畫成直角的小方框）；拉沒接的那一端轉動，度數會即時跟著變，而且會自動吸到整數度（接近 30°、45°、60°、90°、180° 這類 15° 的倍數（差 3° 以內）時會直接吸過去；這時端點不貼格點，長度在有格線時以半格為單位）；同一個選單可以改度數顏色，或再按一次隱藏。</li><li><b>➕插入</b>：便利貼、文字（橫／直式）、連結、YouTube 影片、<b>網頁動畫（.html 檔，例如 AI 做出來的動畫網頁；可以按「🎬 上傳網頁動畫」選檔案，也可以直接把 .html 檔從資料夾<b>拖到畫板上</b>（一次可以拖好幾個）；Google 雲端硬碟的分享網址不能用，因為雲端硬碟只會把網頁檔當文字顯示、也不讓別的網站讀檔，請先下載到電腦再拖進來；放上去就在框裡直接播放，學生畫面也會播；「⋯」選單有「🔄 從頭播放」、改成 16:9 或 4:3、「⛶ 放滿這一頁」、換一個網頁檔；檔案最大 15 MB，會跟著專案存起來；開著選單時點一下動畫，選單會自動關掉，滑鼠移到動畫上時，頁面欄、工具選單也會照時間自動收起來；Drive 本身不會播網頁檔，所以要放進畫板才看得到動畫）</b>、圖片（選檔或直接貼上；也能<b>匯入 PDF 或多張圖片，每一頁變成一頁畫板</b>，可以直接在上面寫，簡報請先另存成 PDF，一次最多 40 頁）、<b>教具</b>（直尺、量角器、兩種三角板、數線、時鐘、國字注音格；數線選取後，拖兩端的黃色圓點可增減左右的數字；時鐘和數線在物件右鍵選單可以調整時間和範圍）、背景（空白、格點、格線、田字格、國字注音格、作文稿紙、橫線）。</li><li><b>📐 格點／格線背景上量長度</b>：<b>格子間距</b>可以調：在「➕插入」的背景區選了格點或格線後，下面有「格子間距 －變密／＋變疏／回標準」（標準是 40），這一頁的數線會跟著一起放大縮小。開了格點或格線背景後，<b>數線</b>的原點和每一個刻度都會貼在格點（或格線交叉點）上，預設數線一小段＝1 格；搬動、拖兩端黃點加長縮短、或用右鍵改範圍都會維持對齊。在數線的「⋯」選單可以選<b>「數線一小段＝10 格、5 格、4 格、2 格、1 格、½ 格、⅕ 格、1/10 格」</b>（½ 格＝1 格裡有 2 小段，1/10 格＝1 格裡有 10 小段；選了會改這一頁的格子間距，數線本身大小不變）；拖數線角落放大縮小，一小段會變成 2 格、3 格…。同一個選單還有<b>「從哪個數字開始」</b>（打數字按套用或 Enter，小段數不變），以及<b>「顯示數字／只有刻度」</b>。選取數線時下方藍色標籤會寫「數線每一小段 = 幾格」或「1 格 = 數線幾小段」。<b>直線和箭頭</b>畫的時候兩端會貼在格點上，選取時藍色標籤顯示「📏 長 幾 格」（斜線會顯示約幾格，以及橫幾格、直幾格），點不同的線段就能比較哪一條比較長。</li><li><b>🕒 時鐘</b>：選取時鐘後，<b>直接拖指針尖端的黃點</b>就能撥時間，其他指針會跟著動（分針轉過 12 會自動進位或退位）。「⋯」選單的時－／時＋、分－5、分－1、分＋1、分＋5 都是真的加減時間，例如 3:00 按分－5 會變成 2:55，時針也會往回走。可以勾選要顯示哪些指針（時針、分針、紅色秒針；開了秒針會多出秒－1／秒＋1）。「顯示」可選一般時鐘、數位時鐘，或兩種對照（上面時鐘、下面數位）；數位可選 12／24 小時制，12 小時制可以加上「上午／下午」。<b>輸入時間</b>：在選單打 3:05、15:40 或「下午 2:30」按設定，指針和數位都會一起變。<b>刻度角度</b>：打開後鐘面外圈會標出角度，起點（紅色 0°，虛線）預設在 0 分（12 的位置），可以自己打第幾分的刻度，或按「起點＝分針」「起點＝時針」；可選往右數（順時針）或往左數（逆時針），每 5 小格（30°）或每 1 小格（6°）標一次。<b>🎲 隨機出題</b>：選整點、半點、5 分或 1 分的難度，時鐘會跳到隨機時間；有數位時鐘時答案會先用黃色方塊蓋住，選取時鐘後點方塊就翻開（點數字可以再蓋住）。<b>兩針夾角</b>：鐘面會塗出時針和分針之間 180° 以內的角並寫幾度（例如 3:00 是 90°、3:30 是 75°）。<b>⏱ 經過時間</b>：按「把現在設成開始時間」，再撥指針或按分＋5 等，鐘面會用灰色虛線標出開始的指針、塗出經過的範圍（60 分鐘內塗分針走過的綠色，超過就塗時針走過的黃色），並寫「經過幾小時幾分」。<b>外圈數字</b>：可加一圈分鐘數字（0、5、10…55）或 24 時制的 13～24。<b>進階鐘面</b>：可只留整點刻度、不要刻度，或拿掉 1～12 的數字，練習不靠數字讀鐘。</li><li><b>🍰 分數條・分數圓</b>：在「➕插入」的「🍰 分數」區，點分母（1、1/2…1/12）就放上去。<b>分數條</b>是一整條切成幾塊（每塊可以單獨拖），也可以按「🧱 整面分數牆」一次放 1～1/12 共 12 排，用來比較分數大小；分數條拖到別的分數條旁邊會自動吸住接齊（左右接或上下疊）。<b>分數圓</b>是一整個圓切成幾塊扇形，每一塊可以單獨拖出來、旋轉（轉到剛好一格的角度會吸住）；扇形拖到另一個同樣大小的分數圓附近，圓心會自動對齊，可以拼拼看 1/2＝2/4。疊在一起時點哪一塊就選到哪一塊。選「放一整組」或「只放一塊」；標示可以選分數、百分比、小數、角度°（分數圓用）或隱藏。放上去之後也可以在每一塊的「⋯」選單改標示，或「這一頁全部一起改」。<b>✂️ 切分</b>：選取一塊按「⋯」→「✂️ 切分、約分」，可以把這一塊平均切成 2、3、4、5、6、10 份，或自己打份數。分子能整除時分母不變（12/12 切 3 份＝每份 4/12），不能整除才擴分（1/2 切 2 份＝每份 1/4，12/12 切 5 份＝每份 12/60）；分母沒有固定上限，只有切到畫面上看不到時（分數圓每塊小於 1°、分數條每塊不到 4 點寬）才不能再切；分子大於 1 的（例如 3/4）可以「🔨 拆成 3 塊 1/4」，能約分的會出現「約分：2/4 ＝ 1/2」。<b>🧲 聚合</b>：圈選好幾塊按「⋯」→「🍰 分數條、分數圓」→「聚合成一塊」，會寫出加起來是多少：結果一律自動約成最簡分數（1/4＋1/4＝1/2，1/2＋1/4＝3/4）；分數條可以合到超過 1（例如 3/2，會變長）；分數圓要一樣大，合起來超過 1 時，剛好湊成一整圈的那幾塊會合成一個完整的圓（1/1），湊不進去的扇形留在原地（例如 1/2＋1/2＋1/3 → 一個 1/1 的圓＋原本的 1/3）。圈選很多塊時也能「每塊都切成 2／3／4 份」。<b>🟰 等值分數</b>：選取一塊按「⋯」→「🟰 等值分數」，可以直接改成前 8 個等值分數（例如 3/2 可以選 3/2（最簡）、6/4、9/6…24/16），這一塊大小不變，只是分子分母的寫法換掉（顏色會跟著分母變）；也可以在「自己打」只打分子或只打分母，另一個會自動算好（例如 3/2 打分母 10，分子自動變 15），打的數字不是倍數時會提示，按「套用」或 Enter 就改好。切分、聚合、約分、等值分數都能按上一步復原。</li><li><b>🔢 數位（數字方塊、連結方塊、展開數字卡）</b>：在「➕插入」的「🔢 數位」區。<b>平面方塊</b>有 1（一小格）、10（一條）、100（一片）；<b>立體方塊</b>有 1（一顆）、10（一條）、100（一片）、1000（一大塊）；顏色固定：1 橘、10 藍、100 綠、1000 紫。<b>拆開</b>：選取一塊按「⋯」→「🔨 拆成 10 個」（1000→10 片 100、100→10 條 10、10→10 個 1；平面的 100 也可以「直接拆成 100 個 1」），拆出來的會排在原來的位置，可以一個一個拖開。<b>合起來</b>：圈選很多塊後按「⋯」，「🔢 數位」區會寫合計是多少，同樣大小的有 10 個就出現「🧲 把 10 個合成 1 個」（10 個 1→1 條 10、10 條 10→1 片 100、立體 10 片 100→1 塊 1000；有 100 個 1 也可以直接合成 1 片 100）。拆開、合起來都可以按上一步復原。方塊拖到<b>同一種方塊</b>旁邊（左右或上下）會自動貼齊，選取時藍色標籤顯示這一塊是多少。<b>自訂長方體</b>：先打長×高×寬（各 1～10）再按放上去，選單可以再一格一格增減。<b>連結方塊</b>：點顏色放 1 個，或「一次放 10 個」排成一排；拖到別的連結方塊旁邊會接起來，圈選起來選單會數出共幾個。<b>展開數字卡</b>：打 0～9999 的數字放上去，各位數用和方塊一樣的顏色（千紫、百綠、十藍、個橘）；選單可以「合起來（555）」或「展開（500＋50＋5，一張疊一張）」，也可以「✂️ 拆成分開的卡」，圈選幾張卡再按「疊成一張」就把它們加起來。</li><li><b>🔢 數位卡片</b>：在「🔢 數位」區點 1～9、10、100、1,000，或自己打數字（最多 9999）按放上去；顏色：1～9 橘、10～99 藍、100～999 綠、1,000 以上紫。選取卡片按「⋯」→<b>「✂️ 切分」</b>：10 切成 10 張 1、100 切成 10 張 10、1,000 切成 10 張 100；2～9 切成一張張 1；其他超過 10 的（例如 16、250）先切成一張最大的整十／整百／整千和剩下的一張（16→10＋6、250→100＋150），再一張張往下切；100 以內也可以「一直切到全部是 1」；超過 10（1000 以內）還可以按「切成幾張 10」，例如 80 切成 8 張 10，85 切成 8 張 10 和 1 張 5。<b>聚合</b>：圈選好幾張卡片按「⋯」→「🧲 聚合成一張」，就變成一張加起來的數字。圈選好幾張卡片時也可以按「✂️ 全部切分」，每張一起往下切一層，切出來的卡片會排在圈選範圍下面，一欄 5 張，不會疊在一起；圈選好幾塊數字方塊時也有「🔨 全部拆開」。卡片拖到別的卡片旁邊會自動貼齊；切分、聚合都能按上一步復原。</li><li><b>▦ 數位框架＋圓片</b>：在「🔢 數位」區放 5 格、10 格或 20 格的框架，旁邊點顏色放計數圓片。圓片拖到框架上會<b>自動貼進最近的格子正中間</b>，不管圓片原本放多大或縮多小，進格子都會自動變成剛好的大小；搬動框架時，框裡的圓片跟著走。選取框架後<b>拉右邊、左邊、上面或下面中間的小圓點</b>可以增減格子數（格子大小不變）；<b>拉四個角</b>是整個框等比例放大縮小，裡面的圓片一起變大變小；藍色標籤顯示「已放幾個／共幾格」。框架的「⋯」選單：每排幾格、幾排的－＋，快速 5／10／20／100 格，選圓片顏色後按<b>「⚡ 一鍵填滿」</b>把空格都放滿，「🧹 清空圓片」，或打數字按「只放」（例如只放 7 個，會先清空再從第一格排起），講題目時圈出指定數量很方便。這些都可以按上一步復原。</li><li><b>🟪 位值板＋正負圓點（進位、借位）</b>：在「🔢 數位」區放位值板（百十個、十個、千百十個、萬千百十個），旁邊有<b>藍色圓點（正數）</b>和<b>粉色圓點（負數，圓點裡的數字前面有「-」，例如 -10）</b>。空白圓點拉進哪一欄，就變成那一欄的數（100、10 或 1）。<b>借位</b>：把一個 10 拉到「1」那一欄，會自動拆成 10 個 1（100 拉到「10」那欄拆成 10 個 10；隔兩欄拉也可以，例如 100 拉到「1」拆成 100 個 1）。<b>進位</b>：圈選 10 個 1 一起拉到「10」那一欄，會合成 1 個 10；不到 10 個就不能往上拉，圓點會彈回原位，畫面下方會提示還要湊幾個；拉了 13 個就合成 1 個 10，多的 3 個放回原位。單獨一個 10 拉到「100」那欄也會彈回去。每一欄上方的數字是這一欄有幾個（藍色算正、粉色算負），選取位值板時藍色標籤顯示「合起來 = 多少」。位值板的「⋯」選單可以改欄數、打數字自動放好圓點（例如 123＝1 個 100、2 個 10、3 個 1，可選正或負，「清空後放」或「加進去」）、「🧹 排整齊」、「🗑 清空圓點」、換框的顏色；圓點的選單可以改成正（藍）或負（粉）。搬動或拉角落縮放位值板時，裡面的圓點會跟著走；借位、進位都可以按上一步復原。</li><li><b>∠ 角度</b>（教具裡）：拖兩條邊尖端的黃點可以轉動，畫面會顯示幾度，接近 15° 的倍數會吸住；「⋯」選單可以直接設成 30°、45°、60°、90°…，也可以「藏起度數」讓學生用量角器量，或「底邊擺平」。有格點／格線時頂點會貼在格點上。</li><li><b>⟟ 圓規</b>（教具裡）：拖藍框中間＝搬針腳（有格點／格線時針腳會貼在格點上）；拖右邊黃點（筆尖）＝改半徑，有格點時筆尖也會貼在格點上，藍色標籤顯示「半徑幾格」；拖上方<b>綠色把手</b>轉圈＝真的畫出圓或弧（轉多少畫多少，最多一整圈）。「⋯」選單可以「直接畫一整圈」、改筆的顏色和粗細。畫出來的圓／弧是單獨的物件，可以移動、刪除，選單可以設定要不要顯示圓心。</li><li><b>📏 直尺長度</b>：直尺的「⋯」選單可以改成 10、15、20、30 公分；有格點／格線時可以按「1 公分＝1 格（對齊格子）」。</li><li><b>🎚️ 格線濃淡</b>：在「➕插入」的背景區選了格點或格線後，有「格線濃淡（格點濃淡）」可選最淡、淡、標準、濃、較濃、最濃（2026/12 起每一級都比原本深約兩倍），只改這一頁，學生畫面也會跟著變；「標準」就是原本的濃淡。</li><li><b>↔️ 數線進階功能</b>（選取數線按「⋯」）：<b>數字寫法</b>可選整數／小數、分數、帶分數（「分數」那一排可選每格 1/2 到 1/10，選了會自動用分數寫法；「🔢 數字顯示」區的「數字寫法」也可切換<b>小數＋分數對照</b>（數線上方寫小數、下方寫分數，方便對照）；選每格 0.5、0.1 則用小數寫法；換每格時數線的段數不變）；<b>小刻度</b>把每一小段再分成 2、4、5、10 份；<b>兩端箭頭</b>可選兩端、只有右端或不要；<b>🙈 蓋住數字</b>可以全部蓋住、隨機蓋 3 個、全部打開，而且數線選取後<b>點一下數字就蓋住、點黃色「?」方塊就翻開</b>（鎖定的數線也能直接點），適合讓學生猜；<b>📍 標點</b>打數字（可打 3、2.5、1/4、1 1/2）和名稱（例如 A）後按實心點或空心點，每一個點顏色不同；<b>↷ 跳躍箭頭</b>打「從幾開始、每次跳多少（往左跳打負數）、跳幾次」，按「加在上方」或「加在下方」，就會在數線上畫出一連串標好 +2、−1/2 的<b>弧線箭頭</b>。每一個弧線箭頭都是<b>單獨的物件</b>：可以拖著移動、拉角落伸縮（拉寬是改跨距，拉高是改拱的高度），有格點或格線背景時，出發點和箭頭尖都會貼在格點上；拉長拉短時上面的 +2 會跟著變成 +4、+6；之後改數線的「每格」（例如改成每格 10），屬於這條數線的弧線數字也會自動跟著變（+1 變 +10），選取時藍色標籤會寫「跨幾格」。弧線箭頭的「⋯」選單可以改往右／往左、拱在上方／下方、標示（自動、不顯示、自己打字），顏色和粗細跟一般圖形一樣改。「圖形」工具裡也有「⤻ 弧線箭頭」可以直接畫，從左往右拖就是往右的箭頭，從右往左拖就是往左。</li><li><b>簡報模式的翻頁列</b>也是同樣的小橫槓，碰到或點一下才彈出。</li><li><b>影片（YouTube）給學生</b>：預設學生只看到影片的封面圖，不能自己點播放；選取影片後在物件選單按「學生可以自己點開播放」就開放。<b>重要：</b>要控制學生在自己作業畫布上的影片能不能播放，請在<b>指派作業之前</b>就在自己的頁面設定好（指派時會連同設定複製給各組）；作業已經開始之後，每組有自己的一份畫板，要用「與該組共做」進入那位學生（那一組）的畫面，再在他的影片上開或關。在自己的老師畫布上開關，也會同步到已指派出去、同一頁上同一部影片的各組畫板；如果沒有反應，就進共做畫面直接改那一組。注意：同一頁第一次指派時才會複製頁面，之後才加進老師那頁的影片不會自動出現在已指派的組別畫板上。你自己按播放時，學生畫面都會跟著播放（不受這個開關影響）。</li><li><b>雲端存專案</b>：「💾 專案」→「我的專案」用 Google 登入後，專案和工具欄順序會存進<b>你自己 Google 雲端硬碟裡這個工具專用的隱藏資料夾</b>（不會出現在你的檔案清單，不佔用別人的空間）。登入連線大約每小時過期，過期時按「重新連線 Google 雲端」即可。</li><li><b>指派多頁</b>：各組的小方塊下方有「◀ 第 N 頁 ▶」，可以單獨讓那一組換頁或直接指定第幾頁。 在「📋 任務」勾選多頁時，下方可選兩種方式。<b>輪流分給各組</b>：每組只拿一頁（第 1 組第一頁、第 2 組第二頁…），適合各組做不同題目。<b>每組都拿到全部勾選頁</b>：每組都有這幾頁，可以勾選「學生可以自己換頁」讓學生用畫面下方的 ‹ › 自己換；不勾的話只有老師能換，用任務列的「◀ 上一頁／下一頁 ▶」一鍵讓（勾選的或全部的）組別一起換頁。各頁上寫的內容都會保留。</li><li><b>學生離開畫布提醒</b>：學生切到別的分頁或 app、鎖螢幕時，右上角會跳出「⚠ 學號 ○○ 離開畫布了」，學生名單也會標示；按「🔔 叫他回來」，學生回來時畫面上方會出現紅色提醒，並響鈴、震動約 3 秒；紅色文字會一直留著，直到學生自己點掉。注意：電腦上若是把別的視窗並排開著、畫布仍在畫面上，工具偵測不到。</li><li><b>快速選頁</b>：畫板最下方有一條微透明的小橫槓，滑鼠碰到或手指點一下就會彈出（離開 2 秒自動收摺，也可按 ⌄ 收起）；頁面欄標題的 🔲 可以看全部頁面的縮圖，點一張就跳過去；在裡面可以勾選多頁一起刪除，或按住 ⠿ 拖曳來移動頁面順序（選了多頁就一起移）。展開後有「‹ 頁碼 / 總頁數 ›」和「＋」：左右鍵翻頁、點頁碼輸入數字按 Enter 直接跳頁、「＋」在目前這頁後面立刻加一張空白頁。</li><li><b>結束課程</b>：在上方「🚪 教室入口」的視窗裡。</li><li><b>調整文字框大小</b>：選取文字框後，拖<b>四個角落</b>＝框和字一起等比例放大縮小；拖<b>上下左右邊中間的小圓點</b>＝只改框的大小、字不動（字太多會換行）。便利貼和圖形不受影響。直式文字沒有粗斜底線與字色的逐字設定。</li><li><b>選顏色</b>：所有選顏色的地方（筆、文字、邊框、圖形…）色塊後面有「調色盤」可以自選任何顏色；電腦版 Chrome／Edge 還有「💧吸色」，按了之後點畫面上甚至整個電腦螢幕任何一個地方，就會吸到那個顏色。iPad 和 Safari 沒有吸色，但調色盤可以用。</li><li><b>剪下／拷貝／貼上物件</b>：選取物件後按 Ctrl+C 拷貝或 Ctrl+X 剪下（Mac 按 ⌘），切到別頁按 Ctrl+V 就貼過去，所以可以把物件搬到另一頁；平板在物件選單按「📋 拷貝」「✂️ 剪下」，再到「➕插入 → 📋 貼上」。可以一次選很多個。</li><li><b>取消多選</b>：多選或全選之後，在選取範圍裡點一下空白處就取消多選（鎖定後也一樣）；點到其中一個物件，就只選那一個。拖曳則是整組一起移動（沒鎖定時）。</li><li><b>🔊 唸讀文字框</b>：工具欄的「唸讀」打開開關後，在「選取」狀態點文字框（便利貼、圖形裡的字也可以）就會把框裡全部文字唸出來；點兩下進入編輯後反白幾個字，只會唸反白的。畫面下方有暫停、繼續、重讀、停止和速度＋－，速度是同一個聲音變快變慢。預設用「Google 國語（臺灣）」，可以在唸讀選單改聲音；直式文字框請選「直向（由右到左）」。暫停後按繼續，會從暫停的地方接著唸（語音有回報唸到哪個字時是從那個字，沒有回報時是從目前那一小段的開頭）。每次重新整理網頁，唸讀開關會回到關閉。</li><li><b>全選</b>：按 Ctrl+A（Mac 按 ⌘+A）可以選取這一頁所有物件，再用「⋯」選單一起鎖定、複製、刪除。</li><li><b>📐 只鎖大小和樣式</b>：物件的「⋯」選單最上面的「🔒 鎖定」區（一般鎖定、只鎖大小和樣式、拖拉複製三種放在一起）按「📐 只鎖大小和樣式」，這個物件就只能移動，不能縮放、旋轉、改字或改樣式（左上角會有 📐 記號）；再按一次解除。圈選很多個時選單也能一次全部設定。</li><li><b>♾️ 拖拉複製</b>：同一個選單按「♾️ 設成拖拉複製」，這個物件就固定在原地（左上角有 ♾️ 記號），從它身上往外拖，會拖出一個一模一樣的新物件，可以一直拖、要幾個有幾個，每拖一個都能按上一步收回；拖出來的新物件是一般物件，可以自由修改。點一下它，再按 ♾️ 或「⋯」可以取消。手寫筆劃不能設成拖拉複製。</li><li><b>畫布物件</b>：展開後有<b>全部鎖定</b>（鎖住後不會誤拖物件；用全選後的「⋯」鎖定也算全部鎖定。全部鎖定時按鈕和畫布左上角都會出現小小的 🔒 提示）和<b>圖層</b>（選一個物件後按置頂、上移、下移、置底，或開圖層面板）；單一物件也可以在右鍵選單鎖定。</li><li><b>🎲 課堂</b>：<b>隨機點名</b>（從在線學生抽，抽過的不再抽）、<b>抽籤</b>（自己輸入名單，要按「編輯抽籤項目」才會顯示輸入框，避免學生盯著看）、<b>分組抽籤</b>（分成幾組或每組幾人，可一鍵套用成分組）、<b>倒數計時</b>（老師和學生畫面都會顯示；計時器可拖動、拖右下角縮放，有「＋5～＋30 秒」按鈕，時間到連續響約 6 秒）、<b>隱藏／揭曉</b>（把物件先藏起來學生看不到，要用時再揭曉；物件右鍵也有「🙈 先隱藏」）、<b>投票／選擇題</b>（學生畫面跳出作答按鈕，你即時看到每個選項幾人選、誰還沒答，可設正確答案再公布；也能<b>下載「題目範本」</b>用 Excel 編好一次上傳很多題，清單只顯示題號和題目，點「出這題」就送出，還可指定只出給某幾組或某幾位學生）、<b>作業一覽</b>（每位學生／每組畫板的縮圖，點進去可一起寫，上方 ◀ ▶ 逐一翻看；勾選「比較」可以把 2～6 位的畫板並排看）。</li><li><b>放大鏡</b>：按住快捷鍵＋滑鼠滾輪放大畫面，學生同步看到；快捷鍵可自訂，並會偵測有沒有被電腦系統佔用。放大後，<b>按住空白鍵（可改）再拖曳畫布</b>，上下左右都能移動；滑鼠中鍵拖曳也可以；平板用<b>兩根手指</b>拖曳。</li><li><b>動作 ▾</b>：<b>上一步</b>和<b>下一步</b>（復原與重做）。電腦上滑鼠移上去就會展開，平板和手機按一下展開；鍵盤 Ctrl／⌘+Z 是上一步，Ctrl／⌘+Y 是下一步。</li></ul>' +
    '<h4>⌨️ 按住按鍵的操作一覽（怕忘記就看這裡）</h4><ul><li><b>📐 一起拖動線段接點</b>：選取一條線，按住 <b>Alt</b>（Mac：<b>⌥ Option</b>）再拖接點上的黃色圓點，接在這一點的線全部一起動（各自的另一端不動），可以同時改夾角和長度；會自動保持水平／垂直、吸到整數度。不按 Alt 只會拖那一條，接點會分開。</li><li><b>⬚ 暫時換圈選形狀</b>：在空白處拖曳圈選時，按住 <b>Alt</b>（Mac：<b>⌥ Option</b>，可在「選取」面板改）就從不規則形換成矩形（或反過來），放開後回到原本的。</li><li><b>➕ 多選</b>：按住 <b>Shift</b>（可在「選取」面板改）再點物件，一個一個加進來或取消。</li><li><b>🔍 放大畫面</b>：按住放大鏡快捷鍵（預設 Ctrl，可在「放大鏡」改）再滾滑鼠滾輪；放大後按住 <b>空白鍵</b> 拖曳畫布可以移動。</li><li><b>↩️ 上一步／下一步</b>：Ctrl＋Z／Ctrl＋Y（Mac：⌘＋Z／⌘＋Y）。<b>全選</b>：Ctrl＋A（⌘＋A）。<b>拷貝／剪下／貼上</b>：Ctrl＋C／X／V（⌘＋C／X／V）。<b>刪除</b>：Delete 或 Backspace。</li><li><b>📄 換頁、切模式</b>：見下方「⌨️ 模式快捷鍵」。</li></ul><h4>🖱️ 小技巧</h4><ul><li>文字框、便利貼、圖形裡的文字，可以在物件右鍵選單用「文字對齊」選靠左、置中、靠右。點兩下進入編輯時，上方會出現小工具列：反白幾個字，可以只改這幾個字的<b>粗體、斜體、底線、字色、底色（螢光筆標記）、字型（如果調色盤關掉後文字工具條還留著，按 Esc 或點旁邊空白處就會結束編輯）</b>（顏色含自選顏色、吸色），同一行裡其他字不受影響；「整行」的 ⬅↔➡ 則是游標放在哪一行（或反白跨過幾行）就只調整那幾行；用右鍵選單的「文字對齊」則是整個框一起，會蓋掉逐行設定。注意是以「一整行」為單位，不能只改一行裡的幾個字。</li><li>在物件上<b>按右鍵</b>（平板長按）會有選單：複製、刪除、鎖定、旋轉、顏色等。工具欄的筆、橡皮擦、圖形、插入、畫布物件、課堂、唸讀等選單也都分成有顏色的大標題區塊（插入裡的分數、數位還有小標題，例如「🟧 數字方塊」「🔢 數位卡片」）。物件選單依功能分成幾個<b>有顏色的大標題區塊</b>，例如「⚙️ 基本設定」「🕒 時間設定」「✏️ 文字」「🎨 顏色」「↻ 旋轉與鏡像」「👩‍🎓 學生權限」「📋 複製、剪下、刪除」，時鐘、數線等教具還有自己的分類（例如數線的「↔️ 範圍與每格」「🔢 數字顯示」「📏 刻度、箭頭與格子」「🎓 教學互動」）。圈選多個物件時的選單也一樣分成「⚙️ 基本設定（群組、圖層、隱藏）」「📐 大小、旋轉、顏色」「👩‍🎓 學生權限」「📋 複製、剪下、刪除」；頁面縮圖的「⋯」選單分成「📽️ 顯示與同步」「📋 指派給學生」「📄 頁面管理」「🎨 背景與內容」「🗑️ 刪除」；畫布空白處按右鍵是「📋 貼上」。</li><li>連按兩下文字、便利貼、圖形可以直接編輯內容。</li><li>YouTube 影片框你按播放／暫停／拖時間，學生那邊會一起動。</li><li>左邊的頁面欄可以新增、複製、排序、刪除頁面，每頁可以換背景。</li></ul>' +
    '<h4>👥 學生與分組（上方「👥 學生名單」「📋 任務指派」）</h4><ul><li>「👥 學生」裡的「📋 匯入名單」可以貼上「學號 姓名」，之後點名、分組、學生名單都會顯示名字（名單記在這台電腦）。</li><li>學生名單可以分組（最多 30 人、30 組）、移出學生。</li><li>「任務指派」可以勾選要指派的頁面給各組，設定每組能不能寫、能不能貼便利貼，也能把某一位學生或某一組的畫面投到全班。</li></ul>' +
    '<h4>🔔 通知記錄</h4><p>必跳通知（會記錄、橘點閃，並在畫面上方留一張橘框提示卡，按 ✕ 才消失）有：Google 要求重新連線（卡上有重新連線按鈕）、教室連線中斷／恢復、自動存失敗、全班投票完成、倒數計時到、學號被重複使用。還包括：教室連線中斷／恢復、這台電腦無法自動儲存、Google 雲端快到期、倒數計時和作業時間到、全班投票完成。橘色閃爍光點只在「系統」通知（雲端、連線問題）和「學生狀態」（離開畫布、回來、斷線、進入教室、學號被重複使用、換裝置）出現；一般的畫、移動、改物件只記在「課程」記錄，不閃。「💾 專案」→ 下方「通知記錄」，分「系統」（存專案、雲端、連線問題）和「課程」（課堂操作、物件新增修改刪除）兩類，從這次登入開始記，重新登入會重記。儲存專案這類通知只記錄不跳出；有新通知時「專案」旁會有橘色閃爍光點，打開查看後消失。</p>'+
    '<h4>🔊 唸讀文字框</h4><ul><li><b>滑鼠移過去就出現喇叭</b>：唸讀<b>沒有打開</b>時（在「選取」狀態），滑鼠碰到文字框，就會出現藍色虛線框，🔊 剛好壓在文字框的左上角上（滑鼠從框裡直接移過去就點得到），不用先點框，直接點 🔊 就唸這一個框；滑鼠離開一下子就消失（平板沒有滑鼠，還是點框）。唸讀打開時直接點文字框任何地方就會唸，所以不會再出現這個喇叭。<b>箭頭不唸</b>：→、←、⇒ 這類箭頭不會唸成「向右的箭頭」，唸到箭頭的地方會停頓一下（跟逗號一樣）再往下唸（如果真的要唸，可以在「選項符號」設定裡把那個箭頭設成唸出）。</li><li>工具欄的「🔊 唸讀」打開後，點文字框（便利貼、圖形裡的字也可以，鎖定的也可以）會唸出框裡全部文字；點兩下進入編輯並反白幾個字，只會唸反白的。不想開功能時，在物件上<b>按右鍵 →「🔊 唸讀這個物件」</b>也能直接唸（鎖定的也可以）。更方便的是：<b>點選文字框，框的角落會出現一個藍色小喇叭 🔊</b>（鎖定的框在鎖頭旁邊），點一下就唸出整個框，再點一下停止，不用開右鍵選單，也不用先打開唸讀功能。</li><li>唸的時候下方有一條可以<b>拖動</b>的唸讀條（按住 ⠿ 或空白處拖到不擋字的地方）：上句、暫停／繼續、下句、重讀、停止，第二排可以選「從第幾句開始唸」，以及調速度（同一個聲音變快變慢）。暫停後按繼續，會從暫停的地方接著唸（聲音有回報位置時；沒有回報時從那一小段的開頭）。</li><li>唸讀面板裡：「唸出符號與 emoji」預設關閉（不唸 👍★ 這類符號），可以打開；<b>「🔧 讀音修正」</b>可以新增「這個詞→改唸成」的規則，多音字唸錯時用，例如 銀行→銀航，只改聲音，畫面上的字不變。有登入 Google 時，修正表會跟著帳號走。專案檔如果附了讀音修正，打開專案時會自動加進你的修正表，另存專案時也會一起帶走。</li><li><b>選項符號</b>（①②③、（1）、(1)、⑴、⒈、行首的 1. 等編號）預設<b>略過</b>（不唸），要唸題目選項時，在唸讀面板按「選項符號」改成「唸出」。<b>「🔣 編輯符號清單…」</b>可以把內建的符號群組單獨關掉，也可以自己新增符號並選擇略過或唸出。</li></ul>' +
    '<h4>🎬 影片（YouTube、雲端硬碟）</h4><ul><li>「插入 → 🎬 影片」貼上 YouTube 網址，或 Google 雲端硬碟影片的連結（檔案要設成「知道連結的人都能檢視」，學生才看得到）。直接把連結貼到畫布上也可以。</li><li>YouTube 影片：你播放、暫停，學生會同步。雲端硬碟影片：畫面上直接按播放，學生<b>不會</b>同步，要在影片的右鍵選單打開「學生可以自己點開播放」，學生自己按播放。雲端硬碟的影片剛上傳時可能要等一陣子才能播。</li></ul><h4>🎞 上傳影片檔（MP4 等）</h4><ul><li>「插入 → 🎞 上傳影片檔」，或<b>直接把影片檔拖到畫布上</b>（MP4、WebM、MOV，最大 150 MB）。放上畫布後點播放鍵就能播，可以移動、縮放。</li><li>會問你這支影片怎麼存：<b>存進專案</b>（30 MB 內，換電腦開專案影片也在，專案檔會變大）或<b>只存在這台電腦</b>（不放進專案檔，換電腦或清除瀏覽器資料後，影片框會顯示「找不到影片檔」，點一下重新選同一個檔案就好；檔案在雲端硬碟裡也可以選）。</li><li>影片<b>只在你的畫面播放</b>，不會傳給學生；學生的平板上看到影片的預覽圖。要讓學生自己看，請改用雲端硬碟連結或 YouTube。右鍵選單可以重新選擇影片檔。</li></ul><h4>🔄 學生沒看到畫面時</h4><ul><li>打開「👥 學生」名單，最上面有「🔄 強制同步」；頁面縮圖的「⋯」選單裡也有「強制同步給所有學生」。按下去會把畫面完整重送給每位在線的學生，約 3 秒後告訴你「都確認收到了」，或點名哪幾位沒有回應（多半是網路中斷或平板休眠，可再按一次，或請他重新整理）。</li><li>你換頁或指派後，系統會自動確認：約 2 秒後跳出「全班 N 位都收到畫面了」，或點名「還沒收到畫面」的學生（學生名單裡那幾位旁邊也會標 ⏳），並持續自動補送，收到了就會消掉。</li><li>平常換頁、指派時，學生漏收會自動在約 1 秒內補送。注意：「作業」模式時，學生看的是指派給他們的頁面，不是你按「顯示這一頁」的那頁。</li></ul><h4>🖌 複製格式（格式刷）</h4><ul><li><b>整個文字框</b>：在文字框上按右鍵 →「🖌 複製格式」，再點另一個文字框，就會把字型、字級、字色、粗斜體底線、底色、行距、對齊套過去，文字內容不變（Esc 取消）。也可以在另一個文字框的右鍵選單按「貼上格式到這個框」。</li><li><b>反白的一段字</b>：編輯文字時反白一段字，按工具條最下面的「🖌 複製格式」；再反白另一段字，按「🖌 貼上格式」。</li><li>預設只複製文字的樣子。勾選「連框線、底色」後，文字框的邊框、便利貼的顏色、圖形的線條與填色也會一起複製（只能複製給同一種物件，大小位置不會動）。</li></ul><h4>🔤 字型庫與換字型</h4><ul><li>「插入」面板或文字框右鍵選單裡的「🔤 字型庫」可以<b>上傳字型</b>（.ttf .otf .ttc .woff .woff2，沒有大小限制）、<b>📁 批次匯入</b>一整個資料夾（依關鍵字自動勾選，已在字型庫的會跳過；.ttc 會自動拆成裡面每個字型）、<b>匯出備份</b>（單一字型，或「全部匯出成 zip」）、🗑 刪除。字型顯示字型檔內建的中文名稱，每個字型都有範字。</li><li>登入 Google 後，字型會存進你自己的雲端硬碟，換電腦登入就有；雲端字型第一次使用時要下載（大檔會等一下），可以按「⬇ 全部下載到這台電腦」先抓好。沒登入時字型只存在這台電腦的瀏覽器。</li><li>換字型：整個框 → 文字框右鍵選單的「選字型 ▸」（跳出獨立小視窗，點一下套用）；只改幾個字 → 點兩下編輯、反白後按工具列的「選字型 ▾」。用到的字型會跟著專案存檔，也會傳給學生（學生第一次看到會等字型傳完）。</li><li>注音字型要看字型本身：有的打字後自動在字旁出注音，有的需要特殊輸入法。</li><li>字型庫裡按「⬇ 全部下載到這台電腦」會一個一個下載；雲端太忙被擋住的會自動等一下再試，最後會列出沒成功的字型和原因，可以按「只重新下載沒成功的」。</li></ul>' +
    '<h4>✍️ 文字框的行距、底色標記</h4><ul><li>文字框右鍵選單的「行距」可以窄一點、寬一點（預設 1.35 倍），整個框一起調。</li><li>點兩下編輯、反白文字後，工具列的「底色」那排可以替反白的字加上螢光筆底色（有 6 色和自選色），「✕ 去除底色」拿掉。</li></ul>' +
    '<h4>🎨 畫布底色</h4><p>「插入」面板的「畫布底色」可以選頁面底色（10 色或自選）。選好後會問你「只改這一頁」還是「全部頁面（含之後新增）」；選全部之後新增的頁面也會用同一個底色，直到你再改。</p>' +
    '<h4>🗂 我的專案分類</h4><p>「💾 專案」→「我的專案」可以按標題<b>收摺</b>整區或每一組。專案會依名稱自動分到國語、數學、社會技巧、溝通訓練、功能性動作訓練、生活管理、輔助科技運用、其他；每個專案右邊的 🏷 可以手動換類別，也能改回自動歸類。</p>' +
    '<h4>🖨️ 另存成 PDF 或圖片</h4><p>「💾 專案」→「📁 專案檔」下面有「🖨️ 另存成 PDF 或圖片」：先選「全部頁面」或「只有目前這一頁」，再按「📄 存成 PDF」或「🖼️ 存成圖片（PNG）」。PDF 是每一頁畫板一頁（橫式），可以列印或傳給家長、同事；圖片是每一頁一張 PNG，好幾頁時會打包成一個壓縮檔（.zip，點兩下就能打開）。背景的格點、格線、田字格、手寫筆劃、圖片、文字、圖形都會畫進去；影片和網頁動畫只會是一個黑框。存成 PDF 或圖片之後就不能再打開來修改，要改的話請另外存「💾 存成專案檔」。單一頁也可以在頁面的「⋯」選單按「💾 這一頁另存成圖片」。</p>' +
    '<h4>☁️ 自動儲存</h4><p>「我的專案」清單裡名稱太長、後面變成「…」的專案，滑鼠移到那一列就會馬上浮出完整名稱。專案存到「我的專案」之後，你每次修改，停手約 6 秒就會自動同步到雲端同一個專案，不用再按存。要另存新版本請按「另存成一份新的」。要保留舊版本，請先另存再修改。</p>'+
    '<h4>👥 學生與分組欄</h4><p>可以按 Esc 或右上 ✕ 收起；預設沒有操作 3 秒後也會自動收起（滑鼠在欄裡面、正在輸入、有勾選學生時不會收），不想要的話取消欄頭的「3 秒自動收起」。收起只是把欄位藏起來，分組、學生名單和勾選都不會變。</p>'+
    '<h4>⎋ Esc 鍵</h4><p>最後面還會收起左邊（或右邊）的頁面欄：什麼視窗都沒開時按 Esc，頁面欄就收起來，要再打開就按邊上的「▶ 頁面」。全螢幕時（Chrome、Edge）Esc 會先留給畫板關視窗，要退出全螢幕請按右上「🗗 退出」或長按 Esc；Safari、Firefox 因為瀏覽器規定，按 Esc 會直接退出全螢幕，建議改按視窗上的「✕」。任何跳出來的視窗、選單、任務一覽、圖層面板，都可以按 Esc 關掉，一次關一層；最後才會關掉畫面上方的提示卡。</p>'+
    '<h4>⌨️ 模式快捷鍵</h4><p>另外有「快速換頁」：預設按住 Shift 再按 ← 或 →，在上課和簡報模式就能上一頁／下一頁；修飾鍵（Shift、Alt／Option、Ctrl／Control、Win／Command）可多選，方向鍵也可改成 ↑↓ 或 PageUp／PageDown，Windows 和 Mac 都能自訂。預設：Windows 是 Alt＋1／2／3，Mac 是 ⌥＋1／2／3，分別切到上課／簡報／作業（兩個鍵）。可以在「模式」選單最下面的「設定模式快捷鍵」按「設定」後直接按下想用的組合（一到三個鍵都行，也可以單獨用 F1～F12），也可以關掉。</p>'+
    '<h4>👩‍🎓 讓學生拖動物件</h4><p>在物件（或圈選／群組）的右鍵選單按「學生可以拖動」：開了的物件，學生可以移動、縮放、旋轉，但不能改內容、不能刪除、不能解鎖。上課模式全班看同一個畫面，學生拖了全班都會看到；作業模式每組各自在自己的畫布上拖。想收回：再按一次就關；要一次全收，到工具欄「畫布物件」按「🛑 收回學生拖動權」，或按「全部鎖定」，學生馬上不能拖。簡報模式和作業模式按「鎖定這組操作」時學生也不能拖。</p>'+
    '<h4>🔗 群組</h4><p>用「選取」圈選（或按住 Shift 點選）多個物件，按右鍵或「⋯」→「🔗 組成群組」（快速鍵 Ctrl／⌘＋G）。群組裡點到任何一個，整組就會一起被選取，一起移動、縮放、旋轉、複製。要分開編輯時，再選到它們→「✂️ 解除群組」（Ctrl／⌘＋Shift＋G）。群組只存在於這一頁的畫布，學生看到的畫面不受影響。</p>'+
    '<h4>🖼️ 編輯圖片</h4><p>GIF 動圖放進畫布時先停住（左上角有 ▶），在「選取」狀態下點一下就開始一直循環播放（圖片選單可開關「學生可以自己點播放／暫停」，預設關），再點一下就暫停在當時那一格（再點會從頭播）；你按了，全班看到的一起動。學生開放後自己點動圖，只會影響他自己的畫面。超過 1.5 MB 會提醒同步較慢（上限 20 MB），可用「🗜 壓縮圖像」變小；動圖不能裁切、調色、去背，也可以從網站直接把圖片拖到畫布，網站不讓抓時請先「另存圖片」。在圖片上按右鍵（或選取後點兩下）→「圖片編輯」：<b>✂️ 裁切</b>（拖白框和四個角，按完成）、<b>⚫ 黑白</b>、亮度＋－、對比＋－、透明度、圓角（可變圓形）、框線顏色和粗細、<b>🪄 去背</b>（白底圖變透明），<b>🗜 壓縮圖像</b>（JPG 壓完還是 JPG、PNG 還是 PNG、GIF 還是 GIF，可調尺寸／品質／顏色數／跳格，GIF 壓縮需電腦版 Chrome 或 Edge），還有<b>↩️ 恢復原圖</b>隨時找回完整原圖。裁切和調整學生看到的也會一樣。</p>'+
    '<h4>🗂 圖層</h4><p>物件重疊時，在物件上按右鍵可以「置頂、上移、下移、置底」；按「選取」兩下打開選單，點「開啟圖層面板」，會列出這一頁所有物件由上到下的順序，每一列也能調整。筆跡永遠在物件的上面，影片永遠在最上層。</p><h4>🎨 顯示設定</h4><p>在這個視窗上方的「🎨 顯示設定」：字體可以調成標準／大／特大（工具欄文字、選單、說明視窗），也可以切換深色模式（只有老師的介面變暗，畫布維持白色），還能用 ▲▼ 調整工具欄按鈕的上下順序（登入 Google 後，順序會跟著帳號走）。這些只影響這台電腦，學生不受影響。工具欄放不下時，用滑鼠滾輪或手指上下滑就能找到下面的按鈕。</p><h4>💾 存檔與換電腦（上方「💾 專案」）</h4><ul><li><b>我的專案</b>：用 Google 帳號登入後存起來，在任何電腦登入都看得到、可再開啟。</li><li><b>📁 專案檔</b>：存成檔案（.wbproj.json）放在這台電腦，需要時再「開啟專案檔」。</li><li><b>🔑 用金鑰分享</b>：存到雲端得到一串金鑰，輸入金鑰就能在別台電腦或給同事開啟。</li><li>專案內容包含所有頁面、圖片、文字、圖形、便利貼、影片，<b>不含</b>學生名單和學生作答。</li></ul>' +
    '<h4>🤖 想請 AI 幫你做課程內容？</h4><p>切換到上面的「給AI的說明」分頁，複製提示詞貼給任何 AI，它就能幫你產出可以直接打開的專案檔。</p>';
  $('b-help').onclick = function () { helpModal('u'); };

  idbLoadImgs(function () { idbGet('s', 'S', boot); });
  window.__wb = { nameTip: nameTip, addHtmlFile: function (f) { addHtmlFile(f); }, refreshAll: refreshAll, ttsChunks: ttsChunks, TTS: TTS, loadProject: loadProject, projectData: projectData, toast: toast, S: function () { return S; }, V: V, propagateSp: propagateSp, assignPages: assignPages, stepAllPages: stepAllPages, liveGroups: liveGroups, tPick: tPick, renderTask: renderTask };
})();
