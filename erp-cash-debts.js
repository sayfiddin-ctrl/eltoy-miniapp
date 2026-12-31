/**
 * Элтой Строй ERP v5.3.A2 — Касса и банк (ДДС, 5 форм), Дебиторская задолженность,
 * Кредиторская задолженность («Аласа бересе») с оплатой и историей прямо из строки.
 */

async function renderCash(main, append=false) {
  main = resolveSecPane(main, 'cash');
  if (append) { await loadCashJournalOnly(true); return; }
  const cf = STATE.cashFilter;
  const [bals, pDebts, missZ, pendDep] = await Promise.all([
    rpc('getWalletBalances', STATE.uid),
    rpc('getPersonalAccountDebts', STATE.uid),
    rpc('getMissingZReportDays', STATE.uid, 7),
    rpc('getPendingDepositRequests', STATE.uid).catch(() => ({ requests: [] }))
  ]);
  const wList = (bals.wallets || []);
  const totalBal = wList.reduce((s, w) => s + (Number(w.balance) || 0), 0);
  const zeroCount = wList.filter(w => Math.abs(Number(w.balance) || 0) < 0.01).length;
  const hideZero = localStorage.getItem('ERP_CASH_HIDE_ZERO') === '1';
  const collapseW = localStorage.getItem('ERP_CASH_COLLAPSE_W') === '1';
  const wHtml = wList.map(w => {
    const isZero = Math.abs(Number(w.balance) || 0) < 0.01;
    const isAct = cf.wallet && cf.wallet === w.wallet;
    const hideCls = (isZero && hideZero && !isAct) ? ' hidden' : '';
    return `<div class="wallet-pill${isZero ? ' zero-wal' : ''}${isAct ? ' active-wal' : ''}${hideCls}" data-wallet="${esc(w.wallet)}" title="Клик — фильтр по кошельку «${esc(w.wallet)}» (${fmt(w.balance)} сом)" onclick="toggleCashWalletFilter('${esc(w.wallet).replace(/'/g, "\\'")}')"><div class="w-name">${esc(w.wallet)}</div><div class="w-val" style="color:${w.balance < 0 ? 'var(--red)' : (isZero ? 'var(--muted)' : 'var(--green)')}">${fmt(w.balance)}</div></div>`;
  }).join('');
  const depList = (pendDep && (pendDep.requests || pendDep.items)) || [];
  const initWallets = (window._cashWalletsCache && window._cashWalletsCache.length) ? window._cashWalletsCache : wList.map(w => w.wallet);
  const missDays = (missZ.missingDays || []);
  const firstMiss = missDays[0] || {};
  const alertsHtml =
    (depList.length ? `<div class="alert-bar" style="background:#FFFBEB;border-color:#F59E0B">
      <div style="font-weight:700;margin-bottom:2px">💳 Заявки на подтверждение задатка / оплаты (ПД-*): ${depList.length}</div>
      <div style="${depList.length > 3 ? 'max-height:110px;overflow-y:auto;' : ''}">${depList.map(d => {
        const recUrl = d.receiptUrl || d.photoUrl || '';
        const who = d.requesterFio || d.manager || '';
        return `<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;padding:3px 0;font-size:11.5px;border-top:1px solid #FDE68A">
          <div>
            <b>${esc(d.id)}</b> • <a href="#" onclick="event.preventDefault();openOrderDrawer('${esc(d.orderId)}')" style="color:var(--blue);font-weight:700">${esc(d.orderId)}</a> (${esc(d.clientName || '')}) • <b>${fmt(d.amount)} с</b> → ${esc(d.wallet)}${who ? ` (${esc(who)})` : ''}
            ${recUrl ? `<a href="${esc(recUrl)}" target="_blank" rel="noopener" style="color:var(--blue);font-weight:700;margin-left:4px">🧾 Чек</a>` : '<span style="color:#B45309;margin-left:4px;font-size:11px">(без фото)</span>'}
          </div>
          <div style="display:flex;gap:4px">
            <button type="button" class="btn btn-green" style="padding:2px 7px;font-size:11px" onclick="respondDepositUi('${esc(d.id)}','approve','${esc(d.wallet||'').replace(/'/g,"")}',${Number(d.amount)||0})">✅ Подтвердить</button>
            <button type="button" class="btn btn-danger" style="padding:2px 7px;font-size:11px" onclick="respondDepositUi('${esc(d.id)}','reject')">❌ Нет</button>
          </div>
        </div>`;
      }).join('')}</div>
    </div>` : '') +
    ((pDebts.debts||[]).length?`<div class="alert-bar" style="background:#FEF2F2;border-color:#FCA5A5"><b>👤 Личные счета сотр. (срок — тот же день):</b>
      ${pDebts.debts.map(d=>`<div style="display:flex;justify-content:space-between;align-items:center;padding:3px 0;font-size:11.5px;border-top:1px solid #FECACA">
        <span>• ${esc(d.fio)}: <b>${fmt(d.balance)} с</b> (${esc((d.orders||[]).join(', '))}) ${d.overdue?'⚠️ ПРОСРОЧЕН':''}</span>
        <button class="btn btn-green" style="padding:2px 7px;font-size:11px" onclick="settlePersonalDebtUi('${esc(d.fio).replace(/'/g,"\\'")}',${Math.round(d.balance)})">✅ Погасить</button>
      </div>`).join('')}</div>`:'') +
    (missDays.length ? `<details class="alert-bar" style="background:#FEF9C3;border-color:#FCD34D">
      <summary>
        <span>⚠️ <b>${(missZ && missZ.isController) ? 'Не сданы Z-отчёты кассиров (Нуржигит / Улукбек / Иман)' : 'Пропущенные Z-отчёты'}:</b> ${missDays.length} дн. (последний: ${esc(firstMiss.dateIso || '')} — ${(firstMiss.wallets||[]).length} кош.) <span style="font-weight:400;color:#854D0E;margin-left:4px">▸ подробнее</span></span>
        ${(missZ && missZ.isZReporter) ? `<button type="button" class="btn" style="padding:2px 8px;font-size:11px" onclick="event.preventDefault();event.stopPropagation();openZReportDrawer('${esc(firstMiss.dateIso||'')}')">Закрыть Z-отчёт</button>` : ''}
      </summary>
      <div style="font-size:11.5px;margin-top:5px;padding-top:5px;border-top:1px solid #FDE047;line-height:1.4">${missDays.map(d=>{
        if (d.byOwner && Object.keys(d.byOwner).length) {
          const parts = Object.entries(d.byOwner).map(([own, ws]) => `<b>${esc(own)}</b> (${esc(ws.join(', '))})`);
          return `<div>• <b>${esc(d.dateIso)}</b>: ${parts.join(' • ')}</div>`;
        }
        return `<div>• <b>${esc(d.dateIso)}</b>: ${esc((d.wallets||[]).join(', '))}</div>`;
      }).join('')}</div>
    </details>` : '');

  if (document.getElementById('cash-j-wrap') && document.getElementById('cash-wallets-grid')) {
    const totEl = document.getElementById('cash-total-bal-val');
    if (totEl) { totEl.textContent = fmt(totalBal) + ' с'; totEl.style.color = totalBal < 0 ? 'var(--red)' : 'var(--green)'; }
    patchHtmlIfChanged(document.getElementById('cash-alerts-wrap'), alertsHtml);
    patchHtmlIfChanged(document.getElementById('cash-wallets-grid'), wHtml);
    await loadCashJournalOnly(false);
    return;
  }

  main.innerHTML = `
    <div class="toolbar">
      <h2>💰 Касса и банки (ДДС)</h2>
      <button class="btn btn-green" onclick="openCashInputDrawer('Приход')">➕ Приход</button>
      <button class="btn btn-danger" onclick="openCashInputDrawer('Расход')">➖ Расход</button>
      <button class="btn" onclick="openCashInputDrawer('Перевод')">🔁 Перевод</button>
      <button class="btn" onclick="openSubreportDrawer()">💼 Подотчёт</button>
      ${(missZ && missZ.isZReporter) || (STATE.perms && STATE.perms.isSuperAdmin) ? `<button class="btn btn-primary" onclick="openZReportDrawer()">🧾 Z-отчёт</button>` : ''}
      <button class="btn" onclick="exportCsv('cash.csv',['Стр','Дата','Автор','Тип','Кошелёк','Статья','Контрагент','Сумма','Комиссия','Нетто','Комментарий'],STATE.cashItems.map(x=>[x.row,x.date,x.author,x.type,x.wallet,x.article,x.target,x.amount,x.bankFee,x.net,x.comment]))">⬇️ CSV</button>
      <button class="btn" onclick="renderCash(document.getElementById('main-content'),false)">↻</button>
      <span class="stat-pill" style="margin-left:auto"><span class="lbl">Итого:</span><span id="cash-total-bal-val" class="val" style="color:${totalBal<0?'var(--red)':'var(--green)'}">${fmt(totalBal)} с</span></span>
      ${zeroCount ? `<button type="button" class="chip${hideZero ? ' active' : ''}" id="cash-hide-zero-btn" onclick="toggleCashHideZero()">👁 Скрыть 0 (${zeroCount})</button>` : ''}
      <button type="button" class="chip" id="cash-toggle-w-btn" onclick="toggleCashWalletsCollapse()">${collapseW ? '▾ Кошельки' : '▴ Кошельки'}</button>
    </div>
    <div id="cash-alerts-wrap">${alertsHtml}</div>
    <div id="cash-wallets-grid" class="wallet-strip${collapseW ? ' hidden' : ''}">${wHtml}</div>
    <div class="toolbar">
      <div style="display:inline-flex;gap:4px;align-items:center">
        <input id="cf-q" class="inp" value="${esc(cf.q)}" placeholder="Поиск: заказ, ФИО, сумма..." style="width:190px" onkeydown="if(event.key==='Enter')applyCashFilterErp()">
        <button type="button" class="btn btn-primary" onclick="applyCashFilterErp()">🔍 Найти</button>
      </div>
      <select id="cf-wal" class="inp" onchange="applyCashFilterErp()"><option value="">Все кошельки</option>${initWallets.map(w=>`<option value="${esc(w)}"${w===cf.wallet?' selected':''}>${esc(w)}</option>`).join('')}</select>
      <select id="cf-type" class="inp" onchange="applyCashFilterErp()"><option value="">Все типы</option><option value="Приход"${cf.type==='Приход'?' selected':''}>Приход</option><option value="Расход"${cf.type==='Расход'?' selected':''}>Расход</option><option value="СТОП"${cf.type==='СТОП'?' selected':''}>СТОП</option></select>
      <input id="cf-from" class="inp" type="date" value="${esc(cf.dateFrom)}" onchange="applyCashFilterErp()">
      <input id="cf-to" class="inp" type="date" value="${esc(cf.dateTo)}" onchange="applyCashFilterErp()">
      <span id="cash-j-count" style="font-size:11px;color:var(--muted)">⏳ Загрузка...</span>
    </div>
    <div id="cash-j-wrap"><div style="padding:16px;text-align:center;color:var(--muted)">⏳ Загрузка журнала кассы...</div></div>`;
  await loadCashJournalOnly(false);
}

async function loadCashJournalOnly(append=false) {
  const wrap = document.getElementById('cash-j-wrap');
  const cntEl = document.getElementById('cash-j-count');
  if (!wrap) return;
  if (!append) { STATE.cashFilter.offset = 0; STATE.cashItems = []; wrap.style.opacity = '0.6'; }
  const cf = STATE.cashFilter;
  const hist = await rpc('getCashJournalPage', STATE.uid, { offset: cf.offset, limit: 60, q: cf.q, wallet: cf.wallet, type: cf.type, dateFrom: cf.dateFrom, dateTo: cf.dateTo });
  wrap.style.opacity = '1';
  if (!hist || !hist.ok) { wrap.innerHTML = `<div class="card">${esc((hist&&hist.message)||'Ошибка')}</div>`; return; }
  if (Array.isArray(hist.wallets) && hist.wallets.length) {
    window._cashWalletsCache = hist.wallets;
    const walSel = document.getElementById('cf-wal');
    if (walSel) walSel.innerHTML = `<option value="">Все кошельки</option>` + hist.wallets.map(w => `<option value="${esc(w)}"${w===cf.wallet?' selected':''}>${esc(w)}</option>`).join('');
  }
  STATE.cashItems = append ? STATE.cashItems.concat(hist.items || []) : (hist.items || []);
  STATE.cashFilter.offset = STATE.cashItems.length;
  window._cashCanEdit = Boolean(hist.canAdminEdit);
  window._cashTotalCount = Number(hist.total) || STATE.cashItems.length;
  const canEdit = window._cashCanEdit;
  if (cntEl) cntEl.textContent = `Показано ${STATE.cashItems.length} из ${window._cashTotalCount}`;
  wrap.innerHTML = `<div class="table-wrap"><table><thead><tr><th>Стр</th><th>Дата</th><th>Кто</th><th>Тип</th><th>Кошелёк</th><th>Статья</th><th>Контрагент/Заказ</th><th>Сумма</th><th>Комиссия</th><th>Нетто</th><th>Комментарий</th>${canEdit?'<th>Действия</th>':''}</tr></thead><tbody id="cash-j-tbody">
    ${STATE.cashItems.map(x => renderCashJournalRowHtml(x, canEdit)).join('') || '<tr><td colspan="12" style="text-align:center;color:var(--muted);padding:18px">Записей нет</td></tr>'}
    </tbody></table></div>
    ${hist.hasMore?`<div style="text-align:center;margin-top:10px"><button class="btn" onclick="loadCashJournalOnly(true)">Показать ещё 60</button></div>`:''}`;
}

function renderCashJournalRowHtml(x, canEdit) {
  return `<tr data-cash-row="${x.row || ''}" class="${x.row ? 'clickable-row' : ''}" style="${x.isStop?'background:#FEF2F2;color:#94A3B8':''}" ${x.row?`onclick="openCashDocCardErp(${x.row})"`:''}><td>${x.row || 'new'}</td><td>${esc(x.date)}</td><td>${esc(x.author)}</td><td>${esc(x.type)}</td><td>${esc(x.wallet)}</td><td>${esc(x.article)}</td><td><b>${esc(x.target)}</b></td><td><b>${fmt(x.amount)}</b></td><td>${fmt(x.bankFee)}</td><td>${fmt(x.net)}</td><td style="max-width:260px">${clampCellHtml(x.comment, 2)}</td>${canEdit?`<td style="white-space:nowrap" onclick="event.stopPropagation()">${(!x.isStop && x.row)?`<button class="cbtn" onclick="event.stopPropagation();openCashDocCardErp(${x.row})">✏️</button> <button class="cbtn" style="color:#DC2626" onclick="event.stopPropagation();stornoCashErp(${x.row})">🚫</button>`:(x.isStop?'СТОП':'✅')}</td>`:''}</tr>`;
}

// v5.7.13: точечная вставка 1 новой строки сверху журнала + локальный пересчёт кошелька (0 мс, БЕЗ перезагрузки всей страницы и фильтров!)
function applyCashMutationLocal(payload, r) {
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  const dtStr = `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const author = (STATE.user && STATE.user.fio) || '';
  const amt = Number(payload.amount) || 0;
  const fee = Number(payload.bankFee) || 0;
  const net = payload.mode === 'Приход' ? Math.max(0, amt - fee) : amt;

  // 1) Обновляем локальный баланс затронутых кошельков в карточках сверху (#cash-wallets-grid)
  const deltaWallet = (wName, delta) => {
    if (!wName || !delta) return;
    if (window._cashTopCache && Array.isArray(window._cashTopCache.wallets)) {
      const rec = window._cashTopCache.wallets.find(w => w.wallet === wName);
      if (rec) rec.balance = Math.round(((Number(rec.balance) || 0) + delta) * 100) / 100;
    }
    const pill = Array.from(document.querySelectorAll('#cash-wallets-grid .wallet-pill')).find(el => el.dataset.wallet === wName);
    if (pill) {
      const valEl = pill.querySelector('.w-val, b, strong') || pill.lastElementChild;
      const rec = window._cashTopCache && (window._cashTopCache.wallets || []).find(w => w.wallet === wName);
      if (valEl && rec) valEl.textContent = fmt(Math.round(rec.balance)) + ' с';
    }
  };
  if (payload.mode === 'Приход') deltaWallet(payload.wallet, +net);
  else if (payload.mode === 'Расход') deltaWallet(payload.wallet, -amt);
  else if (payload.mode === 'Перевод') { deltaWallet(payload.walletFrom, -amt); deltaWallet(payload.walletTo, +amt); }

  // 2) Вставляем новую строку сверху в существующий <tbody> (фильтры и шапка не перерисовываются!)
  const tbody = document.getElementById('cash-j-tbody');
  if (tbody) {
    const newItems = payload.mode === 'Перевод'
      ? [
          { row: (r && r.rowTo) || '', date: dtStr, author, type: 'Приход', wallet: payload.walletTo, article: 'Перевод между кошельками', target: payload.walletFrom, amount: amt, bankFee: 0, net: amt, comment: payload.comment || '', isStop: false },
          { row: (r && r.rowFrom) || '', date: dtStr, author, type: 'Расход', wallet: payload.walletFrom, article: 'Перевод между кошельками', target: payload.walletTo, amount: amt, bankFee: 0, net: amt, comment: payload.comment || '', isStop: false }
        ]
      : [{ row: (r && r.row) || '', date: dtStr, author, type: payload.mode, wallet: payload.wallet, article: payload.article, target: payload.counterparty, amount: amt, bankFee: fee, net, comment: payload.comment || '', isStop: false }];

    const cf = STATE.cashFilter || {};
    const qLow = String(cf.q || '').trim().toLowerCase();
    const canEdit = Boolean(window._cashCanEdit);
    let added = 0;
    newItems.reverse().forEach(it => {
      if (cf.wallet && it.wallet !== cf.wallet) return;
      if (cf.type && it.type !== cf.type) return;
      if (qLow && (it.target + ' ' + it.article + ' ' + it.comment + ' ' + it.wallet).toLowerCase().indexOf(qLow) === -1) return;
      STATE.cashItems.unshift(it);
      window._cashTotalCount = (window._cashTotalCount || 0) + 1;
      if (tbody.querySelector('td[colspan]')) tbody.innerHTML = '';
      tbody.insertAdjacentHTML('afterbegin', renderCashJournalRowHtml(it, canEdit));
      added++;
    });
    if (added > 0) {
      const cntEl = document.getElementById('cash-j-count');
      if (cntEl) cntEl.textContent = `Показано ${STATE.cashItems.length} из ${window._cashTotalCount}`;
    }
  }

  // 3) Если мы на вкладке «Кредиторка», локально обновляем остаток КРД-* / поставщика без перезагрузки
  if (payload.mode === 'Расход' && payload.counterparty) {
    const cpLow = String(payload.counterparty).trim().toLowerCase();
    const krdM = /^(крд-\d+)/i.exec(cpLow);
    if (Array.isArray(window._otherCreditorsCache)) {
      const k = window._otherCreditorsCache.find(x => String(x.name || '').toLowerCase() === cpLow || (krdM && String(x.name || '').toLowerCase().indexOf(krdM[1]) === 0));
      if (k) {
        k.paid = Math.round(((Number(k.paid) || 0) + amt) * 100) / 100;
        k.remaining = Math.max(0, Math.round(((Number(k.sum) || 0) - k.paid) * 100) / 100);
        k.status = k.remaining <= 0 ? 'Погашен' : 'Частично оплачен';
      }
    }
    if (Array.isArray(window._suppliersCache)) {
      const sp = window._suppliersCache.find(x => String(x.supplier || '').toLowerCase() === cpLow);
      if (sp) { sp.paid = Math.round((Number(sp.paid) || 0) + amt); sp.debtKgs = Math.round((Number(sp.debtKgs) || 0) - amt); }
    }
    if (STATE.sec === 'suppliers') applySuppliersFilterLocal();
  }
  // 4) Если мы на вкладке «Долги клиентов» (old_debts), локально уменьшаем остаток КРЗ-* / заказа без перезагрузки
  if (payload.mode === 'Приход' && payload.counterparty) {
    const cpLow = String(payload.counterparty).trim().toLowerCase();
    const krzM = /^(крз-\d+)/i.exec(cpLow);
    if (Array.isArray(window._oldDebtsCache)) {
      const d = window._oldDebtsCache.find(x => String(x.name || '').toLowerCase() === cpLow || (krzM && String(x.name || '').toLowerCase().indexOf(krzM[1]) === 0));
      if (d) { d.paid = Math.round((Number(d.paid) || 0) + amt); d.remaining = Math.max(0, Math.round((Number(d.sum) || 0) - d.paid)); }
    }
    if (Array.isArray(window._orderDebtsCache)) {
      const o = window._orderDebtsCache.find(x => String(x.orderId || '').toLowerCase() === cpLow);
      if (o) o.debt = Math.max(0, Math.round(parseMoneyNum(o.debt) - amt));
    }
    if (STATE.sec === 'old_debts') applyDebtsFilterLocal();
  }
}

async function respondDepositUi(id, act, walletOpt, amountOpt) {
  if (/^rej/i.test(String(act || '')) && !window.confirm('Вы уверены, что хотите отклонить заявку на задаток ' + id + '?')) return;
  let bankFeeArg;
  if (/^app|^ok/i.test(String(act || '')) && /мадал|ab\s*business|абанк|рассроч/i.test(String(walletOpt || ''))) {
    const amt = Math.max(0, Number(amountOpt) || 0);
    const isMadal = /мадал/i.test(String(walletOpt || ''));
    const defFee = isMadal ? Math.round(amt * 0.05) : 0;
    const rawFee = prompt(
      `Комиссия банка по заявке ${id} (${walletOpt}, ${fmt(amt)} сом):\n` +
      `• Мадал / Зеро 3м = 5% (${fmt(Math.round(amt * 0.05))} сом)\n` +
      `• Зеро 6м = 10% (${fmt(Math.round(amt * 0.10))} сом) | Зеро 12м = 15% (${fmt(Math.round(amt * 0.15))} сом)\n` +
      `Оставьте 0, если это обычный перевод без комиссии:`,
      String(defFee)
    );
    if (rawFee === null) return;
    bankFeeArg = Math.max(0, Number(String(rawFee).replace(/[^\d.,]/g, '').replace(',', '.')) || 0);
  }
  const r = await rpc('respondDepositConfirmRequest', STATE.uid, id, act, bankFeeArg);
  alert(r.message || 'Готово');
  if (r.ok) refreshCurrentPage();
}

async function settlePersonalDebtUi(fio, amt) {
  const wallets = (STATE.dicts && (STATE.dicts.allWallets || STATE.dicts.wallets)) || ['Наличка Бишкек', 'Наличка Ош'];
  const w = prompt(`Принять погашение ${fmt(amt)} сом от ${fio} в кошелёк:\n(${wallets.slice(0,5).join(' / ')})`, wallets[0]);
  if (!w) return;
  const r = await rpc('settlePersonalAccountDebt', STATE.uid, { clientReqId: reqId('pdebt'), employeeFio: fio, amount: amt, wallet: w, comment: 'Погашение личного счёта Web ERP' });
  alert(r.message || 'Готово');
  if (r.ok) refreshCurrentPage();
}

function syncCashWalletPills() {
  const curWal = STATE.cashFilter.wallet || '';
  const hideZero = localStorage.getItem('ERP_CASH_HIDE_ZERO') === '1';
  document.querySelectorAll('#cash-wallets-grid .wallet-pill').forEach(el => {
    const w = el.dataset.wallet || '';
    const isAct = Boolean(curWal && w === curWal);
    el.classList.toggle('active-wal', isAct);
    el.classList.toggle('hidden', el.classList.contains('zero-wal') && hideZero && !isAct);
  });
}

function toggleCashWalletFilter(walletName) {
  const sel = document.getElementById('cf-wal');
  const next = (STATE.cashFilter.wallet === walletName) ? '' : walletName;
  if (sel) sel.value = next;
  STATE.cashFilter.wallet = next;
  applyCashFilterErp();
}

function toggleCashHideZero() {
  const next = localStorage.getItem('ERP_CASH_HIDE_ZERO') === '1' ? '0' : '1';
  try { localStorage.setItem('ERP_CASH_HIDE_ZERO', next); } catch (e) {}
  const btn = document.getElementById('cash-hide-zero-btn');
  if (btn) btn.classList.toggle('active', next === '1');
  syncCashWalletPills();
  requestAnimationFrame(autoSizeTableWraps);
}

function toggleCashWalletsCollapse() {
  const grid = document.getElementById('cash-wallets-grid');
  const next = localStorage.getItem('ERP_CASH_COLLAPSE_W') === '1' ? '0' : '1';
  try { localStorage.setItem('ERP_CASH_COLLAPSE_W', next); } catch (e) {}
  if (grid) grid.classList.toggle('hidden', next === '1');
  const btn = document.getElementById('cash-toggle-w-btn');
  if (btn) btn.textContent = next === '1' ? '▾ Кошельки' : '▴ Кошельки';
  requestAnimationFrame(autoSizeTableWraps);
}

function applyCashFilterErp() {
  STATE.cashFilter.q = document.getElementById('cf-q').value;
  STATE.cashFilter.wallet = document.getElementById('cf-wal').value;
  STATE.cashFilter.type = document.getElementById('cf-type').value;
  STATE.cashFilter.dateFrom = document.getElementById('cf-from').value;
  STATE.cashFilter.dateTo = document.getElementById('cf-to').value;
  syncCashWalletPills();
  loadCashJournalOnly(false);
}

async function openCashInputDrawer(mode, prefill) {
  const pf = prefill || {};
  window._cashReturnOrderId = pf.returnOrderId || '';
  let lookup = window._cashLookupCache;
  if (!lookup) {
    openDrawer('<div style="padding:20px">⏳ Загружаем справочники Кассы...</div>');
    try { lookup = await rpc('getCashLookupData', STATE.uid); if (lookup && lookup.ok) window._cashLookupCache = lookup; } catch (e) { lookup = null; }
  }
  const rawWallets = (lookup && lookup.wallets) || (STATE.dicts && (STATE.dicts.allWallets || STATE.dicts.wallets)) || ['Наличка Бишкек', 'Наличка Магазин №1', 'Наличка Ош', 'Эл. переводы Ош', 'AB Business', 'Мадал (МБанк)'];
  const cleanW = (arr) => (typeof cleanFormWallets === 'function') ? cleanFormWallets(arr, pf.wallet) : arr;
  const wallets = cleanW(rawWallets);
  const incomeWallets = cleanW((STATE.dicts && STATE.dicts.wallets && STATE.dicts.wallets.length) ? STATE.dicts.wallets : wallets);
  const ownWallets = cleanW((STATE.dicts && STATE.dicts.ownWallets && STATE.dicts.ownWallets.length) ? STATE.dicts.ownWallets : wallets);
  const allWallets = cleanW((STATE.dicts && STATE.dicts.allWallets && STATE.dicts.allWallets.length) ? STATE.dicts.allWallets : wallets);
  const activeWallets = mode === 'Приход' ? incomeWallets : ownWallets;
  const defaultToWallet = allWallets.find(w => w !== ownWallets[0]) || allWallets[0] || '';
  const incArts = (STATE.dicts && STATE.dicts.incomeArticles) || ['Оплата заказа', 'Задаток по заказу', 'Возврат долга клиента', 'От курьерской службы', 'Возврат подотчёта', 'Возврат с личного счёта', 'Прочие поступления'];
  const expArts = (STATE.dicts && STATE.dicts.expenseArticles) || ['Оплата поставщику', 'Закуп товара', 'ЗП и Аванс', 'Погашение долга по ЗП (до 01.12)', 'Бонус / Мотивация', 'Реклама и маркетинг', 'Комиссия банка', 'Логистика и доставка', 'ГСМ и Авто', 'Аренда', 'Хоз. расходы и офис', 'Связь и ПО', 'Подотчёт', 'Возврат покупателю', 'Прочие расходы'];
  const orders = (lookup && lookup.orders) || [];
  const suppliers = (lookup && lookup.suppliers) || (STATE.dicts && STATE.dicts.suppliers) || [];
  const emps = (lookup && lookup.employees) || [];
  const firstArt = pf.article || ((mode==='Приход'?incArts:expArts)[0] || '');
  window._cashCpMode = mode;
  window._cashIncomeWalletsErp = activeWallets;
  window._cashTargetAmountErp = Number(pf.amount) || 0;

  openDrawer(`
    <h2 style="margin-bottom:8px">${mode === 'Приход' ? '➕ Приход в Кассу' : mode === 'Расход' ? '➖ Расход из Кассы' : '🔁 Перевод между кошельками'}</h2>
    ${mode === 'Перевод' ? `
      <label style="display:block;margin-bottom:8px;font-weight:700">Откуда<select id="ci-wfrom" class="inp" style="width:100%">${ownWallets.map(w => `<option${w===pf.walletFrom?' selected':''}>${esc(w)}</option>`).join('')}</select></label>
      <label style="display:block;margin-bottom:8px;font-weight:700">Куда<select id="ci-wto" class="inp" style="width:100%">${allWallets.map(w => `<option${(pf.walletTo ? w===pf.walletTo : w===defaultToWallet)?' selected':''}>${esc(w)}</option>`).join('')}</select></label>
    ` : `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
        <label style="font-size:11.5px;font-weight:700">Кошелёк *<select id="ci-wal" class="inp" style="width:100%" onchange="onCashWalletFeeCheck('ci-wal','ci-fee')">${activeWallets.map(w => `<option value="${esc(w)}"${w===pf.wallet?' selected':''}>${esc(typeof formatWalletOptionLabel==='function'?formatWalletOptionLabel(w):w)}</option>`).join('')}</select></label>
        <label style="font-size:11.5px;font-weight:700">Статья *<select id="ci-art" class="inp" style="width:100%" onchange="refreshCashCpComboErp('ci-cp','ci-cp-menu', window._cashCpMode, this.value)">${(mode==='Приход'?incArts:expArts).map(a => `<option${a===pf.article?' selected':''}>${esc(a)}</option>`).join('')}</select></label>
      </div>
      <div style="margin-bottom:8px">
        <div style="font-size:11.5px;font-weight:700;margin-bottom:3px">Контрагент / № Заказа / Сотрудник *</div>
        ${renderCashCpComboHtml('ci-cp', 'ci-cp-menu', pf.counterparty || '', 'Нажмите для выбора или начните вводить...')}
      </div>
    `}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
      <label style="font-size:11.5px;font-weight:700">Сумма (сом) *<input id="ci-amt" class="inp" type="number" step="any" min="0" style="width:100%" value="${pf.amount || ''}" oninput="onCashWalletFeeCheck('ci-wal','ci-fee');updateCashMixedTotalErp()"></label>
      ${mode === 'Приход' ? `<label style="font-size:11.5px;font-weight:700">Комиссия банка (Зеро/Мадал)<input id="ci-fee" class="inp" type="number" step="any" min="0" style="width:100%" value="0"></label>` : `<label style="font-size:11.5px;font-weight:700">Дата (необяз.)<input id="ci-dt" class="inp" type="date" style="width:100%"></label>`}
    </div>
    ${mode === 'Приход' ? `<div style="display:flex;gap:4px;margin-bottom:8px;flex-wrap:wrap">
      <span style="font-size:11px;color:var(--muted)">Тариф комиссии:</span>
      <button class="cbtn" onclick="calcCashFee(5)">Зеро 3м / Мадал (5%)</button>
      <button class="cbtn" onclick="calcCashFee(10)">Зеро 6м (10%)</button>
      <button class="cbtn" onclick="calcCashFee(15)">Зеро 12м (15%)</button>
    </div>
    <div id="ci-mixed-wrap" style="margin-bottom:8px;padding:7px 9px;border:1px dashed #93C5FD;border-radius:8px;background:#F8FAFC">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
        <span style="font-size:11.5px;font-weight:700;color:#1E3A8A">🔀 Смешанная оплата (2–3+ кошелька)</span>
        <button type="button" class="btn" style="font-size:11px;padding:3px 8px" onclick="addCashMixedPartErp()">➕ Добавить кошелёк</button>
      </div>
      <div id="ci-extra-parts" style="margin-top:6px"></div>
      <div id="ci-mixed-total" style="font-size:11.5px;font-weight:800;color:#065F46;margin-top:4px;display:none"></div>
    </div>` : ''}
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:8px">Комментарий<input id="ci-cmt" class="inp" style="width:100%" value="${esc(pf.comment || '')}"></label>
    <label style="display:block;font-size:11.5px;margin-bottom:6px">Фото чека (необяз.)<input id="ci-file" type="file" accept="image/*" style="width:100%;margin-top:3px"></label>
    <div style="display:flex;gap:6px;align-items:center;margin-bottom:8px">
      <button type="button" class="btn" style="font-size:11.5px;padding:4px 9px" onclick="runCashReceiptOcrUi('ci-file','ci-amt','ci-wal','ci-ocr-box')">🔍 Проверить чек (OCR)</button>
      <span style="font-size:11px;color:var(--muted)">Считает банк, сумму и статус через Google Drive</span>
    </div>
    <div id="ci-ocr-box"></div>
    <button class="btn btn-green" style="width:100%;padding:10px" id="ci-save-btn" onclick="submitCashInputUi('${mode}')">✅ Провести ${mode}</button>
  `);
}

// v5.7.7: кастомный выпадающий список «Контрагент / Заказ» в Кассе Web ERP (открывается по клику, зависит от статьи)
function buildCashCpItemsErp(mode, article, lookup) {
  const lk = lookup || window._cashLookupCache || {};
  const d = STATE.dicts || {};
  const a = String(article || '').toLowerCase();
  const seen = new Set();
  const out = [];
  const push = (val, sub) => {
    const v = String(val || '').trim();
    if (!v) return;
    const k = v.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ val: v, sub: String(sub || '').trim() });
  };
  const orders = lk.orders || [];
  const creditors = lk.creditors || [];
  const pushOrd = o => push(o.orderId || o.id, `${o.client || ''}${o.debt > 0 ? ' • долг ' + fmt(o.debt) : ' • оплачен'}${o.product ? ' • ' + o.product : ''}`);
  const pushKrd = c => push(c.debtId || c.name, `${c.category || 'Кредиторка'} • ост. ${fmt(c.debt || c.remaining || 0)} с`);
  const emps = (d.employees || []).map(e => (e && e.fio) ? e.fio : e).filter(Boolean);
  const cps = d.counterparties || [];
  const isOrderArt = /оплата заказа|оплата по заказу|задаток|от курьерск|возврат покупат/.test(a);

  if (a.indexOf('возврат долга клиента') !== -1) {
    orders.filter(o => o.debt > 0).forEach(pushOrd);
    (lk.debtors || []).forEach(x => push(x.debtId || x.label, x.label || 'Должник'));
    orders.filter(o => !(o.debt > 0)).forEach(pushOrd);
    return out;
  }
  if (a.indexOf('возврат покупат') !== -1) {
    creditors.filter(c => /зеро|возврат/i.test((c.category || '') + ' ' + (c.debtId || ''))).forEach(pushKrd);
    orders.forEach(pushOrd);
    return out;
  }
  if (isOrderArt || (mode === 'Приход' && !a)) { orders.forEach(pushOrd); return out; }
  if (/зп|аванс|бонус|подотч|штраф|недостач/.test(a)) { emps.forEach(f => push(f, 'Сотрудник')); return out; }
  if (/сервис|ремонт/.test(a)) { (lk.serviceTickets || []).forEach(t => push(t.id || t.label, t.label || 'Сервис')); return out; }
  if (/поставщ|закуп/.test(a)) { cps.forEach(s => push(s, 'Поставщик')); return out; }
  if (/логист|достав|транспорт|гсм|авто/.test(a)) {
    [...(d.couriers || []), ...(d.drivers || []), 'АЗС / Бензин', 'СТО / Запчасти'].forEach(s => push(s, 'Доставка / Авто'));
    orders.forEach(pushOrd);
    return out;
  }
  if (/учредител|инвестор|займ/.test(a)) {
    creditors.filter(c => /инвест|займ|учред/i.test((c.category || '') + ' ' + (c.debtId || ''))).forEach(pushKrd);
    [...(d.employees || []).filter(e => /собствен|админ/i.test(String((e && e.role) || ''))).map(e => e.fio), 'Инвестор'].forEach(s => push(s, 'Учредитель'));
    return out;
  }
  if (/банк/.test(a)) { (d.allWallets || d.wallets || []).forEach(s => push(s, 'Банк / Кошелёк')); return out; }
  if (/реклам|маркетинг/.test(a)) { ['Instagram / Meta Ads', 'TikTok Ads', 'Таргетолог', 'Блогер / SMM', 'Баннер / Полиграфия'].forEach(s => push(s, 'Реклама')); return out; }
  if (/аренд/.test(a)) { ['Аренда — Магазин №1 (Бишкек)', 'Аренда — Склад №1', 'Аренда — Склад №2 (Ош)', 'Аренда — Офис'].forEach(s => push(s, 'Аренда')); return out; }
  if (/налог/.test(a)) {
    creditors.filter(c => /налог/i.test((c.category || '') + ' ' + (c.debtId || ''))).forEach(pushKrd);
    ['ГНС (Единый налог)', 'Соцфонд', 'Патент', 'Таможня / НДС'].forEach(s => push(s, 'Налоги'));
    return out;
  }
  if (/связь|\bпо\b/.test(a)) { ['МойСклад', 'О! / Билайн / МегаКом', 'Интернет / Wi-Fi', 'CRM / Бот / Облако', 'IP-телефония'].forEach(s => push(s, 'Связь / ПО')); return out; }
  if (/хоз|офис/.test(a)) { ['Globus / Продукты', 'Канцтовары', 'Хозтовары / Уборка', 'Комуслуги (Свет/Вода)', 'Упаковка / Скотч'].forEach(s => push(s, 'Хоз. расходы')); return out; }
  if (/благотвор/.test(a)) { ['Благотворительность / Садака', 'Помощь'].forEach(s => push(s, '')); return out; }
  emps.forEach(f => push(f, 'Сотрудник'));
  cps.forEach(s => push(s, 'Контрагент'));
  if (mode === 'Приход') orders.forEach(pushOrd);
  return out;
}

function renderCashCpComboHtml(inputId, menuId, value, placeholder) {
  return `<div style="display:flex;gap:5px;align-items:stretch">
    <div class="cp-combo" style="flex:1">
      <input id="${inputId}" class="inp" style="width:100%;padding-right:30px" autocomplete="off" value="${esc(value || '')}" placeholder="${esc(placeholder || 'Выберите или введите...')}"
        onfocus="openCashCpMenu('${inputId}','${menuId}',true)"
        oninput="openCashCpMenu('${inputId}','${menuId}',false)"
        onblur="setTimeout(()=>closeCashCpMenu('${menuId}'),180)">
      <button type="button" class="cp-combo-btn" title="Показать список" onmousedown="event.preventDefault();toggleCashCpMenu('${inputId}','${menuId}')">▾</button>
      <div id="${menuId}" class="cp-combo-menu hidden"></div>
    </div>
    <button type="button" class="btn" style="white-space:nowrap;padding:4px 8px;font-size:11.5px" title="Добавить нового контрагента в Справочник" onclick="inlineAddCashCounterparty('${inputId}','${menuId}')">➕ Новый</button>
  </div>`;
}

function getCashCpContext_(inputId) {
  if (inputId === 'ce-cp') {
    return {
      mode: (document.getElementById('ce-type') || {}).value || 'Расход',
      article: (document.getElementById('ce-art') || {}).value || ''
    };
  }
  return {
    mode: window._cashCpMode || 'Приход',
    article: (document.getElementById('ci-art') || {}).value || ''
  };
}

function openCashCpMenu(inputId, menuId, showAll) {
  const inp = document.getElementById(inputId);
  const menu = document.getElementById(menuId);
  if (!inp || !menu) return;
  const ctx = getCashCpContext_(inputId);
  const items = buildCashCpItemsErp(ctx.mode, ctx.article, window._cashLookupCache);
  const rawVal = String(inp.value || '').trim();
  const q = showAll ? '' : rawVal.toLowerCase();
  const filtered = q ? items.filter(it => it.val.toLowerCase().includes(q) || it.sub.toLowerCase().includes(q)) : items;
  const slice = filtered.slice(0, 120);
  const exactExists = rawVal && items.some(it => it.val.toLowerCase() === rawVal.toLowerCase());
  const addRowHtml = (!exactExists)
    ? `<div class="cp-combo-item" style="background:#ECFDF5;color:#065F46;font-weight:700;border-top:1px solid #A7F3D0" onmousedown="event.preventDefault();inlineAddCashCounterparty('${inputId}','${menuId}','${esc(rawVal).replace(/'/g, '&#39;')}')">
        <span>➕ ${rawVal ? ('Добавить «' + esc(rawVal) + '» в Справочник') : 'Добавить нового контрагента в Справочник'}</span>
      </div>`
    : '';
  if (!slice.length) {
    menu.innerHTML = `<div style="padding:7px 10px;font-size:11.5px;color:var(--muted)">Совпадений нет</div>` + addRowHtml;
  } else {
    menu.innerHTML = slice.map(it => {
      const vEsc = esc(it.val).replace(/'/g, '&#39;');
      return `<div class="cp-combo-item" onmousedown="event.preventDefault();pickCashCpItem('${inputId}','${menuId}','${vEsc}')">
        <span class="cp-val">${esc(it.val)}</span>
        ${it.sub ? `<span class="cp-sub">${esc(it.sub)}</span>` : ''}
      </div>`;
    }).join('') + (filtered.length > 120 ? `<div style="padding:5px 10px;font-size:11px;color:var(--muted);border-top:1px solid #F1F5F9">Показано 120 из ${filtered.length} — уточните по буквам</div>` : '') + addRowHtml;
  }
  menu.classList.remove('hidden');
}

async function inlineAddCashCounterparty(inputId, menuId, prefillOpt) {
  const inp = document.getElementById(inputId);
  const defVal = String(prefillOpt !== undefined ? prefillOpt : ((inp && inp.value) || '')).trim();
  const nm = prompt('Название нового контрагента / поставщика (сохранится в Справочник):', defVal);
  if (!nm || !nm.trim()) return;
  const cleanName = nm.trim();
  let r = await rpc('addNewCounterparty', STATE.uid, { type: 'Поставщик', name: cleanName });
  if (r && !r.ok && (r.duplicateCheck || r.isDuplicateWarning)) {
    const simList = Array.isArray(r.similar) && r.similar.length ? ('\n• ' + r.similar.join('\n• ')) : '';
    const msg = (r.message || 'Похожий контрагент уже есть.') + simList +
      '\n\nНажмите OK, чтобы всё равно создать нового «' + cleanName + '»' +
      (Array.isArray(r.similar) && r.similar[0] ? ('\n(или ОТМЕНА, чтобы выбрать «' + r.similar[0] + '»).') : '.');
    if (!confirm(msg)) {
      if (Array.isArray(r.similar) && r.similar[0] && inp) {
        inp.value = r.similar[0];
        inp.focus();
      }
      closeCashCpMenu(menuId);
      return;
    }
    r = await rpc('addNewCounterparty', STATE.uid, { type: 'Поставщик', name: cleanName, force: true });
  }
  if (!r || !r.ok) { alert((r && r.message) || 'Не удалось добавить контрагента'); return; }
  const finalName = r.name || cleanName;
  STATE.dicts = STATE.dicts || {};
  if (Array.isArray(r.counterparties) && r.counterparties.length) {
    STATE.dicts.counterparties = r.counterparties;
    STATE.dicts.suppliers = r.counterparties.slice();
  } else {
    const arr = Array.isArray(STATE.dicts.counterparties) ? STATE.dicts.counterparties : [];
    if (!arr.some(x => String(x || '').toLowerCase() === finalName.toLowerCase())) arr.push(finalName);
    STATE.dicts.counterparties = arr;
    STATE.dicts.suppliers = arr.slice();
  }
  if (window._cashLookupCache && Array.isArray(window._cashLookupCache.suppliers)) {
    if (!window._cashLookupCache.suppliers.some(x => String(x || '').toLowerCase() === finalName.toLowerCase())) {
      window._cashLookupCache.suppliers.push(finalName);
    }
  }
  window._stockOvCache = null;
  if (inp) { inp.value = finalName; inp.focus(); }
  closeCashCpMenu(menuId);
  alert(r.message || ('✅ Контрагент «' + finalName + '» добавлен в Справочник'));
}

function toggleCashCpMenu(inputId, menuId) {
  const menu = document.getElementById(menuId);
  if (!menu) return;
  if (!menu.classList.contains('hidden')) { menu.classList.add('hidden'); return; }
  const inp = document.getElementById(inputId);
  if (inp) inp.focus();
  openCashCpMenu(inputId, menuId, true);
}

function closeCashCpMenu(menuId) {
  const menu = document.getElementById(menuId);
  if (menu) menu.classList.add('hidden');
}

function pickCashCpItem(inputId, menuId, val) {
  const inp = document.getElementById(inputId);
  if (inp) { inp.value = val; inp.focus(); }
  closeCashCpMenu(menuId);
}

function refreshCashCpComboErp(inputId, menuId, mode, article) {
  if (inputId === 'ci-cp') window._cashCpMode = mode;
  const menu = document.getElementById(menuId);
  if (menu && !menu.classList.contains('hidden')) openCashCpMenu(inputId, menuId, true);
}

async function ensureCashLookupErp() {
  if (window._cashLookupCache) return window._cashLookupCache;
  try { const lk = await rpc('getCashLookupData', STATE.uid); if (lk && lk.ok) window._cashLookupCache = lk; } catch (e) {}
  return window._cashLookupCache || null;
}

function onCashWalletFeeCheck(walId, feeId) {
  const walEl = document.getElementById(walId);
  const feeEl = document.getElementById(feeId);
  if (!walEl || !feeEl) return;
  const wVal = String(walEl.value || '');
  if (/мадал/i.test(wVal)) {
    const amtEl = document.getElementById(feeId === 'ci-fee' ? 'ci-amt' : 'ce-amt');
    const amt = amtEl ? (Number(amtEl.value) || 0) : 0;
    if (amt > 0) feeEl.value = String(Math.round(amt * 0.05));
    return;
  }
  if (typeof isInstallmentPayOrWallet === 'function' && !isInstallmentPayOrWallet(wVal)) {
    feeEl.value = '0';
  }
}

function calcCashFee(pct) {
  const amt = Number(document.getElementById('ci-amt').value) || 0;
  document.getElementById('ci-fee').value = Math.round(amt * pct / 100);
}

// --- v5.7.0: Автопроверка фото чека через Google Drive OCR ---
async function runCashReceiptOcrUi(fileInputId, amtInputId, walInputId, resultBoxId) {
  const box = document.getElementById(resultBoxId);
  const b64 = await fileToBase64(fileInputId);
  if (!b64) { alert('Сначала выберите фото чека.'); return; }
  if (box) box.innerHTML = '<div style="font-size:11.5px;color:var(--muted);margin-bottom:8px">⏳ Распознаём чек через Google Drive OCR...</div>';
  const amtEl = amtInputId ? document.getElementById(amtInputId) : null;
  const walEl = walInputId ? document.getElementById(walInputId) : null;
  const cpEl = document.getElementById(fileInputId === 'ce-file' ? 'ce-cp' : (fileInputId === 'ci-file' ? 'ci-cp' : ''));
  const r = await rpc('analyzeReceiptOcrV57', STATE.uid, {
    imageBase64: b64,
    expectedAmount: amtEl ? (Number(amtEl.value) || 0) : 0,
    expectedWallet: walEl ? String(walEl.value || '') : '',
    expectedCounterparty: cpEl ? String(cpEl.value || '') : ''
  });
  if (!r || !r.ok) {
    if (box) box.innerHTML = `<div style="font-size:11.5px;color:#991B1B;background:#FEF2F2;border:1px solid #FCA5A5;border-radius:6px;padding:6px 8px;margin-bottom:8px">❌ ${esc((r && r.message) || 'Не удалось распознать чек')}</div>`;
    return;
  }
  const p = r.parsed || {};
  const c = r.comparison || {};
  const bg = c.matchLevel === 'ERROR' ? '#FEF2F2' : (c.matchLevel === 'WARN' ? '#FFFBEB' : '#ECFDF5');
  const bc = c.matchLevel === 'ERROR' ? '#FCA5A5' : (c.matchLevel === 'WARN' ? '#FCD34D' : '#6EE7B7');
  const sugWal = (c.suggestedWallet !== undefined) ? c.suggestedWallet : (p.bank || '');
  const safeWal = esc(sugWal || '').replace(/'/g, "\\'");
  window._lastOcrErp = window._lastOcrErp || {};
  window._lastOcrErp[resultBoxId] = { cpId: cpEl ? cpEl.id : '', cmtId: fileInputId === 'ce-file' ? 'ce-cmt' : (fileInputId === 'ci-file' ? 'ci-cmt' : (fileInputId === 'ao-file' ? 'ao-comment' : '')), cp: c.suggestedCounterparty || '', note: c.receiptNote || '' };
  if (box) {
    box.innerHTML = `<div style="font-size:11.5px;background:${bg};border:1px solid ${bc};border-radius:7px;padding:7px 9px;margin-bottom:8px">
      <div><b>🧾 Распознано:</b> ${p.bank ? esc(p.bank) : 'банк не определён'} • <b>${p.amount ? (fmt(p.amount) + ' сом') : 'сумма не найдена'}</b> • Статус: <b>${esc(p.status || 'UNKNOWN')}</b>${p.operationId ? ` • № ${esc(p.operationId)}` : ''}</div>
      ${p.recipientName || p.recipientPhone ? `<div style="margin-top:2px">👤 Получатель: <b>${esc(p.recipientName || '—')}</b>${p.recipientPhone ? ' (' + esc(p.recipientPhone) + ')' : ''}</div>` : ''}
      ${(c.warnings || []).map(w => `<div style="margin-top:3px;${/^ℹ/.test(w) ? 'color:#475569;font-weight:500' : 'color:#991B1B;font-weight:700'}">${esc(w)}</div>`).join('')}
      ${(p.amount || p.bank) ? `<button type="button" class="cbtn" style="margin-top:5px" onclick="applyOcrToForm('${amtInputId}','${walInputId}',${Number(p.amount)||0},'${safeWal}','${resultBoxId}')">✨ Подставить из чека</button>` : ''}
    </div>`;
  }
}

function applyOcrToForm(amtInputId, walInputId, amt, bankName, boxId) {
  const extra = (boxId && window._lastOcrErp && window._lastOcrErp[boxId]) || null;
  if (extra) {
    const cpEl = extra.cpId ? document.getElementById(extra.cpId) : null;
    if (cpEl && extra.cp && !String(cpEl.value || '').trim()) cpEl.value = extra.cp;
    const cmEl = extra.cmtId ? document.getElementById(extra.cmtId) : null;
    if (cmEl && extra.note && String(cmEl.value || '').indexOf('🧾 Чек:') === -1) {
      cmEl.value = (String(cmEl.value || '').trim() ? (String(cmEl.value).trim() + ' | ') : '') + extra.note;
    }
  }
  if (amtInputId && amt > 0) {
    const aEl = document.getElementById(amtInputId);
    if (aEl) aEl.value = amt;
  }
  if (walInputId && bankName) {
    const wEl = document.getElementById(walInputId);
    if (wEl && wEl.tagName === 'SELECT') {
      const opt = Array.from(wEl.options).find(o => o.value.toLowerCase().includes(bankName.toLowerCase()) || bankName.toLowerCase().includes(o.value.toLowerCase()));
      if (opt) wEl.value = opt.value;
    }
  }
}

function fileToBase64(inputId) {
  return new Promise(resolve => {
    const el = document.getElementById(inputId);
    const f = el && el.files && el.files[0];
    if (!f) { resolve(''); return; }
    const rd = new FileReader();
    rd.onload = () => resolve(String(rd.result || ''));
    rd.onerror = () => resolve('');
    rd.readAsDataURL(f);
  });
}

function addCashMixedPartErp() {
  const box = document.getElementById('ci-extra-parts');
  if (!box) return;
  const wallets = window._cashIncomeWalletsErp || ['Наличка Бишкек', 'МБанк Эрбол', 'AB Business'];
  const mainWal = (document.getElementById('ci-wal') || {}).value || '';
  const used = new Set([mainWal, ...Array.from(box.querySelectorAll('.ci-mp-wal')).map(s => s.value)]);
  const nextWal = wallets.find(w => !used.has(w)) || wallets[0] || '';
  const row = document.createElement('div');
  row.className = 'ci-mp-row';
  row.style.cssText = 'display:grid;grid-template-columns:1.5fr 1fr 0.7fr 28px;gap:5px;margin-bottom:5px;align-items:center';
  row.innerHTML = `<select class="inp ci-mp-wal" style="width:100%;font-size:11.5px">${wallets.map(w => `<option${w===nextWal?' selected':''}>${esc(w)}</option>`).join('')}</select>` +
    `<input class="inp ci-mp-amt" type="number" min="0" step="any" placeholder="Сумма" style="width:100%;font-size:11.5px" oninput="updateCashMixedTotalErp()">` +
    `<input class="inp ci-mp-fee" type="number" min="0" step="any" value="0" placeholder="Ком." title="Комиссия банка" style="width:100%;font-size:11.5px">` +
    `<button type="button" class="cbtn" onclick="this.parentElement.remove();updateCashMixedTotalErp()">×</button>`;
  box.appendChild(row);
  updateCashMixedTotalErp();
}

function updateCashMixedTotalErp() {
  const box = document.getElementById('ci-extra-parts');
  const totEl = document.getElementById('ci-mixed-total');
  if (!box || !totEl) return;
  const rows = box.querySelectorAll('.ci-mp-row');
  if (!rows.length) { totEl.style.display = 'none'; return; }
  const mainAmt = Math.max(0, Number((document.getElementById('ci-amt') || {}).value) || 0);
  let sum = mainAmt;
  rows.forEach(r => { sum += Math.max(0, Number((r.querySelector('.ci-mp-amt') || {}).value) || 0); });
  const target = Number(window._cashTargetAmountErp) || 0;
  const diffTxt = target > 0 ? (Math.abs(target - sum) < 1 ? ' • ✅ Точно по долгу' : (sum < target ? ` • остаток: ${fmt(target - sum)} сом` : ` • сверх долга: +${fmt(sum - target)} сом`)) : '';
  totEl.style.display = 'block';
  totEl.textContent = `Итого по ${rows.length + 1} кошелькам: ${fmt(sum)} сом${diffTxt}`;
}

async function submitCashInputUi(mode) {
  const btn = document.getElementById('ci-save-btn');
  btn.disabled = true; btn.textContent = '⏳ Проводим...';
  try {
    const receiptBase64 = await fileToBase64('ci-file');
    const mainAmt = Number(document.getElementById('ci-amt').value) || 0;
    const payload = {
      clientReqId: reqId('cash'),
      mode,
      amount: mainAmt,
      comment: document.getElementById('ci-cmt').value.trim(),
      receiptBase64,
      inputMethod: 'Web ERP'
    };
    if (mode === 'Перевод') {
      payload.walletFrom = document.getElementById('ci-wfrom').value;
      payload.walletTo = document.getElementById('ci-wto').value;
    } else {
      payload.wallet = document.getElementById('ci-wal').value;
      payload.article = document.getElementById('ci-art').value;
      payload.counterparty = document.getElementById('ci-cp').value.trim();
      if (mode === 'Приход') {
        payload.bankFee = Number(document.getElementById('ci-fee').value) || 0;
        const extraRows = Array.from(document.querySelectorAll('#ci-extra-parts .ci-mp-row'));
        if (extraRows.length > 0) {
          const parts = [];
          if (mainAmt > 0) parts.push({ wallet: payload.wallet, amount: mainAmt, bankFee: payload.bankFee });
          extraRows.forEach(row => {
            const w = (row.querySelector('.ci-mp-wal') || {}).value || '';
            const a = Math.max(0, Number((row.querySelector('.ci-mp-amt') || {}).value) || 0);
            const f = Math.max(0, Number((row.querySelector('.ci-mp-fee') || {}).value) || 0);
            if (w && a > 0) parts.push({ wallet: w, amount: a, bankFee: f });
          });
          if (parts.length > 0) {
            payload.paymentParts = parts;
            payload.amount = parts.reduce((s, p) => s + p.amount, 0);
          }
        }
      } else payload.opDateIso = document.getElementById('ci-dt').value || '';
    }
    const r = await rpc('saveCashOperation', STATE.uid, payload);
    alert(r.message || (r.ok ? '✅ Проведено!' : 'Ошибка'));
    if (r.ok) {
      const retOid = window._cashReturnOrderId;
      window._cashReturnOrderId = '';
      if (retOid && typeof openOrderDrawer === 'function') {
        invalidateErpCaches(['cash', 'anomalies', 'orders', 'debts', 'journal', 'suppliers']);
        openOrderDrawer(retOid);
        refreshCurrentPage();
      } else if ((r.parts && r.parts.length > 1) || !(STATE.sec === 'cash' || STATE.sec === 'suppliers' || STATE.sec === 'old_debts')) {
        invalidateErpCaches(['cash', 'anomalies', 'orders', 'debts', 'journal', 'suppliers']);
        window._cashLookupCache = null;
        closeDrawer();
        refreshCurrentPage();
      } else {
        // v5.7.14: точечное 0-мс обновление без перезагрузки всей страницы и фильтров!
        invalidateErpCaches(['anomalies', 'orders', 'journal']);
        if (STATE.sec !== 'old_debts') invalidateErpCaches(['debts']);
        if (STATE.sec !== 'suppliers') invalidateErpCaches(['suppliers']);
        window._cashLookupCache = null;
        closeDrawer();
        applyCashMutationLocal(payload, r);
      }
    }
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '✅ Провести ' + mode; }
  }
}

async function openSubreportDrawer() {
  openDrawer('<div style="padding:20px">⏳ Загружаем остатки подотчёта...</div>');
  const r = await rpc('getSubreportOverview', STATE.uid);
  const emps = (r && r.holders) || (r && r.employees) || [];
  const arts = (STATE.dicts && STATE.dicts.expenseArticles) || ['Хоз. расходы и офис', 'Логистика и доставка', 'ГСМ и Авто', 'Реклама и маркетинг', 'Прочие расходы'];
  openDrawer(`
    <h2 style="margin-bottom:8px">💼 Списание подотчёта</h2>
    <div class="card" style="max-height:180px;overflow-y:auto"><b>На руках у сотрудников:</b><br>
      ${emps.map(e => `• ${esc(e.fio || e.employee)}: <b>${fmt(e.balance)} сом</b>`).join('<br>') || 'Нет активных подотчётных остатков'}
    </div>
    <label style="display:block;margin-bottom:6px;font-weight:700">Сотрудник<input id="sr-emp" class="inp" style="width:100%" value="${esc((emps[0] && (emps[0].fio || emps[0].employee)) || STATE.user.fio)}"></label>
    <label style="display:block;margin-bottom:6px;font-weight:700">Статья расхода<select id="sr-art" class="inp" style="width:100%">${arts.map(a => `<option>${esc(a)}</option>`).join('')}</select></label>
    <label style="display:block;margin-bottom:6px;font-weight:700">Сумма (сом)<input id="sr-amt" class="inp" type="number" min="0" style="width:100%"></label>
    <label style="display:block;margin-bottom:10px">Комментарий<input id="sr-cmt" class="inp" style="width:100%"></label>
    <button class="btn btn-primary" style="width:100%" onclick="submitSubreportUi()">✅ Списать подотчёт</button>
  `);
}

async function submitSubreportUi() {
  const r = await rpc('submitSubreportWriteoff', STATE.uid, {
    subAction: 'WRITEOFF',
    employee: document.getElementById('sr-emp').value.trim(),
    article: document.getElementById('sr-art').value,
    amount: Number(document.getElementById('sr-amt').value) || 0,
    comment: document.getElementById('sr-cmt').value.trim()
  });
  alert(r.message || 'Готово');
  if (r.ok) { closeDrawer(); refreshCurrentPage(); }
}

async function openZReportDrawer(dateIsoOpt) {
  const nowBish = new Date(Date.now() + 6 * 3600000).toISOString().slice(0, 10);
  const dIso = String(dateIsoOpt || nowBish).trim();
  openDrawer('<div style="padding:20px">⏳ Считаем учётные остатки по всем кошелькам для Z-отчёта...</div>');
  const prev = await rpc('getZReportPreview', STATE.uid, dIso);
  if (!prev || !prev.ok) {
    openDrawer(`<div class="card">${esc((prev && prev.message) || 'Нет доступа к Z-отчёту')}</div>`);
    return;
  }
  const wallets = Array.isArray(prev.wallets) ? prev.wallets : [];
  const repDate = prev.reportDateIso || dIso;
  const missDays = Array.isArray(prev.missingZDays) ? prev.missingZDays : [];
  window._zReportWalletsErp = wallets;
  window._zReportDateErp = repDate;

  const missHtml = missDays.length
    ? `<div class="alert-bar" style="background:#FFFBEB;border-color:#F59E0B;margin-bottom:8px;font-size:12px">
        <b>⚠️ Незакрытые прошлые дни:</b>
        ${missDays.map(d => `<button type="button" class="btn" style="padding:2px 8px;font-size:11px;margin:2px;border-color:#F59E0B;color:#92400E" onclick="openZReportDrawer('${esc(d.dateIso)}')">${esc(d.dateIso)} (${(d.wallets || []).length} кош.)</button>`).join('')}
      </div>`
    : '';

  openDrawer(`
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
      <h2>🧾 Z-отчёт (Закрытие смены — ${wallets.length} кош.)</h2>
      <button type="button" class="btn" onclick="fillAllZReportExpectedErp()">⚡ Заполнить как по учёту</button>
    </div>
    ${missHtml}
    <div style="display:flex;gap:8px;align-items:end;margin-bottom:10px;flex-wrap:wrap">
      <label style="font-weight:700;font-size:12px;flex:1;min-width:170px">Дата закрытия
        <input id="zr-date" class="inp" type="date" style="width:100%" value="${esc(repDate)}" onchange="openZReportDrawer(this.value)">
      </label>
      <div style="font-size:12px;color:#475569;padding-bottom:5px">Итого по учёту: <b>${fmt(prev.totalBalance || 0)} сом</b></div>
    </div>
    <div style="max-height:48vh;overflow-y:auto;border:1px solid var(--border);border-radius:8px;padding:6px 8px;margin-bottom:10px">
      ${wallets.map((w, idx) => `
        <div style="display:grid;grid-template-columns:1fr 140px 150px;gap:8px;align-items:center;padding:5px 0;border-bottom:1px solid #F1F5F9">
          <div>
            <b style="font-size:12.5px">${esc(w.wallet)}</b>
            <div style="font-size:11px;color:#2563EB">Учёт: <b>${fmt(w.balance)} с</b></div>
          </div>
          <input type="number" step="any" class="inp zr-fact-inp" data-zidx="${idx}" placeholder="Факт (сом)" oninput="updateZDiffErp(${idx})">
          <div id="zr-diff-${idx}" style="font-size:11px;color:var(--muted)">—</div>
        </div>
      `).join('') || '<div style="padding:12px;color:var(--muted)">Нет доступных кошельков</div>'}
    </div>
    <label style="display:block;margin-bottom:10px;font-size:12px">Общий комментарий (обязателен при расхождении)
      <input id="zr-cmt" class="inp" style="width:100%" placeholder="Например: всё сошлось">
    </label>
    <button id="zr-submit-btn" class="btn btn-green" style="width:100%;padding:10px;font-size:13px" onclick="submitZReportUi(false)">✅ Сдать Z-отчёт за ${esc(repDate)}</button>
  `);
}

function fillAllZReportExpectedErp() {
  const wallets = window._zReportWalletsErp || [];
  document.querySelectorAll('.zr-fact-inp').forEach(inp => {
    const idx = Number(inp.getAttribute('data-zidx'));
    if (wallets[idx] !== undefined) {
      inp.value = String(Math.round(Number(wallets[idx].balance) || 0));
      updateZDiffErp(idx);
    }
  });
}

function updateZDiffErp(idx) {
  const wallets = window._zReportWalletsErp || [];
  const inp = document.querySelector('.zr-fact-inp[data-zidx="' + idx + '"]');
  const out = document.getElementById('zr-diff-' + idx);
  if (!inp || !out || !wallets[idx]) return;
  if (inp.value === '') { out.textContent = '—'; return; }
  const diff = Math.round(Number(inp.value) - (Number(wallets[idx].balance) || 0));
  if (Math.abs(diff) < 1) out.innerHTML = '<span style="color:var(--green);font-weight:700">🟢 Совпало</span>';
  else if (diff > 0) out.innerHTML = `<span style="color:var(--orange);font-weight:700">⚠️ +${fmt(diff)} с</span>`;
  else out.innerHTML = `<span style="color:var(--red);font-weight:700">🚨 ${fmt(diff)} с</span>`;
}

async function submitZReportUi(forceSkip) {
  const wallets = window._zReportWalletsErp || [];
  const entries = [];
  document.querySelectorAll('.zr-fact-inp').forEach(inp => {
    if (inp.value !== '' && !isNaN(Number(inp.value))) {
      const idx = Number(inp.getAttribute('data-zidx'));
      const w = wallets[idx];
      if (w) entries.push({ wallet: w.wallet, expected: Number(w.balance) || 0, actual: Number(inp.value) });
    }
  });
  if (!entries.length) { alert('Заполните фактический остаток хотя бы по одному кошельку (или нажмите «⚡ Заполнить как по учёту»).'); return; }
  const cmt = (document.getElementById('zr-cmt') || {}).value ? document.getElementById('zr-cmt').value.trim() : '';
  const repDate = (document.getElementById('zr-date') || {}).value || window._zReportDateErp || '';
  const btn = document.getElementById('zr-submit-btn');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Закрываем Z-отчёт...'; }
  try {
    const r = await rpc('submitZReport', STATE.uid, {
      clientReqId: reqId('zr'),
      reportDateIso: repDate,
      entries: entries,
      comment: cmt,
      forceSkipMissing: Boolean(forceSkip),
      inputMethod: 'Web ERP'
    });
    if (r && !r.ok && r.code === 'MISSING_PREV_Z' && r.missingDateIso) {
      if (confirm(r.message + '\n\nНажмите OK, чтобы переключиться на ' + r.missingDateIso + ' и сначала закрыть его.')) {
        openZReportDrawer(r.missingDateIso);
      }
      return;
    }
    alert((r && r.message) || 'Готово');
    if (r && r.ok) { invalidateErpCaches(['cash', 'anomalies']); closeDrawer(); refreshCurrentPage(); }
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '✅ Сдать Z-отчёт за ' + repDate; }
  }
}

async function openCashEditDrawer(row, rowDataOpt) {
  return openCashDocCardErp(row, rowDataOpt);
}

async function openCashDocCardErp(row, rowDataOpt) {
  let it = rowDataOpt || (STATE.cashItems || []).find(x => x.row === row);
  if (!it) {
    openDrawer(`<div style="padding:20px">⏳ Загружаем кассовый документ №${row}...</div>`);
    const resp = await rpc('getCashEntryByRowV55', STATE.uid, row);
    if (!resp || !resp.ok || !resp.item) {
      openDrawer(`<h2 style="margin-bottom:8px">⚠️ Ошибка</h2><div class="card">${esc((resp && resp.message) || ('Не удалось загрузить строку Кассы ' + row))}</div>`);
      return;
    }
    it = resp.item;
  }
  window._lastCashDocItem = it;
  const canEdit = Boolean(STATE.perms && STATE.perms.isAdmin && !it.isStop);
  const isIncome = it.type === 'Приход';
  const docLabel = isIncome ? 'Приходный кассовый ордер (ПКО)' : 'Расходный кассовый ордер (РКО)';
  const baseWalletsRaw = (STATE.dicts && (STATE.dicts.allWallets || STATE.dicts.wallets)) || [];
  const baseWallets = (typeof cleanFormWallets === 'function') ? cleanFormWallets(baseWalletsRaw, it.wallet) : baseWalletsRaw;
  const wallets = (it.wallet && !baseWallets.includes(it.wallet)) ? [it.wallet, ...baseWallets] : baseWallets;

  const orderMatch = String(it.target || it.comment || '').match(/(МС-\d+|ЗК-\d{2}-\d+|#?[БО]-\d+)/i);
  const linkedOrderId = orderMatch ? orderMatch[1] : '';
  const isKrd = /^КРД-\d+/i.test(String(it.target || ''));
  const isKrz = /^КРЗ-\d+/i.test(String(it.target || ''));

  const createBasedOn = [];
  if (!it.isStop) {
    createBasedOn.push({
      label: isIncome ? '↩️ Создать возврат / расход на основании' : '💵 Создать приход на основании',
      onClick: `openCashInputDrawer('${isIncome ? 'Расход' : 'Приход'}',{article:'${isIncome ? 'Возврат покупателю' : 'Оплата заказа'}',counterparty:'${esc(it.target || '')}',amount:${Number(it.amount)||0},wallet:'${esc(it.wallet || '')}',comment:'На основании КАС-${row}'})`
    });
  }

  const mainHtml = canEdit ? `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
      <label style="font-size:12px">Тип<select id="ce-type" class="inp" style="width:100%" onchange="refreshCashCpComboErp('ce-cp','ce-cp-menu', this.value, document.getElementById('ce-art').value)"><option value="Приход"${it.type==='Приход'?' selected':''}>Приход</option><option value="Расход"${it.type==='Расход'?' selected':''}>Расход</option></select></label>
      <label style="font-size:12px">Кошелёк<select id="ce-wal" class="inp" style="width:100%" onchange="onCashEditWalletChangeErp()">${wallets.map(w=>`<option value="${esc(w)}"${w===it.wallet?' selected':''}>${esc(typeof formatWalletOptionLabel==='function'?formatWalletOptionLabel(w):w)}</option>`).join('')}</select></label>
      <label style="font-size:12px">Сумма (сом)<input id="ce-amt" class="inp" type="number" step="any" style="width:100%" value="${it.amount}"></label>
      <label style="font-size:12px">Комиссия банка<input id="ce-fee" class="inp" type="number" step="any" style="width:100%" value="${it.bankFee}">
        <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px">
          <button type="button" class="btn" style="padding:2px 6px;font-size:10.5px" onclick="setCashEditFeePctErp(0)">0%</button>
          <button type="button" class="btn" style="padding:2px 6px;font-size:10.5px" onclick="setCashEditFeePctErp(5)">5% (3м/Мадал)</button>
          <button type="button" class="btn" style="padding:2px 6px;font-size:10.5px" onclick="setCashEditFeePctErp(10)">10% (6м)</button>
          <button type="button" class="btn" style="padding:2px 6px;font-size:10.5px" onclick="setCashEditFeePctErp(15)">15% (12м)</button>
        </div>
      </label>
    </div>
    <label style="display:block;margin-bottom:8px;font-size:12px">Статья<input id="ce-art" class="inp" style="width:100%" value="${esc(it.article)}" onchange="refreshCashCpComboErp('ce-cp','ce-cp-menu', document.getElementById('ce-type').value, this.value)"></label>
    <div style="margin-bottom:8px">
      <div style="font-size:12px;margin-bottom:2px">Контрагент / Заказ</div>
      ${renderCashCpComboHtml('ce-cp', 'ce-cp-menu', it.target || '', 'Нажмите для выбора или начните вводить...')}
    </div>
    <label style="display:block;margin-bottom:8px;font-size:12px">Комментарий<input id="ce-cmt" class="inp" style="width:100%" value="${esc(it.comment)}"></label>
    <label style="display:block;margin-bottom:8px;font-size:12px">Причина правки (в журнал аудита)<input id="ce-reason" class="inp" style="width:100%"></label>
    ${it.receiptUrl ? `<div style="margin-bottom:8px"><a href="${esc(it.receiptUrl)}" target="_blank" rel="noopener" class="btn" style="display:inline-flex;font-size:12px">🧾 Открыть прикреплённый чек</a></div>` : ''}
    <label style="display:block;margin-bottom:6px;font-size:12px">📷 Прикрепить / заменить фото чека<input id="ce-file" type="file" accept="image/*" style="width:100%;margin-top:3px"></label>
    <div style="margin-bottom:8px"><button type="button" class="btn" style="font-size:11.5px;padding:4px 9px" onclick="runCashReceiptOcrUi('ce-file','ce-amt','ce-wal','ce-ocr-box')">🔍 Проверить чек (OCR)</button></div>
    <div id="ce-ocr-box"></div>
  ` : `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:12.5px">
      <div class="card" style="margin:0;padding:10px"><div style="font-size:11px;color:#64748B">Кошелёк</div><b>${esc(it.wallet || '—')}</b></div>
      <div class="card" style="margin:0;padding:10px"><div style="font-size:11px;color:#64748B">Статья</div><b>${esc(it.article || '—')}</b></div>
      <div class="card" style="margin:0;padding:10px"><div style="font-size:11px;color:#64748B">Контрагент / Заказ</div><b>${esc(it.target || '—')}</b></div>
      <div class="card" style="margin:0;padding:10px"><div style="font-size:11px;color:#64748B">Провёл</div><b>${esc(it.author || '—')}</b></div>
      ${it.comment ? `<div class="card" style="margin:0;padding:10px;grid-column:1/-1"><div style="font-size:11px;color:#64748B">Комментарий</div>${esc(it.comment)}</div>` : ''}
      ${it.receiptUrl ? `<div style="grid-column:1/-1"><a href="${esc(it.receiptUrl)}" target="_blank" rel="noopener" class="btn btn-primary" style="display:inline-flex">🧾 Открыть фото чека</a></div>` : ''}
    </div>
  `;

  const linkedNodes = [];
  if (linkedOrderId) {
    linkedNodes.push(`<div class="ms-node clickable" onclick="openOrderDrawer('${esc(linkedOrderId)}')"><div class="ms-node-body"><div class="ms-node-type">📦 Заказ покупателя</div><div class="ms-node-id">${esc(linkedOrderId)}</div><div class="ms-node-meta">Открыть карточку заказа</div></div><div class="ms-node-bar ms-bar-blue">Заказ</div></div>`);
  }
  if (isKrd || /поставщик/i.test(it.article || '')) {
    linkedNodes.push(`<div class="ms-node clickable" onclick="closeDrawer();goSec('suppliers')"><div class="ms-node-body"><div class="ms-node-type">📒 Кредиторка / Аласа бересе</div><div class="ms-node-id">${esc(it.target || 'Кредиторка')}</div><div class="ms-node-meta">Открыть раздел расчётов</div></div><div class="ms-node-bar ms-bar-orange">Кредиторка</div></div>`);
  }
  if (isKrz) {
    linkedNodes.push(`<div class="ms-node clickable" onclick="closeDrawer();goSec('old_debts')"><div class="ms-node-body"><div class="ms-node-type">📜 Дебиторка (КРЗ)</div><div class="ms-node-id">${esc(it.target)}</div><div class="ms-node-meta">Открыть долги клиентов</div></div><div class="ms-node-bar ms-bar-green">Дебиторка</div></div>`);
  }
  if (it.receiptUrl) {
    linkedNodes.push(`<div class="ms-node clickable" onclick="window.open('${esc(it.receiptUrl)}','_blank')"><div class="ms-node-body"><div class="ms-node-type">🧾 Банковский чек / квитанция</div><div class="ms-node-id">Фото чека (Google Диск)</div><div class="ms-node-meta">Открыть оригинал</div></div><div class="ms-node-bar ms-bar-green">Чек</div></div>`);
  }

  openDrawer(renderUnifiedDocShellErp({
    prefix: 'cd',
    title: `${docLabel} № КАС-${row}`,
    date: it.date,
    subtitleHtml: `${it.isStop ? '<span class="badge" style="background:#FEE2E2;color:#DC2626">🚫 ОТМЕНЕНО</span> • ' : ''}<b>${esc(it.wallet)}</b> • ${esc(it.article)}${it.author ? (' • ' + esc(it.author)) : ''}`,
    metrics: [
      { label: 'Сумма', value: fmt(it.amount), color: isIncome ? 'var(--green)' : 'var(--red)' },
      { label: 'Комиссия', value: fmt(it.bankFee) },
      { label: 'Нетто', value: fmt(it.net) }
    ],
    saveOnClick: canEdit ? `saveCashEditErp(${row}, true)` : '',
    createBasedOn: createBasedOn,
    printOnClick: `printCashDocErp(${row})`,
    copyOnClick: `copyTextErp('${docLabel} № КАС-${row} от ${esc(it.date)}\\nКошелёк: ${esc(it.wallet)}\\nСтатья: ${esc(it.article)}\\nКонтрагент: ${esc(it.target || '-')}\\nСумма: ${fmt(it.amount)} (Нетто: ${fmt(it.net)})\\nКомментарий: ${esc(it.comment || '-')}', 'Реквизиты ордера скопированы')`,
    stornoOnClick: canEdit ? `stornoCashErp(${row})` : '',
    mainHtml: mainHtml,
    linkedCount: linkedNodes.length,
    linkedHtml: linkedNodes.length ? `<div class="ms-tree-nodes" style="display:flex;flex-wrap:wrap;gap:10px;padding:6px 0">${linkedNodes.join('')}</div>` : '<div style="padding:16px;color:#64748B;font-size:12.5px">Связанных документов по этой проводке нет</div>',
    chatRefType: 'cash',
    chatRefId: 'КАС-' + row,
    chatTitle: `Касса КАС-${row} (${it.target || it.article})`
  }));
  if (canEdit && !window._cashLookupCache) ensureCashLookupErp().then(() => refreshCashCpComboErp('ce-cp', 'ce-cp-menu', it.type, (document.getElementById('ce-art') || {}).value || it.article));
}

function printCashDocErp(row) {
  const it = (STATE.cashItems || []).find(x => x.row === row) || window._lastCashDocItem;
  if (!it) return;
  const isInc = it.type === 'Приход';
  const title = isInc ? `ПРИХОДНЫЙ КАССОВЫЙ ОРДЕР № КАС-${row}` : `РАСХОДНЫЙ КАССОВЫЙ ОРДЕР № КАС-${row}`;
  const html = `
    <h1>${title}</h1>
    <div class="meta">Организация: <b>Элтой Строй</b> • Дата: <b>${esc(it.date)}</b></div>
    <table>
      <tr><th style="width:200px">Касса / Кошелёк</th><td><b>${esc(it.wallet)}</b></td></tr>
      <tr><th>Статья ДДС</th><td>${esc(it.article)}</td></tr>
      <tr><th>${isInc ? 'Принято от' : 'Выдано кому'}</th><td><b>${esc(it.target || '—')}</b></td></tr>
      <tr><th>Сумма</th><td><b style="font-size:15px">${fmt(it.amount)}</b>${Number(it.bankFee) > 0 ? ` (комиссия банка: ${fmt(it.bankFee)}, нетто: ${fmt(it.net)})` : ''}</td></tr>
      <tr><th>Основание / Комментарий</th><td>${esc(it.comment || '—')}</td></tr>
      <tr><th>Оформил</th><td>${esc(it.author || '—')}</td></tr>
    </table>
    <div class="signs"><div class="sign">Кассир: ___________________</div><div class="sign">${isInc ? 'Внёс деньги' : 'Получил деньги'}: ___________________</div></div>
  `;
  printHtmlDocumentErp(title, html);
}
function setCashEditFeePctErp(pct) {
  const aEl = document.getElementById('ce-amt');
  const fEl = document.getElementById('ce-fee');
  if (!fEl) return;
  const amt = Math.max(0, Number(aEl ? aEl.value : 0) || 0);
  fEl.value = pct > 0 ? Math.round(amt * pct / 100) : 0;
}

function onCashEditWalletChangeErp() {
  const wEl = document.getElementById('ce-wal');
  const fEl = document.getElementById('ce-fee');
  if (!wEl || !fEl) return;
  const wVal = String(wEl.value || '');
  if (/мадал/i.test(wVal)) {
    setCashEditFeePctErp(5);
  } else if (typeof isInstallmentPayOrWallet === 'function' && !isInstallmentPayOrWallet(wVal)) {
    fEl.value = '0';
  }
}

async function saveCashEditErp(row, closeAfter = true) {
  const receiptBase64 = await fileToBase64('ce-file');
  const upd = {
    row, type: document.getElementById('ce-type').value, wallet: document.getElementById('ce-wal').value,
    amount: document.getElementById('ce-amt').value, bankFee: document.getElementById('ce-fee').value,
    article: document.getElementById('ce-art').value, counterparty: document.getElementById('ce-cp').value,
    comment: document.getElementById('ce-cmt').value, reason: document.getElementById('ce-reason').value,
    receiptBase64
  };
  const r = await rpc('adminEditCashEntry', STATE.uid, upd);
  alert(r.message || 'Готово');
  if (r.ok) {
    invalidateErpCaches(['anomalies', 'orders', 'journal', 'suppliers', 'debts']);
    const tr = document.querySelector(`tr[data-cash-row="${row}"]`);
    const item = (STATE.cashItems || []).find(x => x.row === row);
    if (tr && item) {
      item.type = upd.type; item.wallet = upd.wallet; item.amount = Number(upd.amount) || 0;
      item.bankFee = Number(upd.bankFee) || 0; item.net = item.type === 'Приход' ? Math.max(0, item.amount - item.bankFee) : item.amount;
      item.article = upd.article; item.target = upd.counterparty; item.comment = upd.comment;
      tr.outerHTML = renderCashJournalRowHtml(item, Boolean(window._cashCanEdit));
    } else {
      refreshCurrentPage();
    }
    if (closeAfter) closeDrawer();
  }
}
async function stornoCashErp(row) {
  const reason = prompt('Укажите причину отмены проводки стр. ' + row + ':');
  if (!reason) return;
  const r = await rpc('adminStornoCashEntry', STATE.uid, { row, reason });
  alert(r.message || 'Готово');
  if (r.ok) {
    invalidateErpCaches(['anomalies', 'orders', 'journal', 'suppliers', 'debts']);
    const tr = document.querySelector(`tr[data-cash-row="${row}"]`);
    const item = (STATE.cashItems || []).find(x => x.row === row);
    if (tr && item) {
      item.isStop = true;
      tr.outerHTML = renderCashJournalRowHtml(item, Boolean(window._cashCanEdit));
    } else {
      refreshCurrentPage();
    }
  }
}

// --- ДЕБИТОРСКАЯ ЗАДОЛЖЕННОСТЬ (2 ВКЛАДКИ + 0-МС ПОИСК) ---
async function renderOldDebts(main, forceReload=false) {
  main = resolveSecPane(main, 'old_debts');
  if (forceReload) invalidateErpCaches(['debts']);
  if (!document.getElementById('debts-wrap')) {
    const canAddDebt = Boolean(STATE.perms && (STATE.perms.isAdmin || STATE.perms.isAccountant));
    main.innerHTML = `<div class="toolbar"><h2>📜 Долги клиентов (Дебиторка)</h2>
      <button class="chip ${STATE.debtsTab==='old'?'active':''}" data-dtab="old" onclick="STATE.debtsTab='old';renderOldDebts(document.getElementById('main-content'),false)">📜 Старые долги (КРЗ-*)</button>
      <button class="chip ${STATE.debtsTab==='orders'?'active':''}" data-dtab="orders" onclick="STATE.debtsTab='orders';renderOldDebts(document.getElementById('main-content'),false)">📋 Текущие долги заказов</button>
      ${canAddDebt ? `<button class="btn btn-primary" onclick="openNewRegistryDebtDrawer('Дебиторка')">➕ Новый долг (КРЗ)</button>` : ''}
      <input id="debt-q" class="inp" value="${esc(STATE.debtsSearch || '')}" placeholder="Быстрый поиск клиента, заказа..." style="width:195px" oninput="STATE.debtsSearch=this.value;applyDebtsFilterLocal()">
      <button class="btn" onclick="renderOldDebts(document.getElementById('main-content'),true)">↻</button>
      <span id="debts-sum-badge" style="margin-left:auto;font-size:11.5px;color:var(--muted)"></span>
    </div>
    <div id="debts-wrap"><div style="padding:16px;text-align:center;color:var(--muted)">⏳ Загрузка...</div></div>`;
  } else {
    document.querySelectorAll('[data-dtab]').forEach(el => el.classList.toggle('active', el.dataset.dtab === STATE.debtsTab));
  }

  if (STATE.debtsTab === 'old') {
    if (!window._oldDebtsCache) {
      const r = await rpc('getErpRegistryData', STATE.uid, 'old_debts', { onlyOpen: true, limit: 200 });
      window._oldDebtsCache = (r && r.rows) || [];
    }
  } else {
    if (!window._orderDebtsCache) {
      const r = await rpc('getErpRegistryData', STATE.uid, 'orders', { limit: 250 });
      window._orderDebtsCache = ((r && r.rows) || []).filter(o => {
        const d = parseMoneyNum(o.debt);
        return d > 1 && !/^(отмен|возврат)/i.test(String(o.status || ''));
      });
    }
  }
  applyDebtsFilterLocal();
}

function applyDebtsFilterLocal() {
  const wrap = document.getElementById('debts-wrap');
  if (!wrap) return;
  const q = String(STATE.debtsSearch || '').trim().toLowerCase();
  const sumBadge = document.getElementById('debts-sum-badge');
  if (STATE.debtsTab === 'old') {
    const rows = (window._oldDebtsCache || []).filter(d => !q || (String(d.num||'')+' '+String(d.name||'')+' '+String(d.branch||'')+' '+String(d.responsible||'')).toLowerCase().indexOf(q) !== -1);
    const totalDebt = rows.reduce((s, d) => s + (Number(d.remaining) || 0), 0);
    if (sumBadge) sumBadge.innerHTML = `Показано: <b>${rows.length}</b> • Итого долг: <b style="color:var(--red)">${fmt(Math.round(totalDebt))} сом</b>`;
    wrap.innerHTML = `<div class="table-wrap"><table><thead><tr><th>№</th><th>Контрагент</th><th>Категория</th><th>Точка</th><th>Сумма</th><th>Оплачено</th><th>Остаток</th><th>Ответственный</th><th>Оплата</th></tr></thead><tbody>
      ${rows.map(d=>`<tr><td>${d.num}</td><td><b>${esc(d.name)}</b></td><td>${esc(d.category)}</td><td>${esc(d.branch)}</td><td>${fmt(d.sum)}</td><td>${fmt(d.paid)}</td><td style="color:var(--red);font-weight:800">${fmt(d.remaining)}</td><td>${esc(d.responsible)}</td>
        <td><button class="btn btn-green" style="padding:2px 7px;font-size:11px" onclick="openCashInputDrawer('Приход',{article:'Возврат долга клиента',counterparty:'${esc(d.name).replace(/'/g,"\\'")}',amount:${Math.round(d.remaining||0)}})">💵 Принять</button></td></tr>`).join('') || '<tr><td colspan="9" style="text-align:center;color:var(--muted);padding:16px">Долгов не найдено</td></tr>'}</tbody></table></div>`;
  } else {
    const debtors = (window._orderDebtsCache || []).filter(o => !q || (String(o.id||'')+' '+String(o.client||'')+' '+String(o.phone||'')+' '+String(o.manager||'')).toLowerCase().indexOf(q) !== -1);
    const totalDebt = debtors.reduce((s, o) => s + parseMoneyNum(o.debt), 0);
    if (sumBadge) sumBadge.innerHTML = `Показано: <b>${debtors.length}</b> • Итого долг: <b style="color:var(--red)">${fmt(Math.round(totalDebt))} сом</b>`;
    wrap.innerHTML = `<div class="table-wrap"><table><thead><tr><th>ID</th><th>Дата</th><th>Клиент / Связь</th><th>Менеджер</th><th>Сумма</th><th>Оплачено</th><th>Долг</th><th>Статус</th><th>Оплата</th></tr></thead><tbody>
      ${debtors.map(o => {
        const dNum = Math.round(parseMoneyNum(o.debt));
        return `<tr onclick="openOrderDrawer('${esc(o.id)}')" style="cursor:pointer"><td><b>${esc(o.id)}</b></td><td>${esc(o.date)}</td><td><b>${esc(o.client)}</b><br>${contactHtml(o.phone)}</td><td>${esc(o.manager)}</td><td>${esc(o.sum)}</td><td>${esc(o.paid)}</td><td style="color:var(--red);font-weight:800">${fmt(dNum)}</td><td>${statusPill(o.status)}</td>
          <td><button class="btn btn-green" style="padding:2px 7px;font-size:11px" onclick="event.stopPropagation();openCashInputDrawer('Приход',{article:'Оплата заказа',counterparty:'${esc(o.id)}',amount:${dNum}})">💵 Принять</button></td></tr>`;
      }).join('') || '<tr><td colspan="9" style="text-align:center;color:var(--muted);padding:16px">Долгов по заказам не найдено</td></tr>'}</tbody></table></div>`;
  }
}

// --- КРЕДИТОРСКАЯ ЗАДОЛЖЕННОСТЬ («АЛАСА БЕРЕСЕ» + 0-МС ПОИСК) ---
async function renderSuppliers(main, forceReload=false) {
  main = resolveSecPane(main, 'suppliers');
  if (forceReload || !window._suppliersCache) {
    const r = await rpc('getErpRegistryData', STATE.uid, 'suppliers', {});
    if (!r || !r.ok) { main.innerHTML = `<div class="card">${esc((r && r.message) || 'Ошибка')}</div>`; return; }
    window._suppliersCache = r.rows || [];
    window._otherCreditorsCache = r.otherCreditors || [];
  }
  window._lastAlasaRows = window._suppliersCache.map(x => [x.supplier,x.initUsd,x.initKgs,x.inUsd,x.inKgs,x.accrued,x.paid,x.debtKgs,x.status]);
  STATE.suppliersFilter = STATE.suppliersFilter || 'all';
  if (!document.getElementById('sup-wrap')) {
    const canAddKrd = Boolean(STATE.perms && (STATE.perms.isAdmin || STATE.perms.isAccountant));
    main.innerHTML = `<div class="toolbar"><h2>📒 Аласа бересе (Кредиторка)</h2>
      ${canAddKrd ? `<button class="btn btn-primary" onclick="openNewRegistryDebtDrawer('Кредиторка')">➕ Новая кредиторка (КРД)</button>` : ''}
      <input id="sup-q" class="inp" value="${esc(STATE.suppliersSearch || '')}" placeholder="Поиск поставщика или КРД..." style="width:190px" oninput="STATE.suppliersSearch=this.value;applySuppliersFilterLocal()">
      <select id="sup-mode" class="inp" onchange="STATE.suppliersFilter=this.value;applySuppliersFilterLocal()">
        <option value="all"${STATE.suppliersFilter==='all'?' selected':''}>Все (КРД + Поставщики)</option>
        <option value="krd"${STATE.suppliersFilter==='krd'?' selected':''}>💳 Только прочая КРД (Зеро/Инвест/Налоги)</option>
        <option value="suppliers"${STATE.suppliersFilter==='suppliers'?' selected':''}>🏭 Только поставщики</option>
        <option value="open"${STATE.suppliersFilter==='open'?' selected':''}>🔴 Только с открытым долгом</option>
      </select>
      <button class="btn" onclick="renderSuppliers(document.getElementById('main-content'),true)">↻</button>
      <button class="btn" onclick="exportCsv('alasa.csv',['Поставщик','Нач $','Нач сом','Приход $','Приход сом','Начислено','Оплачено','Долг сом','Статус'],window._lastAlasaRows)">⬇️ CSV</button>
      <span id="sup-sum-badge" style="margin-left:auto;font-size:11.5px;color:var(--muted)"></span></div>
      <div id="sup-wrap"></div>`;
  }
  applySuppliersFilterLocal();
}

function applySuppliersFilterLocal() {
  const wrap = document.getElementById('sup-wrap');
  if (!wrap) return;
  const q = String(STATE.suppliersSearch || '').trim().toLowerCase();
  const mode = STATE.suppliersFilter || 'all';
  const showSup = mode === 'all' || mode === 'suppliers' || mode === 'open';
  const showKrd = mode === 'all' || mode === 'krd' || mode === 'open';
  const rows = showSup ? (window._suppliersCache || []).filter(x => (!q || String(x.supplier || '').toLowerCase().indexOf(q) !== -1) && (mode !== 'open' || (Number(x.debtKgs) || 0) > 0)) : [];
  const krdRows = showKrd ? (window._otherCreditorsCache || []).filter(x => (!q || (String(x.name || '') + ' ' + String(x.category || '') + ' ' + String(x.dueDate || '')).toLowerCase().indexOf(q) !== -1) && (mode !== 'open' || (Number(x.remaining) || 0) > 0)) : [];
  const totalDebt = rows.reduce((s, x) => s + (Number(x.debtKgs) || 0), 0);
  const totalKrd = krdRows.reduce((s, x) => s + (Number(x.remaining) || 0), 0);
  const supBadge = document.getElementById('sup-sum-badge');
  if (supBadge) supBadge.innerHTML = `Поставщики: <b>${rows.length}</b> (<b style="color:${totalDebt>0?'var(--red)':'var(--green)'}">${fmt(Math.round(totalDebt))} сом</b>) • Прочая КРД: <b>${krdRows.length}</b> (<b style="color:var(--red)">${fmt(Math.round(totalKrd))} сом</b>)`;
  const krdHtml = krdRows.length ? `<h3 style="margin:0 0 6px;font-size:13.5px">💳 Прочая кредиторка — Инвесторы, Налоги, Возвраты Зеро (КРД)</h3>
    <div class="table-wrap" style="margin-bottom:14px"><table><thead><tr><th>Код / Контрагент</th><th>Категория</th><th>Сумма (сом)</th><th>Оплачено</th><th>Остаток</th><th>Срок / График</th><th>Статус</th><th>Действие</th></tr></thead><tbody>
    ${krdRows.map(x => {
      const nEsc = esc(x.name).replace(/'/g, "\\'");
      const art = /зеро|возврат/i.test(x.category + ' ' + x.name) ? 'Возврат покупателю' : (/налог/i.test(x.name) ? 'Налоги' : (/инвест/i.test(x.category + ' ' + x.name) ? 'Проценты инвестору' : 'Прочие расходы'));
      return `<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.category)}</td><td>${fmt(x.sum)}</td><td style="color:var(--green)">${fmt(x.paid)}</td><td style="font-weight:800;color:${x.remaining>0?'var(--red)':'var(--green)'}">${fmt(x.remaining)}</td><td style="font-size:11.5px">${esc(x.dueDate)}</td><td>${esc(x.status)}</td>
      <td>${x.remaining > 0 ? `<button class="cbtn" style="color:#DC2626" onclick="openCashInputDrawer('Расход',{article:'${art}',counterparty:'${nEsc}',amount:${Math.round(x.remaining * 100) / 100}})">💸 Оплатить</button>` : '✅'}</td></tr>`;
    }).join('')}</tbody></table></div><h3 style="margin:0 0 6px;font-size:13.5px">🏭 Поставщики (Аласа бересе)</h3>` : '';
  wrap.innerHTML = krdHtml + `<div class="table-wrap"><table><thead><tr><th>Поставщик</th><th>Нач $</th><th>Нач сом</th><th>Приход $</th><th>Приход сом</th><th>Начислено</th><th>Оплачено</th><th>Долг сом</th><th>Статус</th><th>Действия</th></tr></thead><tbody>
    ${rows.map(x=>{
      const sEsc = esc(x.supplier).replace(/'/g,"\\'");
      return `<tr class="clickable-row" onclick="openSupplierHistoryDrawer('${sEsc}')"><td><b>${esc(x.supplier)}</b></td><td>${x.initUsd}</td><td>${fmt(x.initKgs)}</td><td>${x.inUsd}</td><td>${fmt(x.inKgs)}</td><td>${fmt(x.accrued)}</td><td>${fmt(x.paid)}</td><td style="font-weight:800;color:${x.debtKgs>0?'var(--red)':'var(--green)'}">${fmt(x.debtKgs)}</td><td>${esc(x.status)}</td>
      <td style="white-space:nowrap" onclick="event.stopPropagation()">
        <button class="cbtn" style="color:#DC2626" onclick="openCashInputDrawer('Расход',{article:'Оплата поставщику',counterparty:'${sEsc}',amount:${Math.max(0,Math.round(x.debtKgs||0))}})">💸 Оплатить</button>
        <button class="cbtn" style="color:#0D8A56" onclick="openBatchReceiptDrawer('${sEsc}')">📥 Приход</button>
        <button class="cbtn" onclick="openSupplierHistoryDrawer('${sEsc}')">📋 Карточка</button>
      </td></tr>`;
    }).join('') || '<tr><td colspan="10" style="text-align:center;color:var(--muted);padding:18px">Поставщики не найдены</td></tr>'}</tbody></table></div>`;
}

async function openSupplierHistoryDrawer(supName) {
  openDrawer(`<div style="padding:20px">⏳ Загружаем карточку контрагента: ${esc(supName)}...</div>`);
  const r = await rpc('getSupplierHistoryV53', STATE.uid, supName);
  if (!r || !r.ok) { openDrawer(`<div class="card">${esc((r&&r.message)||'Ошибка')}</div>`); return; }
  const b = r.balance || {};
  const supplies = r.supplies || [];
  const payments = r.payments || [];
  window._lastSupplierCard = { supName, balance: b, supplies, payments };
  const sEsc = esc(supName).replace(/'/g, "\\'");

  const mainHtml = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="card" style="margin:0">
        <div style="font-weight:800;font-size:13px;margin-bottom:6px">📥 Приходы товара (${supplies.length})</div>
        <div style="max-height:46vh;overflow-y:auto">
          ${supplies.map(s => `<div style="font-size:12px;padding:6px 0;border-bottom:1px solid #F1F5F9">
            <div style="display:flex;justify-content:space-between;gap:6px"><b>${esc(s.id)}</b><span style="color:#64748B;font-size:11px">${esc(s.date)}</span></div>
            <div>${esc(s.product)} × <b>${s.qty} шт.</b></div>
            <div style="color:#0F766E;font-weight:700">${fmt(s.sumKgs)} сом</div>
          </div>`).join('') || '<div style="color:#64748B;font-size:12px">Приходов пока нет</div>'}
        </div>
      </div>
      <div class="card" style="margin:0">
        <div style="font-weight:800;font-size:13px;margin-bottom:6px">💸 Оплаты поставщику (${payments.length})</div>
        <div style="max-height:46vh;overflow-y:auto">
          ${payments.map(p => `<div style="font-size:12px;padding:6px 0;border-bottom:1px solid #F1F5F9">
            <div style="display:flex;justify-content:space-between;gap:6px"><b style="color:var(--green)">${fmt(p.amount)} сом</b><span style="color:#64748B;font-size:11px">${esc(p.date)}</span></div>
            <div style="font-size:11.5px;color:#475569">${esc(p.wallet)}${p.comment ? (' • ' + esc(p.comment)) : ''}</div>
          </div>`).join('') || '<div style="color:#64748B;font-size:12px">Оплат пока нет</div>'}
        </div>
      </div>
    </div>
  `;

  const linkedHtml = `<div class="ms-tree-nodes" style="display:flex;flex-wrap:wrap;gap:10px;padding:6px 0">
    <div class="ms-node clickable" onclick="openBatchReceiptDrawer('${sEsc}')"><div class="ms-node-body"><div class="ms-node-type">📥 Складские приёмки</div><div class="ms-node-id">${supplies.length} документов</div><div class="ms-node-meta">Создать новую приёмку</div></div><div class="ms-node-bar ms-bar-blue">Склад</div></div>
    <div class="ms-node clickable" onclick="openCashInputDrawer('Расход',{article:'Оплата поставщику',counterparty:'${sEsc}',amount:${Math.max(0,Math.round(b.debtKgs||0))}})"><div class="ms-node-body"><div class="ms-node-type">💸 Оплаты из Кассы</div><div class="ms-node-id">${payments.length} проводок</div><div class="ms-node-meta">Оплатить поставщику</div></div><div class="ms-node-bar ms-bar-green">Касса</div></div>
  </div>`;

  openDrawer(renderUnifiedDocShellErp({
    prefix: 'sup',
    title: `Контрагент: ${supName}`,
    subtitleHtml: `Поставщик (Аласа бересе) • Приходов: <b>${supplies.length}</b> • Оплат: <b>${payments.length}</b>`,
    metrics: [
      { label: 'Начислено', value: fmt(b.accrued || 0) },
      { label: 'Оплачено', value: fmt(b.paid || 0), color: 'var(--green)' },
      { label: 'Текущий долг', value: fmt(b.debtKgs || 0), color: (b.debtKgs || 0) > 0 ? 'var(--red)' : 'var(--green)' }
    ],
    createBasedOn: [
      { label: '💸 Оплатить поставщику', onClick: `openCashInputDrawer('Расход',{article:'Оплата поставщику',counterparty:'${sEsc}',amount:${Math.max(0,Math.round(b.debtKgs||0))}})` },
      { label: '📥 Новая приёмка от поставщика', onClick: `openBatchReceiptDrawer('${sEsc}')` }
    ],
    printLabel: '🖨 Акт сверки',
    printOnClick: `printSupplierReconciliationErp()`,
    copyOnClick: `copyTextErp('Акт сверки: ${sEsc}\\nНачислено: ${fmt(b.accrued||0)}\\nОплачено: ${fmt(b.paid||0)}\\nТекущий долг: ${fmt(b.debtKgs||0)}', 'Сводка по поставщику скопирована')`,
    mainHtml: mainHtml,
    linkedCount: supplies.length + payments.length,
    linkedHtml: linkedHtml,
    chatRefType: 'counterparty',
    chatRefId: supName,
    chatTitle: `Поставщик: ${supName}`
  }));
}

function printSupplierReconciliationErp() {
  const c = window._lastSupplierCard;
  if (!c) return;
  const b = c.balance || {};
  const rowsHtml = [
    ...(c.supplies || []).map(s => `<tr><td>${esc(s.date)}</td><td>Приёмка ${esc(s.id)}: ${esc(s.product)} × ${s.qty}</td><td><b>${fmt(s.sumKgs)}</b></td><td>—</td></tr>`),
    ...(c.payments || []).map(p => `<tr><td>${esc(p.date)}</td><td>Оплата (${esc(p.wallet)}) ${esc(p.comment || '')}</td><td>—</td><td><b>${fmt(p.amount)}</b></td></tr>`)
  ].join('');
  const html = `
    <h1>АКТ СВЕРКИ ВЗАИМНЫХ РАСЧЁТОВ</h1>
    <div class="meta">Организация: <b>Элтой Строй</b> • Контрагент: <b>${esc(c.supName)}</b> • Дата: <b>${new Date().toLocaleDateString('ru-RU')}</b></div>
    <table>
      <thead><tr><th>Дата</th><th>Документ / Операция</th><th>Приход (долг +)</th><th>Оплата (долг −)</th></tr></thead>
      <tbody>${rowsHtml || '<tr><td colspan="4">Операций нет</td></tr>'}</tbody>
      <tfoot>
        <tr><th colspan="2">ИТОГО</th><th>${fmt(b.accrued || 0)}</th><th>${fmt(b.paid || 0)}</th></tr>
        <tr><th colspan="2">САЛЬДО (ТЕКУЩИЙ ДОЛГ ЭЛТОЙ СТРОЙ)</th><th colspan="2" style="font-size:15px">${fmt(b.debtKgs || 0)}</th></tr>
      </tfoot>
    </table>
    <div class="signs"><div class="sign">От Элтой Строй: ___________________</div><div class="sign">От ${esc(c.supName)}: ___________________</div></div>
  `;
  printHtmlDocumentErp(`Акт сверки — ${c.supName}`, html);
}

// --- v6.7.0: ДОБАВЛЕНИЕ ДОЛГА КЛИЕНТА (КРЗ-*) И ПРОЧЕЙ КРЕДИТОРКИ (КРД-*) ---
function openNewRegistryDebtDrawer(kind) {
  const isKrd = kind === 'Кредиторка';
  const cats = isKrd
    ? ['Инвесторы / Займы', 'Возврат Зеро / Рассрочка', 'Налоги / ГНС', 'Аренда', 'Прочая кредиторка']
    : ['Долг клиента', 'Рассрочка (старая)', 'Подотчёт / Сотрудник', 'Прочая дебиторка'];
  openDrawer(`
    <h2 style="margin-bottom:6px">${isKrd ? '➕ Новая кредиторка (КРД)' : '➕ Новый долг клиента (КРЗ)'}</h2>
    <div style="font-size:12px;color:var(--muted);margin-bottom:10px">${isKrd ? 'Запишется в Мастер-таблицу → Реестр_Долгов (код КРД-XXXX присвоится автоматически).' : 'Запишется в Мастер-таблицу → Реестр_Долгов (код КРЗ-XXXX присвоится автоматически).'}</div>
    <label style="display:block;font-size:12px;font-weight:700;margin-bottom:6px">${isKrd ? 'Кому должны (инвестор / налог / клиент) *' : 'Кто должен (ФИО / компания) *'}<input id="rd-name" class="inp" style="width:100%;margin-top:2px" placeholder="${isKrd ? 'Например: Инвестор Азамат или Налог ЕНД' : 'Например: Асанов Нурлан (0555...)'}"></label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px">
      <label style="font-size:12px;font-weight:700">Категория<select id="rd-cat" class="inp" style="width:100%;margin-top:2px">${cats.map(c => `<option>${esc(c)}</option>`).join('')}</select></label>
      <label style="font-size:12px;font-weight:700">Точка / Филиал<select id="rd-br" class="inp" style="width:100%;margin-top:2px"><option>Бишкек — Магазин №1</option><option>Бишкек — Склад №1</option><option>Ош — Склад №2</option><option>Общий (Компания)</option></select></label>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px">
      <label style="font-size:12px;font-weight:700">Сумма долга (сом) *<input id="rd-sum" class="inp" type="number" min="1" style="width:100%;margin-top:2px" placeholder="0"></label>
      <label style="font-size:12px;font-weight:700">Срок / График<input id="rd-due" class="inp" style="width:100%;margin-top:2px" placeholder="Например: до 15.01.2027"></label>
    </div>
    <label style="display:block;font-size:12px;font-weight:700;margin-bottom:6px">Ответственный<input id="rd-resp" class="inp" style="width:100%;margin-top:2px" value="${esc((STATE.user && STATE.user.fio) || '')}"></label>
    <label style="display:block;font-size:12px;font-weight:700;margin-bottom:10px">Комментарий<input id="rd-cmt" class="inp" style="width:100%;margin-top:2px" placeholder="Основание / детали"></label>
    <button class="btn btn-green" style="width:100%" onclick="submitNewRegistryDebtUi('${isKrd ? 'Кредиторка' : 'Дебиторка'}')">✅ Добавить в реестр</button>
  `);
}
async function submitNewRegistryDebtUi(kind) {
  const r = await rpc('createRegistryDebtV67', STATE.uid, {
    kind: kind,
    name: document.getElementById('rd-name').value.trim(),
    category: document.getElementById('rd-cat').value,
    branch: document.getElementById('rd-br').value,
    amount: Number(document.getElementById('rd-sum').value) || 0,
    dueDate: document.getElementById('rd-due').value.trim(),
    responsible: document.getElementById('rd-resp').value.trim(),
    comment: document.getElementById('rd-cmt').value.trim()
  });
  alert((r && r.message) || 'Готово');
  if (r && r.ok) {
    closeDrawer();
    window._oldDebtsCache = null;
    window._suppliersCache = null;
    window._otherCreditorsCache = null;
    refreshCurrentPage();
  }
}
