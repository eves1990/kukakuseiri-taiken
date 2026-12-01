/*
 * 換地設計パズル(上級版・Sprint 12)のデータと判定。画面に依存しないので node でも検査できる。
 * 研修モードのステップ④で「自分で設計する」を選ぶと、8 人分のピースをすべて自分で置く。
 *
 * ---- 盤 ----
 * 整理後の町(ステップ②のプレビューと同じ道の通し方)を、12 列 × 17 行のマス目の模式にしたもの。
 *   横の道 3 本(4・8・12 行目)、縦の道 1 本(6 列目)、下の左の街区に公園(公園の案に応じて 1 列 / 3 列 / 6 列分)。
 *   道の幅(4m・6m・8m)は、選んだ道路の案に応じて「広い道路」の表示と文字が変わる(マス目は同じ)。
 * ---- ピース ----
 *   8 人分。形はマス目に合わせた模式(元の土地が使いにくい形でも、整理後は長方形に整う)。
 *   表示する面積(㎡)は、おまかせの画面と同じ「元の面積 ×(1 − 合算減歩率)」(KUKAKU.plan.areaAfter)。
 * ---- 操作の決まり(地権者モードの換地パズルと同じ)----
 *   マス目に揃う・90 度回転・重ねられない・街区の外にはみ出せない・道路に接していること(接道)。
 * ---- 近さ(元の土地からの距離)----
 *   元の土地の中心と、置いたピースの中心の距離を、町の図の上の長さ(px。町全体は 340 × 420)で測り、3 段階に分ける。
 *     近い      : 60px 未満(元の土地のすぐ近く。おまかせの割り当ては、9 案すべてでこの範囲)
 *     やや遠い  : 60px 以上 120px 未満(同じ側の別の街区くらい)
 *     遠い      : 120px 以上(町の反対側など、大きく離れる)
 *   納得度への反映は KUKAKU.plan の CLOSE_PEN(近い 0、やや遠い 5、遠い 18 を引く)。おまかせは全員 0。
 */
(function (g) {
  'use strict';
  var K = (g.KUKAKU = g.KUKAKU || {});
  var D = K.town, PL = K.plan;

  var COLS = 12, ROWS = 17, CELL = 24, X0 = 36, Y0 = 10;
  var HROWS = [4, 8, 12], VCOL = 6; // 横の道の行・縦の道の列
  var NEAR_PX = 60, FAR_PX = 120; // 近さの区切り(町の図の上の長さ)
  var PX_COL = 340 / COLS, PX_ROW = 420 / ROWS; // 1 マスは町の図の上でこの長さ

  // 8 人のピースの形(マス数。回転前)と、元の土地の名札を出す位置は町のデータの label
  var DIMS = { P1: [5, 3], P2: [3, 3], P3: [3, 4], P4: [2, 4], P5: [3, 3], P6: [3, 3], P7: [2, 4], P8: [3, 4] };

  function centroid(pts) {
    var s = 0, cx = 0, cy = 0;
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length], f = a[0] * b[1] - b[0] * a[1];
      s += f; cx += (a[0] + b[0]) * f; cy += (a[1] + b[1]) * f;
    }
    return [cx / (3 * s), cy / (3 * s)];
  }
  var SX = COLS * CELL / 340, SY = ROWS * CELL / 420;
  function boardPoint(x, y) { return [X0 + (x - 10) * SX, Y0 + (y - 10) * SY]; }
  function toCell(x, y) { return [(x - 10) / 340 * COLS, (y - 10) / 420 * ROWS]; } // 町の座標 → [列, 行](小数)

  var closeCache = {};

  function make(roadId, parkId, level) {
    var key = roadId + '/' + parkId + '/' + level;
    if (closeCache[key]) return closeCache[key];
    var rd = PL.roadBy[roadId], pk = PL.parkBy[parkId], fin = PL.finance(roadId, parkId, level);

    // ---- 盤 ----
    var parkCols = parkId === 'small' ? 1 : parkId === 'mid' ? 3 : 6;
    var rows = [];
    for (var r = 0; r < ROWS; r++) {
      var line = '';
      for (var c = 0; c < COLS; c++) {
        var hi = HROWS.indexOf(r), t = '.';
        if (hi >= 0 && c === VCOL) t = Math.max(rd.widths.h[hi], rd.widths.v) >= 6 ? 'W' : 'r';
        else if (hi >= 0) t = rd.widths.h[hi] >= 6 ? 'W' : 'r';
        else if (c === VCOL) t = rd.widths.v >= 6 ? 'W' : 'r';
        else if (r >= 13 && c < parkCols) t = 'P';
        line += t;
      }
      rows.push(line);
    }
    function ch(c, rr) { return c < 0 || rr < 0 || c >= COLS || rr >= ROWS ? null : rows[rr].charAt(c); }
    function isRoad(x) { return x === 'W' || x === 'r'; }

    // ---- ピース ----
    var pieces = PL.people.map(function (o, i) {
      var p = D.parcels.filter(function (q) { return q.id === o.id; })[0], dm = DIMS[o.id];
      var hc = centroid(p.points), hcell = toCell(hc[0], hc[1]);
      return {
        id: o.id, owner: o.owner, n: i + 1, area: PL.areaAfter(p.area, fin.totalT), before: p.area, w: dm[0], h: dm[1], you: false,
        home: hcell, homeTown: hc, outline: p.points.map(function (q) { return boardPoint(q[0], q[1]); }),
        labelPt: boardPoint(p.label[0], p.label[1]),
      };
    });
    var byId = {};
    pieces.forEach(function (p) { byId[p.id] = p; });

    function orients(p) { return p.w === p.h ? [[p.w, p.h]] : [[p.w, p.h], [p.h, p.w]]; }

    // 置いた位置の近さ: 元の土地の中心とピースの中心の距離(町の図の上の長さ)。level 0=近い 1=やや遠い 2=遠い
    function closeness(p, c, rr, w, hh) {
      var dx = (c + w / 2 - p.home[0]) * PX_COL, dy = (rr + hh / 2 - p.home[1]) * PX_ROW, d = Math.hypot(dx, dy);
      return { level: d < NEAR_PX ? 0 : d < FAR_PX ? 1 : 2, dist: d };
    }

    // 置き方の判定(地権者モードと同じ): { ok, reason: 'out' | 'overlap' | 'noroad' }
    function features(c, rr, w, hh) {
      var sides = [], i;
      function look(list, side) { if (list.some(function (cell) { return isRoad(ch(cell[0], cell[1])); })) sides.push(side); }
      var L = [], R = [], U = [], B = [];
      for (i = 0; i < hh; i++) { L.push([c - 1, rr + i]); R.push([c + w, rr + i]); }
      for (i = 0; i < w; i++) { U.push([c + i, rr - 1]); B.push([c + i, rr + hh]); }
      look(L, 'L'); look(R, 'R'); look(U, 'U'); look(B, 'B');
      return { sides: sides, tags: [] };
    }
    function check(placed, pid, c, rr, w, hh) {
      var cc, r2;
      for (r2 = rr; r2 < rr + hh; r2++) for (cc = c; cc < c + w; cc++) if (ch(cc, r2) === null) return { ok: false, reason: 'out' };
      for (r2 = rr; r2 < rr + hh; r2++) for (cc = c; cc < c + w; cc++) if (ch(cc, r2) !== '.') return { ok: false, reason: 'overlap' };
      var ids = Object.keys(placed);
      for (var i = 0; i < ids.length; i++) {
        if (ids[i] === pid) continue;
        var q = placed[ids[i]];
        if (c < q.c + q.w && q.c < c + w && rr < q.r + q.h && q.r < rr + hh) return { ok: false, reason: 'overlap' };
      }
      return features(c, rr, w, hh).sides.length ? { ok: true } : { ok: false, reason: 'noroad' };
    }

    // ---- 詰みの検査(残りのピースを全部置けるか)----
    // 全部の置き方を数え上げず、「いちばん置き場所が少ないピースから置く」探索で打ち切る。
    // 置き場所の候補は最初に 1 回だけ数え、占有マスをビット列(行ごとの整数)で持って重なりを調べる。
    var cand = {}; // 人ごとの、単独で置ける位置(盤の外・道路・公園・接道を満たすもの)
    pieces.forEach(function (p) {
      var list = [];
      orients(p).forEach(function (o, oi) {
        for (var rr = 0; rr < ROWS; rr++) for (var c = 0; c < COLS; c++) {
          if (!check({}, p.id, c, rr, o[0], o[1]).ok) continue;
          var mask = new Array(ROWS), r2;
          for (r2 = 0; r2 < ROWS; r2++) mask[r2] = 0;
          for (r2 = rr; r2 < rr + o[1]; r2++) mask[r2] = ((1 << o[0]) - 1) << c;
          list.push({ c: c, r: rr, w: o[0], h: o[1], rot: oi, mask: mask, cl: closeness(p, c, rr, o[0], o[1]) });
        }
      });
      cand[p.id] = list;
    });
    function maskOf(placed) {
      var occ = new Array(ROWS), r2;
      for (r2 = 0; r2 < ROWS; r2++) occ[r2] = 0;
      Object.keys(placed).forEach(function (k) {
        var q = placed[k];
        for (r2 = q.r; r2 < q.r + q.h; r2++) occ[r2] |= ((1 << q.w) - 1) << q.c;
      });
      return occ;
    }
    function free(m, occ) { for (var i = 0; i < ROWS; i++) if (m[i] & occ[i]) return false; return true; }
    function solveOcc(occ, ids, pick) { // pick を渡すと、見つけた置き方を入れる
      if (!ids.length) return true;
      var bestI = -1, bestList = null, i;
      for (i = 0; i < ids.length; i++) {
        var lst = cand[ids[i]].filter(function (x) { return free(x.mask, occ); });
        if (!lst.length) return false;
        if (!bestList || lst.length < bestList.length) { bestList = lst; bestI = i; }
      }
      var pid = ids[bestI], rest = ids.slice(0, bestI).concat(ids.slice(bestI + 1));
      for (i = 0; i < bestList.length; i++) {
        var x = bestList[i], occ2 = occ.slice(), r2;
        for (r2 = x.r; r2 < x.r + x.h; r2++) occ2[r2] |= x.mask[r2];
        if (solveOcc(occ2, rest, pick)) { if (pick) pick[pid] = { c: x.c, r: x.r, w: x.w, h: x.h }; return true; }
      }
      return false;
    }
    function solve(placed, ids) {
      var occ = maskOf(placed);
      return solveOcc(occ, ids.filter(function (k) { return !placed[k]; }), null);
    }
    function restOf(placed) { return pieces.map(function (q) { return q.id; }).filter(function (k) { return !placed[k]; }); }
    // いまの置き方のままでは、まだ置いていないピースを全部は置けない(詰み)かどうか
    function stuck(placed) {
      var rest = restOf(placed);
      if (!rest.length) return false;
      return !solveOcc(maskOf(placed), rest, null);
    }
    // ヒント: 他のピースがいまの置き方のままで全部置けて、元の位置にいちばん近い置き方。
    // 戻り値 { c, r, w, h, rot, level, dist } / 全部置ける置き方がなければ { stuck: true } / 置ける場所がなければ null
    function hint(placed, pid) {
      var base = {}, others = [];
      Object.keys(placed).forEach(function (k) { if (k !== pid) base[k] = placed[k]; });
      pieces.forEach(function (q) { if (q.id !== pid && !base[q.id]) others.push(q.id); });
      var occ = maskOf(base);
      var list = cand[pid].filter(function (x) { return free(x.mask, occ); });
      if (!list.length) return null;
      list.sort(function (a, b) { return a.cl.dist - b.cl.dist; });
      for (var i = 0; i < list.length; i++) {
        var x = list[i], occ2 = occ.slice(), r2;
        for (r2 = x.r; r2 < x.r + x.h; r2++) occ2[r2] |= x.mask[r2];
        if (solveOcc(occ2, others, null)) return { c: x.c, r: x.r, w: x.w, h: x.h, rot: x.rot, level: x.cl.level, dist: x.cl.dist, tags: [] };
      }
      return { stuck: true };
    }
    // 置いた全員の近さ { id: 0|1|2 }(置いていない人は含まない)
    function closenessAll(placed) {
      var out = {};
      pieces.forEach(function (p) { var q = placed[p.id]; if (q) out[p.id] = closeness(p, q.c, q.r, q.w, q.h).level; });
      return out;
    }
    // 検査用: 全員が「近い」位置に置ける置き方があるか、全員を置く置き方が 1 つでもあるか
    function anySolution() { var pick = {}; return solveOcc(maskOf({}), pieces.map(function (q) { return q.id; }), pick) ? pick : null; }
    function bestSolution() { // 近さの合計(遠いほど重い)が最小の置き方(検査用。全探索)
      var best = null, bestV = 1e18, cur = {}, order = pieces.map(function (q) { return q.id; });
      (function rec(i, occ, v) {
        if (v >= bestV) return;
        if (i === order.length) { bestV = v; best = JSON.parse(JSON.stringify(cur)); return; }
        var pid = order[i];
        cand[pid].forEach(function (x) {
          if (!free(x.mask, occ)) return;
          var occ2 = occ.slice(), r2;
          for (r2 = x.r; r2 < x.r + x.h; r2++) occ2[r2] |= x.mask[r2];
          cur[pid] = { c: x.c, r: x.r, w: x.w, h: x.h };
          rec(i + 1, occ2, v + x.cl.dist);
          delete cur[pid];
        });
      })(0, maskOf({}), 0);
      return best ? { placed: best, total: bestV } : null;
    }

    var out = {
      adv: true, key: key, road: roadId, park: parkId, level: level, totalT: fin.totalT,
      cols: COLS, rows: ROWS, cell: CELL, x0: X0, y0: Y0, layout: rows, parkCols: parkCols,
      hRows: HROWS, vCol: VCOL, widths: { h: rd.widths.h, v: rd.widths.v },
      pieces: pieces, pieceById: byId, fixed: [], playerId: null,
      ch: ch, isRoad: isRoad, orients: orients, check: check, features: features, solve: solve, stuck: stuck, hint: hint,
      closeness: closeness, closenessAll: closenessAll, anySolution: anySolution, bestSolution: bestSolution, cand: cand, boardPoint: boardPoint,
    };
    closeCache[key] = out;
    return out;
  }

  K.design = { make: make, nearPx: NEAR_PX, farPx: FAR_PX, dims: DIMS, cols: COLS, rows: ROWS, pxCol: PX_COL, pxRow: PX_ROW, centroid: centroid, toCell: toCell };
})(typeof window !== 'undefined' ? window : globalThis);
