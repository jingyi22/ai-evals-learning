/* 浏览器内冒烟测试 2：错题本 + 错题重练闭环 */
var st = App.state();
st.settings.autoNext = false;
var out = {};

var l1 = App.lessonById('u01l1').lesson;
var qi = l1.steps.findIndex(function (s) { return s.type !== 'card'; });
var step = l1.steps[qi];
Player.startLesson('u01l1');
for (var i = 0; i < qi; i++) document.getElementById('act').click();
var body = document.getElementById('plBody');
var n = step.type === 'tf' ? 2 : step.options.length;
body.querySelector('.opt[data-i="' + ((step.a + 1) % n) + '"]').click();
document.getElementById('act').click();
out.fb = (document.getElementById('fb').innerText || '').slice(0, 160);
out.heartsAfterWrong = App.state().hearts;
Player.close();

out.mistakes = App.mistakeRefs().length;
App.goto('review');
out.reviewText = (document.getElementById('main').innerText || '').slice(0, 500);

Player.startReview();
out.reviewTitle = (document.querySelector('.pl-title') || {}).innerText;
var refs = App.mistakeRefs().slice(0, 15).map(function (r) { return { lessonId: r.lesson.id, idx: r.idx }; });
var i2 = 0, guard = 0, res = 'guard';
while (guard++ < 200) {
  if (document.getElementById('done')) { document.getElementById('done').click(); res = 'ok'; break; }
  var act = document.getElementById('act');
  if (!act) { res = 'no-act@' + i2; break; }
  if (i2 >= refs.length) { res = 'overflow@' + i2; break; }
  var s = App.stepRef(refs[i2].lessonId, refs[i2].idx).step;
  var b = document.getElementById('plBody');
  if (s.type === 'card') { act.click(); }
  else {
    if (s.type === 'mc' || s.type === 'tf') b.querySelector('.opt[data-i="' + s.a + '"]').click();
    else if (s.type === 'fill') b.querySelector('.tile[data-i="' + s.a + '"]').click();
    else if (s.type === 'match') s.pairs.forEach(function (p, k) {
      b.querySelector('.mitem[data-side="l"][data-i="' + k + '"]').click();
      b.querySelector('.mitem[data-side="r"][data-i="' + k + '"]').click();
    });
    else if (s.type === 'order') s.a.forEach(function (k) { document.querySelector('#pool .tile[data-i="' + k + '"]').click(); });
    act.click();
    document.getElementById('act').click();
  }
  i2++;
}
out.play = res;
out.mistakesAfterReview = App.mistakeRefs().length;
out.xp = App.state().xp;

App.resetState();
App.goto('path');
out.afterReset = { xp: App.state().xp, mistakes: App.mistakeRefs().length, hearts: App.state().hearts };
return out;
