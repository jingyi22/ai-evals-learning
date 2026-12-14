/* player.js — 课程播放器：卡片、选择、判断、填空、配对、排序 */
(function () {
  'use strict';
  var esc = App.esc;
  var el = function (id) { return document.getElementById(id); };
  var session = null;

  /* ---------------- 会话启动 ---------------- */
  function begin(opts) {
    session = {
      mode: opts.mode,               // lesson | review | challenge
      title: opts.title,
      lessonId: opts.lessonId || null,
      steps: opts.steps.slice(),
      retry: [],
      i: 0,
      correct: 0,
      wrong: 0,
      startAt: Date.now(),
      cur: null
    };
    el('player').classList.remove('hidden');
    document.body.classList.add('playing');
    render();
  }

  function startLesson(lessonId) {
    var r = App.lessonById(lessonId);
    if (!r) return;
    if (App.heartsEmpty()) {
      App.toast('红心用完了，先做一次复习补回来');
      App.goto('review');
      return;
    }
    begin({
      mode: 'lesson',
      title: r.lesson.title,
      lessonId: lessonId,
      steps: r.lesson.steps.map(function (s, i) { return { lessonId: lessonId, idx: i }; })
    });
  }

  function startReview() {
    var refs = App.mistakeRefs().slice(0, 15);
    if (!refs.length) { App.toast('错题本是空的'); return; }
    begin({
      mode: 'review',
      title: '错题重练（' + refs.length + ' 题）',
      steps: refs.map(function (r) { return { lessonId: r.lesson.id, idx: r.idx }; })
    });
  }

  function startChallenge(n) {
    var pool = [];
    App.units().forEach(function (u) {
      if (App.unitProgress(u).done === 0) return;
      (u.lessons || []).forEach(function (l) {
        l.steps.forEach(function (s, i) {
          if (s.type !== 'card') pool.push({ lessonId: l.id, idx: i });
        });
      });
    });
    if (!pool.length) { App.toast('先完成一节课，再来综合测验'); return; }
    var picked = App.shuffle(pool).slice(0, n || 10);
    begin({ mode: 'challenge', title: '综合测验（' + picked.length + ' 题）', steps: picked });
  }

  /* ---------------- 渲染 ---------------- */
  function totalSteps() { return session.steps.length + session.retry.length; }
  function doneSteps() { return session.i; }

  function render() {
    var box = el('player');
    if (session.i >= session.steps.length) {
      if (session.retry.length) {
        session.steps = session.retry;
        session.retry = [];
        session.i = 0;
      } else {
        return renderResult();
      }
    }
    var item = session.steps[session.i];
    var ref = App.stepRef(item.lessonId, item.idx);
    if (!ref) { session.i++; return render(); }
    var step = ref.step;
    var pct = totalSteps() ? Math.round(doneSteps() / totalSteps() * 100) : 0;

    var html = '<div class="pl-top">' +
      '<button class="pl-close" id="plClose" aria-label="退出">✕</button>' +
      '<div class="pl-bar"><div class="pl-bar-fill" style="width:' + pct + '%"></div></div>' +
      '<div class="pl-title">' + esc(session.title) + '</div>' +
      '</div><div class="pl-body" id="plBody"></div><div class="pl-foot" id="plFoot"></div>';

    box.innerHTML = html;
    el('plClose').onclick = confirmQuit;
    renderStep(step, ref);
    el('plBody').scrollTop = 0;
  }

  function renderStep(step, ref) {
    var body = el('plBody'), foot = el('plFoot');
    var cur = { step: step, ref: ref, type: step.type, checked: false, correct: false, tries: 0 };
    session.cur = cur;

    if (step.type === 'card') {
      var c = '<div class="card-step">' +
        '<div class="chip">' + esc(step.tag || '知识点') + '</div>' +
        '<h2 class="card-title">' + esc(step.title) + '</h2>' +
        (step.body ? '<div class="card-body">' + step.body + '</div>' : '') +
        (step.bullets ? '<ul class="bullets">' + step.bullets.map(function (b) { return '<li>' + b + '</li>'; }).join('') + '</ul>' : '') +
        (step.example ? '<div class="callout example"><div class="callout-h">示例</div>' + step.example + '</div>' : '') +
        (step.warn ? '<div class="callout warn"><div class="callout-h">注意</div>' + step.warn + '</div>' : '') +
        (step.tip ? '<div class="callout tip"><div class="callout-h">记忆口诀</div>' + step.tip + '</div>' : '') +
        '</div>';
      body.innerHTML = c;
      foot.innerHTML = '<div class="fb hidden" id="fb"></div><button class="btn green wide" id="act">继续</button>';
      el('act').onclick = function () { advance(); };
      return;
    }

    var qhtml = '<div class="q-step"><div class="q-tag">' + esc(ref.unit.title) + ' · ' + esc(ref.lesson.title) + '</div>' +
      '<div class="q-text">' + esc(step.q) + '</div>';
    if (step.type === 'mc' || step.type === 'tf') {
      var opts = step.type === 'tf' ? ['正确', '错误'] : step.options;
      qhtml += '<div class="opts">' + opts.map(function (o, i) {
        return '<button class="opt" data-i="' + i + '"><span class="opt-key">' + (i + 1) + '</span><span class="opt-t">' + esc(o) + '</span></button>';
      }).join('') + '</div>';
    } else if (step.type === 'fill') {
      var blank = '<span class="blank" id="blank">' + (cur.choice == null ? '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;' : esc(step.options[cur.choice])) + '</span>';
      qhtml += '<div class="fill-sent">' + esc(step.q).replace('___', blank) + '</div>' +
        '<div class="bank">' + step.options.map(function (o, i) {
          return '<button class="tile" data-i="' + i + '">' + esc(o) + '</button>';
        }).join('') + '</div>';
    } else if (step.type === 'match') {
      var pairs = step.pairs;
      cur.left = App.shuffle(pairs.map(function (p, i) { return i; }));
      cur.right = App.shuffle(pairs.map(function (p, i) { return i; }));
      cur.matched = {};
      cur.selLeft = null;
      qhtml += '<div class="match"><div class="match-col">' +
        cur.left.map(function (pi) { return '<button class="mitem" data-side="l" data-i="' + pi + '">' + esc(pairs[pi][0]) + '</button>'; }).join('') +
        '</div><div class="match-col">' +
        cur.right.map(function (pi) { return '<button class="mitem" data-side="r" data-i="' + pi + '">' + esc(pairs[pi][1]) + '</button>'; }).join('') +
        '</div></div>';
    } else if (step.type === 'order') {
      cur.pool = App.shuffle(step.items.map(function (_, i) { return i; }));
      cur.order = [];
      qhtml += '<div class="order-picked" id="picked"></div><div class="bank" id="pool"></div>';
    }
    qhtml += '</div>';
    body.innerHTML = qhtml;
    foot.innerHTML = '<div class="fb hidden" id="fb"></div><button class="btn green wide" id="act" disabled>检查</button>';

    var act = el('act');
    act.onclick = onAct;

    if (step.type === 'mc' || step.type === 'tf') {
      body.querySelectorAll('.opt').forEach(function (b) {
        b.onclick = function () {
          if (cur.checked) return;
          body.querySelectorAll('.opt').forEach(function (x) { x.classList.remove('sel'); });
          b.classList.add('sel');
          cur.sel = +b.dataset.i;
          act.disabled = false;
          App.sfx('tap');
        };
      });
    } else if (step.type === 'fill') {
      body.querySelectorAll('.tile').forEach(function (b) {
        b.onclick = function () {
          if (cur.checked) return;
          cur.choice = +b.dataset.i;
          body.querySelectorAll('.tile').forEach(function (x) { x.classList.toggle('used', +x.dataset.i === cur.choice); });
          el('blank').textContent = step.options[cur.choice];
          el('blank').classList.add('filled');
          act.disabled = false;
          App.sfx('tap');
        };
      });
    } else if (step.type === 'match') {
      body.querySelectorAll('.mitem').forEach(function (b) {
        b.onclick = function () {
          if (cur.checked) return;
          var side = b.dataset.side, i = +b.dataset.i;
          if (cur.matched[i + side]) return;
          if (side === 'l') {
            body.querySelectorAll('.mitem[data-side="l"]').forEach(function (x) { x.classList.remove('sel'); });
            b.classList.add('sel');
            cur.selLeft = i;
          } else {
            if (cur.selLeft == null) { App.toast('先点左边的一项'); return; }
            var lb = body.querySelector('.mitem[data-side="l"][data-i="' + cur.selLeft + '"]');
            if (cur.selLeft === i) {
              cur.matched[i + 'l'] = true; cur.matched[i + 'r'] = true;
              lb.classList.add('ok'); b.classList.add('ok');
              lb.classList.remove('sel'); lb.disabled = true; b.disabled = true;
              cur.selLeft = null;
              App.sfx('tap');
            } else {
              cur.tries++;
              b.classList.add('bad');
              lb.classList.add('bad');
              setTimeout(function () { b.classList.remove('bad'); lb.classList.remove('bad'); }, 500);
              App.sfx('wrong');
            }
            if (Object.keys(cur.matched).length === step.pairs.length * 2) act.disabled = false;
          }
        };
      });
    } else if (step.type === 'order') {
      var paint = function () {
        el('picked').innerHTML = cur.order.map(function (i, k) {
          return '<button class="tile picked" data-k="' + k + '">' + esc(step.items[i]) + '</button>';
        }).join('') || '<span class="hint">按正确顺序依次点击下面的条目</span>';
        el('pool').innerHTML = cur.pool.map(function (i) {
          return '<button class="tile" data-i="' + i + '">' + esc(step.items[i]) + '</button>';
        }).join('');
        el('picked').querySelectorAll('.tile').forEach(function (b) {
          b.onclick = function () {
            if (cur.checked) return;
            var k = +b.dataset.k, item = cur.order[k];
            cur.order.splice(k, 1);
            cur.pool.push(item);
            paint(); App.sfx('tap');
          };
        });
        el('pool').querySelectorAll('.tile').forEach(function (b) {
          b.onclick = function () {
            if (cur.checked) return;
            var i = +b.dataset.i;
            cur.pool.splice(cur.pool.indexOf(i), 1);
            cur.order.push(i);
            paint(); App.sfx('tap');
          };
        });
        act.disabled = cur.order.length !== step.items.length;
      };
      paint();
    }
  }

  /* ---------------- 检查与反馈 ---------------- */
  function onAct() {
    var cur = session.cur;
    if (cur.checked) return advance();
    var step = cur.step, ok = false, answerText = '';
    if (step.type === 'mc' || step.type === 'tf') {
      ok = cur.sel === step.a;
      var opts = step.type === 'tf' ? ['正确', '错误'] : step.options;
      answerText = opts[step.a];
      document.querySelectorAll('#plBody .opt').forEach(function (b) {
        var i = +b.dataset.i;
        if (i === step.a) b.classList.add('ok');
        else if (b.classList.contains('sel')) b.classList.add('bad');
        b.disabled = true;
      });
    } else if (step.type === 'fill') {
      ok = cur.choice === step.a;
      answerText = step.options[step.a];
      document.querySelectorAll('#plBody .tile').forEach(function (b) {
        var i = +b.dataset.i;
        if (i === step.a) b.classList.add('ok');
        else if (b.classList.contains('used')) b.classList.add('bad');
        b.disabled = true;
      });
    } else if (step.type === 'match') {
      ok = cur.tries === 0;
      answerText = step.pairs.map(function (p) { return p[0] + ' → ' + p[1]; }).join('；');
    } else if (step.type === 'order') {
      ok = cur.order.join(',') === step.a.join(',');
      answerText = step.a.map(function (i) { return step.items[i]; }).join(' → ');
      document.querySelectorAll('#plBody .tile').forEach(function (b) { b.disabled = true; });
      if (!ok) {
        el('picked').innerHTML = step.a.map(function (i) {
          return '<button class="tile ok" disabled>' + esc(step.items[i]) + '</button>';
        }).join('');
      }
    }

    cur.checked = true;
    cur.correct = ok;
    if (ok) session.correct++; else session.wrong++;

    App.recordAnswer(cur.ref.lesson.id, cur.ref.idx, ok, { review: session.mode !== 'lesson' });
    if (!ok) {
      App.loseHeart();
      session.retry.push({ lessonId: cur.ref.lesson.id, idx: cur.ref.idx });
    }

    var fb = el('fb');
    fb.className = 'fb ' + (ok ? 'ok' : 'bad');
    fb.innerHTML = '<div class="fb-h">' + (ok ? '✅ 回答正确' : '❌ 再看看') + '</div>' +
      (!ok && answerText ? '<div class="fb-a">正确答案：' + esc(answerText) + '</div>' : '') +
      (step.why ? '<div class="fb-why">' + step.why + '</div>' : '');
    el('act').textContent = (session.i === session.steps.length - 1 && !session.retry.length) ? '完成' : '继续';
    el('act').disabled = false;
    App.sfx(ok ? 'correct' : 'wrong');

    if (ok && App.state().settings.autoNext) {
      setTimeout(function () { if (session && session.cur === cur) advance(); }, 1400);
    }
  }

  function advance() {
    session.i++;
    render();
  }

  function confirmQuit() {
    if (session.mode !== 'lesson' && session.i === 0) return close();
    App.confirm('退出本节课？', '本次进度不会保存。', '退出', '继续学习', function (yes) { if (yes) close(); });
  }
  function close() {
    el('player').classList.add('hidden');
    el('player').innerHTML = '';
    document.body.classList.remove('playing');
    session = null;
    App.refresh();
  }

  function fmtTime(ms) {
    var s = Math.round(ms / 1000), m = Math.floor(s / 60);
    return m + ':' + (s % 60 < 10 ? '0' : '') + (s % 60);
  }

  function renderResult() {
    var total = session.correct + session.wrong;
    var acc = total ? session.correct / total : 1;
    var secs = Date.now() - session.startAt;
    var res;
    if (session.mode === 'lesson') res = App.finishLesson(session.lessonId, { acc: acc });
    else res = App.finishReview({ correct: session.correct, total: total });

    var msg = acc === 1 ? '全对！这一节你已经吃透了。' :
      acc >= 0.8 ? '很稳，错的题已经排进错题本。' :
        acc >= 0.6 ? '基本掌握，过两天再复习一次会更牢。' : '别急，评测本来就是靠反复看数据学会的。';

    el('player').innerHTML = '<div class="result">' +
      '<div class="result-icon">' + (acc >= 0.8 ? '🎉' : '💪') + '</div>' +
      '<h2>' + esc(session.title) + ' · 完成</h2>' +
      '<div class="stats-row">' +
      '<div class="stat"><div class="stat-val">+' + res.xp + '</div><div class="stat-lbl">XP</div></div>' +
      '<div class="stat"><div class="stat-val">' + Math.round(acc * 100) + '%</div><div class="stat-lbl">正确率</div></div>' +
      '<div class="stat"><div class="stat-val">' + fmtTime(secs) + '</div><div class="stat-lbl">用时</div></div>' +
      '</div>' +
      '<div class="result-msg">' + msg + '</div>' +
      (session.wrong ? '<div class="result-sub">答错 ' + session.wrong + ' 次，已加入错题本，稍后在「复习」里重练。</div>' : '') +
      '<button class="btn green wide" id="done">继续</button>' +
      '</div>';
    el('done').onclick = close;
    App.sfx('done');
    App.checkAchievements();
  }

  /* ---------------- 闪卡 ---------------- */
  function startCards(list) {
    var cards = (list && list.length) ? list : App.dueCards().concat(App.newCards(8));
    if (!cards.length) { App.toast('今天没有到期的闪卡'); return; }
    var st = { cards: cards.slice(0, 20), i: 0, flipped: false };
    var box = el('player');
    box.classList.remove('hidden');
    document.body.classList.add('playing');

    function paint() {
      if (st.i >= st.cards.length) {
        App.state().stats.reviews++;
        App.touchStreak();
        App.addXp(10);
        box.innerHTML = '<div class="result"><div class="result-icon">🗂️</div><h2>闪卡复习完成</h2>' +
          '<div class="stats-row"><div class="stat"><div class="stat-val">+' + 10 + '</div><div class="stat-lbl">XP</div></div>' +
          '<div class="stat"><div class="stat-val">' + st.cards.length + '</div><div class="stat-lbl">张卡片</div></div></div>' +
          '<button class="btn green wide" id="done">继续</button></div>';
        el('done').onclick = function () { close(); };
        App.sfx('done');
        return;
      }
      var g = st.cards[st.i];
      box.innerHTML = '<div class="pl-top"><button class="pl-close" id="plClose">✕</button>' +
        '<div class="pl-bar"><div class="pl-bar-fill" style="width:' + Math.round(st.i / st.cards.length * 100) + '%"></div></div>' +
        '<div class="pl-title">闪卡 ' + (st.i + 1) + '/' + st.cards.length + '</div></div>' +
        '<div class="pl-body"><div class="flash' + (st.flipped ? ' flipped' : '') + '" id="flash">' +
        '<div class="flash-side front"><div class="flash-unit">' + esc(g.unitTitle) + '</div>' +
        '<div class="flash-term">' + esc(g.t) + '</div>' +
        (g.en ? '<div class="flash-en">' + esc(g.en) + '</div>' : '') +
        '<div class="flash-hint">点击卡片查看定义</div></div>' +
        '<div class="flash-side back"><div class="flash-unit">' + esc(g.t) + '</div><div class="flash-def">' + esc(g.d) + '</div></div>' +
        '</div></div>' +
        '<div class="pl-foot">' + (st.flipped
          ? '<div class="grade-row"><button class="btn red" data-q="0">忘了</button><button class="btn yellow" data-q="1">有点难</button><button class="btn green" data-q="2">记住了</button></div>'
          : '<button class="btn blue wide" id="flipBtn">看答案</button>') + '</div>';
      el('plClose').onclick = close;
      var flip = function () { st.flipped = true; App.sfx('tap'); paint(); };
      el('flash').onclick = flip;
      var fb = el('flipBtn');
      if (fb) fb.onclick = flip;
      box.querySelectorAll('[data-q]').forEach(function (b) {
        b.onclick = function () {
          App.gradeCard(g.id, +b.dataset.q);
          st.i++; st.flipped = false;
          App.sfx('tap');
          paint();
        };
      });
    }
    paint();
  }

  window.Player = {
    startLesson: startLesson,
    startReview: startReview,
    startChallenge: startChallenge,
    startCards: startCards,
    close: close
  };
})();
