/**
 * Элтой Строй ERP v5.3.A1 — Заказы покупателей (Drag-and-Drop Канбан, 3 типа колонок,
 * «Новый заказ», частичный возврат/обмен) и Полноценный CRM (Drag-and-Drop, фильтры, «Заказ из лида»)
 */

window._dragOrderId = null;
window._dragOrderCard = null;
window._dragLeadRow = null;
window._dragLeadObj = null;
window._newOrderItems = [];

async function ensureCatalogCache() {
  if (STATE.catalogCache && STATE.catalogCache.length) return STATE.catalogCache;
  const r = await rpc('getStockCatalog', STATE.uid);
  STATE.catalogCache = (r && r.items) ? r.items : [];
  return STATE.catalogCache;
}

// ============================================================================
// 1. ЗАКАЗЫ ПОКУПАТЕЛЕЙ (КАНБАН + ТАБЛИЦА)
// ============================================================================

async function renderOrders(main) {
  const canCustomStage = Boolean(STATE.perms && (STATE.perms.isAdmin || STATE.perms.isShopManager));
  const modeBar = `<div class="toolbar">
    <h2 style="font-size:18px;margin-right:6px">📋 Заказы</h2>
    <button class="chip ${STATE.ordersView==='kanban'?'active':''}" onclick="STATE.ordersView='kanban';refreshCurrentPage()">🧩 Канбан</button>
    <button class="chip ${STATE.ordersView==='table'?'active':''}" onclick="STATE.ordersView='table';refreshCurrentPage()">📊 Таблица</button>
    <div style="display:inline-flex;gap:4px;align-items:center">
      <input id="ord-q" class="inp" value="${esc(STATE.ordersFilter.search)}" placeholder="Поиск заказа, клиента, тел..." style="width:200px" onkeydown="if(event.key==='Enter'){STATE.ordersFilter.search=this.value;refreshCurrentPage()}">
      <button type="button" class="btn btn-primary" onclick="STATE.ordersFilter.search=document.getElementById('ord-q').value;refreshCurrentPage()">🔍 Найти</button>
    </div>
    <button class="btn btn-primary" onclick="openNewOrderDrawer()">➕ Новый заказ</button>
    ${canCustomStage ? `<button class="btn" onclick="openAddKanbanStagePrompt()">➕ Новая стадия</button>` : ''}
  </div>`;

  if (STATE.ordersView === 'kanban') {
    const r = await rpc('getKanbanBoard', STATE.uid, { days: STATE.ordersFilter.days, search: STATE.ordersFilter.search });
    if (!r.ok) { main.innerHTML = modeBar + esc(r.message); return; }
    window._kbOrderMap = {};
    const metaByName = {};
    (r.stagesMeta || []).forEach(m => { metaByName[m.name] = m; });

    main.innerHTML = modeBar + `
      <div style="font-size:11.5px;color:var(--muted);margin-bottom:8px">
        💡 Перетаскивайте карточки мышкой: <b>рабочие и свои стадии</b> меняются сразу; <b>денежные/отгрузочные колонки</b> открывают окно подтверждения (не рисуют деньги из воздуха).
      </div>
      <div class="kanban-board">${r.stages.map(st => {
        const cards = r.columns[st] || [];
        const meta = metaByName[st] || { type: 'working', isCustom: false };
        const isGate = ['deposit', 'ship', 'deliver', 'close', 'cancel'].includes(meta.type);
        const gateLbl = meta.type === 'deposit' ? '🔒 оплата' : meta.type === 'ship' ? '🚚 отгрузка' : meta.type === 'deliver' ? '✅ выдача' : meta.type === 'close' ? '🔒 0 долг' : meta.type === 'cancel' ? '⚠️ причина' : '';
        cards.forEach(c => { window._kbOrderMap[c.id] = c; });
        return `<div class="kb-col ${isGate ? 'kb-gate' : ''}" data-stage="${esc(st)}"
            ondragover="event.preventDefault();this.classList.add('drag-over')"
            ondragleave="this.classList.remove('drag-over')"
            ondrop="handleOrderDrop(event,'${esc(st).replace(/'/g, "\\'")}',this)">
          <div class="kb-col-head">
            <span style="display:flex;align-items:center;gap:4px">${esc(st)} ${gateLbl ? `<span class="kb-gate-tag">${gateLbl}</span>` : ''}</span>
            <span style="display:flex;gap:4px;align-items:center">
              <span class="badge" style="background:#fff">${cards.length}</span>
              ${(meta.isCustom && canCustomStage) ? `<button class="cbtn" title="Удалить стадию" onclick="deleteKanbanStageUi('${esc(st).replace(/'/g, "\\'")}')">×</button>` : ''}
            </span>
          </div>
          ${cards.map(c => {
            const depPill = c.depositStatus === 'PENDING'
              ? `<div class="dep-pill dep-pend">💳 Задаток ${fmt(c.depositAmount)} • ⏳ ждёт кассира</div>`
              : (c.depositStatus === 'CONFIRMED' && c.depositAmount > 0 && c.debt > 1)
                ? `<div class="dep-pill dep-ok">✅ Задаток ${fmt(c.depositAmount)} сом</div>`
                : '';
            return `<div class="kb-card" draggable="true"
                ondragstart="handleOrderDragStart(event,'${esc(c.id)}',this)"
                ondragend="this.classList.remove('dragging')"
                onclick="openOrderDrawer('${esc(c.id)}')">
              <div style="display:flex;justify-content:space-between"><b>${esc(c.id)}</b><span style="font-size:10.5px;color:${c.ageDays>=3?'#E50347':'#5F6D79'}">${c.ageDays} дн.</span></div>
              <div style="margin:3px 0;font-weight:600">${esc(c.client)}</div>
              <div class="kb-sum">${fmt(c.sum)} сом ${c.debt>0?`<span style="color:#E50347;font-size:11px">(долг ${fmt(c.debt)})</span>`:''}</div>
              ${depPill}
              <div style="font-size:11px;color:#5F6D79;margin-top:3px">${esc(c.manager)} • ${esc(c.date)}</div>
            </div>`;
          }).join('')}
        </div>`;
      }).join('')}</div>`;
  } else {
    const r = await rpc('getErpRegistryData', STATE.uid, 'orders', { limit: 200, search: STATE.ordersFilter.search });
    if (!r || !r.ok) { main.innerHTML = modeBar + `<div class="card" style="border-color:#FCA5A5;background:#FEF2F2;color:#991B1B"><b>Ошибка загрузки таблицы заказов:</b> ${esc((r && r.message) || 'нет ответа')}</div>`; return; }
    const q = (STATE.ordersFilter.search || '').toLowerCase();
    const rows = (r.rows || []).filter(o => !q || (o.id + ' ' + o.client + ' ' + o.phone + ' ' + o.product + ' ' + o.manager).toLowerCase().includes(q));
    window._lastOrdersRows = rows;
    main.innerHTML = modeBar + `<div class="toolbar"><button class="btn" onclick="exportCsv('orders.csv',['ID','Дата','Точка','Менеджер','Клиент','Телефон','Товар','Сумма','Оплачено','Долг','Статус','Тип оплаты'],window._lastOrdersRows.map(x=>[x.id,x.date,x.branch,x.manager,x.client,x.phone,x.product,x.sum,x.paid,x.debt,x.status,x.payType]))">⬇️ Экспорт CSV</button></div>
    <div class="table-wrap"><table><thead><tr><th>ID</th><th>Дата</th><th>Точка</th><th>Менеджер</th><th>Клиент / Связь</th><th>Товар</th><th>Сумма</th><th>Оплачено</th><th>Долг</th><th>Статус</th><th>Ввод</th></tr></thead><tbody>
    ${rows.map(o => `<tr onclick="openOrderDrawer('${esc(o.id)}')" style="cursor:pointer">
      <td><b>${esc(o.id)}</b></td><td>${esc(o.date)}</td><td>${esc(o.branch)}</td><td>${esc(o.manager)}</td>
      <td><b>${esc(o.client)}</b><br>${contactHtml(o.phone)}</td><td style="max-width:240px">${esc(o.product)}</td>
      <td style="white-space:nowrap;font-weight:700">${esc(o.sum)}</td><td style="white-space:nowrap">${esc(o.paid)}</td><td style="white-space:nowrap;color:#E50347">${esc(o.debt)}</td>
      <td>${statusPill(o.status)}</td><td><span style="font-size:11px">${esc(o.input)}</span></td>
    </tr>`).join('')}</tbody></table></div>`;
  }
}

function updateKanbanColBadges() {
  document.querySelectorAll('.kanban-board .kb-col').forEach(col => {
    const cnt = col.querySelectorAll('.kb-card').length;
    const badge = col.querySelector('.kb-col-head .badge');
    if (badge) badge.textContent = String(cnt);
  });
}

function handleOrderDragStart(ev, oid, el) {
  window._dragOrderId = oid;
  window._dragOrderEl = el;
  window._dragOrderCard = (window._kbOrderMap && window._kbOrderMap[oid]) || { id: oid };
  el.classList.add('dragging');
  try { ev.dataTransfer.setData('text/plain', oid); } catch (e) {}
}

async function handleOrderDrop(ev, toStage, colEl) {
  ev.preventDefault();
  colEl.classList.remove('drag-over');
  const oid = window._dragOrderId;
  const cardEl = window._dragOrderEl;
  const card = window._dragOrderCard || { id: oid };
  if (!oid || card.stage === toStage) return;

  // Умные ворота (не рисуем деньги/отгрузку из воздуха)
  if (toStage === 'Ждёт задаток' || toStage === 'Задаток подтверждён') {
    openOrderDrawer(oid);
    alert('💳 Для перевода в «' + toStage + '» оформите оплату / задаток (деньги не рисуются из воздуха).');
    return;
  }
  if (toStage === 'В доставке') {
    openOrderShipDrawer(card);
    return;
  }
  if (toStage === 'Отменён / Возврат') {
    const reason = prompt(`Причина отмены/возврата заказа ${oid}:`);
    if (!reason) return;
    const confirmWithPaid = card.paid > 0
      ? confirm(`ВНИМАНИЕ! По заказу ${oid} уже оплачено ${fmt(card.paid)} сом!\nПодтверждаете отмену (возврат денег оформите в Кассе)?`)
      : true;
    if (!confirmWithPaid) return;
    const r = await rpc('moveKanbanStage', STATE.uid, { orderId: oid, toStage, reason, confirmWithPaid });
    if (!r.ok) { alert(r.message); return; }
    if (cardEl && cardEl.parentElement) {
      const head = colEl.querySelector('.kb-col-head');
      if (head && head.nextSibling) colEl.insertBefore(cardEl, head.nextSibling);
      else colEl.appendChild(cardEl);
      card.stage = toStage;
      cardEl.classList.add('just-moved');
      setTimeout(() => cardEl.classList.remove('just-moved'), 1400);
      updateKanbanColBadges();
    }
    return;
  }

  // Плавное оптимистичное перемещение НА САМЫЙ ВЕРХ колонки без перезагрузки страницы!
  const prevCol = cardEl ? cardEl.parentElement : null;
  const prevNext = cardEl ? cardEl.nextSibling : null;
  const prevStage = card.stage;
  if (cardEl && prevCol) {
    const head = colEl.querySelector('.kb-col-head');
    if (head && head.nextSibling) colEl.insertBefore(cardEl, head.nextSibling);
    else colEl.appendChild(cardEl);
    card.stage = toStage;
    cardEl.classList.add('just-moved');
    setTimeout(() => cardEl.classList.remove('just-moved'), 1400);
    updateKanbanColBadges();
  }

  try {
    const r = await rpc('moveKanbanStage', STATE.uid, { orderId: oid, toStage });
    if (!r.ok) {
      if (cardEl && prevCol) {
        if (prevNext && prevNext.parentElement === prevCol) prevCol.insertBefore(cardEl, prevNext);
        else prevCol.appendChild(cardEl);
        card.stage = prevStage;
        updateKanbanColBadges();
      }
      alert(r.message || 'Перевод заблокирован правилом учёта.');
      if (r.actionRequired) openOrderDrawer(oid);
    }
  } catch (e) {
    if (cardEl && prevCol) {
      if (prevNext && prevNext.parentElement === prevCol) prevCol.insertBefore(cardEl, prevNext);
      else prevCol.appendChild(cardEl);
      card.stage = prevStage;
      updateKanbanColBadges();
    }
    alert('Ошибка сети: ' + e.message);
  }
}

async function openAddKanbanStagePrompt() {
  const name = prompt('Название новой стадии Канбана (например: «На сборке», «Ждёт машину в Ош»):');
  if (!name) return;
  const r = await rpc('manageKanbanCustomStagesV53', STATE.uid, { action: 'add', name: name.trim(), insertAfter: 'Подготовка и выдача' });
  alert(r.message || 'Готово');
  if (r.ok) refreshCurrentPage();
}

async function deleteKanbanStageUi(name) {
  if (!confirm(`Удалить колонку «${name}»?\nЗаказы вернутся в стандартную стадию.`)) return;
  const r = await rpc('manageKanbanCustomStagesV53', STATE.uid, { action: 'delete', name });
  alert(r.message || 'Готово');
  if (r.ok) refreshCurrentPage();
}

function openOrderShipDrawer(card) {
  const defTax = (card.address && /ош|баткен|жалал|талас|нарын|иссык/i.test(card.address)) ? 'Такси - ' + card.address.split(',')[0].trim() : 'Самовывоз';
  openDrawer(`
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
      <h2>🚚 Отгрузка ${esc(card.id)}</h2><button class="btn" onclick="closeDrawer()">✕</button>
    </div>
    <div style="font-size:12px;color:var(--muted);margin-bottom:10px">Клиент: <b>${esc(card.client || '')}</b> • Долг: <b>${fmt(card.debt || 0)} сом</b></div>
    <label style="display:block;margin-bottom:8px;font-weight:700">Водитель / Служба / Такси<input id="sh-drv" class="inp" style="width:100%;margin-top:3px" value="${esc(defTax)}"></label>
    <label style="display:block;margin-bottom:8px">Телефон водителя<input id="sh-ph" class="inp" style="width:100%;margin-top:3px" placeholder="0555..."></label>
    <label style="display:block;margin-bottom:12px">Комментарий<input id="sh-cmt" class="inp" style="width:100%;margin-top:3px"></label>
    <button class="btn btn-primary" style="width:100%" onclick="submitOrderShipFromErp('${esc(card.id)}')">🚚 Оформить отгрузку</button>
  `);
}

async function submitOrderShipFromErp(oid) {
  const r = await rpc('shipOrder', STATE.uid, {
    orderId: oid,
    service: document.getElementById('sh-drv').value,
    driverName: document.getElementById('sh-drv').value,
    driverPhone: document.getElementById('sh-ph').value,
    comment: document.getElementById('sh-cmt').value
  });
  alert(r.message || (r.ok ? '✅ Отгружено' : 'Ошибка'));
  if (r.ok) { closeDrawer(); refreshCurrentPage(); }
}

// ============================================================================
// 2. НОВЫЙ ЗАКАЗ ПРЯМО В WEB ERP (С ПОДДЕРЖКОЙ СОЗДАНИЯ ИЗ CRM-ЛИДА)
// ============================================================================

async function openNewOrderDrawer(prefillLead) {
  const cat = await ensureCatalogCache();
  window._newOrderLead = prefillLead || null;
  window._newOrderItems = [{ product: (prefillLead && prefillLead.product) || '', qty: 1, price: 0 }];
  // Автоподтяжка цены если товар совпал
  if (window._newOrderItems[0].product) {
    const f = cat.find(x => (x.name || '').toLowerCase() === window._newOrderItems[0].product.toLowerCase());
    if (f) window._newOrderItems[0].price = f.max || f.min || 0;
  }
  renderNewOrderDrawerHtml();
}

function renderNewOrderDrawerHtml() {
  const lead = window._newOrderLead || {};
  const cat = STATE.catalogCache || [];
  const dataOpts = cat.slice(0, 1200).map(it => `<option value="${esc(it.name || it.search)}">`).join('');
  const total = window._newOrderItems.reduce((s, it) => s + (Number(it.qty) || 0) * (Number(it.price) || 0), 0);
  const branches = (STATE.dicts && STATE.dicts.branches) || ['Бишкек — Склад №1', 'Бишкек — Магазин №1', 'Ош — Склад №2'];
  const wallets = (STATE.dicts && (STATE.dicts.allWallets || STATE.dicts.wallets)) || ['Наличка Бишкек', 'Наличка Магазин №1', 'Наличка Ош', 'AB Business', 'Мадал (МБанк)'];

  openDrawer(`
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
      <h2>➕ Новый заказ покупателя</h2><button class="btn" onclick="closeDrawer()">✕</button>
    </div>
    ${lead.row ? `<div class="card" style="background:#ECFDF5;border-color:#6EE7B7;padding:8px;font-size:12px">✅ Создаётся из CRM-лида <b>${esc(lead.name)}</b> (лид автоматически закроется как «Заказ жасалды»).</div>` : ''}
    <datalist id="erp-cat-list">${dataOpts}</datalist>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
      <label style="font-size:11.5px;font-weight:700">Клиент *<input id="no-cli" class="inp" style="width:100%" value="${esc(lead.name || '')}"></label>
      <label style="font-size:11.5px;font-weight:700">Телефон *<input id="no-ph" class="inp" style="width:100%" value="${esc(lead.phone || '')}" placeholder="0555123456"></label>
      <label style="font-size:11.5px;font-weight:700">Точка / склад<select id="no-br" class="inp" style="width:100%">${branches.map(b => `<option${b === lead.branch ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select></label>
      <label style="font-size:11.5px;font-weight:700">Регион<input id="no-reg" class="inp" style="width:100%" value="${esc(lead.region || 'Бишкек')}"></label>
    </div>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:8px">Адрес доставки<input id="no-addr" class="inp" style="width:100%" value="${esc(lead.region || '')}" placeholder="Город, район, ориентир"></label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px">
      <label style="font-size:11.5px;font-weight:700">Тип оплаты
        <select id="no-pt" class="inp" style="width:100%">
          <option>Наличные</option><option>Перевод (МБанк / О! / Оптима)</option><option>Выкуп (курьер / такси)</option>
          <option>Рассрочка (Зеро 3 мес)</option><option>Рассрочка (Зеро 6 мес)</option><option>Рассрочка (Зеро 12 мес)</option>
          <option>Рассрочка (Мадал)</option><option>Смешанная оплата</option><option>Карыз (долг)</option>
        </select>
      </label>
      <label style="font-size:11.5px;font-weight:700">Источник<input id="no-src" class="inp" style="width:100%" value="${esc(lead.source || 'Instagram')}"></label>
    </div>
    <div class="card" style="background:#F8FAFC">
      <b style="display:block;margin-bottom:6px">📦 Товары (автоподтяжка цен)</b>
      ${window._newOrderItems.map((it, i) => `
        <div style="display:grid;grid-template-columns:2fr 56px 90px 28px;gap:4px;margin-bottom:5px;align-items:center">
          <input class="inp" list="erp-cat-list" value="${esc(it.product)}" placeholder="Начните вводить товар..." onchange="pickNewOrderSku(${i}, this.value)">
          <input class="inp" type="number" min="1" value="${it.qty}" onchange="window._newOrderItems[${i}].qty=+this.value||1;renderNewOrderDrawerHtml()">
          <input class="inp" type="number" min="0" value="${it.price}" onchange="window._newOrderItems[${i}].price=+this.value||0;renderNewOrderDrawerHtml()">
          <button class="cbtn" onclick="window._newOrderItems.splice(${i},1);if(!window._newOrderItems.length)window._newOrderItems.push({product:'',qty:1,price:0});renderNewOrderDrawerHtml()">×</button>
        </div>`).join('')}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px">
        <button class="btn" onclick="window._newOrderItems.push({product:'',qty:1,price:0});renderNewOrderDrawerHtml()">+ Добавить позицию</button>
        <div style="font-size:15px;font-weight:900">Итого: ${fmt(total)} сом</div>
      </div>
    </div>
    <div class="card" style="background:#FFFBEB;border-color:#FCD34D">
      <b style="display:block;margin-bottom:6px">💳 Задаток / Оплата при оформлении</b>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        <input id="no-dep" class="inp" type="number" min="0" placeholder="Сумма задатка (0 = без задатка)">
        <select id="no-wal" class="inp">${wallets.map(w => `<option>${esc(w)}</option>`).join('')}</select>
      </div>
    </div>
    <button class="btn btn-green" style="width:100%;padding:10px;font-size:14px" onclick="submitNewOrderErp()">✅ Создать заказ</button>
  `);
}

function pickNewOrderSku(idx, val) {
  window._newOrderItems[idx].product = val;
  const f = (STATE.catalogCache || []).find(x => (x.name || x.search || '').toLowerCase() === String(val || '').trim().toLowerCase());
  if (f && (!window._newOrderItems[idx].price || window._newOrderItems[idx].price === 0)) {
    window._newOrderItems[idx].price = Number(f.max || f.min || 0);
  }
  renderNewOrderDrawerHtml();
}

async function submitNewOrderErp() {
  const items = window._newOrderItems.filter(it => it.product && it.qty > 0);
  if (!items.length) { alert('Добавьте хотя бы один товар.'); return; }
  const total = items.reduce((s, it) => s + (Number(it.qty) || 0) * (Number(it.price) || 0), 0);
  const dep = Math.max(0, Number(document.getElementById('no-dep').value) || 0);
  const r = await rpc('createOrder', STATE.uid, {
    clientReqId: reqId('ord'),
    clientName: document.getElementById('no-cli').value.trim(),
    phone: document.getElementById('no-ph').value.trim(),
    branch: document.getElementById('no-br').value,
    region: document.getElementById('no-reg').value.trim(),
    address: document.getElementById('no-addr').value.trim(),
    payType: document.getElementById('no-pt').value,
    leadSource: document.getElementById('no-src').value.trim(),
    items,
    amount: total,
    depositAmount: dep,
    depositWallet: dep > 0 ? document.getElementById('no-wal').value : '',
    inputMethod: 'Web ERP'
  });
  alert(r.message || (r.ok ? '✅ Заказ создан!' : 'Ошибка'));
  if (r.ok) {
    if (window._newOrderLead && window._newOrderLead.row) {
      await rpc('moveCrmLeadStageV53', STATE.uid, {
        row: window._newOrderLead.row,
        phone: window._newOrderLead.phone,
        toStage: '✅ Заказ жасалды',
        orderId: r.orderId || ''
      });
    }
    window._newOrderLead = null;
    closeDrawer();
    goSec('orders');
  }
}

// ============================================================================
// 3. КАРТОЧКА ЗАКАЗА + ЧАСТИЧНЫЙ ВОЗВРАТ / ОБМЕН
// ============================================================================

async function openOrderDrawer(orderId) {
  openDrawer(`<div style="padding:20px">⏳ Загружаем карточку ${esc(orderId)}...</div>`);
  const r = await rpc('searchOrdersQuick', STATE.uid, orderId);
  if (!r || !r.ok || !r.order) { openDrawer(`<div style="display:flex;justify-content:space-between;align-items:center"><h3>${esc(orderId)}</h3><button class="btn" onclick="closeDrawer()">✕</button></div><p style="margin-top:10px;color:#5F6D79">${esc((r && r.message) || 'Заказ не найден.')}</p>`); return; }
  const o = r.order;
  window._curOrderObj = o;
  const isAdm = Boolean(STATE.perms && STATE.perms.isAdmin);
  const canCash = Boolean(STATE.perms && (STATE.perms.isAdmin || (STATE.perms.tabs || []).includes('cash')));
  const canReturn = Boolean(STATE.perms && (STATE.perms.isAdmin || STATE.perms.isAccountant || STATE.perms.isShopManager || STATE.perms.canManageStock || (STATE.perms.tabs || []).includes('logistics')));
  const orderPhotos = Array.isArray(o.orderPhotos) ? o.orderPhotos : [];
  const infoCardHtml = (o.address || o.msComment || orderPhotos.length) ? `<div class="card" style="background:#F8FAFC">
    ${o.address ? `<div style="font-size:12px;margin-bottom:4px"><b>📍 Адрес:</b> ${esc(o.address)}</div>` : ''}
    ${o.msComment ? `<div style="font-size:12px;line-height:1.45;white-space:pre-wrap"><b>💬 Комментарий:</b> ${esc(o.msComment)}</div>` : ''}
    ${orderPhotos.length ? `<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:6px">${orderPhotos.map((u, idx) => `<a href="${esc(u)}" target="_blank" rel="noopener" class="btn" style="padding:4px 9px;font-size:11.5px;color:var(--blue);text-decoration:none">🧾 Фото чека ${orderPhotos.length > 1 ? (idx + 1) : ''}</a>`).join('')}</div>` : ''}
  </div>` : '';
  const parts = (o.participants || []).map(p => `<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid #F1F4F9">
    <div><span class="badge" style="background:#E4F1FB;color:#036CE5;margin-right:6px">${esc(p.role)}</span><b>${esc(p.fio)}</b></div>
    ${contactHtml(p.phone)}</div>`).join('');
  const pays = (o.payments || []).map(p => `<div style="font-size:12px;padding:3px 0">• ${esc(p.date || '')} <b>${fmt(p.amount)} сом</b> (${esc(p.wallet)}, ${esc(p.author)}) ${p.receiptUrl ? `<a href="${esc(p.receiptUrl)}" target="_blank" rel="noopener" style="color:var(--blue);font-weight:700;margin-left:4px">🧾 Фото чека</a>` : ''} ${p.isStop?'<span style="color:#DC2626">[СТОП]</span>':''}</div>`).join('') || '<div style="color:#94A3B8">Оплат в кассе нет</div>';
  const depReqs = o.depositRequests || [];
  const depReqHtml = depReqs.length ? `<div class="card" style="background:#FFFBEB;border-color:#F59E0B"><b>💳 Заявки на задаток / оплату (ПД-*)</b>${depReqs.map(d => {
    const stTxt = d.status === 'PENDING' ? '⏳ Ждёт кассира' : d.status === 'APPROVED' ? `✅ Подтверждена (${esc(d.resolvedBy || '')})` : `❌ Отклонена (${esc(d.resolvedBy || '')})`;
    const stCol = d.status === 'PENDING' ? '#B45309' : d.status === 'APPROVED' ? '#047857' : '#DC2626';
    const recLink = d.receiptUrl
      ? `<a href="${esc(d.receiptUrl)}" target="_blank" rel="noopener" style="color:var(--blue);font-weight:700;margin-left:6px">🧾 Фото чека</a>`
      : '<span style="color:#B45309;margin-left:6px;font-size:11px">(без фото чека)</span>';
    const btns = (d.status === 'PENDING' && d.canApprove)
      ? `<div style="display:flex;gap:6px;margin-top:6px">
          <button type="button" class="btn btn-green" style="padding:4px 8px;font-size:11.5px" onclick="respondDepositFromOrderDrawer('${esc(d.id)}','approve','${esc(o.orderId)}')">✅ Подтвердить → в Кассу</button>
          <button type="button" class="btn btn-danger" style="padding:4px 8px;font-size:11.5px" onclick="respondDepositFromOrderDrawer('${esc(d.id)}','reject','${esc(o.orderId)}')">❌ Не поступило</button>
        </div>`
      : '';
    return `<div style="padding:6px 0;border-bottom:1px solid #FDE68A;font-size:12px">
      <div><b>${esc(d.id)}</b> • <b>${fmt(d.amount)} сом</b> → ${esc(d.wallet)} • <span style="font-weight:700;color:${stCol}">${stTxt}</span></div>
      <div style="font-size:11px;color:#5F6D79;margin-top:2px">Оформил: ${esc(d.requesterFio || '—')} (${esc(d.createdAt || '')})${recLink}</div>
      ${btns}
    </div>`;
  }).join('')}</div>` : '';
  const statuses = (STATE.dicts && STATE.dicts.orderStatuses && STATE.dicts.orderStatuses.length)
    ? STATE.dicts.orderStatuses
    : ['Новый','Предоплата','Оплачено','Зеро','Мадал','Отгружен','Доставлен','Отмена','Возврат / Брак'];
  const payTypes = (STATE.dicts && STATE.dicts.payTypes) || ['Выкуп','Наличные','Перевод (МБанк / О! / Оптима)','Рассрочка (Зеро)','Рассрочка (Мадал)','Безнал по р/с (ОсОО / ИП)'];
  const admHtml = isAdm ? `
    <details class="card" style="border-color:#F59E0B;background:#FFFBEB">
      <summary style="font-weight:800;cursor:pointer">⚙️ Админ-правка заказа (с защитой [LOCK_MS])</summary>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px">
        <label style="font-size:11px">Сумма<input id="ao-sum" class="inp" type="number" style="width:100%" value="${Math.round(o.sum||0)}"></label>
        <label style="font-size:11px">Комиссия банка<input id="ao-fee" class="inp" type="number" style="width:100%" value="${Math.round(o.bankFee||0)}"></label>
        <label style="font-size:11px">Статус<select id="ao-st" class="inp" style="width:100%">${statuses.map(s=>`<option${s===o.status?' selected':''}>${esc(s)}</option>`).join('')}</select></label>
        <label style="font-size:11px">Тип оплаты<select id="ao-pt" class="inp" style="width:100%">${payTypes.map(s=>`<option${s===o.payType?' selected':''}>${esc(s)}</option>`).join('')}</select></label>
        <label style="font-size:11px">Клиент<input id="ao-cli" class="inp" style="width:100%" value="${esc(o.client||'')}"></label>
        <label style="font-size:11px">Телефон<input id="ao-ph" class="inp" style="width:100%" value="${esc(o.phone||'')}"></label>
      </div>
      <label style="font-size:11px;display:block;margin-top:6px">Адрес<input id="ao-addr" class="inp" style="width:100%" value="${esc(o.address||'')}"></label>
      <label style="font-size:11px;display:block;margin-top:6px">💬 Комментарий к заказу<textarea id="ao-comment" class="inp" rows="2" style="width:100%;font-family:inherit">${esc(o.msComment||'')}</textarea></label>
      <label style="font-size:11px;display:block;margin-top:6px">📷 Прикрепить фото чека / оплаты<input id="ao-file" type="file" accept="image/*" style="width:100%;margin-top:3px"></label>
      <label style="display:flex;align-items:center;gap:6px;font-size:11.5px;font-weight:700;margin-top:6px"><input type="checkbox" id="ao-resetbp"> Сбросить ошибочный префикс оплаты МС (чистая SUMIFS)</label>
      <label style="font-size:11px;display:block;margin-top:6px">Причина правки / отмены дубля<input id="ao-reason" class="inp" style="width:100%" placeholder="Например: правка суммы или дубль МС-02685"></label>
      <div style="display:flex;gap:6px;margin-top:8px">
        <button class="btn btn-primary" style="flex:1" onclick="saveAdminEditOrder('${esc(o.orderId)}')">💾 Сохранить правку</button>
        <button class="btn btn-danger" onclick="cancelDupOrderErp('${esc(o.orderId)}')">🚫 Дубль → Отмена</button>
      </div>
    </details>` : '';

  openDrawer(`
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
      <h2>Заказ ${esc(o.orderId)}</h2>
      <button class="btn" onclick="closeDrawer()">✕</button>
    </div>
    <div style="margin-bottom:10px">${statusPill(o.status)} • <b>${esc(o.payType)}</b> • ${esc(o.date)} • ${esc(o.branch || '')}</div>
    <div class="kpi-grid" style="grid-template-columns:1fr 1fr 1fr">
      <div class="kpi"><div class="lbl">Сумма</div><div class="val" style="font-size:16px">${fmt(o.sum)}</div></div>
      <div class="kpi"><div class="lbl">Оплачено</div><div class="val" style="font-size:16px;color:var(--green)">${fmt(o.paid)}</div></div>
      <div class="kpi"><div class="lbl">Долг</div><div class="val" style="font-size:16px;color:${o.debt>0?'var(--red)':'var(--green)'}">${o.debt>0?fmt(o.debt):'0 ✅'}</div></div>
    </div>
    <div class="card"><b>📦 Товары</b>${(o.items || []).map(i => `<div style="padding:3px 0">${esc(i.product)} × <b>${i.qty}</b> = ${fmt(i.lineSum)} сом</div>`).join('')}</div>
    ${infoCardHtml}
    <div class="card"><b>💰 Оплаты в кассе</b>${pays}</div>
    ${depReqHtml}
    <div class="card"><b>Быстрые действия:</b>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">
        ${canCash && Number(o.debt || 0) > 0 ? `<button class="btn btn-green" onclick="openCashInputDrawer('Приход',{article:'Оплата заказа (Розница)',counterparty:'${esc(o.orderId)}',amount:${Math.round(o.debt||0)},returnOrderId:'${esc(o.orderId)}'})">💵 Принять оплату (с фото)</button>` : ''}
        <button class="btn" onclick="openOrderShipDrawer({id:'${esc(o.orderId)}',client:'${esc(o.client||'').replace(/'/g,"")}',address:'${esc(o.address||'').replace(/'/g,"")}',debt:${Number(o.debt)||0}})">🚚 Отгрузить</button>
        ${canReturn ? `<button class="btn" onclick="openPartialReturnDrawer()">🔄 Частичный возврат / обмен</button>` : ''}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:8px">
        ${['Новый','Подготовка и выдача','Ожидает оплату / Рассрочка','Выдан','Закрыт','Отменён / Возврат'].map(st => `<button class="chip" onclick="moveOrderStage('${esc(o.orderId)}','${st}')">${st}</button>`).join('')}
      </div>
    </div>
    ${admHtml}
    <div class="card"><b>👥 Участники заказа (связь в 1 клик)</b>${parts || '<div>—</div>'}</div>
  `);
}

async function respondDepositFromOrderDrawer(reqId, act, orderId) {
  const r = await rpc('respondDepositConfirmRequest', STATE.uid, reqId, act);
  alert((r && r.message) || 'Готово');
  if (r && r.ok) {
    openOrderDrawer(orderId);
    refreshCurrentPage();
  }
}

function openPartialReturnDrawer() {
  const o = window._curOrderObj; if (!o) return;
  const items = o.items || [];
  const wallets = (STATE.dicts && (STATE.dicts.allWallets || STATE.dicts.wallets)) || ['Наличка Бишкек', 'Наличка Ош'];
  openDrawer(`
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
      <h2>🔄 Возврат / обмен (${esc(o.orderId)})</h2><button class="btn" onclick="openOrderDrawer('${esc(o.orderId)}')">←</button>
    </div>
    <label style="display:block;margin-bottom:8px;font-weight:700">Режим
      <select id="pr-mode" class="inp" style="width:100%"><option value="partial_return">Частичный возврат позиций</option><option value="exchange">Обмен товара</option></select>
    </label>
    <div class="card"><b>Отметьте возвращаемые позиции:</b>
      ${items.map((it, i) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;border-bottom:1px solid #F1F5F9">
        <span style="font-size:12px">${esc(it.product)} (в заказе: ${it.qty} шт)</span>
        <input id="pr-qty-${i}" class="inp" type="number" min="0" max="${it.qty}" value="0" style="width:65px">
      </div>`).join('')}
    </div>
    <div class="card"><b>Товар на обмен (если нужен обмен):</b>
      <input id="pr-ex-prod" class="inp" style="width:100%;margin-bottom:4px" placeholder="Название товара">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
        <input id="pr-ex-qty" class="inp" type="number" min="0" value="0" placeholder="Кол-во">
        <input id="pr-ex-price" class="inp" type="number" min="0" value="0" placeholder="Цена за шт">
      </div>
    </div>
    <label style="display:flex;gap:6px;align-items:center;margin-bottom:8px;font-weight:700"><input type="checkbox" id="pr-tostk" checked> Оприходовать возвращённый товар обратно на склад</label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px">
      <input id="pr-ref-amt" class="inp" type="number" min="0" placeholder="Возврат денег клиенту (сом)">
      <select id="pr-ref-wal" class="inp"><option value="">Без возврата денег</option>${wallets.map(w => `<option>${esc(w)}</option>`).join('')}</select>
    </div>
    <input id="pr-reason" class="inp" style="width:100%;margin-bottom:10px" placeholder="* Причина возврата / обмена">
    <button class="btn btn-primary" style="width:100%" onclick="submitPartialReturnUi()">✅ Провести возврат / обмен</button>
  `);
}

async function submitPartialReturnUi() {
  const o = window._curOrderObj; if (!o) return;
  const returnItems = (o.items || []).map((it, i) => ({
    product: it.product,
    qty: Number(document.getElementById('pr-qty-' + i).value) || 0,
    price: it.price
  })).filter(x => x.qty > 0);
  const exProd = document.getElementById('pr-ex-prod').value.trim();
  const exQty = Number(document.getElementById('pr-ex-qty').value) || 0;
  const exchangeItems = (exProd && exQty > 0) ? [{ product: exProd, qty: exQty, price: Number(document.getElementById('pr-ex-price').value) || 0 }] : [];
  const r = await rpc('partialReturnOrExchangeOrderV53', STATE.uid, {
    orderId: o.orderId,
    mode: document.getElementById('pr-mode').value,
    returnItems, exchangeItems,
    returnToStock: document.getElementById('pr-tostk').checked,
    refundAmount: Number(document.getElementById('pr-ref-amt').value) || 0,
    refundWallet: document.getElementById('pr-ref-wal').value,
    reason: document.getElementById('pr-reason').value.trim()
  });
  alert(r.message || 'Готово');
  if (r.ok) { openOrderDrawer(o.orderId); refreshCurrentPage(); }
}

async function saveAdminEditOrder(oid) {
  const receiptBase64 = (typeof fileToBase64 === 'function') ? await fileToBase64('ao-file') : '';
  const r = await rpc('adminEditOrderV52', STATE.uid, {
    orderId: oid,
    sum: document.getElementById('ao-sum').value,
    bankFee: document.getElementById('ao-fee').value,
    status: document.getElementById('ao-st').value,
    payType: document.getElementById('ao-pt').value,
    client: document.getElementById('ao-cli').value,
    phone: document.getElementById('ao-ph').value,
    address: document.getElementById('ao-addr').value,
    comment: document.getElementById('ao-comment').value.trim(),
    receiptBase64,
    resetBasePaid: document.getElementById('ao-resetbp').checked,
    reason: document.getElementById('ao-reason').value
  });
  alert(r.message || (r.ok ? '✅ Сохранено' : 'Ошибка'));
  if (r.ok) { openOrderDrawer(oid); refreshCurrentPage(); }
}

async function cancelDupOrderErp(oid) {
  const dupOf = prompt('Укажите номер правильного заказа (например МС-02685), дублем которого является ' + oid + ':');
  if (!dupOf) return;
  const r = await rpc('adminEditOrderV52', STATE.uid, { orderId: oid, cancelDuplicateOf: dupOf, reason: document.getElementById('ao-reason').value || 'Дубль' });
  alert(r.message || 'Готово');
  if (r.ok) { closeDrawer(); refreshCurrentPage(); }
}

async function moveOrderStage(oid, st) {
  let reason = '';
  if (st === 'Отменён / Возврат') { reason = prompt('Укажите причину отмены/возврата:'); if (!reason) return; }
  const r = await rpc('moveKanbanStage', STATE.uid, { orderId: oid, toStage: st, reason });
  alert(r.ok ? `✅ ${oid} → ${st}` : r.message);
  if (r.ok) { openOrderDrawer(oid); refreshCurrentPage(); }
}

// ============================================================================
// 4. ПОЛНОЦЕННАЯ CRM (DRAG-AND-DROP КАНБАН + ТАБЛИЦА + ФИЛЬТРЫ + «ЗАКАЗ ИЗ ЛИДА»)
// ============================================================================

async function renderCrm(main) {
  const f = STATE.crmFilter;
  const r = await rpc('getCrmBoardV53', STATE.uid, f);
  if (!r || !r.ok) { main.innerHTML = `<div class="card">${esc((r && r.message) || 'Ошибка CRM')}</div>`; return; }
  const sm = r.stats || {};
  const fc = r.facets || {};
  window._crmLeadMap = {};
  (r.items || []).forEach(l => { window._crmLeadMap[l.row] = l; });

  const filterBar = `
    <div class="toolbar">
      <h2 style="font-size:18px;margin-right:6px">👥 Клиенты и заявки (CRM)</h2>
      <button class="chip ${STATE.crmView==='kanban'?'active':''}" onclick="STATE.crmView='kanban';refreshCurrentPage()">🧩 Канбан</button>
      <button class="chip ${STATE.crmView==='table'?'active':''}" onclick="STATE.crmView='table';refreshCurrentPage()">📊 Таблица</button>
      <button class="btn btn-primary" onclick="openLeadDrawer(null)">➕ Новая заявка</button>
    </div>
    <div class="toolbar">
      <div style="display:inline-flex;gap:4px;align-items:center">
        <input id="crm-q" class="inp" value="${esc(f.search)}" placeholder="Поиск клиента, тел., товара..." style="width:180px" onkeydown="if(event.key==='Enter'){STATE.crmFilter.search=this.value;refreshCurrentPage()}">
        <button type="button" class="btn btn-primary" onclick="STATE.crmFilter.search=document.getElementById('crm-q').value;refreshCurrentPage()">🔍 Найти</button>
      </div>
      <select class="inp" onchange="STATE.crmFilter.period=this.value;refreshCurrentPage()">
        <option value="today"${f.period==='today'?' selected':''}>Сегодня</option>
        <option value="7d"${f.period==='7d'?' selected':''}>7 дней</option>
        <option value="30d"${f.period==='30d'?' selected':''}>30 дней</option>
        <option value="all"${f.period==='all'?' selected':''}>Весь период</option>
      </select>
      <select class="inp" onchange="STATE.crmFilter.manager=this.value;refreshCurrentPage()"><option value="ALL">Все менеджеры</option>${(fc.managers||[]).map(m=>`<option value="${esc(m)}"${f.manager===m?' selected':''}>${esc(m)}</option>`).join('')}</select>
      <select class="inp" onchange="STATE.crmFilter.source=this.value;refreshCurrentPage()"><option value="ALL">Все источники</option>${(fc.sources||[]).map(m=>`<option value="${esc(m)}"${f.source===m?' selected':''}>${esc(m)}</option>`).join('')}</select>
      <select class="inp" onchange="STATE.crmFilter.region=this.value;refreshCurrentPage()"><option value="ALL">Все регионы</option>${(fc.regions||[]).map(m=>`<option value="${esc(m)}"${f.region===m?' selected':''}>${esc(m)}</option>`).join('')}</select>
      <label style="font-size:12px;font-weight:700;display:flex;align-items:center;gap:4px"><input type="checkbox" ${f.overdueOnly?'checked':''} onchange="STATE.crmFilter.overdueOnly=this.checked;refreshCurrentPage()"> Просроч. перезвон</label>
    </div>
    <div class="kpi-grid">
      <div class="kpi"><div class="lbl">Лидов по фильтру</div><div class="val">${sm.total || 0}</div></div>
      <div class="kpi"><div class="lbl">Конверсия в заказ</div><div class="val" style="color:var(--green)">${sm.convPct || 0}% (${sm.converted || 0})</div></div>
      <div class="kpi"><div class="lbl">Просроч. перезвоны</div><div class="val" style="color:var(--red)">${sm.overdue || 0}</div></div>
      <div class="kpi"><div class="lbl">Зависли >3 дней</div><div class="val" style="color:var(--orange)">${sm.stale3d || 0}</div></div>
    </div>`;

  if (STATE.crmView === 'kanban') {
    main.innerHTML = filterBar + `<div class="kanban-board">${r.stages.map(st => {
      const cards = r.columns[st] || [];
      return `<div class="kb-col" data-stage="${esc(st)}"
          ondragover="event.preventDefault();this.classList.add('drag-over')"
          ondragleave="this.classList.remove('drag-over')"
          ondrop="handleLeadDrop(event,'${esc(st).replace(/'/g, "\\'")}',this)">
        <div class="kb-col-head"><span>${esc(st)}</span><span class="badge" style="background:#fff">${cards.length}</span></div>
        ${cards.map(l => `<div class="kb-card" draggable="true"
            ondragstart="window._dragLeadRow=${l.row};window._dragLeadEl=this;window._dragLeadObj=window._crmLeadMap[${l.row}];this.classList.add('dragging')"
            ondragend="this.classList.remove('dragging')"
            onclick="openLeadDrawer(${l.row})">
          <div style="font-weight:700">${esc(l.name || 'Без имени')} ${l.isOverdue?'<span class="badge" style="background:#FEE2E2;color:#991B1B">проср.</span>':''}</div>
          <div style="font-size:11.5px;color:var(--muted);margin:2px 0">${esc(l.product || '—')}</div>
          <div style="font-size:11px">${esc(l.region)} • ${esc(l.source)}</div>
          <div style="font-size:10.5px;color:var(--muted);margin-top:3px">${esc(l.manager)} • ${l.callbackDate ? ('☎️ ' + esc(l.callbackDate)) : esc(l.date)}</div>
        </div>`).join('')}
      </div>`;
    }).join('')}</div>`;
  } else {
    main.innerHTML = filterBar + `<div class="table-wrap"><table><thead><tr><th>Дата</th><th>Клиент</th><th>Телефон / Связь</th><th>Менеджер</th><th>Регион</th><th>Источник</th><th>Товар</th><th>Статус</th><th>Перезвон</th><th></th></tr></thead><tbody>
      ${(r.items || []).map(l => `<tr onclick="openLeadDrawer(${l.row})" style="cursor:pointer">
        <td>${esc(l.date)}</td><td><b>${esc(l.name||'—')}</b></td><td>${contactHtml(l.phone)}</td>
        <td>${esc(l.manager)}</td><td>${esc(l.region)}</td><td>${esc(l.source)}</td><td>${esc(l.product)}</td>
        <td>${statusPill(l.stage)} ${l.isOverdue?'<span class="badge" style="background:#FEE2E2;color:#991B1B">проср.</span>':''}</td><td>${esc(l.callbackDate)}</td>
        <td><button class="cbtn" onclick="event.stopPropagation();openNewOrderDrawer(window._crmLeadMap[${l.row}])">📦 Заказ</button></td>
      </tr>`).join('')}</tbody></table></div>`;
  }
}

async function handleLeadDrop(ev, toStage, colEl) {
  ev.preventDefault();
  colEl.classList.remove('drag-over');
  const lead = window._dragLeadObj;
  const cardEl = window._dragLeadEl;
  if (!lead || lead.stage === toStage) return;
  if (toStage === '✅ Заказ жасалды') {
    if (confirm(`Открыть форму «Новый заказ» для лида «${lead.name}»?\nПосле сохранения лид сам закроется как «Заказ жасалды».`)) {
      openNewOrderDrawer(lead);
      return;
    }
  }
  // Плавное перемещение лида НА САМЫЙ ВЕРХ колонки без перезагрузки!
  const prevCol = cardEl ? cardEl.parentElement : null;
  const prevNext = cardEl ? cardEl.nextSibling : null;
  const prevStage = lead.stage;
  if (cardEl && prevCol) {
    const head = colEl.querySelector('.kb-col-head');
    if (head && head.nextSibling) colEl.insertBefore(cardEl, head.nextSibling);
    else colEl.appendChild(cardEl);
    lead.stage = toStage;
    cardEl.classList.add('just-moved');
    setTimeout(() => cardEl.classList.remove('just-moved'), 1400);
    updateKanbanColBadges();
  }
  try {
    const r = await rpc('moveCrmLeadStageV53', STATE.uid, { row: lead.row, phone: lead.phone, toStage });
    if (!r.ok) {
      if (cardEl && prevCol) {
        if (prevNext && prevNext.parentElement === prevCol) prevCol.insertBefore(cardEl, prevNext);
        else prevCol.appendChild(cardEl);
        lead.stage = prevStage;
        updateKanbanColBadges();
      }
      alert(r.message);
    }
  } catch (e) {
    if (cardEl && prevCol) {
      if (prevNext && prevNext.parentElement === prevCol) prevCol.insertBefore(cardEl, prevNext);
      else prevCol.appendChild(cardEl);
      lead.stage = prevStage;
      updateKanbanColBadges();
    }
    alert('Ошибка сети: ' + e.message);
  }
}

function openLeadDrawer(row) {
  const l = row ? (window._crmLeadMap && window._crmLeadMap[row]) : null;
  const isEdit = Boolean(l);
  const stages = ['🆕 Жаңы кардар', '📞 Байланышта / Ойлонууда', '🔥 Кайра чалуу / Ысык', '✅ Заказ жасалды', '❌ Отказ'];
  openDrawer(`
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
      <h2>${isEdit ? '👤 Карточка лида' : '➕ Новый лид'}</h2><button class="btn" onclick="closeDrawer()">✕</button>
    </div>
    ${isEdit ? `<div style="margin-bottom:10px">${contactHtml(l.phone)}</div>` : ''}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
      <label style="font-size:11.5px;font-weight:700">Имя клиента *<input id="ld-name" class="inp" style="width:100%" value="${esc(l ? l.name : '')}"></label>
      <label style="font-size:11.5px;font-weight:700">Телефон *<input id="ld-ph" class="inp" style="width:100%" value="${esc(l ? l.phone : '')}" placeholder="0555123456"></label>
      <label style="font-size:11.5px;font-weight:700">Регион *<input id="ld-reg" class="inp" style="width:100%" value="${esc(l ? l.region : 'Бишкек')}"></label>
      <label style="font-size:11.5px;font-weight:700">Источник *<input id="ld-src" class="inp" style="width:100%" value="${esc(l ? l.source : 'Instagram')}"></label>
      <label style="font-size:11.5px;font-weight:700">Статус<select id="ld-st" class="inp" style="width:100%">${stages.map(s=>`<option${l && l.stage===s?' selected':''}>${esc(s)}</option>`).join('')}</select></label>
      <label style="font-size:11.5px;font-weight:700">Дата перезвона<input id="ld-cb" class="inp" type="date" style="width:100%" value="${esc(l ? l.callbackDate : '')}"></label>
    </div>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:8px">Интересующий товар<input id="ld-prod" class="inp" style="width:100%" value="${esc(l ? l.product : '')}"></label>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:12px">Комментарий<textarea id="ld-cmt" class="inp" style="width:100%;height:70px">${esc(l ? l.comment : '')}</textarea></label>
    <div style="display:flex;gap:8px">
      <button class="btn btn-primary" style="flex:1" onclick="saveLeadFromErp(${isEdit ? l.row : 0})">💾 Сохранить лид</button>
      ${isEdit ? `<button class="btn btn-green" style="flex:1" onclick="openNewOrderDrawer(window._crmLeadMap[${l.row}])">📦 Создать заказ из лида</button>` : ''}
    </div>
  `);
}

async function saveLeadFromErp(editRow) {
  const isEdit = Number(editRow) >= 2;
  const r = await rpc('saveOrUpdateLead', STATE.uid, {
    row: isEdit ? Number(editRow) : undefined,
    allowUpdate: isEdit,
    replaceFields: isEdit,
    name: document.getElementById('ld-name').value.trim(),
    phone: document.getElementById('ld-ph').value.trim(),
    region: document.getElementById('ld-reg').value.trim(),
    leadSource: document.getElementById('ld-src').value.trim(),
    leadStatus: document.getElementById('ld-st').value,
    callbackDate: document.getElementById('ld-cb').value,
    product: document.getElementById('ld-prod').value.trim(),
    comment: document.getElementById('ld-cmt').value.trim()
  });
  alert(r.message || (r.ok ? '✅ Сохранено' : 'Ошибка'));
  if (r.ok) { closeDrawer(); refreshCurrentPage(); }
}
