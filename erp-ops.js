/**
 * Элтой Строй ERP v5.3.A2 — Отделы: Логистика/Выкупы, Магазин (офлайн-касса),
 * Сервисный центр, Документы B2B, Отчёты ОП и Заявки на закуп.
 */

// 1. ЛОГИСТИКА И ВЫКУПЫ
async function renderLogistics(main) {
  const r = await rpc('getLogisticsData', STATE.uid);
  if (!r || !r.ok) { main.innerHTML = `<div class="card">${esc((r&&r.message)||'Нет доступа')}</div>`; return; }
  const toShip = r.toShip || [];
  const active = r.activeShipments || [];
  const codTotal = active.reduce((s, x) => s + (Number(x.debt) || 0), 0);
  main.innerHTML = `
    <div class="toolbar"><h2 style="font-size:18px">🚚 Логистика и контроль выкупов</h2></div>
    <div class="kpi-grid">
      <div class="kpi"><div class="lbl">К отгрузке</div><div class="val" style="color:var(--orange)">${toShip.length}</div></div>
      <div class="kpi"><div class="lbl">Активные рейсы</div><div class="val" style="color:var(--blue)">${active.length}</div></div>
      <div class="kpi"><div class="lbl">Выкуп в пути / на руках (COD)</div><div class="val" style="color:var(--red)">${fmt(codTotal)} сом</div></div>
    </div>
    <div class="card"><h3 style="margin-bottom:8px">📦 Очередь заказов к отгрузке (${toShip.length})</h3>
      <div class="table-wrap" style="max-height:34vh"><table><thead><tr><th>Заказ</th><th>Клиент / Адрес</th><th>Товар</th><th>Сумма</th><th>Долг</th><th>Действие</th></tr></thead><tbody>
        ${toShip.map(o => `<tr><td><b>${esc(o.orderId || o.id)}</b></td><td><b>${esc(o.client)}</b><br><span style="font-size:11px;color:var(--muted)">${esc(o.address || o.region || '')}</span></td><td>${esc(o.product)}</td><td>${fmt(o.amount || o.sum)}</td><td style="color:${(o.debt||0)>0?'var(--red)':'var(--green)'};font-weight:700">${fmt(o.debt||0)}</td>
          <td><button class="btn btn-primary" style="padding:4px 8px;font-size:11.5px" onclick="openOrderShipDrawer({id:'${esc(o.orderId||o.id)}',client:'${esc(o.client||'').replace(/'/g,"")}',address:'${esc(o.address||'').replace(/'/g,"")}',debt:${Number(o.debt)||0}})">🚚 Отгрузить</button></td></tr>`).join('') || '<tr><td colspan="6">Все заказы отгружены ✅</td></tr>'}
      </tbody></table></div>
    </div>
    <div class="card"><h3 style="margin-bottom:8px">🛣 Активные рейсы и выкупы (${active.length})</h3>
      <div class="table-wrap" style="max-height:42vh"><table><thead><tr><th>Заказ</th><th>Перевозчик</th><th>Клиент / Адрес</th><th>Статус</th><th>Выкуп / Долг</th><th>Действия</th></tr></thead><tbody>
        ${active.map(s => `<tr><td><b>${esc(s.orderId)}</b></td><td>${esc(s.service || s.driver)}</td><td><b>${esc(s.client)}</b><br><span style="font-size:11px">${esc(s.address || '')}</span></td><td>${statusPill(s.status)}</td><td style="font-weight:800;color:${(s.debt||0)>0?'var(--red)':'var(--green)'}">${fmt(s.debt||0)}</td>
          <td style="white-space:nowrap">
            <button class="cbtn" style="color:#0D8A56" onclick="deliverFromLogUi('${esc(s.orderId)}')">✅ Доставлен</button>
            <button class="cbtn" style="color:#DC2626" onclick="returnFromLogUi('${esc(s.orderId)}')">↩️ Возврат</button>
          </td></tr>`).join('') || '<tr><td colspan="6">Активных рейсов нет</td></tr>'}
      </tbody></table></div>
    </div>`;
}
async function deliverFromLogUi(oid) {
  const r = await rpc('saveDeliveryStatusFromOrderCard', STATE.uid, { orderId: oid, status: 'Доставлен', comment: 'Отмечено через Web ERP' });
  alert(r.message || 'Готово'); if (r.ok) refreshCurrentPage();
}
async function returnFromLogUi(oid) {
  const reason = prompt('Укажите причину возврата заказа ' + oid + ':'); if (!reason) return;
  const r = await rpc('acceptOrderReturnInLogistics', STATE.uid, { orderId: oid, reason, returnToStock: confirm('Товар исправен — оприходовать обратно на склад?') });
  alert(r.message || 'Готово'); if (r.ok) refreshCurrentPage();
}

// 2. МАГАЗИН (БЫСТРАЯ ОФЛАЙН-ПРОДАЖА)
async function renderShop(main) {
  const r = await rpc('getShopDashboard', STATE.uid, '');
  if (!r || !r.ok) { main.innerHTML = `<div class="card">${esc((r&&r.message)||'Нет доступа')}</div>`; return; }
  const k = r.kpi || r.stats || {};
  main.innerHTML = `
    <div class="toolbar"><h2 style="font-size:18px">🏪 Магазин (офлайн-касса)</h2>
      <button class="btn btn-green" onclick="openShopSaleDrawer()">➕ Быстрая продажа</button>
      <button class="btn" onclick="openZReportDrawer()">🧾 Z-отчёт</button>
    </div>
    <div class="kpi-grid">
      <div class="kpi"><div class="lbl">Выручка сегодня</div><div class="val" style="color:var(--green)">${fmt(k.todaySales || r.todaySales || 0)} сом</div></div>
      <div class="kpi"><div class="lbl">Чеков / заказов сегодня</div><div class="val">${k.todayOrders || r.todayOrders || 0}</div></div>
      <div class="kpi"><div class="lbl">В кассе точки</div><div class="val" style="color:var(--blue)">${fmt(k.cashBalance || r.cashBalance || 0)} сом</div></div>
    </div>
    <div class="card"><b>Продавец-консультант ≠ Кассир:</b> при оформлении офлайн-продажи укажите, кто продал товар — деньги лягут в вашу кассу, а % начислится нужному консультанту в <code>Расчет_ЗП_Текущий</code>.</div>`;
}
async function openShopSaleDrawer() {
  const cat = await ensureCatalogCache();
  const wallets = (STATE.dicts && STATE.dicts.wallets) || ['Наличка Магазин №1', 'Наличка Бишкек', 'Наличка Ош'];
  const opts = cat.slice(0, 1200).map(x => `<option value="${esc(x.name || x.search)}">`).join('');
  openDrawer(`
    <div style="display:flex;justify-content:space-between;margin-bottom:10px"><h2>🏪 Быстрая офлайн-продажа</h2><button class="btn" onclick="closeDrawer()">✕</button></div>
    <datalist id="shop-dl">${opts}</datalist>
    <label style="display:block;margin-bottom:6px;font-weight:700">Товар *<input id="shs-prod" class="inp" list="shop-dl" style="width:100%" onchange="const f=(STATE.catalogCache||[]).find(x=>(x.name||x.search)===this.value);if(f)document.getElementById('shs-price').value=f.max||f.min||0;"></label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:6px">
      <label style="font-weight:700">Кол-во<input id="shs-qty" class="inp" type="number" min="1" value="1" style="width:100%"></label>
      <label style="font-weight:700">Цена за шт<input id="shs-price" class="inp" type="number" min="0" value="0" style="width:100%"></label>
    </div>
    <label style="display:block;margin-bottom:6px;font-weight:700">Кошелёк<select id="shs-wal" class="inp" style="width:100%">${wallets.map(w=>`<option>${esc(w)}</option>`).join('')}</select></label>
    <label style="display:block;margin-bottom:6px;font-weight:700">Кто продал (консультант)<input id="shs-cons" class="inp" style="width:100%" value="${esc(STATE.user.fio)}"></label>
    <label style="display:block;margin-bottom:10px">Покупатель (необяз.)<input id="shs-cli" class="inp" style="width:100%" value="Покупатель магазина"></label>
    <button class="btn btn-green" style="width:100%;padding:10px" onclick="submitShopSaleUi()">✅ Провести продажу</button>
  `);
}
async function submitShopSaleUi() {
  const qty = Number(document.getElementById('shs-qty').value) || 1;
  const price = Number(document.getElementById('shs-price').value) || 0;
  const r = await rpc('createShopOfflineSale', STATE.uid, {
    clientReqId: reqId('shop'),
    branch: STATE.user.branch && !/все/i.test(STATE.user.branch) ? STATE.user.branch : 'Бишкек — Магазин №1',
    items: [{ product: document.getElementById('shs-prod').value.trim(), qty, price }],
    wallet: document.getElementById('shs-wal').value,
    consultantFio: document.getElementById('shs-cons').value.trim(),
    clientName: document.getElementById('shs-cli').value.trim(),
    payType: 'Наличные',
    inputMethod: 'Web ERP'
  });
  alert(r.message || 'Готово'); if (r.ok) { window._stockOvCache = null; closeDrawer(); refreshCurrentPage(); }
}

// 3. СЕРВИСНЫЙ ЦЕНТР
async function renderService(main) {
  const r = await rpc('getServiceTickets', STATE.uid);
  if (!r || !r.ok) { main.innerHTML = `<div class="card">${esc((r&&r.message)||'Нет доступа')}</div>`; return; }
  const items = r.tickets || r.items || [];
  main.innerHTML = `
    <div class="toolbar"><h2 style="font-size:18px">🔧 Сервисный центр</h2><button class="btn btn-primary" onclick="openNewServiceDrawer()">➕ Новая заявка</button></div>
    <div class="table-wrap"><table><thead><tr><th>ID</th><th>Клиент / Тел</th><th>Инструмент и проблема</th><th>Мастер</th><th>Итого</th><th>Оплачено</th><th>Статус</th><th>Обновить</th></tr></thead><tbody>
      ${items.map(t => `<tr><td><b>${esc(t.serviceId || t.id)}</b></td><td><b>${esc(t.client)}</b><br>${contactHtml(t.phone)}</td><td>${esc(t.issue)}</td><td>${esc(t.master)}</td><td>${fmt(t.total || ((t.partsCost||0)+(t.workCost||0)))}</td><td>${fmt(t.paid||0)}</td><td>${statusPill(t.status)}</td>
        <td><select class="inp" style="padding:3px;font-size:11px" onchange="updateServiceStUi(${t.row},'${esc(t.serviceId||t.id)}',this.value)"><option value="">Статус...</option><option>Принят</option><option>В ремонте</option><option>Ждёт запчасть</option><option>Готов</option><option>Выдан</option></select></td></tr>`).join('') || '<tr><td colspan="8">Заявок нет</td></tr>'}
    </tbody></table></div>`;
}
function openNewServiceDrawer() {
  openDrawer(`<div style="display:flex;justify-content:space-between;margin-bottom:10px"><h2>➕ Новая заявка сервиса</h2><button class="btn" onclick="closeDrawer()">✕</button></div>
    <label style="display:block;margin-bottom:6px;font-weight:700">Клиент *<input id="sv-cli" class="inp" style="width:100%"></label>
    <label style="display:block;margin-bottom:6px;font-weight:700">Телефон *<input id="sv-ph" class="inp" style="width:100%"></label>
    <label style="display:block;margin-bottom:6px;font-weight:700">Инструмент и неисправность *<textarea id="sv-iss" class="inp" style="width:100%;height:60px"></textarea></label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px">
      <label>Тип<select id="sv-type" class="inp" style="width:100%"><option>Платный ремонт</option><option>Гарантия</option><option>Диагностика</option></select></label>
      <label>Стоимость работы<input id="sv-work" class="inp" type="number" value="0" style="width:100%"></label>
    </div>
    <button class="btn btn-primary" style="width:100%" onclick="submitNewServiceUi()">✅ Создать заявку</button>`);
}
async function submitNewServiceUi() {
  const r = await rpc('createServiceTicket', STATE.uid, {
    client: document.getElementById('sv-cli').value.trim(), phone: document.getElementById('sv-ph').value.trim(),
    issue: document.getElementById('sv-iss').value.trim(), repairType: document.getElementById('sv-type').value,
    workCost: Number(document.getElementById('sv-work').value) || 0
  });
  alert(r.message || 'Готово'); if (r.ok) { closeDrawer(); refreshCurrentPage(); }
}
async function updateServiceStUi(row, sid, st) {
  if (!st) return;
  const r = await rpc('updateServiceTicket', STATE.uid, { row, serviceId: sid, status: st });
  alert(r.message || 'Готово'); if (r.ok) refreshCurrentPage();
}

// 4. ДОКУМЕНТЫ B2B (СЧЁТ, НАКЛАДНАЯ, ДОГОВОР)
async function renderB2B(main) {
  const r = await rpc('getB2BDocsInitData', STATE.uid);
  if (!r || !r.ok) { main.innerHTML = `<div class="card">${esc((r&&r.message)||'Нет доступа')}</div>`; return; }
  const docs = r.recentDocs || r.docs || [];
  main.innerHTML = `
    <div class="toolbar"><h2 style="font-size:18px">📄 Документы B2B (Счёт / Накладная / Договор)</h2>
      <button class="btn" onclick="openB2BCounterpartyDrawer()">➕ Юрлицо</button>
      <button class="btn btn-primary" onclick="openB2BDocDrawer()">➕ Новый документ</button>
    </div>
    <div class="table-wrap"><table><thead><tr><th>ID</th><th>Дата</th><th>Тип</th><th>Контрагент</th><th>Сумма</th><th>Налог ЕНД</th><th>Статус</th></tr></thead><tbody>
      ${docs.map(d => `<tr><td><b>${esc(d.docId || d.id)}</b></td><td>${esc(d.date)}</td><td>${esc(d.docType || d.type)}</td><td>${esc(d.counterparty)}</td><td><b>${fmt(d.amount || d.sum)}</b></td><td>${fmt(d.tax || 0)}</td><td>${statusPill(d.status || 'Готов')}</td></tr>`).join('') || '<tr><td colspan="7">Документов пока нет</td></tr>'}
    </tbody></table></div>`;
}
function openB2BCounterpartyDrawer() {
  openDrawer(`<div style="display:flex;justify-content:space-between;margin-bottom:10px"><h2>➕ Новое юрлицо (B2B)</h2><button class="btn" onclick="closeDrawer()">✕</button></div>
    <input id="bc-name" class="inp" style="width:100%;margin-bottom:6px" placeholder="* Наименование (ОсОО / ИП)">
    <input id="bc-inn" class="inp" style="width:100%;margin-bottom:6px" placeholder="* ИНН (14 цифр)">
    <input id="bc-addr" class="inp" style="width:100%;margin-bottom:6px" placeholder="Юридический адрес">
    <input id="bc-bank" class="inp" style="width:100%;margin-bottom:10px" placeholder="Банк / р/с">
    <button class="btn btn-primary" style="width:100%" onclick="rpc('saveB2BCounterparty',STATE.uid,{name:document.getElementById('bc-name').value,inn:document.getElementById('bc-inn').value,address:document.getElementById('bc-addr').value,bank:document.getElementById('bc-bank').value}).then(x=>{alert(x.message||'Готово');if(x.ok)closeDrawer();})">✅ Сохранить</button>`);
}
function openB2BDocDrawer() {
  openDrawer(`<div style="display:flex;justify-content:space-between;margin-bottom:10px"><h2>➕ Новый B2B-документ</h2><button class="btn" onclick="closeDrawer()">✕</button></div>
    <select id="bd-type" class="inp" style="width:100%;margin-bottom:6px"><option>Счёт на оплату</option><option>Расходная накладная</option><option>Договор поставки</option></select>
    <input id="bd-cp" class="inp" style="width:100%;margin-bottom:6px" placeholder="* Контрагент (ОсОО / ИП)">
    <input id="bd-inn" class="inp" style="width:100%;margin-bottom:6px" placeholder="ИНН">
    <input id="bd-oid" class="inp" style="width:100%;margin-bottom:6px" placeholder="№ заказа (если есть)">
    <textarea id="bd-desc" class="inp" style="width:100%;height:60px;margin-bottom:6px" placeholder="Позиции / описание"></textarea>
    <input id="bd-amt" class="inp" type="number" style="width:100%;margin-bottom:10px" placeholder="* Сумма (сом)">
    <button class="btn btn-green" style="width:100%" onclick="rpc('createB2BDocument',STATE.uid,{docType:document.getElementById('bd-type').value,counterpartyName:document.getElementById('bd-cp').value,inn:document.getElementById('bd-inn').value,orderId:document.getElementById('bd-oid').value,itemsText:document.getElementById('bd-desc').value,amount:Number(document.getElementById('bd-amt').value)||0}).then(x=>{alert(x.message||'Готово');if(x.ok){closeDrawer();refreshCurrentPage();}})">✅ Сформировать PDF</button>`);
}

// 5. ОТЧЁТЫ ОТДЕЛА ПРОДАЖ (ОП)
async function renderOpReport(main) {
  const r = await rpc('getOpReportsControlV53', STATE.uid, '');
  if (!r || !r.ok) { main.innerHTML = `<div class="card">${esc((r&&r.message)||'Ошибка')}</div>`; return; }
  const ms = r.myStats || {};
  main.innerHTML = `
    <div class="toolbar"><h2 style="font-size:18px">📝 Вечерние отчёты ОП (${esc(r.dateIso)})</h2></div>
    <div class="card">
      <b>Сдать мой отчёт за сегодня</b> (продажи подтянутся сами: <b>${fmt(ms.sum||0)} сом / ${ms.qty||0} шт.</b>)
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:6px;margin:8px 0">
        <label style="font-size:11px">Новые лиды<input id="op-l" class="inp" type="number" value="0" style="width:100%"></label>
        <label style="font-size:11px">Звонки<input id="op-c" class="inp" type="number" value="0" style="width:100%"></label>
        <label style="font-size:11px">Презентации<input id="op-p" class="inp" type="number" value="0" style="width:100%"></label>
        <label style="font-size:11px">Перезвоны<input id="op-cb" class="inp" type="number" value="0" style="width:100%"></label>
        <label style="font-size:11px">Неразобрано<input id="op-un" class="inp" type="number" value="0" style="width:100%"></label>
        <label style="font-size:11px">Статус-видео<input id="op-v" class="inp" type="number" value="0" style="width:100%"></label>
      </div>
      <div style="display:flex;gap:8px">
        <input id="op-cmt" class="inp" style="flex:1" placeholder="Комментарий / итоги дня">
        <button class="btn btn-green" onclick="submitOpReportUi()">✅ Сдать отчёт</button>
      </div>
    </div>
    ${r.canSeeAll && (r.missing||[]).length ? `<div class="card" style="background:#FEF2F2;border-color:#FCA5A5"><b>⚠️ Не сдали отчёт (Жазган жок):</b> ${r.missing.map(m=>esc(m.fio)).join(', ')}</div>` : ''}
    <div class="card"><h3 style="margin-bottom:6px">Сданные отчёты (${(r.submitted||[]).length})</h3>
      <div class="table-wrap"><table><thead><tr><th>Менеджер</th><th>Лиды</th><th>Звонки</th><th>През.</th><th>Перезв.</th><th>Продажи</th><th>Комментарий</th></tr></thead><tbody>
        ${(r.submitted||[]).map(x=>`<tr><td><b>${esc(x.fio)}</b></td><td>${x.newLeads}</td><td>${x.calls}</td><td>${x.presentations}</td><td>${x.callbacks}</td><td><b>${fmt(x.salesSum)}</b></td><td>${esc(x.comment)}</td></tr>`).join('') || '<tr><td colspan="7">Пока нет отчётов за этот день</td></tr>'}
      </tbody></table></div>
    </div>`;
}
async function submitOpReportUi() {
  const r = await rpc('saveDailyOpReport', STATE.uid, {
    newLeads: +document.getElementById('op-l').value || 0, calls: +document.getElementById('op-c').value || 0,
    presentations: +document.getElementById('op-p').value || 0, callbacks: +document.getElementById('op-cb').value || 0,
    unprocessed: +document.getElementById('op-un').value || 0, statusVideos: +document.getElementById('op-v').value || 0,
    comment: document.getElementById('op-cmt').value.trim(), inputMethod: 'Web ERP'
  });
  alert(r.message || 'Готово'); if (r.ok) refreshCurrentPage();
}

// 6. ЗАЯВКИ НА ЗАКУП (ТОВАР / ХОЗ. НУЖДЫ — ДОСТУПНО ВСЕМ СОТРУДНИКАМ)
async function renderPurchase(main) {
  const r = await rpc('getPurchaseRequests', STATE.uid, {});
  main.innerHTML = `<div class="toolbar"><h2 style="font-size:18px">🛒 Заявки на закуп</h2>
      <button class="btn btn-primary" onclick="openNewPurchaseDrawer()">➕ Новая заявка</button>
    </div>
    <div class="table-wrap"><table><thead><tr><th>ID</th><th>Дата</th><th>Тип</th><th>Позиция</th><th>Кол-во</th><th>Регион</th><th>Срочность</th><th>Ответственный</th><th>Статус</th><th>Действия</th></tr></thead><tbody>
    ${(r.items||[]).map(x=>`<tr style="${x.overdue?'background:#FEF2F2':''}"><td><b>${esc(x.id)}</b></td><td>${esc(x.date)}</td><td>${esc(x.type)}</td><td>${esc(x.item)}</td><td><b>${x.qty}</b></td><td>${esc(x.region)}</td><td>${esc(x.urgency)}</td><td>${esc(x.responsible)} (${x.rank})</td><td>${statusPill(x.status)}</td>
    <td><button class="cbtn" onclick="rpc('updatePurchaseRequestStatus',STATE.uid,{reqId:'${x.id}',status:'Взята в работу'}).then(()=>refreshCurrentPage())">В работу</button> <button class="cbtn" onclick="rpc('updatePurchaseRequestStatus',STATE.uid,{reqId:'${x.id}',status:'Заказано'}).then(()=>refreshCurrentPage())">Заказано</button> <button class="cbtn" onclick="rpc('updatePurchaseRequestStatus',STATE.uid,{reqId:'${x.id}',status:'Закрыта'}).then(()=>refreshCurrentPage())">Закрыть</button></td></tr>`).join('')}</tbody></table></div>`;
}
function openNewPurchaseDrawer() {
  openDrawer(`<div style="display:flex;justify-content:space-between;margin-bottom:10px"><h2>➕ Новая заявка на закуп</h2><button class="btn" onclick="closeDrawer()">✕</button></div>
    <select id="prq-type" class="inp" style="width:100%;margin-bottom:6px"><option value="Товар">📦 Товар на склад</option><option value="Хоз. нужды">🧹 Хоз. нужды / офис</option></select>
    <input id="prq-item" class="inp" style="width:100%;margin-bottom:6px" placeholder="* Что нужно купить">
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:6px">
      <input id="prq-qty" class="inp" type="number" min="1" value="1" placeholder="Кол-во">
      <select id="prq-urg" class="inp"><option>Обычная (4 ч)</option><option>Срочная (1 ч)</option></select>
    </div>
    <select id="prq-reg" class="inp" style="width:100%;margin-bottom:6px"><option>Бишкек</option><option>Ош</option></select>
    <textarea id="prq-cmt" class="inp" style="width:100%;height:60px;margin-bottom:10px" placeholder="Комментарий / ориентир цены"></textarea>
    <button class="btn btn-green" style="width:100%" onclick="rpc('createPurchaseRequest',STATE.uid,{type:document.getElementById('prq-type').value,item:document.getElementById('prq-item').value,qty:Number(document.getElementById('prq-qty').value)||1,urgency:document.getElementById('prq-urg').value,region:document.getElementById('prq-reg').value,comment:document.getElementById('prq-cmt').value}).then(x=>{alert(x.message||'Готово');if(x.ok){closeDrawer();refreshCurrentPage();}})">✅ Отправить заявку</button>`);
}
