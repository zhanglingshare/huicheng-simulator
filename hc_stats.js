/* 纯统计裁判工具：抽样误差与配对差值置信区间。无外部依赖，浏览器/Node 通用。 */
(function (root) {
  'use strict';
  function wilson(p01, n, z) {
    z = z || 1.959963984540054;
    if (!n) return [0, 100];
    var p = Math.max(0, Math.min(1, p01));
    var z2 = z * z;
    var den = 1 + z2 / n;
    var centre = (p + z2 / (2 * n)) / den;
    var half = z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n) / den;
    return [Math.max(0, centre - half) * 100, Math.min(1, centre + half) * 100];
  }
  function hit(value, target) { return value >= target ? 1 : 0; }
  /* 配对差值：同一组随机数下 B(冲击组) - A(基准组) 的达标率差（pp），返回 95% CI 半宽与区间。 */
  function pairedDiffCI(rawA, rawB, target, z) {
    z = z || 1.959963984540054;
    var n = Math.min(rawA.length, rawB.length);
    if (!n) return { mean: 0, lo: 0, hi: 0, half: 0, n: 0 };
    var sum = 0, sumSq = 0;
    for (var i = 0; i < n; i++) {
      var d = hit(rawB[i], target) - hit(rawA[i], target);
      sum += d; sumSq += d * d;
    }
    var mean = sum / n;
    var variance = n > 1 ? Math.max(0, (sumSq - n * mean * mean) / (n - 1)) : 0;
    var se = Math.sqrt(variance / n);
    var half = z * se * 100;
    var m = mean * 100;
    return { mean: m, lo: m - half, hi: m + half, half: half, n: n };
  }
  function levelCI(raw, target) {
    var n = raw.length, k = 0;
    for (var i = 0; i < n; i++) if (raw[i] >= target) k++;
    var p = n ? k / n : 0;
    var ci = wilson(p, n);
    return { hit: p * 100, k: k, n: n, lo: ci[0], hi: ci[1] };
  }
  var api = { wilson: wilson, pairedDiffCI: pairedDiffCI, levelCI: levelCI };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HCStats = api;
})(typeof window !== 'undefined' ? window : globalThis);