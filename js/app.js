/**
 * app.js — UI 应用层
 * 负责：页面渲染、路由、事件绑定、图表绘制、分享视图、错误日志。
 */
(function () {
  'use strict';

  const S = window.Store;
  const C = window.Core;
  S.ensure();

  // ---------- 工具 ----------
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  function fmt(v, digits) {
    if (v === null || v === undefined || v === '') return '—';
    const n = Number(v);
    if (!Number.isFinite(n)) return '—';
    return digits === undefined ? String(Math.round(n)) : n.toFixed(digits);
  }

  // ---------- 错误日志（隐私友好，仅本地） ----------
  const LOG_KEY = 'welltrace.log.v1';
  function log(level, msg, extra) {
    try {
      const arr = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
      arr.unshift({ t: new Date().toISOString(), level, msg, extra: extra || '' });
      localStorage.setItem(LOG_KEY, JSON.stringify(arr.slice(0, 50)));
    } catch (e) {}
  }
  window.addEventListener('error', e => log('error', e.message, e.filename + ':' + e.lineno));
  window.addEventListener('unhandledrejection', e => log('error', 'Promise rejection', String(e.reason)));
  log('info', 'app boot');

  // ---------- 路由 ----------
  function currentView() {
    const hash = location.hash.replace(/^#\/?/, '');
    if (hash.startsWith('share=')) return { name: 'share', code: hash.slice(6) };
    return { name: hash || 'dashboard' };
  }
  function go(view) {
    location.hash = '#/' + view;
  }

  // ---------- 布局 ----------
  const NAV = [
    { id: 'dashboard', icon: '◈', label: '仪表盘' },
    { id: 'records', icon: '✎', label: '记录' },
    { id: 'trends', icon: '⌁', label: '趋势' },
    { id: 'report', icon: '▤', label: '报告' },
    { id: 'profile', icon: '◉', label: '档案' },
    { id: 'share', icon: '↗', label: '分享' }
  ];

  function shell(active) {
    const p = S.activeProfile();
    return `
      <aside class="sidebar">
        <div class="brand"><span class="brand-mark">衡</span><div><b>衡迹</b><small>WellTrace</small></div></div>
        <nav>${NAV.map(n => `<a href="#/${n.id}" class="nav-item ${n.id === active ? 'active' : ''}"><span class="nav-ico">${n.icon}</span>${n.label}</a>`).join('')}</nav>
        <div class="sidebar-foot">
          <div class="profile-chip" title="当前档案">${esc(p.name)}</div>
          <small>数据仅存于本机 · 隐私优先</small>
        </div>
      </aside>
      <header class="topbar">
        <button class="menu-btn" id="menuBtn" aria-label="菜单">☰</button>
        <div class="topbar-title">衡迹 <span>WellTrace</span></div>
        <div class="topbar-date">${S.today()}</div>
      </header>
      <main class="content" id="content">
    `;
  }

  function render(active, html) {
    const app = $('#app');
    const bottombar = `<nav class="bottombar">${NAV.map(n => `<a href="#/${n.id}" class="${n.id === active ? 'active' : ''}"><span>${n.icon}</span>${n.label}</a>`).join('')}</nav>`;
    app.innerHTML = shell(active) + html + '</main>' + bottombar;
    const menuBtn = $('#menuBtn');
    if (menuBtn) menuBtn.onclick = () => $('.sidebar').classList.toggle('open');
    bindCommon();
  }

  function bindCommon() {
    $$('.nav-item, .bottombar a').forEach(a => {
      a.addEventListener('click', () => $('.sidebar') && $('.sidebar').classList.remove('open'));
    });
  }

  function toast(msg) {
    let t = $('#toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove('show'), 2200);
  }

  // ---------- SVG 图表 ----------
  function lineChart(series, opts) {
    opts = opts || {};
    const w = 640, h = 220, pad = { l: 40, r: 16, t: 16, b: 30 };
    const pts = series.filter(p => p.value !== null && p.value !== undefined);
    if (!pts.length) return `<div class="empty-chart">暂无数据，先记录几天就能看到趋势</div>`;
    const vals = pts.map(p => Number(p.value));
    let min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (opts.target != null) { min = Math.min(min, opts.target); max = Math.max(max, opts.target); }
    if (min === max) { min -= 1; max += 1; }
    const range = max - min;
    const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    const x = i => pad.l + (series.length === 1 ? iw / 2 : (i / (series.length - 1)) * iw);
    const y = v => pad.t + ih - ((v - min) / range) * ih;
    const linePts = series.map((p, i) => p.value === null ? null : `${x(i)},${y(Number(p.value))}`).filter(Boolean).join(' ');
    const area = `${pad.l},${pad.t + ih} ${linePts} ${x(series.length - 1)},${pad.t + ih}`;
    const grid = [0, 0.5, 1].map(f => {
      const gy = pad.t + ih * f;
      const gv = max - range * f;
      return `<line x1="${pad.l}" y1="${gy}" x2="${w - pad.r}" y2="${gy}" stroke="var(--line)" stroke-width="1"/>
              <text x="${pad.l - 6}" y="${gy + 4}" text-anchor="end" class="axis">${fmt(gv, opts.decimals)}</text>`;
    }).join('');
    const targetLine = opts.target != null
      ? `<line x1="${pad.l}" y1="${y(opts.target)}" x2="${w - pad.r}" y2="${y(opts.target)}" stroke="var(--accent)" stroke-width="1.5" stroke-dasharray="5 4"/>
         <text x="${w - pad.r}" y="${y(opts.target) - 5}" text-anchor="end" class="axis" fill="var(--accent)">目标 ${opts.target}</text>` : '';
    const dots = series.map((p, i) => p.value === null ? '' :
      `<circle cx="${x(i)}" cy="${y(Number(p.value))}" r="3.5" fill="var(--primary)"><title>${esc(p.date)}: ${p.value}</title></circle>`).join('');
    const labels = series.map((p, i) => {
      if (series.length > 8 && i % Math.ceil(series.length / 6) !== 0 && i !== series.length - 1) return '';
      return `<text x="${x(i)}" y="${h - 8}" text-anchor="middle" class="axis">${esc(String(p.date).slice(5))}</text>`;
    }).join('');
    return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="趋势折线图">
      <defs><linearGradient id="grad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--primary)" stop-opacity="0.25"/>
        <stop offset="100%" stop-color="var(--primary)" stop-opacity="0"/>
      </linearGradient></defs>
      ${grid}<polygon points="${area}" fill="url(#grad)"/>
      <polyline points="${linePts}" fill="none" stroke="var(--primary)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
      ${targetLine}${dots}${labels}
    </svg>`;
  }

  function progressRing(value, target, label) {
    const v = Number(value) || 0, t = Number(target) || 0;
    const pct = t > 0 ? Math.min(1.2, v / t) : 0;
    const r = 46, c = 2 * Math.PI * r;
    const off = c * (1 - Math.min(1, pct));
    return `<div class="ring-wrap">
      <svg viewBox="0 0 110 110" class="ring">
        <circle cx="55" cy="55" r="${r}" fill="none" stroke="var(--line)" stroke-width="9"/>
        <circle cx="55" cy="55" r="${r}" fill="none" stroke="var(--primary)" stroke-width="9"
          stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${off}" transform="rotate(-90 55 55)"/>
      </svg>
      <div class="ring-label"><b>${fmt(v)}</b><small>/ ${fmt(t)} ${esc(label || '')}</small></div>
    </div>`;
  }

  // ---------- 视图：仪表盘 ----------
  function viewDashboard() {
    const data = S.allData();
    const p = S.activeProfile();
    const today = S.today();
    const day = C.summarizeDay(today, data);
    const status = C.evaluateKcal(day, p.goals);
    const weights = C.trendSeries(data.measures || [], 'weight', 7);
    const report = C.weeklyReport(data, p.goals, today);
    const greeting = (() => { const h = new Date().getHours(); return h < 6 ? '夜深了' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好'; })();

    render('dashboard', `
      <div class="page-head">
        <div><h1>${greeting}，${esc(p.name)}</h1><p class="sub">今天是 ${today}，记录一点，进步一点。</p></div>
        <a class="btn primary" href="#/records">＋ 记一笔</a>
      </div>
      <div class="grid cards-4">
        <div class="card stat">
          <div class="stat-label">今日热量 <span class="badge" style="background:${status.bg};color:${status.fg}">${status.label}</span></div>
          <div class="stat-value">${fmt(day.kcal)}<small> kcal</small></div>
          <div class="stat-sub">目标 ${fmt(p.goals.kcalTarget)} · 已记 ${day.dietCount} 餐</div>
        </div>
        <div class="card stat">
          <div class="stat-label">三大营养素</div>
          <div class="macro-row">
            <div><b>${fmt(day.protein)}</b><small>蛋白 g</small></div>
            <div><b>${fmt(day.carbs)}</b><small>碳水 g</small></div>
            <div><b>${fmt(day.fat)}</b><small>脂肪 g</small></div>
          </div>
        </div>
        <div class="card stat">
          <div class="stat-label">睡眠</div>
          <div class="stat-value">${day.sleepHours !== null ? day.sleepHours.toFixed(1) : '—'}<small> 小时</small></div>
          <div class="stat-sub">按起床日归集</div>
        </div>
        <div class="card stat">
          <div class="stat-label">最新体重</div>
          <div class="stat-value">${fmt(day.weight, 1)}<small> kg</small></div>
          <div class="stat-sub">${day.bodyFat !== null ? '体脂 ' + fmt(day.bodyFat, 1) + '%' : '暂无体测'}</div>
        </div>
      </div>
      <div class="grid two">
        <div class="card">
          <h2>热量目标进度</h2>
          <div class="ring-center">${progressRing(day.kcal, p.goals.kcalTarget, 'kcal')}</div>
          ${day.plannedCount ? `<p class="hint">另有 ${day.plannedCount} 项"待吃"未计入实际摄入</p>` : ''}
        </div>
        <div class="card">
          <h2>近 7 日体重</h2>
          ${lineChart(weights, { target: p.goals.weightTarget, decimals: 1 })}
        </div>
      </div>
      <div class="card advice">
        <h2>今日建议</h2>
        ${report.suggestions.slice(0, 2).map(s => `<p>• ${esc(s)}</p>`).join('')}
        <a class="link" href="#/report">查看完整周报 →</a>
      </div>
    `);
  }

  // ---------- 视图：记录 ----------
  const RECORD_TABS = [
    { key: 'diets', label: '饮食' }, { key: 'trains', label: '训练' },
    { key: 'sleeps', label: '睡眠' }, { key: 'measures', label: '体测' }
  ];
  let recordTab = 'diets';

  function recordFields(type) {
    const date = `<label>日期<input name="date" type="date" value="${S.today()}" required></label>`;
    const time = `<label>时间<input name="time" type="time" value="${S.nowTime()}"></label>`;
    if (type === 'diets') return `${date}${time}
      <label>餐次<select name="meal"><option>早餐</option><option>午餐</option><option>晚餐</option><option>加餐</option></select></label>
      <label>食物<input name="food" placeholder="如：鸡胸肉糙米" required></label>
      <label>分量<input name="amount" placeholder="如：1份 / 200g"></label>
      <label>热量 kcal<input name="kcal" type="number" step="1" placeholder="0"></label>
      <label>蛋白质 g<input name="protein" type="number" step="1" placeholder="0"></label>
      <label>碳水 g<input name="carbs" type="number" step="1" placeholder="0"></label>
      <label>脂肪 g<input name="fat" type="number" step="1" placeholder="0"></label>
      <label>钠 mg<input name="sodium" type="number" step="1" placeholder="0"></label>
      <label>估算依据<select name="basis"><option>称重</option><option>包装标签</option><option>估算</option></select></label>
      <label>状态<select name="status"><option value="eaten">已吃</option><option value="planned">待吃</option></select></label>`;
    if (type === 'trains') return `${date}${time}
      <label>类型<select name="type" id="trainType"><option value="有氧">有氧</option><option value="力量">力量</option></select></label>
      <label>项目<input name="name" placeholder="如：慢跑 / 深蹲" required></label>
      <label>时长(分钟)<input name="minutes" type="number" step="1"></label>
      <label>强度<select name="intensity"><option>低</option><option>中</option><option>高</option></select></label>
      <label>距离/配速<input name="distance" placeholder="如：5km / 6'30&quot;"></label>
      <label>组次重量<input name="detail" placeholder="力量训练填写"></label>
      <label>感受<input name="feeling" placeholder="如：良好"></label>`;
    if (type === 'sleeps') return `${date}
      <label>入睡时间<input name="sleepAt" type="time"></label>
      <label>起床时间<input name="wakeAt" type="time" value="07:00"></label>
      <label>时长(小时)<input name="hours" type="number" step="0.5" placeholder="如：7.5"></label>
      <label>午睡(分钟)<input name="nap" type="number" step="1"></label>
      <label>设备评分<input name="score" type="number" step="1" placeholder="0-100"></label>
      <label>主观感受<select name="feeling"><option>很好</option><option>一般</option><option>疲惫</option></select></label>`;
    if (type === 'measures') return `${date}${time}
      <label>体重 kg<input name="weight" type="number" step="0.1" required></label>
      <label>体脂率 %<input name="bodyFat" type="number" step="0.1"></label>
      <label>肌肉量 kg<input name="muscle" type="number" step="0.1"></label>
      <label>腰围 cm<input name="waist" type="number" step="0.1"></label>
      <label>设备来源<input name="source" placeholder="如：体脂秤"></label>`;
    return '';
  }

  function recordSummary(r, type) {
    if (type === 'diets') return `${esc(r.meal)} · ${esc(r.food)} · ${fmt(r.kcal)} kcal · ${r.status === 'planned' ? '待吃' : '已吃'}`;
    if (type === 'trains') return `${esc(r.name)} · ${fmt(r.minutes)} 分钟 · ${esc(r.intensity || '')}强度`;
    if (type === 'sleeps') return `${fmt(r.hours, 1)} 小时 · 评分 ${fmt(r.score)} · ${esc(r.feeling || '')}`;
    if (type === 'measures') return `体重 ${fmt(r.weight, 1)}kg · 体脂 ${fmt(r.bodyFat, 1)}%`;
    return '';
  }

  function viewRecords() {
    const list = S.listRecords(recordTab);
    render('records', `
      <div class="page-head"><div><h1>健康记录</h1><p class="sub">一次可记多类，缺失项留空即可。</p></div></div>
      <div class="tabs">${RECORD_TABS.map(t => `<button class="tab ${t.key === recordTab ? 'active' : ''}" data-tab="${t.key}">${t.label}</button>`).join('')}</div>
      <div class="grid two">
        <div class="card">
          <h2>新增${RECORD_TABS.find(t => t.key === recordTab).label}记录</h2>
          <form id="recordForm" class="form-grid">
            ${recordFields(recordTab)}
            <div class="form-actions"><button type="submit" class="btn primary">保存记录</button></div>
          </form>
        </div>
        <div class="card">
          <h2>最近记录 <span class="count">${list.length}</span></h2>
          <div class="record-list" id="recordList">
            ${list.length ? list.map(r => `
              <div class="record-item" data-id="${r.id}">
                <div class="record-main"><div class="record-date">${esc(r.date)} ${esc(r.time || '')}</div>
                  <div class="record-desc">${recordSummary(r, recordTab)}</div></div>
                <div class="record-ops">
                  <button class="icon-btn edit" data-id="${r.id}" title="编辑">✎</button>
                  <button class="icon-btn del" data-id="${r.id}" title="删除">✕</button>
                </div>
              </div>`).join('') : '<p class="empty">还没有记录，右侧填一条试试。</p>'}
          </div>
        </div>
      </div>
    `);
    $$('.tab').forEach(b => b.onclick = () => { recordTab = b.dataset.tab; viewRecords(); });
    $('#recordForm').onsubmit = e => {
      e.preventDefault();
      const form = e.target;
      const obj = {};
      new FormData(form).forEach((v, k) => { obj[k] = v === '' ? null : v; });
      const r = S.addRecord(recordTab, obj);
      if (r) { toast('已记录'); log('info', 'record added', recordTab); viewRecords(); }
    };
    $$('.icon-btn.del').forEach(b => b.onclick = () => {
      if (!confirm('确定删除这条记录？')) return;
      S.deleteRecord(recordTab, b.dataset.id);
      toast('已删除'); viewRecords();
    });
    $$('.icon-btn.edit').forEach(b => b.onclick = () => {
      const r = S.getRecord(recordTab, b.dataset.id);
      if (!r) return;
      openEditModal(r);
    });
  }

  function openEditModal(r) {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<div class="modal">
      <h2>编辑记录</h2>
      <form id="editForm" class="form-grid">
        ${recordFields(recordTab)}
        <div class="form-actions"><button type="button" class="btn" id="cancelEdit">取消</button>
        <button type="submit" class="btn primary">保存</button></div>
      </form></div>`;
    document.body.appendChild(overlay);
    const form = $('#editForm', overlay);
    Object.keys(r).forEach(k => { const el = form.elements[k]; if (el && r[k] !== null && r[k] !== undefined) el.value = r[k]; });
    $('#cancelEdit', overlay).onclick = () => overlay.remove();
    form.onsubmit = e => {
      e.preventDefault();
      const obj = {};
      new FormData(form).forEach((v, k) => { obj[k] = v === '' ? null : v; });
      S.updateRecord(recordTab, r.id, obj);
      toast('已更新并重算'); overlay.remove(); viewRecords();
    };
  }

  // ---------- 视图：趋势 ----------
  let trendMetric = 'weight', trendDays = '30';
  function viewTrends() {
    const data = S.allData();
    const p = S.activeProfile();
    const metrics = [
      { key: 'weight', label: '体重', unit: 'kg', target: p.goals.weightTarget, decimals: 1 },
      { key: 'bodyFat', label: '体脂率', unit: '%', target: null, decimals: 1 },
      { key: 'kcal', label: '热量摄入', unit: 'kcal', target: p.goals.kcalTarget, decimals: 0 },
      { key: 'sleep', label: '睡眠时长', unit: '小时', target: 7, decimals: 1 }
    ];
    const m = metrics.find(x => x.key === trendMetric);
    let series;
    if (trendMetric === 'kcal') series = C.kcalTrend(data, trendDays);
    else if (trendMetric === 'sleep') series = C.trendSeries(data.sleeps || [], 'hours', trendDays);
    else series = C.trendSeries(data.measures || [], trendMetric, trendDays);

    render('trends', `
      <div class="page-head"><div><h1>指标趋势</h1><p class="sub">按周看趋势，单日波动不代表结论。</p></div></div>
      <div class="card">
        <div class="chart-toolbar">
          <div class="tabs inline">${metrics.map(x => `<button class="tab ${x.key === trendMetric ? 'active' : ''}" data-metric="${x.key}">${x.label}</button>`).join('')}</div>
          <div class="tabs inline">${[['7', '7天'], ['30', '30天'], ['all', '全部']].map(x => `<button class="tab ${x[0] === trendDays ? 'active' : ''}" data-days="${x[0]}">${x[1]}</button>`).join('')}</div>
        </div>
        <h2>${m.label} <small>(${m.unit})</small></h2>
        ${lineChart(series, { target: m.target, decimals: m.decimals })}
      </div>
    `);
    $$('[data-metric]').forEach(b => b.onclick = () => { trendMetric = b.dataset.metric; viewTrends(); });
    $$('[data-days]').forEach(b => b.onclick = () => { trendDays = b.dataset.days; viewTrends(); });
  }

  // ---------- 视图：报告 ----------
  function viewReport() {
    const data = S.allData();
    const p = S.activeProfile();
    const r = C.weeklyReport(data, p.goals, S.today());
    render('report', `
      <div class="page-head"><div><h1>周期报告</h1><p class="sub">${esc(r.period)}</p></div></div>
      <div class="grid cards-4">
        <div class="card stat"><div class="stat-label">有效记录</div><div class="stat-value">${r.validDays}<small> 天</small></div></div>
        <div class="card stat"><div class="stat-label">热量均值</div><div class="stat-value">${fmt(r.kcalAvg)}<small> kcal</small></div></div>
        <div class="card stat"><div class="stat-label">蛋白质均值</div><div class="stat-value">${fmt(r.proteinAvg)}<small> g</small></div></div>
        <div class="card stat"><div class="stat-label">睡眠均值</div><div class="stat-value">${r.sleepAvg === null ? '—' : r.sleepAvg}<small> h</small></div></div>
      </div>
      <div class="card">
        <h2>体重变化</h2>
        <p>${r.weightStart !== null && r.weightEnd !== null
          ? `从 <b>${r.weightStart.toFixed(1)} kg</b> 到 <b>${r.weightEnd.toFixed(1)} kg</b>（${(r.weightEnd - r.weightStart) >= 0 ? '+' : ''}${(r.weightEnd - r.weightStart).toFixed(1)} kg）`
          : '本周体重数据不足，继续记录体测。'}</p>
      </div>
      <div class="card advice">
        <h2>建议</h2>
        <ul>${r.suggestions.map(s => `<li>${esc(s)}</li>`).join('')}</ul>
        <p class="hint">报告按规则生成，仅供参考，不构成医疗建议。</p>
      </div>
    `);
  }

  // ---------- 视图：档案 ----------
  function viewProfile() {
    const state = S.state;
    const p = S.activeProfile();
    render('profile', `
      <div class="page-head"><div><h1>档案与设置</h1><p class="sub">不同档案数据完全隔离，适合一家人各用各的。</p></div></div>
      <div class="grid two">
        <div class="card">
          <h2>切换档案</h2>
          <div class="profile-list">
            ${state.profiles.map(x => `<div class="profile-item ${x.id === state.activeId ? 'active' : ''}">
              <span>${esc(x.name)}</span>
              <div>
                ${x.id !== state.activeId ? `<button class="mini-btn" data-switch="${x.id}">切换</button>` : '<em>当前</em>'}
              </div></div>`).join('')}
          </div>
          <div class="inline-form">
            <input id="newProfileName" placeholder="新档案名称">
            <button class="btn" id="addProfile">新建</button>
          </div>
        </div>
        <div class="card">
          <h2>目标设置</h2>
          <form id="goalForm" class="form-grid">
            <label>主要目标<select name="goal">
              ${['减脂','增肌','维持','体态改善','睡眠改善','综合管理'].map(g => `<option ${g === p.goals.goal ? 'selected' : ''}>${g}</option>`).join('')}
            </select></label>
            <label>每日热量目标 kcal<input name="kcalTarget" type="number" value="${esc(p.goals.kcalTarget)}"></label>
            <label>每日蛋白质目标 g<input name="proteinTarget" type="number" value="${esc(p.goals.proteinTarget)}"></label>
            <label>体重目标 kg<input name="weightTarget" type="number" step="0.1" value="${esc(p.goals.weightTarget || '')}"></label>
            <div class="form-actions"><button type="submit" class="btn primary">保存目标</button></div>
          </form>
        </div>
      </div>
      <div class="card">
        <h2>数据管理</h2>
        <p class="hint">数据只存在这台设备的浏览器里。清除浏览器数据会丢失，建议定期导出备份。</p>
        <div class="btn-row">
          <button class="btn" id="exportBtn">导出备份</button>
          <button class="btn" id="importBtn">导入备份</button>
          <button class="btn" id="demoBtn">载入示例数据</button>
          <button class="btn danger" id="resetBtn">清空所有数据</button>
        </div>
        <input type="file" id="importFile" accept="application/json" hidden>
      </div>
    `);
    $$('[data-switch]').forEach(b => b.onclick = () => { S.switchProfile(b.dataset.switch); toast('已切换档案'); viewProfile(); });
    $('#addProfile').onclick = () => {
      const name = $('#newProfileName').value.trim() || '新档案';
      S.addProfile(name); toast('档案已创建'); viewProfile();
    };
    $('#goalForm').onsubmit = e => {
      e.preventDefault();
      const obj = {};
      new FormData(e.target).forEach((v, k) => { obj[k] = v === '' ? null : (isNaN(Number(v)) ? v : Number(v)); });
      obj.weightTarget = obj.weightTarget === null ? null : Number(obj.weightTarget);
      S.updateGoals(obj); toast('目标已保存'); viewProfile();
    };
    $('#exportBtn').onclick = () => {
      const blob = new Blob([S.exportData()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'welltrace-backup.json'; a.click();
      URL.revokeObjectURL(url); toast('已导出');
    };
    $('#importBtn').onclick = () => $('#importFile').click();
    $('#importFile').onchange = e => {
      const f = e.target.files[0]; if (!f) return;
      const reader = new FileReader();
      reader.onload = () => { toast(S.importData(reader.result) ? '导入成功' : '导入失败'); viewProfile(); };
      reader.readAsText(f);
    };
    $('#demoBtn').onclick = () => { if (confirm('载入示例数据会覆盖当前档案的记录，继续？')) { S.loadDemo(); toast('示例数据已载入'); go('dashboard'); } };
    $('#resetBtn').onclick = () => { if (confirm('将清空全部档案与记录，不可恢复。确定？')) { S.resetAll(); toast('已清空'); go('dashboard'); } };
  }

  // ---------- 视图：分享 ----------
  function viewShare() {
    render('share', `
      <div class="page-head"><div><h1>分享报告</h1><p class="sub">生成只读链接，对方打开即可查看趋势与报告。</p></div></div>
      <div class="card">
        <h2>生成分享链接</h2>
        <p class="hint">分享内容包含健康数据摘要（趋势与报告），不含原始明细。健康数据敏感，请谨慎转发。</p>
        <button class="btn primary" id="genShare">生成分享码</button>
        <div id="shareResult" class="share-result"></div>
      </div>
      <div class="card">
        <h2>查看已有分享</h2>
        <div class="inline-form">
          <input id="shareCodeInput" placeholder="粘贴分享码">
          <button class="btn" id="viewShare">查看</button>
        </div>
      </div>
    `);
    $('#genShare').onclick = () => {
      const payload = C.buildShareData(S.activeProfile(), S.allData());
      const code = C.encodeShare(payload);
      const url = location.origin + location.pathname + '#/share=' + code;
      $('#shareResult').innerHTML = `
        <p>链接（点选复制）：</p>
        <textarea readonly rows="4">${esc(url)}</textarea>
        <button class="btn" id="copyShare">复制链接</button>`;
      $('#copyShare').onclick = () => {
        const ta = $('#shareResult textarea'); ta.select();
        try { document.execCommand('copy'); toast('已复制'); } catch (e) { toast('请手动复制'); }
      };
      log('info', 'share link generated');
    };
    $('#viewShare').onclick = () => {
      const code = $('#shareCodeInput').value.trim();
      if (code) location.hash = '#/share=' + code;
    };
  }

  function viewShareReadOnly(code) {
    const payload = C.decodeShare(code);
    if (!payload || payload.app !== 'WellTrace') {
      render('share', `<div class="card"><h1>分享链接无效</h1><p>链接可能已损坏，请向分享者重新获取。</p><a class="link" href="#/">返回首页 →</a></div>`);
      return;
    }
    const kcal = lineChart(payload.kcalTrend || [], { decimals: 0 });
    const weight = lineChart(payload.weightTrend || [], { decimals: 1 });
    const rep = payload.report || {};
    render('share', `
      <div class="readonly-banner">只读分享视图 · 数据由分享者提供 · 生成于 ${esc(String(payload.generatedAt || '').slice(0, 10))}</div>
      <div class="page-head"><div><h1>${esc(payload.name)} 的健康报告</h1>
        <p class="sub">目标：${esc(payload.goal || '未设置')} · 数据为脱敏汇总</p></div></div>
      <div class="grid cards-4">
        <div class="card stat"><div class="stat-label">有效记录</div><div class="stat-value">${fmt(rep.validDays)}<small> 天</small></div></div>
        <div class="card stat"><div class="stat-label">热量均值</div><div class="stat-value">${fmt(rep.kcalAvg)}<small> kcal</small></div></div>
        <div class="card stat"><div class="stat-label">睡眠均值</div><div class="stat-value">${rep.sleepAvg === null ? '—' : rep.sleepAvg}<small> h</small></div></div>
        <div class="card stat"><div class="stat-label">体重变化</div><div class="stat-value">${rep.weightStart !== null && rep.weightEnd !== null ? (rep.weightEnd - rep.weightStart).toFixed(1) : '—'}<small> kg</small></div></div>
      </div>
      <div class="grid two">
        <div class="card"><h2>热量趋势</h2>${kcal}</div>
        <div class="card"><h2>体重趋势</h2>${weight}</div>
      </div>
      <div class="card advice"><h2>建议</h2><ul>${(rep.suggestions || []).map(s => `<li>${esc(s)}</li>`).join('')}</ul></div>
      <a class="link" href="#/">我也要记录 →</a>
    `);
  }

  // ---------- 路由分发 ----------
  function route() {
    const v = currentView();
    if (v.name === 'share' && v.code) return viewShareReadOnly(v.code);
    if (v.name === 'share') return viewShare();
    if (v.name === 'records') return viewRecords();
    if (v.name === 'trends') return viewTrends();
    if (v.name === 'report') return viewReport();
    if (v.name === 'profile') return viewProfile();
    return viewDashboard();
  }
  window.addEventListener('hashchange', route);

  // 分享视图用极简外壳（隐藏导航与操作）
  const origRender = render;
  render = function (active, html) {
    if (active === 'share' && currentView().code) {
      $('#app').innerHTML = `<header class="topbar share-top"><div class="topbar-title">衡迹 <span>WellTrace</span></div></header><main class="content">${html}</main>`;
      return;
    }
    origRender(active, html);
  };

  route();
})();
