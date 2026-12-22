/**
 * Элтой Строй ERP v5.3.A1 — Управленческий Дашборд (ОПиУ + ДДС + Баланс + Цели + Закрытие месяца)
 * Единый источник правды: Мастер-таблица -> ОПиУ & Дашборд. Без личной темы «Отани».
 */

async function renderDashboard(main) {
  const b = await rpc('getErpDashboardBundle', STATE.uid, {});
  if (!b || !b.ok) {
    main.innerHTML = `<div class="card">${esc((b && b.message) || 'Не удалось загрузить показатели')}</div>`;
    return;
  }
  window._lastDashBundle = b;

  const dp = b.dayProfitability || {};
  const ue = b.unitEconomics || {};
  const pnl = b.pnl;
  const bal = b.balance;
  const cash = b.cash;
  const rf = b.redFlags || {};
  const tgt = b.targets || {};
  const canEditTargets = Boolean(STATE.perms && (STATE.perms.isAdmin || STATE.perms.isAccountant));
  const isSupAdm = Boolean(STATE.perms && STATE.perms.isSuperAdmin);

  // 1) Баннер прибыльности дня (по валовой марже!)
  const dayBanner = `
    <div class="day-banner ${dp.isProfitable ? 'profit' : 'loss'}">
      <div>
        <div style="font-size:17px;font-weight:900">
          ${dp.isProfitable ? '🟢' : '🔴'} День ${dp.isProfitable ? 'прибыльный' : 'убыточный'}: ${dp.dayNetProfit >= 0 ? '+' : ''}${fmt(dp.dayNetProfit)} сом
        </div>
        <div style="font-size:12px;margin-top:3px;opacity:.9">
          Выручка дня: <b>${fmt(dp.dayRevenue)} сом</b> (${dp.dayOrders || 0} зак.) •
          Валовая прибыль: <b>${fmt(dp.dayGrossProfit)} сом</b> ${dp.dayMarginEstimated ? `(оценка ${dp.marginPctUsed}%)` : '(факт по позициям)'} −
          Дневная доля пост. расходов: <b>${fmt(dp.dayFixedShare)} сом</b>
        </div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn btn-primary" onclick="openNewOrderDrawer()">➕ Новый заказ</button>
        ${canEditTargets ? `<button class="btn" onclick="openTargetsDrawer()">🎯 Цели месяца</button>` : ''}
        ${canEditTargets ? `<button class="btn" onclick="openMonthCloseDrawer()">🔒 Закрытие месяца</button>` : ''}
      </div>
    </div>`;

  // 2) Красные флаги
  const flags = [];
  if ((rf.overdueDebtCount || 0) > 0) flags.push(`<span class="flag-chip" onclick="goSec('orders')">⏳ Просрочки/долги >7дн: ${rf.overdueDebtCount} (${fmt(rf.overdueDebtSum)} с)</span>`);
  if ((rf.minusStockCount || 0) > 0) flags.push(`<span class="flag-chip" onclick="goSec('stock')">📉 Минусы на складе: ${rf.minusStockCount} поз.</span>`);
  if ((rf.lowStockCount || 0) > 0) flags.push(`<span class="flag-chip warn" onclick="goSec('stock')">⚠️ Ниже мин. остатка: ${rf.lowStockCount} поз.</span>`);
  if ((rf.personalDebtsTotal || 0) > 0) flags.push(`<span class="flag-chip" onclick="goSec('cash')">👤 Личные счета сотр.: ${fmt(rf.personalDebtsTotal)} с (${rf.personalDebtsCount} чел.)</span>`);
  if ((rf.missingZDays || []).length > 0) flags.push(`<span class="flag-chip warn" onclick="goSec('cash')">🧾 Пропущены Z-отчёты: ${rf.missingZDays.length} дн.</span>`);
  if ((rf.crmOverdue || 0) > 0) flags.push(`<span class="flag-chip warn" onclick="goSec('crm')">📞 Просроч. перезвоны: ${rf.crmOverdue}</span>`);
  if ((rf.opMissing || []).length > 0) flags.push(`<span class="flag-chip warn" onclick="goSec('tabel')">📝 Не сдали ОП: ${rf.opMissing.length}</span>`);
  const flagsHtml = flags.length
    ? `<div class="card" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"><b style="margin-right:4px">🚩 Красные флаги:</b>${flags.join('')}<button class="btn" style="margin-left:auto;padding:4px 10px;font-size:11.5px;border-color:#F59E0B;color:#92400E;background:#FFFBEB" onclick="goSec('anomalies')">⚠️ Требуют разбора →</button></div>`
    : `<div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><span class="flag-chip ok">✅ Критических флагов нет</span><button class="btn" style="padding:4px 10px;font-size:11.5px" onclick="goSec('anomalies')">⚠️ Открыть «Требуют разбора»</button></div>`;

  // 3) Юнит-экономика и цели месяца
  const unitHtml = `
    <div class="kpi-grid">
      <div class="kpi">
        <div class="lbl">Выручка ${esc(b.month)} (План vs Факт)</div>
        <div class="val" style="color:var(--blue)">${fmt(ue.factRevenue)} сом</div>
        <div class="prog-track"><div class="prog-fill" style="width:${Math.min(100, ue.planPct || 0)}%;background:${ue.planPct>=100?'var(--green)':'var(--blue)'}"></div></div>
        <div style="font-size:11px;color:var(--muted);margin-top:4px">${ue.planPct}% от плана ${fmt(ue.planRevenue)} • Оплачено: ${fmt(ue.monthPaid)}</div>
      </div>
      <div class="kpi">
        <div class="lbl">Средний чек (Факт vs Цель)</div>
        <div class="val" style="color:${ue.avgCheckMonth >= ue.targetAvgCheck ? 'var(--green)' : 'var(--orange)'}">${fmt(ue.avgCheckMonth)} сом</div>
        <div style="font-size:11px;color:var(--muted);margin-top:4px">Цель: <b>${fmt(ue.targetAvgCheck)} сом</b> (${ue.avgCheckDeltaPct >= 0 ? '+' : ''}${ue.avgCheckDeltaPct}%) • Сегодня: ${fmt(ue.avgCheckToday)}</div>
      </div>
      <div class="kpi">
        <div class="lbl">Заказы и заявки (CRM)</div>
        <div class="val">${ue.ordersMonth || 0} <span style="font-size:13px;color:var(--muted)">зак.</span></div>
        <div style="font-size:11px;color:var(--muted);margin-top:4px">CRM: ${ue.crmConverted || 0}/${ue.crmTotal || 0} (${ue.crmConvPct || 0}%) • Сегодня: ${ue.ordersToday || 0}</div>
      </div>
      ${cash ? `<div class="kpi">
        <div class="lbl">Деньги в кассах и банках (ДДС)</div>
        <div class="val" style="color:var(--green)">${fmt(cash.total)} сом</div>
        <div style="font-size:11px;color:var(--muted);margin-top:4px">Курс USD: <b>${b.usdRate}</b> • Кошельков: ${(cash.wallets||[]).length}</div>
      </div>` : `<div class="kpi">
        <div class="lbl">Выручка сегодня</div>
        <div class="val" style="color:var(--green)">${fmt(dp.dayRevenue)} сом</div>
        <div style="font-size:11px;color:var(--muted);margin-top:4px">Оплачено сегодня: ${fmt(dp.dayPaid)}</div>
      </div>`}
    </div>`;

  // 4) ОПиУ + Баланс (только для руководства/бухгалтерии)
  const pnlBalHtml = (pnl && bal) ? `
    <div class="grid-2">
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <h3>📊 ОПиУ за ${esc(b.month)} (метод начисления)</h3>
          <span class="badge" style="background:#DEFCF0;color:#065F46">Покрытие себест.: ${pnl.cogsCoveragePct}%</span>
        </div>
        <div class="pnl-row bold"><span>Выручка от продаж</span><span>${fmt(pnl.revenue)} сом</span></div>
        <div class="pnl-row"><span>− Себестоимость проданного</span><span>${fmt(pnl.cogs)} сом</span></div>
        <div class="pnl-row bold" style="background:#DEFCF0;color:#065F46"><span>= Валовая прибыль (${pnl.grossMarginPct}%)</span><span>${fmt(pnl.grossProfit)} сом</span></div>
        <div class="pnl-row"><span>− Комиссии, бонусы − штрафы ОП</span><span>${fmt(pnl.commissionsAndBonuses)} сом</span></div>
        <div class="pnl-row"><span>− Комиссии банков и рассрочек</span><span>${fmt(pnl.bankFees)} сом</span></div>
        <div class="pnl-row"><span>− Налог ЕНД (${(tgt.taxEndPct * 100).toFixed(1)}%)</span><span>${fmt(pnl.taxEnd)} сом</span></div>
        <div class="pnl-row"><span>− Логистика, ГСМ и сервис</span><span>${fmt(pnl.logisticsAndService)} сом</span></div>
        <div class="pnl-row bold" style="background:#E0F2FE;color:#0C4A6E"><span>= Маржинальная прибыль (${pnl.marginalPct}%)</span><span>${fmt(pnl.marginalProfit)} сом</span></div>
        <div class="pnl-row"><span>− Оклады сотрудников</span><span>${fmt(pnl.salariesFixed)} сом</span></div>
        <div class="pnl-row"><span>− Реклама и маркетинг</span><span>${fmt(pnl.ads)} сом</span></div>
        <div class="pnl-row"><span>− Аренда (факт/план)</span><span>${fmt(pnl.rent)} сом</span></div>
        <div class="pnl-row"><span>− Хоз., связь/ПО, прочие</span><span>${fmt(pnl.officeOther)} сом</span></div>
        <div class="pnl-row"><span>− Проценты инвесторам (факт/план)</span><span>${fmt(pnl.investorInterest)} сом</span></div>
        <div class="pnl-row total"><span>= ЧИСТАЯ ПРИБЫЛЬ (${pnl.netMarginPct}%)</span><span>${pnl.netProfit >= 0 ? '+' : ''}${fmt(pnl.netProfit)} сом</span></div>
        <div style="font-size:11px;color:var(--muted);margin-top:6px">Справочно ДДС (не расход ОПиУ): закуп/поставщики <b>${fmt(pnl.ddsSupplies)} сом</b> • старая ЗП/подотчёт <b>${fmt(pnl.ddsOldZpAndSubreport)} сом</b></div>
      </div>

      <div class="card">
        <h3 style="margin-bottom:8px">🏦 Баланс и выход компании в чистый плюс</h3>
        <div class="pnl-row"><span>Денежные средства (кассы и банки)</span><b>${fmt(bal.cash)} сом</b></div>
        <div class="pnl-row"><span>Дебиторская задолженность (в т.ч. выкуп ${fmt(bal.cod)})</span><b>${fmt(bal.receivables)} сом</b></div>
        <div class="pnl-row"><span>Товарные запасы (себестоимость склада)</span><b>${fmt(bal.stock)} сом</b></div>
        <div class="pnl-row bold" style="background:#EFF6FF;color:#1D4ED8"><span>ИТОГО АКТИВЫ</span><span>${fmt(bal.assets)} сом</span></div>
        <div class="pnl-row"><span>Кредиторская задолженность (поставщики/инвесторы)</span><b>${fmt(bal.payables)} сом</b></div>
        <div class="pnl-row"><span>Задолженность по зарплате (к выплате)</span><b>${fmt(bal.payrollDebt)} сом</b></div>
        <div class="pnl-row bold" style="background:#FEF2F2;color:#B91C1C"><span>ИТОГО ОБЯЗАТЕЛЬСТВА</span><span>${fmt(bal.liabilities)} сом</span></div>
        <div class="pnl-row total" style="background:${bal.inPlus ? '#DCFCE7' : '#FEE2E2'};color:${bal.inPlus ? '#166534' : '#991B1B'}">
          <span>ЧИСТЫЙ КАПИТАЛ (Активы − Долги)</span>
          <span>${bal.equity >= 0 ? '+' : ''}${fmt(bal.equity)} сом</span>
        </div>
        <div style="font-size:12px;margin-top:8px;padding:8px;border-radius:7px;background:#F8FAFC">
          ${bal.inPlus
            ? '🟢 <b>Компания в устойчивом плюсе!</b>'
            : `🎯 <b>До выхода компании в ноль:</b> ${fmt(bal.gapToZero)} сом`}
        </div>
        <h4 style="margin:12px 0 6px;font-size:12.5px">Разбивка выручки по 3 точкам (${esc(b.month)})</h4>
        ${renderMiniBars([
          { label: 'Магазин №1', val: b.byBranch?.mag || 0, color: '#0D8A56' },
          { label: 'Склад №1 (офис)', val: b.byBranch?.rear || 0, color: '#036CE5' },
          { label: 'Ош (Склад №2)', val: b.byBranch?.osh || 0, color: '#DB5202' }
        ])}
      </div>
    </div>` : `
    <div class="card">
      <h3 style="margin-bottom:8px">Разбивка выручки по точкам (${esc(b.month)})</h3>
      ${renderMiniBars([
        { label: 'Магазин №1', val: b.byBranch?.mag || 0, color: '#0D8A56' },
        { label: 'Склад №1 (офис)', val: b.byBranch?.rear || 0, color: '#036CE5' },
        { label: 'Ош (Склад №2)', val: b.byBranch?.osh || 0, color: '#DB5202' }
      ])}
    </div>`;

  // 5) График выручки по дням (SVG) + Рейтинг менеджеров + Расходы
  const dailyChart = renderDailyRevenueSvg(b.dailySeries || [], ue.planPerDay || 0);
  const topMgrHtml = (b.topManagers || []).map((m, i) => `
    <tr><td>${i + 1}</td><td><b>${esc(m.manager)}</b></td><td>${m.orders}</td><td><b>${fmt(m.revenue)}</b></td><td style="color:var(--green)">${fmt(m.paid)}</td></tr>`).join('');
  const expBars = renderMiniBars((b.expenseBreakdown || []).map(x => ({ label: x.article, val: x.sum, color: '#64748B' })));

  main.innerHTML = `
    <div class="toolbar">
      <h2 style="font-size:18px;margin-right:6px">⚡ Главная (ОПиУ) — ${esc(b.todayDisplay)}</h2>
      <span class="badge" style="background:#E4F1FB;color:#036CE5">${esc(b.scope?.label || '')}</span>
      ${(b.closedMonths || []).length ? `<span class="badge" style="background:#E2E8F0;color:#334155">Закрытые периоды: ${esc(b.closedMonths.join(', '))}</span>` : ''}
      ${isSupAdm ? `<button class="btn" style="margin-left:auto" onclick="setupPnlFromUi()">🔄 Обновить лист ОПиУ</button>` : ''}
    </div>
    ${dayBanner}
    ${flagsHtml}
    ${unitHtml}
    ${pnlBalHtml}
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <h3>📈 Выручка по дням (${esc(b.month)})</h3>
        <span style="font-size:11.5px;color:var(--muted)">Пунктир: дневной план ${fmt(ue.planPerDay)} сом</span>
      </div>
      ${dailyChart}
    </div>
    <div class="grid-2">
      <div class="card">
        <h3 style="margin-bottom:8px">🏆 Рейтинг менеджеров (${esc(b.month)})</h3>
        <div class="table-wrap" style="max-height:300px"><table><thead><tr><th>#</th><th>Менеджер</th><th>Зак.</th><th>Выручка</th><th>Оплачено</th></tr></thead><tbody>${topMgrHtml || '<tr><td colspan="5">Нет данных</td></tr>'}</tbody></table></div>
      </div>
      <div class="card">
        <h3 style="margin-bottom:8px">${b.expenseBreakdown && b.expenseBreakdown.length ? '💸 Структура расходов ДДС (ТОП-10)' : '🎯 Воронка заказов по статусам'}</h3>
        ${b.expenseBreakdown && b.expenseBreakdown.length
          ? expBars
          : renderMiniBars(Object.entries(b.funnel || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: k, val: v, color: '#1F75A8', unit: ' зак.' })))}
      </div>
    </div>
  `;
}

function renderMiniBars(rows) {
  if (!rows || !rows.length) return '<div style="color:#94A3B8;font-size:12px">Нет данных</div>';
  const max = Math.max(1, ...rows.map(r => Number(r.val) || 0));
  return rows.map(r => {
    const pct = Math.max(1, Math.round(((Number(r.val) || 0) / max) * 100));
    return `<div style="margin-bottom:7px">
      <div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:2px"><span>${esc(r.label)}</span><b>${fmt(r.val)}${r.unit || ' сом'}</b></div>
      <div style="height:7px;background:#E2E8F0;border-radius:999px;overflow:hidden"><div style="height:100%;width:${pct}%;background:${r.color || '#1F75A8'}"></div></div>
    </div>`;
  }).join('');
}

function renderDailyRevenueSvg(series, planPerDay) {
  if (!series || !series.length) return '<div style="color:#94A3B8;padding:12px">Нет заказов за месяц</div>';
  const W = 760, H = 200, topPad = 24, botPad = 24, sidePad = 24;
  const plotH = H - topPad - botPad;
  const maxVal = Math.max(1, planPerDay * 1.1, ...series.map(d => d.revenue));
  const barW = Math.max(8, Math.floor((W - sidePad * 2) / series.length) - 4);
  const planY = H - botPad - Math.round((planPerDay / maxVal) * plotH);

  const fmtShort = v => v >= 1000000 ? (v / 1000000).toFixed(1).replace(/\.0$/, '') + 'м' : Math.round(v / 1000) + 'к';
  const bars = series.map((d, i) => {
    const x = sidePad + i * ((W - sidePad * 2) / series.length) + 2;
    const h = Math.max(2, Math.round((d.revenue / maxVal) * plotH));
    const y = H - botPad - h;
    const col = d.revenue >= planPerDay ? '#0D8A56' : '#1F75A8';
    const lbl = d.revenue > 0
      ? `<text x="${(x + barW / 2).toFixed(1)}" y="${Math.max(11, y - 4)}" font-size="8.5" font-weight="700" text-anchor="middle" fill="#334155">${fmtShort(d.revenue)}</text>`
      : '';
    return `<rect x="${x.toFixed(1)}" y="${y}" width="${barW}" height="${h}" rx="3" fill="${col}"><title>${d.day} число: ${fmt(d.revenue)} сом (${d.orders} зак.)</title></rect>
      ${lbl}
      <text x="${(x + barW / 2).toFixed(1)}" y="${H - 8}" font-size="9.5" text-anchor="middle" fill="#64748B">${d.day}</text>`;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-height:230px;display:block">
    <line x1="${sidePad}" y1="${H - botPad}" x2="${W - sidePad}" y2="${H - botPad}" stroke="#CBD5E1"/>
    ${planPerDay > 0 ? `<line x1="${sidePad}" y1="${planY}" x2="${W - sidePad}" y2="${planY}" stroke="#DB5202" stroke-dasharray="5,4" stroke-width="1.5"/>` : ''}
    ${bars}
  </svg>`;
}

async function setupPnlFromUi() {
  if (!confirm('Пересобрать/обновить лист «ОПиУ» в Мастер-таблице (ручные цели G5:G10 сохранятся)?')) return;
  const r = await rpc('setupPnlAndTargetsV53', STATE.uid, {});
  alert(r.ok ? `✅ ОПиУ обновлён! Выручка: ${fmt(r.summary?.revenue)} • Чистая прибыль: ${fmt(r.summary?.netProfit)} сом` : (r.message || 'Ошибка'));
  if (r.ok) refreshCurrentPage();
}

function openTargetsDrawer() {
  const t = (window._lastDashBundle && window._lastDashBundle.targets) || {};
  openDrawer(`
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
      <h2>🎯 Цели и нормативы месяца</h2>
      <button class="btn" onclick="closeDrawer()">✕</button>
    </div>
    <p style="font-size:12px;color:var(--muted);margin-bottom:12px">Синхронизируются с <b>Мастер-таблица → ОПиУ!G5:G10</b> и <b>Показатели_МС!B4</b>.</p>
    <div style="display:grid;gap:8px">
      <label style="font-size:12px;font-weight:700">План выручки за месяц (сом)<input id="tg-rev" class="inp" type="number" style="width:100%;margin-top:3px" value="${Math.round(t.planRevenue || 15000000)}"></label>
      <label style="font-size:12px;font-weight:700">Целевой средний чек (сом)<input id="tg-chk" class="inp" type="number" style="width:100%;margin-top:3px" value="${Math.round(t.targetAvgCheck || 32000)}"></label>
      <label style="font-size:12px;font-weight:700">Норма постоянных расходов / мес (сом)<input id="tg-fix" class="inp" type="number" style="width:100%;margin-top:3px" value="${Math.round(t.fixedExpensesMonth || 1200000)}"></label>
      <label style="font-size:12px;font-weight:700">Ставка ЕНД расчётная (%)<input id="tg-tax" class="inp" type="number" step="0.1" style="width:100%;margin-top:3px" value="${((t.taxEndPct || 0.04) * 100).toFixed(1)}"></label>
      <label style="font-size:12px;font-weight:700">Плановая аренда / мес (сом)<input id="tg-rent" class="inp" type="number" style="width:100%;margin-top:3px" value="${Math.round(t.plannedRent || 0)}"></label>
      <label style="font-size:12px;font-weight:700">Плановые % инвесторам / мес (сом)<input id="tg-inv" class="inp" type="number" style="width:100%;margin-top:3px" value="${Math.round(t.plannedInvestorInterest || 0)}"></label>
    </div>
    <button class="btn btn-primary" style="width:100%;margin-top:14px" onclick="saveTargetsFromUi()">💾 Сохранить цели месяца</button>
  `);
}

async function saveTargetsFromUi() {
  const r = await rpc('saveMonthlyTargetsV53', STATE.uid, {
    planRevenue: document.getElementById('tg-rev').value,
    targetAvgCheck: document.getElementById('tg-chk').value,
    fixedExpensesMonth: document.getElementById('tg-fix').value,
    taxEndPct: Number(document.getElementById('tg-tax').value) / 100,
    plannedRent: document.getElementById('tg-rent').value,
    plannedInvestorInterest: document.getElementById('tg-inv').value
  });
  alert(r.message || 'Готово');
  if (r.ok) { closeDrawer(); refreshCurrentPage(); }
}

async function openMonthCloseDrawer() {
  openDrawer('<div style="padding:20px">⏳ Загружаем предпросмотр закрытия месяца...</div>');
  const r = await rpc('closeMonthPeriodV53', STATE.uid, { dryRun: true });
  if (!r || !r.ok) { openDrawer(`<div class="card">${esc((r && r.message) || 'Ошибка')}</div>`); return; }
  const isSupAdm = Boolean(STATE.perms && STATE.perms.isSuperAdmin);
  openDrawer(`
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
      <h2>🔒 Закрытие месяца (${esc(r.month)})</h2>
      <button class="btn" onclick="closeDrawer()">✕</button>
    </div>
    <div class="card" style="background:#FFFBEB;border-color:#FCD34D">
      <b>Предпросмотр перехода ${esc(r.month)} → ${esc(r.nextMonth)}</b><br>
      Сотрудников в ведомости: <b>${r.employeesCount}</b> • Перенос остатка долга ЗП: <b>${fmt(r.totalPayoutCarry)} сом</b><br>
      ${r.pnlPreview ? `ОПиУ: Выручка <b>${fmt(r.pnlPreview.revenue)}</b> • Валовая <b>${fmt(r.pnlPreview.grossProfit)}</b> • Чистая <b>${fmt(r.pnlPreview.netProfit)} сом</b>` : ''}
      ${r.alreadyClosed ? '<div style="color:#DC2626;font-weight:800;margin-top:6px">⚠️ Этот месяц уже закрыт.</div>' : ''}
    </div>
    <div class="table-wrap" style="max-height:36vh;margin-bottom:12px"><table><thead><tr><th>Сотрудник</th><th>Начислено</th><th>Удержано</th><th>К выплате (перенос)</th></tr></thead><tbody>
      ${(r.employees || []).map(e => `<tr><td><b>${esc(e.fio)}</b></td><td>${fmt(e.accrued)}</td><td>${fmt(e.withheld)}</td><td style="font-weight:800;color:${e.carryToNext>0?'var(--red)':'var(--green)'}">${fmt(e.carryToNext)}</td></tr>`).join('')}
    </tbody></table></div>
    ${isSupAdm && !r.alreadyClosed ? `
      <label style="display:flex;gap:6px;align-items:center;margin-bottom:6px;font-weight:700"><input type="checkbox" id="cm-carry" checked> Перенести остаток долга ЗП на ${esc(r.nextMonth)} (с бэкапом)</label>
      <label style="display:flex;gap:6px;align-items:center;margin-bottom:12px;font-weight:700"><input type="checkbox" id="cm-switch" checked> Переключить все 4 таблицы на ${esc(r.nextMonth)}</label>
      <button class="btn btn-danger" style="width:100%" onclick="confirmCloseMonthUi('${esc(r.month)}')">🔒 Подтвердить закрытие ${esc(r.month)}</button>
    ` : `<div style="font-size:12px;color:var(--muted)">Финальное закрытие месяца выполняет только Генеральный администратор.</div>`}
  `);
}

async function confirmCloseMonthUi(month) {
  if (!confirm(`ВЫ УВЕРЕНЫ?\nМесяц ${month} будет закрыт для редактирования, ведомость ЗП уйдёт в архив.`)) return;
  const r = await rpc('closeMonthPeriodV53', STATE.uid, {
    dryRun: false,
    month,
    carryOverPayrollDebt: document.getElementById('cm-carry').checked,
    switchToNextMonth: document.getElementById('cm-switch').checked
  });
  alert(r.message || 'Готово');
  if (r.ok) { closeDrawer(); refreshCurrentPage(); }
}
