/* views.js — 学习路径、复习、术语表、我的，以及弹窗/提示/音效/路由 */
(function () {
  'use strict';
  var esc = App.esc;
  var el = function (id) { return document.getElementById(id); };
  var currentTab = 'path';
  var COLORS = ['green', 'blue', 'purple', 'orange', 'red', 'yellow'];

  /* ---------------- 音效 ---------------- */
  var audioCtx = null;
  function tone(freq, dur, type, gain, delay) {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      var o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = audioCtx.currentTime + (delay || 0);
      o.type = type || 'sine';
      o.frequency.value = freq;
      g.gain.value = gain || 0.08;
      o.connect(g); g.connect(audioCtx.destination);
      o.start(t); o.stop(t + dur);
    } catch (e) { /* 忽略 */ }
  }
  App.sfx = function (kind) {
    if (!App.state().settings.sound) return;
    if (kind === 'correct') { tone(660, 0.12, 'sine', 0.08, 0); tone(990, 0.18, 'sine', 0.08, 0.1); }
    else if (kind === 'wrong') { tone(200, 0.22, 'triangle', 0.1, 0); }
    else if (kind === 'done') { tone(523, 0.12, 'sine', 0.08, 0); tone(659, 0.12, 'sine', 0.08, 0.12); tone(784, 0.12, 'sine', 0.08, 0.24); tone(1047, 0.3, 'sine', 0.08, 0.36); }
    else { tone(520, 0.05, 'sine', 0.04, 0); }
  };

  /* ---------------- 提示与弹窗 ---------------- */
  var toastTimer = null;
  App.toast = function (msg) {
    var t = el('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  };

  function modal(html, onMount) {
    var m = el('modal');
    m.innerHTML = '<div class="modal-box">' + html + '</div>';
    m.classList.remove('hidden');
    m.onclick = function (e) { if (e.target === m) closeModal(); };
    if (onMount) onMount(m);
  }
  function closeModal() { var m = el('modal'); m.classList.add('hidden'); m.innerHTML = ''; }
  App.closeModal = closeModal;

  App.confirm = function (title, msg, yes, no, cb) {
    modal('<h3 class="modal-h">' + esc(title) + '</h3><p class="modal-p">' + esc(msg) + '</p>' +
      '<div class="modal-actions"><button class="btn ghost" id="mNo">' + esc(no) + '</button>' +
      '<button class="btn red" id="mYes">' + esc(yes) + '</button></div>', function () {
      el('mNo').onclick = function () { closeModal(); cb(false); };
      el('mYes').onclick = function () { closeModal(); cb(true); };
    });
  };

  App.onAchievements = function (list) {
    setTimeout(function () {
      modal('<div class="ach-pop">' + list.map(function (a) {
        return '<div class="ach-item"><div class="ach-ico">' + a.icon + '</div><div><div class="ach-name">解锁成就 · ' + esc(a.name) + '</div><div class="ach-desc">' + esc(a.desc) + '</div></div></div>';
      }).join('') + '</div><div class="modal-actions"><button class="btn green wide" id="mOk">太棒了</button></div>', function () {
        el('mOk').onclick = closeModal;
      });
      App.sfx('done');
    }, 600);
  };

  /* ---------------- 顶栏 ---------------- */
  function renderTop() {
    var S = App.state();
    el('tbXp').textContent = S.xp;
    el('tbStreak').textContent = S.streak;
    el('tbHearts').textContent = S.settings.hearts ? S.hearts : '∞';
  }

  /* ---------------- 学习路径 ---------------- */
  function renderPath() {
    var html = '';
    App.units().forEach(function (u, ui) {
      var color = u.color || COLORS[ui % COLORS.length];
      var p = App.unitProgress(u);
      var unlocked = App.unitUnlocked(u);
      html += '<section class="unit' + (unlocked ? '' : ' locked') + '" data-unit="' + u.id + '">' +
        '<div class="unit-head" style="--c:var(--' + color + ');--cd:var(--' + color + '-dark)">' +
        '<div class="unit-head-top"><span class="unit-num">单元 ' + u.num + '</span><span class="unit-src">' + esc(u.source || '') + '</span></div>' +
        '<h3>' + esc(u.title) + '</h3>' +
        '<div class="unit-en">' + esc(u.en || '') + '</div>' +
        '<div class="unit-prog"><div class="unit-prog-fill" style="width:' + Math.round(p.pct * 100) + '%"></div></div>' +
        '<div class="unit-foot"><span>' + p.done + '/' + p.total + ' 已完成</span>' +
        '<button class="unit-card-btn" data-card="' + u.id + '">📋 知识卡</button></div></div>' +
        '<div class="nodes">';
      (u.lessons || []).forEach(function (l, li) {
        var st = App.lessonState(u, li);
        var rec = App.state().lessons[l.id];
        var cls = st === 'done' ? (rec && rec.perfect ? 'done perfect' : 'done') : st === 'open' ? 'open' : 'locked';
        var ico = st === 'done' ? (rec && rec.perfect ? '👑' : '✓') : st === 'open' ? (l.kind === 'quiz' ? '🏆' : '▶') : '🔒';
        var off = ['', 'off1', 'off2', 'off3'][li % 4];
        html += '<button class="node ' + cls + ' ' + off + '" data-lesson="' + l.id + '" style="--c:var(--' + color + ');--cd:var(--' + color + '-dark)">' +
          '<span class="node-ico">' + ico + '</span><span class="node-lbl">' + esc(l.title) + '</span>' +
          '<span class="node-xp">+' + l.xp + ' XP</span></button>';
      });
      html += '</div></section>';
    });
    var S = App.state();
    var goalPct = Math.min(100, Math.round(S.todayXp / S.dailyGoal * 100));
    html = '<div class="goal-bar"><div class="goal-top"><span>今日目标</span><b>' + S.todayXp + ' / ' + S.dailyGoal + ' XP</b></div>' +
      '<div class="pl-bar"><div class="pl-bar-fill" style="width:' + goalPct + '%"></div></div></div>' + html;
    el('main').innerHTML = html;

    el('main').querySelectorAll('[data-lesson]').forEach(function (b) {
      b.onclick = function () { openLesson(b.dataset.lesson); };
    });
    el('main').querySelectorAll('[data-card]').forEach(function (b) {
      b.onclick = function () { openUnitCard(b.dataset.card); };
    });
  }

  function openLesson(lessonId) {
    var r = App.lessonById(lessonId);
    if (!r) return;
    var u = r.unit, l = r.lesson, st = App.lessonState(u, r.index);
    if (st === 'locked') {
      App.toast(App.unitUnlocked(u) ? '先完成上一节' : '先完成上一个单元的测验');
      return;
    }
    var rec = App.state().lessons[l.id];
    var kindLabel = l.kind === 'quiz' ? '单元测验' : '学习课';
    var nCards = l.steps.filter(function (s) { return s.type === 'card'; }).length;
    var nQ = l.steps.length - nCards;
    modal('<div class="lp"><div class="lp-kind">' + kindLabel + '</div>' +
      '<h3 class="modal-h">' + esc(l.title) + '</h3>' +
      '<p class="modal-p">' + esc(l.desc || '') + '</p>' +
      '<div class="lp-meta"><span>📖 ' + nCards + ' 张知识卡</span><span>✍️ ' + nQ + ' 道题</span><span>⭐ +' + l.xp + ' XP</span></div>' +
      (rec ? '<div class="lp-best">最佳正确率 ' + Math.round(rec.best * 100) + '% · 已练 ' + rec.attempts + ' 次</div>' : '') +
      '<div class="modal-actions"><button class="btn ghost" id="mNo">取消</button>' +
      '<button class="btn green" id="mYes">' + (rec ? '再练一次' : '开始') + '</button></div></div>', function () {
      el('mNo').onclick = closeModal;
      el('mYes').onclick = function () { closeModal(); Player.startLesson(lessonId); };
    });
  }

  function openUnitCard(unitId) {
    var u = App.unitById(unitId);
    if (!u) return;
    var html = '<div class="uc"><div class="uc-num">单元 ' + u.num + ' · 知识卡</div>' +
      '<h3 class="modal-h">' + esc(u.title) + '</h3>' +
      (u.summary ? '<p class="modal-p">' + esc(u.summary) + '</p>' : '') +
      (u.keypoints ? '<div class="uc-sec"><div class="uc-sec-h">核心要点</div><ul class="bullets">' +
        u.keypoints.map(function (k) { return '<li>' + esc(k) + '</li>'; }).join('') + '</ul></div>' : '') +
      (u.glossary && u.glossary.length ? '<div class="uc-sec"><div class="uc-sec-h">术语</div>' +
        u.glossary.map(function (g) {
          return '<div class="uc-term"><b>' + esc(g.t) + '</b>' + (g.en ? '<i>' + esc(g.en) + '</i>' : '') + '<span>' + esc(g.d) + '</span></div>';
        }).join('') + '</div>' : '') +
      (u.links && u.links.length ? '<div class="uc-sec"><div class="uc-sec-h">原文出处</div>' +
        u.links.map(function (l) { return '<a class="uc-link" href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.t) + ' ↗</a>'; }).join('') + '</div>' : '') +
      '<div class="modal-actions"><button class="btn green wide" id="mOk">知道了</button></div></div>';
    modal(html, function () { el('mOk').onclick = closeModal; });
  }

  /* ---------------- 复习 ---------------- */
  function renderReview() {
    var S = App.state();
    var mistakes = App.mistakeRefs();
    var due = App.dueCards(), fresh = App.newCards(8);
    var total = App.allGlossary().length;
    var mastered = App.masteredCards();
    var canChallenge = App.units().some(function (u) { return App.unitProgress(u).done > 0; });

    var html = '<div class="page-h">复习</div>' +
      '<div class="tile-card">' +
      '<div class="tc-h">错题本</div>' +
      '<div class="tc-n">' + mistakes.length + ' <small>题待重练</small></div>' +
      (mistakes.length ? '<div class="mist-list">' + mistakes.slice(0, 6).map(function (m) {
        return '<div class="mist"><span class="mist-u">单元 ' + m.unit.num + '</span><span class="mist-q">' + esc(m.step.q || m.step.title || '') + '</span>' +
          (m.count > 1 ? '<span class="mist-c">错 ' + m.count + ' 次</span>' : '') + '</div>';
      }).join('') + (mistakes.length > 6 ? '<div class="mist-more">还有 ' + (mistakes.length - 6) + ' 题…</div>' : '') + '</div>' : '<div class="tc-sub">答错的题会自动进来，练对了就移出。</div>') +
      '<button class="btn ' + (mistakes.length ? 'red' : 'ghost') + ' wide" id="rvMist" ' + (mistakes.length ? '' : 'disabled') + '>重练错题</button>' +
      '</div>' +

      '<div class="tile-card">' +
      '<div class="tc-h">术语闪卡 · 间隔重复</div>' +
      '<div class="tc-n">' + due.length + ' <small>张到期</small> · ' + fresh.length + ' <small>张新卡</small></div>' +
      '<div class="tc-sub">已掌握 ' + mastered + ' / ' + total + ' 个术语。记住的卡会隔 1、3、7、21 天再出现。</div>' +
      '<button class="btn blue wide" id="rvCards">开始闪卡</button>' +
      '</div>' +

      '<div class="tile-card">' +
      '<div class="tc-h">综合测验</div>' +
      '<div class="tc-sub">从已学单元随机抽 10 道题，检验长期记忆。</div>' +
      '<button class="btn purple wide" id="rvQuiz" ' + (canChallenge ? '' : 'disabled') + '>随机 10 题</button>' +
      '</div>' +

      '<div class="tile-card">' +
      '<div class="tc-h">红心</div>' +
      '<div class="tc-sub">' + (S.settings.hearts ? '当前 ' + S.hearts + ' / ' + App.HEARTS_MAX + '，每 10 分钟恢复 1 颗，做复习也能补。' : '已关闭红心机制，可以放心刷题。') + '</div>' +
      (S.settings.hearts && S.hearts < App.HEARTS_MAX ? '<button class="btn ghost wide" id="rvFill">补满红心</button>' : '') +
      '</div>';

    el('main').innerHTML = html;
    var b1 = el('rvMist'); if (b1) b1.onclick = Player.startReview;
    var b2 = el('rvCards'); if (b2) b2.onclick = function () { Player.startCards(); };
    var b3 = el('rvQuiz'); if (b3) b3.onclick = function () { Player.startChallenge(10); };
    var b4 = el('rvFill'); if (b4) b4.onclick = function () { App.refillHearts(); App.toast('红心已补满'); App.refresh(); };
  }

  /* ---------------- 术语表 ---------------- */
  function renderGlossary(q) {
    var all = App.allGlossary();
    var kw = (q || '').trim().toLowerCase();
    var list = kw ? all.filter(function (g) {
      return (g.t + ' ' + g.en + ' ' + g.d).toLowerCase().indexOf(kw) >= 0;
    }) : all;
    var byUnit = {};
    list.forEach(function (g) { (byUnit[g.unit] = byUnit[g.unit] || []).push(g); });

    var html = '<div class="page-h">术语表</div>' +
      '<input class="search" id="gq" placeholder="搜索术语、英文或定义…" value="' + esc(q || '') + '">' +
      '<div class="g-count">' + list.length + ' / ' + all.length + ' 个术语</div>';
    App.units().forEach(function (u) {
      var items = byUnit[u.id];
      if (!items) return;
      html += '<div class="g-unit"><div class="g-unit-h">单元 ' + u.num + ' · ' + esc(u.title) + '</div>' +
        items.map(function (g) {
          var st = App.cardState(g.id);
          var badge = st.level >= 3 ? '<span class="g-badge ok">已掌握</span>' : st.level >= 0 ? '<span class="g-badge">学习中</span>' : '';
          return '<div class="g-item"><div class="g-t">' + esc(g.t) + (g.en ? ' <i>' + esc(g.en) + '</i>' : '') + badge + '</div>' +
            '<div class="g-d">' + esc(g.d) + '</div></div>';
        }).join('') + '</div>';
    });
    if (!list.length) html += '<div class="empty">没有匹配的术语</div>';
    el('main').innerHTML = html;

    var input = el('gq');
    input.oninput = function () {
      var pos = input.selectionStart;
      renderGlossary(input.value);
      var ni = el('gq');
      ni.focus();
      try { ni.setSelectionRange(pos, pos); } catch (e) { /* ignore */ }
    };
  }

  /* ---------------- 我的 ---------------- */
  function renderProfile() {
    var S = App.state();
    var totalQ = S.stats.correct + S.stats.wrong;
    var acc = totalQ ? Math.round(S.stats.correct / totalQ * 100) : 0;
    var lessonsDone = Object.keys(S.lessons).filter(function (k) { return S.lessons[k].done; }).length;
    var totalLessons = App.units().reduce(function (n, u) { return n + u.lessons.length; }, 0);

    var html = '<div class="page-h">我的</div>' +
      '<div class="tile-card"><div class="tc-h">学习概览</div>' +
      '<div class="stats-row">' +
      '<div class="stat"><div class="stat-val">' + S.xp + '</div><div class="stat-lbl">XP</div></div>' +
      '<div class="stat"><div class="stat-val">' + S.streak + '</div><div class="stat-lbl">连续天数</div></div>' +
      '<div class="stat"><div class="stat-val">' + acc + '%</div><div class="stat-lbl">总正确率</div></div>' +
      '</div>' +
      '<div class="tc-sub">已完成 ' + lessonsDone + ' / ' + totalLessons + ' 节课 · 复习 ' + S.stats.reviews + ' 次 · 最长连续 ' + S.stats.bestStreak + ' 天</div></div>' +

      '<div class="tile-card"><div class="tc-h">成就</div><div class="ach-grid">' +
      App.ACHIEVEMENTS.map(function (a) {
        var on = !!S.achievements[a.id];
        return '<div class="ach' + (on ? ' on' : '') + '"><div class="ach-ico">' + a.icon + '</div><div class="ach-name">' + esc(a.name) + '</div><div class="ach-desc">' + esc(a.desc) + '</div></div>';
      }).join('') + '</div></div>' +

      '<div class="tile-card"><div class="tc-h">设置</div>' +
      toggle('sound', '音效', S.settings.sound) +
      toggle('hearts', '红心机制', S.settings.hearts) +
      toggle('autoNext', '答对自动下一题', S.settings.autoNext) +
      toggle('unlockAll', '解锁全部单元', S.settings.unlockAll) +
      '<div class="set-row"><span>每日目标</span><div class="seg">' +
      [30, 50, 100].map(function (g) { return '<button class="' + (S.dailyGoal === g ? 'on' : '') + '" data-goal="' + g + '">' + g + ' XP</button>'; }).join('') +
      '</div></div></div>' +

      '<div class="tile-card"><div class="tc-h">进度备份</div>' +
      '<div class="tc-sub">' + (App.storageOk()
        ? '进度保存在本机浏览器里。换电脑或清缓存前先导出。'
        : '当前环境无法保存进度：刷新或关闭页面后记录会丢失。长期学习请直接打开本地版 index.html。') + '</div>' +
      '<div class="btn-row"><button class="btn ghost" id="pfExport">导出进度</button><button class="btn ghost" id="pfImport">导入进度</button></div>' +
      '<button class="btn red wide" id="pfReset">清空全部进度</button>' +
      '<input type="file" id="pfFile" accept="application/json" class="hidden">' +
      '</div>';

    el('main').innerHTML = html;

    el('main').querySelectorAll('[data-tog]').forEach(function (b) {
      b.onclick = function () {
        var k = b.dataset.tog;
        S.settings[k] = !S.settings[k];
        App.save();
        if (k === 'hearts' && S.settings.hearts) App.refillHearts();
        App.refresh();
      };
    });
    el('main').querySelectorAll('[data-goal]').forEach(function (b) {
      b.onclick = function () { S.dailyGoal = +b.dataset.goal; App.save(); App.refresh(); };
    });
    el('pfExport').onclick = function () {
      var blob = new Blob([App.exportState()], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'evals-duo-progress-' + App.dateStr() + '.json';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    };
    el('pfImport').onclick = function () { el('pfFile').click(); };
    el('pfFile').onchange = function (e) {
      var f = e.target.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try { App.importState(r.result); App.toast('进度已导入'); App.refresh(); }
        catch (err) { App.toast('导入失败：' + err.message); }
      };
      r.readAsText(f);
    };
    el('pfReset').onclick = function () {
      App.confirm('清空全部进度？', 'XP、连续天数和所有做题记录都会被删除，无法恢复。', '清空', '取消', function (yes) {
        if (yes) { App.resetState(); App.toast('已清空'); App.refresh(); }
      });
    };
  }

  function toggle(key, label, on) {
    return '<div class="set-row"><span>' + esc(label) + '</span>' +
      '<button class="switch' + (on ? ' on' : '') + '" data-tog="' + key + '"><span class="knob"></span></button></div>';
  }

  /* ---------------- 路由 ---------------- */
  var glossQuery = '';
  App.goto = function (tab) {
    currentTab = tab;
    document.querySelectorAll('#tabbar button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.tab === tab);
    });
    el('main').scrollTop = 0;
    App.refresh();
  };
  App.refresh = function () {
    App.rollDaily();
    renderTop();
    if (currentTab === 'path') renderPath();
    else if (currentTab === 'review') renderReview();
    else if (currentTab === 'glossary') renderGlossary(glossQuery);
    else renderProfile();
  };

  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('#tabbar button').forEach(function (b) {
      b.onclick = function () { App.goto(b.dataset.tab); };
    });
    App.goto('path');
    if (!App.storageOk()) App.toast('当前环境无法保存进度，刷新后记录会丢失');
  });

  document.addEventListener('keydown', function (e) {
    var pl = el('player');
    if (pl.classList.contains('hidden')) return;
    if (!document.getElementById('modal').classList.contains('hidden')) return;
    var act = el('act');
    if (e.key === 'Enter' && act && !act.disabled) { act.click(); e.preventDefault(); return; }
    if (e.key === 'Escape') { var c = el('plClose'); if (c) c.click(); return; }
    var n = parseInt(e.key, 10);
    if (n >= 1 && n <= 9) {
      var opts = pl.querySelectorAll('#plBody .opt');
      if (!opts.length) opts = pl.querySelectorAll('#plBody .tile');
      if (opts[n - 1]) opts[n - 1].click();
    }
  });
})();
