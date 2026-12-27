/* mindmap.js — 单元知识脑图：HTML 节点 + SVG 连线，无第三方库 */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var COLORS = ['green', 'blue', 'purple', 'orange', 'red', 'yellow'];
  // 节点宽度（px）与间距；高度按实际文字测量后再排
  var W_ROOT = 150, W_LESSON = 168, W_LEAF = 236, GAP = 44, V_GAP = 6, GROUP_GAP = 14;

  function setColor(node, color) {
    node.style.setProperty('--c', 'var(--' + color + ')');
    node.style.setProperty('--cd', 'var(--' + color + '-dark)');
  }

  function render(host, unit, opts) {
    opts = opts || {};
    host.innerHTML = '';
    var wrap = document.createElement('div');
    wrap.className = 'mm';
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', '单元 ' + unit.num + ' 知识脑图');
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'mm-lines');
    svg.setAttribute('aria-hidden', 'true');
    wrap.appendChild(svg);
    host.appendChild(wrap);

    var base = Math.max(0, COLORS.indexOf(unit.color || 'green'));
    var root = document.createElement('div');
    root.className = 'mm-node mm-root';
    root.style.width = W_ROOT + 'px';
    setColor(root, COLORS[base % COLORS.length]);
    root.innerHTML = '<b>单元 ' + unit.num + '</b><span>' + App.esc(unit.title) + '</span>';
    wrap.appendChild(root);

    var groups = [];
    (unit.lessons || []).forEach(function (l, li) {
      var color = COLORS[(base + li) % COLORS.length];
      var g = { color: color, node: null, leaves: [], nodeH: 0, nodeY: 0 };
      var node = document.createElement('button');
      node.type = 'button';
      node.className = 'mm-node mm-lesson' + (App.lessonDone(l.id) ? ' done' : '');
      node.style.width = W_LESSON + 'px';
      node.dataset.lesson = l.id;
      setColor(node, color);
      var cards = 0;
      (l.steps || []).forEach(function (s, i) {
        if (s.type !== 'card') return;
        cards++;
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'mm-node mm-leaf';
        b.style.width = W_LEAF + 'px';
        b.dataset.lesson = l.id;
        b.dataset.idx = i;
        var title = s.title || App.plain(s.body).slice(0, 24);
        // 单行显示放不下的标题，用悬停提示补全
        b.title = (s.tag ? s.tag + ' · ' : '') + title;
        setColor(b, color);
        b.innerHTML = (s.tag ? '<span class="mm-tag">' + App.esc(s.tag) + '</span>' : '') +
          '<span class="mm-leaf-t">' + App.esc(title) + '</span>';
        wrap.appendChild(b);
        g.leaves.push(b);
      });
      node.innerHTML = '<span class="mm-l-title">' + App.esc(l.title) + '</span>' +
        '<span class="mm-l-meta">' + (l.kind === 'quiz' ? '🏆 单元测验' : '📖 ' + cards + ' 张卡') +
        (App.lessonDone(l.id) ? ' · ✓' : '') + '</span>';
      wrap.appendChild(node);
      g.node = node;
      groups.push(g);
    });

    // 先量高度，再自上而下排布；showLeaves=false 时只排课时骨架
    var xL = W_ROOT + GAP, xLeaf = xL + W_LESSON + GAP;
    var w = xLeaf + W_LEAF;
    var rootH = root.offsetHeight;
    wrap.style.width = w + 'px';
    svg.setAttribute('width', w);

    function path(x1, y1, x2, y2, color, sw) {
      var p = document.createElementNS(NS, 'path');
      var dx = (x2 - x1) / 2;
      p.setAttribute('class', 'mm-line');
      p.setAttribute('d', 'M' + x1 + ' ' + y1 + ' C' + (x1 + dx) + ' ' + y1 + ' ' + (x2 - dx) + ' ' + y2 + ' ' + x2 + ' ' + y2);
      p.setAttribute('stroke-width', sw);
      p.style.stroke = 'var(--' + color + ')';
      svg.appendChild(p);
    }

    function draw(showLeaves) {
      // 先切换显示再量高度：隐藏着的节点量出来是 0
      groups.forEach(function (g) {
        g.leaves.forEach(function (b) { b.style.display = showLeaves ? '' : 'none'; });
      });
      var y = 0;
      groups.forEach(function (g) {
        var hy = y;
        if (showLeaves) {
          g.leaves.forEach(function (b) {
            b._h = b.offsetHeight;
            b._y = hy;
            hy += b._h + V_GAP;
          });
          if (g.leaves.length) hy -= V_GAP;
        }
        var gh = Math.max(g.nodeH || (g.nodeH = g.node.offsetHeight), hy - y);
        g.nodeY = y + (gh - g.nodeH) / 2;
        y += gh + GROUP_GAP;
      });
      var h = Math.ceil(Math.max(rootH + 8, y - GROUP_GAP));
      wrap.style.height = h + 'px';
      wrap.dataset.h = h;
      svg.setAttribute('height', h);
      svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var rootY = (h - rootH) / 2;
      root.style.left = '0px';
      root.style.top = rootY + 'px';
      var rootMid = rootY + rootH / 2;
      groups.forEach(function (g) {
        g.node.style.left = xL + 'px';
        g.node.style.top = g.nodeY + 'px';
        var ly = g.nodeY + g.nodeH / 2;
        path(W_ROOT, rootMid, xL, ly, g.color, 3);
        g.leaves.forEach(function (b) {
          if (!showLeaves) return;
          b.style.left = xLeaf + 'px';
          b.style.top = b._y + 'px';
          path(xL + W_LESSON, ly, xLeaf, b._y + b._h / 2, g.color, 2);
        });
      });
      wrap.dataset.mode = showLeaves ? 'full' : 'skeleton';
      return { width: w, height: h };
    }

    wrap.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.mm-node') : null;
      if (!b || !wrap.contains(b)) return;
      if (b.classList.contains('mm-leaf')) {
        if (opts.onCard) opts.onCard(b.dataset.lesson, +b.dataset.idx);
      } else if (b.classList.contains('mm-lesson')) {
        if (opts.onLesson) opts.onLesson(b.dataset.lesson);
      }
    });

    var size = draw(true);
    // 供界面切换「只看课时 / 展开全部」
    function toggle(showLeaves) { return draw(showLeaves !== false); }
    return { width: size.width, height: size.height, nodes: wrap.querySelectorAll('.mm-node').length, toggle: toggle };
  }

  window.MindMap = { render: render };
})();
