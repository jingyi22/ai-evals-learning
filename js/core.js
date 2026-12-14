/* core.js — 状态、存储、进度、错题与闪卡调度 */
(function () {
  'use strict';

  var KEY = 'evals-duo-state-v1';
  var UNITS = (window.EVALS_UNITS = window.EVALS_UNITS || []);
  var HEARTS_MAX = 5;
  var HEART_REGEN_MS = 10 * 60 * 1000;
  // 闪卡间隔：10 分钟 / 1 天 / 3 天 / 7 天 / 21 天
  var CARD_INTERVALS = [10 * 60 * 1000, 24 * 3600 * 1000, 3 * 24 * 3600 * 1000, 7 * 24 * 3600 * 1000, 21 * 24 * 3600 * 1000];

  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function dateStr(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function shuffle(arr) {
    var a = arr.slice(), i, j, t;
    for (i = a.length - 1; i > 0; i--) {
      j = Math.floor(Math.random() * (i + 1));
      t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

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
      mistakes: [],     // {key, lessonId, idx, count, at}
      cards: {},        // cardId -> {level, due, seen}
      settings: { sound: true, hearts: true, unlockAll: false, autoNext: false },
      stats: { correct: 0, wrong: 0, sessions: 0, reviews: 0, bestStreak: 0 },
      achievements: {},
      hadMistake: false
    };
  }

  // 托管环境（浏览器沙箱）里 localStorage 不可用：探测一次，供界面提示用
  var STORE_OK = (function () {
    try {
      window.localStorage.setItem(KEY + '-probe', '1');
      window.localStorage.removeItem(KEY + '-probe');
      return true;
    } catch (e) { return false; }
  })();

  var S = (function load() {
    try {
      var raw = window.localStorage.getItem(KEY);
      if (raw) {
        var s = JSON.parse(raw);
        var d = defaultState();
        for (var k in d) if (!(k in s)) s[k] = d[k];
        for (var k2 in d.settings) if (!(k2 in s.settings)) s.settings[k2] = d.settings[k2];
        for (var k3 in d.stats) if (!(k3 in s.stats)) s.stats[k3] = d.stats[k3];
        return s;
      }
    } catch (e) { /* 存储不可用时退化为内存状态 */ }
    return defaultState();
  })();

  function save() {
    try { window.localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ }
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
  function unitUnlocked(u) {
    var us = unitsSorted(), i = us.indexOf(u);
    if (i <= 0) return true;
    if (S.settings.unlockAll) return true;
    var prev = us[i - 1];
    return unitProgress(prev).done === prev.lessons.length;
  }
  function lessonState(u, idx) {
    if (!unitUnlocked(u)) return 'locked';
    if (lessonDone(u.lessons[idx].id)) return 'done';
    if (idx === 0) return 'open';
    return lessonDone(u.lessons[idx - 1].id) ? 'open' : 'locked';
  }
  function allDone() {
    var us = unitsSorted();
    return us.length > 0 && us.every(function (u) { return unitProgress(u).done === u.lessons.length; });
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

  /* ---------- 答题记录 ---------- */
  function recordAnswer(lessonId, idx, correct, opts) {
    if (correct) S.stats.correct++; else S.stats.wrong++;
    if (!correct) addMistake(lessonId, idx);
    else if (opts && opts.review) removeMistake(lessonId, idx);
    save();
  }
  function mistakeKey(lessonId, idx) { return lessonId + '#' + idx; }
  function addMistake(lessonId, idx) {
    var key = mistakeKey(lessonId, idx);
    var m = null;
    for (var i = 0; i < S.mistakes.length; i++) if (S.mistakes[i].key === key) m = S.mistakes[i];
    if (m) { m.count++; m.at = Date.now(); }
    else S.mistakes.push({ key: key, lessonId: lessonId, idx: idx, count: 1, at: Date.now() });
    S.hadMistake = true;
  }
  function removeMistake(lessonId, idx) {
    var key = mistakeKey(lessonId, idx);
    S.mistakes = S.mistakes.filter(function (m) { return m.key !== key; });
  }
  function mistakeRefs() {
    return S.mistakes
      .map(function (m) { var r = stepRef(m.lessonId, m.idx); return r ? Object.assign({ count: m.count }, r) : null; })
      .filter(Boolean)
      .sort(function (a, b) { return a.unit.num - b.unit.num || a.idx - b.idx; });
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

  /* ---------- 成就 ---------- */
  var ACHIEVEMENTS = [
    { id: 'first', icon: '🐣', name: '初试啼声', desc: '完成第一节课', test: function () { return Object.keys(S.lessons).length > 0; } },
    { id: 'perfect', icon: '🎯', name: '满分选手', desc: '有一节课全部答对', test: function () { return Object.keys(S.lessons).some(function (k) { return S.lessons[k].perfect; }); } },
    { id: 'streak3', icon: '🔥', name: '三天不断', desc: '连续学习 3 天', test: function () { return S.streak >= 3; } },
    { id: 'streak7', icon: '🏔️', name: '一周坚持', desc: '连续学习 7 天', test: function () { return S.streak >= 7; } },
    { id: 'xp500', icon: '⭐', name: '小有积累', desc: '累计 500 XP', test: function () { return S.xp >= 500; } },
    { id: 'xp1500', icon: '🌟', name: '评测熟手', desc: '累计 1500 XP', test: function () { return S.xp >= 1500; } },
    { id: 'unit5', icon: '🧭', name: '走过半程', desc: '完成 5 个单元', test: function () { return unitsSorted().filter(function (u) { return unitProgress(u).done === u.lessons.length; }).length >= 5; } },
    { id: 'all', icon: '👑', name: '全部通关', desc: '完成所有单元', test: function () { return allDone(); } },
    { id: 'review10', icon: '🔁', name: '勤于复习', desc: '完成 10 次复习或测验', test: function () { return S.stats.reviews >= 10; } },
    { id: 'clean', icon: '🧹', name: '错题清零', desc: '把错题本清空', test: function () { return S.hadMistake && S.mistakes.length === 0; } },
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
    var s = JSON.parse(raw);
    if (!s || typeof s !== 'object' || !s.lessons) throw new Error('不是有效的进度文件');
    var d = defaultState();
    for (var k in d) if (!(k in s)) s[k] = d[k];
    S = s;
    rollDaily();
    save();
  }
  function resetState() { S = defaultState(); save(); }

  rollDaily();

  window.App = {
    state: function () { return S; },
    save: save,
    storageOk: function () { return STORE_OK; },
    esc: esc,
    shuffle: shuffle,
    dateStr: dateStr,
    HEARTS_MAX: HEARTS_MAX,
    units: unitsSorted,
    unitById: unitById,
    lessonById: lessonById,
    stepRef: stepRef,
    allGlossary: allGlossary,
    lessonDone: lessonDone,
    unitProgress: unitProgress,
    unitUnlocked: unitUnlocked,
    lessonState: lessonState,
    allDone: allDone,
    addXp: addXp,
    touchStreak: touchStreak,
    loseHeart: loseHeart,
    refillHearts: refillHearts,
    heartsEmpty: heartsEmpty,
    recordAnswer: recordAnswer,
    addMistake: addMistake,
    removeMistake: removeMistake,
    mistakeRefs: mistakeRefs,
    finishLesson: finishLesson,
    finishReview: finishReview,
    cardState: cardState,
    dueCards: dueCards,
    newCards: newCards,
    gradeCard: gradeCard,
    masteredCards: masteredCards,
    ACHIEVEMENTS: ACHIEVEMENTS,
    checkAchievements: checkAchievements,
    exportState: exportState,
    importState: importState,
    resetState: resetState,
    rollDaily: rollDaily
  };
})();
