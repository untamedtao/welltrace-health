/**
 * store.js — 本地数据存储层（localStorage）
 * 负责：多档案隔离、记录增删改查、设置持久化、数据导出导入。
 * 所有数据只存本地浏览器，不上传任何服务器。
 */
(function (root) {
  'use strict';

  const KEY = 'welltrace.v1';

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function nowTime() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function defaultGoals() {
    return { goal: '综合管理', kcalTarget: 2000, proteinTarget: 100, weightTarget: null, unit: 'kg' };
  }

  function makeProfile(name) {
    return { id: uid(), name: name || '我的档案', goals: defaultGoals(), createdAt: new Date().toISOString() };
  }

  function emptyData() {
    return { diets: [], trains: [], sleeps: [], measures: [] };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.profiles)) return parsed;
      }
    } catch (e) { /* 损坏数据则重建 */ }
    return null;
  }

  let state = load();

  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      console.error('保存失败', e);
      return false;
    }
  }

  function ensure() {
    if (!state) {
      const p = makeProfile('我的档案');
      state = { profiles: [p], activeId: p.id, data: { [p.id]: emptyData() }, createdAt: new Date().toISOString() };
      persist();
    }
    return state;
  }

  function activeProfile() {
    ensure();
    return state.profiles.find(p => p.id === state.activeId) || state.profiles[0];
  }

  function activeData() {
    ensure();
    const id = activeProfile().id;
    if (!state.data[id]) state.data[id] = emptyData();
    return state.data[id];
  }

  function switchProfile(id) {
    ensure();
    if (state.profiles.some(p => p.id === id)) {
      state.activeId = id;
      persist();
      return true;
    }
    return false;
  }

  function addProfile(name) {
    ensure();
    const p = makeProfile(name);
    state.profiles.push(p);
    state.data[p.id] = emptyData();
    state.activeId = p.id;
    persist();
    return p;
  }

  function renameProfile(id, name) {
    const p = state.profiles.find(x => x.id === id);
    if (p) { p.name = name; persist(); return true; }
    return false;
  }

  function removeProfile(id) {
    if (state.profiles.length <= 1) return false;
    state.profiles = state.profiles.filter(p => p.id !== id);
    delete state.data[id];
    if (state.activeId === id) state.activeId = state.profiles[0].id;
    persist();
    return true;
  }

  function updateGoals(goals) {
    const p = activeProfile();
    p.goals = Object.assign({}, p.goals, goals);
    persist();
    return p.goals;
  }

  const TYPES = ['diets', 'trains', 'sleeps', 'measures'];

  function addRecord(type, record) {
    if (!TYPES.includes(type)) return null;
    const data = activeData();
    const r = Object.assign({ id: uid(), date: today(), time: nowTime() }, record);
    data[type].push(r);
    persist();
    return r;
  }

  function updateRecord(type, id, patch) {
    if (!TYPES.includes(type)) return null;
    const data = activeData();
    const r = data[type].find(x => x.id === id);
    if (r) { Object.assign(r, patch); persist(); }
    return r;
  }

  function deleteRecord(type, id) {
    if (!TYPES.includes(type)) return false;
    const data = activeData();
    const before = data[type].length;
    data[type] = data[type].filter(x => x.id !== id);
    const ok = data[type].length < before;
    if (ok) persist();
    return ok;
  }

  function getRecord(type, id) {
    const data = activeData();
    return (data[type] || []).find(x => x.id === id) || null;
  }

  function listRecords(type) {
    const data = activeData();
    return (data[type] || []).slice().sort((a, b) => {
      const d = String(b.date || '').localeCompare(String(a.date || ''));
      if (d !== 0) return d;
      return String(b.time || '').localeCompare(String(a.time || ''));
    });
  }

  function allData() { return activeData(); }

  function exportData() {
    return JSON.stringify({ profile: activeProfile(), data: activeData(), exportAt: new Date().toISOString() }, null, 2);
  }

  function importData(json) {
    try {
      const parsed = JSON.parse(json);
      if (!parsed.data) return false;
      const id = activeProfile().id;
      state.data[id] = parsed.data;
      if (parsed.profile && parsed.profile.goals) state.profiles.find(p => p.id === id).goals = parsed.profile.goals;
      persist();
      return true;
    } catch (e) { return false; }
  }

  function loadDemo() {
    const data = activeData();
    const p = activeProfile();
    const d = new Date();
    const day = (offset) => {
      const x = new Date(d); x.setDate(x.getDate() + offset);
      return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    };
    p.goals = { goal: '减脂', kcalTarget: 1800, proteinTarget: 110, weightTarget: 65, unit: 'kg' };
    data.diets = [];
    data.trains = [];
    data.sleeps = [];
    data.measures = [];
    for (let i = -13; i <= 0; i++) {
      const date = day(i);
      data.diets.push(
        { id: uid(), date, time: '08:00', meal: '早餐', food: '燕麦牛奶', amount: '1碗', kcal: 350, protein: 15, carbs: 50, fat: 8, sodium: 120, basis: '估算', status: 'eaten' },
        { id: uid(), date, time: '12:30', meal: '午餐', food: '鸡胸肉糙米', amount: '1份', kcal: 620, protein: 45, carbs: 60, fat: 18, sodium: 480, basis: '称重', status: 'eaten' },
        { id: uid(), date, time: '18:30', meal: '晚餐', food: '蔬菜沙拉', amount: '1份', kcal: 420, protein: 12, carbs: 30, fat: 25, sodium: 300, basis: '估算', status: 'eaten' }
      );
      if (i % 2 === 0) data.trains.push({ id: uid(), date, time: '19:30', type: '有氧', name: '慢跑', minutes: 30, intensity: '中', feeling: '良好', distance: 5, note: '' });
      data.sleeps.push({ id: uid(), date, time: '07:00', hours: 6 + (i % 3) * 0.5, score: 75 + (i % 4) * 3, feeling: '一般', note: '' });
      data.measures.push({ id: uid(), date, time: '07:10', weight: 68 + i * 0.05, bodyFat: 22 + i * 0.02, muscle: 48, waist: 78, source: '体脂秤' });
    }
    persist();
  }

  function resetAll() {
    try { localStorage.removeItem(KEY); } catch (e) {}
    state = null;
    ensure();
  }

  root.Store = {
    today, nowTime, uid, ensure, activeProfile, activeData, allData,
    switchProfile, addProfile, renameProfile, removeProfile, updateGoals,
    addRecord, updateRecord, deleteRecord, getRecord, listRecords,
    exportData, importData, loadDemo, resetAll,
    get state() { return state; }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
