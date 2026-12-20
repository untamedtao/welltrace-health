/**
 * core.test.js — 核心计算逻辑测试
 * 运行：node --test tests/core.test.js
 * 覆盖：缺失值处理、每日汇总、目标评价、趋势、周报、分享码。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

const sampleData = () => ({
  diets: [
    { date: '2026-12-18', meal: '早餐', food: '燕麦', kcal: 350, protein: 15, carbs: 50, fat: 8, sodium: 120, status: 'eaten' },
    { date: '2026-12-18', meal: '午餐', food: '鸡胸', kcal: 600, protein: 45, carbs: 60, fat: 18, sodium: 480, status: 'eaten' },
    { date: '2026-12-18', meal: '晚餐', food: '沙拉', kcal: null, protein: null, carbs: null, fat: null, sodium: null, status: 'eaten' },
    { date: '2026-12-18', meal: '加餐', food: '面包', kcal: 200, protein: 6, carbs: 30, fat: 6, sodium: 150, status: 'planned' }
  ],
  trains: [{ date: '2026-12-18', name: '慢跑', minutes: 30 }],
  sleeps: [{ date: '2026-12-18', hours: 7.5, score: 82 }],
  measures: [
    { date: '2026-12-17', time: '07:00', weight: 68.5, bodyFat: 22 },
    { date: '2026-12-18', time: '07:00', weight: 68.2, bodyFat: 21.8 }
  ]
});

test('num: 缺失值转 null，非法值转 null', () => {
  assert.equal(C.num(null), null);
  assert.equal(C.num(''), null);
  assert.equal(C.num(undefined), null);
  assert.equal(C.num('abc'), null);
  assert.equal(C.num(12.5), 12.5);
});

test('sumValid/avgValid: 缺失不按 0 计算', () => {
  assert.deepEqual(C.sumValid([1, null, 2, '']), { sum: 3, count: 2 });
  assert.equal(C.avgValid([1, null, 2]), 1.5);
  assert.equal(C.avgValid([null, null]), null);
});

test('summarizeDay: 只计已吃，待吃不计入；缺失项标注范围', () => {
  const d = C.summarizeDay('2026-12-18', sampleData());
  assert.equal(d.kcal, 950);          // 350 + 600，晚餐缺失不计，待吃 200 不计
  assert.equal(d.protein, 60);
  assert.equal(d.nutritionScopes.kcal, 2); // 只有 2 条有热量
  assert.equal(d.sleepHours, 7.5);
  assert.equal(d.weight, 68.2);       // 同日体测取最新
  assert.equal(d.trainMinutes, 30);
  assert.equal(d.plannedCount, 1);
});

test('summarizeDay: 无数据日 hasData=false', () => {
  const d = C.summarizeDay('2026-01-01', sampleData());
  assert.equal(d.hasData, false);
  assert.equal(d.kcal, null);
});

test('evaluateKcal: 达标/留意/偏离/未评价', () => {
  const goals = { kcalTarget: 2000 };
  assert.equal(C.evaluateKcal({ kcal: 2000 }, goals).key, 'good');   // 100%
  assert.equal(C.evaluateKcal({ kcal: 1900 }, goals).key, 'good');   // 95%
  assert.equal(C.evaluateKcal({ kcal: 2200 }, goals).key, 'warn');   // 110%
  assert.equal(C.evaluateKcal({ kcal: 2500 }, goals).key, 'bad');    // 125%
  assert.equal(C.evaluateKcal({ kcal: 1100 }, goals).key, 'bad');    // 55%
  assert.equal(C.evaluateKcal({ kcal: null }, goals).key, 'none');   // 无数据
  assert.equal(C.evaluateKcal({ kcal: 2000 }, null).key, 'none');    // 无目标
});

test('evaluateWeightTrend: 看趋势方向', () => {
  assert.equal(C.evaluateWeightTrend([70, 69, 68], 68).key, 'good');   // 到目标
  assert.equal(C.evaluateWeightTrend([70, 69.5], 65).key, 'warn');     // 朝目标
  assert.equal(C.evaluateWeightTrend([66, 67], 65).key, 'bad');        // 背离
  assert.equal(C.evaluateWeightTrend([68], 65).key, 'none');           // 数据不足
});

test('trendSeries: 按日期升序，缺失为 null', () => {
  const s = C.trendSeries(sampleData().measures, 'weight', 7);
  assert.equal(s.length, 2);
  assert.equal(s[0].date, '2026-12-17');
  assert.equal(s[1].value, 68.2);
});

test('kcalTrend: 按日汇总热量', () => {
  const s = C.kcalTrend(sampleData(), 7);
  assert.equal(s.length, 1);
  assert.equal(s[0].value, 950);
});

test('weeklyReport: 缺记日不按 0，建议生成', () => {
  const r = C.weeklyReport(sampleData(), { kcalTarget: 1800, proteinTarget: 110 }, '2026-12-18');
  assert.equal(r.validDays, 2);  // 12-17 有体测、12-18 有全部记录，均算有效记录天
  assert.equal(r.kcalAvg, 950);  // 12-17 无饮食(kcal=null)，缺记日不按 0 计入均值
  assert.ok(r.suggestions.length >= 1);
  assert.equal(typeof r.period, 'string');
});

test('encodeShare/decodeShare: 往返一致', () => {
  const obj = { app: 'WellTrace', name: '测试', data: [1, 2, 3], chinese: '中文正常' };
  const code = C.encodeShare(obj);
  assert.equal(typeof code, 'string');
  assert.ok(!code.includes('='));  // base64url 无填充
  assert.deepEqual(C.decodeShare(code), obj);
});

test('decodeShare: 非法码返回 null', () => {
  assert.equal(C.decodeShare('!!!invalid!!!'), null);
});

test('buildShareData: 脱敏汇总，不含原始明细', () => {
  const payload = C.buildShareData(
    { name: '小明', goals: { goal: '减脂', kcalTarget: 1800 } },
    sampleData()
  );
  assert.equal(payload.app, 'WellTrace');
  assert.equal(payload.name, '小明');
  assert.ok(Array.isArray(payload.kcalTrend));
  assert.ok(Array.isArray(payload.weightTrend));
  assert.ok(payload.report);
  assert.equal(payload.diets, undefined);  // 不含原始明细
});
