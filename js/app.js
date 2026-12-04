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
    screen: 'title', // 'title' | 'notice' | 'map' | ... | 'kanchi' | 'result'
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
    plan: { road: 'std', park: 'mid' }, // 研修モード: 事業計画で選んだ案(次のステップに引き継ぐ)
    reserve: { level: 2, open: { income: false, expense: false } }, // 研修モード: 保留地の段階と、内訳の開閉(事業計画に戻っても保持)
    consent: { selected: null }, // 研修モード: 納得度で、タップして詳しく見ている地権者
    puzzleIndex: 0, // ステップ③のセリフの位置
    puzzle: newPuzzle(), // 換地パズルの途中経過(置いた位置・向き・選択)
    puzzleShown: false, // パズルの盤を出した(「パズルをはじめる」を押した)
    scene: 0, // ステップ④⑤の場面(0〜3)
    scenesDone: false, // 4 場面を最後まで見た(パズルをやり直したあとは、清算金へ直接進む)
    settleSeen: null, // 清算金の画面で、前に見せた結果(置き直したときの比較用)
    design: { mode: null, flash: '' }, // 研修モードのステップ④: 換地の決め方 null(まだ選んでいない) | 'auto'(おまかせ) | 'self'(自分で設計する)
    designDz: null, // Sprint 14: 自分で設計した置き方の評価(近さ・希望・面積・保留地の処分金の増減)。おまかせのときは null
    designCl: null, // 自分で設計した結果の近さ { 人の id: 0 近い | 1 やや遠い | 2 遠い }。おまかせのときは null
    events: null, // 研修モード: できごとあり(true) / なし(false)。開始時に選ぶ
    event: null, // 研修モード: 今回のプレイで起きたできごと { id, opt(選んだ対応の id。まだなら null) }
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
        function open(e) { e.stopPropagation(); showHint(host, [t.term], !!o.inHint, true); }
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
  function showHint(host, terms, fromHint, userTap) {
    if (userTap) host.classList.remove('hint-wait'); // 文章の表示途中でも、用語を押したときはすぐに説明を見せる
    if (fromHint && host._cur) (host._hist = host._hist || []).push(host._cur);
    else host._hist = [];
    host._cur = terms;
    drawHint(host);
    // タップで開いたヒントが画面の外に出たときは、見える位置までスクロールする(下の固定表示にかくれない余白つき)
    if (userTap && host.scrollIntoView) {
      var r = host.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight - 100) host.scrollIntoView({ block: 'nearest' });
    }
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

  // ---------- PC 表示(横幅 1024px 以上は、左=地図・盤 / 右=説明・操作 の 2 列) ----------
  // スマホ(1023px 以下)では何もしない(部品の並びも、そのまま)。PC のときだけ、画面を作ったあとで部品を左右の列に移す
  var PC_MQ = window.matchMedia ? window.matchMedia('(min-width: 1024px)') : null;
  function pcMode() { return !!(PC_MQ && PC_MQ.matches); }
  var PZ_LEFT = ['#pz-svg', '#pz-stuck', '.pz-actions', '#pz-msg']; // 盤と、そのすぐ下の操作ボタン・案内
  var PC_LEFT = { // 左列に置く部品(地図・盤の SVG は、その枠ごと移す)。ないときは 1 列
    map: ['#town-map'], genpo: ['#genpo-map'], puzzle: PZ_LEFT, kanchi: ['#kanchi-svg'].concat(PZ_LEFT), kouji: ['#kj-svg'],
    finish: ['#cmp-map'], plan: ['#plan-map'], reserve: ['#res-select', '#cons-card'], result: ['#rs-summary'],
  };
  var PC_INFO = { reserve: true, result: true }; // 地図・盤のない、情報の多い画面(左は要点・操作だけなので、左列を細めにする)
  var pcRO = null, pcTimer = null;
  function pcNode(sel, scope) {
    var n = scope.querySelector(sel);
    if (n && n.namespaceURI === SVGNS) n = (n.closest && n.closest('.map-wrap')) || n;
    return n;
  }
  function pcArrange(el) {
    if (!pcMode() || !el.classList.contains('game-screen')) return;
    var body = el.querySelector('.screen-body');
    if (!body) return;
    var nodes = (PC_LEFT[state.screen] || []).map(function (q) { return pcNode(q, body); }).filter(Boolean);
    if (!nodes.length) { el.classList.add('pc-one'); return; } // 地図・盤のない画面は、読みやすい幅の 1 列
    var first = body.firstElementChild, leftFirst = !!first && (first === nodes[0] || first.contains(nodes[0]));
    var L = h('div', { class: 'pc-left' }), R = h('div', { class: 'pc-right' });
    nodes.forEach(function (n) { L.appendChild(n); });
    while (body.firstChild) R.appendChild(body.firstChild);
    // 読み上げの順(部品の並び)は、できるだけスマホと同じにする(先に出てくるほうの列を先に置く。見た目の左右は CSS で決める)
    body.appendChild(leftFirst ? L : R); body.appendChild(leftFirst ? R : L);
    el.classList.add('pc-split');
    if (PC_INFO[state.screen]) el.classList.add('pc-info');
    var bar = $('res-bar'); // 研修モードの収支・賛成人数の要約は、右列の先頭に固定する
    if (bar) R.insertBefore(bar, R.firstChild);
    if (L.querySelector('#pz-svg')) { // 盤の画面: 詰みの案内・操作ボタン・案内メッセージを 1 つの枠(高さ固定)にまとめる
      el.classList.add('pc-board');
      var ctrl = h('div', { class: 'pc-ctrl', id: 'pc-ctrl' });
      ['#pz-stuck', '.pz-actions', '#pz-msg'].forEach(function (q) { var n = L.querySelector(q); if (n) ctrl.appendChild(n); });
      L.appendChild(ctrl);
    }
    if (window.ResizeObserver) {
      if (!pcRO) pcRO = new ResizeObserver(pcLater);
      pcRO.disconnect(); pcRO.observe(L);
    }
  }
  // 左列の中身が作り直されたとき(事業計画のプレビューなど)、新しい部品を左列に移す
  function pcPlace() {
    var L = document.querySelector('.pc-left');
    if (!L) return;
    (PC_LEFT[state.screen] || []).forEach(function (q) { var n = pcNode(q, L.parentNode); if (n && !L.contains(n)) L.appendChild(n); });
  }
  // 左列の高さが変わったら(案内の文の行数など)、盤の大きさを計算し直す。ドラッグ中は盤を動かさない
  function pcLater() {
    if (pcTimer) return;
    pcTimer = setTimeout(function () { pcTimer = null; if (pz.drag) { pcLater(); return; } updateMapScale(); }, 60);
  }
  // 盤・地図を「画面の高さ − 進行表示 − 余白」に収まる大きさにする(縦横比はそのまま。幅は左列まで)
  function pcFit() {
    var L = document.querySelector('.pc-left'), hd = document.querySelector('.game-screen > .header');
    if (!pcMode()) return;
    var head = hd ? hd.getBoundingClientRect().height : 0;
    document.documentElement.style.setProperty('--pc-head', head + 'px');
    if (!L || pz.drag) return;
    if (pcFitBoard(L, head)) return;
    var svgs = L.querySelectorAll('svg.map-svg'), tallest = 0, i;
    if (!svgs.length) return;
    for (i = 0; i < svgs.length; i++) tallest = Math.max(tallest, svgs[i].getBoundingClientRect().height);
    var avail = window.innerHeight - head - 24 - (L.getBoundingClientRect().height - tallest);
    for (i = 0; i < svgs.length; i++) {
      var sv = svgs[i], vb = sv.viewBox.baseVal, box = (sv.closest('.map-wrap') || sv).parentNode, cs = window.getComputedStyle(box);
      var maxW = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 2;
      if (cs.display === 'flex' && cs.flexDirection === 'row') { // 凡例を地図の横に並べているとき(できあがり)は、その幅を除く
        for (var ci = 0; ci < box.children.length; ci++) if (!box.children[ci].contains(sv)) maxW -= box.children[ci].getBoundingClientRect().width + (parseFloat(cs.columnGap) || 0);
      }
      var w = Math.floor(Math.max(200, Math.min(maxW, avail * vb.width / vb.height)));
      if (sv.style.width !== w + 'px') sv.style.width = w + 'px';
    }
  }
  // 盤の画面: 盤の大きさは「画面の大きさ」だけで決める(案内の文の行数などで変わらない)。
  // 操作の枠(高さ固定)を盤の下に置くと盤が小さくなりすぎる低い画面では、操作の枠を右列の先頭(固定)に移す
  var PC_CTRL_H = 48 + 8 + 93 + 10; // 操作ボタン + すき間 + 案内メッセージ(3 行分・固定) + 盤との間
  function pcFitBoard(L, head) {
    var sv = L.querySelector('#pz-svg'), ctrl = $('pc-ctrl');
    if (!sv || !ctrl) return false;
    var vb = sv.viewBox.baseVal, lw = L.clientWidth - 2, avail = window.innerHeight - head - 24 - 2;
    var sW = lw / vb.width, sBelow = Math.min(sW, (avail - PC_CTRL_H) / vb.height), sRight = Math.min(sW, avail / vb.height);
    var below = sBelow >= Math.min(sRight, 1.1) - 0.001; // 下に置いても盤が十分大きい(または右に移しても変わらない)なら、盤のすぐ下
    var R = document.querySelector('.pc-right');
    if (below && ctrl.parentNode !== L) { L.appendChild(ctrl); ctrl.classList.remove('pc-ctrl-r'); }
    if (!below && R && ctrl.parentNode !== R) { R.insertBefore(ctrl, R.firstChild); ctrl.classList.add('pc-ctrl-r'); }
    var w = Math.floor(vb.width * (below ? sBelow : sRight));
    if (sv.style.width !== w + 'px') sv.style.width = w + 'px';
    return true;
  }
  var seisanPrev = null; // 清算金の画面で、前に見せた結果(PC ⇔ スマホの切り替えで画面を作り直しても、比較の表示を残す)
  function pcSwitch() { // PC ⇔ スマホの境目をまたいだら、いまの画面をその幅用に作り直す(進み具合は state に残っている)
    if (pz.drag || state.screen === 'title') return;
    if (state.screen === 'seisan') state.settleSeen = seisanPrev;
    show(state.screen);
  }
  if (PC_MQ) { if (PC_MQ.addEventListener) PC_MQ.addEventListener('change', pcSwitch); else if (PC_MQ.addListener) PC_MQ.addListener(pcSwitch); }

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
    stopGenpo(); stopPuzzle(); stopKouji(); stopTyping();
    var el = screen === 'title' ? renderTitle() : screen === 'notice' ? renderNotice() : screen === 'kanchi' ? renderKanchi() : screen === 'evsel' ? renderEvSel() : screen === 'event' ? renderEvent() : screen === 'result' ? renderTrResult() : screen === 'briefing' ? renderBriefing() : screen === 'genpo' ? renderGenpo() : screen === 'puzzle' ? renderPuzzle() : screen === 'kouji' ? renderKouji() : screen === 'seisan' ? renderSeisan() : screen === 'finish' ? renderFinish() : screen === 'plan' ? renderPlan() : screen === 'reserve' ? renderReserve() : renderMap();
    root.insertBefore(el, root.firstChild);
    window.scrollTo(0, 0);
    if (screen === 'map') { refreshDiscovery(); startHintTimer(); }
    if (screen === 'briefing') refreshBriefing();
    if (screen === 'plan') refreshPlan();
    if (screen === 'reserve') refreshReserve();
    if (screen === 'event') refreshEvent();
    pcArrange(el); // PC のときだけ、左右 2 列に並べ替える
    updateMapScale();
    flushAuto();
    if (screen === 'genpo') startGenpo();
    if (screen === 'puzzle' || (screen === 'kanchi' && state.design.mode === 'self')) startPuzzle();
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
    // 背景に町のイラスト(images/title-bg.svg)。文字とボタンは白い半透明の板の上に置いて読みやすくする
    return h('main', { class: 'title-screen has-bg' },
      h('div', { class: 'title-card' },
        // 改行するときは「ひだまり町」「まちづくり体験」の区切りでだけ折り返す
        h('h1', null, T.gameTitle.split(' ').reduce(function (f, w, i) {
          if (i) f.appendChild(document.createTextNode(' '));
          f.appendChild(h('span', { class: 'nowrap' }, w));
          return f;
        }, document.createDocumentFragment())),
        h('p', { class: 'subtitle' }, T.gameSubtitle),
        modeBtn('owner'),
        modeBtn('trainee')));
  }

  function startMode(mode) {
    state.mode = mode;
    state.step = 1;
    state.dialogIndex = 0; state.genpoIndex = 0; state.puzzleIndex = 0; state.puzzle = newPuzzle();
    state.plan = { road: K.plan.defaultPlan.road, park: K.plan.defaultPlan.park };
    state.reserve = { level: K.plan.reserveDefault, open: { income: false, expense: false } };
    state.consent = { selected: null };
    state.puzzleShown = false; state.scene = 0; state.scenesDone = false; state.settleSeen = null;
    state.design = { mode: null, flash: '' }; state.designCl = null; state.designDz = null;
    state.events = null; state.event = null;
    usePZ(K.puzzle);
    state.selectedId = null;
    state.briefing = { asked: {}, open: null, typed: null };
    state.found = {}; state.skipped = false; state.hintOn = false; state.justCompleted = false; state.seen = {};
    show(mode === 'trainee' ? 'evsel' : 'notice'); // 研修モードは、はじめに「できごとあり/なし」を選ぶ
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
    if (pcMode()) return; // PC: 地図は左列に見えたままなので、動かさない
    var wrap = document.querySelector('.map-wrap'), hd = document.querySelector('.header');
    if (!wrap) return;
    var top = wrap.getBoundingClientRect().top + window.pageYOffset - (hd ? hd.getBoundingClientRect().height : 0) - 8;
    window.scrollTo(0, Math.max(0, top));
  }
  // ---------- 語りの文章のタイプ表示(一文字ずつ出す) ----------
  // 文字は最初から全部置いておき(透明)、1 文字ずつ見えるようにする。枠の高さが途中で変わらず、読み上げには全文が伝わる。
  // 用語ヒント(host)は、全文が出てから見せる。表示の途中でタップすると、すぐに全文を出す。
  var TYPE_MS = 40, typeTimers = [];
  function stopTyping() { while (typeTimers.length) clearInterval(typeTimers.pop()); }
  function typingNow(el) { return !!(el && el._type && !el._type.done); }
  function typeIn(el, host) {
    if (!el || reduceMotion()) return null;
    var chars = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), list = [], n;
    while ((n = w.nextNode())) list.push(n);
    list.forEach(function (tn) {
      var f = document.createDocumentFragment();
      Array.prototype.forEach.call(tn.data, function (c) { var sp = document.createElement('span'); sp.className = 'tc'; sp.textContent = c; chars.push(sp); f.appendChild(sp); });
      tn.parentNode.replaceChild(f, tn);
    });
    if (!chars.length) return null;
    if (host) host.classList.add('hint-wait');
    var i = 0, job = { done: false };
    var timer = setInterval(function () { if (i < chars.length) chars[i++].classList.add('on'); else job.finish(); }, TYPE_MS);
    typeTimers.push(timer);
    job.finish = function () {
      if (job.done) return;
      job.done = true;
      clearInterval(timer);
      chars.forEach(function (c) { c.classList.add('on'); });
      if (host) host.classList.remove('hint-wait');
    };
    el._type = job;
    el.classList.add('typed');
    return job;
  }

  function renderDialog(host, cfg) {
    var lines = cfg.lines, idx = cfg.get();
    var more = idx < lines.length - 1;
    var dtext = h('span', { class: 'dialog-text' }, rich(lines[idx], host, { auto: true }));
    typeIn(dtext, host);
    function advance() {
      if (typingNow(dtext)) { dtext._type.finish(); return; } // 表示の途中なら、まず全文を出す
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
      dtext,
      more ? h('button', { class: 'dialog-more', type: 'button', onclick: function (e) { e.stopPropagation(); advance(); } }, T.dialogMore + ' ▼')
        : cfg.lastAction && !(cfg.hideLast && cfg.hideLast()) ? h('button', { class: 'dialog-more', type: 'button', id: 'dialog-map', onclick: function (e) { e.stopPropagation(); if (typingNow(dtext)) dtext._type.finish(); cfg.lastAction(); } }, cfg.lastLabel + ' ▼') : null);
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
    if (state.mode === 'owner') { state.step = 1; show('briefing'); } // 地権者モード: ステップ①の後半(説明会)へ
    else { state.step = 2; show('plan'); } // 研修モード: ステップ②は事業計画
  }

  // ---------- 説明会で疑問を聞く(地権者モード ステップ①の後半) ----------
  function askedCount() { return T.briefing.questions.filter(function (q) { return state.briefing.asked[q.id]; }).length; }
  function renderBriefing() {
    var B = T.briefing;
    var header = h('header', { class: 'header' },
      h('div', { class: 'topbar' },
        h('h1', { class: 'map-title' }, B.heading),
        h('button', { class: 'menu-btn', type: 'button', id: 'menu-btn', onclick: openMenu }, T.menu.button)),
      renderProgress());
    var list = h('ul', { class: 'bf-list', id: 'bf-list' });
    var body = h('main', { class: 'screen-body briefing-screen' },
      (function () { var t = h('span', { class: 'dialog-text' }, B.intro); typeIn(t); return h('div', { class: 'dialog bf-intro', id: 'bf-intro', onclick: function () { if (typingNow(t)) t._type.finish(); } }, t); })(),
      h('section', { class: 'genpo-card', id: 'bf-card' },
        h('h2', null, B.listHeading),
        h('p', { class: 'bf-count', id: 'bf-count', 'aria-live': 'polite' }),
        list),
      h('button', { class: 'btn next-btn', type: 'button', id: 'bf-next', onclick: function () { if (askedCount() >= 2) { state.step = 2; state.genpoIndex = 0; show('genpo'); } } }, B.next),
      h('p', { class: 'bf-need', id: 'bf-need', 'aria-live': 'polite' }),
      h('p', { class: 'map-note' }, B.note));
    return h('div', { class: 'game-screen' }, header, body);
  }
  function refreshBriefing(list, body) {
    var B = T.briefing, n = askedCount(), need = 2 - n;
    list = list || $('bf-list');
    if (!list) return;
    clear(list);
    B.questions.forEach(function (q) {
      var asked = !!state.briefing.asked[q.id], open = state.briefing.open === q.id;
      var li = h('li', { class: 'bf-item' + (asked ? ' asked' : '') + (open ? ' open' : ''), 'data-q': q.id },
        h('button', {
          class: 'bf-q', type: 'button', 'aria-expanded': open ? 'true' : 'false', 'data-q-btn': q.id,
          onclick: function () { state.briefing.open = open ? null : q.id; state.briefing.asked[q.id] = true; refreshBriefing(); },
        },
          h('span', { class: 'bf-check' + (asked ? ' on' : ''), 'aria-hidden': 'true' }, asked ? '✓' : ''),
          h('span', { class: 'bf-qtext' }, q.q),
          asked ? h('span', { class: 'bf-asked' }, B.asked) : null));
      if (open) {
        var host = hintHost();
        var at = h('p', { class: 'bf-a-text' }, rich(q.a, host));
        if (state.briefing.typed !== q.id) { typeIn(at, host); state.briefing.typed = q.id; } // 開いたときだけ一文字ずつ(ほかの操作で描き直しても、もう一度は流さない)
        li.appendChild(h('div', { class: 'bf-a', 'data-a': q.id, onclick: function (e) { if (typingNow(at) && !(e.target.closest && e.target.closest('.term'))) at._type.finish(); } },
          h('b', { class: 'bf-a-label' }, B.answerLabel),
          at,
          host));
      }
      list.appendChild(li);
    });
    var cnt = $('bf-count'); if (cnt) cnt.textContent = B.counter + ' ' + n + '/' + B.questions.length;
    var nb = $('bf-next'), nd = $('bf-need');
    if (nb) { nb.disabled = need > 0; nb.setAttribute('aria-disabled', need > 0 ? 'true' : 'false'); }
    if (nd) nd.textContent = need > 1 ? fmt(B.needMore, need) : need === 1 ? B.needOne : B.ready;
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

  // parcelId を渡すと、困りごとの説明の下に、その土地の情報も出す(土地をタップして見つけたとき)
  function openIssue(id, parcelId) {
    var it = T.issues.filter(function (x) { return x.id === id; })[0];
    var parcel = parcelId ? D.parcels.filter(function (x) { return x.id === parcelId; })[0] : null;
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
      parcel ? h('h3', { class: 'issue-parcel-title', id: 'issue-parcel' }, parcel.owner + 'さんの土地', isYou(parcel) ? h('span', { class: 'you-tag' }, T.panel.you) : null) : null,
      parcel ? parcelInfo(parcel) : null,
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
        h('div', { class: 'piece pub', id: 'piece-pub', 'aria-hidden': 'true', style: '--pub-w:' + (row.pubT / 10) + '%;left:' + (row.remT / 10) + '%;width:var(--pub-w)' }, '公'),
        h('div', { class: 'piece res', id: 'piece-res', 'aria-hidden': 'true', style: '--res-w:' + (row.resT / 10) + '%;left:' + ((row.remT + row.pubT) / 10) + '%;width:var(--res-w)' }, '保')),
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
  // 欠片の幅は帯(整理前の土地)に対する割合で決まるので、枠の大きさとは合わない。
  // 枠へ動かすときは、位置だけでなく幅も枠に合わせる(枠からはみ出したり、足りなかったりしないように)
  function pieceBaseWidth(k) { return k === 'pub' ? 'var(--pub-w)' : 'var(--res-w)'; }
  function movePieces(animate) {
    ['pub', 'res'].forEach(function (k) {
      var pc = $('piece-' + k), slot = $('slot-' + k);
      if (!pc || !slot) return;
      pc.style.transition = 'none'; pc.style.transform = 'none'; pc.style.width = pieceBaseWidth(k);
      var a = pc.getBoundingClientRect(), b = slot.getBoundingClientRect();
      var tf = 'translate(' + (b.left - a.left) + 'px,' + (b.top + (b.height - a.height) / 2 - a.top) + 'px)';
      var w = b.width + 'px';
      if (animate) { reflow(pc); pc.style.transition = ''; pc.style.transform = tf; pc.style.width = w; }
      else { pc.style.transform = tf; pc.style.width = w; reflow(pc); pc.style.transition = ''; }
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
    ['pub', 'res'].forEach(function (k) { var pc = $('piece-' + k); if (pc) { pc.style.transform = ''; pc.style.width = pieceBaseWidth(k); } });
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
  // 盤・トレイの大きさ。地権者モードは 4 ピース(トレイ 1 段)、研修モードの「自分で設計する」は 8 ピース(トレイ 2 段)
  var TRAY_SCALE = 0.58, SLOT_W = 84, SLOT_X0 = 12, SLOT_PER_ROW = 4;
  var G = {};
  function pzGeo() {
    G.BR = PZ.x0 + PZ.cols * PZ.cell; G.BB = PZ.y0 + PZ.rows * PZ.cell;
    G.TRAY_TOP = G.BB + 14; G.SLOT_TOP = G.TRAY_TOP + 26;
    G.ROW_H = SLOT_W + 50; G.NROWS = Math.ceil(PZ.pieces.length / SLOT_PER_ROW);
    G.H = G.SLOT_TOP + (G.NROWS - 1) * G.ROW_H + SLOT_W + 62;
    G.W = 360; G.X0V = 0; G.SW = SLOT_W; G.TX0 = SLOT_X0; G.PER = SLOT_PER_ROW; G.side = false;
    if (pcMode()) { // PC: 置き場(トレイ)を盤の右に置く(盤を縦に長くしないため。盤を大きく見せられる)
      G.side = true; G.SW = 76; G.ROW_H = G.SW + 50; // 置き場の枠は少し小さく(いちばん大きいピースも入る)
      G.TX0 = G.BR + 16; G.TRAY_TOP = PZ.y0 - 4; G.SLOT_TOP = G.TRAY_TOP + 26;
      G.X0V = PZ.x0 - 10; // 盤の左の余白を詰める(見える範囲の左端)
      // 置き場の列数: ふつうは 3 段まで。ピースが多く、画面が横に狭いときは 4 段にして横幅を詰める(盤が大きく見えるほうを選ぶ)
      var n = PZ.pieces.length, best = -1;
      [Math.max(2, Math.ceil(n / 3)), Math.max(2, Math.ceil(n / 4))].forEach(function (per) {
        var rows = Math.ceil(n / per), hh = Math.max(G.BB + PZ.y0, G.SLOT_TOP + (rows - 1) * G.ROW_H + G.SW + 46), ww = G.TX0 + per * G.SW + 4 - G.X0V;
        var lw = (Math.min(window.innerWidth, 1440) - 72) * 0.62 - 2, av = window.innerHeight - 65 - 26; // 左列の幅・高さの見積もり(pcFitBoard と同じ考え方)
        var sc = Math.max(Math.min(lw / ww, (av - PC_CTRL_H) / hh), Math.min(lw / ww, av / hh, 1.1));
        if (sc > best + 0.02) { best = sc; G.PER = per; G.NROWS = rows; G.H = hh; G.W = ww; }
      });
    }
  }
  function slotXY(i) { return { x: G.TX0 + (i % G.PER) * G.SW, y: G.SLOT_TOP + Math.floor(i / G.PER) * G.ROW_H }; }
  function usePZ(o) { PZ = o; pzGeo(); }
  function PX() { return PZ.adv ? T.designPz : T.puzzle; } // いまのパズルの文言
  pzGeo();
  var PZ_LIFT_PX = 44; // 指で隠れないよう、ドラッグ中のピースを指の上に出す量(画面上の px)

  function pzMsgText(tpl, o) {
    o = o || {};
    return tpl.replace('{n}', Object.keys(state.puzzle.placed).length).replace('{name}', o.name || '').replace('{u}', o.u === undefined ? '' : o.u.toFixed(1))
      .replace('{why}', o.why || '').replace('{tags}', o.tags || '').replace('{close}', o.close || '')
      .replace('{all}', PZ.pieces.length).replace('{area}', o.area === undefined ? '' : o.area).replace('{wish}', o.wish || '').replace('{s}', o.s || '')
      .replace('{a}', o.a === undefined ? '' : o.a).replace('{b}', o.b === undefined ? '' : o.b);
  }
  function pzDims(p) { // 研修モード(自分で設計する)で置いたピースは、置いた場所で決まる大きさ(2 段階・Sprint 14)
    var q = PZ.adv && state.puzzle.placed[p.id];
    return q ? [q.w, q.h] : state.puzzle.rot[p.id] ? [p.h, p.w] : [p.w, p.h];
  }
  function pzBaseDims(p) { return state.puzzle.rot[p.id] ? [p.h, p.w] : [p.w, p.h]; }
  // ---- Sprint 14: 置き場所の面積・1㎡あたりの価値・希望・保留地の処分金 ----
  function pzSigned(n) { return (n > 0 ? '+' : n < 0 ? '−' : '±') + yenNum(Math.abs(n)) + T.reserve.yen; }
  function pzSpotVals(p, q) {
    var u = PZ.unitAt(q.c, q.r, q.w, q.h), o = { u: u };
    if (p.reserve) { var one = {}; one[p.id] = q; o.s = pzSigned(PZ.evaluate(one).saleDelta); }
    else { o.area = PZ.areaAt(p.id, q.c, q.r, q.w, q.h); o.wish = pzWishWord(p, q); }
    return o;
  }
  // 希望の状態の言葉: かなう(★) / かなわない / この計画の盤に希望の場所がない(±0)
  function pzWishWord(p, q) { return PZ.wishOf(p.id).met(q) ? T.design.wishMet : PZ.wishOk[p.id] ? T.design.wishNo : T.design.wishNone; }
  function pzWishMark(p, q) { var D4 = T.design; return PZ.wishOf(p.id).met(q) ? D4.wishShort[PZ.wishOf(p.id).kind] : PZ.wishOk[p.id] ? D4.wishNo : D4.wishNone; }
  // ---- 修正 1 回目(Critical 2): 置いている最中の見込み。まだ置いていないピースは、おまかせの場所として計算 ----
  function pzProj(over) {
    var pl = state.plan, lv = state.reserve.level, merged = PZ.autoPlace();
    Object.keys(state.puzzle.placed).forEach(function (k) { merged[k] = state.puzzle.placed[k]; });
    if (over) merged[over.pid] = over.spot;
    var dz = PZ.evaluate(merged);
    return { dz: dz, c: PL.consent(pl.road, pl.park, lv, null, curEv(), dz), o: PL.outlook(pl.road, pl.park, lv, null, curEv(), dz) };
  }
  // 修正 2 回目(Major 1): ドラッグ中の見込みを、ピース(指)の近くに 2 行で出す。盤の下の文は画面の外に出ることがあるため。
  // ピースの上に場所があれば上、盤の上のほうではピース(タッチのときは指)の下に出し、指を離せば消える(ゴーストと同じ層)
  function pzDragLabel(g, lines, top, bottom, py, touch) {
    var k = pzK(), lh = 20 * k, w = 300, hgt = lines.length * lh + 12, x = 30;
    var y = top - hgt - 6;
    if (y < 2) y = Math.max(bottom, touch ? py + 18 * k : bottom) + 6; // 上に入らないときは下へ(タッチは指の下)
    g.appendChild(s('rect', { class: 'pz-banner-bg ok pz-drag-label', x: x, y: y, width: w, height: hgt, rx: 10 }));
    lines.forEach(function (t, i) { g.appendChild(s('text', { class: 'pz-banner-text pz-drag-text', x: x + w / 2, y: y + 6 + lh * (i + 0.5) }, t)); });
  }
  function pzScoreBar(score, agree) { // 納得度の棒(縦線 = 賛成ライン 50)と、数字・賛否の文字
    var D4 = T.design;
    return h('div', { class: 'pz-st-score' + (agree ? '' : ' no') },
      h('span', { class: 'pz-bar', 'aria-hidden': 'true' }, h('span', { class: 'pz-bar-fill', style: 'width:' + score + '%' }), h('span', { class: 'pz-bar-line' })),
      h('span', { class: 'pz-st-num' }, D4.scoreFmt.replace('{n}', score) + ' ' + (agree ? D4.agree : D4.oppose)));
  }
  function pzAdvStatus(box) {
    var st = state.puzzle, P = PX(), D4 = T.design, pr = pzProj(), all = Object.keys(st.placed).length === PZ.pieces.length;
    box.appendChild(h('h3', null, P.statusHeading));
    box.appendChild(h('p', { class: 'pz-proj' + (pr.o.success ? ' ok' : ' ng'), id: 'pz-proj' }, (all ? D4.projDone : D4.projLabel) + ' ',
      h('b', null, D4.projFmt.replace('{n}', pr.c.agreeCount).replace('{b}', signedMoney(pr.o.balance))), ' ' + (pr.o.success ? '◎' + D4.projOk : '✕' + D4.projNg)));
    if (!all) box.appendChild(h('p', { class: 'res-small', id: 'pz-proj-note' }, D4.projNote));
    var ul = h('ul', { class: 'pz-status adv', id: 'pz-status' });
    PZ.pieces.forEach(function (p) {
      var q = st.placed[p.id], cl2 = q && !p.reserve ? PZ.closeness(p, q.c, q.r, q.w, q.h).level : -1;
      var li = h('li', { 'data-pid': p.id, class: (q ? 'done' : '') + (cl2 >= 0 ? ' lv' + cl2 : ''), 'data-close': cl2 >= 0 ? cl2 : null },
        h('span', { class: 'pz-st-mark', 'aria-hidden': 'true' }, q ? '✓' : '○'),
        h('span', { class: 'pz-st-name' }, p.owner + ' ' + (p.reserve ? p.area + '㎡' : q ? PZ.areaAt(p.id, q.c, q.r, q.w, q.h) + '㎡' : D4.fromFmt.replace('{a}', p.before))),
        h('span', { class: 'pz-st-state' }, q ? pzAdvState(p, q, cl2) : P.statusNot + (p.reserve ? '' : ' ' + D4.wishShort[PZ.wishOf(p.id).kind])));
      if (!p.reserve) { var pe = pr.c.people[PZ.owners.indexOf(p)]; li.appendChild(pzScoreBar(pe.score, pe.agree)); }
      ul.appendChild(li);
    });
    box.appendChild(ul);
    box.appendChild(h('p', { class: 'res-small' }, D4.lineNote));
    box.appendChild(h('p', { class: 'pz-sale', id: 'pz-sale' }, D4.saleFmt.replace('{s}', pzSigned(pzSaleTotal()))));
  }
  function pzAreaText(p, q) {
    if (p.reserve || !q) return p.area + '㎡';
    return PZ.areaAt(p.id, q.c, q.r, q.w, q.h) + '㎡' + (PZ.wishOf(p.id).met(q) ? '★' : '');
  }
  function pzSaleTotal() { // 置いた保留地の処分金の増減(おまかせとの差)
    var az = PL.autoDz(state.plan.road, state.plan.park, state.reserve.level);
    return PZ.evaluate(state.puzzle.placed).saleDelta - az.saleDelta;
  }
  function pzK() { var svg = $('pz-svg'); return (svg && parseFloat(svg.style.getPropertyValue('--k'))) || 1.1; }
  function stopPuzzle() {
    clearList(pz.timers);
    if (pz.bannerTimer) { clearTimeout(pz.bannerTimer); pz.bannerTimer = null; }
    pz.drag = null;
  }

  function renderPuzzle() {
    if (pcMode()) state.puzzleShown = true; // PC: 盤は最初から左列に見せる(セリフは右列で読める)ので「パズルをはじめる」は出さない
    var P = PX(), last = P.intro.length - 1;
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
    pzGeo(); // スマホ / PC で置き場の位置が違う(PC は盤の右)
    var P = PX(), c0 = PZ.x0, r0 = PZ.y0, C = PZ.cell;
    var svg = s('svg', { class: 'map-svg pz-svg', id: 'pz-svg', viewBox: G.X0V + ' 0 ' + G.W + ' ' + G.H, role: 'group', 'aria-label': P.mapLabel });
    svg.appendChild(s('defs', null,
      s('pattern', { id: 'pz-res-pat', width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
        s('rect', { width: 8, height: 8, fill: '#e5d6f3' }), s('line', { x1: 0, y1: 0, x2: 0, y2: 8, stroke: '#7b3fa0', 'stroke-width': 2.5 }))));
    svg.appendChild(s('rect', { x: G.X0V, y: 0, width: G.W, height: G.H, fill: '#faf8f0' }));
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
    if (PZ.adv) pzAdvBoard(board, cellRect); else {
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
    }
    board.appendChild(s('rect', { class: 'pz-frame', x: c0, y: r0, width: PZ.cols * C, height: PZ.rows * C }));

    // トレイ(置く土地の置き場)
    svg.appendChild(s('text', { class: 'pz-tray-caption', x: G.TX0, y: G.TRAY_TOP + 14 }, P.trayCaption));
    PZ.pieces.forEach(function (p, i) {
      var sp = slotXY(i), x = sp.x;
      svg.appendChild(s('g', { class: 'pz-slot' + (p.you ? ' you' : ''), id: 'pz-slot-' + p.id },
        s('rect', { class: 'pz-slot-box', x: x + 2, y: sp.y, width: G.SW - 4, height: G.SW, rx: 8 }),
        s('text', { class: 'pz-slot-name', x: x + G.SW / 2, y: sp.y + G.SW + 18 }, (p.you ? P.youMark : '') + p.owner),
        s('text', { class: 'pz-slot-area', x: x + G.SW / 2, y: sp.y + G.SW + 40 }, PZ.adv && !p.reserve ? T.design.wishShort[PZ.wishOf(p.id).kind] : p.area + '㎡')));
    });

    if (PZ.adv) svg.appendChild(s('g', { id: 'pz-links' })); // 元の土地の中心 → 置いた場所の線
    svg.appendChild(s('g', { id: 'pz-home-labels' })); // 元の土地の名札(ピースの下に置く)
    // 置くピース(生成だけ。位置は initPuzzleView)
    var layer = s('g', { id: 'pz-pieces' });
    PZ.pieces.forEach(function (p) {
      function key(e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pzSelect(p.id); pzRotate(p.id); } }
      layer.appendChild(s('g', {
        class: 'pz-piece' + (p.you ? ' you' : '') + (p.reserve ? ' res' : PZ.adv ? ' c' + p.n : ''), 'data-pid': p.id, tabindex: 0, role: 'button',
        'aria-label': p.owner + (p.reserve ? '' : 'さん') + 'のピース(' + p.area + '㎡)。ドラッグして置く。Enterで回転', onkeydown: key,
      },
        s('rect', { class: 'pz-hit' }),
        s('rect', { class: 'pz-shape', rx: 3 }),
        s('text', { class: 'pz-name' }, (p.you ? P.youMark : '') + p.owner),
        s('text', { class: 'pz-area' }, p.area + '㎡'),
        PZ.adv ? s('g', { class: 'pz-badge', 'data-badge': p.id }, s('circle', { class: 'pz-badge-bg' }), s('text', { class: 'pz-badge-t' })) : null));
    });
    svg.appendChild(layer);
    // 元の土地の位置(薄い輪郭)。ピースの上に重ねるが、タッチは通す
    var homes = s('g', { id: 'pz-homes' });
    PZ.pieces.forEach(function (p) {
      if (p.reserve) return; // 保留地には元の土地がない
      homes.appendChild(s('polygon', { class: 'pz-home' + (p.you ? ' you' : '') + (PZ.adv ? ' c' + p.n : ''), 'data-home': p.id, points: p.outline.map(function (q) { return q.join(','); }).join(' ') }));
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
      if (p.reserve) return;
      var hw = 36 * k, hh = 11 * k, x = p.labelPt[0], y = p.labelPt[1];
      var hidden = covers.some(function (b) { return x + hw > b[0] && x - hw < b[0] + b[2] && y + hh > b[1] && y - hh < b[1] + b[3]; });
      if (hidden) return;
      homes.appendChild(s('text', { class: 'pz-home-label' + (p.you ? ' you' : '') + (PZ.adv ? ' c' + p.n : ''), x: p.labelPt[0], y: p.labelPt[1] }, PX().homeLabel.replace('{name}', p.owner)));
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
      pzSetMsg(pzMsgText(n === PZ.pieces.length ? PX().msgAllPlaced : PX().msgStart)); // 4/4 のときは「ピースを置いてください」と言わない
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
    var d = (o && o.dm) || pzDims(p), placed = st.placed[p.id], C = PZ.cell, k = pzK();
    var full = !!(o || placed), sc = full ? 1 : TRAY_SCALE;
    var W = d[0] * C * sc, H = d[1] * C * sc, x, y;
    if (o) { x = o.x; y = o.y; }
    else if (placed) { x = PZ.x0 + placed.c * C; y = PZ.y0 + placed.r * C; }
    else {
      var sp = slotXY(PZ.pieces.indexOf(p));
      x = sp.x + G.SW / 2 - W / 2; y = sp.y + G.SW / 2 - H / 2;
    }
    var shape = el.querySelector('.pz-shape'), hit = el.querySelector('.pz-hit');
    shape.setAttribute('width', W); shape.setAttribute('height', H);
    if (full) { hit.setAttribute('x', 0); hit.setAttribute('y', 0); hit.setAttribute('width', W); hit.setAttribute('height', H); }
    else { hit.setAttribute('x', (W - G.SW) / 2); hit.setAttribute('y', (H - G.SW) / 2); hit.setAttribute('width', G.SW); hit.setAttribute('height', G.SW); }
    var nm = el.querySelector('.pz-name'), ar = el.querySelector('.pz-area');
    nm.style.display = ar.style.display = full ? '' : 'none';
    nm.setAttribute('x', W / 2); nm.setAttribute('y', H / 2 - 9 * k);
    ar.setAttribute('x', W / 2); ar.setAttribute('y', H / 2 + 10 * k);
    if (PZ.adv) ar.textContent = pzAreaText(p, o ? o.spot : placed); // 置き場所の面積(良い場所ほど小さい)と、希望がかなったしるし ★
    el.style.transform = 'translate(' + x + 'px,' + y + 'px)';
    el.classList.toggle('selected', st.selected === p.id);
    el.classList.toggle('placed', !!placed);
    var slot = $('pz-slot-' + p.id);
    if (slot) slot.classList.toggle('done', !!placed);
    if (PZ.adv) { // 置いたピースに、元の位置からの近さの印(◎ 近い / △ やや遠い / ✕ 遠い)をつける
      var lvl = placed && !o && !p.reserve ? PZ.closeness(p, placed.c, placed.r, placed.w, placed.h).level : -1, bd = el.querySelector('.pz-badge');
      [0, 1, 2].forEach(function (n) { el.classList.toggle('cl' + n, n === lvl); });
      if (bd) {
        bd.style.display = lvl < 0 ? 'none' : '';
        if (lvl >= 0) {
          bd.setAttribute('class', 'pz-badge lv' + lvl);
          var bc = bd.querySelector('circle'), bt = bd.querySelector('text'), bx = W - 11 * k, by = 11 * k;
          bc.setAttribute('cx', bx); bc.setAttribute('cy', by); bc.setAttribute('r', 10 * k);
          bt.setAttribute('x', bx); bt.setAttribute('y', by); bt.textContent = T.design.review.marks[lvl];
        }
      }
    }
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
    pz.bannerTimer = setTimeout(function () { var b = $('pz-banner'); if (b) clear(b); pz.bannerTimer = null; }, 1600);
  }
  function pzReason(reason) {
    var P = PX();
    if (reason === 'far') return { msg: P.msgFar, banner: P.bannerFar }; // 照応の原則(Sprint 14)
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
    var p = PZ.pieceById[d.pid], dm = PZ.adv ? pzBaseDims(p) : pzDims(p), C = PZ.cell, pt = pzPoint(e);
    var W = dm[0] * C, H = dm[1] * C;
    var cy = pt.y - (d.touch ? H / 2 + PZ_LIFT_PX * pzK() : 0); // タッチのときは指の少し上にピースを出す
    var x = pt.x - W / 2, y = cy - H / 2;
    // どのマスに揃うか(ピースの中心がトレイ側にあれば「トレイにもどす」)
    d.target = null;
    var gh = $('pz-ghost');
    clear(gh);
    if (y + H / 2 > G.BB + 4 || (G.side && x + W / 2 > G.BR + 4)) { pzLayout(p, { x: x, y: y, dm: dm }); d.target = { tray: true }; return; } // PC は置き場が盤の右
    if (x + W <= PZ.x0 || x >= G.BR || y + H <= PZ.y0 || y >= G.BB) { pzLayout(p, { x: x, y: y, dm: dm }); return; }
    var c = Math.round((x - PZ.x0) / C), r = Math.round((y - PZ.y0) / C);
    if (PZ.adv) { // 置く場所で、ピースの大きさ(2 段階)が変わる。指の位置を中心に描き直す
      dm = PZ.dimsAt(d.pid, c, r, state.puzzle.rot[d.pid] || 0);
      x = pt.x - dm[0] * C / 2; y = cy - dm[1] * C / 2;
    }
    var res = PZ.check(pzOthers(d.pid), d.pid, c, r, dm[0], dm[1]);
    d.target = { c: c, r: r, w: dm[0], h: dm[1], res: res };
    pzLayout(p, { x: x, y: y, dm: dm, spot: res.ok ? d.target : null });
    if (PZ.adv && res.ok) { // ここなら ○○㎡・江口 48→51(修正 1 回目 Critical 2)。マスが変わったときだけ計算し直す
      var tk = c + ',' + r + ',' + dm[0] + 'x' + dm[1];
      if (d.lastKey !== tk) {
        d.lastKey = tk;
        var v = pzSpotVals(p, d.target), a = pzProj(), b = pzProj({ pid: d.pid, spot: { c: c, r: r, w: dm[0], h: dm[1] } });
        if (p.reserve) { v.a = signedMoney(a.o.balance); v.b = signedMoney(b.o.balance); }
        else { var ix = PZ.owners.indexOf(p); v.name = p.owner; v.a = a.c.people[ix].score; v.b = b.c.people[ix].score; }
        d.lines = [pzMsgText(p.reserve ? PX().dragResL1 : PX().dragL1, v), pzMsgText(p.reserve ? PX().dragResL2 : PX().dragL2, v)];
        pzSetMsg(d.lines.join(' '));
      }
    } else { d.lastKey = null; d.lines = null; }
    gh.appendChild(s('rect', { class: 'pz-ghost ' + (res.ok ? 'ok' : 'ng'), x: PZ.x0 + c * C, y: PZ.y0 + r * C, width: dm[0] * C, height: dm[1] * C, rx: 3 }));
    if (PZ.adv && res.ok && d.lines) pzDragLabel(gh, d.lines, y, y + dm[1] * C, pt.y, d.touch);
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
    var P = PX(), p = PZ.pieceById[d.pid], st = state.puzzle, t = d.target;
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
    var st = state.puzzle, P = PX();
    st.placed[p.id] = { c: c, r: r, w: w, h: h };
    st.selected = null;
    st.hint = null; clear($('pz-hintlayer'));
    PZ.pieces.forEach(function (q) { pzLayout(q); });
    pzRefresh();
    var n = Object.keys(st.placed).length;
    var f = PZ.features(c, r, w, h);
    var cw = PZ.adv && !p.reserve ? PZ.closeness(p, c, r, w, h).level : -1, sv = PZ.adv ? pzSpotVals(p, st.placed[p.id]) : {};
    sv.name = p.owner; sv.close = cw < 0 ? '' : closeName(cw);
    pzSetMsg(pzMsgText(PZ.adv && p.reserve ? P.msgPlacedRes : P.msgPlaced, sv));
    if (st.stuck) { /* 詰みの案内を pzRefresh が出している */ }
    else if (n === PZ.pieces.length) pzBanner([P.resultHeading], 'ok');
    else if (p.you) pzBanner([P.bannerPlaced, P.bannerUnit.replace('{u}', f.unitPrice.toFixed(1))], 'ok');
    else if (PZ.adv && p.reserve) pzBanner([P.bannerRes.replace('{u}', sv.u.toFixed(1))], 'ok');
    else if (PZ.adv) pzBanner([P.bannerClose.replace('{name}', p.owner).replace('{close}', closeWord(cw)) + '・' + sv.area + '㎡'], cw === 2 ? 'ng' : 'ok');
    else pzBanner([p.owner + 'さん: ' + P.bannerPlaced], 'ok');
  }
  function pzTapPlace(pt) { // ピースを選んでから、置きたい場所をタップして置く
    var st = state.puzzle, p = PZ.pieceById[st.selected];
    if (!p) return;
    var dm = PZ.adv ? pzBaseDims(p) : pzDims(p), C = PZ.cell;
    if (pt.x < PZ.x0 || pt.x > G.BR || pt.y < PZ.y0 || pt.y > G.BB) return;
    var c = Math.round((pt.x - dm[0] * C / 2 - PZ.x0) / C), r = Math.round((pt.y - dm[1] * C / 2 - PZ.y0) / C);
    if (PZ.adv) dm = PZ.dimsAt(p.id, c, r, st.rot[p.id] || 0); // 置く場所で大きさが変わる
    var res = PZ.check(pzOthers(p.id), p.id, c, r, dm[0], dm[1]);
    if (res.ok) pzPlace(p, c, r, dm[0], dm[1]);
    else { var rs = pzReason(res.reason); pzSetMsg(rs.msg, true); pzBanner([rs.banner], 'ng'); }
  }

  function pzSelect(pid) {
    state.puzzle.selected = pid;
    PZ.pieces.forEach(function (q) { var el = document.querySelector('.pz-piece[data-pid="' + q.id + '"]'); if (el) el.classList.toggle('selected', q.id === pid); });
  }
  function pzRotate(pid) {
    var st = state.puzzle, p = PZ.pieceById[pid], P = PX();
    var old = pzDims(p), placed = st.placed[pid];
    st.rot[pid] = st.rot[pid] ? 0 : 1;
    var nd = PZ.adv ? pzBaseDims(p) : pzDims(p);
    if (placed) {
      // 中心がずれないように回す。置けなければ左上をそろえて試す。どちらもだめなら回さない
      var tries = [[placed.c + Math.round((old[0] - nd[0]) / 2), placed.r + Math.round((old[1] - nd[1]) / 2)], [placed.c, placed.r]];
      var ok = null, res = null;
      tries.forEach(function (q) {
        if (ok) return;
        var qd = PZ.adv ? PZ.dimsAt(pid, q[0], q[1], st.rot[pid]) : nd; // 研修モードは、回した先の場所で大きさが決まる
        res = PZ.check(pzOthers(pid), pid, q[0], q[1], qd[0], qd[1]);
        if (res.ok) { ok = q; nd = qd; }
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
    if (!st.selected) { pzSetMsg(PX().msgRotateNone, true); return; }
    pzRotate(st.selected);
  }
  function pzHintButton() {
    var st = state.puzzle, P = PX();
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
    var why = PZ.adv ? '' : P.hintWhy.replace('{tags}', tags).replace('{u}', hn.unitPrice.toFixed(1));
    pzSetMsg(pzMsgText(PZ.adv && p.reserve ? P.hintMsgRes : P.hintMsg, { name: p.owner, why: why, close: PZ.adv ? closeName(hn.level) : '' }));
  }
  function pzDrawHint() {
    var g = $('pz-hintlayer'), st = state.puzzle;
    if (!g) return;
    clear(g);
    if (!st.hint) return;
    var hn = st.hint, C = PZ.cell, k = pzK();
    g.appendChild(s('rect', { class: 'pz-hint', x: PZ.x0 + hn.c * C, y: PZ.y0 + hn.r * C, width: hn.w * C, height: hn.h * C, rx: 3 }));
    g.appendChild(s('text', { class: 'pz-hint-text', x: PZ.x0 + (hn.c + hn.w / 2) * C, y: PZ.y0 + (hn.r + hn.h / 2) * C + 5 * k }, PX().hintBadge));
  }
  function pzReset() {
    var P = PX();
    state.puzzle = newPuzzle();
    clear($('pz-hintlayer')); clear($('pz-banner')); clear($('pz-ghost'));
    PZ.pieces.forEach(function (p) { pzLayout(p); });
    pzRefresh();
    pzSetMsg(P.msgReset);
  }

  // 研修モードの状況の一覧(Sprint 14): 地権者は近さと希望、保留地は 1㎡あたりの価値と処分金の増減
  function pzAdvState(p, q, cl2) {
    var v = pzSpotVals(p, q);
    if (p.reserve) return v.u.toFixed(1) + '万円/㎡ ' + v.s;
    return closeWord(cl2) + ' ' + pzWishMark(p, q) + ' ' + v.u.toFixed(0) + '万円/㎡';
  }
  // 置けた数・自分の価値・結果の表示を、いまの状態に合わせて作り直す
  function pzRefresh() {
    var st = state.puzzle, P = PX();
    var v = $('pz-value');
    if (!PZ.adv) {
    var you = PZ.pieceById[PZ.playerId];
    clear(v);
    v.appendChild(h('h3', null, P.valueHeading));
    var yp = st.placed[you.id];
    if (yp) {
      var f = PZ.features(yp.c, yp.r, yp.w, yp.h);
      v.appendChild(h('p', { class: 'pz-value-main', id: 'pz-value-main' }, P.valueLabel + ' ', h('b', null, f.unitPrice.toFixed(1) + P.valueUnit)));
      v.appendChild(h('p', { class: 'pz-value-tags', id: 'pz-value-tags' }, f.tags.map(function (t) { return P.tags[t]; }).join(P.tagJoin)));
    } else v.appendChild(h('p', { id: 'pz-value-none' }, P.valueNone));
    v.appendChild(h('p', { class: 'pz-value-note' }, P.valueNote));
    }
    if (PZ.adv) pzAdvSync();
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
    if (PZ.adv) pzAdvStatus(box); else {
    var ul = h('ul', { class: 'pz-status', id: 'pz-status' });
    PZ.pieces.forEach(function (p) {
      var q = st.placed[p.id], f2 = q ? PZ.features(q.c, q.r, q.w, q.h) : null;
      var cl2 = q && PZ.adv && !p.reserve ? PZ.closeness(p, q.c, q.r, q.w, q.h).level : -1;
      ul.appendChild(h('li', { 'data-pid': p.id, class: (q ? 'done' : '') + (cl2 >= 0 ? ' lv' + cl2 : ''), 'data-close': cl2 >= 0 ? cl2 : null },
        h('span', { class: 'pz-st-mark', 'aria-hidden': 'true' }, q ? '✓' : '○'),
        h('span', { class: 'pz-st-name' }, p.owner + (p.you ? '(' + P.statusYou + ')' : '') + ' ' + (PZ.adv && q && !p.reserve ? PZ.areaAt(p.id, q.c, q.r, q.w, q.h) : p.area) + '㎡'),
        h('span', { class: 'pz-st-state' }, q ? (PZ.adv ? pzAdvState(p, q, cl2) : P.statusPlaced + ' ' + f2.unitPrice.toFixed(1) + '万円/㎡') : P.statusNot + (PZ.adv && !p.reserve ? ' ' + T.design.wishShort[PZ.wishOf(p.id).kind] : ''))));
    });
    box.appendChild(h('h3', null, P.statusHeading));
    box.appendChild(ul);
    }
    // 4 つ置けたときの結果(照応の原則の一言説明つき)
    var res = $('pz-result');
    var wasDone = res.getAttribute('data-done') === '1';
    clear(res);
    var done = Object.keys(st.placed).length === PZ.pieces.length;
    res.setAttribute('data-done', done ? '1' : '0');
    if (done && PZ.adv) pzAdvResult(res, wasDone);
    else if (done) {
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
    var P = PX(), me = PZ.pieceById[PZ.playerId], q = state.puzzle.placed[me.id];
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
    if (PZ.adv) { kanchiNext(); return; }
    if (state.scenesDone) { state.step = 5; show('seisan'); }
    else { state.scene = 0; state.step = 4; show('kouji'); }
  }

  // ---------- 換地設計「自分で設計する」の盤・近さ(ステップ④・研修モード) ----------
  function closeName(lv) { return T.design.review.close[lv]; }
  function closeWord(lv) { return T.design.review.marks[lv] + T.design.review.close[lv]; }
  // 盤: 道(横 3 本・縦 1 本)と公園。道の幅が 6m 以上のところは「広い道路」の色
  function pzAdvBoard(board, cellRect) {
    var c0 = PZ.x0, r0 = PZ.y0, C = PZ.cell, DP = T.designPz, i;
    var edges = [-1].concat(PZ.hRows).concat([PZ.rows]);
    for (i = 0; i < edges.length - 1; i++) { // 縦の道(横の道の間の区間)
      board.appendChild(cellRect(PZ.vCol, edges[i] + 1, 1, edges[i + 1] - edges[i] - 1, { class: 'pz-road' + (PZ.widths.v >= 6 ? ' wide' : '') }));
    }
    PZ.hRows.forEach(function (row, k) {
      board.appendChild(cellRect(0, row, PZ.cols, 1, { class: 'pz-road' + (PZ.widths.h[k] >= 6 ? ' wide' : '') }));
      board.appendChild(cellRect(PZ.vCol, row, 1, 1, { class: 'pz-road' + (PZ.ch(PZ.vCol, row) === 'W' ? ' wide' : '') }));
      var m = PZ.widths.h[k];
      board.appendChild(s('text', { class: 'road-label', x: c0 + 3 * C, y: r0 + (row + 0.5) * C }, (m >= 6 ? DP.roadWideFmt : DP.roadFmt).replace('{n}', m)));
    });
    [2, 10].forEach(function (row) {
      var cx = c0 + (PZ.vCol + 0.5) * C, cy = r0 + (row + 0.5) * C;
      board.appendChild(s('text', { class: 'road-label', x: cx, y: cy, transform: 'rotate(-90 ' + cx + ' ' + cy + ')' }, DP.roadFmt.replace('{n}', PZ.widths.v)));
    });
    var pr = r0 + 13 * C, pw = PZ.parkCols * C;
    board.appendChild(s('rect', { class: 'pz-park', x: c0, y: pr, width: pw, height: 4 * C }));
    board.appendChild(s('text', { class: 'pz-zone-emoji', x: c0 + pw / 2, y: pr + 2 * C - 8 }, '🌳'));
    board.appendChild(s('text', { class: 'pz-zone-label', x: c0 + pw / 2, y: pr + 2 * C + 12 }, DP.park));
  }
  // 置くたびに、元の土地の中心から置いた場所への線を引き、「結果を見る」の押せる・押せないを合わせる
  function pzAdvSync() {
    var g = $('pz-links'), st = state.puzzle, C = PZ.cell;
    if (g) {
      clear(g);
      PZ.pieces.forEach(function (p) {
        var q = st.placed[p.id];
        if (!q || p.reserve) return;
        var lv = PZ.closeness(p, q.c, q.r, q.w, q.h).level;
        g.appendChild(s('line', { class: 'pz-link lv' + lv, stroke: KC_COLORS[p.n - 1].s, x1: PZ.x0 + p.home[0] * C, y1: PZ.y0 + p.home[1] * C, x2: PZ.x0 + (q.c + q.w / 2) * C, y2: PZ.y0 + (q.r + q.h / 2) * C }));
      });
    }
    var left = PZ.pieces.length - Object.keys(st.placed).length, nb = $('kanchi-next'), nn = $('kanchi-next-note');
    if (nb) nb.disabled = left > 0;
    if (nn) nn.textContent = left > 0 ? fmt(T.design.nextWait, left) : T.kanchi.nextNote;
  }
  // 8 つ置けたときの結果: 地権者ごとの近さと納得度(おまかせ → いま)、賛成人数
  function pzAdvResult(res, wasDone) {
    var DR = T.design, pl = state.plan, lv = state.reserve.level, st = state.puzzle;
    var dz = PZ.evaluate(st.placed), c0 = PL.consent(pl.road, pl.park, lv, null, curEv(), 'auto'), c1 = PL.consent(pl.road, pl.park, lv, null, curEv(), dz);
    var tb = h('tbody', null);
    PZ.owners.forEach(function (p, i) {
      var a = c0.people[i], b = c1.people[i], l = dz.cl[p.id], w = dz.wish[p.id];
      tb.appendChild(h('tr', { 'data-pid': p.id, 'data-close': l, 'data-wish': w ? '1' : '0', class: 'lv' + l },
        h('th', { scope: 'row', class: 'pz-cl-name' }, p.owner, h('span', { class: 'pz-cl-area' }, dz.areas[p.id] + '㎡')),
        h('td', { class: 'pz-cl-word' }, closeWord(l), h('span', { class: 'pz-cl-wish' + (w ? ' on' : '') }, pzWishMark(p, st.placed[p.id]))),
        h('td', { class: 'pz-cl-score' }, a.score + '→' + b.score),
        h('td', { class: 'pz-cl-vote' + (b.agree ? '' : ' no') }, b.agree ? DR.agree : DR.oppose)));
    });
    var ul = h('table', { class: 'pz-cl-table', id: 'pz-cl-list' },
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, DR.colName), h('th', { scope: 'col' }, DR.colClose), h('th', { scope: 'col' }, DR.colScore), h('th', { scope: 'col' }, DR.colVote))), tb);
    var sum = c1.agreeCount === c0.agreeCount ? DR.sumSame.replace('{n}', c1.agreeCount) : DR.sumFmt.replace('{a}', c0.agreeCount).replace('{n}', c1.agreeCount);
    var rule = K.glossary.byTerm[T.designPz.resultRuleLabel];
    res.appendChild(h('section', { class: 'result-card pz-result', id: 'pz-result-card' },
      h('h2', null, '🎉 ' + DR.resultHeading),
      h('p', null, DR.resultLead),
      h('h3', null, DR.listHeading), ul,
      h('p', { class: 'pz-cl-sum', id: 'pz-cl-sum' }, sum),
      h('p', { class: 'pz-sale', id: 'pz-res-sale' }, DR.saleFmt.replace('{s}', pzSigned(pzSaleTotal()))),
      h('p', { class: 'res-small', id: 'pz-value-kept' }, DR.valueNote),
      h('p', { class: 'pz-rule', id: 'pz-rule' }, h('b', null, T.designPz.resultRuleLabel), ':' + rule.desc)));
    if (!wasDone) later(pz.timers, function () { var c = $('pz-result-card'); if (c && c.scrollIntoView) c.scrollIntoView({ block: 'nearest', behavior: 'auto' }); }, 50);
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
      (function () { var kt = h('p', { class: 'kj-text', id: 'kj-text', onclick: function (e) { if (typingNow(kt) && !(e.target.closest && e.target.closest('.term'))) kt._type.finish(); } }, rich(sceneData.text, host, { auto: true })); typeIn(kt, host); return kt; })(),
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
    if (pcMode()) return; // PC: 地図は左列に見えたまま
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
    seisanPrev = prev;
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

  // ---------- 事業計画: 道路・公園の案(ステップ②・研修モード) ----------
  var PL = K.plan;
  function yenNum(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function fill(tpl, v) { return tpl.replace(/\{([a-z])\}/g, function (m, k) { return v[k]; }); }
  function stars(n) { var o = ''; for (var i = 1; i <= 5; i++) o += i <= n ? '★' : '☆'; return o; }
  function planNames() { var P = T.plan; return { r: P.roads[state.plan.road].name, p: P.parks[state.plan.park].name }; }

  function renderPlan() {
    var P = T.plan;
    state.step = 2;
    var host = hintHost('plan-hint');
    var header = h('header', { class: 'header' },
      h('div', { class: 'topbar' },
        h('h1', { class: 'map-title' }, P.heading),
        h('button', { class: 'menu-btn', type: 'button', id: 'menu-btn', onclick: openMenu }, T.menu.button)),
      renderProgress());
    var goals = h('ol', { class: 'plan-goals' });
    P.goals.forEach(function (gtxt) { goals.appendChild(h('li', null, rich(gtxt, host, { auto: true }))); });
    var role = h('section', { class: 'result-card plan-role', id: 'plan-role' },
      h('h2', null, P.roleHeading),
      h('p', { class: 'plan-role-text' }, rich(P.role, host, { auto: true })),
      h('p', { class: 'plan-goal-label' }, P.goalLabel),
      goals);
    var body = h('main', { class: 'screen-body plan-screen' },
      role, host,
      h('p', { class: 'plan-intro', id: 'plan-intro' }, rich(P.intro, host, { auto: true })),
      h('section', { class: 'genpo-card plan-select', id: 'plan-select' },
        planGroup('road', P.roadHeading), planGroup('park', P.parkHeading),
        h('p', { class: 'plan-current', id: 'plan-current', 'aria-live': 'polite' })),
      h('section', { class: 'genpo-card', id: 'plan-metrics', 'aria-live': 'polite' }),
      h('section', { class: 'genpo-card', id: 'plan-preview' }),
      h('p', { class: 'plan-decide-note' }, P.decideNote),
      h('button', { class: 'btn next-btn', type: 'button', id: 'plan-decide', onclick: planDecide }, P.decide),
      h('p', { class: 'map-note' }, P.note));
    return h('div', { class: 'game-screen' }, header, body);
  }

  // 案を選ぶボタンの組(ラジオボタンのように 1 つだけ選べる)
  function planGroup(kind, heading) {
    var P = T.plan, list = kind === 'road' ? PL.roads : PL.parks, names = kind === 'road' ? P.roads : P.parks;
    var grp = h('div', { class: 'plan-group', role: 'radiogroup', 'aria-label': heading, id: 'plan-group-' + kind });
    list.forEach(function (o) {
      grp.appendChild(h('button', {
        class: 'plan-opt', type: 'button', role: 'radio', 'data-kind': kind, 'data-id': o.id, id: 'plan-opt-' + kind + '-' + o.id,
        onclick: function () { planChoose(kind, o.id); },
      },
        h('span', { class: 'plan-opt-name' }, h('span', { class: 'plan-opt-mark', 'aria-hidden': 'true' }), names[o.id].name),
        h('span', { class: 'plan-opt-sub' }, names[o.id].sub),
        h('span', { class: 'plan-opt-sub' }, fill(P.areaFmt, { a: o.area }))));
    });
    return h('div', { class: 'plan-block' }, h('h2', null, heading), grp);
  }

  function planChoose(kind, id) {
    if (state.plan[kind] === id) return;
    state.plan[kind] = id;
    refreshPlan();
  }

  // 選んだ案に合わせて、ボタンの選択・数値・プレビューを作り直す(画面全体は作り直さない)
  function refreshPlan() {
    var P = T.plan, pl = state.plan, sm = PL.summary(pl.road, pl.park);
    ['road', 'park'].forEach(function (kind) {
      var btns = document.querySelectorAll('.plan-opt[data-kind="' + kind + '"]');
      for (var i = 0; i < btns.length; i++) {
        var on = btns[i].getAttribute('data-id') === pl[kind];
        btns[i].setAttribute('aria-checked', on ? 'true' : 'false');
        btns[i].classList.toggle('on', on);
      }
    });
    var cur = $('plan-current');
    if (cur) cur.textContent = fill(P.current, planNames());
    var mbox = $('plan-metrics');
    if (mbox) {
      clear(mbox);
      var host = hintHost('plan-metric-hint');
      var metric = function (id, label, value, help, detail) {
        return h('div', { class: 'plan-metric', id: 'plan-m-' + id },
          h('div', { class: 'plan-metric-label' }, rich(label, host)),
          h('div', { class: 'plan-metric-value', id: 'plan-v-' + id }, value),
          h('div', { class: 'plan-metric-detail' }, detail),
          h('div', { class: 'plan-metric-help' }, help));
      };
      mbox.appendChild(h('h2', null, P.metricsHeading));
      mbox.appendChild(metric('public', P.publicLabel, (sm.publicT / 10).toFixed(1) + '%',
        fill(P.publicHelp, { b: yenNum(sm.baseArea) }), fill(P.publicDetail, { r: sm.roadArea, p: sm.parkArea, t: sm.publicArea })));
      mbox.appendChild(metric('cost', P.costLabel, yenNum(sm.construction) + P.yen,
        P.costHelp, fill(P.costDetail, { r: yenNum(sm.roadCost), p: yenNum(sm.parkCost) })));
      mbox.appendChild(metric('live', P.liveLabel,
        h('span', null, h('span', { class: 'plan-stars', 'aria-hidden': 'true' }, stars(sm.livability)), ' ', fill(P.liveScale, { n: sm.livability })),
        P.liveHelp, fill(P.liveDetail, { r: sm.roadPts, p: sm.parkPts, n: sm.livability })));
      mbox.appendChild(host);
    }
    var pv = $('plan-preview');
    if (pv) {
      clear(pv);
      var pcl = document.querySelector('.pc-left'); if (pcl) clear(pcl); // PC: 左列に移したプレビューの地図も作り直す
      var lay = PL.layout(pl.road, pl.park), vr = PL.verify(lay), sm0 = D.summary(), C = P.checks;
      var chip = function (key, b, a) { return h('li', { 'data-check': key }, C[key].label, h('b', null, fill(C[key].fmt, { b: b, a: a }))); };
      var sw = function (cls) { return h('span', { class: 'sw ' + cls }); };
      pv.appendChild(h('h2', null, P.previewHeading));
      pv.appendChild(h('div', { class: 'map-wrap' }, renderPlanSvg(lay)));
      pv.appendChild(h('ul', { class: 'legend' },
        h('li', null, sw('planlot'), P.legendLot),
        h('li', null, sw('planroad'), P.legendRoad),
        h('li', null, sw('planpark'), P.legendPark)));
      pv.appendChild(h('p', { class: 'map-model-note' }, P.previewNote));
      pv.appendChild(h('h2', { class: 'plan-check-h' }, P.checkHeading));
      pv.appendChild(h('ul', { class: 'chips plan-checks', id: 'plan-checks' },
        chip('deadEnd', sm0.deadEnds, vr.deadEnds),
        chip('noRoad', sm0.noRoad, vr.noRoad),
        chip('park', sm0.parks, vr.parks),
        chip('minRoad', Math.min.apply(null, D.roads.map(function (x) { return x.width; })), vr.minRoad)));
      pv.appendChild(h('p', { class: 'map-model-note' }, P.checkNote));
      pcPlace();
    }
    updateMapScale();
  }

  function renderPlanSvg(lay) {
    var P = T.plan, vb = lay.viewBox;
    var svg = s('svg', { class: 'map-svg plan-map', id: 'plan-map', viewBox: vb.join(' '), role: 'img', 'aria-label': P.mapLabel });
    svg.appendChild(s('rect', { x: 0, y: 0, width: vb[2], height: vb[3], fill: '#faf8f0' }));
    lay.lots.forEach(function (l) { svg.appendChild(s('rect', { class: 'plan-lot', x: l.x, y: l.y, width: l.w, height: l.h })); });
    if (lay.park) {
      var pk = lay.park;
      svg.appendChild(s('rect', { class: 'plan-park', x: pk.x, y: pk.y, width: pk.w, height: pk.h }));
      var pcx = pk.x + pk.w / 2, pcy = pk.y + pk.h / 2;
      if (pk.w < 50) { // せまい公園は、文字を縦に 2 段にして枠からはみ出さないようにする
        svg.appendChild(s('text', { class: 'plan-park-label', x: pcx, y: pcy },
          s('tspan', { x: pcx, dy: '-0.55em' }, P.park.charAt(0)), s('tspan', { x: pcx, dy: '1.15em' }, P.park.charAt(1))));
      } else svg.appendChild(s('text', { class: 'plan-park-label', x: pcx, y: pcy }, P.park));
    }
    lay.roads.forEach(function (r) {
      svg.appendChild(s('rect', { class: 'plan-road' + (r.m >= 6 ? ' wide' : ''), x: r.x, y: r.y, width: r.w, height: r.h, 'data-road': r.id }));
    });
    // 道幅の表示(横の道は右側に、縦の道は 2 つ目の区間に 1 つ)
    lay.roads.forEach(function (r) {
      var label = fill(P.roadFmt, { n: r.m });
      if (r.dir === 'h') svg.appendChild(s('text', { class: 'road-label', x: 290, y: r.y + r.h / 2 }, label));
      else if (r.id === 'V1') {
        var cx = r.x + r.w / 2, cy = r.y + r.h / 2;
        svg.appendChild(s('text', { class: 'road-label', x: cx, y: cy, transform: 'rotate(-90 ' + cx + ' ' + cy + ')' }, label));
      }
    });
    return svg;
  }

  function planDecide() { // 決定: 選んだ案(state.plan)を持ったまま、次のステップへ
    state.step = 3;
    show('reserve');
  }

  // ---------- 減歩・保留地の調整と事業収支(ステップ③・研修モード) ----------
  function pct(t) { return (t / 10).toFixed(1) + '%'; } // 「10 分の 1 %」の整数を % 表記に
  function money(n) { return (n < 0 ? '−' : '') + yenNum(Math.abs(n)) + T.reserve.yen; }
  function signedMoney(n) { return (n > 0 ? '+' : '') + money(n); }

  function renderReserve() {
    var R = T.reserve;
    state.step = 3;
    var host = hintHost('reserve-hint'); // 結果の項目名(公共減歩率など)の用語ヒント。結果の枠の先頭に出す
    var introHost = hintHost('reserve-intro-hint'); // 導入文の用語ヒント。導入文の直下に出す
    var header = h('header', { class: 'header' },
      h('div', { class: 'topbar' },
        h('h1', { class: 'map-title' }, R.heading),
        h('button', { class: 'menu-btn', type: 'button', id: 'menu-btn', onclick: openMenu }, T.menu.button)),
      renderProgress());
    // 保留地の量を選ぶボタン(6 段階)
    var grp = h('div', { class: 'plan-group res-levels', role: 'radiogroup', 'aria-label': R.selectHeading, id: 'res-levels' });
    PL.reserveT.forEach(function (t, lv) {
      var area = Math.round(PL.area * t / 1000);
      grp.appendChild(h('button', {
        class: 'plan-opt res-opt', type: 'button', role: 'radio', 'data-level': lv, id: 'res-opt-' + lv,
        onclick: function () { reserveChoose(lv); },
      },
        h('span', { class: 'plan-opt-name' }, h('span', { class: 'plan-opt-mark', 'aria-hidden': 'true' }), fill(R.levelFmt, { n: t / 10 })),
        h('span', { class: 'plan-opt-sub' }, fill(R.areaFmt, { a: area }))));
    });
    var planLine = h('p', { class: 'plan-current res-plan-line', id: 'res-plan-line' }, fill(R.planLine, planNames()));
    var planCard = h('section', { class: 'genpo-card res-plan', id: 'res-plan' },
      h('button', { class: 'btn secondary res-back', type: 'button', id: 'res-back', onclick: reserveBack }, R.backPlan),
      h('p', { class: 'res-small' }, R.backPlanNote));
    var selCard = h('section', { class: 'genpo-card', id: 'res-select' },
      h('h2', null, R.selectHeading), h('p', { class: 'lead' }, R.selectLead), grp);

    // 結果の 6 項目。画面を作るときに 1 度だけ作り、あとは数値だけ書き換える
    function row(id, label, help, extra) {
      return h('div', { class: 'res-row', id: 'res-row-' + id },
        h('div', { class: 'res-line' },
          h('span', { class: 'res-label' }, label),
          h('b', { class: 'res-value', id: 'res-v-' + id })),
        h('div', { class: 'res-help', id: 'res-help-' + id }, help || ''), extra || null);
    }
    function item(key, tpl) {
      return h('li', { class: 'res-item', 'data-item': key },
        h('div', { class: 'res-item-line' }, h('span', { class: 'res-item-name' }, rich(tpl.name, host)), h('b', { id: 'res-i-' + key })),
        h('div', { class: 'res-item-calc', id: 'res-c-' + key }),
        h('div', { class: 'res-item-desc' }, tpl.desc));
    }
    function detail(kind, items) { // 収入・支出の内訳(タップで開閉)
      var open = state.reserve.open[kind];
      var btn = h('button', {
        class: 'btn secondary res-toggle', type: 'button', id: 'res-toggle-' + kind, 'aria-expanded': open ? 'true' : 'false', 'aria-controls': 'res-detail-' + kind,
        onclick: function () { reserveToggle(kind); },
      }, open ? R.detailClose : R.detailOpen);
      var ul = h('ul', { class: 'res-items', id: 'res-detail-' + kind });
      if (!open) ul.hidden = true;
      items.forEach(function (it) { ul.appendChild(item(it[0], it[1])); });
      return h('div', null, btn, ul);
    }
    var inc = R.incomeItems, exp = R.expenseItems;
    var results = h('section', { class: 'genpo-card', id: 'res-results', 'aria-live': 'polite' },
      h('h2', null, R.resultHeading),
      host,
      row('public', rich(R.labelPublic, host), R.helpPublic),
      row('reserve', rich(R.labelReserve, host)),
      row('total', rich(R.labelTotal, host)),
      row('income', R.labelIncome, null, detail('income', [['sale', inc.sale], ['subsidy', inc.subsidy]])),
      row('expense', R.labelExpense, null, detail('expense', [['construction', exp.construction], ['reloc', exp.reloc], ['other', exp.other]])),
      h('div', { class: 'res-row res-balance', id: 'res-row-balance' },
        h('div', { class: 'res-line' },
          h('span', { class: 'res-label' }, R.labelBalance),
          h('b', { class: 'res-value', id: 'res-v-balance' }),
          h('span', { class: 'res-badge', id: 'res-badge' })),
        h('div', { class: 'res-help' }, R.helpBalance),
        h('p', { class: 'res-verdict', id: 'res-verdict' })));
    // 結果の要約(収支と賛成人数)。画面の下端に固定して、保留地ボタンを押しながらいつでも見えるようにする
    var bar = h('section', { class: 'res-bar', id: 'res-bar', 'aria-live': 'polite', 'aria-label': T.consent.heading },
      h('div', { class: 'res-bar-line', id: 'bar-line-balance' },
        h('span', { class: 'res-bar-label' }, R.labelBalance),
        h('b', { class: 'res-bar-value', id: 'bar-balance' }),
        h('span', { class: 'res-badge', id: 'bar-badge' })),
      h('div', { class: 'res-bar-line', id: 'bar-line-agree' },
        h('b', { class: 'res-bar-value', id: 'bar-agree' }),
        h('span', { class: 'res-badge', id: 'bar-agree-badge' }),
        h('span', { class: 'res-bar-sub' }, T.consent.barAgreeSub)));
    var body = h('main', { class: 'screen-body plan-screen res-screen' },
      selCard, // 操作(保留地のボタン)を画面の最初に置き、導入文とその用語ヒントはその下に置く
      h('p', { class: 'plan-intro', id: 'res-intro' }, rich(R.intro, introHost, { auto: true })),
      introHost,
      planLine, renderConsent(), results, planCard,
      h('button', { class: 'btn next-btn', type: 'button', id: 'res-next', onclick: reserveNext }, R.next),
      h('p', { class: 'plan-decide-note' }, R.nextNote),
      h('p', { class: 'map-note' }, R.note),
      bar);
    return h('div', { class: 'game-screen' }, header, body);
  }

  // ---------- 地権者の納得度(ステップ③・研修モード) ----------
  // 表情の顔(5 段階)。色だけに頼らず、目・口・まゆの形でも違いが分かるように描く
  var FACE_FILL = { 1: '#f2a5a0', 2: '#f7c9a0', 3: '#fbe7a8', 4: '#dcefd2', 5: '#b9e3a6' };
  var FACE_MOUTH = {
    1: 'M11 31 Q20 21 29 31', 2: 'M12 29 Q20 23 28 29', 3: 'M13 27 L27 27', 4: 'M12 24 Q20 31 28 24', 5: 'M11 23 Q20 36 29 23 Z',
  };
  function faceSvg(level, size) {
    var svg = s('svg', { class: 'face face-' + level, viewBox: '0 0 40 40', width: size, height: size, 'aria-hidden': 'true', focusable: 'false' });
    svg.appendChild(s('circle', { cx: 20, cy: 20, r: 18, fill: FACE_FILL[level], stroke: '#555', 'stroke-width': 2 }));
    svg.appendChild(s('circle', { cx: 14, cy: 16, r: 2, fill: '#333' }));
    svg.appendChild(s('circle', { cx: 26, cy: 16, r: 2, fill: '#333' }));
    if (level === 1) {
      svg.appendChild(s('path', { d: 'M9 11 L17 14 M31 11 L23 14', stroke: '#333', 'stroke-width': 2, fill: 'none', 'stroke-linecap': 'round' }));
    } else if (level === 2) {
      svg.appendChild(s('path', { d: 'M10 12 L17 11 M30 12 L23 11', stroke: '#333', 'stroke-width': 1.5, fill: 'none', 'stroke-linecap': 'round' }));
    }
    svg.appendChild(s('path', { d: FACE_MOUTH[level], stroke: '#333', 'stroke-width': 2.2, fill: level === 5 ? '#fff' : 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    return svg;
  }
  function consentVars(f) { // ひとことに差し込む値: 合算減歩率・公園の案・道路の案
    var nm = planNames();
    return { t: (f.totalT / 10).toFixed(1), p: T.plan.parks[state.plan.park].sub, r: nm.r }; // 公園は「小さな広場」のように、案の説明の名前で言う
  }

  function renderConsent() {
    var C = T.consent, grid = h('div', { class: 'cons-grid', id: 'cons-grid' });
    PL.people.forEach(function (pe) {
      grid.appendChild(h('button', {
        class: 'cons-cell', type: 'button', 'data-person': pe.id, id: 'cons-cell-' + pe.id, 'aria-expanded': 'false',
        onclick: function () { consentSelect(pe.id); },
      }, h('span', { class: 'cons-face' }), h('span', { class: 'cons-text' },
        h('b', { class: 'cons-name' }, fill(C.nameFmt, { n: pe.owner })),
        h('span', { class: 'cons-score' }))));
    });
    return h('section', { class: 'genpo-card cons-card', id: 'cons-card' },
      h('h2', null, C.heading),
      h('p', { class: 'lead cons-lead' }, C.lead),
      h('p', { class: 'cons-agree', id: 'cons-agree', 'aria-live': 'polite' }),
      grid,
      h('p', { class: 'cons-condition', id: 'cons-condition' }, C.condition),
      h('p', { class: 'cons-teach', id: 'cons-teach' }, C.teach),
      h('p', { class: 'res-small cons-note' }, C.note));
  }

  function consentSelect(id) {
    state.consent.selected = state.consent.selected === id ? null : id;
    refreshConsent();
    var d = $('cons-detail');
    if (d && state.consent.selected && pcMode()) { if (d.scrollIntoView) d.scrollIntoView({ block: 'nearest' }); return; } // PC: 左列の中で見える位置へ
    if (d && state.consent.selected) {
      var r = d.getBoundingClientRect();
      if (r.bottom > window.innerHeight - 110) window.scrollBy(0, r.bottom - window.innerHeight + 120); // 下の固定表示にかくれないように
    }
  }

  // 8 人の表情・納得度・賛成人数、タップで開く詳しい表示、画面下の要約を書き換える
  function refreshConsent() {
    var C = T.consent, pl = state.plan, lv = state.reserve.level;
    var f = PL.finance(pl.road, pl.park, lv), c = PL.consent(pl.road, pl.park, lv, null, null, 'auto'), vars = consentVars(f); // ステップ③はおまかせの見込み(希望の点を含む)
    var byId = {};
    c.people.forEach(function (pe) { byId[pe.id] = pe; });
    var sel = state.consent.selected;
    var cells = document.querySelectorAll('.cons-cell');
    for (var i = 0; i < cells.length; i++) {
      var id = cells[i].getAttribute('data-person'), pe = byId[id];
      var face = cells[i].querySelector('.cons-face');
      clear(face); face.appendChild(faceSvg(pe.level, 40));
      var sc = cells[i].querySelector('.cons-score');
      sc.textContent = pe.score + ' ' + (pe.agree ? '○' + C.agree : '×' + C.oppose);
      cells[i].classList.toggle('agree', pe.agree);
      cells[i].classList.toggle('oppose', !pe.agree);
      cells[i].classList.toggle('sel', id === sel);
      cells[i].setAttribute('aria-expanded', id === sel ? 'true' : 'false');
      cells[i].setAttribute('data-score', pe.score); cells[i].setAttribute('data-level', pe.level);
      cells[i].setAttribute('aria-label', fill(C.nameFmt, { n: pe.owner }) + ' ' + C.detailScore + pe.score + ' ' + C.faceLabels[pe.level] + ' ' + (pe.agree ? C.agree : C.oppose));
    }
    set1('cons-agree', fill(C.agreeFmt, { n: c.agreeCount }));
    var ag = $('cons-agree'); if (ag) { ag.setAttribute('data-enough', c.enough ? '1' : '0'); ag.classList.toggle('short', !c.enough); }
    // タップで開く詳しい表示: 選んだ人の行の下に置く
    var old = $('cons-detail');
    if (old) old.parentNode.removeChild(old);
    if (sel) {
      var P = T.consent.people[sel], pe2 = byId[sel], base = PL.people.filter(function (q) { return q.id === sel; })[0];
      var d = h('div', { class: 'cons-detail', id: 'cons-detail', 'data-person': sel, role: 'region', 'aria-label': fill(C.nameFmt, { n: pe2.owner }) },
        h('div', { class: 'cons-detail-head' },
          faceSvg(pe2.level, 56),
          h('div', { class: 'cons-detail-title' },
            h('b', { class: 'cons-detail-name' }, fill(C.nameFmt, { n: pe2.owner })),
            h('div', { class: 'cons-detail-score', id: 'cons-d-score' }, C.detailScore + ' ' + pe2.score + '(' + C.faceLabels[pe2.level] + '・' + (pe2.agree ? C.agree : C.oppose) + ')'))),
        h('dl', { class: 'cons-dl' },
          h('dt', null, C.detailFocus), h('dd', { id: 'cons-d-focus' }, C.focus[base.focus]),
          h('dt', null, C.detailAbout), h('dd', { id: 'cons-d-about' }, P.about),
          h('dt', null, C.detailSays), h('dd', { class: 'cons-says', id: 'cons-d-says' }, '「' + fill(P.says[pe2.level], vars) + '」')),
        h('button', { class: 'btn secondary cons-close', type: 'button', id: 'cons-d-close', onclick: function () { consentSelect(sel); } }, C.close));
      var rowEnd = document.querySelectorAll('.cons-cell')[Math.min(PL.people.length - 1, (Math.floor(PL.people.map(function (q) { return q.id; }).indexOf(sel) / 2) * 2) + 1)];
      rowEnd.parentNode.insertBefore(d, rowEnd.nextSibling);
    }
    // 画面下の要約(収支・賛成人数)
    var b = f.balance, kind = b < 0 ? 'deficit' : b > 0 ? 'surplus' : 'even';
    set1('bar-balance', signedMoney(b));
    set1('bar-badge', T.reserve[kind]);
    var bl = $('bar-line-balance'); if (bl) { bl.setAttribute('data-state', kind); bl.classList.toggle('deficit', kind === 'deficit'); }
    set1('bar-agree', fill(C.barAgreeFmt, { n: c.agreeCount }));
    set1('bar-agree-badge', c.enough ? C.enough : C.short);
    var al = $('bar-line-agree'); if (al) { al.setAttribute('data-state', c.enough ? 'enough' : 'short'); al.classList.toggle('deficit', !c.enough); }
  }
  function set1(id, text) { var e = $(id); if (e) e.textContent = text; }

  function reserveChoose(lv) {
    if (state.reserve.level === lv) return;
    state.reserve.level = lv;
    refreshReserve();
  }
  function reserveToggle(kind) {
    var o = state.reserve.open;
    o[kind] = !o[kind];
    var btn = $('res-toggle-' + kind), ul = $('res-detail-' + kind);
    if (btn) { btn.setAttribute('aria-expanded', o[kind] ? 'true' : 'false'); btn.textContent = o[kind] ? T.reserve.detailClose : T.reserve.detailOpen; }
    if (ul) ul.hidden = !o[kind];
  }
  function reserveBack() { state.step = 2; show('plan'); }
  function reserveNext() {
    if (state.events) { // できごとあり: 今回のできごとを決めて(まだなら)、できごとの画面へ
      if (!state.event) state.event = { id: evPick(), opt: null };
      state.step = 3; show('event');
    } else { state.step = 4; show('kanchi'); }
  }

  // 選んだ段階に合わせて、ボタンの選択と 6 項目・内訳の数値を書き換える
  function refreshReserve() {
    var R = T.reserve, pl = state.plan, lv = state.reserve.level, f = PL.finance(pl.road, pl.park, lv);
    var set = function (id, text) { var e = $(id); if (e) e.textContent = text; };
    var btns = document.querySelectorAll('.res-opt');
    for (var i = 0; i < btns.length; i++) {
      var on = Number(btns[i].getAttribute('data-level')) === lv;
      btns[i].setAttribute('aria-checked', on ? 'true' : 'false');
      btns[i].classList.toggle('on', on);
    }
    set('res-plan-line', fill(R.planLine, planNames()));
    set('res-v-public', pct(f.publicT));
    set('res-v-reserve', pct(f.reserveT));
    set('res-v-total', pct(f.totalT));
    set('res-help-reserve', fill(R.helpReserve, { a: yenNum(f.reserveArea), b: yenNum(PL.area) }));
    set('res-help-total', fill(R.helpTotal, { p: (f.publicT / 10).toFixed(1), r: (f.reserveT / 10).toFixed(1), t: (f.totalT / 10).toFixed(1) }));
    set('res-v-income', money(f.income));
    set('res-help-income', R.incomeItems.sale.name + ' + ' + R.incomeItems.subsidy.name);
    set('res-v-expense', money(f.expense));
    set('res-help-expense', R.expenseItems.construction.name + ' + ' + R.expenseItems.reloc.name + ' + ' + R.expenseItems.other.name);
    var sm = PL.summary(pl.road, pl.park), F = PL.fin;
    set('res-i-sale', money(f.sale));
    set('res-c-sale', fill(R.incomeItems.sale.calc, { a: yenNum(f.reserveArea), u: F.reservePrice }));
    set('res-i-subsidy', money(f.subsidy)); set('res-c-subsidy', R.incomeItems.subsidy.calc);
    set('res-i-construction', money(f.construction));
    set('res-c-construction', fill(R.expenseItems.construction.calc, { r: yenNum(sm.roadCost), p: yenNum(sm.parkCost) }));
    set('res-i-reloc', money(f.reloc));
    set('res-c-reloc', fill(R.expenseItems.reloc.calc, { t: sm.publicArea, u: F.relocPerArea }));
    set('res-i-other', money(f.other)); set('res-c-other', R.expenseItems.other.calc);
    // 収支: 数値は整数の万円のまま表示するので、丸めで黒字・赤字の向きが変わることはない
    var b = f.balance, kind = b < 0 ? 'deficit' : b > 0 ? 'surplus' : 'even';
    set('res-v-balance', signedMoney(b));
    set('res-badge', R[kind]);
    set('res-verdict', fill(kind === 'deficit' ? R.verdictDeficit : kind === 'surplus' ? R.verdictSurplus : R.verdictEven, { n: yenNum(Math.abs(b)) }));
    var rb = $('res-row-balance');
    if (rb) { rb.setAttribute('data-state', kind); rb.classList.toggle('deficit', kind === 'deficit'); }
    refreshConsent();
  }

  // ---------- 事業途中のできごと(ステップ③の決定のあと・研修モード) ----------
  // これまでに出たできごとの記録。ブラウザに保存できないとき(プライベートブラウズなど)は、開いている間だけ覚える
  var EV_KEY = 'kukaku-seiri-events', evHist = null;
  function evHistory() {
    if (evHist) return evHist;
    evHist = [];
    try {
      var v = JSON.parse(window.localStorage.getItem(EV_KEY) || '[]');
      if (Array.isArray(v)) evHist = v.filter(function (id) { return typeof id === 'string' && PL.eventBy[id]; }).slice(-8);
    } catch (e) { evHist = []; }
    return evHist;
  }
  function evPick() { // 直前と同じものは出さず、最近あまり出ていないものを優先(3 回遊べば必ず 2 種類以上)
    var hist = evHistory(), id = PL.pickEvent(hist, Math.random);
    hist.push(id);
    if (hist.length > 8) hist.splice(0, hist.length - 8);
    try { window.localStorage.setItem(EV_KEY, JSON.stringify(hist)); } catch (e) { /* 保存できなくても続ける */ }
    return id;
  }
  function curEv() { return state.mode === 'trainee' && state.events && state.event && state.event.opt !== null ? state.event : null; }
  // 結果画面から、その場で換地を「おまかせ」に切り替えて、結果を見なおす(ヒント「おまかせに切り替える」を押せるように)
  function resultToAuto() {
    state.design = { mode: 'auto', flash: '' }; state.designCl = null; state.designDz = null; state.puzzle = newPuzzle();
    state.step = 5; show('result');
  }
  function resultToSelf() { // Sprint 14: 設計のヒントから、同じ計画のまま「自分で設計する」へ(できごと・計画は持ち越す)
    state.design = { mode: 'self', flash: '' }; state.designCl = null; state.designDz = null; state.puzzle = newPuzzle();
    state.step = 4; show('kanchi');
  }
  function trAgain() { state.event = null; kanchiBack(); } // 「条件を変えてもう一度」: 新しいできごとを引く

  // 開始時: できごとあり / なし
  function renderEvSel() {
    var E = T.event;
    function opt(on, o) {
      return h('button', { class: 'kc-opt', type: 'button', id: 'ev-choose-' + (on ? 'on' : 'off'), onclick: function () { state.events = on; show('notice'); } },
        h('span', { class: 'kc-opt-name' }, o.name),
        h('span', { class: 'kc-opt-sub' }, o.sub));
    }
    return h('div', { class: 'game-screen' },
      h('header', { class: 'header' }, h('div', { class: 'topbar' }, h('h1', { class: 'map-title' }, T.modes.trainee.label))),
      h('main', { class: 'screen-body plan-screen' },
        h('section', { class: 'genpo-card kc-choose', id: 'ev-select' },
          h('h2', null, E.selHeading),
          h('div', { class: 'kc-opts' }, opt(true, E.on), opt(false, E.off)))));
  }

  function renderEvent() {
    var E = T.event, def = E.events[state.event.id], ev = PL.eventBy[state.event.id];
    state.step = 3;
    var header = h('header', { class: 'header' },
      h('div', { class: 'topbar' },
        h('h1', { class: 'map-title' }, E.heading),
        h('button', { class: 'menu-btn', type: 'button', id: 'menu-btn', onclick: openMenu }, T.menu.button)),
      renderProgress());
    var opts = h('div', { class: 'kc-opts ev-opts', role: 'radiogroup', 'aria-label': E.chooseHeading, id: 'ev-opts' });
    ev.opts.forEach(function (o) {
      opts.appendChild(h('button', { class: 'kc-opt ev-opt', type: 'button', role: 'radio', 'aria-checked': 'false', 'data-opt': o.id, id: 'ev-opt-' + o.id, onclick: function () { eventChoose(o.id); } },
        h('span', { class: 'kc-opt-name' }, def.opts[o.id].name),
        h('span', { class: 'kc-opt-sub' }, def.opts[o.id].sub)));
    });
    var body = h('main', { class: 'screen-body plan-screen' },
      h('section', { class: 'genpo-card ev-card', id: 'ev-card', 'data-event': state.event.id },
        h('span', { class: 'ev-badge' }, '⚠ ' + E.badge),
        h('h2', { id: 'ev-title' }, def.title),
        (function () { var et = h('p', { class: 'lead', id: 'ev-text', onclick: function () { if (typingNow(et)) et._type.finish(); } }, def.text); typeIn(et); return et; })(),
        h('p', { class: 'ev-learn', id: 'ev-learn' }, def.learn)),
      h('p', { class: 'plan-current' }, fill(T.reserve.planLine, planNames())),
      h('section', { class: 'genpo-card', id: 'ev-choose' }, h('h2', null, E.chooseHeading), opts),
      h('section', { class: 'genpo-card ev-effect', id: 'ev-effect', 'aria-live': 'polite', hidden: true }),
      h('button', { class: 'btn next-btn', type: 'button', id: 'ev-next', onclick: eventNext, disabled: true }, E.next),
      h('p', { class: 'plan-decide-note', id: 'ev-next-note' }, E.nextNone),
      h('button', { class: 'btn secondary next-btn', type: 'button', id: 'ev-back', onclick: eventBack }, E.back));
    return h('div', { class: 'game-screen' }, header, body);
  }
  function eventChoose(optId) { state.event.opt = optId; refreshEvent(); var e = $('ev-effect'); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'nearest', behavior: 'auto' }); }
  function eventNext() { if (!state.event || state.event.opt === null) return; state.step = 4; show('kanchi'); }
  // できごとの画面から「減歩・保留地の調整にもどる」: ステップ③(保留地)へ。引いたできごとは変えない(戻るたびに引き直せないように)
  function eventBack() { state.step = 3; show('reserve'); }
  // 選んだ対応を示し、その影響(収支・納得度・賛成人数の変化量)を、符号と文字で表示する
  function refreshEvent() {
    var E = T.event, opt = state.event.opt, pl = state.plan, lv = state.reserve.level;
    var btns = document.querySelectorAll('.ev-opt');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute('data-opt') === opt;
      btns[i].setAttribute('aria-checked', on ? 'true' : 'false');
      btns[i].classList.toggle('on', on);
      var mark = btns[i].querySelector('.kc-opt-on');
      if (on && !mark) btns[i].appendChild(h('span', { class: 'kc-opt-on' }, '✓ ' + T.kanchi.chooseOn));
      if (!on && mark) btns[i].removeChild(mark);
    }
    var box = $('ev-effect'), nb = $('ev-next'), nn = $('ev-next-note');
    if (opt === null) { if (box) box.hidden = true; if (nb) nb.disabled = true; if (nn) nn.textContent = E.nextNone; return; }
    var e = PL.evEffect(pl.road, pl.park, lv, null, state.event, 'auto'), r = e.rate;
    var bk = r.balance < 0 ? 'deficit' : r.balance > 0 ? 'surplus' : 'even';
    clear(box);
    box.hidden = false;
    box.appendChild(h('h2', null, E.effHeading));
    box.appendChild(h('div', { class: 'ev-row' + (r.balance < 0 ? ' bad' : ''), id: 'ev-eff-balance', 'data-balance': r.balance },
      h('span', { class: 'ev-label' }, E.effBalance),
      h('b', { class: 'ev-value' }, fill(E.effMoneyFmt, { a: signedMoney(e.balBefore).replace(T.reserve.yen, ''), b: signedMoney(e.balAfter).replace(T.reserve.yen, '') })),
      h('span', { class: 'res-badge ev-badge2' + (r.balance < 0 ? ' bad' : '') }, T.reserve[bk]),
      h('span', { class: 'ev-change' }, E.effBalanceChange + ' ' + e.dText)));
    box.appendChild(h('div', { class: 'ev-row', id: 'ev-eff-consent' },
      h('span', { class: 'ev-label' }, E.effConsent),
      h('b', { class: 'ev-value' }, e.consentText)));
    box.appendChild(h('div', { class: 'ev-row' + (r.shortage ? ' bad' : ''), id: 'ev-eff-agree', 'data-agree': r.agreeCount },
      h('span', { class: 'ev-label' }, E.effAgree),
      h('b', { class: 'ev-value' }, fill(E.effAgreeFmt, { a: e.agreeBefore, n: e.agreeAfter })),
      h('span', { class: 'res-badge ev-badge2' + (r.shortage ? ' bad' : '') }, r.shortage ? T.consent.short : T.consent.enough),
      h('span', { class: 'ev-change' }, E.effAgreeNeed)));
    if (nb) nb.disabled = false;
    if (nn) nn.textContent = '';
  }
  // 結果画面の講評の中の「できごとについて」
  function renderEventReview(ev) {
    return h('div', { class: 'rs-design rs-event', id: 'rs-event', 'data-event': ev.id, 'data-opt': ev.opt },
      h('b', null, ev.heading),
      h('p', { id: 'rs-event-line' }, ev.line),
      h('p', { id: 'rs-event-effect' }, ev.effect),
      h('p', { id: 'rs-event-consent' }, T.event.effConsent + ':' + ev.consent));
  }

  // ---------- 換地設計(おまかせ)(ステップ④・研修モード) ----------
  // 8 人の色(換地の塗り・元の土地の枠と線)。色だけに頼らず、丸数字と名前でも対応が分かる
  var KC_COLORS = [
    { f: '#f9c9c9', s: '#b3261e' }, { f: '#fbdcb0', s: '#b45f06' }, { f: '#f4ec9a', s: '#7d6e00' }, { f: '#c9eab4', s: '#2f7d3a' },
    { f: '#b4eadf', s: '#13786a' }, { f: '#bcd8f6', s: '#1a5fd0' }, { f: '#d8c6f2', s: '#6a3fb0' }, { f: '#f6c4e3', s: '#a0287a' },
  ];
  function planStats() { // 選んだ事業計画から、結果に使う値(研修モードの判定・講評・換地設計で共通)
    var pl = state.plan, lv = state.reserve.level;
    return { f: PL.finance(pl.road, pl.park, lv), rate: PL.rate(pl.road, pl.park, lv, null, curEv(), state.designDz || 'auto'), names: planNames() };
  }

  // 換地の決め方(おまかせ / 自分で設計する)。ステップ④の最初に選び、あとからいつでも切り替えられる
  function renderKanchiChoice() {
    var K4 = T.kanchi, mode = state.design.mode;
    function opt(key, o) {
      var on = mode === key;
      return h('button', { class: 'kc-opt' + (on ? ' on' : ''), type: 'button', id: 'kc-choose-' + key, 'aria-pressed': on ? 'true' : 'false', onclick: function () { kanchiSetMode(key); } },
        h('span', { class: 'kc-opt-name' }, o.name),
        h('span', { class: 'kc-opt-sub' }, o.sub),
        on ? h('span', { class: 'kc-opt-on' }, '✓ ' + K4.chooseOn) : null);
    }
    return h('section', { class: 'genpo-card kc-choose', id: 'kanchi-choose' },
      h('h2', null, K4.chooseHeading),
      h('div', { class: 'kc-opts' }, opt('auto', K4.chooseAuto), opt('self', K4.chooseSelf)));
  }

  // 「自分で設計する」: 8 人分のピースを置く盤(地権者モードの換地パズルと同じ仕組み)、近さの目安、照応の原則
  function renderDesignSelf(host) {
    var D4 = T.design, K4 = T.kanchi, P = T.designPz;
    usePZ(K.design.make(state.plan.road, state.plan.park, state.reserve.level));
    function lg(cls, label) { return h('li', null, h('span', { class: 'sw ' + cls }), label); }
    var wide = PZ.widths.v >= 6 || PZ.widths.h.some(function (m) { return m >= 6; });
    var narrow = PZ.widths.v < 6 || PZ.widths.h.some(function (m) { return m < 6; });
    var legend = h('ul', { class: 'legend' },
      wide ? lg('pz-sw-wide', P.legendWide) : null, narrow ? lg('road', P.legendRoad) : null,
      lg('pz-sw-park', P.legendPark), lg('pz-sw-res', P.legendRes), lg('pz-sw-free', P.legendFree), lg('pz-sw-home', P.legendHome));
    var wishList = h('ul', null);
    PZ.owners.forEach(function (p) { wishList.appendChild(h('li', { 'data-pid': p.id }, h('b', null, p.owner), ' ' + D4.wishShort[PZ.wishOf(p.id).kind].charAt(0) + D4.wishName[PZ.wishOf(p.id).kind] + (PZ.wishOk[p.id] ? '' : '(' + D4.wishNone + ')'))); });
    var wishGuide = h('div', { class: 'pz-guide', id: 'pz-wishguide' },
      h('h3', null, D4.wishHeading), h('p', null, D4.wishLead.replace('{w}', PL.wish.P1[0]).replace('{x}', PL.wish.P1[1])), wishList,
      h('p', { class: 'res-small' }, D4.valueNote), h('p', { class: 'res-small' }, D4.resNote));
    var closeList = h('ul', null);
    D4.close.forEach(function (c, i) {
      closeList.appendChild(h('li', { class: 'lv' + i, 'data-close': i }, h('span', { class: 'pz-cl-mark lv' + i, 'aria-hidden': 'true' }, c.mark), h('b', null, c.name), ' ' + c.desc));
    });
    var guide = h('div', { class: 'pz-guide', id: 'pz-closeguide' },
      h('h3', null, D4.closeHeading), h('p', null, D4.closeLead),
      closeList,
      h('p', { class: 'res-small' }, D4.penNote));
    var section = h('section', { class: 'genpo-card pz-section', id: 'pz-section' },
      h('h2', null, D4.boardHeading),
      h('p', { class: 'lead', id: 'design-intro' }, D4.intro),
      h('p', { class: 'lead', id: 'pz-howto' }, P.howto),
      h('div', { class: 'map-wrap pz-wrap' }, renderPuzzleSvg()),
      h('p', { class: 'pz-stuck', id: 'pz-stuck', role: 'alert', hidden: true }, P.stuckMsg),
      h('p', { class: 'map-note pz-shape-note' }, P.note),
      h('div', { class: 'row pz-actions' },
        h('button', { class: 'btn secondary', type: 'button', id: 'pz-rotate', onclick: pzRotateButton }, '⟳ ' + P.rotate),
        h('button', { class: 'btn secondary', type: 'button', id: 'pz-hint', onclick: pzHintButton }, P.hint),
        h('button', { class: 'btn secondary', type: 'button', id: 'pz-reset', onclick: pzReset }, P.reset)),
      h('button', { class: 'btn secondary next-btn', type: 'button', id: 'design-to-auto', onclick: function () { kanchiSetMode('auto'); } }, K4.switchAuto),
      h('p', { class: 'pz-msg', id: 'pz-msg', 'aria-live': 'polite' }, ''),
      legend, guide, wishGuide,
      h('div', { id: 'pz-status-box' }),
      h('div', { id: 'pz-result' }));
    var ruleCard = h('section', { class: 'result-card kc-rule', id: 'kanchi-rule' },
      h('h2', null, rich(K4.ruleHeading, host)),
      h('p', null, rich(K4.rule, host)),
      h('p', { class: 'kc-rule-here' }, D4.ruleSelf));
    return h('div', { id: 'design-self' }, section, ruleCard);
  }

  // 結果画面の「換地設計について」: 一文の講評と、8 人の近さ
  function renderDesignReview(rv) {
    var DR = T.design.review, D4 = T.design, dz = state.designDz, cl = dz.cl, ul = h('ul', { class: 'rs-close-list', id: 'rs-close-list' });
    var PZd = K.design.make(state.plan.road, state.plan.park, state.reserve.level);
    PL.people.forEach(function (o) {
      var l = cl[o.id], kind = PZd.wishOf(o.id).kind;
      ul.appendChild(h('li', { class: 'lv' + l, 'data-close': l, 'data-wish': dz.wish[o.id] ? '1' : '0' }, h('b', null, o.owner), ' ',
        h('span', null, DR.marks[l] + DR.close[l] + ' ' + (dz.wish[o.id] ? D4.wishShort[kind] : PZd.wishOk[o.id] ? D4.wishNo : D4.wishNone) + ' ' + dz.areas[o.id] + '㎡')));
    });
    return h('div', { class: 'rs-design', id: 'rs-design' }, h('b', null, DR.heading), h('p', { id: 'rs-design-line' }, rv.designLine), ul,
      h('p', { class: 'res-small', id: 'rs-value-kept' }, D4.valueNote));
  }

  function renderKanchi() {
    var K4 = T.kanchi, st = planStats(), pl = state.plan;
    state.step = 4;
    var host = hintHost('kanchi-hint');
    var header = h('header', { class: 'header' },
      h('div', { class: 'topbar' },
        h('h1', { class: 'map-title' }, K4.heading),
        h('button', { class: 'menu-btn', type: 'button', id: 'menu-btn', onclick: openMenu }, T.menu.button)),
      renderProgress());
    function sw(cls) { return h('span', { class: 'sw ' + cls }); }
    var mode = state.design.mode, auto = mode === 'auto';
    // 修正 1 回目(Major 1): おまかせの図は、面積・希望の計算元と同じ盤(自分で設計するの盤)に、おまかせの置き方(autoPlace)を描く
    var PZa = auto ? K.design.make(pl.road, pl.park, state.reserve.level) : null, apl = auto ? PZa.autoPlace() : null;
    var mapCard = !auto ? null : h('section', { class: 'genpo-card', id: 'kanchi-map' },
      h('h2', null, K4.mapHeading),
      h('div', { class: 'map-wrap' }, renderAutoBoard(PZa, apl)),
      h('ul', { class: 'legend' },
        h('li', null, sw('kc-sw-new'), K4.legendNew),
        h('li', null, sw('pz-sw-home'), K4.legendHome),
        h('li', null, sw('pz-sw-res'), T.designPz.legendRes),
        h('li', null, sw('road'), K4.legendRoad),
        h('li', null, sw('pz-sw-park'), K4.legendPark)),
      h('p', { class: 'map-model-note' }, K4.note));
    var ruleCard = h('section', { class: 'result-card kc-rule', id: 'kanchi-rule' },
      h('h2', null, rich(K4.ruleHeading, host)),
      h('p', null, rich(K4.rule, host)),
      h('p', { class: 'kc-rule-here' }, K4.ruleHere));
    var list = h('ol', { class: 'kc-list', id: 'kanchi-list' });
    // Sprint 14: 面積は評価式(良い場所ほど小さい・価値は同じ)。希望と面積は、自分で設計する盤でのおまかせの置き方(autoPlace)で計算
    var az = auto ? PL.autoDz(pl.road, pl.park, state.reserve.level) : null;
    (auto ? PZa.owners : []).forEach(function (pc) {
      var q = apl[pc.id], a = { id: pc.id, n: pc.n, owner: pc.owner, near: PZa.closeness(pc, q.c, q.r, q.w, q.h).dist < 35 ? 0 : 1 };
      var p = D.parcels.filter(function (x) { return x.id === a.id; })[0], wk = PZa.wishOf(a.id).kind;
      var col = KC_COLORS[a.n - 1];
      list.appendChild(h('li', { 'data-person': a.id, 'data-near': a.near },
        h('span', { class: 'kc-num', style: 'background:' + col.f + ';border-color:' + col.s, 'aria-hidden': 'true' }, String(a.n)),
        h('div', { class: 'kc-row' },
          h('div', { class: 'kc-row-line' }, h('b', null, fill(T.consent.nameFmt, { n: a.owner })),
            h('span', { class: 'kc-area' }, fill(K4.areaFmt, { a: p.area, b: az.areas[a.id] }))),
          h('div', { class: 'kc-near' }, K4.near[a.near]),
          h('div', { class: 'kc-wish', 'data-wish': az.wish[a.id] ? '1' : '0' }, K4.wishFmt.replace('{w}', T.design.wishName[wk]).replace('{m}', az.wish[a.id] ? T.design.wishMet : az.wishOk[a.id] ? T.design.wishNo : T.design.wishNone)))));
    });
    var listCard = h('section', { class: 'genpo-card', id: 'kanchi-listcard' },
      h('h2', null, K4.listHeading),
      h('p', { class: 'lead' }, K4.listLead),
      list,
      auto ? h('p', { class: 'kc-wish-sum', id: 'kanchi-wish-sum' }, K4.wishSum.replace('{n}', PL.people.filter(function (o) { return az.wish[o.id]; }).length)) : null,
      h('p', { class: 'res-small kc-area-note' }, K4.areaNote.replace('{r}', auto ? PZa.ratio.toFixed(3) : '')));
    var flash = state.design.flash; state.design.flash = '';
    var body = h('main', { class: 'screen-body plan-screen' },
      h('p', { class: 'plan-intro', id: 'kanchi-intro' }, rich(K4.intro, host, { auto: true })),
      host, h('p', { class: 'plan-current' }, fill(T.reserve.planLine, st.names)),
      flash ? h('p', { class: 'kc-flash', id: 'kanchi-flash', role: 'status' }, flash) : null,
      renderKanchiChoice(),
      mode === 'auto' ? mapCard : null, mode === 'auto' ? ruleCard : null, mode === 'auto' ? listCard : null,
      mode === 'self' ? renderDesignSelf(host) : null,
      mode === null ? h('p', { class: 'plan-decide-note', id: 'kanchi-choose-note' }, K4.chooseNone) : null,
      mode ? h('button', { class: 'btn next-btn', type: 'button', id: 'kanchi-next', onclick: kanchiNext, disabled: mode === 'self' }, K4.next) : null,
      mode ? h('p', { class: 'plan-decide-note', id: 'kanchi-next-note' }, mode === 'self' ? fmt(T.design.nextWait, 8) : K4.nextNote) : null,
      h('button', { class: 'btn secondary next-btn', type: 'button', id: 'kanchi-back', onclick: kanchiBack }, K4.back));
    return h('div', { class: 'game-screen' }, header, body);
  }
  // 「結果を見る」: 自分で設計したときは、8 つとも置けていて、置いた近さを結果に引き継ぐ。おまかせのときは近さなし
  function kanchiNext() {
    if (state.design.mode === 'self') {
      if (Object.keys(state.puzzle.placed).length < PZ.pieces.length) return;
      state.designCl = PZ.closenessAll(state.puzzle.placed);
      state.designDz = PZ.evaluate(state.puzzle.placed);
    } else { state.designCl = null; state.designDz = null; }
    state.step = 5; show('result');
  }
  function kanchiResetDesign() { state.design = { mode: null, flash: '' }; state.designCl = null; state.designDz = null; state.puzzle = newPuzzle(); }
  function kanchiBack() { kanchiResetDesign(); state.step = 3; show('reserve'); } // 事業計画が変わると盤も変わるので、置いたピースは持ち越さない
  // 換地の決め方を切り替える。自分で設計する途中(1 つでも置いた)でおまかせに切り替えるときは、置いたピースが消えるので確認を出す
  function kanchiSetMode(mode) {
    var cur = state.design.mode;
    if (mode === cur) return;
    if (cur === 'self' && mode === 'auto' && Object.keys(state.puzzle.placed).length > 0) { openSwitchConfirm(); return; }
    kanchiApply(mode, cur === 'self' && mode === 'auto' ? T.design.switched : '');
  }
  function kanchiApply(mode, flash) {
    state.design.mode = mode; state.design.flash = flash || ''; state.puzzle = newPuzzle(); state.designCl = null; state.designDz = null;
    show('kanchi');
    var t = $(mode === 'self' ? 'design-intro' : flash ? 'kanchi-flash' : 'kanchi-map');
    if (t) window.scrollTo(0, Math.max(0, t.getBoundingClientRect().top + window.pageYOffset - 8));
  }
  function openSwitchConfirm() {
    var D4 = T.design;
    var card = h('div', { class: 'modal-card', role: 'alertdialog', 'aria-modal': 'true', id: 'switch-card' },
      h('h2', { id: 'switch-title' }, D4.confirmTitle),
      h('p', { id: 'switch-message' }, D4.confirmMsg),
      h('div', { class: 'row' },
        h('button', { class: 'btn secondary', type: 'button', id: 'switch-cancel', onclick: closeOverlays }, D4.confirmCancel),
        h('button', { class: 'btn', type: 'button', id: 'switch-ok', onclick: function () { closeOverlays(); kanchiApply('auto', T.design.switched); } }, D4.confirmOk)));
    var layer = overlayLayer();
    clear(layer);
    layer.appendChild(h('div', { class: 'overlay modal', id: 'switch-overlay' }, card));
    $('switch-cancel').focus();
  }


  // おまかせの置き方を、自分で設計するの盤と同じ図で描く(修正 1 回目・操作はできない)
  function renderAutoBoard(d, placed) {
    var keep = PZ; PZ = d;
    var c0 = d.x0, r0 = d.y0, C = d.cell, H = r0 * 2 + d.rows * C;
    var svg = s('svg', { class: 'map-svg pz-svg kc-autoboard', id: 'kanchi-svg', viewBox: '0 0 360 ' + H, role: 'img', 'aria-label': T.kanchi.mapLabel });
    svg.appendChild(s('defs', null, s('pattern', { id: 'kc-res-pat', width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
      s('rect', { width: 8, height: 8, fill: '#e5d6f3' }), s('line', { x1: 0, y1: 0, x2: 0, y2: 8, stroke: '#7b3fa0', 'stroke-width': 2.5 }))));
    svg.appendChild(s('rect', { x: 0, y: 0, width: 360, height: H, fill: '#faf8f0' }));
    var board = s('g', null);
    function cellRect(c, r, w, hh, attrs) { var a = { x: c0 + c * C, y: r0 + r * C, width: w * C, height: hh * C }; Object.keys(attrs).forEach(function (k) { a[k] = attrs[k]; }); return s('rect', a); }
    for (var r = 0; r < d.rows; r++) for (var c = 0; c < d.cols; c++) if (d.ch(c, r) === '.') board.appendChild(cellRect(c, r, 1, 1, { class: 'pz-cell' }));
    pzAdvBoard(board, cellRect);
    board.appendChild(s('rect', { class: 'pz-frame', x: c0, y: r0, width: d.cols * C, height: d.rows * C }));
    svg.appendChild(board);
    d.pieces.forEach(function (p) {
      var q = placed[p.id];
      var g = s('g', { class: 'pz-piece placed ' + (p.reserve ? 'res' : 'c' + p.n), 'data-auto': p.id, transform: 'translate(' + (c0 + q.c * C) + ',' + (r0 + q.r * C) + ')' },
        s('rect', { class: 'pz-shape', rx: 3, width: q.w * C, height: q.h * C }),
        s('text', { class: 'pz-name', x: q.w * C / 2, y: q.h * C / 2 - 4 }, p.owner),
        s('text', { class: 'pz-area', x: q.w * C / 2, y: q.h * C / 2 + 14 }, p.reserve ? p.area + '㎡' : d.areaAt(p.id, q.c, q.r, q.w, q.h) + '㎡' + (d.wishOf(p.id).met(q) ? '★' : '')));
      if (p.reserve) g.querySelector('.pz-shape').setAttribute('fill', 'url(#kc-res-pat)');
      svg.appendChild(g);
    });
    d.owners.forEach(function (p) { svg.appendChild(s('polygon', { class: 'pz-home c' + p.n, points: p.outline.map(function (q) { return q.join(','); }).join(' ') })); });
    PZ = keep;
    return svg;
  }

  // 整理後の町(ステップ②のプレビューと同じ図)に、8 人の換地と、元の土地との対応を重ねる
  function renderKanchiSvg(auto) {
    var K4 = T.kanchi, lay = auto.lay;
    var svg = renderPlanSvg(lay);
    svg.setAttribute('class', 'map-svg plan-map kc-map');
    svg.setAttribute('id', 'kanchi-svg');
    svg.setAttribute('aria-label', K4.mapLabel);
    var rects = svg.querySelectorAll('.plan-lot'), i;
    for (i = 0; i < rects.length; i++) rects[i].setAttribute('class', 'plan-lot kc-other');
    // 公園の文字は、ステップ②のプレビューの文字を使うので、ここでは作り直さない
    var defs = s('defs', null);
    KC_COLORS.forEach(function (c, n) {
      defs.appendChild(s('marker', { id: 'kc-arrow-' + (n + 1), viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 4, markerHeight: 4, orient: 'auto-start-reverse' }, s('path', { d: 'M0 0 L10 5 L0 10 z', fill: c.s })));
    });
    svg.appendChild(defs);
    var g = s('g', { id: 'kanchi-overlay' });
    // 元の土地の枠(点線)
    auto.assign.forEach(function (a) {
      var col = KC_COLORS[a.n - 1];
      g.appendChild(s('polygon', { class: 'kc-home', 'data-home': a.id, points: a.outline.map(function (q) { return q.join(','); }).join(' '), stroke: col.s }));
    });
    // 換地
    auto.assign.forEach(function (a) {
      var col = KC_COLORS[a.n - 1], l = a.lot;
      g.appendChild(s('rect', { class: 'kc-lot', 'data-lot': a.id, x: l.x + 1.5, y: l.y + 1.5, width: l.w - 3, height: l.h - 3, rx: 3, fill: col.f, stroke: col.s }));
    });
    // 線(元の土地の中心 → 換地の中心)
    auto.assign.forEach(function (a) {
      var col = KC_COLORS[a.n - 1], l = a.lot;
      g.appendChild(s('line', { class: 'kc-link', 'data-link': a.id, x1: a.home[0], y1: a.home[1], x2: l.x + l.w / 2, y2: l.y + l.h / 2, stroke: col.s, 'marker-end': 'url(#kc-arrow-' + a.n + ')' }));
    });
    // 文字は、画面上で一定の大きさ(--k 補正は CSS)にそろえるため、位置は updateKanchiLabels で置く
    var labels = s('g', { id: 'kanchi-labels' });
    auto.assign.forEach(function (a) {
      var col = KC_COLORS[a.n - 1];
      labels.appendChild(s('g', { class: 'kc-homemark', 'data-homemark': a.id }, s('circle', { class: 'kc-homedot', fill: col.s })));
      labels.appendChild(s('g', { class: 'kc-lotlabel', 'data-lotlabel': a.id },
        s('circle', { class: 'kc-lotdot', stroke: col.s }), s('text', { class: 'kc-lotnum' }, String(a.n)),
        s('text', { class: 'kc-name' }, a.owner)));
    });
    g.appendChild(labels);
    svg.appendChild(g);
    return svg;
  }
  // 画面の縮小率に合わせて、丸数字・名前の大きさと位置を置く(updateMapScale から呼ぶ)
  function placeKanchiLabels() {
    var svg = $('kanchi-svg');
    if (!svg) return;
    var k = parseFloat(svg.style.getPropertyValue('--k')) || 1.1, auto = PL.autoLayout(state.plan.road, state.plan.park);
    auto.assign.forEach(function (a) {
      var l = a.lot, hm = svg.querySelector('[data-homemark="' + a.id + '"]'), ll = svg.querySelector('[data-lotlabel="' + a.id + '"]');
      if (hm) {
        hm.querySelector('circle').setAttribute('cx', a.home[0]); hm.querySelector('circle').setAttribute('cy', a.home[1]); hm.querySelector('circle').setAttribute('r', 5 * k);
      }
      if (ll) {
        var dot = ll.querySelector('circle'), num = ll.querySelectorAll('text')[0], nm = ll.querySelectorAll('text')[1];
        dot.setAttribute('cx', l.x + 4 + 10 * k); dot.setAttribute('cy', l.y + 4 + 10 * k); dot.setAttribute('r', 10 * k);
        num.setAttribute('x', l.x + 4 + 10 * k); num.setAttribute('y', l.y + 4 + 10 * k);
        nm.setAttribute('x', l.x + l.w / 2); nm.setAttribute('y', l.y + l.h - 12 * k);
      }
    });
  }

  // ---------- 結果の判定・講評(ステップ⑤・研修モード) ----------
  // 折りたたみ(ボタンで開閉。閉じている間は、画面に表示される説明文に数えない)
  function foldBox(id, openLabel, content) {
    var body = h('div', { class: 'fold-body', id: id + '-body', hidden: true }, content);
    var btn = h('button', {
      class: 'btn secondary fold-btn', type: 'button', id: id + '-btn', 'aria-expanded': 'false', 'aria-controls': id + '-body',
      onclick: function () {
        var open = body.hidden;
        body.hidden = !open;
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        btn.textContent = open ? T.result.foldClose : openLabel;
      },
    }, openLabel);
    return h('div', { class: 'fold', id: id }, btn, body);
  }
  function starText(n) { var o = ''; for (var i = 1; i <= 3; i++) o += i <= n ? '★' : '☆'; return o; }
  function renderTrResult() {
    var R5 = T.result, st = planStats(), r = st.rate, f = st.f, V = R5.verdicts[r.verdict], rv = PL.reviewTexts(state.plan.road, state.plan.park, state.reserve.level, null, curEv(), state.designDz || 'auto');
    state.step = 5;
    var header = h('header', { class: 'header' },
      h('div', { class: 'topbar' },
        h('h1', { class: 'map-title' }, R5.heading),
        h('button', { class: 'menu-btn', type: 'button', id: 'menu-btn', onclick: openMenu }, T.menu.button)),
      renderProgress());
    // 1 画面にまとめる主要情報(スクリーンショットで共有できる)。判定・星・選んだ事業計画・合算減歩率・収支・賛成人数
    var banner = h('div', { class: 'rs-verdict ' + (r.success ? 'ok' : 'ng'), id: 'rs-verdict', 'data-verdict': r.verdict },
      h('span', { class: 'rs-mark', 'aria-hidden': 'true' }, V.mark),
      h('div', null, h('div', { class: 'rs-verdict-label' }, R5.verdictLabel), h('b', { class: 'rs-verdict-name', id: 'rs-verdict-name' }, V.name)));
    function fact(id, label, value, sub) {
      return h('div', { class: 'rs-fact', id: 'rs-fact-' + id }, h('span', { class: 'rs-fact-label' }, label), h('b', { class: 'rs-fact-value', id: 'rs-v-' + id }, value), sub ? h('span', { class: 'rs-fact-sub' }, sub) : null);
    }
    var bkind = r.balance < 0 ? T.reserve.deficit : T.reserve.surplus;
    var facts = h('div', { class: 'rs-facts' },
      h('div', { class: 'rs-plan', id: 'rs-plan' }, h('span', { class: 'rs-fact-label' }, R5.planLabel), h('b', { id: 'rs-v-plan' }, fill(R5.planFmt, { r: st.names.r, p: st.names.p }))),
      fact('total', R5.totalLabel, pct(f.totalT)),
      fact('balance', R5.balanceLabel, signedMoney(r.balance), (r.balance < 0 ? '▼' : '●') + bkind),
      fact('agree', R5.agreeLabel, fill(R5.agreeFmt, { n: r.agreeCount }), R5.agreeSub));
    var starRows = h('ul', { class: 'rs-stars', id: 'rs-stars' });
    ['balance', 'consent', 'live'].forEach(function (k) {
      var n = r.stars[k];
      starRows.appendChild(h('li', { 'data-star': k, 'data-n': n },
        h('span', { class: 'rs-star-name' }, R5.starNames[k]),
        h('span', { class: 'rs-star-mark', 'aria-label': fill(R5.starAria, { n: n }) }, starText(n)),
        h('span', { class: 'rs-star-word' }, R5.starWords[k][n])));
    });
    var summary = h('section', { class: 'rs-summary', id: 'rs-summary', 'aria-label': R5.heading }, banner, facts, starRows);
    // 講評
    var review = h('section', { class: 'genpo-card rs-review', id: 'rs-review' },
      h('h2', null, R5.reviewHeading),
      h('p', { class: 'rs-review-text', id: 'rs-review-text' }, rv.sentences.join('')),
      rv.event ? renderEventReview(rv.event) : null,
      state.designDz ? renderDesignReview(rv) : null,
      h('div', { class: 'rs-hint' + (r.success ? ' ok' : ''), id: 'rs-hint' }, h('b', null, rv.hintLabel), h('p', null, rv.hint),
        rv.hintAuto ? h('button', { class: 'btn secondary rs-hint-btn', type: 'button', id: 'rs-to-auto', onclick: resultToAuto }, T.design.review.hintAutoBtn) : null,
        rv.hintDesign ? h('button', { class: 'btn secondary rs-hint-btn', type: 'button', id: 'rs-to-self', onclick: resultToSelf }, T.design.review.hintDesignBtn) : null),
      h('div', { class: 'rs-say', id: 'rs-say' }, h('b', null, R5.sayHeading), h('p', null, '「' + rv.say + '」')),
      foldBox('rs-starrule', R5.starRuleOpen, h('p', { class: 'res-small' }, R5.starRule)));
    // 残りの事業の流れ(タイムライン)
    var tl = h('ol', { class: 'rs-timeline', id: 'rs-timeline' });
    R5.timeline.forEach(function (it, i) {
      var ih = hintHost(); // 用語ヒントは、タップした用語のすぐ下に出す
      tl.appendChild(h('li', { 'data-tl': i },
        h('span', { class: 'rs-tl-dot', 'aria-hidden': 'true' }, String(i + 1)),
        h('div', null, h('b', null, rich(it.label, ih)), h('span', { class: 'rs-tl-text' }, it.text), ih)));
    });
    var timeline = h('section', { class: 'genpo-card', id: 'rs-timeline-card' },
      h('h2', null, R5.timelineHeading),
      foldBox('rs-timeline-fold', R5.timelineOpen, h('div', null, h('p', { class: 'lead' }, R5.timelineLead), tl, h('p', { class: 'res-small' }, R5.timelineNote))));
    // 学びのまとめ(5 つ)
    var learn = h('ol', { class: 'cmp-learn', id: 'rs-learn' });
    R5.learn.forEach(function (it, i) {
      var lh = hintHost();
      learn.appendChild(h('li', { 'data-learn': i }, h('b', { class: 'learn-label' }, it.label), h('span', { class: 'learn-text' }, rich(it.text, lh)), lh));
    });
    var learnCard = h('section', { class: 'genpo-card', id: 'rs-learn-card' }, h('h2', null, R5.learnHeading), learn);
    var buttons = h('div', { class: 'cmp-buttons', id: 'rs-buttons' },
      h('button', { class: 'btn next-btn', type: 'button', id: 'rs-again', onclick: trAgain }, R5.again),
      h('button', { class: 'btn secondary next-btn', type: 'button', id: 'rs-owner', onclick: function () { startMode('owner'); } }, R5.toOwner),
      h('button', { class: 'btn secondary next-btn', type: 'button', id: 'rs-title', onclick: function () { state.mode = null; show('title'); } }, R5.toTitle));
    var body = h('main', { class: 'screen-body result-screen' }, summary, review, timeline, learnCard, buttons, h('p', { class: 'map-note' }, R5.note));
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
    // 地図の空き地(土地・道のない所)。課題発見の画面でタップすると「公園・広場がない」が見つかる
    svg.appendChild(s('rect', { class: 'map-ground', x: 0, y: 0, width: vb[2], height: vb[3], fill: '#faf8f0', onclick: function () { if (state.screen === 'map') openIssue('park'); } }));
    var d = D.district;
    svg.appendChild(s('rect', { class: 'district', x: d[0], y: d[1], width: d[2], height: d[3] }));

    // 道(行き止まりの道は、課題発見の画面でタップすると「消防車…」が見つかる)
    D.roads.forEach(function (r) {
      var q = r.rect, iss = D.issueRoads[r.id];
      svg.appendChild(s('rect', { class: 'road' + (iss ? ' road-issue' : ''), x: q[0], y: q[1], width: q[2], height: q[3], 'data-road': r.id, onclick: iss ? function () { if (state.screen === 'map') openIssue(iss); } : null }));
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
      var g = s('g', { 'data-deadend': r.id, class: 'deadend-mark', onclick: function () { if (state.screen === 'map') openIssue('fire'); } });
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
    // 課題発見の画面では、困りごとのある土地をタップすると、その困りごとを見つけたことにする(土地の情報も同じ画面に出す)
    if (state.screen === 'map' && D.issueParcels[id]) { openIssue(D.issueParcels[id], id); return; }
    state.selectedId = id;
    refreshSelection();
    var P = T.panel;
    var you = isYou(p);
    var card = h('div', { class: 'sheet-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'panel-title', id: 'parcel-panel', 'data-parcel': id },
      h('h2', { id: 'panel-title' }, p.owner + 'さんの土地', you ? h('span', { class: 'you-tag' }, P.you) : null),
      parcelInfo(p),
      h('p', { class: 'info-note' }, P.note),
      h('button', { class: 'btn', type: 'button', id: 'panel-close', onclick: closePanel }, P.close));
    var ov = h('div', { class: 'overlay sheet', id: 'panel-overlay', onclick: function (e) { if (e.target === ov) closePanel(); } }, card);
    var layer = overlayLayer();
    clear(layer);
    layer.appendChild(ov);
    document.getElementById('panel-close').focus();
  }
  // 土地の情報(持ち主・面積・形・接する道の幅・1㎡あたりの価値・土地全体の価値)
  function parcelInfo(p) {
    var P = T.panel, you = isYou(p);
    var shapeText = p.shape === 'good' ? P.shapeGood : P.shapePoor + '(' + p.shapeNote + ')';
    var roadText = p.roadWidth === null ? P.roadNone : p.roadWidth + 'm';
    return h('dl', { class: 'info-list' },
        h('dt', null, P.owner), h('dd', { 'data-field': 'owner' }, p.owner + 'さん' + (you ? '(' + P.you + ')' : '')),
        h('dt', null, P.area), h('dd', { 'data-field': 'area' }, p.area + '㎡'),
        h('dt', null, P.shape), h('dd', { 'data-field': 'shape' }, shapeText),
        h('dt', null, P.road), h('dd', { 'data-field': 'road' }, roadText),
        h('dt', null, P.unitPrice), h('dd', { 'data-field': 'unitPrice' }, p.unitPrice.toFixed(1) + '万円'),
        h('dt', null, P.total), h('dd', { class: 'total', 'data-field': 'total' }, p.totalValue + '万円'));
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
    if (e.key === 'Escape' && (state.screen === 'map' || state.screen === 'kanchi' || state.screen === 'result' || state.screen === 'genpo' || state.screen === 'puzzle' || state.screen === 'kouji' || state.screen === 'seisan' || state.screen === 'finish' || state.screen === 'plan' || state.screen === 'reserve')) {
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
    pcFit(); // PC: 盤・地図の大きさを先に決めてから、文字の補正を計算する
    var svgs = document.querySelectorAll('.map-svg');
    for (var si = 0; si < svgs.length; si++) scaleOneMap(svgs[si]);
    placePieces();
    placeKanchiLabels();
    relayoutPuzzle();
    koujiLayout(false);
  }
  function scaleOneMap(svg) {
    var w = svg.getBoundingClientRect().width;
    if (!w) return;
    var k = ((svg.viewBox && svg.viewBox.baseVal && svg.viewBox.baseVal.width) || D.viewBox[2]) / w; // 盤の横幅(PC の換地パズルは置き場が右にあるので広い)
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
