/* views.js — 学习路径、复习、检索、我的，以及弹窗 / 提示 / 音效 / 单元总结 / 脑图 / 路由 */
(function () {
  'use strict';
  var esc = App.esc;
  var el = function (id) { return document.getElementById(id); };
  var currentTab = 'path';
  var COLORS = ['green', 'blue', 'purple', 'orange', 'red', 'yellow'];
  var DAY_MS = 24 * 3600 * 1000;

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

  /* ---------------- 朗读 ---------------- */
  App.speak = function (text, lang) {
    try {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) { App.toast('当前浏览器不支持朗读'); return; }
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(String(text || ''));
      u.lang = lang || 'zh-CN';
      u.rate = 0.95;
      window.speechSynthesis.speak(u);
    } catch (e) { App.toast('朗读失败'); }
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

  var lastFocus = null;
  var modalEsc = null;
  function modal(html, onMount, opts) {
    opts = opts || {};
    var m = el('modal');
    if (m.classList.contains('hidden')) lastFocus = document.activeElement;
    var box = document.createElement('div');
    box.className = 'modal-box' + (opts.wide ? ' wide' : '');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.innerHTML = html;
    m.innerHTML = '';
    m.appendChild(box);
    m.classList.remove('hidden');
    m.onclick = function (e) { if (e.target === m) (modalEsc || closeModal)(); };
    modalEsc = opts.esc || null;
    if (onMount) onMount(m);
    var f = box.querySelector('textarea, input, button:not([disabled])');
    if (f) { try { f.focus(); } catch (e) { /* ignore */ } }
  }
  function closeModal() {
    var m = el('modal');
    m.classList.add('hidden');
    m.innerHTML = '';
    modalEsc = null;
    if (lastFocus && document.body.contains(lastFocus)) { try { lastFocus.focus(); } catch (e) { /* ignore */ } }
    lastFocus = null;
  }
  App.closeModal = closeModal;

  function trapTab(e) {
    var box = el('modal').querySelector('.modal-box');
    if (!box) return;
    var fs = Array.prototype.filter.call(
      box.querySelectorAll('button, [href], input, textarea, select, [tabindex]:not([tabindex="-1"])'),
      function (n) { return !n.disabled && n.offsetParent !== null; }
    );
    if (!fs.length) return;
    var first = fs[0], last = fs[fs.length - 1];
    if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
    else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
  }

  App.confirm = function (title, msg, yes, no, cb) {
    modal('<h3 class="modal-h">' + esc(title) + '</h3><p class="modal-p">' + esc(msg) + '</p>' +
      '<div class="modal-actions"><button class="btn ghost" id="mNo">' + esc(no) + '</button>' +
      '<button class="btn red" id="mYes">' + esc(yes) + '</button></div>', function () {
      el('mNo').onclick = function () { closeModal(); cb(false); };
      el('mYes').onclick = function () { closeModal(); cb(true); };
    }, { esc: function () { closeModal(); cb(false); } });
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

  /* ---------------- 下载 ---------------- */
  function download(name, text, mime) {
    try {
      var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      return true;
    } catch (e) { return false; }
  }
  function exportAnki() {
    var tsv = App.ankiTsv();
    if (download('evals-duo-anki-' + App.dateStr() + '.tsv', tsv, 'text/tab-separated-values;charset=utf-8')) {
      App.toast('已导出 Anki 文件');
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(tsv).then(function () { App.toast('已复制到剪贴板，可粘贴到 Anki 导入文件'); },
        function () { App.toast('导出失败'); });
    } else {
      App.toast('导出失败');
    }
  }

  /* ---------------- 小工具 ---------------- */
  function paintStarMini(b, on) {
    b.textContent = on ? '★' : '☆';
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.classList.toggle('on', on);
  }
  function fmtDue(due) {
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var d = Math.round((due - today.getTime()) / DAY_MS);
    return d <= 0 ? '今天到期' : d === 1 ? '明天' : d + ' 天后';
  }
  // 高亮关键词：先按关键词切分，再逐段转义
  function hl(text, kw) {
    text = String(text == null ? '' : text);
    if (!kw) return esc(text);
    var low = text.toLowerCase(), k = kw.toLowerCase(), out = '', i = 0, at;
    if (!k) return esc(text);
    while ((at = low.indexOf(k, i)) >= 0) {
      out += esc(text.slice(i, at)) + '<mark>' + esc(text.slice(at, at + k.length)) + '</mark>';
      i = at + k.length;
    }
    return out + esc(text.slice(i));
  }
  function snippet(text, kw, len) {
    text = String(text || '');
    len = len || 90;
    if (!kw || text.length <= len) return text;
    var at = text.toLowerCase().indexOf(kw.toLowerCase());
    if (at < 0) return text.slice(0, len) + '…';
    var start = Math.max(0, at - Math.floor(len / 3));
    var s = text.slice(start, start + len);
    return (start > 0 ? '…' : '') + s + (start + len < text.length ? '…' : '');
  }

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
    var sess = App.loadSession();
    if (sess) {
      var n = (sess.steps || []).length, i = Math.min((sess.i || 0) + 1, n);
      html += '<div class="resume-bar"><div class="rb-t">▶ 接着学：' + esc(sess.title || '未完成的课时') + '</div>' +
        '<div class="rb-s">上次做到第 ' + i + ' / ' + n + ' 步</div>' +
        '<div class="btn-row"><button class="btn green" id="rsGo">继续</button><button class="btn ghost" id="rsDrop">放弃</button></div></div>';
    }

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
        '<span class="unit-btns">' +
        (unlocked ? '' : '<button class="unit-card-btn" data-unlock="' + u.id + '">🔓 直接进入</button>') +
        '<button class="unit-card-btn" data-sum="' + u.id + '">🧠 单元总结</button></span></div></div>' +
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
    el('main').querySelectorAll('[data-sum]').forEach(function (b) {
      b.onclick = function () { openUnitSummary(b.dataset.sum, {}); };
    });
    el('main').querySelectorAll('[data-unlock]').forEach(function (b) {
      b.onclick = function () {
        var u = App.unitById(b.dataset.unlock);
        App.unlockUnit(b.dataset.unlock);
        App.toast('已解锁单元 ' + (u ? u.num : ''));
        App.refresh();
      };
    });
    var go = el('rsGo');
    if (go) go.onclick = function () { if (!Player.resume()) App.refresh(); };
    var drop = el('rsDrop');
    if (drop) drop.onclick = function () { Player.discardSession(); App.refresh(); };
  }

  function openLesson(lessonId) {
    var r = App.lessonById(lessonId);
    if (!r) return;
    var u = r.unit, l = r.lesson, st = App.lessonState(u, r.index);
    if (st === 'locked') {
      App.toast(App.unitUnlocked(u) ? '先完成上一节' : '先完成上一个单元，或点「🔓 直接进入」');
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

  /* ---------------- 单元总结 + 知识脑图 ---------------- */
  function unitHtml(u) {
    var html = '';
    if (u.summary) html += '<div class="uc-sec"><div class="uc-sec-h">一句话总结</div><p class="modal-p">' + esc(u.summary) + '</p></div>';
    if (u.keypoints && u.keypoints.length) {
      html += '<div class="uc-sec"><div class="uc-sec-h">核心要点</div><ul class="bullets">' +
        u.keypoints.map(function (k) { return '<li>' + esc(k) + '</li>'; }).join('') + '</ul></div>';
    }
    if (u.glossary && u.glossary.length) {
      html += '<div class="uc-sec"><div class="uc-sec-h">术语</div>' +
        u.glossary.map(function (g) {
          return '<div class="uc-term"><b>' + esc(g.t) + '</b>' + (g.en ? '<i>' + esc(g.en) + '</i>' : '') + '<span>' + esc(g.d) + '</span></div>';
        }).join('') + '</div>';
    }
    if (u.links && u.links.length) {
      html += '<div class="uc-sec"><div class="uc-sec-h">原文出处</div>' +
        u.links.map(function (l) { return '<a class="uc-link" href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.t) + ' ↗</a>'; }).join('') + '</div>';
    }
    return html;
  }

  function openUnitSummary(unitId, opts) {
    opts = opts || {};
    var u = App.unitById(unitId);
    if (!u) return;
    if (opts.auto) { App.state().summarized[u.id] = true; App.save(); }
    var p = App.unitProgress(u);
    var st = App.unitStats(u);
    var nCards = 0;
    (u.lessons || []).forEach(function (l) { l.steps.forEach(function (s) { if (s.type === 'card') nCards++; }); });
    var next = App.nextUnit(u);
    var html = '<div class="us"><div class="uc-num">单元 ' + u.num + ' · 单元总结' + (opts.auto ? ' · 🎉 全部学完' : '') + '</div>' +
      '<h3 class="modal-h">' + esc(u.title) + '</h3>' +
      (u.en ? '<div class="us-en">' + esc(u.en) + '</div>' : '') +
      '<div class="stats-row">' +
      '<div class="stat"><div class="stat-val">' + p.done + '/' + p.total + '</div><div class="stat-lbl">课时</div></div>' +
      '<div class="stat"><div class="stat-val">' + (st.acc == null ? '—' : Math.round(st.acc * 100) + '%') + '</div><div class="stat-lbl">正确率</div></div>' +
      '<div class="stat"><div class="stat-val">' + nCards + '</div><div class="stat-lbl">知识卡</div></div>' +
      '<div class="stat"><div class="stat-val">' + (u.glossary || []).length + '</div><div class="stat-lbl">术语</div></div>' +
      '</div>' +
      '<div class="uc-sec"><div class="mm-head"><div class="uc-sec-h">知识脑图</div>' +
      '<button class="tool mini" id="mmToggle" aria-pressed="false">只看课时</button></div>' +
      '<div class="mm-scroll"><div id="mmHost"></div></div>' +
      '<div class="mm-hint" id="mmHint">点卡片看内容，点课时去学习；地图可以上下左右滑动。</div></div>' +
      unitHtml(u) +
      '<div class="modal-actions">' +
      (next && App.unitComplete(u) ? '<button class="btn ghost" id="mNext">下一单元：' + esc(next.title) + '</button>' : '') +
      '<button class="btn green" id="mOk">关闭</button></div></div>';

    modal(html, function () {
      var mm = null;
      if (window.MindMap) {
        mm = MindMap.render(el('mmHost'), u, {
          onCard: function (lessonId, idx) {
            openCard(lessonId, idx, { back: function () { openUnitSummary(unitId, {}); } });
          },
          onLesson: function (lessonId) { closeModal(); openLesson(lessonId); }
        });
      }
      // 课时多的时候整张图很长：先收成骨架看结构，再展开看卡片
      var tg = el('mmToggle');
      if (tg) {
        var full = true;
        tg.onclick = function () {
          full = !full;
          if (mm) mm.toggle(full);
          tg.textContent = full ? '只看课时' : '展开全部';
          tg.setAttribute('aria-pressed', full ? 'false' : 'true');
          el('mmHint').textContent = full
            ? '点卡片看内容，点课时去学习；地图可以上下左右滑动。'
            : '现在只看课时骨架：点课时去学习，或点「展开全部」看知识卡。';
        };
      }
      el('mOk').onclick = closeModal;
      var mn = el('mNext');
      if (mn) {
        mn.onclick = function () {
          closeModal();
          var first = (next.lessons || [])[0];
          if (first) openLesson(first.id); else App.goto('path');
        };
      }
    }, { wide: true });
  }
  App.openUnitSummary = openUnitSummary;

  function openCard(lessonId, idx, opts) {
    opts = opts || {};
    var r = App.stepRef(lessonId, idx);
    if (!r || r.step.type !== 'card') return;
    var cid = 'card:' + lessonId + '#' + idx;
    var note = App.getNote(cid);
    var html = '<div class="uc"><div class="uc-num">单元 ' + r.unit.num + ' · ' + esc(r.lesson.title) + '</div>' +
      Player.cardHtml(r.step) +
      '<div class="card-tools">' +
      '<button class="tool" id="cStar" aria-pressed="' + (App.isMarked(cid) ? 'true' : 'false') + '">' + (App.isMarked(cid) ? '★ 已收藏' : '☆ 收藏') + '</button>' +
      '<button class="tool" id="cNote">' + (note ? '📝 改笔记' : '📝 记笔记') + '</button></div>' +
      (note ? '<div class="note-show"><b>我的笔记</b><span>' + esc(note) + '</span></div>' : '') +
      '<div class="modal-actions">' +
      (opts.back ? '<button class="btn ghost" id="mBack">↩ 返回</button>' : '') +
      '<button class="btn ghost" id="mGo">去这一课</button>' +
      '<button class="btn green" id="mOk">关闭</button></div></div>';
    modal(html, function () {
      el('mOk').onclick = closeModal;
      el('mGo').onclick = function () { closeModal(); openLesson(lessonId); };
      if (el('mBack')) el('mBack').onclick = opts.back;
      el('cStar').onclick = function () { Player.paintStar(el('cStar'), App.toggleMark(cid)); };
      el('cNote').onclick = function () { App.openNote(cid, r.step.title, function () { openCard(lessonId, idx, opts); }); };
    });
  }
  App.openCard = openCard;

  App.openNote = function (id, title, onDone) {
    var cur = App.getNote(id);
    var html = '<h3 class="modal-h">📝 笔记</h3><p class="modal-p">' + esc(title || '') + '</p>' +
      '<textarea class="note-input" id="noteText" maxlength="2000" placeholder="用自己的话写一句，以后复习时能想起来…">' + esc(cur) + '</textarea>' +
      '<div class="note-count" id="noteCount">' + cur.length + ' / 2000</div>' +
      '<div class="modal-actions"><button class="btn ghost" id="mNo">取消</button>' +
      (cur ? '<button class="btn red" id="mDel">删除</button>' : '') +
      '<button class="btn green" id="mYes">保存</button></div>';
    modal(html, function () {
      var ta = el('noteText');
      ta.oninput = function () { el('noteCount').textContent = ta.value.length + ' / 2000'; };
      el('mNo').onclick = closeModal;
      if (el('mDel')) el('mDel').onclick = function () { App.setNote(id, ''); closeModal(); if (onDone) onDone(); };
      el('mYes').onclick = function () { App.setNote(id, ta.value); closeModal(); if (onDone) onDone(); };
    });
  };

  function openTerm(g, u) {
    var mid = 'term:' + u.id + ':' + g.t;
    modal('<div class="uc"><div class="uc-num">单元 ' + u.num + ' · 术语</div>' +
      '<h3 class="modal-h">' + esc(g.t) + (g.en ? ' <i class="term-en">' + esc(g.en) + '</i>' : '') + '</h3>' +
      '<p class="modal-p">' + esc(g.d) + '</p>' +
      '<div class="card-tools">' +
      '<button class="tool" id="tStar" aria-pressed="' + (App.isMarked(mid) ? 'true' : 'false') + '">' + (App.isMarked(mid) ? '★ 已收藏' : '☆ 收藏') + '</button>' +
      '<button class="tool" id="tSpeak">🔊 朗读</button></div>' +
      '<div class="modal-actions"><button class="btn green wide" id="mOk">关闭</button></div></div>', function () {
      el('mOk').onclick = closeModal;
      el('tStar').onclick = function () { Player.paintStar(el('tStar'), App.toggleMark(mid)); };
      el('tSpeak').onclick = function () { App.speak(g.en || g.t, g.en ? 'en-US' : 'zh-CN'); };
    });
  }

  /* ---------------- 复习 ---------------- */
  /* ---------------- 错题集：答错自动加入，可随时翻看解析或重做 ---------------- */
  var wsOpen = {};   // 展开了解析的错题 key
  var WS_MAX = 60;

  function wrongSetCard() {
    var list = App.wrongSetRefs();
    if (!list.length) {
      return '<div class="tile-card"><div class="tc-h">错题集</div>' +
        '<div class="tc-sub">答错的题会自动进来，一直留在这里方便随时翻看和重做；不需要了可以逐题移出或清空。</div></div>';
    }
    var shown = list.slice(0, WS_MAX);
    return '<div class="tile-card"><div class="tc-h">错题集</div>' +
      '<div class="tc-n">' + list.length + ' <small>题</small></div>' +
      '<div class="tc-sub">答错自动加入，一直留着方便翻看和重做；在错题本里连对 3 次的题会标成「已掌握」。</div>' +
      '<div class="ws-list">' + shown.map(function (m) {
        var open = !!wsOpen[m.key];
        return '<div class="ws-item' + (open ? ' open' : '') + '">' +
          '<div class="ws-top"><span class="mist-u">单元 ' + m.unit.num + '</span>' +
          '<span class="ws-lesson">' + esc(m.lesson.title) + '</span>' +
          (m.mastered ? '<span class="ws-tag ok">已掌握</span>' : '') +
          '<span class="ws-n">错 ' + m.n + ' 次</span></div>' +
          '<div class="ws-q">' + esc(m.step.q || '') + '</div>' +
          (m.pick ? '<div class="ws-pick">上次选了：' + esc(m.pick) + '</div>' : '') +
          (open ? '<div class="ws-ans"><b>正确答案：</b>' + esc(Player.answerText(m.step)) + '</div>' +
            (m.step.why ? '<div class="ws-why">' + m.step.why + '</div>' : '') : '') +
          '<div class="ws-actions">' +
          '<button class="tool mini" data-ws-toggle="' + esc(m.key) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' + (open ? '收起解析' : '看解析') + '</button>' +
          '<button class="tool mini" data-ws-redo="' + esc(m.key) + '">重做这题</button>' +
          '<button class="tool mini" data-ws-out="' + esc(m.key) + '">移出</button>' +
          '</div></div>';
      }).join('') +
      (list.length > WS_MAX ? '<div class="mist-more">还有 ' + (list.length - WS_MAX) + ' 题未显示…</div>' : '') +
      '</div>' +
      '<div class="btn-row"><button class="btn red" id="wsAll">重做全部 ' + list.length + ' 题</button>' +
      '<button class="btn ghost" id="wsClear">清空错题集</button></div></div>';
  }

  function wireWrongSet() {
    el('main').querySelectorAll('[data-ws-toggle]').forEach(function (b) {
      b.onclick = function () {
        var k = b.dataset.wsToggle;
        wsOpen[k] = !wsOpen[k];
        App.refresh();
      };
    });
    el('main').querySelectorAll('[data-ws-redo]').forEach(function (b) {
      b.onclick = function () { Player.startWrongSet([b.dataset.wsRedo]); };
    });
    el('main').querySelectorAll('[data-ws-out]').forEach(function (b) {
      b.onclick = function () {
        App.removeWrong(b.dataset.wsOut);
        delete wsOpen[b.dataset.wsOut];
        App.toast('已移出错题集');
        App.refresh();
      };
    });
    var all = el('wsAll');
    if (all) all.onclick = function () { Player.startWrongSet(); };
    var clr = el('wsClear');
    if (clr) clr.onclick = function () {
      App.confirm('清空错题集？', '错题集会清空；错题本里的间隔复习不受影响。', '清空', '取消', function (yes) {
        if (!yes) return;
        App.clearWrongSet();
        wsOpen = {};
        App.toast('错题集已清空');
        App.refresh();
      });
    };
  }

  function renderReview() {
    var S = App.state();
    var all = App.mistakeRefs();
    var due = App.dueQuestionRefs();
    var dueC = App.dueCards(), fresh = App.newCards(8);
    var total = App.allGlossary().length;
    var mastered = App.masteredCards();
    var canChallenge = App.units().some(function (u) { return App.unitProgress(u).done > 0; });
    var marks = App.markedItems();
    var markCards = marks.filter(function (m) { return m.kind === 'card'; }).length;

    var html = '<div class="page-h">复习</div>' +
      '<div class="tile-card">' +
      '<div class="tc-h">今日待复习</div>' +
      '<div class="stats-row">' +
      '<div class="stat"><div class="stat-val">' + due.length + '</div><div class="stat-lbl">到期的题</div></div>' +
      '<div class="stat"><div class="stat-val">' + dueC.length + '</div><div class="stat-lbl">到期的闪卡</div></div>' +
      '<div class="stat"><div class="stat-val">' + fresh.length + '</div><div class="stat-lbl">新闪卡</div></div>' +
      '</div>' +
      '<div class="tc-sub">错题按 1 / 3 / 7 天间隔出现，到期答对才计进度，连对 3 次才移出错题本。已掌握 ' + mastered + ' / ' + total + ' 个术语。</div>' +
      '<div class="btn-row">' +
      '<button class="btn ' + (all.length ? 'red' : 'ghost') + '" id="rvMist" ' + (all.length ? '' : 'disabled') + '>' +
      (!all.length ? '错题本为空' : due.length ? '重练到期的 ' + due.length + ' 题' : '练一练错题 ' + all.length + ' 题') + '</button>' +
      '<button class="btn blue" id="rvCards">闪卡 ' + (dueC.length + fresh.length) + ' 张</button>' +
      '</div></div>' +

      '<div class="tile-card">' +
      '<div class="tc-h">错题本</div>' +
      '<div class="tc-n">' + all.length + ' <small>题</small></div>' +
      (all.length ? '<div class="mist-list">' + all.slice(0, 8).map(function (m) {
        return '<div class="mist"><span class="mist-u">单元 ' + m.unit.num + '</span><span class="mist-q">' + esc(m.step.q || '') + '</span>' +
          '<span class="mist-c">' + (m.lvl > 0 ? '已对 ' + m.lvl + '/3 · ' : '') + fmtDue(m.due) + '</span></div>';
      }).join('') + (all.length > 8 ? '<div class="mist-more">还有 ' + (all.length - 8) + ' 题…</div>' : '') + '</div>' +
        (due.length < all.length ? '<button class="btn ghost wide" id="rvAll">提前练全部 ' + all.length + ' 题</button>' : '')
        : '<div class="tc-sub">答错的题会自动进来。</div>') +
      '</div>' +

      wrongSetCard() +

      '<div class="tile-card">' +
      '<div class="tc-h">综合测验</div>' +
      '<div class="tc-sub">从已学单元抽 10 道题，优先出久没做过的，检验长期记忆。</div>' +
      '<button class="btn purple wide" id="rvQuiz" ' + (canChallenge ? '' : 'disabled') + '>随机 10 题</button>' +
      '</div>' +

      '<div class="tile-card">' +
      '<div class="tc-h">收藏夹</div>' +
      (marks.length ? '<div class="mist-list">' + marks.slice(0, 8).map(function (m) {
        return '<div class="mist"><span class="mist-u">' + (m.kind === 'card' ? '知识卡' : '术语') + '</span>' +
          '<span class="mist-q">' + esc(m.title) + '</span>' +
          '<button class="tool mini" data-mk="' + esc(m.id) + '">查看</button></div>';
      }).join('') + (marks.length > 8 ? '<div class="mist-more">还有 ' + (marks.length - 8) + ' 条…</div>' : '') + '</div>'
        : '<div class="tc-sub">在知识卡或闪卡上点「☆ 收藏」，就会出现在这里。</div>') +
      '<button class="btn ghost wide" id="rvAnki">导出 Anki 词表（' + total + ' 术语' + (markCards ? ' + ' + markCards + ' 张收藏卡' : '') + '）</button>' +
      '</div>' +

      (S.settings.hearts ? '<div class="tile-card">' +
        '<div class="tc-h">红心</div>' +
        '<div class="tc-sub">当前 ' + S.hearts + ' / ' + App.HEARTS_MAX + '，每 10 分钟恢复 1 颗，做复习也能补。</div>' +
        (S.hearts < App.HEARTS_MAX ? '<button class="btn ghost wide" id="rvFill">补满红心</button>' : '') +
        '</div>' : '');

    el('main').innerHTML = html;
    wireWrongSet();
    var b1 = el('rvMist'); if (b1) b1.onclick = function () { Player.startReview(due.length || all.length); };
    var b2 = el('rvCards'); if (b2) b2.onclick = function () { Player.startCards(); };
    var b3 = el('rvQuiz'); if (b3) b3.onclick = function () { Player.startChallenge(10); };
    var b4 = el('rvFill'); if (b4) b4.onclick = function () { App.refillHearts(); App.toast('红心已补满'); App.refresh(); };
    var b5 = el('rvAll'); if (b5) b5.onclick = function () { Player.startReview(all.length); };
    var b6 = el('rvAnki'); if (b6) b6.onclick = exportAnki;
    el('main').querySelectorAll('[data-mk]').forEach(function (b) {
      b.onclick = function () {
        var m = App.markedItems().filter(function (x) { return x.id === b.dataset.mk; })[0];
        if (!m) { App.toast('这条收藏已失效'); App.refresh(); return; }
        if (m.kind === 'card') openCard(m.lesson.id, m.idx); else openTerm(m.g, m.unit);
      };
    });
  }

  /* ---------------- 检索：术语 + 知识卡 + 题目 ---------------- */
  var INDEX = null;
  function buildIndex() {
    var idx = [];
    App.units().forEach(function (u) {
      (u.glossary || []).forEach(function (g) {
        idx.push({ kind: 'term', title: g.t, sub: g.en || '', text: g.d, unit: u, g: g, mid: 'term:' + u.id + ':' + g.t });
      });
      (u.lessons || []).forEach(function (l) {
        l.steps.forEach(function (s, i) {
          if (s.type === 'card') {
            idx.push({
              kind: 'card', title: s.title || '', sub: '', unit: u, lesson: l, idx: i,
              text: [App.plain(s.body || ''), (s.bullets || []).map(App.plain).join(' '),
                s.example ? App.plain(s.example) : '', s.warn ? App.plain(s.warn) : '', s.tip ? App.plain(s.tip) : ''].join(' ')
            });
          } else {
            var opts = s.type === 'tf' ? ['正确', '错误']
              : s.type === 'mc' || s.type === 'fill' ? (s.options || [])
                : s.type === 'match' ? (s.pairs || []).map(function (p) { return p[0] + ' → ' + p[1]; })
                  : (s.items || []);
            idx.push({ kind: 'q', title: s.q || '', sub: '', unit: u, lesson: l, idx: i, text: opts.join(' ') + ' ' + (s.why ? App.plain(s.why) : '') });
          }
        });
      });
    });
    idx.forEach(function (e) { e.hay = (e.title + ' ' + e.sub + ' ' + e.text).toLowerCase(); });
    return idx;
  }
  function search(q) {
    if (!INDEX) INDEX = buildIndex();
    var kw = q.trim().toLowerCase();
    if (!kw) return [];
    var out = [];
    INDEX.forEach(function (e) {
      if (e.hay.indexOf(kw) < 0) return;
      out.push({ e: e, score: e.title.toLowerCase().indexOf(kw) >= 0 ? 0 : 1 });
    });
    out.sort(function (a, b) { return a.score - b.score; });
    return out.slice(0, 60).map(function (x) { return x.e; });
  }

  function glossaryHtml() {
    var all = App.allGlossary();
    var byUnit = {};
    all.forEach(function (g) { (byUnit[g.unit] = byUnit[g.unit] || []).push(g); });
    var html = '<div class="g-count">' + all.length + ' 个术语 · 输入关键词可同时搜知识卡和题目</div>';
    App.units().forEach(function (u) {
      var items = byUnit[u.id];
      if (!items) return;
      html += '<div class="g-unit"><div class="g-unit-h">单元 ' + u.num + ' · ' + esc(u.title) + '</div>' +
        items.map(function (g) {
          var st = App.cardState(g.id);
          var badge = st.level >= 3 ? '<span class="g-badge ok">已掌握</span>' : st.level >= 0 ? '<span class="g-badge">学习中</span>' : '';
          var mid = 'term:' + g.unit + ':' + g.t;
          return '<div class="g-item"><div class="g-t">' + esc(g.t) + (g.en ? ' <i>' + esc(g.en) + '</i>' : '') + badge +
            '<span class="g-tools">' +
            '<button class="tool mini" data-speak="' + esc(g.en || g.t) + '" data-lang="' + (g.en ? 'en-US' : 'zh-CN') + '" aria-label="朗读术语">🔊</button>' +
            '<button class="tool mini' + (App.isMarked(mid) ? ' on' : '') + '" data-star="' + esc(mid) + '" aria-label="收藏术语" aria-pressed="' + (App.isMarked(mid) ? 'true' : 'false') + '">' + (App.isMarked(mid) ? '★' : '☆') + '</button>' +
            '</span></div>' +
            '<div class="g-d">' + esc(g.d) + '</div></div>';
        }).join('') + '</div>';
    });
    return html;
  }

  function resultsHtml(q) {
    var kw = q.trim();
    var list = search(kw);
    var html = '<div class="g-count">' + list.length + (list.length >= 60 ? '+' : '') + ' 条结果</div>';
    if (!list.length) return html + '<div class="empty">没有找到「' + esc(kw) + '」</div>';
    var KIND = { term: '术语', card: '知识卡', q: '题目' };
    list.forEach(function (e) {
      html += '<div class="sr-item">' +
        '<div class="sr-top"><span class="sr-kind ' + e.kind + '">' + KIND[e.kind] + '</span>' +
        '<span class="sr-unit">单元 ' + e.unit.num + ' · ' + esc(e.lesson ? e.lesson.title : e.unit.title) + '</span></div>' +
        '<div class="sr-title">' + hl(e.title, kw) + (e.sub ? ' <i>' + hl(e.sub, kw) + '</i>' : '') + '</div>' +
        '<div class="sr-text">' + hl(snippet(e.text, kw), kw) + '</div>' +
        '<div class="sr-actions">' +
        (e.kind === 'card' ? '<button class="tool" data-sr-card="' + e.lesson.id + '#' + e.idx + '">📖 看知识卡</button>'
          : e.kind === 'q' ? '<button class="tool" data-sr-go="' + e.lesson.id + '">▶ 去这一课</button>'
            : '<button class="tool" data-speak="' + esc(e.g.en || e.g.t) + '" data-lang="' + (e.g.en ? 'en-US' : 'zh-CN') + '">🔊 朗读</button>' +
              '<button class="tool' + (App.isMarked(e.mid) ? ' on' : '') + '" data-star="' + esc(e.mid) + '" aria-pressed="' + (App.isMarked(e.mid) ? 'true' : 'false') + '">' + (App.isMarked(e.mid) ? '★ 已收藏' : '☆ 收藏') + '</button>') +
        '</div></div>';
    });
    return html;
  }

  var searchQuery = '';
  function renderSearch() {
    var html = '<div class="page-h">检索</div>' +
      '<input class="search" id="gq" type="search" placeholder="搜索术语、知识卡、题目…" value="' + esc(searchQuery) + '" aria-label="搜索术语、知识卡和题目">' +
      (searchQuery.trim() ? resultsHtml(searchQuery) : glossaryHtml());
    el('main').innerHTML = html;

    var input = el('gq');
    input.oninput = function () {
      var pos = input.selectionStart;
      searchQuery = input.value;
      renderSearch();
      var ni = el('gq');
      ni.focus();
      try { ni.setSelectionRange(pos, pos); } catch (e) { /* ignore */ }
    };
    el('main').querySelectorAll('[data-speak]').forEach(function (b) {
      b.onclick = function () { App.speak(b.dataset.speak, b.dataset.lang || 'zh-CN'); };
    });
    el('main').querySelectorAll('[data-star]').forEach(function (b) {
      b.onclick = function () {
        var on = App.toggleMark(b.dataset.star);
        if (b.textContent.length <= 1) paintStarMini(b, on); else Player.paintStar(b, on);
      };
    });
    el('main').querySelectorAll('[data-sr-card]').forEach(function (b) {
      b.onclick = function () {
        var p = b.dataset.srCard.split('#');
        openCard(p[0], +p[1], { back: function () { renderSearch(); } });
      };
    });
    el('main').querySelectorAll('[data-sr-go]').forEach(function (b) {
      b.onclick = function () { openLesson(b.dataset.srGo); };
    });
  }

  /* ---------------- 跨设备同步（GitHub Gist） ---------------- */
  function syncCard() {
    if (!window.Sync) return '';
    var d = Sync.describe();
    var when = d.lastSync
      ? new Date(d.lastSync).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      : '尚未同步';
    if (!d.connected) {
      return '<div class="tile-card"><div class="tc-h">跨设备同步（GitHub Gist）</div>' +
        '<div class="tc-sub">在手机和电脑上各填一次同一个 GitHub token，进度就会自动同步：学完自动上传，打开时自动拉取，两边都学过会逐条合并。token 只保存在这台设备的浏览器里，只发给 api.github.com。</div>' +
        '<input class="sync-in" id="syToken" type="password" autocomplete="off" spellcheck="false" placeholder="粘贴 GitHub token（只勾 gist 权限）" aria-label="GitHub token">' +
        '<div class="btn-row"><button class="btn green" id="syConnect">连接</button>' +
        '<a class="btn ghost" href="https://github.com/settings/tokens/new?scopes=gist&description=evals-duo%20%E5%AD%A6%E4%B9%A0%E8%BF%9B%E5%BA%A6" target="_blank" rel="noopener">创建 token ↗</a></div>' +
        (d.lastError ? '<div class="sync-err">' + esc(d.lastError) + '</div>' : '') +
        '</div>';
    }
    var st = d.status === 'syncing' ? '正在同步…'
      : d.status === 'error' ? '上次同步出错'
      : d.status === 'offline' ? '离线，联网后自动重试'
      : '已同步';
    return '<div class="tile-card"><div class="tc-h">跨设备同步（GitHub Gist）</div>' +
      '<div class="tc-sub">已连接' + (d.login ? '：' + esc(d.login) : '') + ' · ' + st + ' · 上次同步 ' + when + '</div>' +
      (d.lastError ? '<div class="sync-err">' + esc(d.lastError) +
        (d.lastErrorKind === 'parse' ? ' <button class="link-btn" id="syForce">用本机进度覆盖云端</button>' : '') + '</div>' : '') +
      '<div class="btn-row"><button class="btn green" id="syNow">立即同步</button><button class="btn ghost" id="syOff">断开连接</button></div>' +
      '<div class="tc-sub">云端是你账号下的一份私有 Gist（' + esc(d.file) + '），断开后不会删除，需要时可在 GitHub 的 Gist 页面手动删掉。</div></div>';
  }

  function wireSync() {
    if (!window.Sync) return;
    var t = el('syToken');
    if (t) {
      el('syConnect').onclick = function () {
        var v = t.value.trim();
        if (!v) { App.toast('请先粘贴 token'); return; }
        t.value = '';
        App.toast('正在连接 GitHub…');
        Sync.connect(v).then(function () { App.toast('已连接并完成同步'); App.refresh(); },
          function (e) { App.toast('连接失败：' + e.message); App.refresh(); });
      };
      t.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); el('syConnect').click(); } };
    }
    var now = el('syNow');
    if (now) now.onclick = function () {
      Sync.sync().then(function (r) {
        App.toast(r.pushed ? (r.pulled ? '已合并并上传' : '已上传到云端') : (r.pulled ? '已从云端合并' : '已是最新'));
        App.refresh();
      }, function (e) { App.toast('同步失败：' + e.message); App.refresh(); });
    };
    var off = el('syOff');
    if (off) off.onclick = function () {
      App.confirm('断开同步？', '本机进度会保留，之后不再自动上传或拉取。云端那份进度不会删除。', '断开', '取消', function (yes) {
        if (yes) { Sync.disconnect(); App.toast('已断开'); App.refresh(); }
      });
    };
    var force = el('syForce');
    if (force) force.onclick = function () {
      Sync.sync({ force: true }).then(function () { App.toast('已用本机进度覆盖云端'); App.refresh(); },
        function (e) { App.toast('覆盖失败：' + e.message); App.refresh(); });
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
      '<div class="tc-sub">已完成 ' + lessonsDone + ' / ' + totalLessons + ' 节课 · 复习 ' + S.stats.reviews + ' 次 · 最长连续 ' + S.stats.bestStreak + ' 天 · 错题本 ' + App.mistakeRefs().length + ' 题</div></div>' +

      '<div class="tile-card"><div class="tc-h">成就</div><div class="ach-grid">' +
      App.ACHIEVEMENTS.map(function (a) {
        var on = !!S.achievements[a.id];
        return '<div class="ach' + (on ? ' on' : '') + '"><div class="ach-ico">' + a.icon + '</div><div class="ach-name">' + esc(a.name) + '</div><div class="ach-desc">' + esc(a.desc) + '</div></div>';
      }).join('') + '</div></div>' +

      '<div class="tile-card"><div class="tc-h">设置</div>' +
      toggle('sound', '音效', S.settings.sound) +
      toggle('hearts', '红心机制（答错扣心）', S.settings.hearts) +
      toggle('autoNext', '答对自动下一题', S.settings.autoNext) +
      toggle('unlockAll', '解锁全部单元', S.settings.unlockAll) +
      '<div class="set-row"><span>每日目标</span><div class="seg">' +
      [30, 50, 100].map(function (g) { return '<button class="' + (S.dailyGoal === g ? 'on' : '') + '" data-goal="' + g + '">' + g + ' XP</button>'; }).join('') +
      '</div></div></div>' +

      syncCard() +

      '<div class="tile-card"><div class="tc-h">进度备份</div>' +
      '<div class="tc-sub">' + (App.storageOk()
        ? '进度保存在本机浏览器里。换电脑或清缓存前先导出。'
        : '当前环境无法保存进度：刷新或关闭页面后记录会丢失。长期学习请直接打开本地版 index.html。') + '</div>' +
      '<div class="btn-row"><button class="btn ghost" id="pfExport">导出进度</button><button class="btn ghost" id="pfImport">导入进度</button></div>' +
      '<button class="btn ghost wide" id="pfAnki">导出 Anki 词表</button>' +
      '<button class="btn red wide" id="pfReset">清空全部进度</button>' +
      '<input type="file" id="pfFile" accept="application/json" class="hidden">' +
      '</div>';

    el('main').innerHTML = html;
    wireSync();

    el('main').querySelectorAll('[data-tog]').forEach(function (b) {
      b.onclick = function () {
        var k = b.dataset.tog;
        S.settings[k] = !S.settings[k];
        App.save();
        if (k === 'hearts') App.refillHearts();
        App.refresh();
      };
    });
    el('main').querySelectorAll('[data-goal]').forEach(function (b) {
      b.onclick = function () { S.dailyGoal = +b.dataset.goal; App.save(); App.refresh(); };
    });
    el('pfExport').onclick = function () {
      download('evals-duo-progress-' + App.dateStr() + '.json', App.exportState(), 'application/json');
    };
    el('pfAnki').onclick = exportAnki;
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
      var synced = !!(window.Sync && Sync.describe().connected);
      App.confirm('清空全部进度？',
        synced ? 'XP、连续天数和所有做题记录都会被删除，无法恢复。你已连接云端同步，云端那份也会一起清空。'
          : 'XP、连续天数和所有做题记录都会被删除，无法恢复。',
        '清空', '取消', function (yes) {
          if (!yes) return;
          App.resetState();
          if (!synced) { App.toast('已清空'); App.refresh(); return; }
          // 连着云端时必须强行覆盖，否则下一次同步会把云端进度又合并回来
          Sync.sync({ force: true }).then(function () { App.toast('已清空（含云端）'); },
            function () { App.toast('本机已清空，云端同步失败，稍后请手动同步'); });
          App.refresh();
        });
    };
  }

  function toggle(key, label, on) {
    return '<div class="set-row"><span>' + esc(label) + '</span>' +
      '<button class="switch' + (on ? ' on' : '') + '" data-tog="' + key + '" role="switch" aria-checked="' + (on ? 'true' : 'false') + '" aria-label="' + esc(label) + '"><span class="knob"></span></button></div>';
  }

  /* ---------------- 路由 ---------------- */
  App.goto = function (tab) {
    currentTab = tab;
    document.querySelectorAll('#tabbar button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.tab === tab);
      b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false');
    });
    el('main').scrollTop = 0;
    App.refresh();
  };
  App.refresh = function () {
    App.rollDaily();
    renderTop();
    if (currentTab === 'path') renderPath();
    else if (currentTab === 'review') renderReview();
    else if (currentTab === 'glossary') renderSearch();
    else renderProfile();
  };

  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('#tabbar button').forEach(function (b) {
      b.onclick = function () { App.goto(b.dataset.tab); };
    });
    App.goto('path');
    if (!App.storageOk()) App.toast('当前环境无法保存进度，刷新后记录会丢失');
    var s0 = App.state();
    if (s0.heartsNote) {
      s0.heartsNote = false;
      App.save();
      App.toast('红心已默认关闭，可在「我的 → 设置」里重新打开');
    }
  });

  // 后台同步开始、结束或出错时，如果正停在「我的」页就刷新一下状态（重新渲染不会触发存盘，不会循环）
  if (window.Sync) {
    Sync.on(function () {
      var on = document.querySelector('#tabbar button.on');
      if (on && on.dataset.tab === 'profile') App.refresh();
    });
  }

  document.addEventListener('keydown', function (e) {
    if (!el('modal').classList.contains('hidden')) {
      if (e.key === 'Escape') { e.preventDefault(); (modalEsc || closeModal)(); return; }
      if (e.key === 'Tab') trapTab(e);
      return;
    }
    var pl = el('player');
    if (pl.classList.contains('hidden')) return;
    if (e.key === 'Enter') {
      // 焦点在别的按钮上（退出、收藏、选项…）时，回车就是点它，不抢
      var t = e.target;
      if (t && t.tagName === 'BUTTON' && t.id !== 'act' && t.id !== 'flipBtn') return;
      var act = el('act');
      if (act && !act.disabled) { act.click(); e.preventDefault(); return; }
      var flip = el('flipBtn');
      if (flip) { flip.click(); e.preventDefault(); }
      return;
    }
    if (e.key === 'Escape') { var c = el('plClose'); if (c) c.click(); return; }
    var n = parseInt(e.key, 10);
    if (n >= 1 && n <= 9) {
      var opts = pl.querySelectorAll('#plBody .opt');
      if (!opts.length) opts = pl.querySelectorAll('#plBody .tile');
      if (!opts.length) opts = pl.querySelectorAll('[data-q]');
      if (opts[n - 1]) opts[n - 1].click();
    }
  });
})();
