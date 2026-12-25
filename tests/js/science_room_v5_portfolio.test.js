"use strict";
// «İnvestisiya portfeli»: Markovits riyaziyyatı, sərhəd, VaR, Monte-Karlo, tapşırıqların əlçatanlığı.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-port-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "portfolio_model.js"), path.join(tmp, "portfolio_model.js"));
    M = await import(pathToFileURL(path.join(tmp, "portfolio_model.js")).href);
});
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
function positiveDefinite(a) {
    const n = a.length, L = a.map(() => Array(n).fill(0));
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = a[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; if (i === j) { if (s <= 0) return false; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j]; }
    return true;
}
test("covariance matrices are valid in calm and crisis; crisis raises correlations", () => {
    assert.ok(positiveDefinite(M.covariance())); assert.ok(positiveDefinite(M.covariance({storm: true})));
    const a = M.correlation(), b = M.correlation({storm: true});
    near(b[0][4], 0.3 * 0.75 + 0.7); assert.ok(b[0][3] > a[0][3]); near(b[0][2], a[0][2]);
});
test("two-asset formulas: ρ = +1, 0, −1", () => {
    const sd = rho => M.stats([50, 0, 50, 0, 0, 0], M.covariance({pair: rho})).sd;
    near(sd(1), 17); near(sd(0), Math.sqrt(81 + 64)); near(sd(-1), 1);
    near(M.stats([47, 0, 53, 0, 0, 0], M.covariance({pair: -1})).sd, 0.02, 1e-6);
    near(M.stats([50, 0, 50, 0, 0, 0], M.covariance()).mu, 8.25);
});
test("analytic minimum and tangency beat a brute-force grid", () => {
    const cov = M.covariance(), min = M.minRisk(cov), tan = M.tangency(cov); let gs = 99, gt = 0;
    for (let a = 0; a <= 100; a += 5) for (let b = 0; a + b <= 100; b += 5) for (let g = 0; a + b + g <= 100; g += 5) for (let o = 0; a + b + g + o <= 100; o += 5) { const s = M.stats([a, b, g, o, 100 - a - b - g - o, 0], cov); gs = Math.min(gs, s.sd); gt = Math.max(gt, s.sharpe); }
    assert.ok(min.sd <= gs + 1e-9 && gs - min.sd < 0.1); assert.ok(tan.sharpe >= gt - 1e-9 && tan.sharpe - gt < 0.01);
    assert.ok(min.sd < 6, "ən sakit aktivdən (istiqraz, 6 %) aşağı"); near(min.w.reduce((a, b) => a + b, 0), 100, 1e-6);
});
test("frontier: risk grows with return, ends at technology, cash scales along the capital line", () => {
    const cov = M.covariance(), f = M.frontier(cov);
    for (let k = 1; k < f.length; k++) assert.ok(f[k].sd >= f[k - 1].sd - 1e-9 && f[k].mu > f[k - 1].mu);
    near(f.at(-1).sd, 30, 1e-6);
    const t = M.tangency(cov), half = M.stats([...t.w.slice(0, 5).map(v => v / 2), 50], cov); near(half.sharpe, t.sharpe, 1e-9); near(half.sd, t.sd / 2, 1e-9);
});
test("normal distribution, loss probability and VaR", () => {
    near(M.normCdf(0), 0.5, 1e-7); near(M.normCdf(1.96), 0.9750021, 1e-6); near(M.normCdf(-1.6448536), 0.05, 1e-6);
    near(M.lossProb({mu: 10, sd: 10}), 0.1586553, 1e-6); near(M.valueAtRisk({mu: 8, sd: 20}), 10000 * (0.32897072 - 0.08), 0.01); assert.equal(M.lossProb({mu: 4, sd: 0}), 0);
});
test("Monte-Carlo agrees with theory and the crisis year hurts", () => {
    const w = [40, 30, 10, 10, 10, 0], s = M.simulate(w, {seed: 3}), st = M.stats(w, M.covariance());
    near(s.lossYear, M.lossProb(st), 0.035);
    near(s.end[2], 10000 * Math.exp(10 * (st.mu / 100 - st.sd ** 2 / 2e4)), 1100);
    assert.ok(M.simulate(w, {seed: 3, storm: true}).end[2] < s.end[2] * 0.85);
    assert.deepEqual(M.simulate(w, {seed: 3}).end, s.end);
    const cash = M.simulate([0, 0, 0, 0, 0, 100], {paths: 50}); near(cash.end[0], 10000 * (1 + 0.04 / 12) ** 120, 0.5);
});
test("weights always sum to 100 and survive broken saves", () => {
    let w = [40, 30, 10, 10, 10, 0]; const rng = M.seeded(4);
    for (let k = 0; k < 300; k++) { w = M.setWeight(w, Math.floor(rng() * 6), rng() * 100); assert.equal(w.reduce((a, b) => a + b, 0), 100); assert.ok(w.every(v => v >= 0 && Number.isInteger(v))); }
    assert.deepEqual(M.cleanWeights([1, "a"], [100, 0, 0, 0, 0, 0]), [100, 0, 0, 0, 0, 0]);
    assert.equal(M.cleanWeights([1, 1, 1, 0, 0, 0], w).reduce((a, b) => a + b, 0), 100);
    assert.deepEqual(M.setWeight([100, 0, 0, 0, 0, 0], 0, 30, [0, 2]), [30, 0, 70, 0, 0, 0]);
});
test("every task is reachable with whole percents and the start portfolio solves none", () => {
    const cov = M.covariance(), start = [40, 0, 0, 20, 40, 0];
    for (const f of [M.diversified, M.nearMinimum, M.nearTangency, M.fiveLoss]) assert.ok(!f(start, cov));
    assert.ok(!M.stormProof(start));
    assert.ok(M.diversified([50, 0, 50, 0, 0, 0], cov)); assert.ok(M.nearMinimum([0, 88, 5, 5, 2, 0], cov)); assert.ok(M.nearTangency([0, 73, 6, 9, 12, 0], cov));
    assert.ok(M.stormProof([0, 65, 10, 0, 15, 10])); assert.ok(M.perfectHedge([47, 0, 53, 0, 0, 0], -1)); assert.ok(!M.perfectHedge([47, 0, 53, 0, 0, 0], 0));
    let found = 0; for (let c = 0; c <= 100; c++) { const k = (100 - c) / 100, w = M.cleanWeights([0, 73 * k, 6 * k, 9 * k, 12 * k, c], start); if (M.fiveLoss(w, cov)) { found++; if (process.env.SHOW) console.log(w, M.stats(w, cov)); } }
    assert.ok(found >= 5, "5 % ehtimal: " + found);
});
