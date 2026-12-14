/* 浏览器内冒烟测试：把全部单元的全部课时自动跑一遍（在页面主世界执行） */
var errors = [];
window.addEventListener('error', function (e) { errors.push('window.onerror: ' + e.message); });

var st = App.state();
st.settings.autoNext = false;
st.settings.unlockAll = true;

function answerStep(step) {
  var body = document.getElementById('plBody');
  var act = document.getElementById('act');
  if (step.type === 'card') { act.click(); return true; }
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
    if (document.getElementById('done')) { document.getElementById('done').click(); return 'ok'; }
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

var report = { lessons: [], bad: [], counts: {} };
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

/* 错题本：故意答错一题，再走一遍错题重练 */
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
  Player.close();
  report.mistakes = App.mistakeRefs().length;
  Player.startReview();
  var refs = App.mistakeRefs().slice(0, 15).map(function (r) { return { lessonId: r.lesson.id, idx: r.idx }; });
  report.review = playRefs(refs, 'review');
  report.mistakesAfterReview = App.mistakeRefs().length;
} catch (e) {
  report.review = 'EXC ' + e.message;
}

/* 四个标签页 + 闪卡 + 综合测验 */
try {
  ['path', 'review', 'glossary', 'profile'].forEach(function (t) { App.goto(t); });
  report.tabs = 'ok';
  Player.startCards();
  report.flash = !!document.getElementById('flash');
  var guard = 0;
  while (guard++ < 60 && !document.getElementById('done')) {
    var f = document.getElementById('flipBtn');
    if (f) f.click();
    var g = document.querySelector('[data-q="2"]');
    if (g) g.click();
  }
  report.flashDone = !!document.getElementById('done');
  if (document.getElementById('done')) document.getElementById('done').click();
  Player.startChallenge(10);
  report.challenge = (document.getElementById('plBody') || {}).innerText ? 'rendered' : 'empty';
  Player.close();
} catch (e) {
  report.misc = 'EXC ' + e.message;
}

report.counts = { units: App.units().length, lessons: report.lessons.length, totalSteps: totalSteps, cards: cards, questions: questions };
report.errors = errors;
report.xp = App.state().xp;

/* 清场：恢复成全新状态 */
Player.close();
App.resetState();
App.goto('path');
report.afterReset = { xp: App.state().xp, mistakes: App.mistakeRefs().length, done: App.allDone ? App.allDone() : null };
return report;
