/**
 * Элтой Строй ERP v5.3.A1 — Рабочие разделы (перенесены без потерь из v5.2 + кнопки аудита/закрытия/диагностики OTP)
 */

async function renderCash(main, append=false) {
  if (!append) { STATE.cashFilter.offset = 0; STATE.cashItems = []; }
  const cf = STATE.cashFilter;
  const [hist, bals, pDebts, missZ] = await Promise.all([
    rpc('getCashJournalPage', STATE.uid, { offset: cf.offset, limit: 60, q: cf.q, wallet: cf.wallet, type: cf.type, dateFrom: cf.dateFrom, dateTo: cf.dateTo }),
    rpc('getWalletBalances', STATE.uid),
    rpc('getPersonalAccountDebts', STATE.uid),
    rpc('getMissingZReportDays', STATE.uid, 7)
  ]);
  if (!hist || !hist.ok) { main.innerHTML = `<div class="card">${esc((hist&&hist.message)||'Ошибка')}</div>`; return; }
  STATE.cashItems = append ? STATE.cashItems.concat(hist.items || []) : (hist.items || []);
  STATE.cashFilter.offset = STATE.cashItems.length;
  const canEdit = Boolean(hist.canAdminEdit);
  const wHtml = (bals.wallets || []).map(w => `<div class="kpi"><div class="lbl">${esc(w.wallet)}</div><div class="val" style="font-size:16px;color:${w.balance<0?'var(--red)':'var(--green)'}">${fmt(w.balance)}</div></div>`).join('');
  main.innerHTML = `
    <div class="toolbar"><h2 style="font-size:18px">💰 Касса и банк (ДДС)</h2>
      <button class="btn" onclick="exportCsv('cash.csv',['Стр','Дата','Автор','Тип','Кошелёк','Статья','Контрагент','Сумма','Комиссия','Нетто','Комментарий'],STATE.cashItems.map(x=>[x.row,x.date,x.author,x.type,x.wallet,x.article,x.target,x.amount,x.bankFee,x.net,x.comment]))">⬇️ CSV</button>
    </div>
    <div class="kpi-grid">${wHtml}</div>
    ${(pDebts.debts||[]).length?`<div class="card" style="background:#FEF2F2;border-color:#FCA5A5"><b>👤 Долги сотрудников (личные счета, срок — тот же день):</b><br>${pDebts.debts.map(d=>`• ${esc(d.fio)}: <b>${fmt(d.balance)} сом</b> (${esc(d.orders.join(', '))}) ${d.overdue?'⚠️ ПРОСРОЧЕН':''}`).join('<br>')}</div>`:''}
    ${(missZ.missingDays||[]).length?`<div class="card" style="background:#FEF9C3"><b>⚠️ Пропущенные Z-отчёты:</b> ${missZ.missingDays.map(d=>`${d.dateIso} (${d.wallets.join(', ')})`).join(' • ')}</div>`:''}
    <div class="toolbar">
      <input id="cf-q" class="inp" value="${esc(cf.q)}" placeholder="Поиск: заказ, ФИО, сумма..." style="width:200px" onkeydown="if(event.key==='Enter')applyCashFilterErp()">
      <select id="cf-wal" class="inp"><option value="">Все кошельки</option>${(hist.wallets||[]).map(w=>`<option value="${esc(w)}"${w===cf.wallet?' selected':''}>${esc(w)}</option>`).join('')}</select>
      <select id="cf-type" class="inp"><option value="">Все типы</option><option value="Приход"${cf.type==='Приход'?' selected':''}>Приход</option><option value="Расход"${cf.type==='Расход'?' selected':''}>Расход</option><option value="СТОП"${cf.type==='СТОП'?' selected':''}>СТОП</option></select>
      <input id="cf-from" class="inp" type="date" value="${esc(cf.dateFrom)}">
      <input id="cf-to" class="inp" type="date" value="${esc(cf.dateTo)}">
      <button class="btn btn-primary" onclick="applyCashFilterErp()">Найти</button>
      <span style="font-size:11.5px;color:var(--muted)">Показано ${STATE.cashItems.length} из ${hist.total}</span>
    </div>
    <div class="table-wrap"><table><thead><tr><th>Стр</th><th>Дата</th><th>Кто</th><th>Тип</th><th>Кошелёк</th><th>Статья</th><th>Контрагент/Заказ</th><th>Сумма</th><th>Комиссия</th><th>Нетто</th><th>Комментарий</th>${canEdit?'<th>Действия</th>':''}</tr></thead><tbody>
    ${STATE.cashItems.map(x => `<tr style="${x.isStop?'background:#FEF2F2;color:#94A3B8':''}"><td>${x.row}</td><td>${esc(x.date)}</td><td>${esc(x.author)}</td><td>${esc(x.type)}</td><td>${esc(x.wallet)}</td><td>${esc(x.article)}</td><td><b>${esc(x.target)}</b></td><td><b>${fmt(x.amount)}</b></td><td>${fmt(x.bankFee)}</td><td>${fmt(x.net)}</td><td style="max-width:260px">${esc(x.comment)}</td>${canEdit?`<td style="white-space:nowrap">${!x.isStop?`<button class="cbtn" onclick="openCashEditDrawer(${x.row})">✏️</button> <button class="cbtn" style="color:#DC2626" onclick="stornoCashErp(${x.row})">🚫</button>`:'СТОП'}</td>`:''}</tr>`).join('')}
    </tbody></table></div>
    ${hist.hasMore?`<div style="text-align:center;margin-top:10px"><button class="btn" onclick="renderCash(document.getElementById('main-content'),true)">Показать ещё 60</button></div>`:''}`;
}
function applyCashFilterErp() {
  STATE.cashFilter.q = document.getElementById('cf-q').value;
  STATE.cashFilter.wallet = document.getElementById('cf-wal').value;
  STATE.cashFilter.type = document.getElementById('cf-type').value;
  STATE.cashFilter.dateFrom = document.getElementById('cf-from').value;
  STATE.cashFilter.dateTo = document.getElementById('cf-to').value;
  renderCash(document.getElementById('main-content'), false);
}
function openCashEditDrawer(row) {
  const it = STATE.cashItems.find(x => x.row === row); if (!it) return;
  const wallets = (STATE.dicts && (STATE.dicts.allWallets || STATE.dicts.wallets)) || [];
  openDrawer(`<div style="display:flex;justify-content:space-between;margin-bottom:12px"><h2>✏️ Правка проводки Кассы (стр. ${row})</h2><button class="btn" onclick="closeDrawer()">✕</button></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
      <label>Тип<select id="ce-type" class="inp" style="width:100%"><option value="Приход"${it.type==='Приход'?' selected':''}>Приход</option><option value="Расход"${it.type==='Расход'?' selected':''}>Расход</option></select></label>
      <label>Кошелёк<select id="ce-wal" class="inp" style="width:100%">${wallets.map(w=>`<option value="${esc(w)}"${w===it.wallet?' selected':''}>${esc(w)}</option>`).join('')}</select></label>
      <label>Сумма (сом)<input id="ce-amt" class="inp" type="number" step="any" style="width:100%" value="${it.amount}"></label>
      <label>Комиссия банка<input id="ce-fee" class="inp" type="number" step="any" style="width:100%" value="${it.bankFee}"></label>
    </div>
    <label style="display:block;margin-bottom:8px">Статья<input id="ce-art" class="inp" style="width:100%" value="${esc(it.article)}"></label>
    <label style="display:block;margin-bottom:8px">Контрагент / Заказ<input id="ce-cp" class="inp" style="width:100%" value="${esc(it.target)}"></label>
    <label style="display:block;margin-bottom:8px">Комментарий<input id="ce-cmt" class="inp" style="width:100%" value="${esc(it.comment)}"></label>
    <label style="display:block;margin-bottom:10px">Причина правки (в журнал)<input id="ce-reason" class="inp" style="width:100%" placeholder="Исправление суммы / кошелька..."></label>
    <button class="btn btn-primary" style="width:100%" onclick="saveCashEditErp(${row})">💾 Сохранить (формулы K,L,N,O защищены)</button>`);
}
async function saveCashEditErp(row) {
  const r = await rpc('adminEditCashEntry', STATE.uid, {
    row, type: document.getElementById('ce-type').value, wallet: document.getElementById('ce-wal').value,
    amount: document.getElementById('ce-amt').value, bankFee: document.getElementById('ce-fee').value,
    article: document.getElementById('ce-art').value, counterparty: document.getElementById('ce-cp').value,
    comment: document.getElementById('ce-cmt').value, reason: document.getElementById('ce-reason').value
  });
  alert(r.message || 'Готово'); if (r.ok) { closeDrawer(); renderCash(document.getElementById('main-content'), false); }
}
async function stornoCashErp(row) {
  const reason = prompt('Укажите причину сторно проводки стр. ' + row + ':');
  if (!reason) return;
  const r = await rpc('adminStornoCashEntry', STATE.uid, { row, reason });
  alert(r.message || 'Готово'); if (r.ok) renderCash(document.getElementById('main-content'), false);
}

async function renderStock(main, appendJournal=false) {
  const tabsHtml = `<div class="toolbar"><h2 style="font-size:18px;margin-right:6px">📦 Складской учёт</h2>
    <button class="chip ${STATE.stockTab==='balances'?'active':''}" onclick="STATE.stockTab='balances';refreshCurrentPage()">📊 Остатки по точкам</button>
    <button class="chip ${STATE.stockTab==='journal'?'active':''}" onclick="STATE.stockTab='journal';refreshCurrentPage()">📋 Журнал документов</button>
    <button class="btn btn-green" onclick="openNewSkuDrawer()">➕ Новый товар</button>
    <button class="btn btn-primary" onclick="openBatchReceiptDrawer()">📥 Приёмка</button>
    <button class="btn" onclick="goSec('inventory')">📋 Инвентаризация</button>
  </div>`;
  if (STATE.stockTab === 'journal') {
    if (!appendJournal) { STATE.stockFilter.offset = 0; STATE.stockJournalItems = []; }
    const sf = STATE.stockFilter;
    const r = await rpc('getStockJournalPage', STATE.uid, { offset: sf.offset, limit: 60, q: sf.q, branch: sf.branch, opType: sf.opType, dateFrom: sf.dateFrom, dateTo: sf.dateTo });
    if (!r || !r.ok) { main.innerHTML = tabsHtml + `<div class="card">${esc((r&&r.message)||'Ошибка')}</div>`; return; }
    STATE.stockJournalItems = appendJournal ? STATE.stockJournalItems.concat(r.items || []) : (r.items || []);
    STATE.stockFilter.offset = STATE.stockJournalItems.length;
    const canEdit = Boolean(r.canAdminEdit);
    main.innerHTML = tabsHtml + `
      <div class="toolbar">
        <input id="sf-q" class="inp" value="${esc(sf.q)}" placeholder="Поиск: СК-, товар, поставщик..." style="width:210px" onkeydown="if(event.key==='Enter')applyStockFilterErp()">
        <select id="sf-br" class="inp"><option value="">Все точки</option>${(r.branches||[]).map(b=>`<option value="${esc(b)}"${b===sf.branch?' selected':''}>${esc(b)}</option>`).join('')}</select>
        <select id="sf-op" class="inp"><option value="">Все операции</option>${(r.opTypes||[]).map(b=>`<option value="${esc(b)}"${b===sf.opType?' selected':''}>${esc(b)}</option>`).join('')}</select>
        <input id="sf-from" class="inp" type="date" value="${esc(sf.dateFrom)}">
        <input id="sf-to" class="inp" type="date" value="${esc(sf.dateTo)}">
        <button class="btn btn-primary" onclick="applyStockFilterErp()">Найти</button>
        <span style="font-size:11.5px;color:var(--muted)">Показано ${STATE.stockJournalItems.length} из ${r.total}</span>
      </div>
      <div class="table-wrap"><table><thead><tr><th>ID</th><th>Дата</th><th>Точка</th><th>Операция</th><th>Товар</th><th>Кол-во</th><th>Цена</th><th>Вал.</th><th>Сумма сом</th><th>Пост./Контр.</th><th>Оплата</th>${canEdit?'<th>Действия</th>':''}</tr></thead><tbody>
      ${STATE.stockJournalItems.map(x=>`<tr style="${x.isStop?'background:#FEF2F2;color:#94A3B8':''}"><td><b>${esc(x.id)}</b></td><td>${esc(x.date)}</td><td>${esc(x.branch)}</td><td>${esc(x.opType)}</td><td style="max-width:240px"><b>${esc(x.product)}</b></td><td><b>${x.qty}</b></td><td>${x.price}</td><td>${esc(x.currency)}</td><td><b>${fmt(x.sumKgs)}</b></td><td>${esc(x.supplier)}</td><td>${esc(x.payStatus)}</td>${canEdit?`<td style="white-space:nowrap">${!x.isStop?`<button class="cbtn" onclick="openStockEditDrawer(${x.row})">✏️</button> <button class="cbtn" style="color:#DC2626" onclick="stornoStockErp(${x.row})">🚫</button>`:'СТОП'}</td>`:''}</tr>`).join('')}
      </tbody></table></div>
      ${r.hasMore?`<div style="text-align:center;margin-top:10px"><button class="btn" onclick="renderStock(document.getElementById('main-content'),true)">Показать ещё 60</button></div>`:''}`;
    return;
  }
  const cat = await rpc('getStockCatalog', STATE.uid);
  const items = cat.items || [];
  STATE.catalogCache = items;
  const br = STATE.stockBranch;
  const filtered = items.filter(it => {
    const q = br === 'mag' ? (it.mag || 0) : br === 'rear' ? (it.rear || 0) : br === 'osh' ? (it.osh || 0) : (it.total || 0);
    return br === 'ALL' ? true : q !== 0;
  });
  main.innerHTML = tabsHtml + `
    <div class="toolbar">
      <button class="chip ${br==='ALL'?'active':''}" onclick="STATE.stockBranch='ALL';localStorage.setItem('ERP_STOCK_BR','ALL');refreshCurrentPage()">🏢 Все точки</button>
      <button class="chip ${br==='rear'?'active':''}" onclick="STATE.stockBranch='rear';localStorage.setItem('ERP_STOCK_BR','rear');refreshCurrentPage()">📦 Склад №1</button>
      <button class="chip ${br==='mag'?'active':''}" onclick="STATE.stockBranch='mag';localStorage.setItem('ERP_STOCK_BR','mag');refreshCurrentPage()">🏪 Магазин №1</button>
      <button class="chip ${br==='osh'?'active':''}" onclick="STATE.stockBranch='osh';localStorage.setItem('ERP_STOCK_BR','osh');refreshCurrentPage()">🏔 Ош Склад №2</button>
    </div>
    <div class="table-wrap"><table><thead><tr><th>Товар</th><th>Маг №1</th><th>Склад №1</th><th>Ош</th><th>Итого</th><th>Мин. цена</th><th>Макс. цена</th><th>Печать</th></tr></thead><tbody>
    ${filtered.slice(0, 300).map(it => `<tr>
      <td><b>${esc(it.name || it.search)}</b></td>
      <td>${it.mag||0}</td><td>${it.rear||0}</td><td>${it.osh||0}</td><td><b>${it.total||0}</b></td>
      <td>${fmt(it.min || it.minPrice || 0)}</td><td>${fmt(it.max || it.maxPrice || 0)}</td>
      <td><button class="cbtn" onclick="printLabel('${esc(it.name || it.search).replace(/'/g,'')}')">🖨 QR</button></td>
    </tr>`).join('')}</tbody></table></div>`;
}
function applyStockFilterErp() {
  STATE.stockFilter.q = document.getElementById('sf-q').value;
  STATE.stockFilter.branch = document.getElementById('sf-br').value;
  STATE.stockFilter.opType = document.getElementById('sf-op').value;
  STATE.stockFilter.dateFrom = document.getElementById('sf-from').value;
  STATE.stockFilter.dateTo = document.getElementById('sf-to').value;
  renderStock(document.getElementById('main-content'), false);
}
function openStockEditDrawer(row) {
  const it = STATE.stockJournalItems.find(x => x.row === row); if (!it) return;
  openDrawer(`<div style="display:flex;justify-content:space-between;margin-bottom:12px"><h2>✏️ Правка ${esc(it.id)} (стр. ${row})</h2><button class="btn" onclick="closeDrawer()">✕</button></div>
    <label style="display:block;margin-bottom:6px">Товар<input id="se-prod" class="inp" style="width:100%" value="${esc(it.product)}"></label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
      <label>Точка<select id="se-br" class="inp" style="width:100%"><option${it.branch==='Бишкек — Склад №1'?' selected':''}>Бишкек — Склад №1</option><option${it.branch==='Бишкек — Магазин №1'?' selected':''}>Бишкек — Магазин №1</option><option${it.branch==='Ош — Склад №2'?' selected':''}>Ош — Склад №2</option></select></label>
      <label>Операция<input id="se-op" class="inp" style="width:100%" value="${esc(it.opType)}"></label>
      <label>Кол-во<input id="se-qty" class="inp" type="number" step="any" style="width:100%" value="${it.qty}"></label>
      <label>Валюта<select id="se-cur" class="inp" style="width:100%"><option value="KGS"${it.currency==='KGS'?' selected':''}>KGS</option><option value="USD"${it.currency==='USD'?' selected':''}>USD</option></select></label>
      <label>Цена<input id="se-price" class="inp" type="number" step="any" style="width:100%" value="${it.price}"></label>
      <label>Курс<input id="se-rate" class="inp" type="number" step="any" style="width:100%" value="${it.rate}"></label>
    </div>
    <label style="display:block;margin-bottom:6px">Поставщик<input id="se-sup" class="inp" style="width:100%" value="${esc(it.supplier)}"></label>
    <label style="display:block;margin-bottom:6px">Статус оплаты<input id="se-pay" class="inp" style="width:100%" value="${esc(it.payStatus)}"></label>
    <label style="display:block;margin-bottom:10px">Причина правки<input id="se-reason" class="inp" style="width:100%"></label>
    <button class="btn btn-primary" style="width:100%" onclick="saveStockEditErp(${row})">💾 Сохранить (формулы K,P защищены)</button>`);
}
async function saveStockEditErp(row) {
  const r = await rpc('adminEditStockEntry', STATE.uid, {
    row, product: document.getElementById('se-prod').value, branch: document.getElementById('se-br').value,
    opType: document.getElementById('se-op').value, qty: document.getElementById('se-qty').value,
    currency: document.getElementById('se-cur').value, price: document.getElementById('se-price').value,
    rate: document.getElementById('se-rate').value, supplier: document.getElementById('se-sup').value,
    payStatus: document.getElementById('se-pay').value, reason: document.getElementById('se-reason').value
  });
  alert(r.message || 'Готово'); if (r.ok) { closeDrawer(); renderStock(document.getElementById('main-content'), false); }
}
async function stornoStockErp(row) {
  const reason = prompt('Укажите причину сторно документа Склада стр. ' + row + ':');
  if (!reason) return;
  const r = await rpc('adminStornoStockEntry', STATE.uid, { row, reason });
  alert(r.message || 'Готово'); if (r.ok) renderStock(document.getElementById('main-content'), false);
}

async function renderInventory(main, forceReload=true) {
  if (forceReload || !STATE.inv.items.length) {
    const r = await rpc('getInventoryCatalogForBranch', STATE.uid, STATE.inv.branch);
    if (!r || !r.ok) { main.innerHTML = `<div class="card">${esc((r&&r.message)||'Ошибка')}</div>`; return; }
    STATE.inv.items = r.items || [];
    STATE.inv.canApprove = Boolean(r.canApprove);
    STATE.inv.draftId = r.draft ? r.draft.invId : '';
    STATE.inv.counts = r.draft ? Object.assign({}, r.draft.countsMap || {}) : {};
    STATE.inv.zeroUncounted = r.draft ? Boolean(r.draft.zeroUncounted) : false;
  }
  const hist = await rpc('getInventoryAuditsList', STATE.uid, 15);
  const inv = STATE.inv;
  let cnt=0, surp=0, shor=0, surpS=0, shorS=0;
  inv.items.forEach(it=>{
    if(inv.counts[it.name]!==undefined){
      cnt++; const d = inv.counts[it.name] - it.bookQty;
      if(d>0){ surp+=d; surpS+=d*it.avgCost; } else if(d<0){ shor+=Math.abs(d); shorS+=Math.abs(d)*it.avgCost; }
    }
  });
  const q = (inv.q || '').toLowerCase();
  const list = inv.items.filter(it=>{
    const has = inv.counts[it.name] !== undefined;
    const diff = has ? (inv.counts[it.name] - it.bookQty) : 0;
    if (q && (it.name+' '+it.code+' '+it.ean).toLowerCase().indexOf(q)===-1) return false;
    if (inv.filter==='nz' && it.bookQty===0 && !has) return false;
    if (inv.filter==='cnt' && !has) return false;
    if (inv.filter==='diff' && (!has || diff===0)) return false;
    return true;
  }).slice(0, 250);

  main.innerHTML = `
    <div class="toolbar"><h2 style="font-size:18px">📋 Инвентаризация (Ревизия точки)</h2>
      <select class="inp" onchange="STATE.inv.branch=this.value;localStorage.setItem('ERP_INV_BR',this.value);renderInventory(document.getElementById('main-content'),true)">
        <option${inv.branch==='Бишкек — Склад №1'?' selected':''}>Бишкек — Склад №1</option>
        <option${inv.branch==='Бишкек — Магазин №1'?' selected':''}>Бишкек — Магазин №1</option>
        <option${inv.branch==='Ош — Склад №2'?' selected':''}>Ош — Склад №2</option>
      </select>
      <input class="inp" value="${esc(inv.q)}" placeholder="Поиск / код / EAN..." oninput="STATE.inv.q=this.value" onkeydown="if(event.key==='Enter')renderInventory(document.getElementById('main-content'),false)">
      <button class="chip ${inv.filter==='nz'?'active':''}" onclick="STATE.inv.filter='nz';renderInventory(document.getElementById('main-content'),false)">Остаток ≠ 0</button>
      <button class="chip ${inv.filter==='all'?'active':''}" onclick="STATE.inv.filter='all';renderInventory(document.getElementById('main-content'),false)">Все</button>
      <button class="chip ${inv.filter==='cnt'?'active':''}" onclick="STATE.inv.filter='cnt';renderInventory(document.getElementById('main-content'),false)">Введённые</button>
      <button class="chip ${inv.filter==='diff'?'active':''}" onclick="STATE.inv.filter='diff';renderInventory(document.getElementById('main-content'),false)">Расхождения</button>
    </div>
    <div class="card" style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between">
      <div>${inv.draftId?`<b>Черновик ${esc(inv.draftId)}</b> • `:''}Введено: <b>${cnt}</b> • Излишки: <b style="color:var(--green)">+${surp} шт (${fmt(Math.round(surpS))} с)</b> • Недостачи: <b style="color:var(--red)">−${shor} шт (${fmt(Math.round(shorS))} с)</b></div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <label style="font-size:12px;font-weight:700"><input type="checkbox" ${inv.zeroUncounted?'checked':''} onchange="STATE.inv.zeroUncounted=this.checked"> Обнулить ненайденные позиции точки</label>
        <button class="btn" onclick="saveInvDraftErp()">💾 Черновик</button>
        <button class="btn" onclick="downloadInvCsvErp()">📥 CSV для МойСклад</button>
        ${inv.canApprove?`<button class="btn btn-green" onclick="approveInvErp()">✅ Утвердить ревизию (ИНВ)</button>`:''}
      </div>
    </div>
    <div class="table-wrap" style="max-height:52vh"><table><thead><tr><th>Товар</th><th>Код</th><th>Учёт</th><th>Факт</th><th>Разница (шт)</th><th>Разница (сом)</th></tr></thead><tbody>
      ${list.map(it=>{
        const fv = inv.counts[it.name]!==undefined ? inv.counts[it.name] : '';
        const diff = fv!=='' ? (Number(fv)-it.bookQty) : null;
        const nmE = esc(it.name).replace(/'/g,"\\'");
        return `<tr><td><b>${esc(it.name)}</b></td><td>${esc(it.code)}</td><td><b>${it.bookQty}</b></td>
          <td><input class="inp" type="number" min="0" step="1" style="width:82px;text-align:center;font-weight:800" value="${fv}" onchange="if(this.value===''){delete STATE.inv.counts['${nmE}'];}else{STATE.inv.counts['${nmE}']=+this.value;}renderInventory(document.getElementById('main-content'),false)"></td>
          <td style="font-weight:800;color:${diff>0?'var(--green)':diff<0?'var(--red)':'var(--muted)'}">${diff===null?'—':(diff>0?'+':'')+diff}</td>
          <td style="font-weight:700;color:${diff>0?'var(--green)':diff<0?'var(--red)':'var(--muted)'}">${diff===null?'—':fmt(Math.round(diff*it.avgCost))}</td></tr>`;
      }).join('')}
    </tbody></table></div>
    <div class="card" style="margin-top:12px"><h3 style="margin-bottom:6px">История инвентаризаций</h3>
      <div class="table-wrap" style="max-height:24vh"><table><thead><tr><th>ID</th><th>Дата</th><th>Точка</th><th>Статус</th><th>Автор</th><th>Поз.</th><th>Излишки</th><th>Недостачи</th></tr></thead><tbody>
      ${(hist.items||[]).map(x=>`<tr><td><b>${esc(x.invId)}</b></td><td>${esc(x.date)}</td><td>${esc(x.branch)}</td><td>${statusPill(x.status)}</td><td>${esc(x.author)}</td><td>${x.countedItems}</td><td style="color:var(--green)">+${x.surplusQty} (${fmt(x.surplusSom)} с)</td><td style="color:var(--red)">−${x.shortageQty} (${fmt(x.shortageSom)} с)</td></tr>`).join('')}
      </tbody></table></div></div>`;
}
async function saveInvDraftErp() {
  const counts = Object.keys(STATE.inv.counts).map(k=>({ product: k, factQty: STATE.inv.counts[k] }));
  const r = await rpc('saveInventoryDraft', STATE.uid, { invId: STATE.inv.draftId, branch: STATE.inv.branch, zeroUncounted: STATE.inv.zeroUncounted, counts, comment: 'Ревизия через Web ERP' });
  alert(r.message || 'Готово'); if (r.ok) { STATE.inv.draftId = r.invId; renderInventory(document.getElementById('main-content'), false); }
}
async function approveInvErp() {
  if (!confirm('УТВЕРДИТЬ инвентаризацию по «'+STATE.inv.branch+'»?\nКорректировки запишутся в База_Склад (Аласа_бересе и Касса НЕ искажаются).')) return;
  const counts = Object.keys(STATE.inv.counts).map(k=>({ product: k, factQty: STATE.inv.counts[k] }));
  const r = await rpc('approveInventoryAudit', STATE.uid, { clientReqId: reqId('inv'), draftId: STATE.inv.draftId, branch: STATE.inv.branch, zeroUncounted: STATE.inv.zeroUncounted, counts, comment: 'Ревизия через Web ERP' });
  alert(r.message || 'Готово');
  if (r.ok) { STATE.inv.lastCsvRows = r.csvRows || null; renderInventory(document.getElementById('main-content'), true); }
}
function downloadInvCsvErp() {
  const rows = STATE.inv.lastCsvRows || STATE.inv.items
    .filter(it=>STATE.inv.counts[it.name]!==undefined || (STATE.inv.zeroUncounted && it.bookQty!==0))
    .map(it=>{ const fq = STATE.inv.counts[it.name]!==undefined ? STATE.inv.counts[it.name] : 0; return [it.code||'', it.name, fq, it.bookQty, fq - it.bookQty, it.avgCost]; });
  exportCsv('inventarizaciya_'+STATE.inv.branch.replace(/[^а-яa-z0-9]+/gi,'_')+'.csv', ['Код','Наименование','Фактический остаток','Учётный остаток','Разница','Себестоимость'], rows);
}

function openNewSkuDrawer() {
  openDrawer(`<div style="display:flex;justify-content:space-between;margin-bottom:12px"><h2>➕ Создание товара</h2><button class="btn" onclick="closeDrawer()">✕</button></div>
    <input id="d-name" class="inp" style="width:100%;margin-bottom:8px" placeholder="* Наименование товара">
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
      <input id="d-art" class="inp" placeholder="Артикул"><input id="d-brand" class="inp" placeholder="Марка / Бренд">
      <input id="d-buy" class="inp" type="number" placeholder="Закупочная цена (сом)"><input id="d-min" class="inp" type="number" placeholder="Мин. цена (сом)">
      <input id="d-sale" class="inp" type="number" placeholder="Цена продажи (сом)"><input id="d-minstk" class="inp" type="number" value="2" placeholder="Мин. остаток">
    </div>
    <input id="d-cat" class="inp" style="width:100%;margin-bottom:8px" placeholder="Категория">
    <input id="d-sup" class="inp" style="width:100%;margin-bottom:8px" placeholder="Поставщик">
    <input id="d-ean" class="inp" style="width:100%;margin-bottom:12px" placeholder="Штрихкод EAN-13 (пусто = автогенерация)">
    <button class="btn btn-green" style="width:100%" onclick="saveNewSkuErp()">✅ Создать в Каталоге + Остатках + Справочнике</button>`);
}
async function saveNewSkuErp() {
  const r = await rpc('createProductSku', STATE.uid, {
    clientReqId: reqId('sku'), name: document.getElementById('d-name').value, article: document.getElementById('d-art').value,
    brand: document.getElementById('d-brand').value, buyPrice: +document.getElementById('d-buy').value || 0,
    minPrice: +document.getElementById('d-min').value || 0, salePrice: +document.getElementById('d-sale').value || 0,
    minStock: +document.getElementById('d-minstk').value || 2, category: document.getElementById('d-cat').value,
    supplier: document.getElementById('d-sup').value, barcode: document.getElementById('d-ean').value
  });
  alert(r.message); if (r.ok) { STATE.catalogCache = null; closeDrawer(); refreshCurrentPage(); }
}

function openBatchReceiptDrawer() {
  STATE.receiptItems = [{ product: '', qty: 1, price: 0, salePrice: 0 }];
  renderReceiptDrawer();
}
function renderReceiptDrawer() {
  openDrawer(`<div style="display:flex;justify-content:space-between;margin-bottom:10px"><h2>📥 Приёмка от поставщика</h2><button class="btn" onclick="closeDrawer()">✕</button></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
      <select id="rc-br"><option>Бишкек — Склад №1</option><option>Бишкек — Магазин №1</option><option>Ош — Склад №2</option></select>
      <select id="rc-cur"><option value="KGS">KGS (Сомы — по умолчанию)</option><option value="USD">USD (Доллары)</option></select>
      <input id="rc-sup" class="inp" placeholder="* Поставщик">
      <input id="rc-date" class="inp" type="date" title="Можно задним числом">
    </div>
    <div id="rc-rows">${STATE.receiptItems.map((it, i) => `<div style="display:grid;grid-template-columns:2fr 60px 90px 90px;gap:4px;margin-bottom:5px">
      <input class="inp" value="${esc(it.product)}" onchange="STATE.receiptItems[${i}].product=this.value" placeholder="Товар / штрихкод">
      <input class="inp" type="number" value="${it.qty}" onchange="STATE.receiptItems[${i}].qty=+this.value" placeholder="Кол">
      <input class="inp" type="number" value="${it.price}" onchange="STATE.receiptItems[${i}].price=+this.value" placeholder="Закуп">
      <input class="inp" type="number" value="${it.salePrice}" onchange="STATE.receiptItems[${i}].salePrice=+this.value" placeholder="Прод.">
    </div>`).join('')}</div>
    <div style="display:flex;gap:6px;margin-bottom:10px">
      <button class="btn" style="flex:1" onclick="STATE.receiptItems.push({product:'',qty:1,price:0,salePrice:0});renderReceiptDrawer()">➕ Добавить позицию</button>
      <button class="btn btn-green" onclick="openNewSkuDrawer()">➕ Новый товар</button>
    </div>
    <input id="rc-comm" class="inp" style="width:100%;margin-bottom:10px" placeholder="Комментарий">
    <button class="btn btn-primary" style="width:100%" onclick="submitBatchReceipt()">✅ Провести приёмку</button>`);
}
async function submitBatchReceipt() {
  const r = await rpc('saveBatchSupplyReceipt', STATE.uid, {
    clientReqId: reqId('rcpt'),
    branch: document.getElementById('rc-br').value, currency: document.getElementById('rc-cur').value,
    supplier: document.getElementById('rc-sup').value, docDateIso: document.getElementById('rc-date').value,
    comment: document.getElementById('rc-comm').value, items: STATE.receiptItems
  });
  alert(r.message); if (r.ok) { closeDrawer(); refreshCurrentPage(); }
}

function printLabel(name) {
  const url = 'https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=' + encodeURIComponent(name);
  openDrawer(`<div style="text-align:center;border:2px dashed #334155;padding:24px;border-radius:10px">
    <h3>${esc(name)}</h3><img src="${url}" style="width:180px;height:180px;margin:12px 0">
    <div class="no-print"><button class="btn btn-primary" onclick="window.print()">🖨 Печать</button> <button class="btn" onclick="closeDrawer()">Закрыть</button></div>
  </div>`);
}

async function renderPurchase(main) {
  const r = await rpc('getPurchaseRequests', STATE.uid, {});
  main.innerHTML = `<div class="toolbar"><h2 style="font-size:18px">🛒 Заявки на закуп</h2></div>
    <div class="table-wrap"><table><thead><tr><th>ID</th><th>Дата</th><th>Тип</th><th>Позиция</th><th>Кол-во</th><th>Регион</th><th>Срочность</th><th>Ответственный (ранг)</th><th>Статус</th><th>Действия</th></tr></thead><tbody>
    ${(r.items||[]).map(x=>`<tr style="${x.overdue?'background:#FEF2F2':''}"><td><b>${esc(x.id)}</b></td><td>${esc(x.date)}</td><td>${esc(x.type)}</td><td>${esc(x.item)}</td><td><b>${x.qty}</b></td><td>${esc(x.region)}</td><td>${esc(x.urgency)}</td><td>${esc(x.responsible)} (${x.rank})</td><td>${statusPill(x.status)}</td>
    <td><button class="cbtn" onclick="rpc('updatePurchaseRequestStatus',STATE.uid,{reqId:'${x.id}',status:'Взята в работу'}).then(()=>refreshCurrentPage())">В работу</button> <button class="cbtn" onclick="rpc('updatePurchaseRequestStatus',STATE.uid,{reqId:'${x.id}',status:'Заказано'}).then(()=>refreshCurrentPage())">Заказано</button> <button class="cbtn" onclick="rpc('updatePurchaseRequestStatus',STATE.uid,{reqId:'${x.id}',status:'Закрыта'}).then(()=>refreshCurrentPage())">Закрыть</button></td></tr>`).join('')}</tbody></table></div>`;
}

async function renderOldDebts(main) {
  const r = await rpc('getErpRegistryData', STATE.uid, 'old_debts', { onlyOpen: true, limit: 150 });
  main.innerHTML = `<div class="toolbar"><h2 style="font-size:18px">📜 Дебиторская задолженность (КРЗ-*)</h2></div>
    <div class="table-wrap"><table><thead><tr><th>№</th><th>Контрагент</th><th>Категория</th><th>Точка</th><th>Сумма</th><th>Оплачено</th><th>Остаток</th><th>Ответственный</th></tr></thead><tbody>
    ${(r.rows||[]).map(d=>`<tr><td>${d.num}</td><td><b>${esc(d.name)}</b></td><td>${esc(d.category)}</td><td>${esc(d.branch)}</td><td>${fmt(d.sum)}</td><td>${fmt(d.paid)}</td><td style="color:var(--red);font-weight:800">${fmt(d.remaining)}</td><td>${esc(d.responsible)}</td></tr>`).join('')}</tbody></table></div>`;
}

async function renderSuppliers(main) {
  const r = await rpc('getErpRegistryData', STATE.uid, 'suppliers', {});
  if (!r.ok) { main.innerHTML = `<div class="card">${esc(r.message)}</div>`; return; }
  window._lastAlasaRows = (r.rows || []).map(x => [x.supplier,x.initUsd,x.initKgs,x.inUsd,x.inKgs,x.accrued,x.paid,x.debtKgs,x.status]);
  main.innerHTML = `<div class="toolbar"><h2 style="font-size:18px">📒 Кредиторская задолженность («Аласа бересе»)</h2>
    <button class="btn" onclick="exportCsv('alasa.csv',['Поставщик','Нач $','Нач сом','Приход $','Приход сом','Начислено','Оплачено','Долг сом','Статус'],window._lastAlasaRows)">⬇️ CSV</button></div>
    <div class="table-wrap"><table><thead><tr><th>Поставщик</th><th>Нач $</th><th>Нач сом</th><th>Приход $</th><th>Приход сом</th><th>Начислено</th><th>Оплачено</th><th>Долг сом</th><th>Статус</th><th>Посл. поставка</th></tr></thead><tbody>
    ${(r.rows||[]).map(x=>`<tr><td><b>${esc(x.supplier)}</b></td><td>${x.initUsd}</td><td>${fmt(x.initKgs)}</td><td>${x.inUsd}</td><td>${fmt(x.inKgs)}</td><td>${fmt(x.accrued)}</td><td>${fmt(x.paid)}</td><td style="font-weight:800;color:${x.debtKgs>0?'var(--red)':'var(--green)'}">${fmt(x.debtKgs)}</td><td>${esc(x.status)}</td><td>${esc(x.lastSupply)}</td></tr>`).join('')}</tbody></table></div>`;
}

async function renderTabel(main) {
  const r = await rpc('getTabelToday', STATE.uid, '', 'ALL');
  const ents = r.entriesToday || [];
  main.innerHTML = `<div class="toolbar"><h2 style="font-size:18px">⏰ Табель учёта рабочего времени (${esc(r.dateDisplay || '')})</h2></div>
    <div class="table-wrap"><table><thead><tr><th>ФИО</th><th>Точка</th><th>Время</th><th>Статус</th><th>Штраф</th><th>Комментарий</th></tr></thead><tbody>
    ${ents.map(e=>`<tr><td><b>${esc(e.fio)}</b></td><td>${esc(e.branch)}</td><td>${esc(e.time)}</td><td>${esc(e.status)}</td><td style="color:${e.fine>0?'var(--red)':'var(--green)'}">${fmt(e.fine)}</td><td>${esc(e.comment)}</td></tr>`).join('')}</tbody></table></div>`;
}

async function renderSalary(main, fio='') {
  const r = await rpc('getMySalarySummary', STATE.uid, '', fio);
  const s = r.summary || {};
  const sel = (r.selectableEmployees||[]).length>1 ? `<select class="inp" onchange="renderSalary(document.getElementById('main-content'),this.value)">${r.selectableEmployees.map(f=>`<option${f===s.fio?' selected':''}>${esc(f)}</option>`).join('')}</select>` : '';
  main.innerHTML = `<div class="toolbar"><h2 style="font-size:18px">💵 Заработная плата (${esc(r.month)})</h2>${sel}</div>
    <div class="kpi-grid">
      <div class="kpi"><div class="lbl">Начислено</div><div class="val" style="color:var(--green)">${fmt(s.accrued)} сом</div></div>
      <div class="kpi"><div class="lbl">К выплате (всего)</div><div class="val" style="color:var(--blue)">${fmt(s.toPayTotal)} сом</div></div>
      <div class="kpi"><div class="lbl">Оплаченные продажи</div><div class="val">${fmt(s.paidSales)} сом</div></div>
      <div class="kpi"><div class="lbl">Удержано (Аванс + Штрафы)</div><div class="val" style="color:var(--red)">${fmt(s.withheld)} сом</div></div>
    </div>
    <div class="card">Оклад: <b>${fmt(s.salary)}</b> • Ставка: <b>${(s.ratePct*100).toFixed(0)}%</b> • % продаж: <b>${fmt(s.commission)}</b> • Бонус: <b>${fmt(s.bonus)}</b> • Штрафы: <b>${fmt(s.fines)}</b> • Долг до 01.12: <b>${fmt(s.preDecDebt)}</b></div>`;
}

async function renderAudit(main) {
  const r = await rpc('getErpRegistryData', STATE.uid, 'audit', { limit: 60 });
  const isSupAdm = Boolean(STATE.perms && STATE.perms.isSuperAdmin);
  const isAcc = Boolean(STATE.perms && STATE.perms.isAccountant);
  main.innerHTML = `<div class="toolbar"><h2 style="font-size:18px">⚙️ Администрирование и аудит</h2>
    <button class="btn btn-primary" onclick="runAudit4BooksUi()">🔍 Проверить 4 таблицы</button>
    ${(isSupAdm || isAcc) ? `<button class="btn" onclick="openMonthCloseDrawer()">🔒 Закрытие месяца</button>` : ''}
    ${isSupAdm ? `<button class="btn" onclick="diagnoseLoginPromptUi()">🩺 Диагностика входа OTP</button>
    <button class="btn" onclick="rpc('broadcastPhoneRequest',STATE.uid,{onlyMissing:true}).then(x=>alert('Отправлено: '+x.sent+'/'+x.total))">📱 Запросить телефоны в TG</button>
    <button class="btn" onclick="rpc('sendTabel10amSummary',STATE.uid,{dryRun:true}).then(x=>alert('Получателей: '+(x.recipients||[]).length))">⏰ Тест сводки 10:00</button>` : '<span class="badge" style="background:#FEF9C3">Режим просмотра</span>'}
  </div>
  ${r.ok ? `
  <div class="card"><h3 style="margin-bottom:8px">Журнал событий системы (последние 60)</h3>
    <div class="table-wrap" style="max-height:38vh"><table><thead><tr><th>ID</th><th>Время</th><th>Тип</th><th>Объект</th><th>Событие</th><th>Было</th><th>Стало</th><th>Автор</th></tr></thead><tbody>
    ${(r.eventLog||[]).map(row=>`<tr>${row.slice(0,8).map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  </div>
  <div class="card"><h3 style="margin-bottom:8px">Журнал ручных правок таблиц (Журнал_Аудит)</h3>
    <div class="table-wrap" style="max-height:38vh"><table><thead><tr><th>Время</th><th>Лист</th><th>Ячейка</th><th>Стр.</th><th>Объект</th><th>Кол.</th><th>Было</th><th>Стало</th><th>Кто</th><th>Тип</th></tr></thead><tbody>
    ${(r.auditLog||[]).map(row=>`<tr>${row.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  </div>` : `<div class="card">${esc(r.message || 'Журнал доступен руководству')}</div>`}`;
}

async function runAudit4BooksUi() {
  const [fRes, cRes] = await Promise.all([rpc('runFormulaAudit', STATE.uid), rpc('auditCrossBookConsistency', STATE.uid)]);
  alert(`Формулы (4 книги): ошибок = ${fRes.totalErrors ?? '?'}\nСверка показателей: проверено ${cRes.checkedMetrics ?? '?'}, расхождений = ${cRes.mismatchCount ?? '?'}`);
}

async function diagnoseLoginPromptUi() {
  const id = prompt('Введите Telegram ID или телефон для диагностики входа OTP:', '607834503');
  if (!id) return;
  const r = await rpc('diagnoseWebLoginV53', STATE.uid, id);
  if (!r.ok) { alert(r.message); return; }
  openDrawer(`
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
      <h2>🩺 Диагностика входа (${esc(id)})</h2><button class="btn" onclick="closeDrawer()">✕</button>
    </div>
    <div class="card">${r.found
      ? `✅ Найден: <b>${esc(r.employee.fio)}</b> (${esc(r.employee.role)})<br>Telegram ID: <b>${esc(r.employee.telegramId)}</b><br>Телефоны: <b>${esc((r.employee.parsedPhones||[]).join(', ') || 'нет')}</b>`
      : '❌ Сотрудник не найден среди активных.'}</div>
    <div class="card">Блокировка смены с: <b>${esc(r.shiftLockStart)}</b> • OTP исключён из блокировки: <b>${r.otpExemptFromShiftLock ? '✅ ДА' : '❌ НЕТ'}</b><br>
      Активный OTP-код: ${r.cacheState?.otpCodeActive ? '⏳ да' : 'нет'} • Rate-limit (45с): ${r.cacheState?.rateLimitActive ? '⏳ да' : 'нет'}</div>
    <div class="card"><b>Последние входы:</b><br>${(r.recentLogins||[]).map(x=>`• ${esc(x.time)} — ${esc(x.event)} (${esc(x.actor)})`).join('<br>') || 'Нет записей'}</div>
  `);
}
