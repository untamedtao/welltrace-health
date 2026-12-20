/**
 * core.js — 纯计算逻辑（无 DOM 依赖，可被 Node 直接测试）
 * 负责：汇总核算、目标评价、趋势计算、报告生成、分享码编解码。
 * 设计原则：缺失项不按 0 计算；按周看趋势；单日波动不推翻判断。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Core = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const STATUS = {
    GOOD: { key: 'good', label: '达标', bg: '#E2EFDA', fg: '#1F6E43' },
    WARN: { key: 'warn', label: '留意', bg: '#FFF2CC', fg: '#8A6D1A' },
    BAD: { key: 'bad', label: '偏离', bg: '#FCE4E4', fg: '#B23A3A' },
    NONE: { key: 'none', label: '未评价', bg: '#FFFFFF', fg: '#333333' }
  };

  // 安全转数字：null / '' / undefined / 非数字 → null（表示缺失，不参与均值）
  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  // 只对有效数字求和，返回 {sum, count}；缺失不视为 0
  function sumValid(values) {
    let sum = 0, count = 0;
    for (const v of values) {
      const n = num(v);
      if (n !== null) { sum += n; count++; }
    }
    return { sum, count };
  }

  // 均值：仅对有效值；无有效值返回 null
  function avgValid(values) {
    const { sum, count } = sumValid(values);
    return count === 0 ? null : sum / count;
  }

  // 按日期分组（本地日期 YYYY-MM-DD）
  function groupByDate(records) {
    const map = new Map();
    for (const r of records) {
      if (!r.date) continue;
      if (!map.has(r.date)) map.set(r.date, []);
      map.get(r.date).push(r);
    }
    return map;
  }

  /**
   * 汇总某一天的所有记录。
   * @param {string} date YYYY-MM-DD
   * @param {object} data {diets, trains, sleeps, measures}
   * @returns {object} 当日汇总
   */
  function summarizeDay(date, data) {
    const diets = (data.diets || []).filter(r => r.date === date);
    const trains = (data.trains || []).filter(r => r.date === date);
    const sleeps = (data.sleeps || []).filter(r => r.date === date);
    const measures = (data.measures || []).filter(r => r.date === date);

    // 营养：只对"已吃"的记录计入实际摄入，待吃不计入
    const eaten = diets.filter(r => r.status !== 'planned');
    const kcal = sumValid(eaten.map(r => r.kcal));
    const protein = sumValid(eaten.map(r => r.protein));
    const carbs = sumValid(eaten.map(r => r.carbs));
    const fat = sumValid(eaten.map(r => r.fat));
    const sodium = sumValid(eaten.map(r => r.sodium));

    // 睡眠：跨午夜归起床日（按 date 字段即起床日）；取平均
    const sleepHours = avgValid(sleeps.map(r => r.hours));

    // 体测：同日多次保留，汇总取用户指定条件——这里取最新一条（按 time 倒序）
    let latestMeasure = null;
    if (measures.length) {
      latestMeasure = measures.slice().sort((a, b) => String(b.time || '').localeCompare(String(a.time || '')))[0];
    }

    // 训练：总时长与次数
    const trainMinutes = sumValid(trains.map(r => r.minutes));

    return {
      date,
      kcal: kcal.count ? kcal.sum : null,
      protein: protein.count ? protein.sum : null,
      carbs: carbs.count ? carbs.sum : null,
      fat: fat.count ? fat.sum : null,
      sodium: sodium.count ? sodium.sum : null,
      nutritionScopes: {
        kcal: kcal.count, protein: protein.count, carbs: carbs.count,
        fat: fat.count, sodium: sodium.count
      },
      sleepHours,
      weight: latestMeasure ? num(latestMeasure.weight) : null,
      bodyFat: latestMeasure ? num(latestMeasure.bodyFat) : null,
      muscle: latestMeasure ? num(latestMeasure.muscle) : null,
      waist: latestMeasure ? num(latestMeasure.waist) : null,
      trainMinutes: trainMinutes.count ? trainMinutes.sum : null,
      trainCount: trains.length,
      dietCount: eaten.length,
      plannedCount: diets.length - eaten.length,
      hasData: (diets.length + trains.length + sleeps.length + measures.length) > 0
    };
  }

  /**
   * 评价某日热量是否达成目标。
   * 容差：目标 ±8% 内为达标，超出 20% 为偏离，中间为留意。
   */
  function evaluateKcal(daySummary, goals) {
    if (!goals || !num(goals.kcalTarget) || daySummary.kcal === null) return STATUS.NONE;
    const target = num(goals.kcalTarget);
    const ratio = daySummary.kcal / target;
    if (ratio >= 0.92 && ratio <= 1.08) return STATUS.GOOD;
    if (ratio < 0.6 || ratio > 1.2) return STATUS.BAD;
    return STATUS.WARN;
  }

  /**
   * 评价体重相对目标（看趋势，不按单日）。
   * 传入最近的体重序列与目标体重。
   */
  function evaluateWeightTrend(weightSeries, targetWeight) {
    const valid = weightSeries.filter(w => w !== null && w !== undefined);
    if (valid.length < 2 || num(targetWeight) === null) return STATUS.NONE;
    const first = valid[0], last = valid[valid.length - 1];
    const target = num(targetWeight);
    const tol = 0.5;
    if (Math.abs(last - target) <= tol) return STATUS.GOOD;
    // 判断方向是否朝目标前进
    const towardTarget = Math.abs(last - target) < Math.abs(first - target);
    return towardTarget ? STATUS.WARN : STATUS.BAD;
  }

  /**
   * 生成趋势序列：按日期升序，返回 [{date, value}]，缺失为 null。
   */
  function trendSeries(records, field, days) {
    const map = groupByDate(records);
    const dates = Array.from(map.keys()).sort();
    let slice = dates;
    if (days && days !== 'all' && dates.length > days) slice = dates.slice(-days);
    return slice.map(date => {
      const vals = map.get(date).map(r => num(r[field])).filter(v => v !== null);
      return { date, value: vals.length ? vals[vals.length - 1] : null };
    });
  }

  /**
   * 从每日记录生成热量趋势（按日汇总）
   */
  function kcalTrend(data, days) {
    const map = groupByDate(data.diets || []);
    const dates = Array.from(map.keys()).sort();
    let slice = dates;
    if (days && days !== 'all' && dates.length > days) slice = dates.slice(-days);
    return slice.map(date => {
      const eaten = map.get(date).filter(r => r.status !== 'planned');
      const s = sumValid(eaten.map(r => r.kcal));
      return { date, value: s.count ? s.sum : null };
    });
  }

  /**
   * 生成周报（规则引擎）。缺记日不按 0 计算。
   */
  function weeklyReport(data, goals, today) {
    const allDates = new Set();
    ['diets', 'trains', 'sleeps', 'measures'].forEach(k => {
      (data[k] || []).forEach(r => r.date && allDates.add(r.date));
    });
    const dates = Array.from(allDates).sort();
    const recent = dates.slice(-7);
    const summaries = recent.map(d => summarizeDay(d, data));

    const validDays = summaries.filter(s => s.hasData).length;
    const kcalAvg = avgValid(summaries.map(s => s.kcal));
    const proteinAvg = avgValid(summaries.map(s => s.protein));
    const sleepAvg = avgValid(summaries.map(s => s.sleepHours));
    const weights = summaries.map(s => s.weight).filter(v => v !== null);

    const suggestions = [];
    const kcalTarget = goals && num(goals.kcalTarget);
    const proteinTarget = goals && num(goals.proteinTarget);

    if (proteinTarget && proteinAvg !== null && proteinAvg < proteinTarget * 0.8) {
      suggestions.push(`蛋白质日均 ${Math.round(proteinAvg)}g，低于目标 ${proteinTarget}g 的 80%，建议增加优质蛋白摄入。`);
    }
    if (kcalTarget && kcalAvg !== null && kcalAvg > kcalTarget * 1.1) {
      suggestions.push(`热量日均 ${Math.round(kcalAvg)} kcal，高于目标 ${kcalTarget} 的 10%，留意近期摄入。`);
    }
    if (sleepAvg !== null && sleepAvg < 7) {
      suggestions.push(`睡眠日均 ${sleepAvg.toFixed(1)} 小时，低于 7 小时，建议固定作息。`);
    }
    if (validDays < 4) {
      suggestions.push(`本周仅 ${validDays} 天有记录，保持连续记录才能看清趋势。`);
    }
    if (weights.length >= 2) {
      const delta = weights[weights.length - 1] - weights[0];
      if (Math.abs(delta) < 0.3) suggestions.push('体重本周基本持平，趋势稳定。');
      else suggestions.push(`体重本周变化 ${delta > 0 ? '+' : ''}${delta.toFixed(1)} kg，按周看趋势更可靠。`);
    }
    if (!suggestions.length) suggestions.push('本周各项指标平稳，继续保持当前节奏。');

    return {
      period: recent.length ? `${recent[0]} ~ ${recent[recent.length - 1]}` : '暂无数据',
      validDays,
      kcalAvg: kcalAvg === null ? null : Math.round(kcalAvg),
      proteinAvg: proteinAvg === null ? null : Math.round(proteinAvg),
      sleepAvg: sleepAvg === null ? null : Number(sleepAvg.toFixed(1)),
      weightStart: weights.length ? weights[0] : null,
      weightEnd: weights.length ? weights[weights.length - 1] : null,
      suggestions
    };
  }

  // 分享码：把汇总数据编码为 base64url（UTF-8 安全）
  function encodeShare(obj) {
    const json = JSON.stringify(obj);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    bytes.forEach(b => { bin += String.fromCharCode(b); });
    const b64 = (typeof btoa !== 'undefined')
      ? btoa(bin)
      : Buffer.from(bytes).toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeShare(code) {
    try {
      const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
      let bin;
      if (typeof atob !== 'undefined') bin = atob(b64);
      else bin = Buffer.from(b64, 'base64').toString('binary');
      const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) {
      return null;
    }
  }

  // 生成脱敏分享数据：只含汇总与趋势，不含原始明细
  function buildShareData(profile, data) {
    const map = groupByDate(data.diets || []);
    const dates = Array.from(map.keys()).sort().slice(-30);
    return {
      app: 'WellTrace',
      version: 1,
      name: profile && profile.name ? profile.name : '匿名档案',
      goal: profile && profile.goals ? profile.goals.goal : '',
      generatedAt: new Date().toISOString(),
      kcalTrend: kcalTrend(data, 30),
      weightTrend: trendSeries(data.measures || [], 'weight', 30),
      sleepTrend: trendSeries(data.sleeps || [], 'hours', 30),
      report: weeklyReport(data, profile && profile.goals, null)
    };
  }

  return {
    STATUS, num, sumValid, avgValid, groupByDate, summarizeDay,
    evaluateKcal, evaluateWeightTrend, trendSeries, kcalTrend,
    weeklyReport, encodeShare, decodeShare, buildShareData
  };
});
