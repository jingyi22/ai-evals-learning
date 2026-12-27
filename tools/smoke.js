/* 浏览器内冒烟测试：把全部单元的全部课时自动跑一遍（在页面主世界执行）
   用法：cxb browser js "$(cat tools/smoke.js)" --tab <tab_id>   （先打开本地 index.html） */
var errors = [];
window.addEventListener('error', function (e) { errors.push('window.onerror: ' + e.message); });
var report = { lessons: [], bad: [], ach: [], autoSummaries: 0, shuffled: 0, unshuffled: 0 };
App.onAchievements = function (list) { list.forEach(function (a) { report.ach.push(a.id); }); };

/* 从全新状态开始，保证每次结果一致 */
Player.close();
while (!document.getElementById('modal').classList.contains('hidden')) App.closeModal();
App.resetState();

var st = App.state();
st.settings.autoNext = false;

/* 锁定单元可以手动放行 */
try {
  var u13 = App.unitById('u13');
  report.lockedBefore = !App.unitUnlocked(u13);
  App.unlockUnit('u13');
  report.unlockedAfter = App.unitUnlocked(u13);
  App.goto('path');
  report.unlockBtn = !!document.querySelector('[data-unlock]');
} catch (e) { report.unlock = 'EXC ' + e.message; }
st.settings.unlockAll = true;

function closeModals() {
  while (!document.getElementById('modal').classList.contains('hidden')) App.closeModal();
}
function displayOrder(sel) {
  return Array.prototype.map.call(document.querySelectorAll('#plBody ' + sel), function (b) { return +b.dataset.i; }).join(',');
}

function answerStep(step) {
  var body = document.getElementById('plBody');
  var act = document.getElementById('act');
  if (step.type === 'card') { act.click(); return true; }
  if (step.type === 'mc') {
    var n = step.options.length, ord = displayOrder('.opt'), id = [];
    for (var i = 0; i < n; i++) id.push(i);
    if (ord !== id.join(',')) report.shuffled++; else report.unshuffled++;
  }
  if (step.type === 'fill') {
    var f = [];
    for (var j = 0; j < step.options.length; j++) f.push(j);
    if (displayOrder('.tile') !== f.join(',')) report.shuffled++; else report.unshuffled++;
  }
  if (step.type === 'mc' || step.type === 'tf') {
    body.querySelector('.opt[data-i="' + step.a + '"]').click();
    act.click();
  } else if (step.type === 'fill') {
    body.querySelector('.tile[data-i="' + step.a + '"]').click();
    act.click();
  } else if (step.type === 'match') {
    step.pairs.forEach(function (p, i) {
      body.querySelector('.mitem[data-side="l"][data-i="' + i + '"]').click();
      body.querySelector('.mitem[data-side="r"][data-i="' + i + '"]').click();
    });
    act.click();
  } else if (step.type === 'order') {
    step.a.forEach(function (i) {
      document.querySelector('#pool .tile[data-i="' + i + '"]').click();
    });
    act.click();
  }
  return false;
}

function playRefs(refs, label) {
  var i = 0, guard = 0;
  while (guard++ < 3000) {
    if (document.getElementById('done')) {
      document.getElementById('done').click();
      if (document.querySelector('#modal .us')) report.autoSummaries++;
      closeModals();
      return 'ok';
    }
    var act = document.getElementById('act');
    if (!act) return 'no-act@' + i;
    if (i >= refs.length) return 'overflow@' + i;
    var ref = App.stepRef(refs[i].lessonId, refs[i].idx);
    var adv = answerStep(ref.step);
    if (!adv) document.getElementById('act').click();
    i++;
  }
  return 'guard';
}

var totalSteps = 0, cards = 0, questions = 0;
App.units().forEach(function (u) {
  (u.lessons || []).forEach(function (l) {
    l.steps.forEach(function (s) {
      totalSteps++;
      if (s.type === 'card') cards++; else questions++;
    });
    var refs = l.steps.map(function (s, i) { return { lessonId: l.id, idx: i }; });
    var res;
    try {
      Player.startLesson(l.id);
      res = playRefs(refs, l.id);
    } catch (e) {
      res = 'EXC ' + e.message + ' @ ' + (e.stack || '').split('\n')[1];
    }
    if (res !== 'ok') report.bad.push(l.id + ' → ' + res);
    report.lessons.push(l.id + ':' + res);
  });
});
report.summarized = Object.keys(App.state().summarized).length;

/* 错题本闭环：答错 → 未到期重练不计数 → 到期连对 3 次才移出 */
try {
  var l1 = App.lessonById('u01l1').lesson;
  var qi = l1.steps.findIndex(function (s) { return s.type !== 'card'; });
  Player.startLesson('u01l1');
  for (var k = 0; k < qi; k++) document.getElementById('act').click();
  var body = document.getElementById('plBody');
  var step = l1.steps[qi];
  var n = step.type === 'tf' ? 2 : step.options.length;
  body.querySelector('.opt[data-i="' + ((step.a + 1) % n) + '"]').click();
  document.getElementById('act').click();
  report.fbCard = !!document.getElementById('fbCard');
  report.heartsAfterWrong = App.state().hearts;
  Player.close();
  report.mistakes = App.mistakeRefs().length;
  var one = [{ lessonId: 'u01l1', idx: qi }];

  Player.startReview();
  report.reviewEarly = playRefs(one, 'review-early');
  report.lvlAfterEarly = App.qState('u01l1', qi).lvl;

  var lvlSeen = [];
  for (var t = 0; t < 3; t++) {
    App.state().q['u01l1#' + qi].due = 0;
    Player.startReview();
    report['reviewDue' + t] = playRefs(one, 'review-due');
    var e = App.qState('u01l1', qi);
    lvlSeen.push(e.lvl);
    if (e.lvl < 0) break;
  }
  report.lvlSeen = lvlSeen;
  report.mistakesAfterReview = App.mistakeRefs().length;
} catch (e) {
  report.review = 'EXC ' + e.message + ' @ ' + (e.stack || '').split('\n')[1];
}

/* 断点续学 */
try {
  Player.startLesson('u02l1');
  document.getElementById('act').click();
  report.sessionStep = App.loadSession() ? App.loadSession().i : null;
  document.getElementById('plClose').click();
  report.quitModal = !document.getElementById('modal').classList.contains('hidden');
  document.getElementById('mYes').click();
  report.sessionKept = !!App.loadSession();
  App.goto('path');
  report.resumeBanner = !!document.getElementById('rsGo');
  document.getElementById('rsGo').click();
  report.resumed = !document.getElementById('player').classList.contains('hidden') && !!document.getElementById('plBody');
  report.resumeStep = App.loadSession() ? App.loadSession().i : null;
  Player.close();
  report.sessionCleared = !App.loadSession();
} catch (e) { report.resume = 'EXC ' + e.message; }

/* 单元总结 + 脑图 + 收藏 / 笔记 */
try {
  App.openUnitSummary('u01', {});
  report.mmLessons = document.querySelectorAll('#mmHost .mm-lesson').length;
  report.mmLeaves = document.querySelectorAll('#mmHost .mm-leaf').length;
  report.mmLines = document.querySelectorAll('#mmHost .mm-line').length;
  var mm = document.querySelector('#mmHost .mm');
  report.mmSize = mm ? Math.round(mm.offsetWidth) + 'x' + Math.round(mm.offsetHeight) : null;
  document.querySelector('#mmHost .mm-leaf').click();
  report.mmCardOpened = !!document.querySelector('#modal .card-step');
  document.getElementById('cStar').click();
  report.marksAfterStar = App.markedItems().length;
  document.getElementById('cNote').click();
  document.getElementById('noteText').value = '测试笔记';
  document.getElementById('mYes').click();
  report.noteShown = !!document.querySelector('#modal .note-show');
  report.noteText = App.getNote(App.markedItems()[0].id);
  document.getElementById('mBack').click();
  report.backToSummary = !!document.querySelector('#modal .us') && document.querySelectorAll('#mmHost .mm-node').length > 0;
  report.ankiRows = App.ankiTsv().split('\n').length;
  closeModals();
} catch (e) { report.mm = 'EXC ' + e.message + ' @ ' + (e.stack || '').split('\n')[1]; }

/* 全文检索 */
try {
  App.goto('glossary');
  var gq = document.getElementById('gq');
  gq.value = '准确率';
  gq.dispatchEvent(new Event('input'));
  report.searchHits = document.querySelectorAll('.sr-item').length;
  report.searchMarks = document.querySelectorAll('.sr-item mark').length;
  report.searchKinds = Array.prototype.map.call(document.querySelectorAll('.sr-item .sr-kind'), function (x) { return x.textContent; }).join('|').slice(0, 80);
  report.searchHasCard = !!document.querySelector('[data-sr-card]');
  gq = document.getElementById('gq');
  gq.value = 'zzz-不存在';
  gq.dispatchEvent(new Event('input'));
  report.searchEmpty = !!document.querySelector('.empty');
} catch (e) { report.search = 'EXC ' + e.message; }

/* 四个标签页 + 闪卡 + 综合测验 */
try {
  ['path', 'review', 'glossary', 'profile'].forEach(function (t) { App.goto(t); });
  report.tabs = 'ok';
  Player.startCards();
  report.flash = !!document.getElementById('flash');
  report.flashIsButton = (document.getElementById('flash') || {}).tagName === 'BUTTON';
  var guard = 0;
  while (guard++ < 60 && !document.getElementById('done')) {
    var f = document.getElementById('flipBtn');
    if (f) f.click();
    var g = document.querySelector('[data-q="2"]');
    if (g) g.click();
  }
  report.flashDone = !!document.getElementById('done');
  if (document.getElementById('done')) document.getElementById('done').click();
  report.challengeRefs = App.challengeRefs(10).length;
  Player.startChallenge(10);
  report.challenge = (document.getElementById('plBody') || {}).innerText ? 'rendered' : 'empty';
  Player.close();
} catch (e) {
  report.misc = 'EXC ' + e.message;
}

/* 进度导入校验 */
try {
  report.import = ['不是 json', '[]', '{"xp":1}', '{"lessons":{}}'].map(function (raw) {
    try { App.importState(raw); return 'ok'; } catch (e) { return e.message; }
  });
} catch (e) { report.importErr = 'EXC ' + e.message; }

report.counts = { units: App.units().length, lessons: report.lessons.length, totalSteps: totalSteps, cards: cards, questions: questions };
report.errors = errors;
report.pwa = 'serviceWorker' in navigator;

/* 清场：恢复成全新状态 */
Player.close();
App.resetState();
App.goto('path');
closeModals();
report.afterReset = { xp: App.state().xp, mistakes: App.mistakeRefs().length, done: App.allDone(), summarized: Object.keys(App.state().summarized).length };
return report;
