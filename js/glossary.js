/*
 * 用語ヒント用の「文章の中から用語を見つける」処理(画面に依存しないので node でも検査できる)。
 * 用語の一覧・読み・一言説明は texts.js の glossary にあり、ここでは書き換えない。
 * 長い用語を優先して探す(例:「公共減歩」の中の「減歩」ではなく「公共減歩」全体を 1 つの用語とする)。
 */
(function (g) {
  'use strict';
  g.KUKAKU = g.KUKAKU || {};
  var list = g.KUKAKU.texts.glossary;
  var byTerm = {}, byMatch = {}, keys = [];
  // match: 文章の中で用語として見つける表記(省略時は term と同じ)。見出しには term を使う
  list.forEach(function (e) {
    byTerm[e.term] = e;
    (e.match || [e.term]).forEach(function (m) { byMatch[m] = e; keys.push(m); });
  });

  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  var re = new RegExp(
    keys.slice()
      .sort(function (a, b) { return b.length - a.length; })
      .map(esc).join('|'), 'g');

  // 文章を [{ text }, { term }, ...] に分ける。self を指定すると、その用語自身は用語扱いしない
  function tokenize(text, self) {
    var out = [], last = 0, m;
    re.lastIndex = 0;
    while ((m = re.exec(text)) !== null) {
      var ent = byMatch[m[0]];
      if (ent.term === self) continue;
      if (m.index > last) out.push({ text: text.slice(last, m.index) });
      out.push({ term: ent.term, surface: m[0] });
      last = m.index + m[0].length;
    }
    if (last < text.length) out.push({ text: text.slice(last) });
    return out;
  }

  g.KUKAKU.glossary = {
    list: list,
    byTerm: byTerm,
    tokenize: tokenize,
    // 文章に出てくる用語を、出てくる順・重複なしで返す
    termsIn: function (text, self) {
      var seen = {}, out = [];
      tokenize(text, self).forEach(function (t) {
        if (t.term && !seen[t.term]) { seen[t.term] = true; out.push(t.term); }
      });
      return out;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
