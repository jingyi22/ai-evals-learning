/* test-sync.js — 同步模块单测（合并规则 + Gist 读写流程，用假服务器）：node tools/test-sync.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const API = 'https://api.github.com';
const FILE = 'evals-duo-progress.json';
let passed = 0;
const fails = [];

function ok(cond, msg) { if (cond) passed++; else fails.push(msg); }
function eq(actual, expected, msg) {
  ok(JSON.stringify(actual) === JSON.stringify(expected),
    msg + '\n      实际 ' + JSON.stringify(actual) + '\n      期望 ' + JSON.stringify(expected));
}

/* ---------- 假浏览器 + 假 GitHub ---------- */

function makeServer() {
  const srv = { gists: [], nextId: 1, token: 'good-token', calls: [], failStatus: 0 };
  srv.fetch = function (url, opts) {
    const method = (opts && opts.method) || 'GET';
    srv.calls.push(method + ' ' + url.replace(API, ''));
    const res = (status, body) => Promise.resolve({
      status, ok: status >= 200 && status < 300,
      json: () => Promise.resolve(body),
      text: () => Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body))
    });
    if (srv.failStatus) return res(srv.failStatus, { message: 'boom' });
    if (((opts && opts.headers) || {}).Authorization !== 'Bearer ' + srv.token) return res(401, { message: 'Bad credentials' });
    if (url === API + '/user') return res(200, { login: 'jingyi22' });
    if (url.indexOf(API + '/gists?') === 0) {
      return res(200, srv.gists.map((g) => ({ id: g.id, updated_at: g.updated_at, files: { [FILE]: { filename: FILE } } })));
    }
    if (url === API + '/gists' && method === 'POST') {
      const body = JSON.parse(opts.body);
      const g = { id: 'g' + srv.nextId++, updated_at: new Date().toISOString(), files: {} };
      Object.keys(body.files).forEach((f) => { g.files[f] = { content: body.files[f].content }; });
      srv.gists.push(g);
      return res(201, g);
    }
    const m = url.match(/\/gists\/([^/?]+)$/);
    if (m) {
      const g = srv.gists.find((x) => x.id === m[1]);
      if (!g) return res(404, { message: 'Not Found' });
      if (method === 'PATCH') {
        const body = JSON.parse(opts.body);
        Object.keys(body.files).forEach((f) => { g.files[f] = { content: body.files[f].content }; });
        g.updated_at = new Date().toISOString();
        return res(200, g);
      }
      return res(200, { id: g.id, files: g.files });
    }
    return res(404, { message: 'Not Found' });
  };
  srv.remoteState = function () { return JSON.parse(srv.gists[0].files[FILE].content); };
  return srv;
}

function makeEnv(srv, initialState) {
  const store = {};
  const timers = [];
  const listeners = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  const sandbox = {
    console,
    localStorage,
    navigator: { onLine: true },
    fetch: srv.fetch,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout: () => {},
    addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); },
    document: {
      readyState: 'loading',
      visibilityState: 'visible',
      addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); }
    }
  };
  sandbox.window = sandbox;
  sandbox.window.localStorage = localStorage;
  sandbox.App = {
    _s: initialState || {},
    state() { return this._s; },
    replaceState(obj, keepSession) { this._s = obj; this.replaced = (this.replaced || 0) + 1; this.keptSession = keepSession; }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'js/sync.js'), 'utf8'), sandbox, { filename: 'js/sync.js' });
  (listeners.DOMContentLoaded || []).forEach((fn) => fn());
  return {
    sandbox, store, timers,
    Sync: sandbox.Sync,
    flush() { const t = timers.splice(0); t.forEach((x) => x.fn()); }
  };
}

function state(over) {
  return Object.assign({
    v: 1, xp: 0, streak: 0, lastActive: '2026-12-29', hearts: 5, heartsAt: 0, dailyGoal: 50, todayXp: 0, todayDate: '2026-12-29',
    lessons: {}, q: {}, cards: {}, marks: {}, notes: {}, unlocked: {}, summarized: {},
    wrongSet: {}, wrongSetSeeded: true,
    settings: { sound: true, hearts: false, unlockAll: false, autoNext: false },
    stats: { correct: 0, wrong: 0, sessions: 0, reviews: 0, bestStreak: 0 },
    achievements: {}, hadMistake: false, heartsOff: true
  }, over || {});
}

/* ---------- 合并规则 ---------- */

const Sync0 = makeEnv(makeServer()).Sync;

(function mergeKeepsBothSides() {
  const a = state({
    xp: 120, streak: 3, todayXp: 20,
    lessons: { u01l1: { done: true, best: 0.6, attempts: 1, perfect: false, at: 100 } },
    q: { 'u01l1#3': { lvl: 0, due: 200, wrong: 1, att: 1, last: 100 } },
    cards: { 'u01l1#0': { level: 1, due: 300, seen: 2 } },
    marks: { 'u01l1#0': true },
    notes: { 'u01l1#0': '本机笔记' },
    stats: { correct: 10, wrong: 2, sessions: 3, reviews: 1, bestStreak: 3 }
  });
  const b = state({
    xp: 300, streak: 7, lastActive: '2026-12-30', todayXp: 40,
    lessons: {
      u01l1: { done: true, best: 1, attempts: 2, perfect: true, at: 500 },
      u02l1: { done: true, best: 0.8, attempts: 1, perfect: false, at: 400 }
    },
    q: {
      'u01l1#3': { lvl: 1, due: 900, wrong: 1, att: 2, last: 500 },
      'u02l1#1': { lvl: -1, due: 0, wrong: 0, att: 1, last: 400 }
    },
    cards: { 'u01l1#0': { level: 3, due: 800, seen: 5 }, 'u02l1#2': { level: 0, due: 100, seen: 1 } },
    marks: { 'u02l1#2': true },
    notes: { 'u02l1#2': '云端笔记' },
    stats: { correct: 40, wrong: 5, sessions: 9, reviews: 4, bestStreak: 7 }
  });
  const m = Sync0.merge(a, b, 1000, 2000); // 云端更新

  eq(m.lessons.u01l1, { done: true, best: 1, attempts: 2, perfect: true, at: 500 }, '课时：分数/次数取大、满分取或');
  eq(m.lessons.u02l1, b.lessons.u02l1, '课时：只在一侧的记录要保留');
  eq(m.q['u01l1#3'], b.q['u01l1#3'], '题目：以最近作答的一侧为准');
  eq(m.q['u02l1#1'], b.q['u02l1#1'], '题目：只在一侧的记录要保留');
  eq(m.cards['u01l1#0'], b.cards['u01l1#0'], '闪卡：看得多的一侧为准');
  eq(m.cards['u02l1#2'], b.cards['u02l1#2'], '闪卡：只在一侧的记录要保留');
  eq(Object.keys(m.marks).sort(), ['u01l1#0', 'u02l1#2'], '收藏：取并集');
  eq(Object.keys(m.notes).sort(), ['u01l1#0', 'u02l1#2'], '笔记：两侧不同内容都保留');
  eq(m.xp, 300, 'XP 取大');
  eq(m.streak, 7, '连对天数跟最近活动的一侧');
  eq(m.lastActive, '2026-12-30', 'lastActive 取新');
  eq(m.todayXp, 40, '同一天的今日 XP 取大');
  eq(m.stats, { correct: 40, wrong: 5, sessions: 9, reviews: 4, bestStreak: 7 }, '统计取大');
})();

(function mergeKeepsLocalSettingsAndNewerNote() {
  const a = state({ settings: { sound: false, hearts: false, unlockAll: true, autoNext: true }, notes: { n1: '本机写的' } });
  const b = state({ settings: { sound: true, hearts: true, unlockAll: false, autoNext: false }, notes: { n1: '云端写的' } });
  const m = Sync0.merge(a, b, 5000, 1000); // 本机更新
  eq(m.settings, a.settings, '设置永远保留本机的');
  eq(m.notes.n1, '本机写的', '同一条笔记冲突时保留最近活动一侧');
  const m2 = Sync0.merge(a, b, 1000, 5000); // 云端更新
  eq(m2.notes.n1, '云端写的', '云端更新时保留云端笔记');
})();

(function mergeWithEmptySide() {
  const remote = state({ xp: 900, lessons: { u03l1: { done: true, best: 1, attempts: 1, perfect: true, at: 9 } } });
  const m = Sync0.merge(state(), remote, Date.now(), 5000);
  eq(m.lessons, remote.lessons, '新设备：空进度合并后等于云端');
  eq(m.xp, 900, '新设备：XP 等于云端');
  const m2 = Sync0.merge(remote, state(), 5000, Date.now());
  eq(m2.lessons, remote.lessons, '云端为空时保留本机');
})();

(function mergeKeepsWrongSet() {
  const a = state({ wrongSet: { 'u01l1#2': { at: 100, n: 1, pick: '更大的评测看板' }, 'u02l1#0': { at: 50, n: 2, pick: '' } } });
  const b = state({ wrongSet: { 'u01l1#2': { at: 300, n: 3, pick: '更多标注人员' }, 'u03l1#1': { at: 200, n: 1, pick: '错误' } } });
  const m = Sync0.merge(a, b, 1000, 2000);
  eq(Object.keys(m.wrongSet).sort(), ['u01l1#2', 'u02l1#0', 'u03l1#1'], '错题集：两侧的题都要在');
  eq(m.wrongSet['u01l1#2'], { at: 300, n: 3, pick: '更多标注人员' }, '错题集：次数取大、时间取新、错选跟新的一侧');
  eq(m.wrongSet['u02l1#0'], a.wrongSet['u02l1#0'], '错题集：只在一侧的题原样保留');
  eq(m.wrongSetSeeded, true, '合并后不再重新补种');
})();

(function mergeIsStable() {
  const s = state({
    xp: 50,
    lessons: { u01l1: { done: true, best: 0.5, attempts: 2, perfect: false, at: 7 } },
    q: { 'u01l1#1': { lvl: 2, due: 5, wrong: 2, att: 4, last: 8 } },
    cards: { 'u01l1#0': { level: 2, due: 9, seen: 3 } },
    marks: { a: true }, notes: { a: 'x' }
  });
  const once = Sync0.merge(s, s, 1, 1);
  eq(once, s, '自己和自己合并不应改变内容');
})();

/* ---------- 云端文件格式 ---------- */

(function wrapper() {
  const w = JSON.parse(Sync0.wrap(state({ xp: 7 })));
  eq(w.app, 'evals-duo', '云端文件带 app 标记');
  eq(w.state.xp, 7, '云端文件带着进度');
  ok(typeof w.updatedAt === 'number' && w.updatedAt > 0, '云端文件带更新时间');
  eq(Sync0.parse(JSON.stringify(w)).state.xp, 7, '能读回自己写的文件');
  let threw = false;
  try { Sync0.parse('{"app":"别的"}'); } catch (e) { threw = e.kind === 'parse'; }
  ok(threw, '不是本应用的文件要报 parse 错');
  threw = false;
  try { Sync0.parse('not json'); } catch (e) { threw = e.kind === 'parse'; }
  ok(threw, '坏 JSON 要报 parse 错');
})();

/* ---------- 完整流程 ---------- */

const flowDone = (async function flow() {
  // 设备 A：第一次连接 → 云端没有 → 建一个私有 Gist
  const srv = makeServer();
  const A = makeEnv(srv, state({ xp: 40, lessons: { u01l1: { done: true, best: 1, attempts: 1, perfect: true, at: 10 } } }));
  const r1 = await A.Sync.connect('good-token');
  ok(r1.pushed && srv.gists.length === 1, '首次连接应新建一个 Gist');
  eq(srv.remoteState().state.xp, 40, '云端内容等于本机进度');
  ok(srv.gists[0].files[FILE], '云端文件名正确');
  ok(A.store['evals-duo-gist-token'] === 'good-token', 'token 存在本机');
  ok(A.Sync.describe().connected && A.Sync.describe().login === 'jingyi22', '连接后状态里带账号名');

  // 设备 B：全新进度 → 连接后应把云端进度拉下来
  const B = makeEnv(srv, state());
  const r2 = await B.Sync.connect('good-token');
  ok(r2.pulled && !r2.pushed, '新设备应只拉取、不回写');
  eq(B.sandbox.App.state().xp, 40, '新设备拿到了云端 XP');
  eq(B.sandbox.App.state().lessons.u01l1.done, true, '新设备拿到了云端课时记录');
  ok(B.sandbox.App.keptSession === true, '合并落库时保留进行中的课时');

  // 设备 B 学了一课 → 改动后自动上传
  B.sandbox.App._s.lessons.u02l1 = { done: true, best: 0.8, attempts: 1, perfect: false, at: 99 };
  B.sandbox.App._s.xp = 90;
  B.Sync.touch();
  ok(B.timers.length === 1 && B.timers[0].ms === 8000, '存盘后应安排一次延迟上传');
  B.flush();
  await new Promise((res) => setTimeout(res, 20));
  eq(srv.remoteState().state.lessons.u02l1.done, true, '设备 B 的新进度已上传');
  ok(srv.remoteState().state.lessons.u01l1.done === true, '设备 A 的进度没被覆盖掉');

  // 设备 A 再同步 → 两边都有
  const r3 = await A.Sync.sync();
  ok(r3.pulled, '设备 A 应拉到设备 B 的新进度');
  eq(A.sandbox.App.state().lessons.u02l1.done, true, '设备 A 拿到设备 B 的课时');
  eq(A.sandbox.App.state().xp, 90, '设备 A 的 XP 更新为较大的一侧');

  // 没有任何变化时不应回写
  const before = srv.calls.length;
  const r4 = await A.Sync.sync();
  ok(!r4.pushed && !r4.pulled, '两边一致时既不拉也不推');
  ok(srv.calls.length - before === 1, '一致时只发一次读请求');

  // token 错了
  const C = makeEnv(srv, state());
  let kind = '';
  try { await C.Sync.connect('wrong'); } catch (e) { kind = e.kind; }
  ok(kind === 'auth', '错误 token 应报 auth 错');
  ok(!C.store['evals-duo-gist-token'], '连接失败不应留下 token');
  ok(!C.Sync.describe().connected, '连接失败后仍是未连接');

  // 云端文件被改坏 → 报 parse 错，不动本机；强制覆盖后恢复
  srv.gists[0].files[FILE].content = '{ 坏文件';
  const before2 = JSON.stringify(A.sandbox.App.state());
  let k2 = '';
  try { await A.Sync.sync(); } catch (e) { k2 = e.kind; }
  ok(k2 === 'parse', '云端文件坏了应报 parse 错');
  eq(JSON.stringify(A.sandbox.App.state()), before2, '云端坏掉时本机进度不受影响');
  ok(A.Sync.describe().lastErrorKind === 'parse', '状态里记下错误类型');
  const r5 = await A.Sync.sync({ force: true });
  ok(r5.pushed, '强制覆盖应回写云端');
  eq(srv.remoteState().state.xp, 90, '强制覆盖后云端恢复成本机进度');

  // 清空进度后必须强行覆盖，否则会被云端合并回来
  A.sandbox.App._s = state();
  await A.Sync.sync({ force: true });
  eq(Object.keys(srv.remoteState().state.lessons).length, 0, '清空后云端也清空');

  // 离线/限流
  srv.failStatus = 403;
  const D = makeEnv(srv, state());
  let k3 = '';
  try { await D.Sync.connect('good-token'); } catch (e) { k3 = e.kind; }
  ok(k3 === 'auth', '403 应按权限/限流处理');
  srv.failStatus = 0;

  // 断开
  A.Sync.disconnect();
  ok(!A.Sync.describe().connected && !A.store['evals-duo-gist-token'], '断开后本机不再保存 token');
})().catch((e) => { fails.push('流程测试异常：' + (e && e.stack || e)); });

/* ---------- 结果 ---------- */

flowDone.then(function () {
  if (fails.length) {
    console.log('\n❌ 同步测试失败 ' + fails.length + ' 项：');
    fails.forEach((f) => console.log('  - ' + f));
    process.exit(1);
  }
  console.log('✅ 同步测试全部通过（' + passed + ' 项）');
});
