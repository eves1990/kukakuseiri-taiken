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
 *
 * ==== Sprint 14: 換地設計のゲーム性強化(設計書 docs/superpowers/specs/2026-12-01-kanchi-design-game-design.md)====
 * ---- 照応の原則(5.1)----
 *   地権者のピースは「遠い」場所には置けない(check の reason 'far')。保留地ピースは対象外(どこでも置ける)。
 * ---- 1㎡あたりの価値 unitAt(5.2)----
 *   地権者モードの換地パズル(puzzle-data.js の features)と同じ考え方で、差をはっきりさせるため段階を大きくした:
 *     道路沿い 10 / 広い道路(6m 以上)沿い 11、角地(2 辺以上が道路)+1、公園の前(公園のとなり、または道 1 本をはさんだ向かい)+1
 *   → 10〜13 万円/㎡。標準的な場所の価値 UNIT_STD = 11(例: 道路沿いの角地、広い道路沿いの角地でない場所)。
 *     広い道路を +1 にとどめたのは、道路「充実」の案(道がすべて 6m 以上)でも標準(11)の場所があるようにするため(おまかせの保留地を標準の場所に置ける)。
 *     公園の前を「道 1 本をはさんだ向かい」まで広げたのは、公園「大」では公園が街区いっぱいで、となりに置ける場所がないため。
 * ---- 権利の大きさと換地の面積(5.2・5.6-2)----
 *   比例率 = 整理後の宅地の価値の合計 ÷ 整理前の宅地の価値の合計
 *          = UNIT_STD × Σ(元の面積 ×(1 − 合算減歩率)) ÷ Σ(元の土地の価値)。事業計画ごとに固定(保留地の置き場所では変えない)。
 *          標準+中+7% で 1.033、標準+中+9% で 1.006 など、実務の比例率に近い 1.0 前後になる。
 *   権利の大きさ(万円)= 元の土地の価値(town-data の totalValue)× 比例率
 *   換地の面積(㎡)   = 権利の大きさ ÷ 置いた場所の 1㎡あたりの価値(四捨五入)。良い場所ほど小さく、劣る場所ほど大きい(価値は同じ)。
 * ---- ピースの大きさ(マス数)は 2 段階(5.2)----
 *   標準 = DIMS、小さめ = 長い辺を 1 マス短くした形。小さめのピースを置いても 1㎡あたりの価値が UNIT_SMALL(12)以上になる場所だけ小さめ。
 *   (小さいピースが接するマスは、大きいピースが接するマスに含まれるので、小さめなら標準の形でも 13 以上。)
 *   「大きめ」の段階は作らない: 盤(街区は 3〜4 行)に収まらない形が出るため。面積が増える場所は数字(㎡)で示す。
 * ---- 希望の場所(5.3・5.6-4)----
 *   公園重視 = 公園の前 / 広い道路重視 = 広い道路沿い / 住み慣れた場所重視 = 近い(近さ 0)/
 *   面積重視 = 換地の面積 ≧ 標準の面積(元の面積 ×(1 − 合算減歩率))。
 * ---- 保留地ピース(5.4)----
 *   保留地の量(ステップ③の段階)に応じて 1〜2 個(RES_CELLS)。面積はマス数で按分。
 *   処分金の増減 saleDelta = Σ 面積 × 12 万円/㎡ × SALE_K × (置いた場所の価値 − 11) ÷ 11(標準の場所 = 0)。SALE_K の根拠は値の横に記す。
 * ---- おまかせ autoPlace(5.5)と、上手な置き方 bestPlace(5.6-5)は下の関数のコメントを参照。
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
  // Sprint 14: 1㎡あたりの価値(万円)。上のコメント参照
  var U_ROAD = 10, U_WIDE = 11, U_CORNER = 1, U_PARK = 1, UNIT_STD = 11, UNIT_SMALL = 12;
  // 保留地ピースのマス数(保留地の段階 0〜5 ごと)。マス数は面積(32〜139㎡)におおむね比例(1 マス ≒ 10㎡)
  var RES_CELLS = [[[2, 2]], [[2, 3]], [[2, 4]], [[2, 3], [2, 2]], [[2, 3], [2, 3]], [[2, 4], [2, 3]]];
  // 処分金の効き方。売れる値段 = 12 万円/㎡ ×(1 + SALE_K ×(価値 − 11)÷ 11)。
  // 修正 1 回目(検証の指摘 Major 2・3): 3(+55%)は効きすぎなので 2 に下げた。良い場所(13)は +36%、劣る場所(10)は −18%。
  // 価値 13 の場所(広い道路の角地で公園の前)は少なく、角地は道路重視の 2 人の希望の場所でもあるので、保留地と地権者で取り合いになる。
  // 1.5 でも目標(設計で結果が変わる計画 20/54)は満たす(21/54)が、余裕のある 2 を採用(22/54)。
  var SALE_K = 2;
  // 希望の判定(修正 1 回目。どれも絶対的な基準で、名前と判定が一致するようにした):
  //   住み慣れた場所重視「元の場所とほぼ同じ」 = 元の土地の中心から HOME_PX(45px)未満(近い=60px 未満より狭い)
  //   公園重視「今より公園に近い場所」       = 公園までの距離が、元の土地より PARK_REL(30px)以上近い
  //   道路重視「道路の角地」                 = 2 辺以上が道路に接する(広い道路のない計画でもかなえられる)
  //   面積重視「面積が広めに残る場所」       = 1㎡あたりの価値が標準(11)より低い場所(面積が標準より広くなる)
  //   PARK_PX は使っていない(互換のため残す)
  var HOME_PX = 45, PARK_PX = 90;
  var PARK_REL = 30;
  function smallDims(w, h) { return w >= h ? [w - 1, h] : [w, h - 1]; }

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
    var owners = pieces.slice();
    // 保留地ピース(Sprint 14)。面積は保留地の面積をマス数で按分(合計は保留地の面積と一致)
    var resDims = RES_CELLS[level], resCells = resDims.reduce(function (a, x) { return a + x[0] * x[1]; }, 0), resLeft = fin.reserveArea;
    var reserves = resDims.map(function (dm, i) {
      var ar = i === resDims.length - 1 ? resLeft : Math.round(fin.reserveArea * dm[0] * dm[1] / resCells);
      resLeft -= ar;
      return { id: 'R' + (i + 1), reserve: true, owner: (K.texts && K.texts.design && K.texts.design.pz.resName) || 'R', n: 9 + i, area: ar, before: null, w: dm[0], h: dm[1], you: false };
    });
    pieces = owners.concat(reserves);
    var byId = {};
    pieces.forEach(function (p) { byId[p.id] = p; });

    function orients(p) { return p.w === p.h ? [[p.w, p.h]] : [[p.w, p.h], [p.h, p.w]]; }

    // ---- Sprint 14: 置いた場所の条件と 1㎡あたりの価値 ----
    function inParkFront(c, rr, w, hh) { // 公園のとなり、または道 1 本をはさんだ向かい
      var i, cells = [];
      for (i = 0; i < hh; i++) { cells.push([c - 1, rr + i, -1, 0]); cells.push([c + w, rr + i, 1, 0]); }
      for (i = 0; i < w; i++) { cells.push([c + i, rr - 1, 0, -1]); cells.push([c + i, rr + hh, 0, 1]); }
      return cells.some(function (x) {
        var t = ch(x[0], x[1]);
        return t === 'P' || (isRoad(t) && ch(x[0] + x[2], x[1] + x[3]) === 'P');
      });
    }
    function spotInfo(c, rr, w, hh) {
      var sides = [], wide = false, i;
      function look(list, side) {
        var road = false;
        list.forEach(function (cell) { var t = ch(cell[0], cell[1]); if (t === 'W') { wide = true; road = true; } else if (t === 'r') road = true; });
        if (road) sides.push(side);
      }
      var L = [], R = [], U = [], B = [];
      for (i = 0; i < hh; i++) { L.push([c - 1, rr + i]); R.push([c + w, rr + i]); }
      for (i = 0; i < w; i++) { U.push([c + i, rr - 1]); B.push([c + i, rr + hh]); }
      look(L, 'L'); look(R, 'R'); look(U, 'U'); look(B, 'B');
      var corner = sides.length >= 2, park = inParkFront(c, rr, w, hh);
      var unit = sides.length ? (wide ? U_WIDE : U_ROAD) + (corner ? U_CORNER : 0) + (park ? U_PARK : 0) : 0;
      var tags = [];
      if (wide) tags.push('wide'); else if (sides.length) tags.push('road');
      if (corner) tags.push('corner');
      if (park) tags.push('park');
      return { sides: sides, wide: wide, corner: corner, park: park, unit: unit, tags: tags };
    }
    function unitAt(c, rr, w, hh) { return spotInfo(c, rr, w, hh).unit; }
    // 比例率(事業計画ごとに固定)と権利の大きさ
    var sumAfter = 0, sumValue = 0;
    owners.forEach(function (p) { sumAfter += PL.areaAfter(p.before, fin.totalT); sumValue += D.parcels.filter(function (q) { return q.id === p.id; })[0].totalValue; });
    var ratio = Math.round(UNIT_STD * sumAfter / sumValue * 1000) / 1000;
    var rights = {};
    owners.forEach(function (p) { p.value = D.parcels.filter(function (q) { return q.id === p.id; })[0].totalValue; p.right = Math.round(p.value * ratio); p.stdArea = p.area; rights[p.id] = p.right; });
    function rightOf(pid) { return rights[pid]; }
    function areaAt(pid, c, rr, w, hh) { var u = unitAt(c, rr, w, hh); return u ? Math.round(rights[pid] / u) : 0; }
    // ピースのマス数(rot: 0 = 元の向き、1 = 90 度回した向き)
    function dimsAt(pid, c, rr, rot) {
      var p = byId[pid], m = rot ? [p.h, p.w] : [p.w, p.h];
      if (p.reserve) return m;
      var sm = smallDims(p.w, p.h); if (rot) sm = [sm[1], sm[0]];
      return unitAt(c, rr, sm[0], sm[1]) >= UNIT_SMALL ? sm : m;
    }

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
      if (!features(c, rr, w, hh).sides.length) return { ok: false, reason: 'noroad' };
      var pc = byId[pid];
      if (pc && !pc.reserve && closeness(pc, c, rr, w, hh).level === 2) return { ok: false, reason: 'far' }; // 照応の原則(Sprint 14)
      return { ok: true };
    }

    // ---- 詰みの検査(残りのピースを全部置けるか)----
    // 全部の置き方を数え上げず、「いちばん置き場所が少ないピースから置く」探索で打ち切る。
    // 置き場所の候補は最初に 1 回だけ数え、占有マスをビット列(行ごとの整数)で持って重なりを調べる。
    var cand = {}; // 人ごとの、単独で置ける位置(盤の外・道路・公園・接道を満たすもの)
    pieces.forEach(function (p) {
      var list = [], seen = {};
      [0, 1].forEach(function (oi) {
        if (oi === 1 && p.w === p.h && (p.reserve || smallDims(p.w, p.h)[0] === smallDims(p.w, p.h)[1])) return;
        for (var rr = 0; rr < ROWS; rr++) for (var c = 0; c < COLS; c++) {
          var o = dimsAt(p.id, c, rr, oi), sk = c + ',' + rr + ',' + o[0] + 'x' + o[1];
          if (seen[sk]) continue;
          seen[sk] = 1;
          if (!check({}, p.id, c, rr, o[0], o[1]).ok) continue;
          var mask = new Array(ROWS), r2;
          for (r2 = 0; r2 < ROWS; r2++) mask[r2] = 0;
          for (r2 = rr; r2 < rr + o[1]; r2++) mask[r2] = ((1 << o[0]) - 1) << c;
          var cl0 = p.reserve ? { level: 0, dist: Math.abs(unitAt(c, rr, o[0], o[1]) - UNIT_STD) * 1000 + (rr * COLS + c) / 1000 } : closeness(p, c, rr, o[0], o[1]);
          list.push({ c: c, r: rr, w: o[0], h: o[1], rot: oi, mask: mask, cl: cl0 });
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
    function solveOcc(occ, ids, pick, cm) { // pick を渡すと、見つけた置き方を入れる。cm = 候補の一覧(省略時は cand)
      if (!ids.length) return true;
      cm = cm || cand;
      var bestI = -1, bestList = null, i;
      for (i = 0; i < ids.length; i++) {
        var lst = cm[ids[i]].filter(function (x) { return free(x.mask, occ); });
        if (!lst.length) return false;
        if (!bestList || lst.length < bestList.length) { bestList = lst; bestI = i; }
      }
      var pid = ids[bestI], rest = ids.slice(0, bestI).concat(ids.slice(bestI + 1));
      for (i = 0; i < bestList.length; i++) {
        var x = bestList[i], occ2 = occ.slice(), r2;
        for (r2 = x.r; r2 < x.r + x.h; r2++) occ2[r2] |= x.mask[r2];
        if (solveOcc(occ2, rest, pick, cm)) { if (pick) pick[pid] = { c: x.c, r: x.r, w: x.w, h: x.h }; return true; }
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
      owners.forEach(function (p) { var q = placed[p.id]; if (q) out[p.id] = closeness(p, q.c, q.r, q.w, q.h).level; });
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
          rec(i + 1, occ2, v + xv);
          delete cur[pid];
        });
      })(0, maskOf({}), 0);
      return best ? { placed: best, total: bestV } : null;
    }

    // ---- Sprint 14: 希望・評価・おまかせ・上手な置き方 ----
    var WISH_KIND = { park: 'park', road: 'corner', home: 'home', area: 'area' };
    var wishes = {}, homePark = {};
    owners.forEach(function (p) { homePark[p.id] = parkDist(p.home[0] - 0.5, p.home[1] - 0.5, 1, 1); }); // 元の土地の中心から公園までの距離
    owners.forEach(function (p) {
      var focus = PL.people.filter(function (o) { return o.id === p.id; })[0].focus, kind = WISH_KIND[focus];
      wishes[p.id] = {
        kind: kind,
        met: function (q) {
          if (kind === 'home') return closeness(p, q.c, q.r, q.w, q.h).dist < HOME_PX;
          if (kind === 'area') return unitAt(q.c, q.r, q.w, q.h) < UNIT_STD; // 面積が広めに残る(1㎡あたりの価値が標準より低い)場所
          if (kind === 'park') return parkDist(q.c, q.r, q.w, q.h) <= homePark[p.id] - PARK_REL; // 元の土地より公園に近い場所
          return spotInfo(q.c, q.r, q.w, q.h).corner; // 道路の角地(2 辺以上が道路)
        },
      };
    });
    function wishOf(pid) { return wishes[pid]; }
    // この計画の盤で、照応の原則の範囲にその人の希望の場所があるか(ないときは、希望がかなわなくても減点しない)
    var wishOk = {};
    owners.forEach(function (p) { wishOk[p.id] = cand[p.id].some(function (x) { return wishes[p.id].met(x); }); });
    // ピースの中心から、いちばん近い公園のマスの中心までの距離(町の図の上の長さ)
    function parkDist(c, rr, w, hh) {
      var cx = c + w / 2, cy = rr + hh / 2, best = Infinity;
      for (var r2 = 0; r2 < ROWS; r2++) for (var c2 = 0; c2 < COLS; c2++) if (ch(c2, r2) === 'P') best = Math.min(best, Math.hypot((c2 + 0.5 - cx) * PX_COL, (r2 + 0.5 - cy) * PX_ROW));
      return best;
    }
    function saleOf(rv, q) { return rv.area * PL.fin.reservePrice * SALE_K * (unitAt(q.c, q.r, q.w, q.h) - UNIT_STD) / UNIT_STD; }
    // 置き方の評価(設計の影響 dz)。置いていないピースは含めない
    function evaluate(placed) {
      var dz = { cl: {}, wish: {}, wishOk: wishOk, areas: {}, units: {}, saleDelta: 0 }, sd = 0;
      pieces.forEach(function (p) {
        var q = placed[p.id];
        if (!q) return;
        dz.units[p.id] = unitAt(q.c, q.r, q.w, q.h);
        if (p.reserve) { sd += saleOf(p, q); return; }
        dz.cl[p.id] = closeness(p, q.c, q.r, q.w, q.h).level;
        dz.wish[p.id] = wishes[p.id].met(q);
        dz.areas[p.id] = areaAt(p.id, q.c, q.r, q.w, q.h);
      });
      dz.saleDelta = Math.round(sd);
      return dz;
    }
    // 候補を絞って、全ピースを置ける置き方を 1 つ探す。filter(pid, 候補) が true の候補だけを使う。base = 固定するピース。なければ null
    function solveWith(filter, base) {
      var cm = {}, ids = [], occ = maskOf(base || {});
      pieces.forEach(function (p) {
        if (base && base[p.id]) return;
        ids.push(p.id);
        cm[p.id] = cand[p.id].filter(function (x) { return filter(p.id, x) && free(x.mask, occ); });
      });
      var pick = {};
      if (!solveOcc(occ, ids, pick, cm)) return null;
      if (base) Object.keys(base).forEach(function (k) { pick[k] = base[k]; });
      return pick;
    }
    // おまかせ(5.5): 地権者は「元の位置からの距離の合計」がいちばん短い置き方(照応の原則に忠実。希望は考えない)、
    // 保留地は標準的な場所(1㎡あたりの価値が 11 にいちばん近い場所)。分枝限定法で厳密に求める。
    var autoCache = null;
    function autoPlace() {
      if (autoCache) return JSON.parse(JSON.stringify(autoCache));
      var order = pieces.map(function (p) { return p.id; }).sort(function (a, b) { return cand[a].length - cand[b].length; });
      var lists = {}, minc = {};
      // 費用: 地権者は距離(やや遠いは 1,000,000 を足して、全員「近い」を最優先)、保留地は |価値 − 11| × 1,000(標準の場所を優先)
      function ac(k, x) { return byId[k].reserve ? x.cl.dist : x.cl.dist + (x.cl.level ? 1e6 : 0); }
      order.forEach(function (k) { lists[k] = cand[k].map(function (x) { return { x: x, v: ac(k, x) }; }).sort(function (a, b) { return a.v - b.v; }); minc[k] = lists[k].length ? lists[k][0].v : 0; });
      var rest = order.map(function (k, i) { return order.slice(i).reduce(function (a, j) { return a + minc[j]; }, 0); });
      rest.push(0);
      var best = null, bestV = Infinity, cur = {};
      (function rec(i, occ, v) {
        if (v + rest[i] >= bestV - 1e-9) return;
        if (i === order.length) { bestV = v; best = JSON.parse(JSON.stringify(cur)); return; }
        var pid = order[i], lst = lists[pid];
        for (var j = 0; j < lst.length; j++) {
          var x = lst[j].x, xv = lst[j].v;
          if (v + xv + rest[i + 1] >= bestV - 1e-9) break;
          if (!free(x.mask, occ)) continue;
          var occ2 = occ.slice(), r2;
          for (r2 = x.r; r2 < x.r + x.h; r2++) occ2[r2] |= x.mask[r2];
          cur[pid] = { c: x.c, r: x.r, w: x.w, h: x.h };
          rec(i + 1, occ2, v + xv);
          delete cur[pid];
        }
      })(0, maskOf({}), 0);
      autoCache = best;
      return JSON.parse(JSON.stringify(best));
    }
    // 上手な置き方(5.6-5。検査と結果のヒント用): 成立するか → 賛成人数 → 処分金の増減 の順に最もよい置き方を探す。
    //   人ごとの納得度 = おまかせの納得度 − 近さの減点 + 希望の点 ×(かなう − おまかせでかなう)(KUKAKU.plan.consent と同じ式)。
    //   賛成か反対かが置き方で変わる人の組み合わせをすべて試し、その人たちを賛成にできる置き方があるかを探索で確かめる。
    //   保留地は、そのうえで処分金がいちばん増える場所から順に、置けるものを選ぶ(1 個ずつ。近似)。ev = できごと(省略可)
    var bestCache = {};
    function bestPlace(ev) {
      var ek = ev && ev.opt !== undefined && ev.opt !== null ? ev.id + ':' + ev.opt : '-';
      if (bestCache[ek]) return JSON.parse(JSON.stringify(bestCache[ek]));
      var autoDz = evaluate(autoPlace()), c0 = PL.consent(roadId, parkId, level, null, ev, autoDz), o0 = PL.outlook(roadId, parkId, level, null, ev, autoDz);
      var baseBal = o0.balance - autoDz.saleDelta, PEN = PL.closePen;
      var good = {}, always = [], swing = [];
      owners.forEach(function (p, i) {
        var s0 = c0.people[i].score, aw = autoDz.wish[p.id] ? 1 : 0, ok = 0, ng = 0;
        good[p.id] = cand[p.id].map(function (x) {
          var sc = s0 - PEN[x.cl.level] + PL.wishVal(p.id, wishes[p.id].met(x), wishOk[p.id]) - PL.wishVal(p.id, !!aw, wishOk[p.id]), g = sc >= 50;
          if (g) ok++; else ng++;
          return g;
        });
        if (ok && !ng) always.push(p.id); else if (ok) swing.push(p.id);
      });
      var res = reserves.map(function (rv) { return cand[rv.id].map(function (x) { return { x: x, s: saleOf(rv, x) }; }).sort(function (a, b) { return b.s - a.s; }); });
      var best = null;
      function idxOf(pid, x) { return cand[pid].indexOf(x); }
      for (var m = (1 << swing.length) - 1; m >= 0; m--) {
        var need = {}, cntT = 0;
        swing.forEach(function (k, i) { if (m & (1 << i)) { need[k] = true; cntT++; } });
        var agree = always.length + cntT;
        if (best && best.success && agree < PL.needVotes) continue;
        if (best && !best.success && agree < best.agree && agree < PL.needVotes) continue;
        var flt = function (pid, x) { return !need[pid] || good[pid][idxOf(pid, x)]; };
        if (!solveWith(flt)) continue;
        var fixed = {}, okAll = true;
        reserves.forEach(function (rv, k) { // 保留地を、処分金の多い場所から順に固定していく
          if (!okAll) return;
          for (var j = 0; j < res[k].length; j++) {
            var x = res[k][j].x, b = JSON.parse(JSON.stringify(fixed));
            if (Object.keys(b).some(function (id) { var q = b[id]; return x.c < q.c + q.w && q.c < x.c + x.w && x.r < q.r + q.h && q.r < x.r + x.h; })) continue;
            b[rv.id] = { c: x.c, r: x.r, w: x.w, h: x.h };
            if (solveWith(flt, b)) { fixed = b; return; }
          }
          okAll = false;
        });
        if (!okAll) continue;
        var pl = solveWith(flt, fixed), sd = evaluate(pl).saleDelta;
        var cnd = { placed: pl, agree: agree, sale: sd, success: agree >= PL.needVotes && baseBal + sd >= 0 };
        if (!best || (cnd.success && !best.success) || (cnd.success === best.success && (cnd.agree > best.agree || (cnd.agree === best.agree && cnd.sale > best.sale)))) best = cnd;
      }
      bestCache[ek] = best.placed;
      return JSON.parse(JSON.stringify(best.placed));
    }

    var out = {
      adv: true, key: key, road: roadId, park: parkId, level: level, totalT: fin.totalT,
      cols: COLS, rows: ROWS, cell: CELL, x0: X0, y0: Y0, layout: rows, parkCols: parkCols,
      hRows: HROWS, vCol: VCOL, widths: { h: rd.widths.h, v: rd.widths.v },
      pieces: pieces, pieceById: byId, fixed: [], playerId: null,
      ch: ch, isRoad: isRoad, orients: orients, check: check, features: features, solve: solve, stuck: stuck, hint: hint,
      closeness: closeness, closenessAll: closenessAll, anySolution: anySolution, bestSolution: bestSolution, cand: cand, boardPoint: boardPoint,
      owners: owners, reserves: reserves, ratio: ratio, unitStd: UNIT_STD, unitSmall: UNIT_SMALL,
      spotInfo: spotInfo, unitAt: unitAt, rightOf: rightOf, areaAt: areaAt, dimsAt: dimsAt, wishOf: wishOf, evaluate: evaluate,
      solveWith: solveWith, autoPlace: autoPlace, bestPlace: bestPlace, parkDist: parkDist, wishOk: wishOk,
    };
    closeCache[key] = out;
    return out;
  }

  K.design = { homePx: HOME_PX, parkPx: PARK_PX, make: make, unitStd: UNIT_STD, unitSmall: UNIT_SMALL, saleK: SALE_K, resCells: RES_CELLS, nearPx: NEAR_PX, farPx: FAR_PX, dims: DIMS, cols: COLS, rows: ROWS, pxCol: PX_COL, pxRow: PX_ROW, centroid: centroid, toCell: toCell };
})(typeof window !== 'undefined' ? window : globalThis);
