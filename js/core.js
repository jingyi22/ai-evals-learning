/* core.js — 状态、存储、进度、题目间隔重复、闪卡调度、收藏与笔记 */
(function () {
  'use strict';

  var KEY = 'evals-duo-state-v1';
  var SESSION_KEY = 'evals-duo-session-v1';
  var UNITS = (window.EVALS_UNITS = window.EVALS_UNITS || []);
  var HEARTS_MAX = 5;
  var HEART_REGEN_MS = 10 * 60 * 1000;
  // 闪卡间隔：10 分钟 / 1 天 / 3 天 / 7 天 / 21 天
  var CARD_INTERVALS = [10 * 60 * 1000, 24 * 3600 * 1000, 3 * 24 * 3600 * 1000, 7 * 24 * 3600 * 1000, 21 * 24 * 3600 * 1000];
  // 错题间隔：答错后第 1、3、7 天各重练一次，连续答对 3 次才移出错题本
  var Q_INTERVALS = [1, 3, 7];
  var DAY_MS = 24 * 3600 * 1000;

  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function dateStr(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function plain(s) {
    return String(s == null ? '' : s)
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ').trim();
  }
  function shuffle(arr) {
    var a = arr.slice(), i, j, t;
    for (i = a.length - 1; i > 0; i--) {
      j = Math.floor(Math.random() * (i + 1));
      t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function num(v, dflt) { v = Number(v); return isFinite(v) && v >= 0 ? Math.floor(v) : dflt; }
  function clamp01(v) { v = Number(v); return isFinite(v) ? Math.min(1, Math.max(0, v)) : 0; }
  function isObj(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }
  function dayStart(n) { var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + (n || 0)); return d.getTime(); }

  function defaultState() {
    return {
      v: 1,
      xp: 0,
      streak: 0,
      lastActive: null,
      hearts: HEARTS_MAX,
      heartsAt: Date.now(),
      dailyGoal: 50,
      todayXp: 0,
      todayDate: dateStr(),
      lessons: {},      // lessonId -> {done, best, attempts, perfect, at}
      q: {},            // "lessonId#idx" -> {lvl, due, wrong, att, last}；lvl >= 0 表示还在错题队列
      cards: {},        // cardId -> {level, due, seen}
      marks: {},        // 收藏 id -> true
      notes: {},        // 笔记 id -> 文本
      wrongSet: {},     // 错题集："lessonId#idx" -> {at, n, pick}；答错自动加入，一直留到用户移出
      wrongSetSeeded: false, // 旧存档里的错题是否已经补进错题集（只做一次）
      unlocked: {},     // 手动放行的单元 id -> true
      summarized: {},   // 已自动弹出过单元总结的单元 id -> true
      settings: { sound: true, hearts: false, unlockAll: false, autoNext: false },
      stats: { correct: 0, wrong: 0, sessions: 0, reviews: 0, bestStreak: 0 },
      achievements: {},
      hadMistake: false,
      heartsOff: true    // 红心「默认关闭」这件事已经落实到这份存档上
    };
  }

  /* ---------- 存档规范化：加载与导入共用 ---------- */
  function normalize(s) {
    var d = defaultState(), out = {};
    // 保留未知字段：以后新版本写入的数据不会被旧版本抹掉
    Object.keys(s).forEach(function (k) { out[k] = s[k]; });

    out.v = 1;
    ['xp', 'streak', 'hearts', 'heartsAt', 'dailyGoal', 'todayXp'].forEach(function (k) { out[k] = num(s[k], d[k]); });
    out.hearts = Math.min(HEARTS_MAX, out.hearts);
    out.dailyGoal = Math.min(500, Math.max(10, out.dailyGoal));
    out.lastActive = typeof s.lastActive === 'string' ? s.lastActive : null;
    out.todayDate = typeof s.todayDate === 'string' ? s.todayDate : d.todayDate;

    out.lessons = {};
    if (isObj(s.lessons)) {
      Object.keys(s.lessons).forEach(function (id) {
        var r = s.lessons[id];
        if (!isObj(r)) return;
        out.lessons[id] = { done: !!r.done, best: clamp01(r.best), attempts: num(r.attempts, 0), perfect: !!r.perfect, at: num(r.at, 0) };
      });
    }

    out.q = {};
    if (isObj(s.q)) {
      Object.keys(s.q).forEach(function (key) {
        var e = s.q[key];
        if (!isObj(e)) return;
        var lvl = num(e.lvl, -1);
        out.q[key] = { lvl: lvl >= Q_INTERVALS.length ? -1 : lvl, due: num(e.due, 0), wrong: num(e.wrong, 0), att: num(e.att, 0), last: num(e.last, 0) };
      });
    }
    // 旧版存档：错题记在 mistakes 数组里，这里迁到 q
    if (Array.isArray(s.mistakes)) {
      s.mistakes.forEach(function (m) {
        if (!isObj(m) || typeof m.key !== 'string' || out.q[m.key]) return;
        out.q[m.key] = { lvl: 0, due: dayStart(Q_INTERVALS[0]), wrong: num(m.count, 1), att: num(m.count, 1), last: num(m.at, 0) };
      });
    }
    delete out.mistakes;

    out.cards = {};
    if (isObj(s.cards)) {
      Object.keys(s.cards).forEach(function (id) {
        var c = s.cards[id];
        if (!isObj(c)) return;
        out.cards[id] = { level: Math.min(CARD_INTERVALS.length - 1, num(c.level, -1)), due: num(c.due, 0), seen: num(c.seen, 0) };
      });
    }

    out.marks = {};
    if (isObj(s.marks)) Object.keys(s.marks).forEach(function (id) { if (s.marks[id]) out.marks[id] = true; });
    out.notes = {};
    if (isObj(s.notes)) {
      Object.keys(s.notes).forEach(function (id) {
        if (typeof s.notes[id] === 'string' && s.notes[id].trim()) out.notes[id] = s.notes[id].slice(0, 2000);
      });
    }

    out.wrongSet = {};
    if (isObj(s.wrongSet)) {
      Object.keys(s.wrongSet).forEach(function (key) {
        var w = s.wrongSet[key];
        if (!isObj(w) || !parseKey(key)) return;
        out.wrongSet[key] = { at: num(w.at, 0), n: Math.max(1, num(w.n, 1)), pick: typeof w.pick === 'string' ? w.pick.slice(0, 160) : '' };
      });
    }
    // 错题集是后加的功能：第一次读到旧存档时把已有错题补进去，只做一次，
    // 之后用户手动移出的题不会再被补回来
    if (!s.wrongSetSeeded) {
      Object.keys(out.q).forEach(function (key) {
        var e = out.q[key];
        if (e && e.wrong > 0 && !out.wrongSet[key]) out.wrongSet[key] = { at: e.last || 0, n: e.wrong, pick: '' };
      });
      out.wrongSetSeeded = true;
    }
    out.unlocked = {};
    if (isObj(s.unlocked)) Object.keys(s.unlocked).forEach(function (id) { if (s.unlocked[id]) out.unlocked[id] = true; });
    out.summarized = {};
    if (isObj(s.summarized)) Object.keys(s.summarized).forEach(function (id) { if (s.summarized[id]) out.summarized[id] = true; });

    out.settings = {};
    Object.keys(d.settings).forEach(function (k) { out.settings[k] = typeof (isObj(s.settings) ? s.settings[k] : null) === 'boolean' ? s.settings[k] : d.settings[k]; });
    // 老版本里红心是强制开启的：一次性改成默认关闭，并让界面提示一次；之后用户在设置里的选择照常生效
    if (!s.heartsOff) {
      out.heartsNote = out.settings.hearts || s.heartsNote === true;
      out.settings.hearts = false;
    }
    out.heartsOff = true;
    out.stats = {};
    Object.keys(d.stats).forEach(function (k) { out.stats[k] = num(isObj(s.stats) ? s.stats[k] : null, d.stats[k]); });
    out.achievements = {};
    if (isObj(s.achievements)) {
      Object.keys(s.achievements).forEach(function (id) { if (s.achievements[id]) out.achievements[id] = num(s.achievements[id], Date.now()); });
    }
    out.hadMistake = !!s.hadMistake || Object.keys(out.q).some(function (k) { return out.q[k].wrong > 0; });
    return out;
  }

  // 托管环境（浏览器沙箱）里 localStorage 不可用：探测一次，供界面提示用
  var STORE_OK = (function () {
    try {
      window.localStorage.setItem(KEY + '-probe', '1');
      window.localStorage.removeItem(KEY + '-probe');
      return true;
    } catch (e) { return false; }
  })();

  var S = defaultState();
  (function load() {
    try {
      var raw = window.localStorage.getItem(KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (isObj(s)) {
          S = normalize(s);
          if (!s.heartsOff) save(); // 老存档迁移后立刻落盘，免得刷新一次提示一次
        }
      }
    } catch (e) { /* 存档损坏或存储不可用时退化为全新状态 */ }
  })();

  function save() {
    try { window.localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ }
    // 同步模块（sync.js）据此安排上传；没连接时它什么都不做
    if (window.Sync && typeof window.Sync.touch === 'function') window.Sync.touch();
  }

  // 同步用：整份替换当前进度（合并由调用方负责）。keepSession 为真时保留进行中的课时，
  // 免得后台合并把「断点续学」的位置冲掉。
  function replaceState(obj, keepSession) {
    S = normalize(obj);
    if (!keepSession) clearSession();
    rollDaily();
    save();
  }

  /* ---------- 进行中的课时（断点续学，单独存一份，不进进度导出） ---------- */
  function saveSession(obj) {
    try { window.localStorage.setItem(SESSION_KEY, JSON.stringify(obj)); } catch (e) { /* ignore */ }
  }
  function loadSession() {
    try {
      var raw = window.localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!isObj(o) || !Array.isArray(o.steps) || !o.steps.length) return null;
      return o;
    } catch (e) { return null; }
  }
  function clearSession() {
    try { window.localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
  }

  /* ---------- 每日滚动 ---------- */
  function rollDaily() {
    var today = dateStr();
    if (S.todayDate !== today) { S.todayDate = today; S.todayXp = 0; }
    if (S.lastActive && S.lastActive !== today) {
      var y = dateStr(addDays(new Date(), -1));
      if (S.lastActive !== y) S.streak = 0;
    }
    if (S.settings.hearts && S.hearts < HEARTS_MAX) {
      var gain = Math.floor((Date.now() - S.heartsAt) / HEART_REGEN_MS);
      if (gain > 0) {
        S.hearts = Math.min(HEARTS_MAX, S.hearts + gain);
        S.heartsAt = S.heartsAt + gain * HEART_REGEN_MS;
      }
    } else {
      S.heartsAt = Date.now();
    }
  }

  /* ---------- 索引 ---------- */
  function unitsSorted() { return UNITS.slice().sort(function (a, b) { return a.num - b.num; }); }
  function unitById(id) { for (var i = 0; i < UNITS.length; i++) if (UNITS[i].id === id) return UNITS[i]; return null; }
  function lessonById(id) {
    for (var i = 0; i < UNITS.length; i++) {
      var ls = UNITS[i].lessons || [];
      for (var j = 0; j < ls.length; j++) if (ls[j].id === id) return { unit: UNITS[i], lesson: ls[j], index: j };
    }
    return null;
  }
  function stepRef(lessonId, idx) {
    var r = lessonById(lessonId);
    if (!r || !r.lesson.steps || !r.lesson.steps[idx]) return null;
    return { unit: r.unit, lesson: r.lesson, idx: idx, step: r.lesson.steps[idx] };
  }
  function allGlossary() {
    var out = [];
    unitsSorted().forEach(function (u) {
      (u.glossary || []).forEach(function (g) {
        out.push({ id: u.id + ':' + g.t, unit: u.id, unitTitle: u.title, t: g.t, en: g.en || '', d: g.d });
      });
    });
    return out;
  }

  /* ---------- 解锁与进度 ---------- */
  function lessonDone(id) { return !!(S.lessons[id] && S.lessons[id].done); }
  function unitProgress(u) {
    var ls = u.lessons || [], done = 0;
    ls.forEach(function (l) { if (lessonDone(l.id)) done++; });
    return { done: done, total: ls.length, pct: ls.length ? done / ls.length : 0 };
  }
  function unitComplete(u) { var p = unitProgress(u); return p.total > 0 && p.done === p.total; }
  function nextUnit(u) { var us = unitsSorted(), i = us.indexOf(u); return i >= 0 && us[i + 1] ? us[i + 1] : null; }
  function unitUnlocked(u) {
    var us = unitsSorted(), i = us.indexOf(u);
    if (i <= 0) return true;
    if (S.settings.unlockAll || S.unlocked[u.id]) return true;
    var prev = us[i - 1];
    return unitProgress(prev).done === prev.lessons.length;
  }
  function unlockUnit(id) { S.unlocked[id] = true; save(); }
  function lessonState(u, idx) {
    if (!unitUnlocked(u)) return 'locked';
    if (lessonDone(u.lessons[idx].id)) return 'done';
    if (idx === 0) return 'open';
    return lessonDone(u.lessons[idx - 1].id) ? 'open' : 'locked';
  }
  function allDone() {
    var us = unitsSorted();
    return us.length > 0 && us.every(function (u) { return unitComplete(u); });
  }

  /* ---------- XP / 红心 / 连续天数 ---------- */
  function addXp(n) {
    S.xp += n;
    S.todayXp += n;
    checkAchievements();
    save();
  }
  function touchStreak() {
    var today = dateStr();
    if (S.lastActive !== today) {
      var y = dateStr(addDays(new Date(), -1));
      S.streak = (S.lastActive === y) ? S.streak + 1 : 1;
      S.lastActive = today;
      if (S.streak > S.stats.bestStreak) S.stats.bestStreak = S.streak;
    }
  }
  function loseHeart() {
    if (!S.settings.hearts) return;
    if (S.hearts > 0) {
      S.hearts--;
      if (S.hearts === HEARTS_MAX - 1) S.heartsAt = Date.now();
      save();
    }
  }
  function refillHearts(n) {
    S.hearts = Math.min(HEARTS_MAX, S.hearts + (n == null ? HEARTS_MAX : n));
    S.heartsAt = Date.now();
    save();
  }
  function heartsEmpty() { return S.settings.hearts && S.hearts <= 0; }

  /* ---------- 答题记录与题目间隔重复 ---------- */
  function mistakeKey(lessonId, idx) { return lessonId + '#' + idx; }
  function parseKey(key) {
    var p = key.lastIndexOf('#');
    return p < 0 ? null : { lessonId: key.slice(0, p), idx: +key.slice(p + 1) };
  }
  /* ---------- 错题集：答错自动加入，和按间隔移出的错题本互不影响 ---------- */
  function addWrong(key, pick) {
    var w = S.wrongSet[key] || { at: 0, n: 0, pick: '' };
    w.at = Date.now();
    w.n = (w.n || 0) + 1;
    if (pick) w.pick = String(pick).slice(0, 160);
    S.wrongSet[key] = w;
  }
  function wrongSetRefs() {
    var out = [];
    Object.keys(S.wrongSet || {}).forEach(function (key) {
      var w = S.wrongSet[key];
      var p = parseKey(key), r = p && stepRef(p.lessonId, p.idx);
      if (!r || !w) return;
      var q = S.q[key];
      out.push(Object.assign({
        key: key, at: w.at || 0, n: w.n || 1, pick: w.pick || '',
        mastered: !!(q && q.lvl < 0)   // 错题本里已经连对 3 次移出
      }, r));
    });
    return out.sort(function (a, b) { return b.at - a.at || a.unit.num - b.unit.num || a.idx - b.idx; });
  }
  function removeWrong(key) {
    if (S.wrongSet[key]) { delete S.wrongSet[key]; save(); }
  }
  function clearWrongSet() { S.wrongSet = {}; save(); }
  // 返回 {changed, graduated}：到期重练答对才算进度；没到期只是练习，不推进
  function recordAnswer(lessonId, idx, correct, opts) {
    if (correct) S.stats.correct++; else S.stats.wrong++;
    var key = mistakeKey(lessonId, idx);
    var e = S.q[key] || { lvl: -1, due: 0, wrong: 0, att: 0, last: 0 };
    var changed = false, graduated = false;
    e.att = (e.att || 0) + 1;
    e.last = Date.now();
    if (!correct) {
      e.lvl = 0; e.wrong = (e.wrong || 0) + 1; e.due = dayStart(Q_INTERVALS[0]);
      S.hadMistake = true;
      changed = true;
      addWrong(key, opts && opts.pick);
    } else if (opts && opts.review && e.lvl >= 0 && e.lvl < Q_INTERVALS.length && e.due <= Date.now()) {
      e.lvl++;
      if (e.lvl >= Q_INTERVALS.length) { e.lvl = -1; e.due = 0; graduated = true; }
      else e.due = dayStart(Q_INTERVALS[e.lvl]);
      changed = true;
    }
    S.q[key] = e;
    save();
    return { changed: changed, graduated: graduated, lvl: e.lvl };
  }
  function qState(lessonId, idx) { return S.q[mistakeKey(lessonId, idx)] || null; }
  function mistakeRefs() {
    var out = [];
    Object.keys(S.q).forEach(function (key) {
      var e = S.q[key];
      if (!e || e.lvl < 0) return;
      var p = parseKey(key), r = p && stepRef(p.lessonId, p.idx);
      if (r) out.push(Object.assign({ key: key, count: e.wrong || 1, lvl: e.lvl, due: e.due }, r));
    });
    return out.sort(function (a, b) { return a.due - b.due || a.unit.num - b.unit.num || a.idx - b.idx; });
  }
  function dueQuestionRefs() {
    var now = Date.now();
    return mistakeRefs().filter(function (r) { return r.due <= now; });
  }
  // 综合测验：从未做过、久未做过的题优先；同一天做过的题内部随机
  function challengeRefs(n) {
    var pool = [];
    unitsSorted().forEach(function (u) {
      if (unitProgress(u).done === 0) return;
      (u.lessons || []).forEach(function (l) {
        l.steps.forEach(function (s, i) {
          if (s.type === 'card') return;
          var e = S.q[l.id + '#' + i];
          pool.push({ lessonId: l.id, idx: i, bucket: e && e.last ? Math.floor(e.last / DAY_MS) : 0 });
        });
      });
    });
    pool = shuffle(pool);
    pool.sort(function (a, b) { return a.bucket - b.bucket; });
    return pool.slice(0, n || 10);
  }
  function unitStats(u) {
    var att = 0, wrong = 0;
    (u.lessons || []).forEach(function (l) {
      l.steps.forEach(function (s, i) {
        var e = S.q[l.id + '#' + i];
        if (e) { att += e.att || 0; wrong += e.wrong || 0; }
      });
    });
    return { att: att, wrong: wrong, acc: att ? 1 - wrong / att : null };
  }

  /* ---------- 完成一节课 ---------- */
  function finishLesson(lessonId, res) {
    var r = lessonById(lessonId);
    if (!r) return null;
    var prev = S.lessons[lessonId] || { done: false, best: 0, attempts: 0, perfect: false };
    var first = !prev.done;
    var rec = {
      done: true,
      best: Math.max(prev.best || 0, res.acc),
      attempts: (prev.attempts || 0) + 1,
      perfect: prev.perfect || res.acc === 1,
      at: Date.now()
    };
    S.lessons[lessonId] = rec;
    S.stats.sessions++;
    touchStreak();
    var xp = first ? r.lesson.xp : Math.round(r.lesson.xp * 0.4);
    if (res.acc === 1) xp += 5;
    addXp(xp);
    if (S.settings.hearts && S.hearts < HEARTS_MAX) refillHearts(1);
    checkAchievements();
    save();
    return { xp: xp, first: first, rec: rec };
  }
  function finishReview(res) {
    S.stats.reviews++;
    S.stats.sessions++;
    touchStreak();
    var xp = Math.max(5, Math.round(15 * (res.total ? res.correct / res.total : 1)));
    addXp(xp);
    save();
    return { xp: xp };
  }

  /* ---------- 闪卡（间隔重复） ---------- */
  function cardState(id) { return S.cards[id] || { level: -1, due: 0, seen: 0 }; }
  function dueCards() {
    var now = Date.now();
    return allGlossary().filter(function (g) {
      var st = cardState(g.id);
      return st.level >= 0 && st.due <= now;
    });
  }
  function newCards(limit) {
    return shuffle(allGlossary().filter(function (g) { return cardState(g.id).level < 0; })).slice(0, limit || 10);
  }
  function gradeCard(id, q) { // q: 0 忘了 / 1 有点难 / 2 记住了
    var st = cardState(id);
    if (q === 0) st.level = 0;
    else if (q === 1) st.level = Math.max(0, st.level);
    else st.level = Math.min(CARD_INTERVALS.length - 1, st.level + 1);
    st.seen = (st.seen || 0) + 1;
    st.due = Date.now() + CARD_INTERVALS[Math.max(0, st.level)];
    S.cards[id] = st;
    save();
  }
  function masteredCards() {
    return allGlossary().filter(function (g) { return cardState(g.id).level >= 3; }).length;
  }

  /* ---------- 收藏与笔记 ---------- */
  function isMarked(id) { return !!S.marks[id]; }
  function toggleMark(id) {
    if (S.marks[id]) delete S.marks[id]; else S.marks[id] = true;
    save();
    return !!S.marks[id];
  }
  function getNote(id) { return S.notes[id] || ''; }
  function setNote(id, text) {
    text = String(text == null ? '' : text).trim().slice(0, 2000);
    if (text) S.notes[id] = text; else delete S.notes[id];
    save();
  }
  function markedItems() {
    var out = [];
    Object.keys(S.marks).forEach(function (id) {
      var p = id.split(':');
      if (p[0] === 'card') {
        var k = parseKey(p.slice(1).join(':')), r = k && stepRef(k.lessonId, k.idx);
        if (r && r.step.type === 'card') {
          out.push({ id: id, kind: 'card', title: r.step.title, text: plain(r.step.body || ''), unit: r.unit, lesson: r.lesson, idx: k.idx });
        }
      } else if (p[0] === 'term') {
        var u = unitById(p[1]), t = p.slice(2).join(':');
        var g = u && (u.glossary || []).filter(function (x) { return x.t === t; })[0];
        if (g) out.push({ id: id, kind: 'term', title: g.t, text: g.d, unit: u, g: g });
      }
    });
    return out;
  }
  // Anki 导入格式（制表符分隔，可含 HTML）：术语 + 收藏的知识卡
  function ankiTsv() {
    var rows = [];
    function cell(s) { return plain(s).replace(/\t/g, ' '); }
    unitsSorted().forEach(function (u) {
      (u.glossary || []).forEach(function (g) {
        rows.push([
          '<b>' + cell(g.t) + '</b>' + (g.en ? '<br><i>' + cell(g.en) + '</i>' : ''),
          cell(g.d) + '<br><small>单元 ' + u.num + ' · ' + cell(u.title) + '</small>',
          'evals u' + pad(u.num)
        ].join('\t'));
      });
    });
    markedItems().forEach(function (m) {
      if (m.kind !== 'card') return;
      var s = m.lesson.steps[m.idx];
      var back = [
        plain(s.body),
        (s.bullets || []).map(plain).join('<br>'),
        s.tip ? '<b>口诀：</b>' + plain(s.tip) : '',
        s.warn ? '<b>注意：</b>' + plain(s.warn) : ''
      ].filter(Boolean).join('<br>');
      rows.push([
        '<b>' + cell(s.title) + '</b>',
        back + '<br><small>单元 ' + m.unit.num + ' · ' + cell(m.lesson.title) + '</small>',
        'evals card u' + pad(m.unit.num)
      ].join('\t'));
    });
    return rows.join('\n');
  }

  /* ---------- 成就 ---------- */
  var ACHIEVEMENTS = [
    { id: 'first', icon: '🐣', name: '初试啼声', desc: '完成第一节课', test: function () { return Object.keys(S.lessons).length > 0; } },
    { id: 'perfect', icon: '🎯', name: '满分选手', desc: '有一节课全部答对', test: function () { return Object.keys(S.lessons).some(function (k) { return S.lessons[k].perfect; }); } },
    { id: 'streak3', icon: '🔥', name: '三天不断', desc: '连续学习 3 天', test: function () { return S.streak >= 3; } },
    { id: 'streak7', icon: '🏔️', name: '一周坚持', desc: '连续学习 7 天', test: function () { return S.streak >= 7; } },
    { id: 'xp500', icon: '⭐', name: '小有积累', desc: '累计 500 XP', test: function () { return S.xp >= 500; } },
    { id: 'xp1500', icon: '🌟', name: '评测熟手', desc: '累计 1500 XP', test: function () { return S.xp >= 1500; } },
    { id: 'unit5', icon: '🧭', name: '走过半程', desc: '完成 5 个单元', test: function () { return unitsSorted().filter(unitComplete).length >= 5; } },
    { id: 'all', icon: '👑', name: '全部通关', desc: '完成所有单元', test: function () { return allDone(); } },
    { id: 'review10', icon: '🔁', name: '勤于复习', desc: '完成 10 次复习或测验', test: function () { return S.stats.reviews >= 10; } },
    { id: 'clean', icon: '🧹', name: '错题清零', desc: '把错题本清空', test: function () { return S.hadMistake && mistakeRefs().length === 0; } },
    { id: 'cards50', icon: '🗂️', name: '术语达人', desc: '掌握 50 张闪卡', test: function () { return masteredCards() >= 50; } }
  ];
  function checkAchievements() {
    var unlocked = [];
    ACHIEVEMENTS.forEach(function (a) {
      if (!S.achievements[a.id] && a.test()) {
        S.achievements[a.id] = Date.now();
        unlocked.push(a);
      }
    });
    if (unlocked.length) {
      save();
      if (window.App && App.onAchievements) App.onAchievements(unlocked);
    }
    return unlocked;
  }

  /* ---------- 导出 / 导入 / 重置 ---------- */
  function exportState() { return JSON.stringify(S, null, 2); }
  function importState(raw) {
    var s;
    try { s = JSON.parse(raw); } catch (e) { throw new Error('不是有效的 JSON 文件'); }
    if (!isObj(s)) throw new Error('不是有效的进度文件');
    if (!isObj(s.lessons)) throw new Error('进度文件缺少 lessons 字段');
    S = normalize(s);
    clearSession();
    rollDaily();
    save();
  }
  function resetState() { S = defaultState(); clearSession(); save(); }

  rollDaily();

  window.App = {
    state: function () { return S; },
    save: save,
    storageOk: function () { return STORE_OK; },
    esc: esc,
    plain: plain,
    shuffle: shuffle,
    dateStr: dateStr,
    HEARTS_MAX: HEARTS_MAX,
    Q_INTERVALS: Q_INTERVALS,
    units: unitsSorted,
    unitById: unitById,
    lessonById: lessonById,
    stepRef: stepRef,
    allGlossary: allGlossary,
    lessonDone: lessonDone,
    unitProgress: unitProgress,
    unitComplete: unitComplete,
    nextUnit: nextUnit,
    unitUnlocked: unitUnlocked,
    unlockUnit: unlockUnit,
    lessonState: lessonState,
    allDone: allDone,
    addXp: addXp,
    touchStreak: touchStreak,
    loseHeart: loseHeart,
    refillHearts: refillHearts,
    heartsEmpty: heartsEmpty,
    recordAnswer: recordAnswer,
    qState: qState,
    mistakeRefs: mistakeRefs,
    wrongSetRefs: wrongSetRefs,
    removeWrong: removeWrong,
    clearWrongSet: clearWrongSet,
    dueQuestionRefs: dueQuestionRefs,
    challengeRefs: challengeRefs,
    unitStats: unitStats,
    finishLesson: finishLesson,
    finishReview: finishReview,
    cardState: cardState,
    dueCards: dueCards,
    newCards: newCards,
    gradeCard: gradeCard,
    masteredCards: masteredCards,
    isMarked: isMarked,
    toggleMark: toggleMark,
    getNote: getNote,
    setNote: setNote,
    markedItems: markedItems,
    ankiTsv: ankiTsv,
    saveSession: saveSession,
    loadSession: loadSession,
    clearSession: clearSession,
    ACHIEVEMENTS: ACHIEVEMENTS,
    checkAchievements: checkAchievements,
    exportState: exportState,
    importState: importState,
    replaceState: replaceState,
    resetState: resetState,
    rollDaily: rollDaily
  };
})();
