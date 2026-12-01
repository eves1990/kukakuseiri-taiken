/*
 * 研修モード 事業計画(Sprint 7)のデータと計算。画面に依存しないので node でも検査できる。
 * 地権者モードの町(town-data.js)と同じ「ひだまり町」を使い、整理前の宅地の面積(1,067㎡)を土台にする。
 *
 * ---- 数値の定義(Sprint 8・9 でもこのまま使う)----
 * 道路の案 3 つ × 公園の案 3 つ。選んだ案から次の値が決まる。
 *   公共用地(㎡)   = 道路用地 + 公園用地(既存の道の分を除く、新しく必要になる分)
 *   公共減歩率(%)  = 公共用地 ÷ 整理前の宅地の面積 × 100 ……「10 分の 1 %」単位の整数 publicT で持つ
 *   工事費(万円)   = 道路工事費 + 公園工事費。道路工事費 = 道路用地 × 道路の単価、公園工事費 = 公園用地 × 公園の単価
 *   住みやすさ(1〜5)= 1 + 道路の点(最小限 0・標準 1・充実 2) + 公園の点(小 0・中 1・大 2)
 * 後続スプリント(Sprint 8 の収支)で使う値:
 *   保留地(㎡) = 整理前の宅地の面積 × 保留地減歩率(6 段階: 3 / 5 / 7 / 9 / 11 / 13 %)
 *   合算減歩率 = 公共減歩率 + 保留地減歩率(それぞれ「10 分の 1 %」の整数で足すので、表示でも必ず合う)
 *   収入(万円) = 保留地処分金(保留地 × 12 万円/㎡) + 補助金(1,700)
 *   支出(万円) = 工事費 + 移転補償費(公共用地 × 3 万円/㎡) + その他(調査設計・事務費 450)
 *   収支(万円) = 収入 − 支出
 */
(function (g) {
  'use strict';
  var K = (g.KUKAKU = g.KUKAKU || {});
  var D = K.town;

  var AREA = D.genpo.total.area; // 整理前の宅地の面積(㎡)。町全体 1,067㎡

  // 道路の案。area: 道路用地(㎡)、unitCost: 工事の単価(万円/㎡)、pts: 住みやすさの点
  // 標準 + 公園「中」の公共用地は 143 + 48 = 191㎡ で、地権者モード(Sprint 3)の町全体の公共減歩 191㎡(17.9%)と同じ。
  // 道路用地は図の道路の面積に比例させている(最小限 : 標準 : 充実 = 約 1 : 1.25 : 1.7)。
  var ROADS = [
    { id: 'min', area: 115, unitCost: 5.5, pts: 0, widths: { h: [4, 4, 4], v: 4 } },
    { id: 'std', area: 143, unitCost: 7.5, pts: 1, widths: { h: [4, 6, 4], v: 6 } },
    { id: 'rich', area: 196, unitCost: 10, pts: 2, widths: { h: [6, 8, 6], v: 8 } },
  ];
  // 公園の案。area: 公園用地(㎡)、unitCost: 工事の単価(万円/㎡)、w: 図での幅(large は街区いっぱい)
  var PARKS = [
    { id: 'small', area: 21, unitCost: 9, pts: 0, w: 36 },
    { id: 'mid', area: 48, unitCost: 9, pts: 1, w: 84 },
    { id: 'large', area: 86, unitCost: 9, pts: 2, w: 0 },
  ];
  var ROAD_BY = {}, PARK_BY = {};
  ROADS.forEach(function (r) { ROAD_BY[r.id] = r; });
  PARKS.forEach(function (p) { PARK_BY[p.id] = p; });

  // 保留地の段階(Sprint 8 で使う)。t: 保留地減歩率(10 分の 1 %)。7.0% は地権者モードの町(Sprint 3)の保留地 75㎡
  var RESERVE_T = [30, 50, 70, 90, 110, 130];
  var RESERVE_DEFAULT = 2;
  var FIN = { reservePrice: 12, subsidy: 1700, relocPerArea: 3, other: 450 }; // 万円/㎡・万円・万円/㎡・万円

  function tenths(area) { return Math.round(area / AREA * 1000); }

  // 選んだ案から決まる値
  function summary(roadId, parkId) {
    var r = ROAD_BY[roadId], p = PARK_BY[parkId];
    var pub = r.area + p.area;
    var cRoad = Math.round(r.area * r.unitCost), cPark = Math.round(p.area * p.unitCost);
    return {
      road: roadId, park: parkId, roadArea: r.area, parkArea: p.area, publicArea: pub,
      publicT: tenths(pub), baseArea: AREA,
      roadCost: cRoad, parkCost: cPark, construction: cRoad + cPark,
      roadPts: r.pts, parkPts: p.pts, livability: 1 + r.pts + p.pts,
    };
  }

  // 保留地の量と事業収支(Sprint 8 の画面で使う。いまは計算だけ)
  function finance(roadId, parkId, level) {
    var sm = summary(roadId, parkId);
    var resT0 = RESERVE_T[level];
    var resArea = Math.round(AREA * resT0 / 1000), resT = tenths(resArea);
    var sale = resArea * FIN.reservePrice, income = sale + FIN.subsidy;
    var reloc = Math.round(sm.publicArea * FIN.relocPerArea);
    var expense = sm.construction + reloc + FIN.other;
    return {
      level: level, reserveArea: resArea, reserveT: resT, publicT: sm.publicT, totalT: sm.publicT + resT,
      totalArea: sm.publicArea + resArea,
      sale: sale, subsidy: FIN.subsidy, income: income,
      construction: sm.construction, reloc: reloc, other: FIN.other, expense: expense,
      balance: income - expense,
    };
  }

  // ---- 地権者の納得度(Sprint 9)----
  // 8 人はひだまり町の地権者(town-data.js の土地 P1〜P8 と同じ人)。それぞれ「重視すること」が決まっている。
  //   納得度(0〜100)= base − a × (合算減歩率% − 20) + p × (公園の段階 − 1) + r × (道路の段階 − 1) を四捨五入し、0〜100 に収める
  //   公園の段階 = 小 0・中 1・大 2、道路の段階 = 最小限 0・標準 1・充実 2、合算減歩率 = finance() の totalT ÷ 10
  //   a = 減歩への敏感さ(面積重視は大きい)、p = 公園を大きくしたときの上がり方(公園重視だけ)、r = 道路を広くしたときの上がり方(広い道路重視だけ)
  //   表情は 5 段階: 80 以上=5 とても満足 / 65〜79=4 満足 / 50〜64=3 ぎりぎり賛成 / 35〜49=2 不満 / 34 以下=1 強い不満
  //   賛成 = 納得度が 50 以上(表情が 3 以上)。賛成が 6 人以上で「人数の条件」を満たす(組合施行・3 分の 2 以上を人数だけで簡略化)
  //   事業の成立 = 収支が 0 以上(赤字でない)かつ 賛成 6 人以上(Sprint 10 の判定で使う)
  var NEED_VOTES = 6;
  var PEOPLE = [
    { id: 'P1', owner: '青木', focus: 'home', base: 70, a: 2.4, p: 0, r: 0 },   // L 字形の土地。住み慣れた場所の近く
    { id: 'P2', owner: '石井', focus: 'area', base: 68, a: 4.0, p: 0, r: 0 },   // 整った形の土地。面積を減らしたくない
    { id: 'P3', owner: '上田', focus: 'area', base: 68, a: 3.6, p: 0, r: 0 },   // 細長い土地。面積を減らしたくない
    { id: 'P4', owner: '江口', focus: 'road', base: 62, a: 2.0, p: 0, r: 14 },  // 道に接しない土地。広い道路に面したい
    { id: 'P5', owner: '小野', focus: 'road', base: 66, a: 2.2, p: 0, r: 12 },  // 旗竿形の土地。広い道路に面したい
    { id: 'P6', owner: '加藤', focus: 'park', base: 64, a: 2.0, p: 14, r: 0 },  // 公園がほしい
    { id: 'P7', owner: '木村', focus: 'park', base: 68, a: 2.4, p: 12, r: 0 },  // 公園がほしい
    { id: 'P8', owner: '工藤', focus: 'home', base: 72, a: 2.8, p: 0, r: 0 },   // 3m 道路沿い。住み慣れた場所の近く
  ];
  var ROAD_IDX = { min: 0, std: 1, rich: 2 }, PARK_IDX = { small: 0, mid: 1, large: 2 };

  function faceLevel(score) { return score >= 80 ? 5 : score >= 65 ? 4 : score >= 50 ? 3 : score >= 35 ? 2 : 1; }

  // 選んだ案と保留地の段階から、8 人それぞれの納得度・表情・賛成か、賛成の人数を返す
  // 換地の近さによる減点(Sprint 12・自分で設計したとき)。cl = { 人の id: 0 近い | 1 やや遠い | 2 遠い }
  //   納得度 = (上の式)− CLOSE_PEN[近さ]。近い 0 / やや遠い 5 / 遠い 18 を引く。
  //   おまかせ(cl なし)は、全員を元の位置の近く(近い)に割り当てるので、減点なし(0)。
  var CLOSE_PEN = [0, 5, 18];
  // ---- 換地設計の影響 dz(Sprint 14)----
  // dz = { cl: { id: 近さ }, wish: { id: 希望がかなったか }, areas, units, saleDelta }(KUKAKU.design の evaluate が作る)。
  //   納得度 = (上の式)− CLOSE_PEN[近さ] + 希望の点(かなう: +WISH[id][0] / かなわない: −WISH[id][1] / この計画の盤に希望の場所がない: 0)
  //   修正 1 回目(検証の指摘 Critical 1・3): 「おまかせとの差」ではなく、希望がかなうかどうかだけで決まる絶対的な点にした。
  //   おまかせも同じ式で計算する(54 通りの平均で、おまかせでかなう希望は 8 人中 3.8 人)。だれでも希望をかなえれば納得度が上がる。
  //   照応の原則の範囲に希望の場所がない計画(例: 公園の近くを望む人の元の位置から公園が遠すぎる)では、だれが設計しても同じなので減点しない。
  //   面積重視の人も式(合算減歩率)はそのまま。面積の差は希望の点だけで表す(5.6-1)。
  //   保留地の置き場所は、収支に dz.saleDelta を足す(標準の場所 = 0。おまかせは標準の場所に置く)。
  //   dz に 'auto' を渡すと、おまかせの dz(autoDz)で計算する(画面では、ステップ③の見込みとおまかせの結果に使う)。
  //   dz を省略したときは、換地の影響を含まない「事業計画だけ」の値(Sprint 13 までと同じ式。検査と、計画どうしの比べ方に使う)。
  // WISH = 全員 かなう +14 / かなわない −8 の根拠(調整の試算と tests/check.js の Sprint 14 修正 1 回目の目標値):
  //   ・+14/−8(差 22): 設計で結果(成立・不成立)が変わる計画 22/54、賛成が 2 人以上増える計画 30、設計しても成立しない計画 29。
  //   ・+10/−6: 17/54(目標 20 に届かない)。+12/−8: 19/54。+12/−10: 20/54(余裕なし)。だから +14/−8。
  //   ・重視することは地権者にとっていちばん大事な条件なので、合算減歩率 4〜7% 分(1% で 2〜4)の重みにした。
  //   ・おまかせでかなう人 +14、かなわない人 −8 で、おまかせの平均の点は Sprint 13 とほぼ同じ(おまかせの成立は 12 通りのまま)。
  var WISH = {"P1":[14,8],"P2":[14,8],"P3":[14,8],"P4":[14,8],"P5":[14,8],"P6":[14,8],"P7":[14,8],"P8":[14,8]};
  var WISH_PTS = 14; // 代表値(画面の説明用)
  function wishVal(id, met, ok) { return met ? WISH[id][0] : ok === false ? 0 : -WISH[id][1]; }
  function autoDz(roadId, parkId, level) { var d = K.design.make(roadId, parkId, level); return d.evaluate(d.autoPlace()); }
  function consent(roadId, parkId, level, cl, ev, dz) {
    var totT = finance(roadId, parkId, level).totalT, tot = totT / 10, ri = ROAD_IDX[roadId], pi = PARK_IDX[parkId], agree = 0;
    var adj = evAdj(ev, roadId, parkId, level), az = dz ? autoDz(roadId, parkId, level) : null;
    if (dz === 'auto') dz = az;
    if (dz) cl = dz.cl;
    var people = PEOPLE.map(function (o) {
      var close = cl && cl[o.id] !== undefined && cl[o.id] !== null ? cl[o.id] : null, pen = close === null ? 0 : CLOSE_PEN[close];
      var wp = dz ? wishVal(o.id, !!dz.wish[o.id], dz.wishOk ? dz.wishOk[o.id] : true) : 0;
      var raw = o.base - o.a * (tot - 20) + o.p * (pi - 1) + o.r * (ri - 1) - pen + wp + (adj ? adj.con[o.id] : 0);
      var score = Math.max(0, Math.min(100, Math.round(raw)));
      var ok = score >= 50;
      if (ok) agree++;
      var row = { id: o.id, owner: o.owner, focus: o.focus, score: score, level: faceLevel(score), agree: ok, close: close, pen: pen };
      if (dz) { row.wish = !!dz.wish[o.id]; row.wishAuto = !!az.wish[o.id]; row.wishPts = wp; }
      return row;
    });
    return { people: people, agreeCount: agree, total: PEOPLE.length, need: NEED_VOTES, enough: agree >= NEED_VOTES, totalT: totT };
  }

  // ---- 事業途中のできごと(Sprint 13)----
  // ステップ③の決定のあとに、できごとが 1 つ起きる(「できごとあり」のとき)。4 種類 × 対応 3 つ。
  // 影響は、これまでの収支・納得度の計算に「上乗せ」するだけ(できごとなしのときは何も変わらない)。
  //   bal       収支への固定の増減(万円)。マイナスは支出増・収入減
  //   salePct   保留地処分金に対する割合(例: -0.15 は処分金が 15% 減る)
  //   constPct  工事費に対する割合(例: -0.12 は工事費が 12% 増える。+0.10 は 10% 減らせる)
  //   all       全員の納得度の増減 / focus  重視することごと(park 公園 / road 広い道路 / area 面積 / home 住み慣れた場所)の増減 / ids  特定の地権者の増減
  //   影響は、いま選んでいる計画(保留地の量・工事費)で金額が決まる。ここでは「選んだ対応の影響の合計」を持つ。
  var EVENTS = [
    { id: 'land', opts: [
      { id: 'sell', salePct: -0.15 },
      { id: 'wait', bal: -30, salePct: -0.05, all: -2 },
      { id: 'trim', salePct: -0.15, constPct: 0.10, focus: { park: -6, road: -6 } },
    ] },
    { id: 'cost', opts: [
      { id: 'pay', constPct: -0.12 },
      { id: 'scope', constPct: -0.04, focus: { park: -5, road: -5 } },
      { id: 'phase', bal: -30, constPct: -0.06, all: -2 },
    ] },
    { id: 'oppose', opts: [
      { id: 'talk', bal: -40, ids: { P2: -3, P3: -3 } },
      { id: 'care', bal: -150 },
      { id: 'push', all: -4, ids: { P2: -14, P3: -14 } }, // 説明を省くと不信が全員に広がる(標準+中+7% では賛成5人で不成立。話し合いなら6人で成立)
    ] },
    { id: 'relic', opts: [
      { id: 'dig', bal: -220, all: -1 },
      { id: 'avoid', bal: -90, focus: { road: -12 } },
      { id: 'grant', bal: -100, all: -2 },
    ] },
  ];
  var EVENT_BY = {};
  EVENTS.forEach(function (e) { EVENT_BY[e.id] = e; });
  function evOpt(ev) { // ev = { id, opt }。対応を選んでいなければ null
    if (!ev || ev.opt === undefined || ev.opt === null || !EVENT_BY[ev.id]) return null;
    return EVENT_BY[ev.id].opts.filter(function (o) { return o.id === ev.opt; })[0] || null;
  }
  // 選んだ対応の影響: { balance(万円・整数), con: { 地権者の id: 納得度の増減 } }。できごとなし・対応未選択なら null
  function evAdj(ev, roadId, parkId, level) {
    var o = evOpt(ev);
    if (!o) return null;
    var f = finance(roadId, parkId, level);
    var con = {};
    PEOPLE.forEach(function (p) { con[p.id] = (o.all || 0) + (o.focus && o.focus[p.focus] ? o.focus[p.focus] : 0) + (o.ids && o.ids[p.id] ? o.ids[p.id] : 0); });
    return { balance: Math.round((o.bal || 0) + (o.salePct || 0) * f.sale + (o.constPct || 0) * f.construction), con: con };
  }
  // 次に出すできごとを選ぶ。history = これまでに出たできごとの id(古い順)。
  //   直前と同じものは出さない(= 2 回続けて同じにならない → 3 回遊べば必ず 2 種類以上)。
  //   そのうえで、最近の 8 回であまり出ていないものを優先し、同じ優先度の中から rnd() で選ぶ。
  function pickEvent(history, rnd) {
    var last = history.length ? history[history.length - 1] : null, recent = history.slice(-8), best = null, pool = [];
    EVENTS.forEach(function (e) {
      if (e.id === last) return;
      var n = recent.filter(function (x) { return x === e.id; }).length;
      if (best === null || n < best) { best = n; pool = [e.id]; } else if (n === best) pool.push(e.id);
    });
    return pool[Math.floor((rnd ? rnd() : Math.random()) * pool.length) % pool.length];
  }
  // 影響の表示用: 納得度の増減を「同じ増減の人」ごとにまとめる。[{ delta, ids: [...] }]。増減なしの人は含めない
  function evConsentGroups(adj) {
    var by = {}, out = [];
    PEOPLE.forEach(function (p) { var d = adj.con[p.id]; if (d) (by[d] = by[d] || []).push(p.id); });
    Object.keys(by).map(Number).sort(function (a, b) { return a - b; }).forEach(function (d) { out.push({ delta: d, ids: by[d] }); });
    return out;
  }

  // 収支と賛成人数をあわせた見方(Sprint 10 の結果判定でも使う)
  function outlook(roadId, parkId, level, cl, ev, dz) {
    if (dz === 'auto') dz = autoDz(roadId, parkId, level);
    var f = finance(roadId, parkId, level), c = consent(roadId, parkId, level, cl, ev, dz), adj = evAdj(ev, roadId, parkId, level);
    var bal = f.balance + (adj ? adj.balance : 0) + (dz ? dz.saleDelta : 0);
    return { balance: bal, deficit: bal < 0, agreeCount: c.agreeCount, shortage: !c.enough, success: bal >= 0 && c.enough };
  }

  // ---- 換地設計(おまかせ)と結果の判定(Sprint 10)----
  // 換地の自動配置(おまかせ): ステップ②のプレビューと同じ「整理後の町」の区画(layout())の中から、
  // 8 人それぞれに 1 区画を割り当てる。割り当ては「元の土地の中心から新しい区画の中心までの距離の合計がいちばん短くなる」組み合わせ
  // (照応の原則: 元の位置の近くに)を、全部の組み合わせから求める(区画は 14〜16 個なので、ビット列の動的計画で厳密に解ける)。
  // 割り当てられなかった区画は「ほかの区画」(保留地などにあてる区画のイメージ)。図は模式図で、距離は図の上の長さ(px)。
  var autoCache = {};
  function centroidOf(pts) { // 多角形の重心(元の町の座標)
    var s = 0, cx = 0, cy = 0;
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length], f = a[0] * b[1] - b[0] * a[1];
      s += f; cx += (a[0] + b[0]) * f; cy += (a[1] + b[1]) * f;
    }
    return [cx / (3 * s), cy / (3 * s)];
  }
  function autoLayout(roadId, parkId) {
    var key = roadId + '/' + parkId;
    if (autoCache[key]) return autoCache[key];
    var lay = layout(roadId, parkId), lots = lay.lots, nL = lots.length, nP = PEOPLE.length;
    var homes = PEOPLE.map(function (o) { return D.parcels.filter(function (p) { return p.id === o.id; })[0]; });
    var hc = homes.map(function (p) { return centroidOf(p.points); });
    var cost = hc.map(function (h) {
      return lots.map(function (l) { return Math.hypot(l.x + l.w / 2 - h[0], l.y + l.h / 2 - h[1]); });
    });
    // dp[i][mask] = 人 0..i-1 に、mask の区画を割り当てたときの最小の距離の合計
    var INF = 1e18, dp = [], choice = [], i, mask, j;
    for (i = 0; i <= nP; i++) { dp.push(new Float64Array(1 << nL).fill(INF)); choice.push(new Int8Array(1 << nL).fill(-1)); }
    dp[0][0] = 0;
    for (i = 0; i < nP; i++) for (mask = 0; mask < (1 << nL); mask++) {
      if (dp[i][mask] >= INF) continue;
      for (j = 0; j < nL; j++) {
        if (mask & (1 << j)) continue;
        var m2 = mask | (1 << j), v = dp[i][mask] + cost[i][j];
        if (v < dp[i + 1][m2] - 1e-9) { dp[i + 1][m2] = v; choice[i + 1][m2] = j; }
      }
    }
    var bestMask = -1, bestV = INF;
    for (mask = 0; mask < (1 << nL); mask++) if (dp[nP][mask] < bestV) { bestV = dp[nP][mask]; bestMask = mask; }
    var pick = new Array(nP), m = bestMask;
    for (i = nP; i >= 1; i--) { j = choice[i][m]; pick[i - 1] = j; m &= ~(1 << j); }
    var used = {};
    var assign = PEOPLE.map(function (o, k) {
      var l = lots[pick[k]], d = cost[k][pick[k]];
      used[l.id] = true;
      return {
        id: o.id, owner: o.owner, n: k + 1, lot: l, home: hc[k], outline: homes[k].points, dist: d,
        near: d < 35 ? 0 : 1, // 0=ほぼ同じ場所 1=すぐ近く(となりの区画など)。図の上の長さで分ける
      };
    });
    autoCache[key] = {
      lay: lay, assign: assign, others: lots.filter(function (l) { return !used[l.id]; }),
      totalDist: assign.reduce(function (a, x) { return a + x.dist; }, 0),
    };
    return autoCache[key];
  }
  // 整理後の面積(㎡): 全員が同じ合算減歩率で土地を出すので、整理前の面積 ×(1 − 合算減歩率)
  function areaAfter(parcelArea, totalT) { return Math.round(parcelArea * (1000 - totalT) / 1000); }

  // 結果の判定。成立の条件は outlook() と同じ(収支 0 以上 かつ 賛成 6 人以上)
  //   判定: success(事業成立) / deficit(不成立・赤字) / shortage(不成立・賛成不足) / both(不成立・赤字かつ賛成不足)
  //   星(1〜3)の決め方。画面では星の数と一言の文字でも示す
  //     収支         : 赤字=1、黒字で 300 万円未満=2、300 万円以上=3
  //     地権者の納得 : 賛成 5 人以下=1、6 人=2、7 人以上=3
  //     住みやすさ   : 5 段階の 1〜2=1、3=2、4〜5=3
  var STAR_BAL = 300;
  function starBalance(b) { return b < 0 ? 1 : b < STAR_BAL ? 2 : 3; }
  function starConsent(n) { return n < NEED_VOTES ? 1 : n === NEED_VOTES ? 2 : 3; }
  function starLive(n) { return n <= 2 ? 1 : n === 3 ? 2 : 3; }
  // cl: 自分で設計したときの近さ(Sprint 12)。autoAgree = おまかせなら賛成は何人か、designShort = 賛成不足が「換地の置き方」のせいか
  // ev: 事業途中のできごと(Sprint 13)。できごとの影響は、収支・納得度に上乗せして数える(ev なしなら従来と同じ)
  //   evDeficit / evShort = 「できごとがなければ」赤字でない / 賛成不足でないのに、できごとの影響でそうなった
  // dz: 換地設計の影響(Sprint 14)
  function rate(roadId, parkId, level, cl, ev, dz) {
    var o = outlook(roadId, parkId, level, cl, ev, dz), sm = summary(roadId, parkId), f = finance(roadId, parkId, level);
    var oa = cl || dz ? outlook(roadId, parkId, level, undefined, ev, dz ? 'auto' : undefined) : o;
    var hasEv = !!evOpt(ev), ob = hasEv ? outlook(roadId, parkId, level, cl, null, dz) : o;
    var verdict = o.success ? 'success' : o.deficit && o.shortage ? 'both' : o.deficit ? 'deficit' : 'shortage';
    return {
      verdict: verdict, success: o.success, deficit: o.deficit, shortage: o.shortage,
      balance: o.balance, agreeCount: o.agreeCount, livability: sm.livability, totalT: f.totalT,
      autoAgree: oa.agreeCount, autoSuccess: oa.success, designShort: o.shortage && !oa.shortage,
      hasEvent: hasEv, baseBalance: ob.balance, baseAgree: ob.agreeCount, baseSuccess: ob.success,
      evDeficit: hasEv && o.deficit && !ob.deficit, evShort: hasEv && o.shortage && !ob.shortage,
      stars: { balance: starBalance(o.balance), consent: starConsent(o.agreeCount), live: starLive(sm.livability) },
    };
  }
  // おまかせでは成立しないが、換地の置き方を工夫すれば(KUKAKU.design の bestPlace)成立するときの、その置き方と結果。それ以外は null
  function designRescue(roadId, parkId, level, ev) {
    if (outlook(roadId, parkId, level, undefined, ev, 'auto').success) return null;
    var d = K.design.make(roadId, parkId, level), pl = d.bestPlace(ev), z = d.evaluate(pl), o = outlook(roadId, parkId, level, null, ev, z);
    return o.success ? { placed: pl, dz: z, agreeCount: o.agreeCount, balance: o.balance } : null;
  }
  // 改善のヒント: 成立する組み合わせのうち、いまの案からの変更がいちばん少ないもの(変える項目の数 → 住みやすさの高さ → 保留地の段階の差の小ささ。道路・公園を削る案より、保留地の調整を先に勧める)
  // 戻り値 { road, park, level, changes: ['reserve' | 'park' | 'road', ...], balance, agreeCount }。成立する組み合わせがなければ null
  // mode = 'auto': 換地はおまかせとして判定する(画面の結果から呼ぶとき)。省略時は事業計画だけの値
  function advice(roadId, parkId, level, ev, mode) {
    var best = null;
    ROADS.forEach(function (r) { PARKS.forEach(function (p) { RESERVE_T.forEach(function (t, lv) {
      var o = outlook(r.id, p.id, lv, undefined, ev, mode);
      if (!o.success) return;
      var ch = [];
      if (lv !== level) ch.push('reserve');
      if (p.id !== parkId) ch.push('park');
      if (r.id !== roadId) ch.push('road');
      if (!ch.length) return;
      var cand = { road: r.id, park: p.id, level: lv, changes: ch, balance: o.balance, agreeCount: o.agreeCount, diff: Math.abs(lv - level), live: 1 + r.pts + p.pts };
      if (!best || ch.length < best.changes.length || (ch.length === best.changes.length && (cand.live > best.live || (cand.live === best.live && cand.diff < best.diff)))) best = cand;
    }); }); });
    return best;
  }

  // 講評(最大 3 文)・改善のヒント(成立のときは実務のポイント)・説明に使えるひとことの文面。文言は texts.js の result
  function yenN(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function adviceParts(ad, nowLevel) { // 改善のヒント: いまの案からの変更を、文章の部分にする
    var T = K.texts, R5 = T.result, n = ad.changes.length, parts = [];
    ad.changes.forEach(function (c, i) {
      var last = i === n - 1, x = (RESERVE_T[ad.level] / 10).toFixed(0), up = ad.level > nowLevel;
      if (c === 'reserve') parts.push(last ? R5.adviceLast[up ? 'reserveUp' : 'reserveDown'].replace('{x}', x) : (up ? R5.adviceReserveUp : R5.adviceReserveDown).replace('{x}', x));
      else if (c === 'park') parts.push((last ? R5.adviceLast.park : R5.advicePark).replace('{p}', T.plan.parks[ad.park].sub));
      else parts.push((last ? R5.adviceLast.road : R5.adviceRoad).replace('{r}', T.plan.roads[ad.road].name));
    });
    return parts.join('、');
  }
  function nameList(ids) { // 3 人まで名前、それより多いときは人数
    var names = ids.map(function (id) { return PEOPLE.filter(function (o) { return o.id === id; })[0].owner; });
    return names.length <= 3 ? names.join('・') + 'さん' : names.length + '人の地権者';
  }
  // 自分で設計したときの「換地設計について」の一文
  function designLine(r, cl) {
    var DR = K.texts.design.review, far = [], mid = [];
    PEOPLE.forEach(function (o) { if (cl[o.id] === 2) far.push(o.id); else if (cl[o.id] === 1) mid.push(o.id); });
    var same = r.agreeCount === r.autoAgree, t;
    if (!far.length && !mid.length) t = DR.allNear;
    else if (far.length && mid.length) t = same ? DR.farMidSame : DR.farMid;
    else if (far.length) t = same ? DR.farSame : DR.far;
    else t = same ? DR.midSame : DR.mid;
    return t.replace('{x}', nameList(far.length ? far : mid)).replace('{m}', mid.length).replace('{a}', r.autoAgree).replace('{n}', r.agreeCount);
  }
  // 自分で設計したとき(Sprint 14・dz あり)の「換地設計について」の一文: 希望がかなった人数・保留地の処分金・賛成人数
  function designLineDz(r, dz, roadId, parkId, level) {
    var DR = K.texts.design.review, az = autoDz(roadId, parkId, level);
    var w = PEOPLE.filter(function (o) { return dz.wish[o.id]; }).length, wa = PEOPLE.filter(function (o) { return az.wish[o.id]; }).length;
    var t = r.agreeCount === r.autoAgree ? DR.dzSame : DR.dz;
    return t.replace('{w}', w).replace('{wa}', wa).replace('{s}', signedYen(dz.saleDelta - az.saleDelta)).replace('{a}', r.autoAgree).replace('{n}', r.agreeCount);
  }
  // ---- できごと(Sprint 13)の表示用の値と文面 ----
  function signedYen(n) { return (n > 0 ? '+' : n < 0 ? '−' : '±') + yenN(Math.abs(n)) + K.texts.reserve.yen; } // +120万円 / −120万円(符号と文字で示す)
  function evNames(ids, many) { // 4 人まで名前、それより多いときは人数(ほかの人がいるときは「ほかの○人」)
    if (ids.length === PEOPLE.length) return K.texts.event.everyone;
    if (ids.length <= 4) return nameList4(ids);
    return many ? K.texts.event.others.replace('{n}', ids.length) : ids.length + '人';
  }
  function nameList4(ids) { return ids.map(function (id) { return PEOPLE.filter(function (o) { return o.id === id; })[0].owner + 'さん'; }).join('・'); }
  function evConsentText(adj) { // 納得度の変化: 「全員 −3」「石井さん・上田さん −14、ほかの6人 −2」。変化がなければ「変わらない」
    var g = evConsentGroups(adj);
    if (!g.length) return K.texts.event.consentNone;
    return g.map(function (x) { return evNames(x.ids, g.length > 1) + ' ' + (x.delta > 0 ? '+' : '−') + Math.abs(x.delta); }).join('、');
  }
  // 選んだ対応の影響(できごとの画面と結果の講評で共通)。ev の対応を選んでいなければ null
  function evEffect(roadId, parkId, level, cl, ev, dz) {
    if (!evOpt(ev)) return null;
    var r = rate(roadId, parkId, level, cl, ev, dz), adj = evAdj(ev, roadId, parkId, level);
    return {
      id: ev.id, opt: ev.opt, adj: adj, rate: r,
      balBefore: r.baseBalance, balAfter: r.balance, dBalance: adj.balance, dText: signedYen(adj.balance),
      agreeBefore: r.baseAgree, agreeAfter: r.agreeCount, consentText: evConsentText(adj),
    };
  }
  // 成立しないとき、できごとへの対応を変えれば(計画・換地はそのまま)成立する対応。いちばん余裕のあるもの。なければ null
  function evAlternative(roadId, parkId, level, cl, ev, dz) {
    var best = null;
    EVENT_BY[ev.id].opts.forEach(function (o) {
      if (o.id === ev.opt) return;
      var x = outlook(roadId, parkId, level, cl, { id: ev.id, opt: o.id }, dz);
      if (!x.success) return;
      if (!best || x.agreeCount > best.agreeCount || (x.agreeCount === best.agreeCount && x.balance > best.balance)) best = { opt: o.id, balance: x.balance, agreeCount: x.agreeCount };
    });
    return best;
  }
  function eventBlock(roadId, parkId, level, cl, ev, dz) { // 結果画面「できごとについて」: 起きたこと・対応の一文と、影響の一文
    var ET = K.texts.event, RT = ET.result, e = evEffect(roadId, parkId, level, cl, ev, dz), r = e.rate, def = ET.events[ev.id];
    var tail = r.success ? RT.tailOk : r.evDeficit && r.evShort ? RT.tailBoth : r.evDeficit ? RT.tailDeficit : r.evShort ? RT.tailShort : RT.tailBefore;
    return {
      id: ev.id, opt: ev.opt, heading: RT.heading,
      line: RT.line.replace('{e}', def.title).replace('{o}', def.opts[ev.opt].name),
      effect: RT.effect.replace('{d}', e.dText).replace('{a}', e.agreeBefore).replace('{n}', e.agreeAfter) + tail,
      money: e.dText, consent: e.consentText, balAfter: e.balAfter, agreeBefore: e.agreeBefore, agreeAfter: e.agreeAfter,
    };
  }
  function reviewTexts(roadId, parkId, level, cl, ev, dz) {
    var R5 = K.texts.result, r = rate(roadId, parkId, level, cl, ev, dz), v = r.verdict, ET = K.texts.event;
    var self = !!(cl || (dz && dz !== 'auto')), clx = dz && dz !== 'auto' ? dz.cl : cl;
    var pens = self && PEOPLE.some(function (o) { return clx[o.id] === 1 || clx[o.id] === 2; });
    var vars = { b: yenN(Math.abs(r.balance)), n: r.agreeCount, t: (r.totalT / 10).toFixed(1) };
    var f = function (t) { return t.replace(/\{([a-z])\}/g, function (m, k) { return vars[k]; }); };
    var s2;
    // 原因が「換地の置き方」(designShort)・「できごと」(evDeficit / evShort)のときは、その専用の文にする。換地を優先
    var causeKey = null;
    if (v !== 'success') {
      if (r.designShort && (v === 'shortage' || v === 'both')) causeKey = v + 'Design';
      else if (v === 'shortage' && r.evShort) causeKey = 'shortageEvent';
      else if (v === 'deficit' && r.evDeficit) causeKey = 'deficitEvent';
      else if (v === 'both' && (r.evDeficit || r.evShort)) causeKey = 'bothEvent';
    }
    if (v === 'success') s2 = r.stars.live === 1 ? (ROAD_BY[roadId].pts === 0 && PARK_BY[parkId].pts === 0 ? R5.review2.successLive : PARK_BY[parkId].pts === 0 ? R5.review2.successLivePark : R5.review2.successLiveRoad) : r.stars.consent === 2 ? R5.review2.successConsent : r.stars.balance === 2 ? R5.review2.successBalance : R5.review2.success;
    else s2 = R5.review2[causeKey || v];
    // 説明に使えるひとこと: 住みやすさ星 1 の成立は、案ごとに言い分ける(道路・公園とも控えめ / 公園が小さな広場 / 道路が幅 4m)
    var sayKey = causeKey || v;
    if (v === 'success' && r.stars.live === 1) sayKey = ROAD_BY[roadId].pts === 0 && PARK_BY[parkId].pts === 0 ? 'successLive' : PARK_BY[parkId].pts === 0 ? 'successLivePark' : 'successLiveRoad';
    var out = { verdict: v, sentences: [f(R5.review1[v]), f(s2)], say: f(R5.says[sayKey]), advice: null };
    if (dz && dz !== 'auto') { out.designLine = designLineDz(r, dz, roadId, parkId, level); out.designPens = pens; }
    else if (cl) { out.designLine = designLine(r, cl); out.designPens = pens; }
    if (r.hasEvent) out.event = eventBlock(roadId, parkId, level, cl, ev, dz);
    if (v === 'success') { out.hintLabel = R5.hintLabelOk; out.hint = R5.review3Ok; }
    else {
      var ad = advice(roadId, parkId, level, ev, dz ? 'auto' : undefined), alt = r.hasEvent ? evAlternative(roadId, parkId, level, cl, ev, dz) : null;
      out.advice = ad;
      out.hintLabel = R5.hintLabelFail;
      var rescue = !dz || (self && r.autoSuccess) ? null : designRescue(roadId, parkId, level, ev); // 設計のヒントは、換地を扱う画面(dz あり)だけ
      if (self && r.autoSuccess) { // 計画はそのままで、換地を「おまかせ」にすれば成立する(換地の置き方が原因)
        out.advice = null; out.hintAuto = true;
        out.hint = K.texts.design.review.hintAuto.replace('{n}', r.autoAgree);
      } else if (rescue) { // 計画はそのままで、換地の置き方を工夫すれば成立する(Sprint 14・設計書 5.6-5)
        out.advice = null; out.hintDesign = rescue;
        out.hint = K.texts.design.review.hintDesign.replace('{n}', rescue.agreeCount).replace('{bal}', R5.hintBalance.replace('{x}', yenN(rescue.balance))).replace('{l}', r.hasEvent ? ET.hintSame : '');
        if (alt) { out.hint += ET.hintAlt.replace('{o}', ET.events[ev.id].opts[alt.opt].name); out.hintEventAlt = alt; }
        else if (r.hasEvent) out.hint += ET.hintNoAlt;
      } else if (ad) {
        out.hint = R5.hintFmt.replace('{c}', adviceParts(ad, level)).replace('{bal}', R5.hintBalance.replace('{x}', yenN(ad.balance))).replace('{n}', ad.agreeCount).replace('{l}', (ad.live < r.livability ? (starLive(ad.live) === 1 ? R5.hintLiveLow : R5.hintLiveDown) : '') + (pens ? K.texts.design.review.hintAssume : '') + (r.hasEvent ? ET.hintSame : ''));
        if (alt) { out.hint += ET.hintAlt.replace('{o}', ET.events[ev.id].opts[alt.opt].name); out.hintEventAlt = alt; }
        else if (r.hasEvent) out.hint += ET.hintNoAlt; // どの対応に変えても、この計画のままでは成立しない(evAlternative が null)
      } else if (alt) { // 計画をどう変えても成立しないが、できごとへの対応を変えれば成立する
        out.hint = ET.hintOnly.replace('{o}', ET.events[ev.id].opts[alt.opt].name).replace('{bal}', R5.hintBalance.replace('{x}', yenN(alt.balance))).replace('{n}', alt.agreeCount);
        out.hintEventAlt = alt;
      } else out.hint = '';
    }
    return out;
  }

  // ---- 整理後の町のプレビュー(図の形)----
  // 地権者モードの町と同じ枠(0 0 360 456、地区は 10,10 から 340×420)に、道路・公園・区画を長方形で配置する。
  // 道は 4 px = 1m。横の道 3 本は地区の端から端まで、縦の道は 1 本を横の道の間で区切って置く。
  var X0 = 10, X1 = 350, Y0 = 10, Y1 = 430, PX_PER_M = 4, HY = [108, 204, 316], VX = 180;

  function layout(roadId, parkId) {
    var r = ROAD_BY[roadId], p = PARK_BY[parkId];
    var hw = r.widths.h.map(function (m) { return m * PX_PER_M; }), vw = r.widths.v * PX_PER_M;
    var roads = [], lots = [], park = null, i;
    HY.forEach(function (cy, k) {
      roads.push({ id: 'H' + k, dir: 'h', m: r.widths.h[k], x: X0, y: cy - hw[k] / 2, w: X1 - X0, h: hw[k] });
    });
    var bands = [[Y0, HY[0] - hw[0] / 2], [HY[0] + hw[0] / 2, HY[1] - hw[1] / 2], [HY[1] + hw[1] / 2, HY[2] - hw[2] / 2], [HY[2] + hw[2] / 2, Y1]];
    bands.forEach(function (b, k) {
      roads.push({ id: 'V' + k, dir: 'v', m: r.widths.v, x: VX - vw / 2, y: b[0], w: vw, h: b[1] - b[0] });
    });
    var sides = [[X0, VX - vw / 2], [VX + vw / 2, X1]], n = 0;
    function addLots(x0, x1, y0, y1) { // 幅 80 くらいずつに割る
      var w = x1 - x0;
      if (w <= 0.5) return;
      var cnt = Math.max(1, Math.round(w / 80));
      for (var c = 0; c < cnt; c++) lots.push({ id: 'L' + (++n), x: x0 + w * c / cnt, y: y0, w: w / cnt, h: y1 - y0 });
    }
    bands.forEach(function (b, k) {
      sides.forEach(function (sd, j) {
        if (k === 3 && j === 0) { // 下の左の街区に公園をとる(横の道に面する)
          var pw = p.w || (sd[1] - sd[0]);
          park = { x: sd[0], y: b[0], w: pw, h: b[1] - b[0] };
          addLots(sd[0] + pw, sd[1], b[0], b[1]);
        } else addLots(sd[0], sd[1], b[0], b[1]);
      });
    });
    return { viewBox: [0, 0, 360, 440], district: [X0, Y0, X1 - X0, Y1 - Y0], roads: roads, lots: lots, park: park, vx: VX, hy: HY };
  }

  // 図の検査(行き止まり・道に接しない区画・面積の整合)
  function seg(a0, a1, b0, b1) { return Math.min(a1, b1) - Math.max(a0, b0); } // 2 つの区間が重なる長さ
  function touchLen(a, b) { // 長方形 a, b が辺で接している長さ(接していなければ 0)
    var e = 0.5;
    if (Math.abs(a.x + a.w - b.x) < e || Math.abs(b.x + b.w - a.x) < e) { var o = seg(a.y, a.y + a.h, b.y, b.y + b.h); if (o > 0) return o; }
    if (Math.abs(a.y + a.h - b.y) < e || Math.abs(b.y + b.h - a.y) < e) { var o2 = seg(a.x, a.x + a.w, b.x, b.x + b.w); if (o2 > 0) return o2; }
    return 0;
  }
  function overlapArea(a, b) {
    var w = seg(a.x, a.x + a.w, b.x, b.x + b.w), h = seg(a.y, a.y + a.h, b.y, b.y + b.h);
    return w > 0 && h > 0 ? w * h : 0;
  }
  function verify(lay) {
    var d = { x: lay.district[0], y: lay.district[1], w: lay.district[2], h: lay.district[3] };
    var all = lay.roads.concat(lay.lots, lay.park ? [lay.park] : []);
    var overlap = 0, i, j;
    for (i = 0; i < all.length; i++) for (j = i + 1; j < all.length; j++) overlap += overlapArea(all[i], all[j]);
    var sum = all.reduce(function (a, q) { return a + q.w * q.h; }, 0);
    // 行き止まり: 道の両端が、地区の端または別の道につながっていない場所
    var deadEnds = 0;
    lay.roads.forEach(function (rd) {
      var ends = rd.dir === 'h'
        ? [{ x: rd.x, y: rd.y, w: 0, h: rd.h, edge: Math.abs(rd.x - d.x) < 0.5 }, { x: rd.x + rd.w, y: rd.y, w: 0, h: rd.h, edge: Math.abs(rd.x + rd.w - (d.x + d.w)) < 0.5 }]
        : [{ x: rd.x, y: rd.y, w: rd.w, h: 0, edge: Math.abs(rd.y - d.y) < 0.5 }, { x: rd.x, y: rd.y + rd.h, w: rd.w, h: 0, edge: Math.abs(rd.y + rd.h - (d.y + d.h)) < 0.5 }];
      ends.forEach(function (e) {
        if (e.edge) return;
        var joined = lay.roads.some(function (o) { return o !== rd && touchLen(e, o) > 0; });
        if (!joined) deadEnds++;
      });
    });
    var noRoad = lay.lots.filter(function (l) {
      return !lay.roads.some(function (rd) { return touchLen(l, rd) >= 8; });
    }).length;
    var parkAccess = lay.park ? lay.roads.some(function (rd) { return touchLen(lay.park, rd) >= 8; }) : false;
    return {
      deadEnds: deadEnds, noRoad: noRoad, parks: lay.park ? 1 : 0, parkAccess: parkAccess, lots: lay.lots.length,
      minRoad: Math.min.apply(null, lay.roads.map(function (rd) { return rd.m; })),
      overlap: Math.round(overlap * 100) / 100, gap: Math.round((d.w * d.h - sum) * 100) / 100,
      roadPx: lay.roads.reduce(function (a, q) { return a + q.w * q.h; }, 0), parkPx: lay.park ? lay.park.w * lay.park.h : 0,
    };
  }

  K.plan = {
    area: AREA, roads: ROADS, parks: PARKS, roadBy: ROAD_BY, parkBy: PARK_BY,
    reserveT: RESERVE_T, reserveDefault: RESERVE_DEFAULT, fin: FIN,
    defaultPlan: { road: 'std', park: 'mid' },
    summary: summary, finance: finance, layout: layout, verify: verify,
    people: PEOPLE, needVotes: NEED_VOTES, consent: consent, outlook: outlook, faceLevel: faceLevel,
    wishPts: WISH_PTS, wish: WISH, wishVal: wishVal, autoDz: autoDz, designRescue: designRescue,
    autoLayout: autoLayout, areaAfter: areaAfter, rate: rate, advice: advice, closePen: CLOSE_PEN, reviewTexts: reviewTexts, starBal: STAR_BAL,
    events: EVENTS, eventBy: EVENT_BY, evAdj: evAdj, evEffect: evEffect, evAlternative: evAlternative, pickEvent: pickEvent, evOpt: evOpt, signedYen: signedYen,
  };
})(typeof window !== 'undefined' ? window : globalThis);
