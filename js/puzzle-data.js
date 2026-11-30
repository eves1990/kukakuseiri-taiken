/*
 * 換地パズル(Sprint 4)のデータと判定。画面に依存しないので node でも検査できる。
 * 整理後の町を 12 列 × 17 行のマス目で表す。ピースの形・大きさはマス目に合わせた模式で、
 * 表示する面積(㎡)は Sprint 3 の減歩後の面積(KUKAKU.town.genpo の「残る面積」)をそのまま使う。
 */
(function (g) {
  'use strict';
  var K = (g.KUKAKU = g.KUKAKU || {});
  var D = K.town;

  var COLS = 12, ROWS = 17, CELL = 24, X0 = 36, Y0 = 10; // マス目の大きさ・盤の左上(SVG 座標)

  // W=広い道路(6m) r=道路(4m) P=公園 R=保留地 .=ピースを置ける街区
  // k=木村 i=石井 u=上田 e=江口(この 4 人は配置ずみ)
  var LAYOUT = [
    'kkkiiirRuuuu',
    'kkkiiirRuuuu',
    'kkkiiirRuuuu',
    'kkkiiirRuuuu',
    'WWWWWWWWWWWW',
    'WWWWWWWWWWWW',
    '......rRReee',
    '......rRReee',
    '......rRReee',
    '......rRReee',
    '......r.....',
    '......r.....',
    'PPP...r.....',
    'PPP...r.....',
    'PPP...r.....',
    '......r.....',
    '......r.....',
  ];
  var CODE_OWNER = { k: 'P7', i: 'P2', u: 'P3', e: 'P4' };
  // 置くピース(自分と近所 3 人)。w×h はマス数(回転前)。トレイに並べる順
  // label: 元の土地の名札を出す位置(元の町の座標)
  var FREE = [{ id: 'P5', w: 3, h: 4, label: [48, 282] }, { id: 'P6', w: 3, h: 5, label: [130, 244] }, { id: 'P8', w: 3, h: 6, label: [206, 365] }, { id: 'P1', w: 5, h: 5, label: [60, 140] }];

  var parcelById = {};
  D.parcels.forEach(function (p) { parcelById[p.id] = p; });

  function ch(c, r) { return c < 0 || r < 0 || c >= COLS || r >= ROWS ? null : LAYOUT[r].charAt(c); }
  function isRoad(x) { return x === 'W' || x === 'r'; }

  // 元の土地の位置(盤のマス座標。小数)。元の町の座標を盤に合わせて引き伸ばす
  var SX = COLS * CELL / 340, SY = ROWS * CELL / 420;
  function boardPoint(x, y) { return [X0 + (x - 10) * SX, Y0 + (y - 10) * SY]; }
  function homeOf(p) {
    var s = 0, cx = 0, cy = 0, pts = p.points;
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length], f = a[0] * b[1] - b[0] * a[1];
      s += f; cx += (a[0] + b[0]) * f; cy += (a[1] + b[1]) * f;
    }
    var bp = boardPoint(cx / (3 * s), cy / (3 * s));
    return [(bp[0] - X0) / CELL, (bp[1] - Y0) / CELL]; // [列, 行](マス単位)
  }

  var pieces = FREE.map(function (f) {
    var p = parcelById[f.id], row = D.genpo.byId[f.id];
    var poly = p.points.map(function (q) { return boardPoint(q[0], q[1]); });
    return {
      id: f.id, owner: p.owner, area: row.remain, w: f.w, h: f.h, you: f.id === D.playerParcelId,
      home: homeOf(p), outline: poly, labelPt: boardPoint(f.label[0], f.label[1]),
    };
  });
  var pieceById = {};
  pieces.forEach(function (p) { pieceById[p.id] = p; });

  // 配置ずみの 4 人(文字ごとの外接矩形)
  var fixed = Object.keys(CODE_OWNER).map(function (code) {
    var c0 = 99, r0 = 99, c1 = -1, r1 = -1, n = 0;
    for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) if (ch(c, r) === code) {
      n++; c0 = Math.min(c0, c); r0 = Math.min(r0, r); c1 = Math.max(c1, c); r1 = Math.max(r1, r);
    }
    var id = CODE_OWNER[code], p = parcelById[id];
    return { id: id, owner: p.owner, area: D.genpo.byId[id].remain, c: c0, r: r0, w: c1 - c0 + 1, h: r1 - r0 + 1, cells: n,
      outline: p.points.map(function (q) { return boardPoint(q[0], q[1]); }) };
  });

  function orients(p) { return p.w === p.h ? [[p.w, p.h]] : [[p.w, p.h], [p.h, p.w]]; }

  // 置き方の判定。placed: { id: {c, r, w, h} }(pid 自身は除いて渡す)
  // 戻り値 { ok, reason: 'out' | 'overlap' | 'noroad' }
  function check(placed, pid, c, r, w, h) {
    var cc, rr;
    for (rr = r; rr < r + h; rr++) for (cc = c; cc < c + w; cc++) if (ch(cc, rr) === null) return { ok: false, reason: 'out' };
    for (rr = r; rr < r + h; rr++) for (cc = c; cc < c + w; cc++) if (ch(cc, rr) !== '.') return { ok: false, reason: 'overlap' };
    var ids = Object.keys(placed);
    for (var i = 0; i < ids.length; i++) {
      if (ids[i] === pid) continue;
      var q = placed[ids[i]];
      if (c < q.c + q.w && q.c < c + w && r < q.r + q.h && q.r < r + h) return { ok: false, reason: 'overlap' };
    }
    return features(c, r, w, h).sides.length ? { ok: true } : { ok: false, reason: 'noroad' };
  }

  // 置いた位置の 1㎡あたりの価値(万円)。広い道路沿い 11.5 / 道路沿い 10.5、角地 +0.5、公園のとなり +0.5(どこに置いても整理前の価値以上になる下限)
  function features(c, r, w, h) {
    var sides = [], wide = false, narrow = false, park = false, i, x;
    function look(list, side) {
      var road = false;
      list.forEach(function (cell) {
        var t = ch(cell[0], cell[1]);
        if (t === 'W') { wide = true; road = true; } else if (t === 'r') { narrow = true; road = true; } else if (t === 'P') park = true;
      });
      if (road) sides.push(side);
    }
    var L = [], R = [], U = [], B = [];
    for (i = 0; i < h; i++) { L.push([c - 1, r + i]); R.push([c + w, r + i]); }
    for (i = 0; i < w; i++) { U.push([c + i, r - 1]); B.push([c + i, r + h]); }
    look(L, 'L'); look(R, 'R'); look(U, 'U'); look(B, 'B');
    var corner = sides.length >= 2;
    var tenths = (wide ? 115 : narrow ? 105 : 0) + (corner ? 5 : 0) + (park ? 5 : 0);
    var tags = [];
    if (wide) tags.push('wide'); else if (narrow) tags.push('road');
    if (corner) tags.push('corner');
    if (park) tags.push('park');
    return { sides: sides, wide: wide, corner: corner, park: park, tags: tags, unitPrice: tenths / 10 };
  }

  // 残りのピースを全部置けるか(置き方の探索)
  function solve(placed, ids) {
    if (!ids.length) return true;
    var p = pieceById[ids[0]], rest = ids.slice(1);
    var os = orients(p);
    for (var o = 0; o < os.length; o++) for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
      if (!check(placed, p.id, c, r, os[o][0], os[o][1]).ok) continue;
      placed[p.id] = { c: c, r: r, w: os[o][0], h: os[o][1] };
      var done = solve(placed, rest);
      delete placed[p.id];
      if (done) return true;
    }
    return false;
  }
  // いまの置き方のままでは、まだ置いていないピースを全部は置けない(詰み)かどうか
  function stuck(placed) {
    var rest = [];
    pieces.forEach(function (q) { if (!placed[q.id]) rest.push(q.id); });
    if (!rest.length) return false;
    var base = {};
    Object.keys(placed).forEach(function (k) { base[k] = placed[k]; });
    return !solve(base, rest);
  }
  // すべての置き方(検査用)
  function allSolutions() {
    var out = [], placed = {};
    (function rec(i) {
      if (i === pieces.length) { out.push(JSON.parse(JSON.stringify(placed))); return; }
      var p = pieces[i], os = orients(p);
      for (var o = 0; o < os.length; o++) for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
        if (!check(placed, p.id, c, r, os[o][0], os[o][1]).ok) continue;
        placed[p.id] = { c: c, r: r, w: os[o][0], h: os[o][1] };
        rec(i + 1);
        delete placed[p.id];
      }
    })(0);
    return out;
  }

  // ヒント: 他のピースがいまの置き方のままで全部置け、価値が高く、元の位置に近い置き方。
  // 戻り値 { c, r, w, h, rot, unitPrice, tags } / 全部置ける置き方がなければ { stuck: true } / 置ける場所がなければ null
  function hint(placed, pid) {
    var p = pieceById[pid], base = {}, rest = [];
    Object.keys(placed).forEach(function (k) { if (k !== pid) base[k] = placed[k]; });
    pieces.forEach(function (q) { if (q.id !== pid && !base[q.id]) rest.push(q.id); });
    var best = null, any = false;
    orients(p).forEach(function (o, oi) {
      for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
        var res = check(base, pid, c, r, o[0], o[1]);
        if (!res.ok) continue;
        any = true;
        base[pid] = { c: c, r: r, w: o[0], h: o[1] };
        var can = solve(base, rest);
        delete base[pid];
        if (!can) continue;
        var f = features(c, r, o[0], o[1]);
        var dist = Math.hypot(c + o[0] / 2 - p.home[0], r + o[1] / 2 - p.home[1]);
        if (!best || f.unitPrice > best.unitPrice || (f.unitPrice === best.unitPrice && dist < best.dist)) {
          best = { c: c, r: r, w: o[0], h: o[1], rot: o[0] === p.w && o[1] === p.h ? 0 : 1, unitPrice: f.unitPrice, tags: f.tags, dist: dist };
        }
      }
    });
    if (best) return best;
    return any ? { stuck: true } : null;
  }

  /*
   * 清算金(Sprint 5)。
   * 「本来受け取るべき価値(権利の価値)」の決め方は、実際の区画整理の考え方(比例的な配分)に合わせる:
   *   整理後の宅地全体の価値 = 整理前の宅地全体の価値 × GAIN(計画で見込む価値の上がり方)
   *   本来の価値 = 整理後の宅地全体の価値 × (自分の整理前の価値 ÷ 整理前の宅地全体の価値)
   * 清算金 = 換地の価値 − 本来の価値。 正なら換地のほうが高い→「支払う」、負なら低い→「受け取る」。
   * 本来の価値は置き方によらず一定(施行者の評価で決まる)なので、清算金は自分のピースの置き場所だけで変わる。
   */
  var GAIN = 1.08;
  var beforeTotal = D.parcels.reduce(function (a, p) { return a + p.totalValue; }, 0);
  var afterTotal = Math.round(beforeTotal * GAIN);
  function settleFor(unitPrice) {
    var me = pieceById[D.playerParcelId], before = parcelById[me.id];
    var newValue = Math.round(me.area * unitPrice);
    var share = before.totalValue / beforeTotal;
    var right = Math.round(share * afterTotal);
    var diff = newValue - right;
    return {
      area: me.area, unitPrice: unitPrice, newValue: newValue, beforeValue: before.totalValue,
      beforeTotal: beforeTotal, afterTotal: afterTotal, gain: GAIN, share: share, rightValue: right,
      diff: diff, amount: Math.abs(diff), dir: diff > 0 ? 'pay' : diff < 0 ? 'receive' : 'none',
      pct: newValue ? Math.abs(diff) / newValue * 100 : 0, pctBefore: Math.abs(diff) / before.totalValue * 100,
    };
  }
  function settle(placed) {
    var q = placed[D.playerParcelId];
    return q ? settleFor(features(q.c, q.r, q.w, q.h).unitPrice) : null;
  }

  /*
   * できあがり(Sprint 6): 整理前と整理後の比較。画面に依存しないので node で検査できる。
   * - 小野の比較の「換地の価値」「清算金」は Sprint 5 の settleFor() と同じ計算をそのまま使う
   *   (清算金の画面と数字が必ず一致する)。「清算金を含めた価値」= 換地の価値 − 清算金(支払う)/ + 清算金(受け取る) = 本来の価値(置き場所によらず一定)。
   * - 町全体の価値は 8 人の換地の価値を足さず、settleFor() が持つ beforeTotal → afterTotal(施行者が見込む評価額)をそのまま使う。
   */
  var CELL_M = 20, WALK_M_PER_MIN = 80; // 図の 1 マス ≒ 20m、徒歩は分速 80m(目安)
  var parkBox = (function () {
    var c0 = 99, r0 = 99, c1 = -1, r1 = -1;
    for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) if (ch(c, r) === 'P') { c0 = Math.min(c0, c); r0 = Math.min(r0, r); c1 = Math.max(c1, c); r1 = Math.max(r1, r); }
    return { c: c0, r: r0, w: c1 - c0 + 1, h: r1 - r0 + 1 };
  })();
  function walkMinutes(c, r, w, h) { // 土地の端から公園の端までのマス数(縦横の合計)を、徒歩の分数に直す。最低 1 分
    var dx = Math.max(0, c - (parkBox.c + parkBox.w), parkBox.c - (c + w));
    var dy = Math.max(0, r - (parkBox.r + parkBox.h), parkBox.r - (r + h));
    return Math.max(1, Math.ceil((dx + dy) * CELL_M / WALK_M_PER_MIN));
  }
  function r1d(x) { return Math.round(x * 10) / 10; }
  function compare(placed) {
    var q = placed[D.playerParcelId];
    if (!q) return null;
    var f = features(q.c, q.r, q.w, q.h), st = settleFor(f.unitPrice), me = pieceById[D.playerParcelId], b = parcelById[me.id];
    return {
      before: { area: b.area, shapeNote: b.shapeNote, road: b.roadWidth, unitPrice: b.unitPrice, total: b.totalValue },
      after: { area: me.area, road: f.wide ? 6 : 4, walk: walkMinutes(q.c, q.r, q.w, q.h), unitPrice: f.unitPrice, total: st.newValue },
      areaPct: r1d((b.area - me.area) / b.area * 100), // 面積が小さくなった割合(%)
      valuePct: r1d((st.newValue - b.totalValue) / b.totalValue * 100), // 土地全体の価値が上がった割合(%)
      netValue: st.rightValue, netUp: st.rightValue - b.totalValue, netPct: r1d((st.rightValue - b.totalValue) / b.totalValue * 100),
      ratio: st.newValue / b.totalValue, settle: st,
    };
  }
  // 町全体の変化。整理前は町データから、整理後は盤と置いた位置から数える
  function townChange(placed) {
    var sm = D.summary(), plots = [], i;
    fixed.forEach(function (f) { plots.push({ c: f.c, r: f.r, w: f.w, h: f.h, rect: f.cells === f.w * f.h }); });
    pieces.forEach(function (p) { var q = placed[p.id]; if (q) plots.push({ c: q.c, r: q.r, w: q.w, h: q.h, rect: true }); });
    var deadEnds = 0, minRoad = 99;
    for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
      var t = ch(c, r);
      if (!isRoad(t)) continue;
      minRoad = Math.min(minRoad, t === 'W' ? 6 : 4);
      var deg = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(function (d) { return isRoad(ch(c + d[0], r + d[1])); }).length;
      var edge = c === 0 || r === 0 || c === COLS - 1 || r === ROWS - 1; // 地区の端で外の道につながる
      if (deg <= 1 && !edge) deadEnds++;
    }
    var seenP = {}, parks = 0;
    for (var pr = 0; pr < ROWS; pr++) for (var pc = 0; pc < COLS; pc++) {
      if (ch(pc, pr) !== 'P' || seenP[pc + ',' + pr]) continue;
      parks++;
      var st = [[pc, pr]]; seenP[pc + ',' + pr] = true;
      while (st.length) {
        var a = st.pop();
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
          var x = a[0] + d[0], y = a[1] + d[1];
          if (ch(x, y) === 'P' && !seenP[x + ',' + y]) { seenP[x + ',' + y] = true; st.push([x, y]); }
        });
      }
    }
    var gt = D.genpo.total;
    return {
      before: { deadEnds: sm.deadEnds, noRoad: sm.noRoad, poorShape: sm.poorShape, parks: sm.parks, minRoad: Math.min.apply(null, D.roads.map(function (x) { return x.width; })), area: gt.area, value: beforeTotal },
      after: {
        deadEnds: deadEnds, noRoad: plots.filter(function (p) { return !features(p.c, p.r, p.w, p.h).sides.length; }).length,
        poorShape: plots.filter(function (p) { return !p.rect; }).length, parks: parks, minRoad: minRoad, area: gt.remain, value: afterTotal,
      },
      gain: GAIN, plots: plots.length,
    };
  }

  K.puzzle = {
    settle: settle, settleFor: settleFor, compare: compare, townChange: townChange, parkBox: parkBox, walkMinutes: walkMinutes,
    cols: COLS, rows: ROWS, cell: CELL, x0: X0, y0: Y0, layout: LAYOUT,
    pieces: pieces, pieceById: pieceById, fixed: fixed, playerId: D.playerParcelId,
    ch: ch, isRoad: isRoad, orients: orients, check: check, features: features, solve: solve, stuck: stuck, hint: hint,
    allSolutions: allSolutions, boardPoint: boardPoint,
    // 置いた 4 ピースから、持ち主ごとの面積・単価・価値を返す(後続スプリントの清算金などで使う)
    evaluate: function (placed) {
      var out = {};
      pieces.forEach(function (p) {
        var q = placed[p.id];
        if (!q) return;
        var f = features(q.c, q.r, q.w, q.h);
        out[p.id] = { area: p.area, unitPrice: f.unitPrice, totalValue: Math.round(p.area * f.unitPrice), tags: f.tags };
      });
      return out;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
