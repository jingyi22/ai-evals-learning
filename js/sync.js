/* sync.js — 跨设备同步：把进度存到 GitHub 私有 Gist，每次都「拉取 → 逐条合并 → 回写」 */
(function () {
  'use strict';

  var TOKEN_KEY = 'evals-duo-gist-token';
  var META_KEY = 'evals-duo-gist-meta';
  var FILE = 'evals-duo-progress.json';
  var API = 'https://api.github.com';
  var DEBOUNCE_MS = 8000;          // 本地改动后等这么久再上传，避免每答一题都发请求
  var PULL_EVERY_MS = 60 * 1000;   // 回到页面时，距上次同步超过这么久才再拉一次

  var token = null;
  var meta = { gistId: null, lastSync: 0, localTs: 0, device: null, login: null, lastError: null, lastErrorKind: null };
  var status = 'idle';              // idle | syncing | ok | error | offline
  var busy = null, pending = false, timer = null, applying = false;
  var listeners = [];

  function isObj(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }
  function n(v) { var x = Number(v); return isFinite(x) ? x : 0; }
  function max(a, b) { return Math.max(n(a), n(b)); }
  function noop() {}
  function err(msg, kind) { var e = new Error(msg); e.kind = kind || 'net'; return e; }

  /* ---------- 合并：纯函数，tools/test-sync.js 里有单测 ---------- */

  function mergeLessons(a, b) {
    var out = {}, ids = {};
    [a, b].forEach(function (m) { if (isObj(m)) Object.keys(m).forEach(function (k) { ids[k] = 1; }); });
    Object.keys(ids).forEach(function (id) {
      var x = isObj(a) ? a[id] : null, y = isObj(b) ? b[id] : null;
      if (!isObj(x)) { if (isObj(y)) out[id] = y; return; }
      if (!isObj(y)) { out[id] = x; return; }
      // 课时：做过就算做过，分数与次数取大，时间取新
      out[id] = {
        done: !!(x.done || y.done),
        best: max(x.best, y.best),
        attempts: max(x.attempts, y.attempts),
        perfect: !!(x.perfect || y.perfect),
        at: max(x.at, y.at)
      };
    });
    return out;
  }

  function mergeQ(a, b) {
    // 每道题以「最近一次作答」的一侧为准；时间相同取做题次数多的
    var out = {}, keys = {};
    [a, b].forEach(function (m) { if (isObj(m)) Object.keys(m).forEach(function (k) { keys[k] = 1; }); });
    Object.keys(keys).forEach(function (k) {
      var x = isObj(a) ? a[k] : null, y = isObj(b) ? b[k] : null;
      if (!isObj(x)) { out[k] = y; return; }
      if (!isObj(y)) { out[k] = x; return; }
      var yNewer = n(y.last) > n(x.last) || (n(y.last) === n(x.last) && n(y.att) > n(x.att));
      out[k] = yNewer ? y : x;
    });
    return out;
  }

  function mergeCards(a, b) {
    // 闪卡：看得多的优先，其次等级高、到期时间晚
    var out = {}, keys = {};
    [a, b].forEach(function (m) { if (isObj(m)) Object.keys(m).forEach(function (k) { keys[k] = 1; }); });
    Object.keys(keys).forEach(function (k) {
      var x = isObj(a) ? a[k] : null, y = isObj(b) ? b[k] : null;
      if (!isObj(x)) { out[k] = y; return; }
      if (!isObj(y)) { out[k] = x; return; }
      var yBetter = n(y.seen) > n(x.seen) ||
        (n(y.seen) === n(x.seen) && (n(y.level) > n(x.level) || (n(y.level) === n(x.level) && n(y.due) > n(x.due))));
      out[k] = yBetter ? y : x;
    });
    return out;
  }

  function unionFlags(a, b) {
    var out = {};
    [a, b].forEach(function (m) { if (isObj(m)) Object.keys(m).forEach(function (k) { if (m[k]) out[k] = true; }); });
    return out;
  }

  function mergeAchievements(a, b) {
    var out = {};
    [a, b].forEach(function (m) {
      if (!isObj(m)) return;
      Object.keys(m).forEach(function (k) { if (m[k]) out[k] = max(out[k], m[k]); });
    });
    return out;
  }

  function mergeStats(a, b) {
    var out = {}, keys = {};
    [a, b].forEach(function (m) { if (isObj(m)) Object.keys(m).forEach(function (k) { keys[k] = 1; }); });
    Object.keys(keys).forEach(function (k) { out[k] = max(isObj(a) ? a[k] : 0, isObj(b) ? b[k] : 0); });
    return out;
  }

  function mergeNotes(a, b, newer, older) {
    // 笔记：两侧都有且不一样时，保留最近活动那一侧写的
    var out = {}, keys = {};
    [a, b].forEach(function (m) { if (isObj(m)) Object.keys(m).forEach(function (k) { keys[k] = 1; }); });
    Object.keys(keys).forEach(function (k) {
      var x = isObj(a) ? a[k] : '', y = isObj(b) ? b[k] : '';
      var nx = isObj(newer) ? newer.notes : null, ox = isObj(older) ? older.notes : null;
      var vn = nx && typeof nx[k] === 'string' ? nx[k] : '', vo = ox && typeof ox[k] === 'string' ? ox[k] : '';
      if (x && y && x !== y) { out[k] = vn || vo || x; return; }
      out[k] = x || y;
    });
    return out;
  }

  function mergeWrongSet(a, b) {
    // 错题集取并集：同一题次数取大、时间取新，记住的错选跟时间新的一侧
    var out = {}, keys = {};
    [a, b].forEach(function (m) { if (isObj(m)) Object.keys(m).forEach(function (k) { keys[k] = 1; }); });
    Object.keys(keys).forEach(function (k) {
      var x = isObj(a) ? a[k] : null, y = isObj(b) ? b[k] : null;
      if (!isObj(x)) { out[k] = y; return; }
      if (!isObj(y)) { out[k] = x; return; }
      var yNewer = n(y.at) > n(x.at) || (n(y.at) === n(x.at) && n(y.n) > n(x.n));
      var pick = yNewer ? y.pick : x.pick;
      out[k] = { at: Math.max(n(x.at), n(y.at)), n: Math.max(n(x.n), n(y.n)), pick: typeof pick === 'string' ? pick : '' };
    });
    return out;
  }

  function mergeStates(a, b, tsA, tsB) {
    // a = 本机，b = 云端；tsA / tsB 是两边最近一次改动的时间（毫秒）
    a = isObj(a) ? a : {};
    b = isObj(b) ? b : {};
    var remoteNewer = n(tsB) > n(tsA);
    var newer = remoteNewer ? b : a, older = remoteNewer ? a : b;
    var out = {};

    // 未知字段两边都留着，同名字段以新的一侧为准
    Object.keys(older).forEach(function (k) { out[k] = older[k]; });
    Object.keys(newer).forEach(function (k) { out[k] = newer[k]; });

    out.lessons = mergeLessons(a.lessons, b.lessons);
    out.q = mergeQ(a.q, b.q);
    out.cards = mergeCards(a.cards, b.cards);
    out.marks = unionFlags(a.marks, b.marks);
    out.unlocked = unionFlags(a.unlocked, b.unlocked);
    out.summarized = unionFlags(a.summarized, b.summarized);
    out.achievements = mergeAchievements(a.achievements, b.achievements);
    out.notes = mergeNotes(a.notes, b.notes, newer, older);
    out.wrongSet = mergeWrongSet(a.wrongSet, b.wrongSet);
    out.wrongSetSeeded = true;
    out.stats = mergeStats(a.stats, b.stats);
    out.hadMistake = !!(a.hadMistake || b.hadMistake);
    out.heartsOff = true;

    // 设置是每台设备自己的偏好（音效、是否自动下一题…），永远保留本机的
    out.settings = isObj(a.settings) ? a.settings : (isObj(b.settings) ? b.settings : {});

    // 累计量取大；连对天数、红心、每日目标跟最近活动的一侧
    out.xp = max(a.xp, b.xp);
    out.lastActive = String(a.lastActive || '') > String(b.lastActive || '') ? a.lastActive : b.lastActive;
    ['streak', 'hearts', 'heartsAt', 'dailyGoal'].forEach(function (k) {
      out[k] = newer[k] !== undefined ? newer[k] : older[k];
    });
    if (a.todayDate && b.todayDate && a.todayDate === b.todayDate) {
      out.todayDate = a.todayDate;
      out.todayXp = max(a.todayXp, b.todayXp);
    } else {
      out.todayDate = newer.todayDate;
      out.todayXp = newer.todayXp;
    }
    return out;
  }

  /* ---------- 云端文件格式 ---------- */

  function wrap(state) {
    return JSON.stringify({ app: 'evals-duo', v: 1, updatedAt: Date.now(), device: meta.device, state: state });
  }

  function parseWrapper(text) {
    var o;
    try { o = JSON.parse(text); } catch (e) { throw err('云端文件不是有效的 JSON', 'parse'); }
    if (!isObj(o) || o.app !== 'evals-duo' || !isObj(o.state)) throw err('云端文件不是本应用的进度', 'parse');
    return { state: o.state, updatedAt: n(o.updatedAt), device: o.device || '' };
  }

  /* ---------- 本机存储 ---------- */

  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function lsDel(k) { try { window.localStorage.removeItem(k); } catch (e) { /* ignore */ } }

  function saveMeta() { lsSet(META_KEY, JSON.stringify(meta)); }
  function saveToken() { if (token) lsSet(TOKEN_KEY, token); else lsDel(TOKEN_KEY); }

  function randId() {
    var s = '';
    try {
      var a = new Uint8Array(6);
      window.crypto.getRandomValues(a);
      for (var i = 0; i < a.length; i++) s += (a[i] % 36).toString(36);
    } catch (e) { s = Math.random().toString(36).slice(2, 8); }
    return s;
  }

  function loadMeta() {
    var raw = lsGet(META_KEY);
    if (raw) {
      try {
        var o = JSON.parse(raw);
        if (isObj(o)) Object.keys(meta).forEach(function (k) { if (o[k] !== undefined) meta[k] = o[k]; });
      } catch (e) { /* 损坏就当没有 */ }
    }
    if (!meta.device) { meta.device = randId(); saveMeta(); }
  }

  /* ---------- GitHub API ---------- */

  function api(path, method, body) {
    var headers = { 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    if (token) headers['Authorization'] = 'Bearer ' + token;
    var opts = { method: method || 'GET', headers: headers, cache: 'no-store' };
    if (body) opts.body = JSON.stringify(body);
    return fetch(API + path, opts).then(function (res) {
      if (res.status === 401) throw err('token 无效或已过期，请重新连接', 'auth');
      if (res.status === 403) throw err('GitHub 拒绝了请求（权限不足或触发限流）', 'auth');
      if (res.status === 404) throw err('云端进度不存在', 'missing');
      if (!res.ok) throw err('GitHub 返回 ' + res.status, 'net');
      return res.json();
    }, function () { throw err('连不上 GitHub，稍后会自动重试', 'net'); });
  }

  function readGist(id) {
    return api('/gists/' + id).then(function (g) {
      var f = g && g.files && g.files[FILE];
      if (!f) return null;
      if (f.truncated && f.raw_url) {
        return fetch(f.raw_url, { cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (t) {
          return { id: g.id, content: t };
        });
      }
      return { id: g.id, content: f.content || '' };
    });
  }

  function findRemote() {
    // 先按记住的 id 直取；取不到（被删或换号）再翻列表找含进度文件的 Gist
    var byId = meta.gistId ? readGist(meta.gistId).catch(function () { return listRemote(); }) : listRemote();
    return byId;
  }

  function listRemote() {
    var found = null;
    function page(p) {
      return api('/gists?per_page=100&page=' + p).then(function (list) {
        if (!Array.isArray(list)) return null;
        list.forEach(function (g) {
          if (g.files && g.files[FILE] && (!found || String(g.updated_at) > String(found.updated_at))) found = g;
        });
        if (list.length === 100 && p < 3) return page(p + 1);
        return found ? readGist(found.id) : null;
      });
    }
    return page(1);
  }

  function push(gistId, state) {
    var body = { description: 'AI 评测研习社 · 学习进度（evals-duo）', public: false, files: {} };
    body.files[FILE] = { content: wrap(state) };
    if (gistId) {
      return api('/gists/' + gistId, 'PATCH', body).then(function (r) { return r.id; });
    }
    return api('/gists', 'POST', body).then(function (r) { meta.gistId = r.id; saveMeta(); return r.id; });
  }

  /* ---------- 一次同步 ---------- */

  function snapshot() { return JSON.parse(JSON.stringify(window.App.state())); }

  function applyLocal(merged) {
    // 合并结果落到本机；这次写入不算「用户改动」，不要再触发上传
    applying = true;
    try { window.App.replaceState(merged, true); } finally { applying = false; }
    meta.localTs = Date.now();
    saveMeta();
  }

  function reconcile(remote, opts) {
    var local = snapshot();
    var force = !!(opts && opts.force);
    var merged = force ? local : mergeStates(local, remote.state, meta.localTs, remote.updatedAt);
    var localChanged = JSON.stringify(merged) !== JSON.stringify(local);
    var remoteChanged = JSON.stringify(merged) !== JSON.stringify(remote.state);
    if (localChanged) applyLocal(merged);
    if (remoteChanged) {
      return push(remote.id, merged).then(function (id) { return { gistId: id, pulled: localChanged, pushed: true }; });
    }
    return Promise.resolve({ gistId: remote.id, pulled: localChanged, pushed: false });
  }

  function doSync(opts) {
    setStatus('syncing');
    var force = !!(opts && opts.force);
    return findRemote().then(function (remote) {
      if (!remote) return push(null, snapshot()).then(function (id) { return { gistId: id, pulled: false, pushed: true }; });
      var parsed;
      try { parsed = parseWrapper(remote.content); }
      catch (e) { if (!force) throw e; parsed = { state: {}, updatedAt: 0 }; }
      return reconcile({ id: remote.id, state: parsed.state, updatedAt: parsed.updatedAt }, opts);
    }).then(function (r) {
      meta.lastSync = Date.now();
      meta.lastError = null;
      meta.lastErrorKind = null;
      saveMeta();
      setStatus('ok');
      return r;
    }, function (e) {
      meta.lastError = e.message || String(e);
      meta.lastErrorKind = e.kind || 'net';
      saveMeta();
      setStatus(window.navigator && window.navigator.onLine === false ? 'offline' : 'error');
      throw e;
    });
  }

  function sync(opts) {
    if (!token) return Promise.reject(err('还没有连接 GitHub', 'auth'));
    if (busy) { pending = true; return busy; }
    busy = doSync(opts);
    var done = function () {
      busy = null;
      if (pending) { pending = false; sync().catch(noop); }
    };
    busy.then(done, done);
    return busy;
  }

  /* ---------- 状态与通知 ---------- */

  function setStatus(s) { status = s; notify(); }
  function notify() { listeners.forEach(function (fn) { try { fn(); } catch (e) { /* ignore */ } }); }

  function describe() {
    return {
      connected: !!token,
      status: status,
      login: meta.login,
      gistId: meta.gistId,
      lastSync: meta.lastSync,
      lastError: meta.lastError,
      lastErrorKind: meta.lastErrorKind,
      device: meta.device,
      file: FILE
    };
  }

  /* ---------- 对外动作 ---------- */

  function touch() {
    // core.js 每次存盘都会调用：记录本机最后改动时间，并安排一次上传
    if (applying) return;
    meta.localTs = Date.now();
    if (!token) return;
    saveMeta();
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () { timer = null; sync().catch(noop); }, DEBOUNCE_MS);
  }

  function connect(tok) {
    token = String(tok || '').trim();
    if (!token) return Promise.reject(err('请先粘贴 token', 'auth'));
    return api('/user').then(function (u) {
      meta.login = (u && u.login) || null;
      meta.lastError = null;
      meta.lastErrorKind = null;
      saveToken();
      saveMeta();
      return sync();
    }, function (e) {
      token = null;
      saveToken();
      throw e;
    });
  }

  function disconnect() {
    token = null;
    saveToken();
    meta.login = null;
    meta.lastError = null;
    meta.lastErrorKind = null;
    if (timer) { clearTimeout(timer); timer = null; }
    saveMeta();
    setStatus('idle');
  }

  function init() {
    loadMeta();
    token = lsGet(TOKEN_KEY) || null;
    if (token) setTimeout(function () { sync().catch(noop); }, 1200);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && token && Date.now() - meta.lastSync > PULL_EVERY_MS) sync().catch(noop);
    });
    window.addEventListener('online', function () { if (token) sync().catch(noop); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.Sync = {
    FILE: FILE,
    merge: mergeStates,
    wrap: wrap,
    parse: parseWrapper,
    connect: connect,
    disconnect: disconnect,
    sync: sync,
    touch: touch,
    describe: describe,
    on: function (fn) { listeners.push(fn); }
  };
})();
