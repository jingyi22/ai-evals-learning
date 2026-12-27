/* check.js — 内容与引擎自检：node tools/check.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const sandbox = { window: {}, console };
sandbox.localStorage = {
  _d: {},
  getItem(k) { return this._d[k] || null; },
  setItem(k, v) { this._d[k] = String(v); }
};
sandbox.window.localStorage = sandbox.localStorage;
vm.createContext(sandbox);

function run(file) {
  const code = fs.readFileSync(path.join(root, file), 'utf8');
  vm.runInContext(code, sandbox, { filename: file });
}

run('js/core.js');
const dataDir = path.join(root, 'data');
for (const f of fs.readdirSync(dataDir).filter((f) => f.endsWith('.js')).sort()) {
  run('data/' + f);
}

const App = sandbox.window.App;
const units = App.units();
let errors = [];
let cards = 0, questions = 0, lessons = 0, terms = 0;
const seenIds = new Set();
const TYPES = ['card', 'mc', 'tf', 'fill', 'match', 'order'];

units.forEach((u) => {
  if (!u.id || !u.title) errors.push(`${u.id}: 缺少 id/title`);
  if (seenIds.has(u.id)) errors.push(`${u.id}: 单元 id 重复`);
  seenIds.add(u.id);
  if (!u.lessons || !u.lessons.length) errors.push(`${u.id}: 没有课时`);
  (u.lessons || []).forEach((l) => {
    lessons++;
    if (seenIds.has(l.id)) errors.push(`${l.id}: 课时 id 重复`);
    seenIds.add(l.id);
    if (!l.title || typeof l.xp !== 'number') errors.push(`${l.id}: 缺少 title/xp`);
    if (!['learn', 'quiz'].includes(l.kind)) errors.push(`${l.id}: kind 非法`);
    (l.steps || []).forEach((s, i) => {
      const at = `${l.id}#${i}`;
      if (!TYPES.includes(s.type)) { errors.push(`${at}: 未知题型 ${s.type}`); return; }
      if (s.type === 'card') {
        cards++;
        if (!s.title) errors.push(`${at}: 卡片缺 title`);
        return;
      }
      questions++;
      if (!s.q) errors.push(`${at}: 缺题干`);
      if (!s.why) errors.push(`${at}: 缺解析 why`);
      if (s.type === 'mc') {
        if (!Array.isArray(s.options) || s.options.length < 2) errors.push(`${at}: 选项不足`);
        if (!(Number.isInteger(s.a) && s.a >= 0 && s.a < (s.options || []).length)) errors.push(`${at}: 答案下标越界`);
        if (new Set(s.options).size !== s.options.length) errors.push(`${at}: 选项重复`);
      } else if (s.type === 'tf') {
        if (s.a !== 0 && s.a !== 1) errors.push(`${at}: tf 答案必须是 0/1`);
      } else if (s.type === 'fill') {
        if (!s.q.includes('___')) errors.push(`${at}: fill 题干缺少 ___`);
        if (!Array.isArray(s.options) || s.options.length < 2) errors.push(`${at}: 词库不足`);
        if (!(Number.isInteger(s.a) && s.a >= 0 && s.a < (s.options || []).length)) errors.push(`${at}: 答案下标越界`);
      } else if (s.type === 'match') {
        if (!Array.isArray(s.pairs) || s.pairs.length < 2) errors.push(`${at}: 配对不足`);
        (s.pairs || []).forEach((p) => { if (!Array.isArray(p) || p.length !== 2) errors.push(`${at}: 配对项格式错误`); });
      } else if (s.type === 'order') {
        if (!Array.isArray(s.items) || s.items.length < 2) errors.push(`${at}: 排序项不足`);
        const n = (s.items || []).length;
        const a = (s.a || []).slice().sort((x, y) => x - y).join(',');
        if (a !== [...Array(n).keys()].join(',')) errors.push(`${at}: 答案不是 0..n-1 的排列`);
      }
    });
    if (l.kind === 'quiz' && l.steps.some((s) => s.type === 'card')) errors.push(`${l.id}: 测验里不应有知识卡`);
    if (l.kind === 'learn' && !l.steps.some((s) => s.type === 'card')) errors.push(`${l.id}: 学习课缺少知识卡`);
    if (l.kind === 'learn') {
      const lq = (l.steps || []).filter((s) => s.type !== 'card').length;
      if (lq < 3) errors.push(`${l.id}: 学习课只有 ${lq} 道题（至少 3 道）`);
    }
  });
  (u.glossary || []).forEach((g) => {
    terms++;
    if (!g.t || !g.d) errors.push(`${u.id}: 术语缺 t/d`);
  });
  if (!u.summary) errors.push(`${u.id}: 缺 summary`);
  if (!u.keypoints || u.keypoints.length < 3) errors.push(`${u.id}: keypoints 少于 3 条`);
});

console.log(`单元 ${units.length} · 课时 ${lessons} · 知识卡 ${cards} · 题目 ${questions} · 术语 ${terms}`);
if (errors.length) {
  console.log('\n❌ 发现问题：');
  errors.forEach((e) => console.log('  - ' + e));
  process.exit(1);
}
console.log('✅ 全部通过');
