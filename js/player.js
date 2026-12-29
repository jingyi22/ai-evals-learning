/* player.js — 课程播放器：卡片、选择、判断、填空、配对、排序、错题重练、综合测验、闪卡 */
(function () {
  'use strict';
  var esc = App.esc;
  var el = function (id) { return document.getElementById(id); };
  var session = null;
  var REVIEW_MAX = 20;

  function seq(n) { var a = [], i; for (i = 0; i < n; i++) a.push(i); return a; }

  /* ---------------- 公共片段 ---------------- */
  function cardHtml(step) {
    return '<div class="card-step">' +
      '<div class="chip">' + esc(step.tag || '知识点') + '</div>' +
      '<h2 class="card-title">' + esc(step.title) + '</h2>' +
      (step.body ? '<div class="card-body">' + step.body + '</div>' : '') +
      (step.bullets ? '<ul class="bullets">' + step.bullets.map(function (b) { return '<li>' + b + '</li>'; }).join('') + '</ul>' : '') +
      (step.example ? '<div class="callout example"><div class="callout-h">示例</div>' + step.example + '</div>' : '') +
      (step.warn ? '<div class="callout warn"><div class="callout-h">注意</div>' + step.warn + '</div>' : '') +
      (step.tip ? '<div class="callout tip"><div class="callout-h">记忆口诀</div>' + step.tip + '</div>' : '') +
      '</div>';
  }
  function paintStar(b, on) {
    if (!b) return;
    b.textContent = on ? '★ 已收藏' : '☆ 收藏';
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.classList.toggle('on', on);
  }
  // 错题回看：找同一课时里这道题之前最近的一张知识卡
  function nearestCard(lessonId, idx) {
    var r = App.lessonById(lessonId);
    if (!r) return -1;
    for (var i = idx - 1; i >= 0; i--) if (r.lesson.steps[i].type === 'card') return i;
    return -1;
  }

  /* ---------------- 会话启动 ---------------- */
  function begin(opts) {
    session = {
      mode: opts.mode,               // lesson | review | challenge
      title: opts.title,
      lessonId: opts.lessonId || null,
      steps: opts.steps.slice(),
      retry: [],
      i: 0,
      view: null,                    // 回看模式：正在重温第几步（null 表示没在回看）
      correct: 0,
      wrong: 0,
      startAt: Date.now(),
      cur: null
    };
    persist();
    el('player').classList.remove('hidden');
    document.body.classList.add('playing');
    render();
  }

  function persist() {
    if (!session) return;
    App.saveSession({
      mode: session.mode, title: session.title, lessonId: session.lessonId,
      steps: session.steps, retry: session.retry, i: session.i,
      correct: session.correct, wrong: session.wrong, startAt: session.startAt
    });
  }

  function resume() {
    var s = App.loadSession();
    if (!s) { App.toast('没有可以接着学的课时'); return false; }
    var ok = s.steps.every(function (it) { return !!(it && App.stepRef(it.lessonId, it.idx)); });
    if (!ok) { App.clearSession(); App.toast('上次的课时内容有变化，请重新开始'); return false; }
    session = {
      mode: s.mode, title: s.title, lessonId: s.lessonId || null,
      steps: s.steps.slice(), retry: (s.retry || []).slice(), i: s.i || 0, view: null,
      correct: s.correct || 0, wrong: s.wrong || 0, startAt: s.startAt || Date.now(), cur: null
    };
    el('player').classList.remove('hidden');
    document.body.classList.add('playing');
    render();
    return true;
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

  // 错题重练：到期的排在前面；没到期的也能练，但不计入进度
  function startReview(limit) {
    var refs = App.mistakeRefs().slice(0, limit || REVIEW_MAX);
    if (!refs.length) { App.toast('错题本是空的'); return; }
    begin({
      mode: 'review',
      title: '错题重练（' + refs.length + ' 题）',
      steps: refs.map(function (r) { return { lessonId: r.lesson.id, idx: r.idx }; })
    });
  }

  function startChallenge(n) {
    var picked = App.challengeRefs(n || 10);
    if (!picked.length) { App.toast('先完成一节课，再来综合测验'); return; }
    begin({ mode: 'challenge', title: '综合测验（' + picked.length + ' 题）', steps: picked });
  }

  // 错题集重做：全部或指定的几题（keys 为空就全部）
  function startWrongSet(keys) {
    var all = App.wrongSetRefs();
    var list = keys && keys.length ? all.filter(function (r) { return keys.indexOf(r.key) >= 0; }) : all;
    if (!list.length) { App.toast('错题集是空的'); return; }
    begin({
      mode: 'review',
      title: '错题集重做（' + list.length + ' 题）',
      steps: list.map(function (r) { return { lessonId: r.lesson.id, idx: r.idx }; })
    });
  }

  /* ---------------- 渲染 ---------------- */
  function totalSteps() { return session.steps.length + session.retry.length; }
  function doneSteps() { return session.i; }

  function render() {
    var box = el('player');
    if (session.view != null && session.view >= session.steps.length) session.view = null;
    if (session.view == null && session.i >= session.steps.length) {
      if (session.retry.length) {
        session.steps = session.retry;
        session.retry = [];
        session.i = 0;
        persist();
      } else {
        return renderResult();
      }
    }
    var inView = session.view != null;
    var item = session.steps[inView ? session.view : session.i];
    var ref = App.stepRef(item.lessonId, item.idx);
    if (!ref) { if (inView) session.view = null; else session.i++; return render(); }
    var step = ref.step;
    var pct = totalSteps() ? Math.round(doneSteps() / totalSteps() * 100) : 0;

    var html = '<div class="pl-top">' +
      '<button class="pl-close" id="plClose" aria-label="退出">✕</button>' +
      '<div class="pl-bar" role="progressbar" aria-label="本节进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><div class="pl-bar-fill" style="width:' + pct + '%"></div></div>' +
      '<div class="pl-title">' + esc(session.title) + (inView ? ' · 回看中' : '') + '</div>' +
      '</div><div class="pl-body" id="plBody"></div><div class="pl-foot" id="plFoot"></div>';

    box.innerHTML = html;
    el('plClose').onclick = confirmQuit;
    if (inView) renderReview(step, ref); else renderStep(step, ref);
    el('plBody').scrollTop = 0;
  }

  /* ---------------- 后退：回看已经走过的步骤（只读，不重复计分） ---------------- */
  function backBtn() {
    return session.i > 0 ? '<button class="btn ghost" id="plBack" aria-label="回看上一步">← 上一步</button>' : '';
  }
  function wireBack() {
    var b = el('plBack');
    if (b) b.onclick = goBack;
  }
  function goBack() {
    if (session.view == null) {
      if (session.i <= 0) return;
      session.view = session.i - 1;
    } else if (session.view > 0) {
      session.view--;
    } else return;
    App.sfx('tap');
    render();
  }
  function goForward() {
    if (session.view == null) return;
    if (session.view < session.i - 1) { session.view++; App.sfx('tap'); render(); }
    else { session.view = null; render(); }
  }
  function answerText(step) {
    if (step.type === 'mc' || step.type === 'tf') return (step.type === 'tf' ? ['正确', '错误'] : step.options)[step.a];
    if (step.type === 'fill') return step.options[step.a];
    if (step.type === 'match') return step.pairs.map(function (p) { return p[0] + ' → ' + p[1]; }).join('；');
    return step.a.map(function (i) { return step.items[i]; }).join(' → ');
  }
  function cardBody(step, ref) {
    var cid = 'card:' + ref.lesson.id + '#' + ref.idx;
    var note = App.getNote(cid);
    el('plBody').innerHTML = cardHtml(step) +
      '<div class="card-tools">' +
      '<button class="tool" id="cStar" aria-pressed="' + (App.isMarked(cid) ? 'true' : 'false') + '">' + (App.isMarked(cid) ? '★ 已收藏' : '☆ 收藏') + '</button>' +
      '<button class="tool" id="cNote">' + (note ? '📝 改笔记' : '📝 记笔记') + '</button>' +
      '</div>' +
      (note ? '<div class="note-show"><b>我的笔记</b><span>' + esc(note) + '</span></div>' : '');
    el('cStar').onclick = function () { paintStar(el('cStar'), App.toggleMark(cid)); };
    el('cNote').onclick = function () { App.openNote(cid, step.title, rerender); };
  }
  function renderReview(step, ref) {
    var body = el('plBody'), foot = el('plFoot');
    session.cur = null;   // 回看时不参与答题

    if (step.type === 'card') {
      cardBody(step, ref);
    } else {
      var html = '<div class="q-step"><div class="q-tag">' + esc(ref.unit.title) + ' · ' + esc(ref.lesson.title) + ' · 回看</div>' +
        '<div class="q-text">' + esc(step.q) + '</div>';
      if (step.type === 'mc' || step.type === 'tf') {
        var opts = step.type === 'tf' ? ['正确', '错误'] : step.options;
        html += '<div class="opts">' + opts.map(function (t, i) {
          return '<div class="opt' + (i === step.a ? ' ok' : '') + '"><span class="opt-key">' + (i + 1) + '</span><span class="opt-t">' + esc(t) + '</span></div>';
        }).join('') + '</div>';
      } else if (step.type === 'fill') {
        html += '<div class="fill-sent">' + esc(step.q).replace('___', '<span class="blank filled">' + esc(step.options[step.a]) + '</span>') + '</div>';
      } else if (step.type === 'match') {
        html += '<div class="rv-list">' + step.pairs.map(function (p) {
          return '<div class="rv-row"><span>' + esc(p[0]) + '</span><b>→</b><span>' + esc(p[1]) + '</span></div>';
        }).join('') + '</div>';
      } else {
        html += '<div class="rv-list">' + step.a.map(function (i, k) {
          return '<div class="rv-row"><b>' + (k + 1) + '.</b><span>' + esc(step.items[i]) + '</span></div>';
        }).join('') + '</div>';
      }
      var cardIdx = nearestCard(ref.lesson.id, ref.idx);
      html += '<div class="rv-ans"><b>正确答案：</b>' + esc(answerText(step)) + '</div>' +
        (step.why ? '<div class="rv-why">' + step.why + '</div>' : '') +
        (cardIdx >= 0 ? '<button class="tool" id="rvCard">📖 回看知识卡</button>' : '') +
        '</div>';
      body.innerHTML = html;
      var rc = el('rvCard');
      if (rc) rc.onclick = function () { App.openCard(ref.lesson.id, cardIdx); };
    }

    foot.innerHTML = '<div class="pl-nav">' +
      (session.view > 0 ? '<button class="btn ghost" id="plBack" aria-label="回看更早一步">← 上一步</button>' : '') +
      (session.view < session.i - 1 ? '<button class="btn ghost" id="plFwd" aria-label="回看下一步">下一步 →</button>' : '') +
      '<button class="btn green" id="act">继续学习</button></div>';
    wireBack();
    var fw = el('plFwd');
    if (fw) fw.onclick = goForward;
    el('act').onclick = function () { session.view = null; render(); };
  }

  function rerender() {
    var top = el('plBody') ? el('plBody').scrollTop : 0;
    render();
    if (el('plBody')) el('plBody').scrollTop = top;
  }

  function renderStep(step, ref) {
    var body = el('plBody'), foot = el('plFoot');
    var cur = { step: step, ref: ref, type: step.type, checked: false, correct: false, tries: 0 };
    session.cur = cur;

    if (step.type === 'card') {
      cardBody(step, ref);
      foot.innerHTML = '<div class="fb hidden" id="fb" role="status" aria-live="polite"></div>' +
        '<div class="pl-nav">' + backBtn() + '<button class="btn green" id="act">继续</button></div>';
      el('act').onclick = function () { advance(); };
      wireBack();
      return;
    }

    var qhtml = '<div class="q-step"><div class="q-tag">' + esc(ref.unit.title) + ' · ' + esc(ref.lesson.title) + '</div>' +
      '<div class="q-text">' + esc(step.q) + '</div>';
    if (step.type === 'mc' || step.type === 'tf') {
      var opts = step.type === 'tf' ? ['正确', '错误'] : step.options;
      // 选择题选项乱序显示（data-i 仍是原始下标，判断/改错保持「正确 / 错误」顺序）
      var order = step.type === 'tf' ? seq(opts.length) : App.shuffle(seq(opts.length));
      qhtml += '<div class="opts" role="group" aria-label="选项">' + order.map(function (i, k) {
        return '<button class="opt" data-i="' + i + '" aria-pressed="false"><span class="opt-key">' + (k + 1) + '</span><span class="opt-t">' + esc(opts[i]) + '</span></button>';
      }).join('') + '</div>';
    } else if (step.type === 'fill') {
      var blank = '<span class="blank" id="blank">' + (cur.choice == null ? '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;' : esc(step.options[cur.choice])) + '</span>';
      qhtml += '<div class="fill-sent">' + esc(step.q).replace('___', blank) + '</div>' +
        '<div class="bank" role="group" aria-label="词库">' + App.shuffle(seq(step.options.length)).map(function (i) {
          return '<button class="tile" data-i="' + i + '">' + esc(step.options[i]) + '</button>';
        }).join('') + '</div>';
    } else if (step.type === 'match') {
      var pairs = step.pairs;
      cur.left = App.shuffle(seq(pairs.length));
      cur.right = App.shuffle(seq(pairs.length));
      cur.matched = {};
      cur.selLeft = null;
      qhtml += '<div class="match"><div class="match-col">' +
        cur.left.map(function (pi) { return '<button class="mitem" data-side="l" data-i="' + pi + '" aria-pressed="false">' + esc(pairs[pi][0]) + '</button>'; }).join('') +
        '</div><div class="match-col">' +
        cur.right.map(function (pi) { return '<button class="mitem" data-side="r" data-i="' + pi + '">' + esc(pairs[pi][1]) + '</button>'; }).join('') +
        '</div></div>';
    } else if (step.type === 'order') {
      cur.pool = App.shuffle(seq(step.items.length));
      cur.order = [];
      qhtml += '<div class="order-picked" id="picked"></div><div class="bank" id="pool"></div>';
    }
    qhtml += '</div>';
    body.innerHTML = qhtml;
    foot.innerHTML = '<div class="fb hidden" id="fb" role="status" aria-live="polite"></div>' +
      '<div class="pl-nav">' + backBtn() + '<button class="btn green" id="act" disabled>检查</button></div>';

    var act = el('act');
    act.onclick = onAct;
    wireBack();

    if (step.type === 'mc' || step.type === 'tf') {
      body.querySelectorAll('.opt').forEach(function (b) {
        b.onclick = function () {
          if (cur.checked) return;
          body.querySelectorAll('.opt').forEach(function (x) { x.classList.remove('sel'); x.setAttribute('aria-pressed', 'false'); });
          b.classList.add('sel');
          b.setAttribute('aria-pressed', 'true');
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
            body.querySelectorAll('.mitem[data-side="l"]').forEach(function (x) { x.classList.remove('sel'); x.setAttribute('aria-pressed', 'false'); });
            b.classList.add('sel');
            b.setAttribute('aria-pressed', 'true');
            cur.selLeft = i;
          } else {
            if (cur.selLeft == null) { App.toast('先点左边的一项'); return; }
            var lb = body.querySelector('.mitem[data-side="l"][data-i="' + cur.selLeft + '"]');
            if (cur.selLeft === i) {
              cur.matched[i + 'l'] = true; cur.matched[i + 'r'] = true;
              lb.classList.add('ok'); b.classList.add('ok');
              lb.classList.remove('sel'); lb.setAttribute('aria-pressed', 'false');
              lb.disabled = true; b.disabled = true;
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
    var step = cur.step, ok = false, pick = '';
    if (step.type === 'mc' || step.type === 'tf') {
      var opts = step.type === 'tf' ? ['正确', '错误'] : step.options;
      ok = cur.sel === step.a;
      if (cur.sel != null) pick = opts[cur.sel];   // 记下当时选错的答案，进错题集时显示
      document.querySelectorAll('#plBody .opt').forEach(function (b) {
        var i = +b.dataset.i;
        if (i === step.a) b.classList.add('ok');
        else if (b.classList.contains('sel')) b.classList.add('bad');
        b.disabled = true;
      });
    } else if (step.type === 'fill') {
      ok = cur.choice === step.a;
      if (cur.choice != null) pick = step.options[cur.choice];
      document.querySelectorAll('#plBody .tile').forEach(function (b) {
        var i = +b.dataset.i;
        if (i === step.a) b.classList.add('ok');
        else if (b.classList.contains('used')) b.classList.add('bad');
        b.disabled = true;
      });
    } else if (step.type === 'match') {
      ok = cur.tries === 0;
    } else if (step.type === 'order') {
      ok = cur.order.join(',') === step.a.join(',');
      document.querySelectorAll('#plBody .tile').forEach(function (b) { b.disabled = true; });
      if (!ok) {
        el('picked').innerHTML = step.a.map(function (i) {
          return '<button class="tile ok" disabled>' + esc(step.items[i]) + '</button>';
        }).join('');
      }
    }

    var answer = answerText(step);
    cur.checked = true;
    cur.correct = ok;
    if (ok) session.correct++; else session.wrong++;

    var rec = App.recordAnswer(cur.ref.lesson.id, cur.ref.idx, ok, { review: session.mode !== 'lesson', pick: pick });
    if (!ok) {
      App.loseHeart();
      session.retry.push({ lessonId: cur.ref.lesson.id, idx: cur.ref.idx });
    }

    var fb = el('fb');
    fb.className = 'fb ' + (ok ? 'ok' : 'bad');
    var html = '<div class="fb-h">' + (ok ? '✅ 回答正确' : '❌ 再看看') + '</div>' +
      (!ok && answer ? '<div class="fb-a">正确答案：' + esc(answer) + '</div>' : '') +
      (step.why ? '<div class="fb-why">' + step.why + '</div>' : '');
    var cardIdx = -1;
    if (!ok) {
      cardIdx = nearestCard(cur.ref.lesson.id, cur.ref.idx);
      if (cardIdx >= 0) html += '<button class="tool" id="fbCard">📖 回看知识卡</button>';
    } else if (rec.graduated) {
      html += '<div class="fb-note">🎉 这道题已经掌握，移出错题本。</div>';
    } else if (session.mode !== 'lesson' && !rec.changed && rec.lvl >= 0) {
      html += '<div class="fb-note">这题还没到期，这次练习不计入进度。</div>';
    }
    fb.innerHTML = html;
    el('act').textContent = (session.i === session.steps.length - 1 && !session.retry.length) ? '完成' : '继续';
    el('act').disabled = false;
    App.sfx(ok ? 'correct' : 'wrong');
    if (cardIdx >= 0) {
      el('fbCard').onclick = function () { App.openCard(cur.ref.lesson.id, cardIdx); };
    }
    persist();

    if (ok && App.state().settings.autoNext) {
      setTimeout(function () { if (session && session.cur === cur) advance(); }, 1400);
    }
  }

  function advance() {
    session.i++;
    persist();
    render();
  }

  // keep = true：中途退出但保留进度，之后可以从「学习」页接着学
  function confirmQuit() {
    if (session.mode !== 'lesson' && session.i === 0) return close(false);
    App.confirm('退出本节课？', '进度会保留在「学习」页顶部，随时可以接着学。', '退出', '继续学习', function (yes) { if (yes) close(true); });
  }
  function close(keep) {
    // 闪卡等没有 session 的场景不会误删「稍后继续」的课时进度
    if (!keep && session) App.clearSession();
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
    var res, pendingUnit = null;
    if (session.mode === 'lesson') {
      res = App.finishLesson(session.lessonId, { acc: acc });
      var r = App.lessonById(session.lessonId);
      // 整个单元第一次学完：自动弹出单元总结
      if (r && App.unitComplete(r.unit) && !App.state().summarized[r.unit.id]) pendingUnit = r.unit.id;
    } else {
      res = App.finishReview({ correct: session.correct, total: total });
    }
    App.clearSession();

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
      (session.wrong ? '<div class="result-sub">答错 ' + session.wrong + ' 次，已加入错题本，之后在「复习」里重练。</div>' : '') +
      (pendingUnit ? '<div class="result-sub">🎉 单元 ' + esc(App.unitById(pendingUnit).num) + ' 全部学完，点「继续」看单元总结和知识脑图。</div>' : '') +
      '<button class="btn green wide" id="done">继续</button>' +
      '</div>';
    el('done').onclick = function () {
      close(false);
      if (pendingUnit) App.openUnitSummary(pendingUnit, { auto: true });
    };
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
        el('done').onclick = function () { close(false); };
        App.sfx('done');
        return;
      }
      var g = st.cards[st.i];
      var mid = 'term:' + g.id;
      var pct = Math.round(st.i / st.cards.length * 100);
      box.innerHTML = '<div class="pl-top"><button class="pl-close" id="plClose" aria-label="退出闪卡">✕</button>' +
        '<div class="pl-bar" role="progressbar" aria-label="闪卡进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><div class="pl-bar-fill" style="width:' + pct + '%"></div></div>' +
        '<div class="pl-title">闪卡 ' + (st.i + 1) + '/' + st.cards.length + '</div></div>' +
        '<div class="pl-body"><div class="flash-tools">' +
        '<button class="tool" id="fStar" aria-pressed="' + (App.isMarked(mid) ? 'true' : 'false') + '">' + (App.isMarked(mid) ? '★ 已收藏' : '☆ 收藏') + '</button>' +
        '<button class="tool" id="fSpeak">🔊 朗读</button></div>' +
        '<button type="button" class="flash' + (st.flipped ? ' flipped' : '') + '" id="flash" aria-label="' +
        (st.flipped ? '定义：' + esc(g.d) : esc(g.t) + '，点击查看定义') + '">' +
        '<span class="flash-side front"><span class="flash-unit">' + esc(g.unitTitle) + '</span>' +
        '<span class="flash-term">' + esc(g.t) + '</span>' +
        (g.en ? '<span class="flash-en">' + esc(g.en) + '</span>' : '') +
        '<span class="flash-hint">点击卡片查看定义</span></span>' +
        '<span class="flash-side back"><span class="flash-unit">' + esc(g.t) + '</span><span class="flash-def">' + esc(g.d) + '</span></span>' +
        '</button></div>' +
        '<div class="pl-foot">' + (st.flipped
          ? '<div class="grade-row"><button class="btn red" data-q="0">忘了</button><button class="btn yellow" data-q="1">有点难</button><button class="btn green" data-q="2">记住了</button></div>'
          : '<button class="btn blue wide" id="flipBtn">看答案</button>') + '</div>';
      el('plClose').onclick = function () { close(false); };
      var flip = function () { st.flipped = true; App.sfx('tap'); paint(); };
      el('flash').onclick = flip;
      var fb = el('flipBtn');
      if (fb) fb.onclick = flip;
      el('fStar').onclick = function () { paintStar(el('fStar'), App.toggleMark(mid)); };
      el('fSpeak').onclick = function () { App.speak(g.en || g.t, g.en ? 'en-US' : 'zh-CN'); };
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
    startWrongSet: startWrongSet,
    back: goBack,
    answerText: answerText,
    startCards: startCards,
    resume: resume,
    discardSession: function () { App.clearSession(); },
    close: function () { close(false); },
    cardHtml: cardHtml,
    paintStar: paintStar
  };
})();
