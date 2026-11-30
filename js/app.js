/* Sprint 1: タイトル・モード選択・注意書き・進行表示・町マップ・土地情報パネル・メニュー
   Sprint 2: 課題発見(ステップ①)・用語ヒント・用語集 */
(function () {
  'use strict';
  var K = window.KUKAKU;
  var T = K.texts;
  var D = K.town;
  var SVGNS = 'http://www.w3.org/2000/svg';
  var root = document.getElementById('app');

  var state = {
    screen: 'title', // 'title' | 'notice' | 'map' | 'wip'
    mode: null, // 'owner' | 'trainee'
    step: 1, // 1 始まり
    dialogIndex: 0,
    genpoIndex: 0, // ステップ②のセリフの位置
    selectedId: null,
    found: {}, // 見つけた困りごと { fire: true, ... }
    skipped: false, // 課題発見をスキップした
    hintOn: false, // 30 秒発見がなく、未発見の場所を点滅させている
    justCompleted: false,
    seen: {}, // 1 回のプレイで、ヒントを表示済みの用語
    puzzleIndex: 0, // ステップ③のセリフの位置
    puzzle: newPuzzle(), // 換地パズルの途中経過(置いた位置・向き・選択)
    puzzleShown: false, // パズルの盤を出した(「パズルをはじめる」を押した)
    scene: 0, // ステップ④⑤の場面(0〜3)
    scenesDone: false, // 4 場面を最後まで見た(パズルをやり直したあとは、清算金へ直接進む)
    settleSeen: null, // 清算金の画面で、前に見せた結果(置き直したときの比較用)
  };
  function newPuzzle() { return { placed: {}, rot: {}, selected: null, hint: null, stuck: false }; }
  var hintTimer = null;
  var pending = []; // 描画後に初出の用語ヒントを出す文章 { text, host }

  // ---------- DOM ヘルパー ----------
  function h(tag, attrs) {
    var el = document.createElement(tag);
    build(el, attrs, arguments, 2);
    return el;
  }
  function s(tag, attrs) {
    var el = document.createElementNS(SVGNS, tag);
    build(el, attrs, arguments, 2);
    return el;
  }
  function build(el, attrs, args, from) {
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') el.setAttribute('class', v);
        else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    for (var i = from; i < args.length; i++) {
      var c = args[i];
      if (c === null || c === undefined || c === false) continue;
      el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
    }
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
  function fmt(tpl, n) { return tpl.replace('{n}', n); }
  function $(id) { return document.getElementById(id); }

  // ---------- 用語ヒント ----------
  // 文章中の用語を、タップで説明が見られるボタンにする。auto: 初めて出た用語は描画後に自動でヒントを出す
  function rich(text, host, o) {
    o = o || {};
    var span = h('span', { class: 'rich' });
    K.glossary.tokenize(text, o.self).forEach(function (t) {
      if (t.term) {
        function open(e) { e.stopPropagation(); showHint(host, [t.term], !!o.inHint); }
        span.appendChild(h('span', {
          class: 'term', role: 'button', tabindex: 0, 'data-term': t.term, 'aria-label': t.term + 'の説明を見る',
          onclick: open,
          onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e); } },
        }, t.surface || t.term));
      } else span.appendChild(document.createTextNode(t.text));
    });
    if (o.auto) pending.push({ text: text, host: host });
    return span;
  }
  function hintHost(id) {
    return h('div', { class: 'hint-host', id: id || null, 'aria-live': 'polite' });
  }
  function hideHint(host) {
    host._cur = null; host._hist = [];
    clear(host);
  }
  function showHint(host, terms, fromHint) {
    if (fromHint && host._cur) (host._hist = host._hist || []).push(host._cur);
    else host._hist = [];
    host._cur = terms;
    drawHint(host);
  }
  function drawHint(host) {
    var TH = T.hint;
    clear(host);
    var card = h('div', { class: 'hint-card', role: 'status' },
      h('div', { class: 'hint-head' },
        h('span', { class: 'hint-title' }, TH.heading),
        h('button', { class: 'btn secondary hint-close', type: 'button', onclick: function (e) { e.stopPropagation(); hideHint(host); } }, TH.close)));
    host._cur.forEach(function (term) {
      var e = K.glossary.byTerm[term];
      state.seen[term] = true;
      card.appendChild(h('div', { class: 'hint-item', 'data-term': term },
        h('b', { class: 'hint-term' }, term),
        h('span', { class: 'hint-yomi' }, '(' + e.yomi + ')'),
        h('p', { class: 'hint-desc' }, rich(e.desc, host, { self: term, inHint: true }))));
    });
    if (host._hist && host._hist.length) {
      card.appendChild(h('button', {
        class: 'btn secondary hint-back', type: 'button',
        onclick: function (ev) { ev.stopPropagation(); host._cur = host._hist.pop(); drawHint(host); },
      }, T.hint.back));
    }
    host.appendChild(card);
  }
  // 描画が済んだ文章のうち、まだ説明していない用語があれば、その場所のヒント欄に出す
  function flushAuto() {
    var list = pending, hosts = [], terms = [];
    pending = [];
    list.forEach(function (p) {
      if (!document.body.contains(p.host)) return;
      var i = hosts.indexOf(p.host);
      if (i < 0) { hosts.push(p.host); terms.push([]); i = hosts.length - 1; }
      K.glossary.termsIn(p.text).forEach(function (t) {
        if (!state.seen[t] && terms[i].indexOf(t) < 0) terms[i].push(t);
      });
    });
    hosts.forEach(function (host, i) { if (terms[i].length) showHint(host, terms[i], false); });
  }

  // ---------- 画面切り替え ----------
  function closeOverlays() {
    var layer = document.getElementById('overlay-layer');
    if (layer) clear(layer);
  }
  function show(screen) {
    state.screen = screen;
    stopHintTimer();
    pending = [];
    closeOverlays();
    clear(root);
    root.appendChild(h('div', { id: 'overlay-layer' }));
    stopGenpo(); stopPuzzle(); stopKouji();
    var el = screen === 'title' ? renderTitle() : screen === 'notice' ? renderNotice() : screen === 'wip' ? renderWip() : screen === 'genpo' ? renderGenpo() : screen === 'puzzle' ? renderPuzzle() : screen === 'kouji' ? renderKouji() : screen === 'seisan' ? renderSeisan() : screen === 'finish' ? renderFinish() : renderMap();
    root.insertBefore(el, root.firstChild);
    window.scrollTo(0, 0);
    if (screen === 'map') { refreshDiscovery(); startHintTimer(); }
    updateMapScale();
    flushAuto();
    if (screen === 'genpo') startGenpo();
    if (screen === 'puzzle') startPuzzle();
    if (screen === 'kouji') startKouji();
  }

  // ---------- タイトル ----------
  function renderTitle() {
    function modeBtn(key) {
      var m = T.modes[key];
      return h('button', { class: 'mode-btn', type: 'button', 'data-mode': key, onclick: function () { startMode(key); } },
        h('span', { class: 'mode-label' }, m.label),
        h('span', { class: 'mode-sub' }, m.sub));
    }
    return h('main', { class: 'title-screen' },
      h('h1', null, T.gameTitle),
      h('p', { class: 'subtitle' }, T.gameSubtitle),
      modeBtn('owner'),
      modeBtn('trainee'));
  }

  function startMode(mode) {
    state.mode = mode;
    state.step = 1;
    state.dialogIndex = 0; state.genpoIndex = 0; state.puzzleIndex = 0; state.puzzle = newPuzzle();
    state.puzzleShown = false; state.scene = 0; state.scenesDone = false; state.settleSeen = null;
    state.selectedId = null;
    state.found = {}; state.skipped = false; state.hintOn = false; state.justCompleted = false; state.seen = {};
    show('notice');
  }

  // ---------- 注意書き ----------
  function renderNotice() {
    var host = hintHost('notice-hint');
    return h('div', {
      class: 'notice-screen', id: 'notice',
      onclick: function (e) { if (!(e.target.closest && e.target.closest('.term, .hint-card'))) show('map'); },
    },
      h('h2', null, T.notice.heading),
      h('p', null, rich(T.notice.body, host, { auto: true })),
      host,
      h('button', { class: 'tap', type: 'button', id: 'notice-ok', onclick: function (e) { e.stopPropagation(); show('map'); } }, T.notice.tap));
  }

  // ---------- 進行表示 ----------
  function renderProgress() {
    var names = T.steps[state.mode];
    var ol = h('ol', { class: 'progress', id: 'progress', 'aria-label': '事業の流れ' });
    names.forEach(function (name, i) {
      var n = i + 1;
      var cls = n === state.step ? 'current' : n < state.step ? 'done' : '';
      ol.appendChild(h('li', { class: cls, 'aria-current': n === state.step ? 'step' : null, 'data-step': n },
        h('span', { class: 'num' }, n < state.step ? '✓' : n),
        h('span', { class: 'label' }, labelNodes(name))));
    });
    return ol;
  }
  // 「・」の直後でだけ改行できるようにする
  function labelNodes(name) {
    var parts = name.split('・'), out = [];
    parts.forEach(function (t, i) {
      out.push(document.createTextNode(i < parts.length - 1 ? t + '・' : t));
      if (i < parts.length - 1) out.push(document.createElement('wbr'));
    });
    var f = document.createDocumentFragment();
    out.forEach(function (n) { f.appendChild(n); });
    return f;
  }
  function setStep(n) {
    var max = T.steps[state.mode].length;
    state.step = Math.max(1, Math.min(max, n));
    var old = document.getElementById('progress');
    if (old) old.parentNode.replaceChild(renderProgress(), old);
  }

  // ---------- 町マップ画面 ----------
  function renderMap() {
    var header = h('header', { class: 'header' },
      h('div', { class: 'topbar' },
        h('h1', { class: 'map-title' }, T.map.title),
        h('button', { class: 'menu-btn', type: 'button', id: 'menu-btn', onclick: openMenu }, T.menu.button)),
      renderProgress());

    var dialogHost = hintHost('dialog-hint');
    var body = h('main', { class: 'screen-body' },
      renderDialog(dialogHost, mapDialogCfg()),
      dialogHost,
      renderDiscover(),
      h('div', { id: 'result' }),
      renderMapSvg(),
      renderLegend(),
      renderSummary(),
      h('p', { class: 'map-note' }, T.map.note));

    return h('div', { class: 'game-screen' }, header, body);
  }

  // セリフ送り(タップで次へ。最後の文は表示したまま残る)
  // cfg: { lines, get(), set(i), onLast() } 町マップとステップ②で共用する
  function mapDialogCfg() {
    return {
      lines: T.mapIntro[state.mode],
      get: function () { return state.dialogIndex; },
      set: function (i) { state.dialogIndex = i; },
      onLast: startHintTimer, // 30 秒は、セリフを読み終えてから数える
      lastLabel: T.dialogMap, lastAction: scrollMapIntoView, // 最後のセリフのあと、ボタンで地図が全部見える位置へ
    };
  }
  function scrollMapIntoView() {
    var wrap = document.querySelector('.map-wrap'), hd = document.querySelector('.header');
    if (!wrap) return;
    var top = wrap.getBoundingClientRect().top + window.pageYOffset - (hd ? hd.getBoundingClientRect().height : 0) - 8;
    window.scrollTo(0, Math.max(0, top));
  }
  function renderDialog(host, cfg) {
    var lines = cfg.lines, idx = cfg.get();
    var more = idx < lines.length - 1;
    function advance() {
      if (cfg.get() < lines.length - 1) {
        cfg.set(cfg.get() + 1);
        var old = $('dialog');
        old.parentNode.replaceChild(renderDialog(host, cfg), old);
        hideHint(host);
        flushAuto();
        if (cfg.get() === lines.length - 1 && cfg.onLast) cfg.onLast();
      }
    }
    return h('div', {
      class: 'dialog' + (more ? ' more' : ''), id: 'dialog',
      onclick: function (e) { if (!(e.target.closest && e.target.closest('.term'))) advance(); },
    },
      h('span', { class: 'dialog-text' }, rich(lines[idx], host, { auto: true })),
      more ? h('button', { class: 'dialog-more', type: 'button', onclick: function (e) { e.stopPropagation(); advance(); } }, T.dialogMore + ' ▼')
        : cfg.lastAction && !(cfg.hideLast && cfg.hideLast()) ? h('button', { class: 'dialog-more', type: 'button', id: 'dialog-map', onclick: function (e) { e.stopPropagation(); cfg.lastAction(); } }, cfg.lastLabel + ' ▼') : null);
  }

  // ---------- 課題発見(ステップ①) ----------
  function foundCount() { return T.issues.filter(function (i) { return state.found[i.id]; }).length; }
  function discoverDone() { return state.skipped || foundCount() === T.issues.length; }

  function renderDiscover() {
    var DT = T.discover[state.mode];
    return h('div', { class: 'discover', id: 'discover' },
      h('div', { class: 'discover-count', 'aria-live': 'polite' }, DT.counter + ' ', h('b', { id: 'found-count' }, '0/' + T.issues.length)),
      h('button', { class: 'btn secondary skip-btn', type: 'button', id: 'skip-btn', onclick: doSkip }, T.discover.skip));
  }

  // 見つけた数・まとめ・地図上の印を、今の状態に合わせて作り直す
  function refreshDiscovery() {
    var cnt = $('found-count');
    if (!cnt) return;
    cnt.textContent = foundCount() + '/' + T.issues.length;
    var skip = $('skip-btn');
    if (skip) skip.hidden = discoverDone();
    renderResult();
    renderIssueLayer();
    updateMapScale();
  }

  function renderResult() {
    var box = $('result');
    clear(box);
    if (!discoverDone()) return;
    var DT = T.discover[state.mode];
    var host = hintHost('result-hint');
    var card = h('section', { class: 'result-card', id: 'result-card' });
    if (state.skipped) {
      var ul = h('ul', { class: 'issue-list', id: 'issue-list' });
      T.issues.forEach(function (it) {
        // 用語ヒントは、その説明文のすぐ下に出す(用語から離れないように、項目ごとに置く)
        var ih = hintHost();
        ul.appendChild(h('li', { 'data-issue': it.id },
          h('span', { class: 'issue-list-icon', 'aria-hidden': 'true' }, it.icon),
          h('div', { class: 'issue-list-body' },
            h('b', null, it.title[state.mode]),
            h('p', null, rich(it.text[state.mode], ih, { auto: true })),
            ih)));
      });
      card.appendChild(h('h2', null, DT.listHeading));
      card.appendChild(ul);
    }
    card.appendChild(h('h2', null, DT.summaryHeading));
    card.appendChild(h('p', { class: 'result-summary', id: 'result-summary' }, rich(T.issueSummary[state.mode], host, { auto: true })));
    card.appendChild(host);
    card.appendChild(h('button', { class: 'btn next-btn', type: 'button', id: 'next-btn', onclick: goNext }, T.discover.next));
    box.appendChild(card);
  }

  function doSkip() {
    state.skipped = true;
    stopHintTimer();
    refreshDiscovery();
    flushAuto();
    scrollToResult();
  }
  function scrollToResult() {
    var c = $('result-card');
    if (c && c.scrollIntoView) c.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }
  function goNext() {
    state.step = 2;
    if (state.mode === 'owner') { state.genpoIndex = 0; show('genpo'); } // 研修モードのステップ②は後続スプリント
    else show('wip');
  }

  // 30 秒新しい発見がなければ、未発見の場所を点滅させる
  function stopHintTimer() { if (hintTimer) { clearTimeout(hintTimer); hintTimer = null; } }
  function startHintTimer() {
    stopHintTimer();
    if (state.screen !== 'map' || discoverDone()) return;
    if (state.dialogIndex < T.mapIntro[state.mode].length - 1) return; // セリフを読み終えるまでは数えない
    hintTimer = setTimeout(function () {
      hintTimer = null;
      if (state.screen !== 'map' || discoverDone()) return;
      state.hintOn = true;
      renderIssueLayer();
      updateMapScale();
    }, K.app.hintDelayMs);
  }

  function renderIssueLayer() {
    var svg = $('town-map');
    if (!svg) return;
    var layer = svg.querySelector('#issue-layer');
    if (!layer) { layer = s('g', { id: 'issue-layer' }); svg.appendChild(layer); }
    clear(layer);
    var reveal = state.skipped;
    function key(id) { return function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openIssue(id); } }; }
    // 1) タップの当たり判定(見えない)
    T.issues.forEach(function (it) {
      (D.issueSpots[it.id] || []).forEach(function (sp) {
        var common = { class: 'hotspot', tabindex: 0, role: 'button', 'aria-label': T.discover.spotLabel, 'data-issue': it.id, onclick: function () { openIssue(it.id); }, onkeydown: key(it.id) };
        if (sp.c) {
          common['data-sx'] = sp.c[0]; common['data-sy'] = sp.c[1];
          layer.appendChild(s('g', common, s('circle', { class: 'hit-circle', r: 24 })));
        } else {
          common.x = sp.rect[0]; common.y = sp.rect[1]; common.width = sp.rect[2]; common.height = sp.rect[3];
          layer.appendChild(s('rect', common));
        }
      });
    });
    // 2) 見つけた(またはスキップで明かした)場所の印
    T.issues.forEach(function (it) {
      var found = !!state.found[it.id];
      if (!found && !reveal) return;
      (D.issueSpots[it.id] || []).forEach(function (sp) {
        if (!sp.c || !sp.mark) return;
        var g = s('g', {
          class: 'issue-marker' + (found ? ' found' : ''), 'data-issue': it.id, 'data-sx': sp.c[0], 'data-sy': sp.c[1],
          onclick: function () { openIssue(it.id); },
        },
          s('circle', { class: 'marker-bg', r: 16 }),
          s('text', { class: 'marker-emoji', x: 0, y: 6.5 }, it.icon));
        if (found) {
          g.appendChild(s('circle', { class: 'marker-check-bg', cx: 12, cy: -12, r: 10 }));
          g.appendChild(s('text', { class: 'marker-check', x: 12, y: -7 }, '✓'));
        }
        layer.appendChild(g);
      });
    });
    // 3) 30 秒発見がないときの点滅(未発見の場所だけ)
    if (state.hintOn && !reveal) {
      T.issues.forEach(function (it) {
        if (state.found[it.id]) return;
        (D.issueSpots[it.id] || []).forEach(function (sp) {
          if (sp.c) {
            layer.appendChild(s('g', { class: 'pulse', 'data-issue': it.id, 'data-sx': sp.c[0], 'data-sy': sp.c[1] },
              s('circle', { class: 'pulse-ring', r: 20 }),
              s('text', { class: 'pulse-q', x: 0, y: 7 }, '?')));
          } else {
            layer.appendChild(s('rect', { class: 'pulse pulse-rect', 'data-issue': it.id, x: sp.rect[0], y: sp.rect[1], width: sp.rect[2], height: sp.rect[3], rx: 8 }));
          }
        });
      });
    }
  }

  function openIssue(id) {
    var it = T.issues.filter(function (x) { return x.id === id; })[0];
    if (!it) return;
    var DT = T.discover[state.mode];
    var newly = !state.found[id];
    if (newly) {
      state.found[id] = true;
      state.hintOn = false;
      state.justCompleted = discoverDone();
      refreshDiscovery();
      startHintTimer();
    }
    var host = hintHost('issue-hint');
    var card = h('div', { class: 'sheet-card issue-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'issue-title', id: 'issue-panel', 'data-issue': id },
      newly ? h('p', { class: 'issue-new', id: 'issue-new' }, DT.found + ' ', h('b', null, foundCount() + '/' + T.issues.length)) : null,
      h('div', { class: 'issue-head' }, h('span', { class: 'issue-icon', 'aria-hidden': 'true' }, it.icon), h('span', { class: 'issue-kind' }, DT.heading)),
      h('h2', { id: 'issue-title' }, it.title[state.mode]),
      h('p', { class: 'issue-text', id: 'issue-text' }, rich(it.text[state.mode], host, { auto: true })),
      host,
      h('button', { class: 'btn', type: 'button', id: 'issue-close', onclick: closeIssue }, T.discover.close));
    var ov = h('div', { class: 'overlay sheet', id: 'issue-overlay', onclick: function (e) { if (e.target === ov) closeIssue(); } }, card);
    var layer = overlayLayer();
    clear(layer);
    layer.appendChild(ov);
    $('issue-close').focus();
    flushAuto();
  }
  function closeIssue() {
    closeOverlays();
    if (state.justCompleted) { state.justCompleted = false; scrollToResult(); }
  }

  // ---------- 減歩の体験(ステップ②・地権者モード) ----------
  var figTimers = [], mapTimers = [], gObserver = null;
  function later(list, fn, ms) { list.push(setTimeout(fn, ms)); }
  function clearList(list) { while (list.length) clearTimeout(list.pop()); }
  function stopGenpo() {
    clearList(figTimers); clearList(mapTimers);
    if (gObserver) { gObserver.disconnect(); gObserver = null; }
  }
  function pctText(t) { return (t / 10).toFixed(1) + '%'; }
  function reflow(el) { void el.getBoundingClientRect(); void window.getComputedStyle(el).transform; }
  function reduceMotion() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }

  function renderGenpo() {
    var G = T.genpo, row = D.genpo.byId[D.playerParcelId];
    var lines = G.intro.map(function (l) { return l.replace('{n}', (row.totalT / 10).toFixed(1)); });
    var host = hintHost('genpo-hint');
    var cfg = { lines: lines, get: function () { return state.genpoIndex; }, set: function (i) { state.genpoIndex = i; } };
    var header = h('header', { class: 'header' },
      h('div', { class: 'topbar' },
        h('h1', { class: 'map-title' }, G.heading),
        h('button', { class: 'menu-btn', type: 'button', id: 'menu-btn', onclick: openMenu }, T.menu.button)),
      renderProgress());
    var body = h('main', { class: 'screen-body genpo-screen' },
      renderGenpoFigure(row),
      renderDialog(host, cfg),
      host,
      renderGenpoTown(),
      h('section', { class: 'teaser', id: 'genpo-teaser' },
        h('h2', null, '❓ ' + G.teaserHeading),
        h('p', null, G.teaser)),
      h('button', { class: 'btn next-btn', type: 'button', id: 'genpo-next', onclick: function () { state.step = 3; show('puzzle'); } }, G.next),
      h('p', { class: 'map-note' }, G.note));
    return h('div', { class: 'game-screen' }, header, body);
  }

  function renderGenpoFigure(row) {
    var G = T.genpo;
    function dest(k, label, sub) {
      return h('div', { class: 'dest ' + k, id: 'dest-' + k },
        h('span', { class: 'slot', id: 'slot-' + k }),
        h('span', { class: 'dest-text' }, h('b', null, label), h('span', { class: 'dest-sub' }, sub)));
    }
    var stage = h('div', { class: 'stage', id: 'genpo-stage', 'data-phase': 'before' },
      h('div', { class: 'stage-label', 'aria-live': 'polite' },
        h('span', { class: 'lab-before' }, G.before + ' ', h('b', null, row.area + '㎡')),
        h('span', { class: 'lab-after' }, G.after + ' ', h('b', null, row.remain + '㎡'))),
      h('div', { class: 'bar-track' },
        h('div', { class: 'seg-remain', id: 'seg-remain', style: '--remain:' + (row.remT / 10) + '%' },
          h('span', { class: 't-before' }, G.stageBefore),
          h('span', { class: 't-after' }, G.stageAfter)),
        h('div', { class: 'piece pub', id: 'piece-pub', 'aria-hidden': 'true', style: 'left:' + (row.remT / 10) + '%;width:' + (row.pubT / 10) + '%' }, '公'),
        h('div', { class: 'piece res', id: 'piece-res', 'aria-hidden': 'true', style: 'left:' + ((row.remT + row.pubT) / 10) + '%;width:' + (row.resT / 10) + '%' }, '保')),
      h('div', { class: 'dests' },
        dest('pub', G.destPublic, G.destPublicSub),
        dest('res', G.destReserve, G.destReserveSub)));

    function tr(key, chip, label, sub, area, t) {
      return h('tr', { class: 'row-' + key, 'data-row': key },
        h('th', { scope: 'row' },
          chip ? h('span', { class: 'chip ' + key, 'aria-hidden': 'true' }, chip) : null,
          h('span', { class: 'row-label' }, h('b', null, label), sub ? h('span', { class: 'row-sub' }, sub) : null)),
        h('td', { class: 'num-area' }, area + '㎡'),
        h('td', { class: 'num-pct' }, pctText(t)));
    }
    var table = h('table', { class: 'genpo-table', id: 'genpo-table' },
      h('tbody', null,
        tr('before', null, G.rowBefore, null, row.area, 1000),
        tr('public', '公', G.rowPublic, G.rowPublicSub, row.pub, row.pubT),
        tr('reserve', '保', G.rowReserve, G.rowReserveSub, row.res, row.resT),
        tr('after', null, G.rowAfter, null, row.remain, row.remT),
        tr('total', null, G.rowTotal, G.rowTotalSub, row.pub + row.res, row.totalT)));
    var eq = h('div', { class: 'equation', id: 'genpo-eq' },
      h('span', { class: 'eq-label' }, G.equation),
      h('b', { class: 'eq-num' }, row.pub + '㎡ + ' + row.res + '㎡ + ' + row.remain + '㎡ = ' + row.area + '㎡'));
    return h('section', { class: 'genpo-card', id: 'genpo-card' },
      h('h2', null, G.youCard),
      stage,
      h('button', { class: 'btn secondary replay-btn', type: 'button', id: 'genpo-replay', onclick: function () { runFigure(); } }, G.replay),
      table, eq);
  }

  function renderGenpoTown() {
    var G = T.genpo, tot = D.genpo.total;
    function sw(cls) { return h('span', { class: 'sw ' + cls }); }
    var legend = h('ul', { class: 'legend' },
      h('li', null, sw('pubsw'), G.legendPublic),
      h('li', null, sw('ressw'), G.legendReserve),
      h('li', null, sw('remsw'), G.legendRemain));
    var tb = h('tbody');
    D.genpo.rows.forEach(function (r) {
      var you = isYou({ id: r.id });
      tb.appendChild(h('tr', { 'data-parcel': r.id, class: you ? 'you-row' : null },
        h('th', { scope: 'row' }, r.owner, you ? h('span', { class: 'you-tag' }, G.youTag) : null),
        h('td', null, r.area + '㎡'),
        h('td', null, (r.pub + r.res) + '㎡'),
        h('td', null, pctText(r.totalT))));
    });
    tb.appendChild(h('tr', { class: 'total-row', 'data-parcel': 'ALL' },
      h('th', { scope: 'row' }, G.totalRow),
      h('td', null, tot.area + '㎡'),
      h('td', null, (tot.pub + tot.res) + '㎡'),
      h('td', null, pctText(tot.totalT))));
    var H = G.tableHead;
    var table = h('table', { class: 'genpo-table town-table', id: 'town-table' },
      h('thead', null, h('tr', null, h('th', null, H.owner), h('th', null, H.before), h('th', null, H.out), h('th', null, H.rate))),
      tb);
    var sum = G.townSum.replace('{a}', tot.area).replace('{p}', tot.pub).replace('{r}', tot.res).replace('{m}', tot.remain).replace('{t}', (tot.totalT / 10).toFixed(1));
    return h('section', { class: 'genpo-card', id: 'genpo-town' },
      h('h2', null, G.townHeading),
      h('p', { class: 'lead' }, G.townLead),
      h('div', { class: 'map-wrap', id: 'genpo-map-wrap' }, renderGenpoMap()),
      legend,
      h('p', { class: 'map-model-note', id: 'genpo-model-note' }, G.townModel),
      h('button', { class: 'btn secondary replay-btn', type: 'button', id: 'genpo-town-replay', onclick: function () { runMap(); } }, G.townReplay),
      table,
      h('p', { class: 'town-sum', id: 'town-sum' }, sum));
  }

  // 8 人全員の土地。破線=整理前の境界(出した分は青=道路・公園・紫=保留地)、色つき=縮んだあとの土地
  function renderGenpoMap() {
    var vb = D.viewBox, tot = D.genpo.total;
    var share = tot.pubT / tot.totalT;
    var svg = s('svg', { class: 'map-svg genpo-map', id: 'genpo-map', viewBox: vb.join(' '), role: 'img', 'aria-label': T.genpo.mapLabel });
    svg.appendChild(s('defs', null,
      s('linearGradient', { id: 'ring-grad', x1: 0, y1: 0, x2: 1, y2: 0 },
        s('stop', { offset: 0, 'stop-color': '#7fb2ea' }), s('stop', { offset: share, 'stop-color': '#7fb2ea' }),
        s('stop', { offset: share, 'stop-color': '#bf93e6' }), s('stop', { offset: 1, 'stop-color': '#bf93e6' }))));
    svg.appendChild(s('rect', { x: 0, y: 0, width: vb[2], height: vb[3], fill: '#faf8f0' }));
    var d = D.district;
    svg.appendChild(s('rect', { class: 'district', x: d[0], y: d[1], width: d[2], height: d[3] }));
    D.roads.forEach(function (r) { svg.appendChild(s('rect', { class: 'road', x: r.rect[0], y: r.rect[1], width: r.rect[2], height: r.rect[3] })); });
    D.parcels.forEach(function (p) {
      var you = isYou(p), row = D.genpo.byId[p.id];
      var pts = p.points.map(function (q) { return q.join(','); }).join(' ');
      var g = s('g', { class: 'parcel ' + p.shape + (you ? ' you' : ''), 'data-parcel': p.id });
      if (you) g.appendChild(s('polygon', { class: 'halo', points: pts })); // 小野さんの目印は、縁の外側にはみ出す橙の線(縁の青/紫を隠さない)
      g.appendChild(s('polygon', { class: 'ring', points: pts }));
      var sh = s('g', { class: 'shrinker', style: '--s:' + Math.sqrt(row.remain / row.area).toFixed(4) },
        s('polygon', { class: 'base', points: pts }));
      g.appendChild(sh);
      var lx = p.label[0], ly = p.label[1];
      g.appendChild(s('text', { class: 'owner-label', x: lx, y: you ? ly - 6 : ly + 6 }, p.owner));
      if (you) {
        g.appendChild(s('rect', { class: 'you-badge', x: lx - 30, y: ly + 2, width: 60, height: 22, rx: 11 }));
        g.appendChild(s('text', { class: 'you-text', x: lx, y: ly + 20 }, '★' + T.map.youLabel));
      }
      svg.appendChild(g);
    });
    return svg;
  }

  function setPhase(p) { var st = $('genpo-stage'); if (st) st.setAttribute('data-phase', p); }
  // 公共減歩・保留地減歩の 2 つの欠片を、それぞれの行き先(枠)へ動かす
  function movePieces(animate) {
    ['pub', 'res'].forEach(function (k) {
      var pc = $('piece-' + k), slot = $('slot-' + k);
      if (!pc || !slot) return;
      pc.style.transition = 'none'; pc.style.transform = 'none';
      var a = pc.getBoundingClientRect(), b = slot.getBoundingClientRect();
      var tf = 'translate(' + (b.left + (b.width - a.width) / 2 - a.left) + 'px,' + (b.top + (b.height - a.height) / 2 - a.top) + 'px)';
      if (animate) { reflow(pc); pc.style.transition = ''; pc.style.transform = tf; }
      else { pc.style.transform = tf; reflow(pc); pc.style.transition = ''; }
    });
  }
  function placePieces() { // 画面の大きさが変わったとき、動かし終えた欠片の位置を置き直す
    var st = $('genpo-stage');
    if (st && st.getAttribute('data-phase') === 'moved') movePieces(false);
  }
  function runFigure() {
    var st = $('genpo-stage');
    if (!st) return;
    clearList(figTimers);
    st.classList.add('no-anim');
    ['pub', 'res'].forEach(function (k) { var pc = $('piece-' + k); if (pc) pc.style.transform = ''; });
    setPhase('before');
    reflow(st);
    st.classList.remove('no-anim');
    if (reduceMotion()) { setPhase('moved'); movePieces(false); return; }
    later(figTimers, function () { setPhase('shrunk'); }, 700);
    later(figTimers, function () { setPhase('moved'); movePieces(true); }, 2400);
  }
  function setMapShrunk(on, instant) {
    var svg = $('genpo-map');
    if (!svg) return;
    if (instant) svg.classList.add('no-anim');
    if (on) svg.classList.add('shrunk'); else svg.classList.remove('shrunk');
    if (instant) { reflow(svg); svg.classList.remove('no-anim'); }
  }
  function runMap() {
    clearList(mapTimers);
    if (gObserver) { gObserver.disconnect(); gObserver = null; }
    setMapShrunk(false, true);
    if (reduceMotion()) { setMapShrunk(true, true); return; }
    later(mapTimers, function () { setMapShrunk(true); }, 400);
  }
  function startGenpo() {
    runFigure();
    var wrap = $('genpo-map-wrap');
    if (reduceMotion() || !wrap || !('IntersectionObserver' in window)) { runMap(); return; }
    // 町全体の地図は、画面に見えてから縮み始める(見ないうちに終わらないように)。見ないままでも 9 秒後には縮んだ状態にする
    gObserver = new IntersectionObserver(function (es) {
      if (es.some(function (e) { return e.isIntersecting; })) runMap();
    }, { threshold: 0.35 });
    gObserver.observe(wrap);
    later(mapTimers, function () { if (gObserver) { gObserver.disconnect(); gObserver = null; setMapShrunk(true); } }, 9000);
  }

  // ---------- 換地パズル(ステップ③・地権者モード) ----------
  var PZ = K.puzzle;
  var pz = { drag: null, timers: [], bannerTimer: null };
  var TRAY_SCALE = 0.58, SLOT_W = 84, SLOT_X0 = 12;
  var BOARD_R = PZ.x0 + PZ.cols * PZ.cell, BOARD_B = PZ.y0 + PZ.rows * PZ.cell;
  var TRAY_TOP = BOARD_B + 14, SLOT_TOP = TRAY_TOP + 26, PZ_H = SLOT_TOP + SLOT_W + 62;
  var PZ_LIFT_PX = 44; // 指で隠れないよう、ドラッグ中のピースを指の上に出す量(画面上の px)

  function pzMsgText(tpl, o) {
    o = o || {};
    return tpl.replace('{n}', Object.keys(state.puzzle.placed).length).replace('{name}', o.name || '').replace('{u}', o.u === undefined ? '' : o.u.toFixed(1))
      .replace('{why}', o.why || '').replace('{tags}', o.tags || '');
  }
  function pzDims(p) { return state.puzzle.rot[p.id] ? [p.h, p.w] : [p.w, p.h]; }
  function pzK() { var svg = $('pz-svg'); return (svg && parseFloat(svg.style.getPropertyValue('--k'))) || 1.1; }
  function stopPuzzle() {
    clearList(pz.timers);
    if (pz.bannerTimer) { clearTimeout(pz.bannerTimer); pz.bannerTimer = null; }
    pz.drag = null;
  }

  function renderPuzzle() {
    var P = T.puzzle, last = P.intro.length - 1;
    var host = hintHost('puzzle-hint');
    var cfg = {
      lines: P.intro, get: function () { return state.puzzleIndex; }, set: function (i) { state.puzzleIndex = i; },
      lastLabel: P.toBoard, lastAction: revealPuzzle, // ボタンを押すまで盤は出さない
      hideLast: function () { return state.puzzleShown; }, // 盤を出したあとは、ボタンも消す
    };
    var header = h('header', { class: 'header' },
      h('div', { class: 'topbar' },
        h('h1', { class: 'map-title' }, P.heading),
        h('button', { class: 'menu-btn', type: 'button', id: 'menu-btn', onclick: openMenu }, T.menu.button)),
      renderProgress());
    function lg(cls, label) { return h('li', null, h('span', { class: 'sw ' + cls }), label); }
    var legend = h('ul', { class: 'legend' },
      lg('pz-sw-wide', P.legendWide), lg('road', P.legendRoad), lg('pz-sw-park', P.legendPark), lg('pz-sw-res', P.legendReserve),
      lg('pz-sw-fixed', P.legendFixed), lg('pz-sw-you', P.legendYou), lg('pz-sw-home', P.legendHome));
    var section = h('section', { class: 'genpo-card pz-section', id: 'pz-section' },
      h('h2', null, P.boardHeading),
      h('p', { class: 'lead', id: 'pz-howto' }, P.howto),
      h('div', { class: 'map-wrap pz-wrap' }, renderPuzzleSvg()),
      h('p', { class: 'pz-stuck', id: 'pz-stuck', role: 'alert', hidden: true }, P.stuckMsg),
      h('p', { class: 'map-note pz-shape-note' }, P.note),
      h('div', { class: 'row pz-actions' },
        h('button', { class: 'btn secondary', type: 'button', id: 'pz-rotate', onclick: pzRotateButton }, '⟳ ' + P.rotate),
        h('button', { class: 'btn secondary', type: 'button', id: 'pz-hint', onclick: pzHintButton }, P.hint),
        h('button', { class: 'btn secondary', type: 'button', id: 'pz-reset', onclick: pzReset }, P.reset)),
      h('p', { class: 'pz-msg', id: 'pz-msg', 'aria-live': 'polite' }, ''),
      legend,
      h('div', { class: 'pz-value', id: 'pz-value' }),
      h('div', { id: 'pz-status-box' }),
      h('div', { id: 'pz-result' }));
    if (!state.puzzleShown) section.hidden = true; // 「パズルをはじめる」を押すまで、パズルは出さない
    var body = h('main', { class: 'screen-body puzzle-screen' }, renderDialog(host, cfg), host, section);
    return h('div', { class: 'game-screen' }, header, body);
  }

  function revealPuzzle() {
    var sec = $('pz-section');
    if (!sec) return;
    state.puzzleShown = true;
    var btn = $('dialog-map');
    if (btn && btn.parentNode) btn.parentNode.removeChild(btn); // 盤を出したので、ボタンは消す
    sec.hidden = false;
    updateMapScale();
    initPuzzleView();
    scrollPuzzleIntoView();
  }
  function scrollPuzzleIntoView() {
    var svg = $('pz-svg'), hd = document.querySelector('.header');
    if (!svg || $('pz-section').hidden) return;
    window.scrollTo(0, Math.max(0, svg.getBoundingClientRect().top + window.pageYOffset - 6));
    // 進行表示が画面上部に固定されている場合は、その下に盤が来るようにずらす
    if (hd && hd.getBoundingClientRect().top >= -1) window.scrollBy(0, -hd.getBoundingClientRect().height);
  }

  // 盤・トレイ・元の土地の輪郭などを描く(ピースの位置は initPuzzleView で決める)
  function renderPuzzleSvg() {
    var P = T.puzzle, c0 = PZ.x0, r0 = PZ.y0, C = PZ.cell;
    var svg = s('svg', { class: 'map-svg pz-svg', id: 'pz-svg', viewBox: '0 0 360 ' + PZ_H, role: 'group', 'aria-label': P.mapLabel });
    svg.appendChild(s('defs', null,
      s('pattern', { id: 'pz-res-pat', width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
        s('rect', { width: 8, height: 8, fill: '#e5d6f3' }), s('line', { x1: 0, y1: 0, x2: 0, y2: 8, stroke: '#7b3fa0', 'stroke-width': 2.5 }))));
    svg.appendChild(s('rect', { x: 0, y: 0, width: 360, height: PZ_H, fill: '#faf8f0' }));
    var board = s('g', { id: 'pz-board' });
    svg.appendChild(board);
    function cellRect(c, r, w, hh, attrs) {
      var a = { x: c0 + c * C, y: r0 + r * C, width: w * C, height: hh * C };
      Object.keys(attrs).forEach(function (k) { a[k] = attrs[k]; });
      return s('rect', a);
    }
    // 街区のマス目
    for (var r = 0; r < PZ.rows; r++) for (var c = 0; c < PZ.cols; c++) {
      if (PZ.ch(c, r) === '.') board.appendChild(cellRect(c, r, 1, 1, { class: 'pz-cell' }));
    }
    // 道
    board.appendChild(cellRect(0, 4, 12, 2, { class: 'pz-road wide' }));
    board.appendChild(cellRect(6, 0, 1, 4, { class: 'pz-road' }));
    board.appendChild(cellRect(6, 6, 1, PZ.rows - 6, { class: 'pz-road' }));
    board.appendChild(s('text', { class: 'road-label', x: c0 + 6 * C, y: r0 + 5 * C }, P.roadWide));
    [2, 10].forEach(function (row) {
      var cx = c0 + 6.5 * C, cy = r0 + (row + 0.5) * C;
      board.appendChild(s('text', { class: 'road-label', x: cx, y: cy, transform: 'rotate(-90 ' + cx + ' ' + cy + ')' }, P.road));
    });
    // 公園・保留地
    board.appendChild(cellRect(0, 12, 3, 3, { class: 'pz-park' }));
    board.appendChild(s('text', { class: 'pz-zone-emoji', x: c0 + 1.5 * C, y: r0 + 13.5 * C - 8 }, '🌳'));
    board.appendChild(s('text', { class: 'pz-zone-label', x: c0 + 1.5 * C, y: r0 + 13.5 * C + 12 }, P.park));
    board.appendChild(cellRect(7, 0, 1, 4, { class: 'pz-reserve' }));
    board.appendChild(s('text', { class: 'pz-zone-label', x: c0 + 7.5 * C, y: r0 + 2 * C }, P.reserveShort));
    board.appendChild(cellRect(7, 6, 2, 4, { class: 'pz-reserve' }));
    board.appendChild(s('text', { class: 'pz-zone-label', x: c0 + 8 * C, y: r0 + 8 * C }, P.reserve));
    // 配置ずみの 4 人
    PZ.fixed.forEach(function (f) {
      board.appendChild(cellRect(f.c, f.r, f.w, f.h, { class: 'pz-fixed-shape', rx: 3, 'data-fixed': f.id }));
      var cx = c0 + (f.c + f.w / 2) * C, cy = r0 + (f.r + f.h / 2) * C;
      board.appendChild(s('text', { class: 'pz-name', 'data-fixed': f.id, x: cx, y: cy - 9 }, f.owner));
      board.appendChild(s('text', { class: 'pz-area', 'data-fixed': f.id, x: cx, y: cy + 10 }, f.area + '㎡'));
    });
    board.appendChild(s('rect', { class: 'pz-frame', x: c0, y: r0, width: PZ.cols * C, height: PZ.rows * C }));

    // トレイ(置く土地の置き場)
    svg.appendChild(s('text', { class: 'pz-tray-caption', x: SLOT_X0, y: TRAY_TOP + 14 }, P.trayCaption));
    PZ.pieces.forEach(function (p, i) {
      var x = SLOT_X0 + i * SLOT_W;
      svg.appendChild(s('g', { class: 'pz-slot' + (p.you ? ' you' : ''), id: 'pz-slot-' + p.id },
        s('rect', { class: 'pz-slot-box', x: x + 2, y: SLOT_TOP, width: SLOT_W - 4, height: SLOT_W, rx: 8 }),
        s('text', { class: 'pz-slot-name', x: x + SLOT_W / 2, y: SLOT_TOP + SLOT_W + 18 }, (p.you ? P.youMark : '') + p.owner),
        s('text', { class: 'pz-slot-area', x: x + SLOT_W / 2, y: SLOT_TOP + SLOT_W + 40 }, p.area + '㎡')));
    });

    svg.appendChild(s('g', { id: 'pz-home-labels' })); // 元の土地の名札(ピースの下に置く)
    // 置くピース(生成だけ。位置は initPuzzleView)
    var layer = s('g', { id: 'pz-pieces' });
    PZ.pieces.forEach(function (p) {
      function key(e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pzSelect(p.id); pzRotate(p.id); } }
      layer.appendChild(s('g', {
        class: 'pz-piece' + (p.you ? ' you' : ''), 'data-pid': p.id, tabindex: 0, role: 'button',
        'aria-label': p.owner + 'さんのピース(' + p.area + '㎡)。ドラッグして置く。Enterで回転', onkeydown: key,
      },
        s('rect', { class: 'pz-hit' }),
        s('rect', { class: 'pz-shape', rx: 3 }),
        s('text', { class: 'pz-name' }, (p.you ? P.youMark : '') + p.owner),
        s('text', { class: 'pz-area' }, p.area + '㎡')));
    });
    svg.appendChild(layer);
    // 元の土地の位置(薄い輪郭)。ピースの上に重ねるが、タッチは通す
    var homes = s('g', { id: 'pz-homes' });
    PZ.pieces.forEach(function (p) {
      homes.appendChild(s('polygon', { class: 'pz-home' + (p.you ? ' you' : ''), 'data-home': p.id, points: p.outline.map(function (q) { return q.join(','); }).join(' ') }));
    });
    svg.appendChild(homes);
    svg.appendChild(s('g', { id: 'pz-ghost' }));
    svg.appendChild(s('g', { id: 'pz-hintlayer' }));
    svg.appendChild(s('g', { id: 'pz-banner' }));

    svg.addEventListener('pointerdown', pzDown);
    svg.addEventListener('pointermove', pzMove);
    svg.addEventListener('pointerup', pzUp);
    svg.addEventListener('pointercancel', pzCancel);
    return svg;
  }

  // 元の土地の輪郭の名札(元の土地のラベル位置に出す)
  function drawHomeLabels() {
    var homes = $('pz-home-labels');
    if (!homes) return;
    clear(homes);
    // ピースやおすすめ枠に重なる名札は出さない(断片的に見えるのを避ける)
    var C = PZ.cell, k = pzK(), st = state.puzzle, covers = [];
    Object.keys(st.placed).forEach(function (id) { var q = st.placed[id]; covers.push([PZ.x0 + q.c * C, PZ.y0 + q.r * C, q.w * C, q.h * C]); });
    if (st.hint) covers.push([PZ.x0 + st.hint.c * C, PZ.y0 + st.hint.r * C, st.hint.w * C, st.hint.h * C]);
    PZ.fixed.forEach(function (f) { covers.push([PZ.x0 + f.c * C, PZ.y0 + f.r * C, f.w * C, f.h * C]); });
    PZ.pieces.forEach(function (p) {
      var hw = 36 * k, hh = 11 * k, x = p.labelPt[0], y = p.labelPt[1];
      var hidden = covers.some(function (b) { return x + hw > b[0] && x - hw < b[0] + b[2] && y + hh > b[1] && y - hh < b[1] + b[3]; });
      if (hidden) return;
      homes.appendChild(s('text', { class: 'pz-home-label' + (p.you ? ' you' : ''), x: p.labelPt[0], y: p.labelPt[1] }, T.puzzle.homeLabel.replace('{name}', p.owner)));
    });
  }

  function initPuzzleView() {
    PZ.pieces.forEach(function (p) { pzLayout(p); });
    pzPlaceFixedText();
    drawHomeLabels();
    pzDrawHint();
    pzRefresh();
    if (!$('pz-msg').textContent) {
      var n = Object.keys(state.puzzle.placed).length;
      pzSetMsg(pzMsgText(n === PZ.pieces.length ? T.puzzle.msgAllPlaced : T.puzzle.msgStart)); // 4/4 のときは「ピースを置いてください」と言わない
    }
  }
  function startPuzzle() {
    if ($('pz-section') && !$('pz-section').hidden) initPuzzleView();
  }
  function relayoutPuzzle() {
    var svg = $('pz-svg');
    if (!svg || $('pz-section').hidden || pz.drag) return;
    PZ.pieces.forEach(function (p) { pzLayout(p); });
    pzPlaceFixedText();
    drawHomeLabels();
    pzDrawHint();
  }
  // 配置ずみの土地の名前・面積の位置を、画面の縮小率(文字の大きさ)に合わせる
  function pzPlaceFixedText() {
    var k = pzK(), C = PZ.cell;
    PZ.fixed.forEach(function (f) {
      var cy = PZ.y0 + (f.r + f.h / 2) * C;
      var n = document.querySelector('#pz-board .pz-name[data-fixed="' + f.id + '"]'), a = document.querySelector('#pz-board .pz-area[data-fixed="' + f.id + '"]');
      if (n) n.setAttribute('y', cy - 9 * k);
      if (a) a.setAttribute('y', cy + 10 * k);
    });
  }

  // ピース 1 つの見た目と位置を、いまの状態(トレイ・盤・ドラッグ中)に合わせる
  // o: { x, y } を渡すと、その位置(左上)に原寸で出す(ドラッグ中)
  function pzLayout(p, o) {
    var st = state.puzzle, el = document.querySelector('.pz-piece[data-pid="' + p.id + '"]');
    if (!el) return;
    var d = pzDims(p), placed = st.placed[p.id], C = PZ.cell, k = pzK();
    var full = !!(o || placed), sc = full ? 1 : TRAY_SCALE;
    var W = d[0] * C * sc, H = d[1] * C * sc, x, y;
    if (o) { x = o.x; y = o.y; }
    else if (placed) { x = PZ.x0 + placed.c * C; y = PZ.y0 + placed.r * C; }
    else {
      var i = PZ.pieces.indexOf(p);
      x = SLOT_X0 + i * SLOT_W + SLOT_W / 2 - W / 2; y = SLOT_TOP + SLOT_W / 2 - H / 2;
    }
    var shape = el.querySelector('.pz-shape'), hit = el.querySelector('.pz-hit');
    shape.setAttribute('width', W); shape.setAttribute('height', H);
    if (full) { hit.setAttribute('x', 0); hit.setAttribute('y', 0); hit.setAttribute('width', W); hit.setAttribute('height', H); }
    else { hit.setAttribute('x', (W - SLOT_W) / 2); hit.setAttribute('y', (H - SLOT_W) / 2); hit.setAttribute('width', SLOT_W); hit.setAttribute('height', SLOT_W); }
    var nm = el.querySelector('.pz-name'), ar = el.querySelector('.pz-area');
    nm.style.display = ar.style.display = full ? '' : 'none';
    nm.setAttribute('x', W / 2); nm.setAttribute('y', H / 2 - 9 * k);
    ar.setAttribute('x', W / 2); ar.setAttribute('y', H / 2 + 10 * k);
    el.style.transform = 'translate(' + x + 'px,' + y + 'px)';
    el.classList.toggle('selected', st.selected === p.id);
    el.classList.toggle('placed', !!placed);
    var slot = $('pz-slot-' + p.id);
    if (slot) slot.classList.toggle('done', !!placed);
  }

  function pzSetMsg(text, bad) {
    var m = $('pz-msg');
    if (!m) return;
    m.textContent = text;
    m.classList.toggle('bad', !!bad);
  }
  function pzBanner(lines, kind) {
    var g = $('pz-banner');
    if (!g) return;
    clear(g);
    var k = pzK(), lh = 20 * k, w = 300, hgt = lines.length * lh + 14, x = 30;
    var y = PZ.y0 + 6;
    g.appendChild(s('rect', { class: 'pz-banner-bg ' + kind, x: x, y: y, width: w, height: hgt, rx: 10 }));
    lines.forEach(function (t, i) { g.appendChild(s('text', { class: 'pz-banner-text', x: x + w / 2, y: y + 7 + lh * (i + 0.5) }, t)); });
    if (pz.bannerTimer) clearTimeout(pz.bannerTimer);
    pz.bannerTimer = setTimeout(function () { var b = $('pz-banner'); if (b) clear(b); pz.bannerTimer = null; }, 2600);
  }
  function pzReason(reason) {
    var P = T.puzzle;
    return reason === 'noroad' ? { msg: P.msgNoRoad, banner: P.bannerNoRoad } : reason === 'out' ? { msg: P.msgOut, banner: P.bannerOut } : { msg: P.msgOverlap, banner: P.bannerOverlap };
  }

  function pzPoint(e) {
    var svg = $('pz-svg'), m = svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    var pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    var q = pt.matrixTransform(m.inverse());
    return { x: q.x, y: q.y };
  }
  function pzOthers(pid) {
    var o = {};
    Object.keys(state.puzzle.placed).forEach(function (k) { if (k !== pid) o[k] = state.puzzle.placed[k]; });
    return o;
  }

  function pzDown(e) {
    if (pz.drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    var pe = e.target.closest ? e.target.closest('.pz-piece') : null;
    pz.drag = { pid: pe ? pe.getAttribute('data-pid') : null, id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false, touch: e.pointerType === 'touch', target: null };
    try { $('pz-svg').setPointerCapture(e.pointerId); } catch (x) { /* 取れなくても動く */ }
    if (pe) e.preventDefault();
  }
  function pzMove(e) {
    var d = pz.drag;
    if (!d || e.pointerId !== d.id) return;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 8) return;
      d.moved = true;
      if (d.pid) {
        var el = document.querySelector('.pz-piece[data-pid="' + d.pid + '"]');
        el.classList.remove('pz-anim');
        el.classList.add('dragging');
        $('pz-pieces').appendChild(el); // いちばん手前に出す
        clear($('pz-hintlayer'));
      }
    }
    if (!d.pid) return;
    var p = PZ.pieceById[d.pid], dm = pzDims(p), C = PZ.cell, pt = pzPoint(e);
    var W = dm[0] * C, H = dm[1] * C;
    var cy = pt.y - (d.touch ? H / 2 + PZ_LIFT_PX * pzK() : 0); // タッチのときは指の少し上にピースを出す
    var x = pt.x - W / 2, y = cy - H / 2;
    pzLayout(p, { x: x, y: y });
    // どのマスに揃うか(ピースの中心がトレイ側にあれば「トレイにもどす」)
    d.target = null;
    var gh = $('pz-ghost');
    clear(gh);
    if (y + H / 2 > BOARD_B + 4) { d.target = { tray: true }; return; }
    if (x + W <= PZ.x0 || x >= BOARD_R || y + H <= PZ.y0 || y >= BOARD_B) return;
    var c = Math.round((x - PZ.x0) / C), r = Math.round((y - PZ.y0) / C);
    var res = PZ.check(pzOthers(d.pid), d.pid, c, r, dm[0], dm[1]);
    d.target = { c: c, r: r, w: dm[0], h: dm[1], res: res };
    gh.appendChild(s('rect', { class: 'pz-ghost ' + (res.ok ? 'ok' : 'ng'), x: PZ.x0 + c * C, y: PZ.y0 + r * C, width: dm[0] * C, height: dm[1] * C, rx: 3 }));
  }
  function pzUp(e) {
    var d = pz.drag;
    if (!d || e.pointerId !== d.id) return;
    pz.drag = null;
    try { $('pz-svg').releasePointerCapture(e.pointerId); } catch (x) { /* 何もしない */ }
    clear($('pz-ghost'));
    var el = d.pid && document.querySelector('.pz-piece[data-pid="' + d.pid + '"]');
    if (el) el.classList.remove('dragging');
    if (!d.moved) { // タップ
      if (d.pid) { pzSelect(d.pid); pzRotate(d.pid); }
      else if (state.puzzle.selected) pzTapPlace(pzPoint(e));
      return;
    }
    if (!d.pid) return;
    pzFinishDrag(d);
  }
  function pzCancel(e) {
    var d = pz.drag;
    if (!d || e.pointerId !== d.id) return;
    pz.drag = null;
    clear($('pz-ghost'));
    if (d.pid) { var el = document.querySelector('.pz-piece[data-pid="' + d.pid + '"]'); if (el) el.classList.remove('dragging'); pzReturn(PZ.pieceById[d.pid]); }
  }
  document.addEventListener('touchmove', function (e) { if (pz.drag && pz.drag.pid && e.cancelable) e.preventDefault(); }, { passive: false });

  // ピースを、置く前の位置(トレイまたは前に置いていた場所)へ戻す
  function pzReturn(p) {
    var el = document.querySelector('.pz-piece[data-pid="' + p.id + '"]');
    if (el) { reflow(el); el.classList.add('pz-anim'); }
    pzLayout(p);
    later(pz.timers, function () { if (el) el.classList.remove('pz-anim'); }, 320);
  }
  function pzFinishDrag(d) {
    var P = T.puzzle, p = PZ.pieceById[d.pid], st = state.puzzle, t = d.target;
    if (t && t.tray) { // トレイにもどす
      delete st.placed[p.id];
      st.hint = null; clear($('pz-hintlayer'));
      pzLayout(p); pzRefresh();
      pzSetMsg(pzMsgText(P.msgBack));
      return;
    }
    if (t && t.res.ok) { pzPlace(p, t.c, t.r, t.w, t.h); return; }
    if (t) { var rs = pzReason(t.res.reason); pzSetMsg(rs.msg, true); pzBanner([rs.banner], 'ng'); }
    pzReturn(p);
  }
  function pzPlace(p, c, r, w, h) {
    var st = state.puzzle, P = T.puzzle;
    st.placed[p.id] = { c: c, r: r, w: w, h: h };
    st.selected = null;
    st.hint = null; clear($('pz-hintlayer'));
    PZ.pieces.forEach(function (q) { pzLayout(q); });
    pzRefresh();
    var n = Object.keys(st.placed).length;
    var f = PZ.features(c, r, w, h);
    pzSetMsg(pzMsgText(P.msgPlaced, { name: p.owner }));
    if (st.stuck) { /* 詰みの案内を pzRefresh が出している */ }
    else if (n === PZ.pieces.length) pzBanner([P.resultHeading], 'ok');
    else if (p.you) pzBanner([P.bannerPlaced, P.bannerUnit.replace('{u}', f.unitPrice.toFixed(1))], 'ok');
    else pzBanner([p.owner + 'さん: ' + P.bannerPlaced], 'ok');
  }
  function pzTapPlace(pt) { // ピースを選んでから、置きたい場所をタップして置く
    var st = state.puzzle, p = PZ.pieceById[st.selected];
    if (!p) return;
    var dm = pzDims(p), C = PZ.cell;
    if (pt.x < PZ.x0 || pt.x > BOARD_R || pt.y < PZ.y0 || pt.y > BOARD_B) return;
    var c = Math.round((pt.x - dm[0] * C / 2 - PZ.x0) / C), r = Math.round((pt.y - dm[1] * C / 2 - PZ.y0) / C);
    var res = PZ.check(pzOthers(p.id), p.id, c, r, dm[0], dm[1]);
    if (res.ok) pzPlace(p, c, r, dm[0], dm[1]);
    else { var rs = pzReason(res.reason); pzSetMsg(rs.msg, true); pzBanner([rs.banner], 'ng'); }
  }

  function pzSelect(pid) {
    state.puzzle.selected = pid;
    PZ.pieces.forEach(function (q) { var el = document.querySelector('.pz-piece[data-pid="' + q.id + '"]'); if (el) el.classList.toggle('selected', q.id === pid); });
  }
  function pzRotate(pid) {
    var st = state.puzzle, p = PZ.pieceById[pid], P = T.puzzle;
    var old = pzDims(p), placed = st.placed[pid];
    st.rot[pid] = st.rot[pid] ? 0 : 1;
    var nd = pzDims(p);
    if (placed) {
      // 中心がずれないように回す。置けなければ左上をそろえて試す。どちらもだめなら回さない
      var tries = [[placed.c + Math.round((old[0] - nd[0]) / 2), placed.r + Math.round((old[1] - nd[1]) / 2)], [placed.c, placed.r]];
      var ok = null, res = null;
      tries.forEach(function (q) {
        if (ok) return;
        res = PZ.check(pzOthers(pid), pid, q[0], q[1], nd[0], nd[1]);
        if (res.ok) ok = q;
      });
      if (!ok) {
        st.rot[pid] = st.rot[pid] ? 0 : 1;
        pzSetMsg(P.msgRotateNg + '(' + pzReason(res.reason).banner + ')', true);
        pzBanner([P.msgRotateNg], 'ng');
        return;
      }
      st.placed[pid] = { c: ok[0], r: ok[1], w: nd[0], h: nd[1] };
      st.hint = null; clear($('pz-hintlayer'));
      pzRefresh();
    }
    pzLayout(p);
  }
  function pzRotateButton() {
    var st = state.puzzle;
    if (!st.selected) { pzSetMsg(T.puzzle.msgRotateNone, true); return; }
    pzRotate(st.selected);
  }
  function pzHintButton() {
    var st = state.puzzle, P = T.puzzle;
    var pid = st.selected && !st.placed[st.selected] ? st.selected : null;
    if (!pid) PZ.pieces.some(function (p) { if (!st.placed[p.id]) { pid = p.id; return true; } return false; });
    if (!pid) { pzSetMsg(P.hintDone); return; }
    var p = PZ.pieceById[pid], hn = PZ.hint(st.placed, pid);
    if (!hn) { pzSetMsg(P.hintNone, true); return; }
    if (hn.stuck) { pzSetMsg(P.hintStuck, true); return; }
    st.rot[pid] = hn.rot; // おすすめの向きにそろえる
    st.hint = { pid: pid, c: hn.c, r: hn.r, w: hn.w, h: hn.h };
    pzSelect(pid);
    pzLayout(p);
    pzDrawHint();
    drawHomeLabels();
    var tags = hn.tags.map(function (t) { return P.tags[t]; }).join(P.tagJoin);
    var why = P.hintWhy.replace('{tags}', tags).replace('{u}', hn.unitPrice.toFixed(1));
    pzSetMsg(pzMsgText(P.hintMsg, { name: p.owner, why: why }));
  }
  function pzDrawHint() {
    var g = $('pz-hintlayer'), st = state.puzzle;
    if (!g) return;
    clear(g);
    if (!st.hint) return;
    var hn = st.hint, C = PZ.cell, k = pzK();
    g.appendChild(s('rect', { class: 'pz-hint', x: PZ.x0 + hn.c * C, y: PZ.y0 + hn.r * C, width: hn.w * C, height: hn.h * C, rx: 3 }));
    g.appendChild(s('text', { class: 'pz-hint-text', x: PZ.x0 + (hn.c + hn.w / 2) * C, y: PZ.y0 + (hn.r + hn.h / 2) * C + 5 * k }, T.puzzle.hintBadge));
  }
  function pzReset() {
    var P = T.puzzle;
    state.puzzle = newPuzzle();
    clear($('pz-hintlayer')); clear($('pz-banner')); clear($('pz-ghost'));
    PZ.pieces.forEach(function (p) { pzLayout(p); });
    pzRefresh();
    pzSetMsg(P.msgReset);
  }

  // 置けた数・自分の価値・結果の表示を、いまの状態に合わせて作り直す
  function pzRefresh() {
    var st = state.puzzle, P = T.puzzle;
    var you = PZ.pieceById[PZ.playerId];
    var v = $('pz-value');
    clear(v);
    v.appendChild(h('h3', null, P.valueHeading));
    var yp = st.placed[you.id];
    if (yp) {
      var f = PZ.features(yp.c, yp.r, yp.w, yp.h);
      v.appendChild(h('p', { class: 'pz-value-main', id: 'pz-value-main' }, P.valueLabel + ' ', h('b', null, f.unitPrice.toFixed(1) + P.valueUnit)));
      v.appendChild(h('p', { class: 'pz-value-tags', id: 'pz-value-tags' }, f.tags.map(function (t) { return P.tags[t]; }).join(P.tagJoin)));
    } else v.appendChild(h('p', { id: 'pz-value-none' }, P.valueNone));
    v.appendChild(h('p', { class: 'pz-value-note' }, P.valueNote));
    // 詰み(残りのピースを全部は置けない)の自動検知
    var wasStuck = st.stuck;
    st.stuck = PZ.stuck(st.placed);
    var sk = $('pz-stuck');
    if (sk) sk.hidden = !st.stuck;
    ['pz-hint', 'pz-reset'].forEach(function (id) { var b = $(id); if (b) b.classList.toggle('attn', st.stuck); });
    drawHomeLabels();
    if (st.stuck && !wasStuck) pzBanner([P.stuckBanner1, P.stuckBanner2], 'ng');
    var box = $('pz-status-box');
    clear(box);
    var ul = h('ul', { class: 'pz-status', id: 'pz-status' });
    PZ.pieces.forEach(function (p) {
      var q = st.placed[p.id], f2 = q ? PZ.features(q.c, q.r, q.w, q.h) : null;
      ul.appendChild(h('li', { 'data-pid': p.id, class: q ? 'done' : '' },
        h('span', { class: 'pz-st-mark', 'aria-hidden': 'true' }, q ? '✓' : '○'),
        h('span', { class: 'pz-st-name' }, p.owner + (p.you ? '(' + P.statusYou + ')' : '') + ' ' + p.area + '㎡'),
        h('span', { class: 'pz-st-state' }, q ? P.statusPlaced + ' ' + f2.unitPrice.toFixed(1) + '万円/㎡' : P.statusNot)));
    });
    box.appendChild(h('h3', null, P.statusHeading));
    box.appendChild(ul);
    // 4 つ置けたときの結果(照応の原則の一言説明つき)
    var res = $('pz-result');
    var wasDone = res.getAttribute('data-done') === '1';
    clear(res);
    var done = Object.keys(st.placed).length === PZ.pieces.length;
    res.setAttribute('data-done', done ? '1' : '0');
    if (done) {
      var rule = K.glossary.byTerm[P.resultRuleLabel];
      res.appendChild(h('section', { class: 'result-card pz-result', id: 'pz-result-card' },
        h('h2', null, '🎉 ' + P.resultHeading),
        h('p', null, P.resultLead),
        pzCompare(),
        h('p', { class: 'pz-rule', id: 'pz-rule' }, h('b', null, P.resultRuleLabel), ':' + rule.desc),
        h('p', { class: 'pz-near', id: 'pz-near' }, P.nearNote),
        h('button', { class: 'btn next-btn', type: 'button', id: 'pz-next', onclick: pzGoNext }, P.next)));
      if (!wasDone) later(pz.timers, function () { var c = $('pz-result-card'); if (c && c.scrollIntoView) c.scrollIntoView({ block: 'nearest', behavior: 'auto' }); }, 50);
    }
  }

  // 結果画面: 自分の土地の、整理前と今(面積と 1㎡あたりの価値)の比較。土地全体の比較は後のステップ
  function pzCompare() {
    var P = T.puzzle, me = PZ.pieceById[PZ.playerId], q = state.puzzle.placed[me.id];
    var before = D.parcels.filter(function (p) { return p.id === me.id; })[0];
    var u = PZ.features(q.c, q.r, q.w, q.h).unitPrice;
    function row(label, area, unit, cls) {
      return h('li', { class: cls }, h('b', null, label), ' ' + area + '㎡ ・ ' + P.resultUnit + ' ', h('b', null, unit.toFixed(1) + '万円'));
    }
    return h('div', { class: 'pz-compare', id: 'pz-compare' },
      h('h3', null, P.resultCompareHeading),
      h('ul', null, row(P.resultBefore, before.area, before.unitPrice, 'before'), row(P.resultNow, me.area, u, 'now')),
      h('p', null, u > before.unitPrice ? P.resultCompareUp : P.resultCompareSame),
      h('p', { class: 'pz-compare-later' }, P.resultCompareLater));
  }

  // パズルの結果から「次へ」: 初めては 4 場面(仮換地〜換地処分)へ、置き直したあとは清算金へ直接進む
  function pzGoNext() {
    if (state.scenesDone) { state.step = 5; show('seisan'); }
    else { state.scene = 0; state.step = 4; show('kouji'); }
  }

  // ---------- 仮換地・移転・工事・換地処分(ステップ④⑤・地権者モード) ----------
  var kj = { timers: [] };
  var KJ_H = PZ.y0 * 2 + PZ.rows * PZ.cell;
  function stopKouji() { clearList(kj.timers); }
  function sceneStep(i) { return i >= 3 ? 5 : 4; }
  function polyCenter(pts) {
    var x = 0, y = 0;
    pts.forEach(function (q) { x += q[0]; y += q[1]; });
    return [x / pts.length, y / pts.length];
  }
  // 8 人分の新しい土地(配置ずみの 4 人 + いま置いた 4 人)
  function koujiPlots() {
    var list = [], st = state.puzzle;
    PZ.fixed.forEach(function (f) { list.push({ id: f.id, owner: f.owner, area: f.area, c: f.c, r: f.r, w: f.w, h: f.h, outline: f.outline, you: false }); });
    PZ.pieces.forEach(function (p) {
      var q = st.placed[p.id] || { c: Math.round(p.home[0] - p.w / 2), r: Math.round(p.home[1] - p.h / 2), w: p.w, h: p.h };
      list.push({ id: p.id, owner: p.owner, area: p.area, c: q.c, r: q.r, w: q.w, h: q.h, outline: p.outline, you: p.you });
    });
    return list;
  }

  function renderKouji() {
    var Kt = T.kouji;
    state.step = sceneStep(state.scene);
    var header = h('header', { class: 'header' },
      h('div', { class: 'topbar' },
        h('h1', { class: 'map-title' }, Kt.heading),
        h('button', { class: 'menu-btn', type: 'button', id: 'menu-btn', onclick: openMenu }, T.menu.button)),
      renderProgress());
    function lg(cls, label) { return h('li', null, h('span', { class: 'sw ' + cls }), label); }
    var legend = h('ul', { class: 'legend', id: 'kj-legend' },
      lg('kj-sw-old', Kt.legendOld), lg('kj-sw-new', Kt.legendNew), lg('kj-sw-you', Kt.legendYou),
      h('li', null, h('span', { class: 'kj-sw-house', 'aria-hidden': 'true' }, '🏠'), Kt.legendHouse),
      lg('kj-sw-plan', Kt.legendPlan));
    legend.lastChild.id = 'kj-legend-plan';
    var bar = h('ol', { class: 'kj-time-bar', id: 'kj-time-bar', 'aria-hidden': 'true' });
    Kt.timeSteps.forEach(function (t, i) { bar.appendChild(h('li', { 'data-i': i }, t)); });
    var time = h('div', { class: 'kj-time', id: 'kj-time' },
      h('b', null, '⏳ ' + Kt.timeHeading + ':'), ' ' + Kt.timeNote, bar);
    var body = h('main', { class: 'screen-body kouji-screen' },
      h('div', { id: 'kj-card' }), // 説明と「次へ」は、地図の上に置く(地図を見るために下へ動かしても、次へを探さなくてよいように、説明を先に読んで押せる位置)
      h('div', { class: 'map-wrap kj-wrap' }, renderKoujiSvg()),
      time, legend,
      h('p', { class: 'map-note' }, Kt.note));
    return h('div', { class: 'game-screen' }, header, body);
  }

  function renderKoujiSvg() {
    var Kt = T.kouji, C = PZ.cell, c0 = PZ.x0, r0 = PZ.y0;
    var svg = s('svg', { class: 'map-svg kj-svg', id: 'kj-svg', viewBox: '0 0 360 ' + KJ_H, role: 'img', 'aria-label': Kt.mapLabel, 'data-scene': state.scene });
    svg.appendChild(s('defs', null,
      s('pattern', { id: 'kj-res-pat', width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
        s('rect', { width: 8, height: 8, fill: '#e5d6f3' }), s('line', { x1: 0, y1: 0, x2: 0, y2: 8, stroke: '#7b3fa0', 'stroke-width': 2.5 })),
      s('marker', { id: 'kj-arrow', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' },
        s('path', { d: 'M0,0 L10,5 L0,10 z', fill: '#d2560a' }))));
    svg.appendChild(s('rect', { x: 0, y: 0, width: 360, height: KJ_H, fill: '#faf8f0' }));
    function cr(c, r, w, hh, attrs) {
      var a = { x: c0 + c * C, y: r0 + r * C, width: w * C, height: hh * C };
      Object.keys(attrs).forEach(function (k) { a[k] = attrs[k]; });
      return s('rect', a);
    }
    var base = s('g', { id: 'kj-base' });
    svg.appendChild(base);
    for (var r = 0; r < PZ.rows; r++) for (var c = 0; c < PZ.cols; c++) {
      if (PZ.ch(c, r) === '.') base.appendChild(cr(c, r, 1, 1, { class: 'kj-cell' }));
    }
    base.appendChild(cr(0, 4, 12, 2, { class: 'kj-road wide' }));
    base.appendChild(cr(6, 0, 1, 4, { class: 'kj-road' }));
    base.appendChild(cr(6, 6, 1, PZ.rows - 6, { class: 'kj-road' }));
    base.appendChild(cr(0, 12, 3, 3, { class: 'kj-park' }));
    base.appendChild(cr(7, 0, 1, 4, { class: 'kj-reserve' }));
    base.appendChild(cr(7, 6, 2, 4, { class: 'kj-reserve' }));
    base.appendChild(s('text', { class: 'pz-zone-label kj-zone', x: c0 + 1.5 * C, y: r0 + 14.4 * C }, Kt.park));
    base.appendChild(s('text', { class: 'pz-zone-label kj-zone', x: c0 + 8 * C, y: r0 + 8 * C }, Kt.reserve));
    base.appendChild(s('text', { class: 'kj-park-emoji', id: 'kj-park-emoji', x: c0 + 1.5 * C, y: r0 + 13.3 * C }, '🌳'));
    // 工事中の印(場面 3 だけ)
    var cons = s('g', { id: 'kj-cons' });
    [[3, 4.6], [9, 5.4], [6.5, 9.5], [6.5, 14.5], [1.5, 12.6]].forEach(function (p) {
      cons.appendChild(s('text', { class: 'kj-cons-mark', x: c0 + p[0] * C, y: r0 + p[1] * C }, '🚧'));
    });
    svg.appendChild(cons);

    var plots = koujiPlots();
    // 元の土地の場所(場面 1 だけ見せる)
    var olds = s('g', { id: 'kj-olds' });
    plots.forEach(function (p) {
      olds.appendChild(s('polygon', { class: 'kj-old' + (p.you ? ' you' : ''), points: p.outline.map(function (q) { return q.join(','); }).join(' ') }));
    });
    svg.appendChild(olds);
    // 新しい土地(仮換地)
    var pl = s('g', { id: 'kj-plots' });
    plots.forEach(function (p) {
      var g = s('g', { class: 'kj-plot' + (p.you ? ' you' : ''), 'data-pid': p.id });
      g.appendChild(cr(p.c, p.r, p.w, p.h, { class: 'kj-plot-shape', rx: 3 }));
      var cx = c0 + (p.c + p.w / 2) * C, cy = r0 + (p.r + p.h / 2) * C;
      pl.appendChild(g);
    });
    svg.appendChild(pl);
    svg.appendChild(s('g', { id: 'kj-links' }));
    // 建物。元の位置から、新しい土地へ動く
    var hs = s('g', { id: 'kj-houses' });
    plots.forEach(function (p) {
      var oc = polyCenter(p.outline);
      hs.appendChild(s('g', { class: 'kj-house' + (p.you ? ' you' : ''), 'data-pid': p.id, 'data-ox': oc[0], 'data-oy': oc[1], 'data-nx': c0 + (p.c + p.w / 2) * C, 'data-ny': r0 + (p.r + p.h / 2) * C },
        s('text', { class: 'kj-house-emoji', x: 0, y: 0 }, '🏠')));
    });
    svg.appendChild(hs);
    // 名前・面積などの文字は、建物の上に重ねる(建物で読めなくならないように)
    var lb = s('g', { id: 'kj-labels' });
    plots.forEach(function (p) {
      var cx = c0 + (p.c + p.w / 2) * C, cy = r0 + (p.r + p.h / 2) * C;
      lb.appendChild(s('text', { class: 'pz-name kj-name', 'data-cx': cx, 'data-cy': cy, x: cx, y: cy }, (p.you ? Kt.youMark : '') + p.owner));
      lb.appendChild(s('text', { class: 'pz-area kj-area', 'data-cx': cx, 'data-cy': cy, x: cx, y: cy }, p.area + '㎡'));
      if (p.you) {
        lb.appendChild(s('text', { class: 'kj-doc', 'data-px': c0 + (p.c + p.w) * C, 'data-py': r0 + p.r * C, x: 0, y: 0 }, '📋'));
        var oc = polyCenter(p.outline);
        lb.appendChild(s('text', { class: 'kj-oldlabel', 'data-ox': oc[0], 'data-oy': oc[1], x: oc[0], y: oc[1] }, Kt.oldLabel));
      }
    });
    svg.appendChild(lb);
    return svg;
  }

  // 画面の縮小率(--k)に合わせて、文字・建物・矢印の位置を置き直す
  function koujiLayout(animate) {
    var svg = $('kj-svg');
    if (!svg) return;
    var k = parseFloat(svg.style.getPropertyValue('--k')) || 1.1, sc = state.scene;
    var moved = sc >= 1;
    var i, n, els;
    els = svg.querySelectorAll('.kj-name');
    for (i = 0; i < els.length; i++) els[i].setAttribute('y', parseFloat(els[i].getAttribute('data-cy')) + 2 * k);
    els = svg.querySelectorAll('.kj-area');
    for (i = 0; i < els.length; i++) els[i].setAttribute('y', parseFloat(els[i].getAttribute('data-cy')) + 21 * k);
    els = svg.querySelectorAll('.kj-oldlabel');
    for (i = 0; i < els.length; i++) els[i].setAttribute('y', parseFloat(els[i].getAttribute('data-oy')) + 24 * k);
    els = svg.querySelectorAll('.kj-doc');
    for (i = 0; i < els.length; i++) els[i].setAttribute('transform', 'translate(' + (parseFloat(els[i].getAttribute('data-px')) - 13 * k) + ' ' + (parseFloat(els[i].getAttribute('data-py')) + 17 * k) + ')');
    els = svg.querySelectorAll('.kj-house');
    for (i = 0; i < els.length; i++) {
      var e = els[i];
      var x = parseFloat(e.getAttribute(moved ? 'data-nx' : 'data-ox')), y = parseFloat(e.getAttribute(moved ? 'data-ny' : 'data-oy')) + (moved ? -17 * k : 0);
      if (!animate) e.classList.add('no-anim');
      e.style.transform = 'translate(' + x + 'px,' + y + 'px)';
      if (!animate) { reflow(e); e.classList.remove('no-anim'); }
    }
    // 元の土地 → 新しい土地の矢印(場面 1)
    var links = $('kj-links');
    clear(links);
    if (sc === 0) {
      els = svg.querySelectorAll('.kj-house');
      for (i = 0; i < els.length; i++) {
        if (!els[i].classList.contains('you')) continue; // 矢印は、あなたの土地だけ
        links.appendChild(s('line', {
          class: 'kj-link you',
          x1: els[i].getAttribute('data-ox'), y1: els[i].getAttribute('data-oy'), x2: els[i].getAttribute('data-nx'), y2: els[i].getAttribute('data-ny'),
          'marker-end': 'url(#kj-arrow)',
        }));
      }
    }
  }

  function updateKoujiScene(animate) {
    var Kt = T.kouji, sc = state.scene, sv = $('kj-svg');
    state.step = sceneStep(sc);
    var old = $('progress');
    if (old) old.parentNode.replaceChild(renderProgress(), old);
    if (sv) sv.setAttribute('data-scene', sc);
    koujiLayout(animate);
    var bar = $('kj-time-bar');
    if (bar) for (var i = 0; i < bar.children.length; i++) bar.children[i].className = i < sc ? 'past' : i === sc ? 'now' : '';
    var host = hintHost('kj-hint');
    var sceneData = Kt.scenes[sc];
    var card = $('kj-card');
    clear(card);
    card.appendChild(h('section', { class: 'result-card kj-scene', id: 'kj-scene', 'data-scene': sc },
      h('h2', { id: 'kj-scene-heading' }, h('span', { class: 'kj-scene-no', id: 'kj-scene-no' }, Kt.sceneLabel.replace('{n}', sc + 1)), h('span', { id: 'kj-scene-title' }, sceneData.title)),
      h('p', { class: 'kj-text', id: 'kj-text' }, rich(sceneData.text, host, { auto: true })),
      h('div', { class: 'row kj-actions' },
        h('button', { class: 'btn secondary', type: 'button', id: 'kj-tomap', onclick: koujiToMap }, Kt.toMap),
        h('button', { class: 'btn', type: 'button', id: 'kj-next', onclick: koujiNext }, Kt.next)),
      sc === 1 ? h('button', { class: 'btn secondary kj-replay', type: 'button', id: 'kj-replay', onclick: koujiReplay }, Kt.replay) : null,
      host)); // 用語ヒントはボタンの下に出す(ヒントが開いても「図を見る」「次へ」が押せる位置にある)
    var lgd = $('kj-legend-plan');
    if (lgd) lgd.lastChild.textContent = sc === 3 ? Kt.legendDone : Kt.legendPlan;
    flushAuto();
  }
  function koujiReplay() {
    var els = document.querySelectorAll('.kj-house'), i;
    for (i = 0; i < els.length; i++) {
      var e = els[i];
      e.classList.add('no-anim');
      e.style.transform = 'translate(' + e.getAttribute('data-ox') + 'px,' + e.getAttribute('data-oy') + 'px)';
      reflow(e);
      e.classList.remove('no-anim');
    }
    koujiToMap();
    setTimeout(function () { if (state.screen === 'kouji' && state.scene === 1) koujiLayout(!reduceMotion()); }, 400);
  }
  function koujiToMap() {
    var wrap = document.querySelector('.kj-wrap');
    if (wrap) window.scrollTo(0, Math.max(0, wrap.getBoundingClientRect().top + window.pageYOffset - 8));
  }
  function koujiNext() {
    if (state.scene < 3) {
      state.scene++;
      updateKoujiScene(!reduceMotion());
    } else {
      state.scenesDone = true;
      state.step = 5;
      show('seisan');
    }
  }
  function startKouji() {
    updateKoujiScene(false);
  }

  // ---------- 清算金(ステップ⑤・地権者モード) ----------
  function yen(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function dirLabel(d) { return d === 'pay' ? T.seisan.dirPay : d === 'receive' ? T.seisan.dirReceive : T.seisan.dirNone; }
  function renderSeisan() {
    var S = T.seisan, st = PZ.settle(state.puzzle.placed);
    state.step = 5;
    var header = h('header', { class: 'header' },
      h('div', { class: 'topbar' },
        h('h1', { class: 'map-title' }, S.heading),
        h('button', { class: 'menu-btn', type: 'button', id: 'menu-btn', onclick: openMenu }, T.menu.button)),
      renderProgress());
    var host = hintHost('seisan-hint');
    var line = st.dir === 'pay' ? S.payLine : st.dir === 'receive' ? S.receiveLine : S.noneLine;
    line = line.replace('{d}', yen(st.amount)).replace('{r}', yen(st.rightValue));
    var prev = state.settleSeen;
    state.settleSeen = { dir: st.dir, amount: st.amount };
    var changed = prev && (prev.dir !== st.dir || prev.amount !== st.amount);
    function row(label, sub, val, id, cls) {
      return h('tr', { class: cls || null, id: id },
        h('th', { scope: 'row' }, h('b', null, label), h('span', { class: 'row-sub' }, sub)),
        h('td', null, val));
    }
    var table = h('table', { class: 'genpo-table seisan-table', id: 'seisan-table' },
      h('tbody', null,
        row(S.rowNew, S.rowNewSub.replace('{a}', st.area).replace('{u}', st.unitPrice.toFixed(1)), yen(st.newValue) + S.yen, 'row-new'),
        row(S.rowRight, S.rowRightSub, yen(st.rightValue) + S.yen, 'row-right'),
        row(S.rowDiff, st.dir === 'pay' ? S.diffSubPay : st.dir === 'receive' ? S.diffSubReceive : S.diffSubNone, yen(st.amount) + S.yen, 'row-diff', 'row-diff')));
    var how1 = S.how1.replace('{g}', st.gain.toFixed(2)).replace('{b}', yen(st.beforeTotal)).replace('{t}', yen(st.afterTotal));
    var how2 = S.how2.replace('{s}', (st.share * 100).toFixed(1)).replace('{y}', yen(st.beforeValue)).replace('{r}', yen(st.rightValue));
    var up = st.newValue - st.beforeValue;
    var how3 = (st.dir === 'pay' ? S.how3Pay : st.dir === 'receive' ? S.how3Receive : S.how3None)
      .replace('{g}', st.gain.toFixed(2)).replace('{m}', (st.newValue / st.beforeValue).toFixed(2)).replace('{n}', yen(st.newValue));
    var flow = h('div', { class: 'seisan-flow', id: 'seisan-flow' },
      h('p', { class: 'seisan-flow-label' }, S.flowLabel),
      h('p', { class: 'seisan-flow-line', id: 'seisan-flow-line' },
        h('span', { class: 'seisan-flow-item' }, S.flowBefore + ' ', h('b', null, yen(st.beforeValue) + S.yen)),
        h('span', { class: 'seisan-flow-arrow', 'aria-hidden': 'true' }, ' → '),
        h('span', { class: 'seisan-flow-item' }, S.flowAfter + ' ', h('b', null, yen(st.newValue) + S.yen))),
      h('p', { class: 'seisan-flow-note', id: 'seisan-flow-note' }, up > 0 ? S.flowUp.replace('{u}', yen(up)) : S.flowSame));
    var card = h('section', { class: 'result-card seisan-card ' + st.dir, id: 'seisan-card', 'data-dir': st.dir },
      h('h2', null, S.cardHeading),
      flow,
      h('div', { class: 'seisan-big ' + st.dir, id: 'seisan-big' },
        h('span', { class: 'seisan-arrow', 'aria-hidden': 'true' }, st.dir === 'pay' ? '➡' : st.dir === 'receive' ? '⬅' : '＝'),
        h('b', { id: 'seisan-amount' }, h('span', { class: 'seisan-dir' }, dirLabel(st.dir)), st.dir === 'none' ? null : h('span', { class: 'seisan-yen' }, ' ' + yen(st.amount) + S.yen))),
      h('p', { class: 'seisan-line', id: 'seisan-line' }, rich(line, host, { auto: true })),
      table,
      st.dir === 'none' ? null : h('p', { class: 'seisan-small', id: 'seisan-small' }, S.smallLine.replace('{v}', yen(st.newValue)).replace('{p}', st.pct.toFixed(1))),
      changed ? h('p', { class: 'seisan-prev', id: 'seisan-prev' }, S.prev.replace('{dir}', dirLabel(prev.dir)).replace('{d}', yen(prev.amount))) : null);
    var how = h('section', { class: 'genpo-card seisan-how', id: 'seisan-how' },
      h('h2', null, S.howHeading),
      h('p', null, how1),
      h('p', null, how2),
      h('p', { id: 'seisan-how3' }, how3));
    var body = h('main', { class: 'screen-body seisan-screen' },
      h('p', { class: 'seisan-intro', id: 'seisan-intro' }, rich(S.intro, host, { auto: true })),
      host,
      card,
      how,
      h('p', { class: 'seisan-change', id: 'seisan-change' }, S.changeNote),
      h('button', { class: 'btn secondary next-btn', type: 'button', id: 'seisan-back', onclick: function () { state.step = 3; show('puzzle'); } }, S.back),
      h('button', { class: 'btn next-btn', type: 'button', id: 'seisan-next', onclick: function () { state.step = 6; show('finish'); } }, S.next),
      h('p', { class: 'map-note' }, S.note));
    return h('div', { class: 'game-screen' }, header, body);
  }

  // ---------- できあがり: 前後比較とまとめ(ステップ⑥・地権者モード) ----------
  // {a} などを、太字の数字にして差し込む
  function fillB(tpl, vals) {
    var f = document.createDocumentFragment();
    tpl.split(/(\{[a-z]\})/).forEach(function (part) {
      var m = /^\{([a-z])\}$/.exec(part);
      if (m) f.appendChild(h('b', { class: 'num' }, vals[m[1]]));
      else if (part) f.appendChild(document.createTextNode(part));
    });
    return f;
  }
  function setCompare(view) { // 整理前/整理後の切り替え(表示を入れ替えるだけなので一瞬で反映される)
    ['before', 'after'].forEach(function (k) {
      var pane = $('cmp-pane-' + k), tab = $('cmp-tab-' + k);
      if (pane) { pane.classList.toggle('on', k === view); pane.setAttribute('aria-hidden', k === view ? 'false' : 'true'); }
      if (tab) { tab.classList.toggle('on', k === view); tab.setAttribute('aria-pressed', k === view ? 'true' : 'false'); }
    });
  }
  function renderFinish() {
    var F = T.finish, cp = PZ.compare(state.puzzle.placed), tw = PZ.townChange(state.puzzle.placed), S = T.map.summary;
    var st = cp.settle;
    state.step = 6; state.scene = 3; // 整理後の地図は、完成した姿(場面 4)の見た目を使う
    var header = h('header', { class: 'header' },
      h('div', { class: 'topbar' },
        h('h1', { class: 'map-title' }, F.heading),
        h('button', { class: 'menu-btn', type: 'button', id: 'menu-btn', onclick: openMenu }, T.menu.button)),
      renderProgress());
    // 地図の比較(2 枚を同じ場所に重ね、表示を切り替える)
    function tab(key, label) {
      return h('button', { class: 'cmp-tab' + (key === 'before' ? ' on' : ''), type: 'button', id: 'cmp-tab-' + key, 'aria-pressed': key === 'before' ? 'true' : 'false', onclick: function () { setCompare(key); } }, label);
    }
    function lg(cls, label) { return h('li', null, h('span', { class: 'sw ' + cls }), label); }
    var legendAfter = h('ul', { class: 'legend', id: 'cmp-legend-after' },
      lg('cmp-new', F.legendNew), lg('kj-sw-you', F.legendYou), lg('road', F.legendRoad), lg('cmp-park', F.legendPark), lg('cmp-res', F.legendReserve),
      h('li', null, h('span', { class: 'kj-sw-house', 'aria-hidden': 'true' }, '🏠'), T.kouji.legendHouse));
    var mapBefore = renderMapSvg();
    mapBefore.querySelector('svg').setAttribute('aria-label', F.mapLabelBefore);
    var mapAfter = h('div', { class: 'map-wrap kj-wrap' }, renderKoujiSvg());
    mapAfter.querySelector('svg').setAttribute('aria-label', F.mapLabelAfter);
    var maps = h('div', { class: 'cmp-stack', id: 'cmp-stack' },
      h('div', { class: 'cmp-pane on', id: 'cmp-pane-before', 'data-view': 'before', 'aria-hidden': 'false' }, mapBefore, renderLegend()),
      h('div', { class: 'cmp-pane', id: 'cmp-pane-after', 'data-view': 'after', 'aria-hidden': 'true' }, mapAfter, legendAfter));
    var mapCard = h('section', { class: 'genpo-card cmp-map-card', id: 'cmp-map' },
      h('h2', null, F.mapHeading),
      h('div', { class: 'cmp-tabs', role: 'group', 'aria-label': F.tabLabel }, tab('before', F.tabBefore), tab('after', F.tabAfter)),
      maps);
    // 「土地が減ったら損では?」の答え(一文。数字は下の表と同じ値)
    var keep = cp.valuePct < 1;
    var answer = h('section', { class: 'cmp-answer', id: 'cmp-answer' },
      h('h2', null, F.answerHeading),
      h('p', { class: 'cmp-sentence', id: 'cmp-sentence' }, fillB(keep ? F.sentenceKeep : F.sentence, { a: cp.areaPct.toFixed(1), v: cp.valuePct.toFixed(1) })));
    // あなたの土地の比較表
    function cell(val, sub, plain) { return h('td', null, val, sub ? h('span', { class: 'cell-sub' + (plain ? ' plain' : '') }, sub) : null); }
    function tr(id, label, sub, b, a, cls) {
      return h('tr', { id: id, class: cls || null },
        h('th', { scope: 'row' }, h('b', null, label), sub ? h('span', { class: 'row-sub' }, sub) : null), b, a);
    }
    function head() { return h('thead', null, h('tr', null, h('th', { scope: 'col' }, F.colItem), h('th', { scope: 'col' }, F.colBefore), h('th', { scope: 'col' }, F.colAfter))); }
    var table = h('table', { class: 'genpo-table cmp-table', id: 'cmp-table' }, head(),
      h('tbody', null,
        tr('cmp-area', F.rowArea, null, cell(cp.before.area + '㎡'), cell(cp.after.area + '㎡', F.minus.replace('{n}', cp.areaPct.toFixed(1)))),
        tr('cmp-shape', F.rowShape, null, cell(F.shapeBefore.replace('{n}', cp.before.shapeNote), F.shapeBeforeSub, true), cell(F.shapeAfter, F.shapeAfterSub, true)),
        tr('cmp-road', F.rowRoad, null, cell(F.roadFmt.replace('{n}', cp.before.road)), cell(F.roadFmt.replace('{n}', cp.after.road))),
        tr('cmp-park', F.rowPark, null, cell(F.parkBefore), cell(F.parkAfter.replace('{n}', cp.after.walk))),
        tr('cmp-unit', F.rowUnit, null, cell(cp.before.unitPrice.toFixed(1) + F.yen), cell(cp.after.unitPrice.toFixed(1) + F.yen)),
        tr('cmp-total', F.rowTotal, null, cell(yen(cp.before.total) + F.yen), cell(yen(cp.after.total) + F.yen, F.plus.replace('{n}', cp.valuePct.toFixed(1))), 'cmp-key'),
        tr('cmp-net', F.rowNet, F.rowNetSub, cell(yen(cp.before.total) + F.yen), cell(yen(cp.netValue) + F.yen, F.plus.replace('{n}', cp.netPct.toFixed(1))))));
    var netTpl = st.dir === 'pay' ? F.netPay : st.dir === 'receive' ? F.netReceive : F.netNone;
    var netLine = h('p', { class: 'cmp-net-line', id: 'cmp-net-line' }, fillB(netTpl, { d: yen(st.amount), r: yen(cp.netValue), u: yen(cp.netUp), p: cp.netPct.toFixed(1) }));
    var myCard = h('section', { class: 'genpo-card cmp-my', id: 'cmp-my' }, h('h2', null, F.tableHeading), table, netLine);
    // 町全体の変化(8 人の換地の価値は並べない。価値は清算金の計算と同じ「施行者が見込む評価額」)
    function trow(id, label, sub, b, a) { return tr(id, label, sub, cell(b), cell(a)); }
    var townTable = h('table', { class: 'genpo-table cmp-table', id: 'town-change' }, head(),
      h('tbody', null,
        trow('tc-deadend', S.deadEnd, null, fmt(S.unitCount, tw.before.deadEnds), fmt(S.unitCount, tw.after.deadEnds)),
        trow('tc-noroad', S.noRoad, null, fmt(S.unitParcel, tw.before.noRoad), fmt(S.unitParcel, tw.after.noRoad)),
        trow('tc-poor', S.poorShape, null, fmt(S.unitParcel, tw.before.poorShape), fmt(S.unitParcel, tw.after.poorShape)),
        trow('tc-park', S.park, null, tw.before.parks === 0 ? S.parkNone : fmt(S.unitCount, tw.before.parks), fmt(S.unitCount, tw.after.parks)),
        trow('tc-road', F.townRoad, null, F.roadFmt.replace('{n}', tw.before.minRoad), F.roadFmt.replace('{n}', tw.after.minRoad)),
        trow('tc-area', F.townArea, F.townAreaSub, yen(tw.before.area) + '㎡', yen(tw.after.area) + '㎡'),
        trow('tc-value', F.townValue, F.townValueSub, yen(tw.before.value) + F.yen, yen(tw.after.value) + F.yen)));
    var gainTpl = cp.ratio > tw.gain ? F.townGainUp : F.townGain;
    var townCard = h('section', { class: 'genpo-card cmp-town', id: 'cmp-town' },
      h('h2', null, F.townHeading), townTable,
      h('p', { class: 'cmp-town-line', id: 'cmp-town-line' }, fillB(gainTpl, { g: tw.gain.toFixed(2), m: cp.ratio.toFixed(2) })),
      h('p', { class: 'cmp-note' }, F.townNote));
    // 学びのまとめ(5 つ。用語はタップで説明が見られる)
    var lhost = hintHost('finish-hint');
    var learn = h('ol', { class: 'cmp-learn', id: 'cmp-learn' });
    F.learn.forEach(function (it, i) {
      learn.appendChild(h('li', { 'data-learn': i },
        h('b', { class: 'learn-label' }, it.label),
        h('span', { class: 'learn-text' }, rich(it.text, lhost))));
    });
    var learnCard = h('section', { class: 'genpo-card cmp-learn-card', id: 'cmp-learn-card' }, h('h2', null, F.learnHeading), learn, lhost);
    function toStart(mode) { return function () { startMode(mode); }; }
    var buttons = h('div', { class: 'cmp-buttons', id: 'cmp-buttons' },
      h('button', { class: 'btn next-btn', type: 'button', id: 'finish-again', onclick: toStart('owner') }, F.again),
      h('button', { class: 'btn secondary next-btn', type: 'button', id: 'finish-trainee', onclick: toStart('trainee') }, F.toTrainee),
      h('button', { class: 'btn secondary next-btn', type: 'button', id: 'finish-title', onclick: function () { state.mode = null; show('title'); } }, F.toTitle));
    var body = h('main', { class: 'screen-body finish-screen' },
      h('p', { class: 'seisan-intro', id: 'finish-lead' }, F.lead),
      mapCard, answer, myCard, townCard, learnCard, buttons,
      h('p', { class: 'map-note' }, F.note));
    return h('div', { class: 'game-screen' }, header, body);
  }

  // ---------- 準備中の画面(次のスプリントで置き換わる) ----------
  function renderWip() {
    var W = T.wip;
    var toPuzzle = state.mode === 'owner' && state.step === 4; // ステップ④の準備中画面からは、換地パズルにもどる
    var toSeisan = state.mode === 'owner' && state.step === 6; // ステップ⑥の準備中画面からは、清算金にもどる
    var header = h('header', { class: 'header' },
      h('div', { class: 'topbar' },
        h('h1', { class: 'map-title' }, W.heading),
        h('button', { class: 'menu-btn', type: 'button', id: 'menu-btn', onclick: openMenu }, T.menu.button)),
      renderProgress());
    var body = h('main', { class: 'screen-body' },
      h('div', { class: 'result-card', id: 'wip-card' },
        h('p', null, W.body),
        h('button', {
          class: 'btn', type: 'button', id: 'wip-back',
          onclick: function () {
            if (toSeisan) { state.step = 5; show('seisan'); }
            else if (toPuzzle) { state.step = 3; show('puzzle'); }
            else { state.step = 1; show('map'); }
          },
        }, toSeisan ? W.backSeisan : toPuzzle ? W.backPuzzle : W.back)));
    return h('div', { class: 'game-screen' }, header, body);
  }

  function renderMapSvg() {
    var vb = D.viewBox;
    var svg = s('svg', {
      class: 'map-svg', id: 'town-map',
      viewBox: vb.join(' '), role: 'group', 'aria-label': T.map.title,
    });
    // 使いにくい形の斜線模様
    svg.appendChild(s('defs', null,
      s('pattern', { id: 'hatch', width: 7, height: 7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
        s('line', { x1: 0, y1: 0, x2: 0, y2: 7, stroke: '#c9a21c', 'stroke-width': 1.5 }))));
    svg.appendChild(s('rect', { x: 0, y: 0, width: vb[2], height: vb[3], fill: '#faf8f0' }));
    var d = D.district;
    svg.appendChild(s('rect', { class: 'district', x: d[0], y: d[1], width: d[2], height: d[3] }));

    // 道
    D.roads.forEach(function (r) {
      var q = r.rect;
      svg.appendChild(s('rect', { class: 'road', x: q[0], y: q[1], width: q[2], height: q[3], 'data-road': r.id }));
      var cx = q[0] + q[2] / 2, cy = q[1] + q[3] / 2;
      var label = '道幅' + r.width + 'm';
      if (q[2] > q[3]) {
        svg.appendChild(s('text', { class: 'road-label', x: 112, y: cy }, label));
      } else {
        svg.appendChild(s('text', { class: 'road-label', x: cx, y: cy + (r.id === 'Rc' ? 8 : 0), transform: 'rotate(-90 ' + cx + ' ' + (cy + (r.id === 'Rc' ? 8 : 0)) + ')' }, r.width + 'm'));
      }
    });

    // 土地
    D.parcels.forEach(function (p) {
      svg.appendChild(renderParcel(p));
    });

    // 行き止まりの印(土地より手前に描く)
    D.roads.forEach(function (r) {
      if (!r.deadEnd) return;
      var q = r.rect, e = r.deadEnd;
      var g = s('g', { 'data-deadend': r.id });
      g.appendChild(s('line', { class: 'dead-mark', x1: q[0] - 2, y1: e.y, x2: q[0] + q[2] + 2, y2: e.y }));
      g.appendChild(s('text', { class: 'dead-label', x: e.labelX, y: e.labelY, 'text-anchor': e.anchor }, '✕' + T.map.deadEnd));
      svg.appendChild(g);
    });

    // 公園なしの注記
    svg.appendChild(s('text', { class: 'park-label', x: 180, y: D.viewBox[3] - 8 }, T.map.noPark));

    return h('div', { class: 'map-wrap' }, svg);
  }

  function isYou(p) { return state.mode === 'owner' && p.id === D.playerParcelId; }

  function renderParcel(p) {
    var you = isYou(p);
    var pts = p.points.map(function (q) { return q.join(','); }).join(' ');
    var cls = 'parcel ' + p.shape + (you ? ' you' : '') + (state.selectedId === p.id ? ' selected' : '');
    var g = s('g', {
      class: cls, 'data-parcel': p.id, tabindex: 0, role: 'button',
      'aria-label': p.owner + 'さんの土地' + (you ? '(あなた)' : '') + 'の情報を見る',
      onclick: function () { openPanel(p.id); },
      onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPanel(p.id); } },
    });
    if (p.id === D.playerParcelId) {
      // 細い通路部分は指で当てにくいので、透明な当たり判定を足す
      g.appendChild(s('rect', { class: 'hit', x: 30, y: 206, width: 34, height: 40 }));
    }
    g.appendChild(s('polygon', { class: 'base', points: pts }));
    if (p.shape === 'poor') g.appendChild(s('polygon', { class: 'hatch', points: pts }));
    var lx = p.label[0], ly = p.label[1];
    g.appendChild(s('text', { class: 'owner-label', x: lx, y: you ? ly - 6 : ly + 6 }, p.owner));
    if (you) {
      g.appendChild(s('rect', { class: 'you-badge', x: lx - 30, y: ly + 2, width: 60, height: 22, rx: 11 }));
      g.appendChild(s('text', { class: 'you-text', x: lx, y: ly + 20 }, '★' + T.map.youLabel));
    }
    return g;
  }

  function renderLegend() {
    var L = T.map.legend;
    var items = [
      h('li', null, h('span', { class: 'sw good' }), L.good),
      h('li', null, h('span', { class: 'sw poor' }), L.poor),
      h('li', null, h('span', { class: 'sw road' }), L.road),
      h('li', null, h('span', { class: 'sw dead' }, '✕'), L.deadEnd),
    ];
    if (state.mode === 'owner') items.splice(2, 0, h('li', null, h('span', { class: 'sw you' }), L.you));
    var ul = h('ul', { class: 'legend' });
    items.forEach(function (li) { ul.appendChild(li); });
    return ul;
  }

  function renderSummary() {
    var sm = D.summary();
    var S = T.map.summary;
    function chip(label, value) { return h('li', null, label, h('b', null, value)); }
    return h('ul', { class: 'chips', id: 'town-summary' },
      chip(S.deadEnd, fmt(S.unitCount, sm.deadEnds)),
      chip(S.noRoad, fmt(S.unitParcel, sm.noRoad)),
      chip(S.poorShape, fmt(S.unitParcel, sm.poorShape)),
      chip(S.park, sm.parks === 0 ? S.parkNone : fmt(S.unitCount, sm.parks)));
  }

  // ---------- 土地情報パネル ----------
  function overlayLayer() { return document.getElementById('overlay-layer'); }

  function openPanel(id) {
    var p = D.parcels.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    state.selectedId = id;
    refreshSelection();
    var P = T.panel;
    var you = isYou(p);
    var shapeText = p.shape === 'good' ? P.shapeGood : P.shapePoor + '(' + p.shapeNote + ')';
    var roadText = p.roadWidth === null ? P.roadNone : p.roadWidth + 'm';
    var card = h('div', { class: 'sheet-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'panel-title', id: 'parcel-panel', 'data-parcel': id },
      h('h2', { id: 'panel-title' }, p.owner + 'さんの土地', you ? h('span', { class: 'you-tag' }, P.you) : null),
      h('dl', { class: 'info-list' },
        h('dt', null, P.owner), h('dd', { 'data-field': 'owner' }, p.owner + 'さん' + (you ? '(' + P.you + ')' : '')),
        h('dt', null, P.area), h('dd', { 'data-field': 'area' }, p.area + '㎡'),
        h('dt', null, P.shape), h('dd', { 'data-field': 'shape' }, shapeText),
        h('dt', null, P.road), h('dd', { 'data-field': 'road' }, roadText),
        h('dt', null, P.unitPrice), h('dd', { 'data-field': 'unitPrice' }, p.unitPrice.toFixed(1) + '万円'),
        h('dt', null, P.total), h('dd', { class: 'total', 'data-field': 'total' }, p.totalValue + '万円')),
      h('p', { class: 'info-note' }, P.note),
      h('button', { class: 'btn', type: 'button', id: 'panel-close', onclick: closePanel }, P.close));
    var ov = h('div', { class: 'overlay sheet', id: 'panel-overlay', onclick: function (e) { if (e.target === ov) closePanel(); } }, card);
    var layer = overlayLayer();
    clear(layer);
    layer.appendChild(ov);
    document.getElementById('panel-close').focus();
  }

  function closePanel() {
    state.selectedId = null;
    clear(overlayLayer());
    refreshSelection();
    var b = document.getElementById('menu-btn');
    if (b) b.blur();
  }

  function refreshSelection() {
    var nodes = document.querySelectorAll('.parcel');
    for (var i = 0; i < nodes.length; i++) {
      var on = nodes[i].getAttribute('data-parcel') === state.selectedId;
      nodes[i].setAttribute('class', nodes[i].getAttribute('class').replace(/\s*selected/, '') + (on ? ' selected' : ''));
    }
  }

  // ---------- メニュー・確認 ----------
  function openMenu() {
    var M = T.menu;
    var card = h('div', { class: 'modal-card', role: 'dialog', 'aria-modal': 'true', id: 'menu-card' },
      h('h2', null, M.heading),
      h('div', { class: 'stack' },
        h('button', { class: 'btn secondary', type: 'button', id: 'menu-glossary', onclick: openGlossary }, M.glossary),
        h('button', { class: 'btn secondary', type: 'button', id: 'menu-to-title', onclick: openConfirm }, M.toTitle),
        h('button', { class: 'btn', type: 'button', id: 'menu-close', onclick: closeOverlays }, M.close)));
    var ov = h('div', { class: 'overlay modal', id: 'menu-overlay', onclick: function (e) { if (e.target === ov) closeOverlays(); } }, card);
    var layer = overlayLayer();
    clear(layer);
    layer.appendChild(ov);
  }

  // ---------- 用語集 ----------
  function openGlossary() {
    var G = T.glossaryUi;
    var host = hintHost('glossary-hint');
    var list = h('dl', { class: 'g-list', id: 'glossary-list' });
    K.glossary.list.forEach(function (e) {
      list.appendChild(h('div', { class: 'g-item', 'data-term': e.term },
        h('dt', null, h('ruby', null, e.term, h('rp', null, '('), h('rt', null, e.yomi), h('rp', null, ')'))),
        h('dd', null, rich(e.desc, host, { self: e.term }))));
    });
    var card = h('div', { class: 'glossary-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'glossary-title', id: 'glossary-card' },
      h('div', { class: 'glossary-head' },
        h('h2', { id: 'glossary-title' }, G.heading),
        h('button', { class: 'btn secondary', type: 'button', id: 'glossary-close', onclick: closeOverlays }, T.menu.close)),
      h('p', { class: 'glossary-lead' }, G.lead),
      h('div', { class: 'g-scroll' }, list),
      host);
    var ov = h('div', { class: 'overlay sheet', id: 'glossary-overlay', onclick: function (e) { if (e.target === ov) closeOverlays(); } }, card);
    var layer = overlayLayer();
    clear(layer);
    layer.appendChild(ov);
    $('glossary-close').focus();
  }

  function openConfirm() {
    var C = T.confirm;
    var card = h('div', { class: 'modal-card', role: 'alertdialog', 'aria-modal': 'true', id: 'confirm-card' },
      h('p', { id: 'confirm-message' }, C.message),
      h('div', { class: 'row' },
        h('button', { class: 'btn secondary', type: 'button', id: 'confirm-cancel', onclick: closeOverlays }, C.cancel),
        h('button', { class: 'btn danger', type: 'button', id: 'confirm-ok', onclick: function () { state.mode = null; show('title'); } }, C.ok)));
    var ov = h('div', { class: 'overlay modal', id: 'confirm-overlay' }, card);
    var layer = overlayLayer();
    clear(layer);
    layer.appendChild(ov);
    document.getElementById('confirm-cancel').focus();
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && (state.screen === 'map' || state.screen === 'wip' || state.screen === 'genpo' || state.screen === 'puzzle' || state.screen === 'kouji' || state.screen === 'seisan' || state.screen === 'finish')) {
      var layer = overlayLayer();
      if (layer && layer.firstChild) { if (state.selectedId) closePanel(); else closeOverlays(); }
    }
  });

  // 横向き案内の文言
  var guard = document.getElementById('landscape-guard');
  if (guard) guard.textContent = T.landscape;

  // 動作確認・後続スプリント用の入口
  K.app = { state: state, setStep: setStep, show: show, startMode: startMode, hintDelayMs: 30000 };

    // 地図の文字を「画面上で一定の大きさ(px)」にそろえる:SVG は縮小表示されるので、
// 縮小率の逆数 --k を求め、CSS で font-size: calc(Npx * var(--k)) とする
  function updateMapScale() {
    var svgs = document.querySelectorAll('.map-svg');
    for (var si = 0; si < svgs.length; si++) scaleOneMap(svgs[si]);
    placePieces();
    relayoutPuzzle();
    koujiLayout(false);
  }
  function scaleOneMap(svg) {
    var w = svg.getBoundingClientRect().width;
    if (!w) return;
    var k = D.viewBox[2] / w;
    svg.style.setProperty('--k', String(k));
    // 課題発見の当たり判定・印は、画面上の大きさ(px)で作ってあるので、縮小率の逆数を掛けて置く
    var sc = svg.querySelectorAll('[data-sx]');
    for (var i = 0; i < sc.length; i++) {
      sc[i].setAttribute('transform', 'translate(' + sc[i].getAttribute('data-sx') + ' ' + sc[i].getAttribute('data-sy') + ') scale(' + k + ')');
    }
    var badge = svg.querySelector('.you-badge');
    var txt = svg.querySelector('.you-text');
    if (badge && txt) {
      var b = txt.getBBox();
      badge.setAttribute('x', b.x - 3); badge.setAttribute('width', b.width + 6);
      badge.setAttribute('y', b.y - 2); badge.setAttribute('height', b.height + 4);
      badge.setAttribute('rx', (b.height + 4) / 2);
    }
  }
  window.addEventListener('resize', updateMapScale);
  window.addEventListener('orientationchange', updateMapScale);
  show('title');
})();
