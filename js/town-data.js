/*
 * 整理前の町「ひだまり町」のデータ。
 * 座標は SVG の viewBox(0 0 360 440)上の値。1 座標単位² = AREA_SCALE ㎡ とする模式図。
 * 実在の地区・人物とは無関係の架空データ。
 */
(function (g) {
  'use strict';
  g.KUKAKU = g.KUKAKU || {};

  var AREA_SCALE = 0.015; // 座標² → ㎡
  var BASE_UNIT_PRICE = 10; // 万円/㎡(整った形・道幅4mの土地を 0.9 倍で 9.0 とする基準)
  var ROAD_FACTOR = { none: 0.6, 2.5: 0.75, 3: 0.8, 4: 0.9 };
  var POOR_SHAPE_FACTOR = 0.85;
  var PLAYER_PARCEL_ID = 'P5'; // 地権者モードでの「あなた」の土地(旗竿形)

  // 道(帯状)。deadEnd: 行き止まりの端の位置(マーカー・ラベル用)
  var roads = [
    { id: 'M', width: 4, rect: [10, 196, 340, 16], name: '町の通り' },
    { id: 'Ra', width: 3, rect: [172, 100, 12, 96], name: '細い道A', deadEnd: { x: 178, y: 100, labelX: 166, labelY: 90, anchor: 'start' } },
    { id: 'Rb', width: 3, rect: [252, 212, 12, 118], name: '細い道B', deadEnd: { x: 258, y: 330, labelX: 352, labelY: 350, anchor: 'end' } },
    { id: 'Rc', width: 2.5, rect: [96, 212, 10, 68], name: '細い道C', deadEnd: { x: 101, y: 280, labelX: 88, labelY: 296, anchor: 'start' } },
  ];

  // 土地。shape: 'good' | 'poor'。shapeNote: 使いにくい形の種類
  var parcels = [
    { id: 'P1', owner: '青木', shape: 'poor', shapeNote: 'L字形', roadWidth: 4,
      points: [[10, 60], [60, 60], [60, 120], [160, 120], [160, 196], [10, 196]], label: [85, 160] },
    { id: 'P2', owner: '石井', shape: 'good', roadWidth: 4,
      points: [[184, 100], [270, 100], [270, 196], [184, 196]], label: [227, 148] },
    { id: 'P3', owner: '上田', shape: 'poor', shapeNote: '細長い', roadWidth: 4,
      points: [[280, 30], [340, 30], [340, 196], [280, 196]], label: [310, 113] },
    { id: 'P4', owner: '江口', shape: 'good', roadWidth: null,
      points: [[70, 20], [160, 20], [160, 100], [70, 100]], label: [115, 60] },
    { id: 'P5', owner: '小野', shape: 'poor', shapeNote: '旗竿形', roadWidth: 4,
      points: [[40, 212], [54, 212], [54, 240], [86, 240], [86, 320], [10, 320], [10, 240], [40, 240]], label: [48, 282] },
    { id: 'P6', owner: '加藤', shape: 'good', roadWidth: 4,
      points: [[106, 212], [240, 212], [240, 272], [106, 272]], label: [173, 244] },
    { id: 'P7', owner: '木村', shape: 'good', roadWidth: 4,
      points: [[264, 212], [340, 212], [340, 300], [264, 300]], label: [302, 256] },
    { id: 'P8', owner: '工藤', shape: 'good', roadWidth: 3,
      points: [[160, 310], [252, 310], [252, 420], [160, 420]], label: [206, 365] },
  ];

  function polygonArea(pts) {
    var s = 0;
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length];
      s += a[0] * b[1] - b[0] * a[1];
    }
    return Math.abs(s) / 2;
  }

  function round1(x) { return Math.round(x * 10) / 10; }

  // 土地ごとの表示用の値を計算する
  parcels.forEach(function (p) {
    p.area = Math.round(polygonArea(p.points) * AREA_SCALE); // ㎡
    var rf = ROAD_FACTOR[p.roadWidth === null ? 'none' : p.roadWidth];
    var sf = p.shape === 'poor' ? POOR_SHAPE_FACTOR : 1;
    p.unitPrice = round1(BASE_UNIT_PRICE * rf * sf); // 万円/㎡(小数 1 桁)
    p.totalValue = Math.round(p.area * p.unitPrice); // 万円(表示の単価 × 面積を丸めた値)
  });

  // 課題発見(ステップ①)のタップ場所。座標は viewBox 上。
  // c: 円の当たり判定の中心(半径は画面上 24px = 直径 48px 相当)。mark: 見つけたあと印を出す場所
  // rect: 長方形の当たり判定 [x, y, 幅, 高さ]
  var issueSpots = {
    fire: [ // 行き止まりの道 3 か所
      { c: [178, 118], mark: true },
      { c: [258, 314] },
      { c: [101, 266] },
    ],
    noroad: [{ c: [140, 84], mark: true }], // 江口さんの土地(道に接しない)
    shape: [{ c: [35, 92], mark: true }, { c: [310, 55], mark: true }], // L 字形の土地、細長い土地
    park: [{ c: [110, 382], mark: true }, { rect: [96, 406, 168, 50] }], // 空き地と「公園・広場: なし」の文字
  };

  // ---- 減歩(Sprint 3) ----
  // 全員が同じ計画の割合(公共減歩 18% + 保留地減歩 7% = 合算 25%)で土地を出す。面積は整数㎡に丸め、
  // 残る面積 = 整理前 − 公共 − 保留地 とするので、表示の足し算は必ず合う。
  // 割合は「10 分の 1 %」単位の整数(pubT など)で持ち、残りの割合も 1000 − 公共 − 保留地 とするので 100% に合う。
  var PUBLIC_RATE = 0.18, RESERVE_RATE = 0.07;
  function genpoRow(id, owner, area, pub, res) {
    var pubT = Math.round(pub / area * 1000), resT = Math.round(res / area * 1000);
    return {
      id: id, owner: owner, area: area, pub: pub, res: res, remain: area - pub - res,
      pubT: pubT, resT: resT, remT: 1000 - pubT - resT, totalT: pubT + resT,
    };
  }
  var genpoRows = parcels.map(function (p) {
    return genpoRow(p.id, p.owner, p.area, Math.round(p.area * PUBLIC_RATE), Math.round(p.area * RESERVE_RATE));
  });
  var genpoById = {};
  genpoRows.forEach(function (r) { genpoById[r.id] = r; });
  var gsum = function (k) { return genpoRows.reduce(function (a, r) { return a + r[k]; }, 0); };
  var genpoTotal = genpoRow('ALL', '町全体', gsum('area'), gsum('pub'), gsum('res'));

  g.KUKAKU.town = {
    genpo: { publicRate: PUBLIC_RATE, reserveRate: RESERVE_RATE, rows: genpoRows, byId: genpoById, total: genpoTotal },
    issueSpots: issueSpots,
    // 土地・道そのものをタップしても困りごとが見つかる(課題発見の改善)
    issueParcels: { P4: 'noroad', P1: 'shape', P3: 'shape', P5: 'shape' }, // 道に接しない江口さん / 使いにくい形の青木・上田・小野さん
    issueRoads: { Ra: 'fire', Rb: 'fire', Rc: 'fire' }, // 行き止まりの細い道
    viewBox: [0, 0, 360, 456],
    district: [10, 10, 340, 420],
    areaScale: AREA_SCALE,
    playerParcelId: PLAYER_PARCEL_ID,
    roads: roads,
    parcels: parcels,
    polygonArea: polygonArea,
    summary: function () {
      return {
        deadEnds: roads.filter(function (r) { return r.deadEnd; }).length,
        noRoad: parcels.filter(function (p) { return p.roadWidth === null; }).length,
        poorShape: parcels.filter(function (p) { return p.shape === 'poor'; }).length,
        parks: 0,
      };
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
