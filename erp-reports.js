/**
 * Элтой Строй ERP v5.7.0 — Единый модуль «📊 Отчёты и аналитика» (в стиле МойСклад)
 * Объединяет: Дашборд и ОПиУ, Отчёты ОП, Сверку с МойСклад, Требуют разбора,
 * и Выравнивание вступительного баланса на 01.12.2026 (5 блоков).
 */

async function renderReportsHub(main) {
  main = resolveSecPane(main, 'reports');
  const allow = STATE.reportsAllow || { dashboard: true, opreport: true, ms_reconcile: true, anomalies: true, opening_balance: Boolean(STATE.perms && (STATE.perms.isAdmin || STATE.perms.isAccountant)) };
  const tabs = [
    { id: 'dashboard', label: '📈 Дашборд и ОПиУ', ok: allow.dashboard },
    { id: 'opreport', label: '📝 Отчёты ОП', ok: allow.opreport },
    { id: 'ms_reconcile', label: '🔄 Сверка с МойСклад', ok: allow.ms_reconcile },
    { id: 'anomalies', label: '⚠️ Требуют разбора', ok: allow.anomalies },
    { id: 'opening_balance', label: '⚖️ Вступительный баланс 01.12', ok: allow.opening_balance }
  ].filter(t => t.ok);

  if (!tabs.length) {
    main.innerHTML = '<div class="card">У вашей роли нет доступа к отчётам.</div>';
    return;
  }

  let activeTab = STATE.reportsTab || tabs[0].id;
  if (!tabs.some(t => t.id === activeTab)) activeTab = tabs[0].id;
  STATE.reportsTab = activeTab;

  if (!document.getElementById('reports-tab-body')) {
    main.innerHTML = `
      <div class="toolbar" style="margin-bottom:6px;padding-bottom:5px;border-bottom:1px solid var(--border)">
        <h2>📊 Отчёты и аналитика</h2>
        <div id="reports-tabs-bar" style="display:flex;flex-wrap:wrap;gap:4px">
          ${tabs.map(t => `<button class="chip ${t.id === activeTab ? 'active' : ''}" data-rtab="${t.id}" onclick="switchReportsTab('${t.id}')">${t.label}</button>`).join('')}
        </div>
      </div>
      <div id="reports-tab-body"></div>`;
  } else {
    document.querySelectorAll('#reports-tabs-bar [data-rtab]').forEach(el => {
      el.classList.toggle('active', el.dataset.rtab === activeTab);
    });
  }

  const host = document.getElementById('reports-tab-body');
  if (!host) return;
  host.querySelectorAll(':scope > .rep-sub-pane').forEach(p => {
    p.classList.toggle('hidden', p.dataset.repPane !== activeTab);
  });
  let subPane = host.querySelector(':scope > .rep-sub-pane[data-rep-pane="' + activeTab + '"]');
  if (!subPane) {
    subPane = document.createElement('div');
    subPane.className = 'rep-sub-pane';
    subPane.dataset.repPane = activeTab;
    subPane.innerHTML = '<div style="padding:24px;text-align:center;color:var(--muted)">⏳ Загрузка отчёта...</div>';
    host.appendChild(subPane);
  } else {
    subPane.classList.remove('hidden');
  }

  if (activeTab === 'dashboard') await renderDashboard(subPane);
  else if (activeTab === 'opreport') await renderOpReport(subPane);
  else if (activeTab === 'ms_reconcile') await renderMsReconcile(subPane);
  else if (activeTab === 'anomalies') await renderAnomaliesReview(subPane);
  else if (activeTab === 'opening_balance') await renderOpeningBalanceTab(subPane);
}

function switchReportsTab(tabId) {
  STATE.reportsTab = tabId;
  renderReportsHub(getSecPane('reports'));
}

// --- 5-я вкладка: Комплексное выравнивание вступительного баланса на 01.12.2026 ---
async function renderOpeningBalanceTab(container) {
  const isSuperAdmin = Boolean(STATE.perms && STATE.perms.isSuperAdmin);
  const asOf = STATE.obAsOf || new Date().toISOString().slice(0, 10);
  if (!container.dataset._obMounted) {
    container.innerHTML = `<div style="padding:24px;text-align:center;color:var(--muted)">⏳ Снимаем срез движений с 01.12.2026...</div>`;
  }
  const snap = await rpc('getOpeningBalanceSnapshotV57', STATE.uid, asOf);
  if (!snap || !snap.ok) {
    container.innerHTML = `<div class="card">${esc((snap && snap.message) || 'Нет доступа к выравниванию баланса.')}</div>`;
    return;
  }
  container.dataset._obMounted = '1';
  window._obStateV57 = {
    usdRate: snap.usdRate || 87.45,
    asOfDateIso: snap.asOfDateIso || asOf,
    stock: (snap.blocks.stock || []).slice(0, 80),
    cash: snap.blocks.cash || [],
    receivables: snap.blocks.receivables || [],
    suppliers: snap.blocks.suppliers || [],
    otherLiabilities: snap.blocks.otherLiabilities || []
  };

  const renderBlockTable = (key, title, rows, extraHint) => `
    <details class="card" ${key === 'cash' || key === 'receivables' ? 'open' : ''}>
      <summary style="cursor:pointer;font-weight:800;font-size:13.5px">${title} (${rows.length}) ${extraHint ? `<span style="font-weight:400;color:var(--muted);font-size:11.5px">— ${extraHint}</span>` : ''}</summary>
      <div class="table-wrap" data-fixed-height="1" style="max-height:36vh;margin-top:8px"><table>
        <thead><tr><th>Позиция</th><th>Текущ. 01.12</th><th>Увеличения с 01.12</th><th>Уменьшения с 01.12</th><th>Факт сегодня (ввод)</th></tr></thead>
        <tbody>
          ${rows.map((r, i) => `<tr>
            <td><b>${esc(r.name)}</b></td>
            <td>${fmt(r.currentOpening)}</td>
            <td>${fmt(r.increases)}</td>
            <td>${fmt(r.decreases)}</td>
            <td><input class="inp" type="number" step="any" style="width:105px;padding:2px 5px" value="${r.factToday}" oninput="window._obStateV57['${key}'][${i}].factToday = Number(this.value) || 0"></td>
          </tr>`).join('') || '<tr><td colspan="5" style="color:var(--muted);text-align:center">Нет строк</td></tr>'}
        </tbody>
      </table></div>
    </details>`;

  const st = window._obStateV57;
  container.innerHTML = `
    <details class="alert-bar" style="background:#EFF6FF;border-color:#93C5FD;font-size:11.5px">
      <summary><span>⚖️ <b>Выравнивание баланса 01.12.2026:</b> <code>Нач_01.12 = Факт − Увеличения + Уменьшения</code> <span style="font-weight:400;color:#1E40AF;margin-left:4px">▸ подробнее</span></span></summary>
      <div style="margin-top:4px;padding-top:4px;border-top:1px solid #BFDBFE">Декабрьские продажи, касса, ОПиУ и расчёт ЗП <b>не изменяются</b>. Сначала запускайте <b>Предпросмотр (Dry-Run)</b>.</div>
    </details>
    <div class="toolbar">
      <label style="font-size:12px;font-weight:700">Дата сверки: <input type="date" class="inp" value="${esc(st.asOfDateIso)}" onchange="STATE.obAsOf=this.value;renderOpeningBalanceTab(document.getElementById('reports-tab-body'))"></label>
      <label style="font-size:12px;font-weight:700">Курс USD: <input type="number" step="0.01" class="inp" style="width:90px" value="${st.usdRate}" onchange="window._obStateV57.usdRate=Number(this.value)||87.45"></label>
      <button class="btn btn-primary" onclick="runOpeningBalanceUi(true)">🔍 Рассчитать на 01.12 (Dry-Run)</button>
      ${isSuperAdmin ? `<button class="btn btn-green" onclick="runOpeningBalanceUi(false)">💾 Бэкап и применить на 01.12</button>` : '<span class="badge" style="background:#FEF9C3">Применение — только SuperAdmin</span>'}
    </div>
    <div id="ob-result-box"></div>
    ${renderBlockTable('stock', '1. Товарные остатки (топ 80 активных SKU)', st.stock, 'в шт. × себестоимость')}
    ${renderBlockTable('cash', '2. Деньги по кошелькам и банкам', st.cash, 'в сомах')}
    ${renderBlockTable('receivables', '3. Дебиторка клиентов и выкупы', st.receivables, 'в сомах')}
    ${renderBlockTable('suppliers', '4. Кредиторка поставщикам (Аласа бересе)', st.suppliers, 'в сомах')}
    ${renderBlockTable('otherLiabilities', '5. ЗП до 01.12, подотчёт и инвесторы', st.otherLiabilities, 'в сомах')}
  `;
}

async function runOpeningBalanceUi(dryRun) {
  const st = window._obStateV57;
  if (!st) return;
  const payload = Object.assign({}, st, { dryRun: Boolean(dryRun) });
  if (!dryRun) {
    if (!confirm('Шаг 1/2: Будет создан полный бэкап текущих значений на лист «Снимки_Баланса_01_12». Продолжить?')) return;
    if (!confirm('Шаг 2/2: Записать сведённый баланс на лист «Вступительный_Баланс_01_12»? Декабрьские операции НЕ затрагиваются.')) return;
    payload.confirmBackup = true;
    payload.confirmApply = true;
  }
  const r = await rpc('runOpeningBalanceBackfillV57', STATE.uid, payload);
  const box = document.getElementById('ob-result-box');
  if (!r || !r.ok) {
    alert((r && r.message) || 'Ошибка расчёта');
    return;
  }
  const t = r.totals || {};
  const neg = r.negativeWarnings || [];
  if (box) {
    box.innerHTML = `
      <div class="card" style="border-color:${neg.length ? '#F59E0B' : '#6EE7B7'};background:${neg.length ? '#FFFBEB' : '#ECFDF5'}">
        <div style="font-weight:800;margin-bottom:6px">${dryRun ? '📊 Результат предпросмотра (Dry-Run)' : '✅ Баланс записан на лист «Вступительный_Баланс_01_12»'}</div>
        <div class="kpi-grid" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr))">
          <div class="kpi"><div class="lbl">Активы на 01.12</div><div class="val" style="font-size:16px">${fmt(t.assetsAfter)}</div><div style="font-size:11px;color:var(--muted)">было: ${fmt(t.assetsBefore)}</div></div>
          <div class="kpi"><div class="lbl">Обязательства на 01.12</div><div class="val" style="font-size:16px">${fmt(t.liabilitiesAfter)}</div><div style="font-size:11px;color:var(--muted)">было: ${fmt(t.liabilitiesBefore)}</div></div>
          <div class="kpi"><div class="lbl">Капитал (Equity)</div><div class="val" style="font-size:16px;color:${t.equityAfter>=0?'var(--green)':'var(--red)'}">${fmt(t.equityAfter)}</div><div style="font-size:11px;color:var(--muted)">Δ: ${t.equityDelta>=0?'+':''}${fmt(t.equityDelta)} сом</div></div>
        </div>
        ${neg.length ? `<div style="margin-top:8px;padding:8px;background:#FEF2F2;border:1px solid #FCA5A5;border-radius:6px;color:#991B1B;font-size:12px">
          <b>⚠️ Обнаружены отрицательные расчётные значения (${neg.length}):</b><br>
          ${neg.slice(0, 12).map(w => `• [${esc(w.block)}] ${esc(w.name)}: <b>${fmt(w.calculatedOpening)}</b>`).join('<br>')}
        </div>` : '<div style="font-size:12px;color:#065F46;font-weight:700">🟢 Отрицательных расчётных остатков нет.</div>'}
      </div>`;
  }
  if (!dryRun) alert(r.message || 'Готово');
}
