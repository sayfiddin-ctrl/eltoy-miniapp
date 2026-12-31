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
// 1. ЗАКАЗЫ ПОКУПАТЕЛЕЙ (КАНБАН + ТАБЛИЦА, 0-МС ЛОКАЛЬНЫЕ ФИЛЬТРЫ И СОРТИРОВКА)
// ============================================================================

async function renderOrders(main, forceReload = false) {
  main = resolveSecPane(main, 'orders');
  if (forceReload) {
    invalidateErpCaches(['orders']);
  }
  const canCustomStage = Boolean(STATE.perms && (STATE.perms.isAdmin || STATE.perms.isShopManager));
  const f = STATE.ordersFilter;
  if (!f.manager) f.manager = 'ALL';
  if (!f.branch) f.branch = 'ALL';
  if (!f.dispatchGroup) f.dispatchGroup = 'ALL';

  const modeBar = `<div class="sticky-head">
    <div class="toolbar">
      <h2 style="font-size:18px;margin-right:6px">📋 Заказы</h2>
      <button class="chip ${STATE.ordersView==='kanban'?'active':''}" data-oview="kanban" onclick="switchOrdersView('kanban')">🧩 Канбан</button>
      <button class="chip ${STATE.ordersView==='table'?'active':''}" data-oview="table" onclick="switchOrdersView('table')">📊 Таблица</button>
      <div style="display:inline-flex;gap:4px;align-items:center">
        <input id="ord-q" class="inp" value="${esc(f.search)}" placeholder="Поиск заказа, клиента, тел..." style="width:195px" onkeydown="if(event.key==='Enter'){STATE.ordersFilter.search=this.value;applyOrdersViewLocal()}">
        <button type="button" class="btn btn-primary" onclick="STATE.ordersFilter.search=document.getElementById('ord-q').value;applyOrdersViewLocal()">🔍 Найти</button>
      </div>
      <select id="ord-mgr" class="inp" onchange="STATE.ordersFilter.manager=this.value;applyOrdersViewLocal()"><option value="ALL">Все менеджеры</option></select>
      <select id="ord-br" class="inp" onchange="STATE.ordersFilter.branch=this.value;applyOrdersViewLocal()"><option value="ALL">Все точки</option></select>
      <button class="btn" onclick="renderOrders(document.getElementById('main-content'), true)">↻ Обновить</button>
      <button class="btn btn-primary" onclick="openNewOrderDrawer()">➕ Новый заказ</button>
      ${canCustomStage ? `<button class="btn" onclick="openAddKanbanStagePrompt()">➕ Новая стадия</button>` : ''}
    </div>
    <div id="ord-dispatch-bar" class="toolbar" style="gap:5px"></div>
  </div>
  <div id="ord-body"><div style="padding:24px;text-align:center;color:var(--muted)">⏳ Загрузка заказов...</div></div>`;

  if (!document.getElementById('ord-body')) {
    main.innerHTML = modeBar;
  }
  await loadOrdersDataIfNeeded_(forceReload);
  applyOrdersViewLocal();
}

async function switchOrdersView(view) {
  STATE.ordersView = view;
  document.querySelectorAll('[data-oview]').forEach(el => el.classList.toggle('active', el.dataset.oview === view));
  const body = document.getElementById('ord-body');
  if (body && ((view === 'kanban' && !window._ordersKanbanCache) || (view === 'table' && !window._ordersTableCache))) {
    body.innerHTML = '<div style="padding:24px;text-align:center;color:var(--muted)">⏳ Загрузка заказов...</div>';
  }
  await loadOrdersDataIfNeeded_(false);
  applyOrdersViewLocal();
}

async function loadOrdersDataIfNeeded_(forceReload) {
  const catPromise = ensureCatalogCache().catch(() => []);
  const incCanc = Boolean(STATE.ordersFilter && STATE.ordersFilter.includeCancelled);
  if (STATE.ordersView === 'kanban') {
    if (forceReload || !window._ordersKanbanCache || !window._ordersKanbanCache.ok || Boolean(window._ordersKanbanCache.includeCancelled) !== incCanc) {
      const r = await rpc('getKanbanBoard', STATE.uid, { days: STATE.ordersFilter.days, search: '', includeCancelled: incCanc });
      window._ordersKanbanCache = r;
    }
  } else {
    if (forceReload || !window._ordersTableCache || !window._ordersTableCache.ok || Boolean(window._ordersTableCache.includeCancelled) !== incCanc) {
      const r = await rpc('getErpRegistryData', STATE.uid, 'orders', { limit: 250, search: '', includeCancelled: incCanc });
      window._ordersTableCache = r;
    }
  }
  await catPromise;
  fillOrdersFacetSelects_();
}

async function toggleOrdersIncludeCancelled_() {
  STATE.ordersFilter.includeCancelled = !STATE.ordersFilter.includeCancelled;
  window._ordersKanbanCache = null;
  window._ordersTableCache = null;
  await loadOrdersDataIfNeeded_(true);
  applyOrdersViewLocal();
}

// --- Умная классификация отгружаемости заказа (Бишкек / Ош / Смешанный) по остаткам и точке ---
function buildCatalogStockLookup_() {
  const map = Object.create(null);
  const src = (window._stockOvCache && Array.isArray(window._stockOvCache.items) && window._stockOvCache.items.length)
    ? window._stockOvCache.items
    : (Array.isArray(STATE.catalogCache) ? STATE.catalogCache : []);
  for (let i = 0; i < src.length; i++) {
    const it = src[i];
    const nm = String(it.name || it.search || '').trim().toLowerCase();
    if (!nm) continue;
    const bish = (Number(it.mag) || 0) + (Number(it.rear) || 0);
    const osh = Number(it.osh) || 0;
    map[nm] = { bish, osh };
  }
  return map;
}

function classifyOrderDispatchPoint_(ord, catMap) {
  const brLow = String((ord && ord.branch) || '').toLowerCase();
  const isOshBranch = brLow.indexOf('ош') !== -1 || brLow.indexOf('склад №2') !== -1;
  const rawProd = String((ord && ord.product) || '').trim();
  const parts = rawProd ? rawProd.split(/\s+\+\s+/).map(s => s.trim()).filter(Boolean) : [];
  let onlyBish = 0, onlyOsh = 0, both = 0, missing = 0, matched = 0;

  for (let i = 0; i < parts.length; i++) {
    const m = parts[i].match(/^(.+?)\s*[×xх]\s*(\d+(?:[.,]\d+)?)\s*$/i);
    const pName = (m ? m[1] : parts[i]).trim().toLowerCase();
    const qty = m ? (Number(String(m[2]).replace(',', '.')) || 1) : 1;
    const st = catMap[pName];
    if (!st) continue;
    matched++;
    const okB = st.bish >= qty;
    const okO = st.osh >= qty;
    if (okB && okO) both++;
    else if (okB) onlyBish++;
    else if (okO) onlyOsh++;
    else missing++;
  }

  // 1) Смешанный: часть позиций только в Бишкеке, часть только в Оше
  if (onlyBish > 0 && onlyOsh > 0) {
    return { code: 'MIXED', label: '🔀 Смешанный', bg: '#FEF3C7', color: '#92400E', order: 2 };
  }
  // 2) Все найденные позиции есть только в Оше
  if (matched > 0 && onlyOsh > 0 && onlyBish === 0) {
    return { code: 'OSH', label: '🏔 Ош', bg: '#DCFCE7', color: '#166534', order: 1 };
  }
  // 3) Все найденные позиции есть только в Бишкеке
  if (matched > 0 && onlyBish > 0 && onlyOsh === 0) {
    return { code: 'BISHKEK', label: '📦 Бишкек', bg: '#DBEAFE', color: '#1E40AF', order: 0 };
  }
  // 4) Есть в обеих точках или нет остатков — ориентируемся на точку заказа
  if (isOshBranch) {
    return { code: 'OSH', label: missing > 0 ? '🏔 Ош (нет ост.)' : '🏔 Ош', bg: '#DCFCE7', color: '#166534', order: 1 };
  }
  return { code: 'BISHKEK', label: missing > 0 ? '📦 Бишкек (нет ост.)' : '📦 Бишкек', bg: '#DBEAFE', color: '#1E40AF', order: 0 };
}

function setOrderDispatchGroup_(grp) {
  STATE.ordersFilter.dispatchGroup = grp || 'ALL';
  applyOrdersViewLocal();
}

function renderOrderDispatchBar_(counts) {
  const bar = document.getElementById('ord-dispatch-bar');
  if (!bar) return;
  const cur = (STATE.ordersFilter && STATE.ordersFilter.dispatchGroup) || 'ALL';
  const c = counts || { ALL: 0, BISHKEK: 0, OSH: 0, MIXED: 0 };
  const activeCache = STATE.ordersView === 'kanban' ? window._ordersKanbanCache : window._ordersTableCache;
  const incCanc = Boolean(STATE.ordersFilter && STATE.ordersFilter.includeCancelled);
  const hidCnt = Number(activeCache && activeCache.hiddenCancelledCount) || 0;
  const showCancBtn = Boolean(incCanc || hidCnt > 0);
  const cancBtnHtml = showCancBtn
    ? `<button class="chip ${incCanc ? 'active' : ''}" style="margin-left:auto;${!incCanc ? 'border-color:#FCA5A5;color:#991B1B;background:#FEF2F2' : ''}" onclick="toggleOrdersIncludeCancelled_()">${incCanc ? '✅ Скрыть отменённые' : `🚫 Показать отменённые (${hidCnt})`}</button>`
    : '';
  bar.innerHTML =
    `<span style="font-size:11.5px;color:var(--muted);font-weight:700;margin-right:2px">Отгрузка:</span>` +
    `<button class="chip ${cur==='ALL'?'active':''}" onclick="setOrderDispatchGroup_('ALL')">🌐 Все (${c.ALL})</button>` +
    `<button class="chip ${cur==='BISHKEK'?'active':''}" onclick="setOrderDispatchGroup_('BISHKEK')">📦 Бишкек (${c.BISHKEK})</button>` +
    `<button class="chip ${cur==='OSH'?'active':''}" onclick="setOrderDispatchGroup_('OSH')">🏔 Ош (${c.OSH})</button>` +
    `<button class="chip ${cur==='MIXED'?'active':''}" style="${c.MIXED>0&&cur!=='MIXED'?'border-color:#F59E0B;color:#92400E;background:#FFFBEB':''}" onclick="setOrderDispatchGroup_('MIXED')">🔀 Смешанный (${c.MIXED})</button>` +
    cancBtnHtml;
}

function fillOrdersFacetSelects_() {
  const mgrSel = document.getElementById('ord-mgr');
  const brSel = document.getElementById('ord-br');
  const mgrs = new Set();
  const brs = new Set();
  if (STATE.ordersView === 'kanban' && window._ordersKanbanCache && window._ordersKanbanCache.ok) {
    const cols = window._ordersKanbanCache.columns || {};
    Object.values(cols).forEach(arr => (arr || []).forEach(c => {
      if (c.manager) mgrs.add(c.manager);
      if (c.branch) brs.add(c.branch);
    }));
  } else if (STATE.ordersView === 'table' && window._ordersTableCache && window._ordersTableCache.ok) {
    (window._ordersTableCache.rows || []).forEach(o => {
      if (o.manager) mgrs.add(o.manager);
      if (o.branch) brs.add(o.branch);
    });
  }
  if (mgrSel) {
    const cur = STATE.ordersFilter.manager || 'ALL';
    mgrSel.innerHTML = `<option value="ALL">Все менеджеры</option>` + [...mgrs].sort((a, b) => a.localeCompare(b, 'ru')).map(m => `<option value="${esc(m)}"${cur === m ? ' selected' : ''}>${esc(m)}</option>`).join('');
  }
  if (brSel) {
    const cur = STATE.ordersFilter.branch || 'ALL';
    brSel.innerHTML = `<option value="ALL">Все точки</option>` + [...brs].sort((a, b) => a.localeCompare(b, 'ru')).map(b => `<option value="${esc(b)}"${cur === b ? ' selected' : ''}>${esc(b)}</option>`).join('');
  }
}

function toggleOrdersSort(key) {
  const st = STATE.ordersSort || { key: '', dir: -1 };
  if (st.key === key) st.dir = -st.dir;
  else { st.key = key; st.dir = (key === 'sum' || key === 'paid' || key === 'debt' || key === 'date') ? -1 : 1; }
  STATE.ordersSort = st;
  applyOrdersViewLocal();
}

async function searchOrdersServerWide() {
  const q = (document.getElementById('ord-q')?.value || STATE.ordersFilter.search || '').trim();
  STATE.ordersFilter.search = q;
  const body = document.getElementById('ord-body');
  if (body) body.innerHTML = '<div style="padding:24px;text-align:center;color:var(--muted)">⏳ Поиск по всей базе заказов...</div>';
  const r = await rpc('getErpRegistryData', STATE.uid, 'orders', { limit: 250, search: q, includeCancelled: Boolean(STATE.ordersFilter && STATE.ordersFilter.includeCancelled) });
  if (!r || !r.ok) {
    if (body) body.innerHTML = `<div class="card" style="border-color:#FCA5A5;background:#FEF2F2;color:#991B1B"><b>Ошибка поиска:</b> ${esc((r && r.message) || 'нет ответа')}</div>`;
    return;
  }
  renderOrdersTableHtml_(body, r.rows || [], true);
}

function applyOrdersViewLocal() {
  const body = document.getElementById('ord-body');
  if (!body) return;
  const f = STATE.ordersFilter;
  const q = String(f.search || '').trim().toLowerCase();
  const mgr = f.manager && f.manager !== 'ALL' ? f.manager.toLowerCase() : '';
  const br = f.branch && f.branch !== 'ALL' ? f.branch.toLowerCase() : '';
  const dg = f.dispatchGroup && f.dispatchGroup !== 'ALL' ? f.dispatchGroup : 'ALL';
  const catMap = buildCatalogStockLookup_();
  const dgCounts = { ALL: 0, BISHKEK: 0, OSH: 0, MIXED: 0 };
  const canCustomStage = Boolean(STATE.perms && (STATE.perms.isAdmin || STATE.perms.isShopManager));

  if (STATE.ordersView === 'kanban') {
    const r = window._ordersKanbanCache;
    if (!r || !r.ok) { body.innerHTML = `<div class="card">${esc((r && r.message) || 'Ошибка загрузки канбана')}</div>`; return; }
    window._kbOrderMap = {};
    const metaByName = {};
    (r.stagesMeta || []).forEach(m => { metaByName[m.name] = m; });

    // Сначала классифицируем и считаем счётчики по точкам отгрузки
    const stageCardsMap = {};
    r.stages.forEach(st => {
      const rawCards = r.columns[st] || [];
      rawCards.forEach(c => { window._kbOrderMap[c.id] = c; });
      const baseFiltered = rawCards.filter(c => {
        if (mgr && String(c.manager || '').toLowerCase() !== mgr) return false;
        if (br && String(c.branch || '').toLowerCase() !== br) return false;
        if (q && (String(c.id || '') + ' ' + String(c.client || '') + ' ' + String(c.phone || '') + ' ' + String(c.address || '') + ' ' + String(c.product || '') + ' ' + String(c.manager || '')).toLowerCase().indexOf(q) === -1) return false;
        return true;
      });
      stageCardsMap[st] = baseFiltered.filter(c => {
        c._dg = classifyOrderDispatchPoint_(c, catMap);
        dgCounts.ALL++;
        if (dgCounts[c._dg.code] !== undefined) dgCounts[c._dg.code]++;
        return dg === 'ALL' || c._dg.code === dg;
      });
    });
    renderOrderDispatchBar_(dgCounts);

    const visibleStages = r.stages.filter(st => {
      if (r.isSalesManagerOnly && !STATE.ordersFilter.includeCancelled && st === 'Отменён / Возврат' && (stageCardsMap[st] || []).length === 0) return false;
      return true;
    });
    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:11px;color:var(--muted);margin-bottom:4px;flex-wrap:wrap">
        <span>💡 Перетаскивайте карточки мышкой (<b>денежные/отгрузочные колонки</b> открывают подтверждение). 🖐 Тяните за <b>пустое место</b> между карточками.</span>
        <span style="display:inline-flex;gap:3px">
          <button type="button" class="btn" style="padding:2px 7px;font-size:11px" onclick="scrollKanbanBy(-340)" title="Прокрутить влево">◀</button>
          <button type="button" class="btn" style="padding:2px 7px;font-size:11px" onclick="scrollKanbanBy(340)" title="Прокрутить вправо">▶</button>
        </span>
      </div>
      <div id="kb-heads-row" class="kb-heads-row">${visibleStages.map(st => {
        const cards = stageCardsMap[st] || [];
        const meta = metaByName[st] || { type: 'working', isCustom: false };
        const isGate = ['deposit', 'ship', 'deliver', 'close', 'cancel'].includes(meta.type);
        const gateLbl = meta.type === 'deposit' ? '🔒 оплата' : meta.type === 'ship' ? '🚚 отгрузка' : meta.type === 'deliver' ? '✅ выдача' : meta.type === 'close' ? '🔒 0 долг' : meta.type === 'cancel' ? '⚠️ причина' : '';
        return `<div class="kb-col-head-fixed ${isGate ? 'kb-gate' : ''}" data-head-stage="${esc(st)}">
          <span style="display:flex;align-items:center;gap:4px;min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(st)} ${gateLbl ? `<span class="kb-gate-tag">${gateLbl}</span>` : ''}</span>
          <span style="display:flex;gap:4px;align-items:center;flex-shrink:0">
            <span class="badge" style="background:#fff">${cards.length}</span>
            ${(meta.isCustom && canCustomStage) ? `<button class="cbtn" title="Удалить стадию" onclick="deleteKanbanStageUi('${esc(st).replace(/'/g, "\\'")}')">×</button>` : ''}
          </span>
        </div>`;
      }).join('')}</div>
      <div class="kanban-board" onscroll="const h=document.getElementById('kb-heads-row');if(h)h.scrollLeft=this.scrollLeft;">${visibleStages.map(st => {
        const cards = stageCardsMap[st] || [];
        const meta = metaByName[st] || { type: 'working', isCustom: false };
        const isGate = ['deposit', 'ship', 'deliver', 'close', 'cancel'].includes(meta.type);
        return `<div class="kb-col ${isGate ? 'kb-gate' : ''}" data-stage="${esc(st)}"
            ondragover="event.preventDefault();this.classList.add('drag-over')"
            ondragleave="this.classList.remove('drag-over')"
            ondrop="handleOrderDrop(event,'${esc(st).replace(/'/g, "\\'")}',this)">
          ${cards.map(c => {
            const depPill = c.depositStatus === 'PENDING'
              ? `<div class="dep-pill dep-pend">💳 Задаток ${fmt(c.depositAmount)} • ⏳ ждёт кассира</div>`
              : (c.depositStatus === 'CONFIRMED' && c.depositAmount > 0 && c.debt > 1)
                ? `<div class="dep-pill dep-ok">✅ Задаток ${fmt(c.depositAmount)} сом</div>`
                : '';
            const dgPill = c._dg ? `<span style="display:inline-block;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:700;background:${c._dg.bg};color:${c._dg.color}">${c._dg.label}</span>` : '';
            return `<div class="kb-card" draggable="true"
                ondragstart="handleOrderDragStart(event,'${esc(c.id)}',this)"
                ondragend="this.classList.remove('dragging')"
                onclick="openOrderDrawer('${esc(c.id)}')">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:4px"><b>${esc(c.id)}</b>${dgPill}<span style="font-size:10.5px;color:${c.ageDays>=3?'#E50347':'#5F6D79'}">${c.ageDays} дн.</span></div>
              <div style="margin:3px 0;font-weight:600">${esc(c.client)}</div>
              ${c.address ? `<div style="font-size:11px;color:#334155;margin-bottom:2px;line-height:1.25">📍 ${esc(c.address)}</div>` : ''}
              <div class="kb-sum">${fmt(c.sum)} сом ${c.debt>0?`<span style="color:#E50347;font-size:11px">(долг ${fmt(c.debt)})</span>`:''}</div>
              ${depPill}
              <div style="font-size:11px;color:#5F6D79;margin-top:3px">${esc(c.manager)} • ${esc(c.date)}</div>
            </div>`;
          }).join('')}
        </div>`;
      }).join('')}</div>`;
  } else {
    const r = window._ordersTableCache;
    if (!r || !r.ok) { body.innerHTML = `<div class="card" style="border-color:#FCA5A5;background:#FEF2F2;color:#991B1B"><b>Ошибка загрузки таблицы заказов:</b> ${esc((r && r.message) || 'нет ответа')}</div>`; return; }
    const baseRows = (r.rows || []).filter(o => {
      if (mgr && String(o.manager || '').toLowerCase() !== mgr) return false;
      if (br && String(o.branch || '').toLowerCase() !== br) return false;
      if (q && (String(o.id || '') + ' ' + String(o.client || '') + ' ' + String(o.phone || '') + ' ' + String(o.address || '') + ' ' + String(o.product || '') + ' ' + String(o.manager || '')).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    const rows = baseRows.filter(o => {
      o._dg = classifyOrderDispatchPoint_(o, catMap);
      dgCounts.ALL++;
      if (dgCounts[o._dg.code] !== undefined) dgCounts[o._dg.code]++;
      return dg === 'ALL' || o._dg.code === dg;
    });
    renderOrderDispatchBar_(dgCounts);
    renderOrdersTableHtml_(body, rows, false);
  }
}

function renderOrdersTableHtml_(body, rawRows, isServerSearch) {
  const sorted = sortList(rawRows, STATE.ordersSort, {
    id: x => x.id || '',
    date: x => parseRuDateMs(x.date),
    dispatch: x => (x._dg ? x._dg.order : 9),
    sum: x => parseMoneyNum(x.sum),
    paid: x => parseMoneyNum(x.paid),
    debt: x => parseMoneyNum(x.debt),
    status: x => x.status || ''
  });
  window._lastOrdersRows = sorted;
  const st = STATE.ordersSort || { key: '', dir: -1 };
  const q = String(STATE.ordersFilter.search || '').trim();
  const tblHtml = `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin-bottom:4px">
      <button class="btn" style="padding:2px 8px;font-size:11px" onclick="exportCsv('orders.csv',['ID','Дата','Отгрузка','Точка','Менеджер','Клиент','Телефон','Адрес доставки','Товар','Сумма','Оплачено','Долг','Статус','Тип оплаты'],window._lastOrdersRows.map(x=>[x.id,x.date,(x._dg&&x._dg.label)||'',x.branch,x.manager,x.client,x.phone,x.address||'',x.product,x.sum,x.paid,x.debt,x.status,x.payType]))">⬇️ CSV</button>
      <span style="font-size:11px;color:var(--muted)">Показано: <b>${sorted.length}</b>${isServerSearch ? ' (вся база)' : ' (из 250)'}</span>
      ${q ? `<button class="btn" style="padding:2px 8px;font-size:11px" onclick="searchOrdersServerWide()">🔎 Искать «${esc(q)}» по всей базе</button>` : ''}
    </div>
    <div class="table-wrap"><table><thead><tr>
      ${thSort('ID', 'id', st, 'toggleOrdersSort')}
      ${thSort('Дата', 'date', st, 'toggleOrdersSort')}
      ${thSort('Отгрузка', 'dispatch', st, 'toggleOrdersSort')}
      <th>Менеджер</th><th>Клиент / Связь</th><th>Адрес доставки</th><th>Товар</th>
      ${thSort('Сумма', 'sum', st, 'toggleOrdersSort')}
      ${thSort('Оплачено', 'paid', st, 'toggleOrdersSort')}
      ${thSort('Долг', 'debt', st, 'toggleOrdersSort')}
      ${thSort('Статус', 'status', st, 'toggleOrdersSort')}
      <th>Ввод</th>
    </tr></thead><tbody>
    ${sorted.map(o => `<tr onclick="openOrderDrawer('${esc(o.id)}')" style="cursor:pointer">
      <td><b>${esc(o.id)}</b></td><td>${esc(o.date)}</td>
      <td style="white-space:nowrap">${o._dg ? `<span style="display:inline-block;padding:2px 7px;border-radius:999px;font-size:11px;font-weight:700;background:${o._dg.bg};color:${o._dg.color}">${o._dg.label}</span>` : ''}<div style="font-size:10px;color:var(--muted);margin-top:2px">${esc(o.branch)}</div></td>
      <td>${esc(o.manager)}</td>
      <td><b>${esc(o.client)}</b><br>${contactHtml(o.phone)}</td>
      <td style="max-width:190px;font-size:11.5px">${o.address ? ('📍 ' + clampCellHtml(o.address, 2)) : '<span style="color:var(--muted)">—</span>'}</td>
      <td style="max-width:220px">${clampCellHtml(o.product, 2)}</td>
      <td style="white-space:nowrap;font-weight:700">${esc(o.sum)}</td><td style="white-space:nowrap">${esc(o.paid)}</td><td style="white-space:nowrap;color:#E50347">${esc(o.debt)}</td>
      <td>${statusPill(o.status)}</td><td><span style="font-size:11px">${esc(o.input)}</span></td>
    </tr>`).join('') || `<tr><td colspan="12" style="text-align:center;color:var(--muted);padding:18px">Ничего не найдено.${q ? ' Попробуйте кнопку «Искать по всей базе».' : ''}</td></tr>`}</tbody></table></div>`;
  patchHtmlIfChanged(body, tblHtml);
}

function updateKanbanColBadges() {
  document.querySelectorAll('.kanban-board .kb-col').forEach(col => {
    const cnt = col.querySelectorAll('.kb-card').length;
    const st = col.getAttribute('data-stage');
    const badge = col.querySelector('.kb-col-head .badge') ||
      (st ? document.querySelector('#kb-heads-row .kb-col-head-fixed[data-head-stage="' + st.replace(/"/g, '\\"') + '"] .badge') : null);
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
  const brs = ['Бишкек — Склад №1', 'Бишкек — Магазин №1', 'Ош — Склад №2'];
  const defBr = (card.branch && brs.includes(card.branch)) ? card.branch : (STATE.user && brs.includes(STATE.user.branch) ? STATE.user.branch : brs[0]);
  const debt = Number(card.debt || 0);
  const items = (Array.isArray(card.items) && card.items.length)
    ? card.items
    : ((window._curOrderObj && window._curOrderObj.orderId === card.id && Array.isArray(window._curOrderObj.items)) ? window._curOrderObj.items : []);
  window._curShipItems = items;
  window._curShipFromOrder = Boolean(window._curOrderObj && window._curOrderObj.orderId === card.id);
  const shortBr = (b) => String(b || '').replace('Бишкек — Склад №1', 'Бишкек').replace('Бишкек — Магазин №1', 'Маг №1').replace('Ош — Склад №2', 'Ош');
  const itemsPickHtml = items.length
    ? `<div class="card" style="background:#F0F9FF;border-color:#7DD3FC;padding:10px;margin-bottom:8px">
        <b style="display:block;margin-bottom:6px">📦 Позиции к отгрузке (компоновка с разных складов)</b>
        ${items.map((it, idx) => {
          const ordQ = Number(it.orderedQty !== undefined ? it.orderedQty : it.qty) || 0;
          const shpQ = Number(it.shippedQty) || 0;
          const remQ = Math.max(0, Number(it.remainingQty !== undefined ? it.remainingQty : (ordQ - shpQ)) || 0);
          const brTxt = Array.isArray(it.shippedBranches) && it.shippedBranches.length ? ` (${it.shippedBranches.map(shortBr).join(', ')})` : '';
          const statusLine = remQ <= 0 && shpQ > 0
            ? `<span style="color:#065F46;font-weight:700;font-size:11px">✅ Отгружено ${shpQ}/${ordQ}${esc(brTxt)}</span>`
            : `<span style="color:#475569;font-size:11px">осталось: <b>${remQ}</b> из ${ordQ}${shpQ > 0 ? ` (уже ${shpQ}${esc(brTxt)})` : ''}</span>`;
          return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid #E0F2FE">
            <div style="font-size:12px;flex:1"><b>${esc(it.product)}</b><br>${statusLine}</div>
            <input id="sh-item-qty-${idx}" class="inp" type="number" min="0" max="${remQ}" value="${remQ}" ${remQ <= 0 ? 'disabled' : ''} style="width:68px;padding:4px 6px;text-align:center">
          </div>`;
        }).join('')}
        <div style="font-size:10.5px;color:#475569;margin-top:4px">Поставьте <b>0</b> для товаров, которые едут с другого склада — заказ получит статус «Частично отгружен».</div>
      </div>`
    : '';
  const codHtml = debt > 0
    ? `<div class="card" style="background:#FFFBEB;border-color:#FCD34D;padding:10px;margin-bottom:8px">
        <b style="display:block;margin-bottom:6px">💵 Блок 2: Выкуп за товар (долг: ${fmt(debt)} сом)</b>
        <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:6px">Кто забирает выкуп?
          <select id="sh-cod-mode" class="inp" style="width:100%;margin-top:3px" onchange="const w=document.getElementById('sh-cod-amt-wrap');if(w)w.style.display=this.value==='LOGIST_HAND'?'block':'none'">
            <option value="COURIER">Таксист / курьер привезёт выкуп</option>
            <option value="LOGIST_HAND">Забрал логист (на руках → в «Выкупы у логиста»)</option>
            <option value="BANK_OR_CASH">Оплачено на банк / в кассу</option>
            <option value="CREDIT">Без оплаты (рассрочка / долг)</option>
          </select>
        </label>
        <div id="sh-cod-amt-wrap" style="display:none">
          <label style="display:block;font-size:11.5px;font-weight:700">Сумма выкупа на руках у логиста (сом)
            <input id="sh-cod-amt" class="inp" type="number" min="0" value="${Math.round(debt)}" style="width:100%;margin-top:3px">
          </label>
        </div>
      </div>`
    : `<div class="card" style="background:#ECFDF5;border-color:#6EE7B7;color:#065F46;padding:9px 11px;margin-bottom:8px;font-weight:700">
        ✅ Блок 2: Заказ оплачен (долг 0 сом) — выкуп за товар не требуется.
      </div>`;

  openDrawer(`
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
      <h2>🚚 Отгрузка ${esc(card.id)}</h2><button class="btn" onclick="${window._curShipFromOrder ? `openOrderDrawer('${esc(card.id)}')` : 'closeDrawer()'}">${window._curShipFromOrder ? '← К заказу' : '✕'}</button>
    </div>
    <div style="font-size:12px;color:var(--muted);margin-bottom:8px">Клиент: <b>${esc(card.client || '')}</b> • Долг: <b>${fmt(debt)} сом</b></div>
    ${itemsPickHtml}
    <div class="card" style="background:#F8FAFC;padding:10px;margin-bottom:8px">
      <b style="display:block;margin-bottom:6px">🛣 Блок 1: Отправка и оплата дороги</b>
      <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:6px">Склад отгрузки *
        <select id="sh-br" class="inp" style="width:100%;margin-top:3px">${brs.map(b => `<option${b === defBr ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select>
      </label>
      <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:6px">Водитель / Служба / Такси *<input id="sh-drv" class="inp" style="width:100%;margin-top:3px" value="${esc(defTax)}"></label>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:6px">
        <label style="font-size:11.5px;font-weight:700">Стоимость дороги (сом)<input id="sh-cost" class="inp" type="number" min="0" value="0" style="width:100%;margin-top:3px"></label>
        <label style="font-size:11.5px;font-weight:700">Телефон водителя<input id="sh-ph" class="inp" style="width:100%;margin-top:3px" placeholder="0555..."></label>
      </div>
      <label style="display:block;font-size:11.5px;font-weight:700">Кто оплатил дорогу?
        <select id="sh-deliv-payer" class="inp" style="width:100%;margin-top:3px">
          <option value="Клиент оплатит при получении">Клиент оплатит при получении</option>
          <option value="Оплатил логист из выкупа">Оплатил логист из выкупа (защита от дубля)</option>
          <option value="Взаимозачёт с таксистом">Взаимозачёт с таксистом (защита от дубля)</option>
          <option value="Оплачено компанией">Оплачено компанией (из кассы)</option>
        </select>
      </label>
    </div>
    ${codHtml}
    <label style="display:block;margin-bottom:12px;font-size:11.5px;font-weight:700">Комментарий<input id="sh-cmt" class="inp" style="width:100%;margin-top:3px"></label>
    <button class="btn btn-primary" style="width:100%" onclick="submitOrderShipFromErp('${esc(card.id)}', ${Math.round(debt)})">🚚 Оформить отгрузку</button>
  `);
}

async function submitOrderShipFromErp(oid, debtVal) {
  const carrier = (document.getElementById('sh-drv').value || '').trim();
  if (!carrier) { alert('Укажите службу доставки / водителя.'); return; }
  const curItems = Array.isArray(window._curShipItems) ? window._curShipItems : [];
  let hasRem = false;
  const shipItems = [];
  for (let i = 0; i < curItems.length; i++) {
    const it = curItems[i];
    const ordQ = Number(it.orderedQty !== undefined ? it.orderedQty : it.qty) || 0;
    const shpQ = Number(it.shippedQty) || 0;
    const remQ = Math.max(0, Number(it.remainingQty !== undefined ? it.remainingQty : (ordQ - shpQ)) || 0);
    if (remQ > 0) hasRem = true;
    const el = document.getElementById('sh-item-qty-' + i);
    const val = el ? Math.max(0, Number(el.value) || 0) : 0;
    if (val > 0) shipItems.push({ product: it.product, qty: val });
  }
  if (hasRem && shipItems.length === 0) {
    alert('Укажите количество хотя бы по 1 товару для отгрузки.');
    return;
  }
  const codSel = document.getElementById('sh-cod-mode');
  const codMode = codSel ? codSel.value : 'PAID_ZERO';
  const cashHolderMap = {
    PAID_ZERO: 'Оплачено (предоплата/рассрочка)',
    COURIER: 'Курьер (сдаст в кассу)',
    LOGIST_HAND: 'Логист (на руках)',
    BANK_OR_CASH: 'Сдано в кассу',
    CREDIT: 'Без оплаты (рассрочка/долг)'
  };
  const r = await rpc('shipOrder', STATE.uid, {
    orderId: oid,
    dispatchBranch: document.getElementById('sh-br').value,
    carrier,
    deliveryCost: Math.max(0, Number(document.getElementById('sh-cost').value) || 0),
    deliveryPayer: document.getElementById('sh-deliv-payer').value,
    driverPhone: (document.getElementById('sh-ph').value || '').trim(),
    codMode,
    codCollectedAmount: codMode === 'LOGIST_HAND' ? Math.max(0, Number(document.getElementById('sh-cod-amt')?.value || debtVal || 0)) : 0,
    cashHolder: cashHolderMap[codMode] || '',
    comment: (document.getElementById('sh-cmt').value || '').trim(),
    shipItems: shipItems.length > 0 ? shipItems : undefined,
    inputMethod: 'Web ERP'
  });
  alert(r.message || (r.ok ? '✅ Отгружено' : 'Ошибка'));
  if (r.ok) {
    const reopen = Boolean(window._curShipFromOrder);
    invalidateErpCaches(['orders', 'stock', 'logistCod', 'anomalies']);
    if (reopen) openOrderDrawer(oid);
    else closeDrawer();
    refreshCurrentPage();
  }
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
  const branches = (STATE.dicts && STATE.dicts.branches) || ['Бишкек — Склад №1', 'Бишкек — Магазин №1', 'Ош — Склад №2'];
  const wallets = (STATE.dicts && (STATE.dicts.allWallets || STATE.dicts.wallets)) || ['Наличка Бишкек', 'Наличка Магазин №1', 'Наличка Ош', 'AB Business', 'Мадал (МБанк)'];

  openDrawer(`
    <h2 style="margin-bottom:8px">➕ Новый заказ покупателя</h2>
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
      <div id="no-items-box"></div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;gap:6px;flex-wrap:wrap">
        <div style="display:flex;gap:5px;flex-wrap:wrap">
          <button class="btn" onclick="window._newOrderItems.push({product:'',qty:1,price:0});renderNewOrderItemsOnly()">+ Добавить позицию</button>
          <button class="btn" onclick="inlineCreateQuickSkuErp((nm,pr)=>{const emptyIdx=window._newOrderItems.findIndex(x=>!String(x.product||'').trim());if(emptyIdx!==-1){window._newOrderItems[emptyIdx].product=nm;if(pr>0)window._newOrderItems[emptyIdx].price=pr;}else{window._newOrderItems.push({product:nm,qty:1,price:pr||0});}renderNewOrderItemsOnly();})">➕ Новый товар</button>
        </div>
        <div id="no-total" style="font-size:15px;font-weight:900">Итого: 0 сом</div>
      </div>
    </div>
    <div class="card" style="background:#FFFBEB;border-color:#FCD34D">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px">
        <b>💳 Задаток / Оплата при оформлении (1 или 2–3+ кошелька)</b>
        <button type="button" class="btn" style="font-size:11px;padding:3px 8px" onclick="addNewOrderDepPartErp()">➕ Ещё кошелёк</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        <input id="no-dep" class="inp" type="number" min="0" placeholder="Сумма 1 (0 = без задатка)">
        <select id="no-wal" class="inp">${wallets.map(w => `<option>${esc(w)}</option>`).join('')}</select>
      </div>
      <div id="no-dep-extra" style="margin-top:6px"></div>
    </div>
    <button class="btn btn-green" style="width:100%;padding:10px;font-size:14px" onclick="submitNewOrderErp()">✅ Создать заказ</button>
  `);
  renderNewOrderItemsOnly();
}

function renderNewOrderItemsOnly() {
  const box = document.getElementById('no-items-box');
  const totEl = document.getElementById('no-total');
  if (box) {
    box.innerHTML = window._newOrderItems.map((it, i) => `
      <div style="display:grid;grid-template-columns:2fr 56px 90px 28px;gap:4px;margin-bottom:5px;align-items:center">
        <input class="inp" list="erp-cat-list" value="${esc(it.product)}" placeholder="Начните вводить товар..." onchange="pickNewOrderSku(${i}, this.value)">
        <input class="inp" type="number" min="1" value="${it.qty}" onchange="window._newOrderItems[${i}].qty=+this.value||1;renderNewOrderItemsOnly()">
        <input class="inp" type="number" min="0" value="${it.price}" onchange="window._newOrderItems[${i}].price=+this.value||0;renderNewOrderItemsOnly()">
        <button class="cbtn" onclick="window._newOrderItems.splice(${i},1);if(!window._newOrderItems.length)window._newOrderItems.push({product:'',qty:1,price:0});renderNewOrderItemsOnly()">×</button>
      </div>`).join('');
  }
  if (totEl) {
    const total = window._newOrderItems.reduce((s, it) => s + (Number(it.qty) || 0) * (Number(it.price) || 0), 0);
    totEl.textContent = 'Итого: ' + fmt(total) + ' сом';
  }
}

function pickNewOrderSku(idx, val) {
  window._newOrderItems[idx].product = val;
  const f = (STATE.catalogCache || []).find(x => (x.name || x.search || '').toLowerCase() === String(val || '').trim().toLowerCase());
  if (f && (!window._newOrderItems[idx].price || window._newOrderItems[idx].price === 0)) {
    window._newOrderItems[idx].price = Number(f.max || f.min || 0);
  }
  renderNewOrderItemsOnly();
}

function addNewOrderDepPartErp() {
  const box = document.getElementById('no-dep-extra');
  const mainSel = document.getElementById('no-wal');
  if (!box || !mainSel) return;
  const opts = Array.from(mainSel.options).map(o => o.value);
  const used = new Set([mainSel.value, ...Array.from(box.querySelectorAll('.no-dp-wal')).map(s => s.value)]);
  const nextW = opts.find(w => !used.has(w)) || opts[0] || '';
  const row = document.createElement('div');
  row.className = 'no-dp-row';
  row.style.cssText = 'display:grid;grid-template-columns:1fr 1fr 28px;gap:6px;margin-bottom:5px;align-items:center';
  row.innerHTML = `<input class="inp no-dp-amt" type="number" min="0" placeholder="Сумма (сом)">` +
    `<select class="inp no-dp-wal">${opts.map(w => `<option${w===nextW?' selected':''}>${esc(w)}</option>`).join('')}</select>` +
    `<button type="button" class="cbtn" onclick="this.parentElement.remove()">×</button>`;
  box.appendChild(row);
}

async function submitNewOrderErp() {
  const items = window._newOrderItems.filter(it => it.product && it.qty > 0);
  if (!items.length) { alert('Добавьте хотя бы один товар.'); return; }
  const total = items.reduce((s, it) => s + (Number(it.qty) || 0) * (Number(it.price) || 0), 0);
  const dep = Math.max(0, Number(document.getElementById('no-dep').value) || 0);
  const mainWal = document.getElementById('no-wal').value;
  const depositParts = [];
  if (dep > 0) depositParts.push({ wallet: mainWal, amount: dep });
  document.querySelectorAll('#no-dep-extra .no-dp-row').forEach(row => {
    const a = Math.max(0, Number((row.querySelector('.no-dp-amt') || {}).value) || 0);
    const w = (row.querySelector('.no-dp-wal') || {}).value || '';
    if (a > 0 && w) depositParts.push({ wallet: w, amount: a });
  });
  const totalDep = depositParts.reduce((s, d) => s + d.amount, 0);
  const payTypeEl = document.getElementById('no-pt');
  const effPayType = depositParts.length > 1 ? 'Смешанная оплата' : payTypeEl.value;
  const r = await rpc('createOrder', STATE.uid, {
    clientReqId: reqId('ord'),
    clientName: document.getElementById('no-cli').value.trim(),
    phone: document.getElementById('no-ph').value.trim(),
    branch: document.getElementById('no-br').value,
    region: document.getElementById('no-reg').value.trim(),
    address: document.getElementById('no-addr').value.trim(),
    payType: effPayType,
    paymentParts: depositParts.length > 1 ? depositParts.map(d => ({ method: d.wallet, amount: d.amount })) : undefined,
    leadSource: document.getElementById('no-src').value.trim(),
    items,
    amount: total,
    depositAmount: totalDep,
    depositWallet: depositParts.length > 0 ? depositParts[0].wallet : '',
    depositParts: depositParts.length > 0 ? depositParts : undefined,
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
    invalidateErpCaches(['orders', 'crm', 'stock']);
    closeDrawer();
    goSec('orders');
  }
}

// ============================================================================
// 3. КАРТОЧКА ЗАКАЗА + ЧАСТИЧНЫЙ ВОЗВРАТ / ОБМЕН
// ============================================================================

async function openOrderDrawer(orderId, preloadedResOpt, opts) {
  window._curOrderFromSearch = Boolean(opts && opts.fromSearch && window._lastGlobalSearchRes && (window._lastGlobalSearchRes.matches || []).length > 1);
  let r = (preloadedResOpt && preloadedResOpt.ok && preloadedResOpt.order) ? preloadedResOpt : null;
  if (!r) {
    openDrawer(`<div style="padding:20px">⏳ Загружаем карточку ${esc(orderId)}...</div>`);
    r = await rpc('searchOrdersQuick', STATE.uid, orderId);
  }
  if (!r || !r.ok || !r.order) { openDrawer(`<div style="display:flex;justify-content:space-between;align-items:center"><h3>${esc(orderId)}</h3><button class="btn" onclick="closeDrawer()">✕</button></div><p style="margin-top:10px;color:#5F6D79">${esc((r && r.message) || 'Заказ не найден.')}</p>`); return; }
  const o = r.order;
  window._curOrderObj = o;
  const isAdm = Boolean(STATE.perms && STATE.perms.isAdmin);
  const isPreShip = (!o.status || /^(новый|ожидает отправки|предоплата)$/i.test(String(o.status || '').trim()));
  const canEditItems = Boolean(isPreShip && STATE.perms && !STATE.perms.isAccountantOnly && (STATE.perms.isAdmin || STATE.perms.isOwner || STATE.perms.isShopManager || (STATE.perms.tabs || []).includes('order')));
  const canCash = Boolean(STATE.perms && (STATE.perms.isAdmin || (STATE.perms.tabs || []).includes('cash')));
  const canReturn = Boolean(STATE.perms && (STATE.perms.isAdmin || STATE.perms.isAccountant || STATE.perms.isShopManager || STATE.perms.canManageStock || (STATE.perms.tabs || []).includes('logistics')));
  const orderPhotos = Array.isArray(o.orderPhotos) ? o.orderPhotos : [];
  const infoCardHtml = (o.address || o.msComment || orderPhotos.length) ? `<div class="doc-card" style="background:#F8FAFC">
    ${o.address ? `<div style="font-size:12px;margin-bottom:3px"><b>📍 Адрес:</b> ${esc(o.address)}</div>` : ''}
    ${o.msComment ? `<div style="font-size:12px;line-height:1.4;white-space:pre-wrap"><b>💬 Комментарий:</b> ${esc(o.msComment)}</div>` : ''}
    ${orderPhotos.length ? `<div style="margin-top:5px;display:flex;flex-wrap:wrap;gap:5px">${orderPhotos.map((u, idx) => `<a href="${esc(u)}" target="_blank" rel="noopener" class="btn" style="padding:3px 8px;font-size:11px;color:var(--blue);text-decoration:none">🧾 Фото чека ${orderPhotos.length > 1 ? (idx + 1) : ''}</a>`).join('')}</div>` : ''}
  </div>` : '';
  const shortBrName = (b) => String(b || '').replace('Бишкек — Склад №1', 'Бишкек').replace('Бишкек — Магазин №1', 'Маг №1').replace('Ош — Склад №2', 'Ош');
  const itemsCardHtml = `<div class="doc-card"><div class="doc-card-title" style="display:flex;justify-content:space-between;align-items:center;gap:6px"><span>📦 Товары</span>${canEditItems ? `<button type="button" class="btn" style="padding:2px 8px;font-size:11px" onclick="openOrderEditItemsDrawerErp()">✏️ Изменить товары</button>` : ''}</div>${(o.items || []).map(i => {
    const ordQ = Number(i.orderedQty !== undefined ? i.orderedQty : i.qty) || 0;
    const shpQ = Number(i.shippedQty) || 0;
    const remQ = Math.max(0, Number(i.remainingQty !== undefined ? i.remainingQty : (ordQ - shpQ)) || 0);
    const brTxt = Array.isArray(i.shippedBranches) && i.shippedBranches.length ? ` (${i.shippedBranches.map(shortBrName).join(', ')})` : '';
    let badge = '';
    if (i.shippedQty !== undefined) {
      if (remQ <= 0 && shpQ > 0) badge = ` <span class="st-pill st-paid" style="font-size:10px;padding:1px 5px">✅ ${shpQ}/${ordQ}${esc(brTxt)}</span>`;
      else if (shpQ > 0 && remQ > 0) badge = ` <span class="st-pill st-prepay" style="font-size:10px;padding:1px 5px">🚚 ${shpQ}/${ordQ}${esc(brTxt)}</span>`;
      else if (remQ > 0) badge = ` <span class="st-pill" style="font-size:10px;padding:1px 5px;background:#F1F5F9;color:#475569">⏳ 0/${ordQ}</span>`;
    }
    return `<div style="padding:2px 0;font-size:12px">${esc(i.product)} × <b>${i.qty}</b> = <b>${fmt(i.lineSum)} сом</b>${badge}</div>`;
  }).join('') || '<div style="color:#94A3B8;font-size:12px">Позиции не указаны</div>'}</div>`;
  const parts = (o.participants || []).map(p => `<div style="display:flex;justify-content:space-between;align-items:center;padding:4px 0;border-bottom:1px solid #F1F4F9;font-size:12px">
    <div><span class="badge" style="background:#E4F1FB;color:#036CE5;margin-right:6px">${esc(p.role)}</span><b>${esc(p.fio)}</b></div>
    ${contactHtml(p.phone)}</div>`).join('');
  const partsCardHtml = `<div class="doc-card"><div class="doc-card-title">👥 Участники заказа</div>${parts || '<div style="color:#94A3B8;font-size:12px">—</div>'}</div>`;
  const pays = (o.payments || []).map(p => {
    const isOut = p.type === 'Расход' || /возврат/i.test(p.article || '');
    const isStop = Boolean(p.isStop);
    const sign = isOut ? '−' : '+';
    const amtCol = isStop ? '#94A3B8' : (isOut ? '#DC2626' : '#0D8A56');
    const tagBg = isStop ? '#F1F5F9' : (isOut ? '#FEE2E2' : '#DCFCE7');
    const tagFg = isStop ? '#64748B' : (isOut ? '#B91C1C' : '#166534');
    const tagTxt = isStop ? '🚫 СТОП' : (isOut ? (/возврат/i.test(p.article || '') ? '↩️ Возврат' : '💸 Расход') : '✅ Приход');
    return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;padding:4px 0;border-bottom:1px dashed #F1F5F9">
      <span><span style="display:inline-block;padding:1px 6px;border-radius:4px;background:${tagBg};color:${tagFg};font-weight:700;font-size:10.5px;margin-right:5px">${tagTxt}</span><span style="color:#64748B">${esc(p.date || '')}</span> • ${esc(p.wallet)}, ${esc(p.author)}${p.receiptUrl ? ` <a href="${esc(p.receiptUrl)}" target="_blank" rel="noopener" style="color:var(--blue);font-weight:700;margin-left:4px">🧾 Фото чека</a>` : ''}</span>
      <b style="color:${amtCol};white-space:nowrap;font-size:12.5px">${sign}${fmt(p.amount)} сом</b>
    </div>`;
  }).join('') || '<div style="color:#94A3B8;font-size:12px">Оплат в кассе нет</div>';
  const paysCardHtml = `<div class="doc-card"><div class="doc-card-title">💰 Оплаты в кассе</div>${pays}</div>`;
  const depReqs = o.depositRequests || [];
  const depReqHtml = depReqs.length ? `<div class="doc-card" style="background:#FFFBEB;border-color:#F59E0B"><div class="doc-card-title">💳 Заявки на задаток / оплату (ПД-*)</div>${depReqs.map(d => {
    const stTxt = d.status === 'PENDING' ? '⏳ Ждёт кассира' : d.status === 'APPROVED' ? `✅ Подтверждена (${esc(d.resolvedBy || '')})` : `❌ Отклонена (${esc(d.resolvedBy || '')})`;
    const stCol = d.status === 'PENDING' ? '#B45309' : d.status === 'APPROVED' ? '#047857' : '#DC2626';
    const recLink = d.receiptUrl
      ? `<a href="${esc(d.receiptUrl)}" target="_blank" rel="noopener" style="color:var(--blue);font-weight:700;margin-left:6px">🧾 Фото чека</a>`
      : '<span style="color:#B45309;margin-left:6px;font-size:11px">(без фото чека)</span>';
    const btns = (d.status === 'PENDING' && d.canApprove)
      ? `<div style="display:flex;gap:5px;margin-top:5px;flex-wrap:wrap">
          <button type="button" class="btn btn-green" style="padding:3px 8px;font-size:11px" onclick="respondDepositFromOrderDrawer('${esc(d.id)}','approve','${esc(o.orderId)}','${esc(d.wallet||'').replace(/'/g,"")}',${Number(d.amount)||0})">✅ Подтвердить → в Кассу</button>
          <button type="button" class="btn btn-danger" style="padding:3px 8px;font-size:11px" onclick="respondDepositFromOrderDrawer('${esc(d.id)}','reject','${esc(o.orderId)}')">❌ Не поступило</button>
        </div>`
      : '';
    return `<div style="padding:4px 0;border-bottom:1px solid #FDE68A;font-size:12px">
      <div><b>${esc(d.id)}</b> • <b>${fmt(d.amount)} сом</b> → ${esc(d.wallet)} • <span style="font-weight:700;color:${stCol}">${stTxt}</span></div>
      <div style="font-size:11px;color:#5F6D79;margin-top:1px">Оформил: ${esc(d.requesterFio || '—')} (${esc(d.createdAt || '')})${recLink}</div>
      ${btns}
    </div>`;
  }).join('')}</div>` : '';
  const baseStatuses = ['Новый','Предоплата','Оплачено','Зеро','Мадал','Отгружен','Частично отгружен','Доставлен','Доставлен и оплачен','Отмена','Возврат / Брак'];
  const dictStatuses = (STATE.dicts && Array.isArray(STATE.dicts.orderStatuses)) ? STATE.dicts.orderStatuses : [];
  const statuses = Array.from(new Set([
    ...(o.status ? [o.status] : []),
    ...baseStatuses,
    ...dictStatuses
  ].filter(Boolean)));
  const payTypes = (STATE.dicts && STATE.dicts.payTypes) || ['Выкуп','Наличные','Перевод (МБанк / О! / Оптима)','Рассрочка (Зеро)','Рассрочка (Мадал)','Безнал по р/с (ОсОО / ИП)'];
  const empListAdm = Array.from(new Set([
    ...(o.manager ? [o.manager] : []),
    ...((STATE.dicts && Array.isArray(STATE.dicts.employees)) ? STATE.dicts.employees.map(e => (e && e.fio) ? e.fio : String(e || '')).filter(Boolean) : [])
  ]));
  const admHtml = isAdm ? `
    <div class="doc-card doc-edit-card">
      <div class="doc-card-title">✏️ Правка заказа (с защитой [LOCK_MS])</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px">
        <label style="font-size:11px">Сумма<input id="ao-sum" class="inp" type="number" style="width:100%" value="${Math.round(o.sum||0)}"></label>
        <label style="font-size:11px">Комиссия банка (из Кассы)<input id="ao-fee" class="inp" type="number" step="any" style="width:100%;background:#F1F5F9;color:#64748B" value="${Math.round(o.bankFee||0)}" readonly title="Комиссия меняется только в проводке Кассы и автоматически обновляется здесь"></label>
        <label style="font-size:11px">Статус<select id="ao-st" class="inp" style="width:100%">${statuses.map(s=>`<option${s===o.status?' selected':''}>${esc(s)}</option>`).join('')}</select></label>
        <label style="font-size:11px">Тип оплаты<select id="ao-pt" class="inp" style="width:100%" onchange="onAdminOrderPayTypeChange()">${payTypes.map(s=>`<option${s===o.payType?' selected':''}>${esc(s)}</option>`).join('')}</select></label>
        <label style="font-size:11px">Клиент<input id="ao-cli" class="inp" style="width:100%" value="${esc(o.client||'')}"></label>
        <label style="font-size:11px">Телефон<input id="ao-ph" class="inp" style="width:100%" value="${esc(o.phone||'')}"></label>
      </div>
      <label style="font-size:11px;display:block;margin-top:5px">👤 Менеджер заказа<select id="ao-mgr" class="inp" style="width:100%">${empListAdm.map(m=>`<option${m===o.manager?' selected':''}>${esc(m)}</option>`).join('')}</select></label>
      <label style="font-size:11px;display:block;margin-top:5px">Адрес<input id="ao-addr" class="inp" style="width:100%" value="${esc(o.address||'')}"></label>
      <label style="font-size:11px;display:block;margin-top:5px">💬 Комментарий к заказу<textarea id="ao-comment" class="inp" rows="2" style="width:100%;font-family:inherit">${esc(o.msComment||'')}</textarea></label>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:5px">
        <label style="font-size:11px;flex:1;min-width:160px">📷 Фото чека<input id="ao-file" type="file" accept="image/*" style="width:100%;margin-top:2px;font-size:11px"></label>
        <button type="button" class="btn" style="font-size:11px;padding:3px 8px;margin-top:12px" onclick="runCashReceiptOcrUi('ao-file','ao-sum','','ao-ocr-box')">🔍 OCR</button>
      </div>
      <div id="ao-ocr-box" style="margin-top:3px"></div>
      <label style="display:flex;align-items:center;gap:5px;font-size:11px;font-weight:700;margin-top:5px"><input type="checkbox" id="ao-resetbp"> Сбросить ошибочный префикс оплаты МС (чистая SUMIFS)</label>
      <label style="font-size:11px;display:block;margin-top:5px">Причина правки / отмены дубля<input id="ao-reason" class="inp" style="width:100%" placeholder="Например: правка суммы или дубль МС-02685"></label>
      <div style="display:flex;gap:5px;margin-top:7px;flex-wrap:wrap">
        <button class="btn btn-primary" style="flex:1;padding:5px 9px;font-size:12px" onclick="saveAdminEditOrder('${esc(o.orderId)}', true)">💾 Сохранить и закрыть</button>
        <button class="btn" style="padding:5px 9px;font-size:12px" onclick="saveAdminEditOrder('${esc(o.orderId)}', false)">💾 Сохранить</button>
        <button class="btn btn-danger" style="padding:5px 9px;font-size:12px" onclick="cancelDupOrderErp('${esc(o.orderId)}')">🚫 Дубль → Отмена</button>
      </div>
    </div>` : '';

  const stageChips = ['Новый','Подготовка и выдача','Ожидает оплату / Рассрочка','Выдан','Закрыт','Отменён / Возврат']
    .map(st => `<button class="chip" style="padding:2px 7px;font-size:10.5px" onclick="moveOrderStage('${esc(o.orderId)}','${st}')">${st}</button>`).join('');

  const moves = Array.isArray(o.stockMovements) ? o.stockMovements : [];
  const logs = Array.isArray(o.logistics) ? o.logistics : [];
  const docs = Array.isArray(o.b2bDocs) ? o.b2bDocs : [];
  const paysArr = Array.isArray(o.payments) ? o.payments : [];
  const linkedOrders = Array.isArray(o.linkedOrders) ? o.linkedOrders : [];
  const linkedCount = linkedOrders.length + depReqs.length + paysArr.length + moves.length + logs.length + docs.length;
  const firstItem = (o.items && o.items[0]) || {};
  const b2bPrefillDesc = (o.items || []).map(i => i.product + (i.qty > 1 ? ' × ' + i.qty : '')).join(', ');
  const isCancSt = /^отмен/i.test(String(o.status || '').trim());
  const isRetSt = /возврат|брак/i.test(String(o.status || '').trim());
  const payBadge = isCancSt
    ? '<span class="st-pill st-red">🚫 Отменён</span>'
    : (isRetSt
      ? '<span class="st-pill st-red">↩️ Возврат / Брак</span>'
      : (Number(o.debt || 0) <= 0
        ? '<span class="st-pill st-paid">🟢 Оплачено</span>'
        : (Number(o.paid || 0) > 0 ? '<span class="st-pill st-prepay">🟠 Частично</span>' : '<span class="st-pill st-red">🔴 Не оплачено</span>')));

  const linkedOrdersBannerHtml = linkedOrders.length ? `<div class="doc-card" style="background:#EFF6FF;border-color:#93C5FD">
    <div class="doc-card-title" style="color:#1E40AF">🔗 Связанные заказы / дубликаты (${linkedOrders.length})</div>
    ${linkedOrders.map(lo => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:4px 0;border-top:1px solid #DBEAFE;font-size:12px">
      <div>
        <span class="badge" style="background:${lo.isCancelled ? '#FEE2E2' : '#DCFCE7'};color:${lo.isCancelled ? '#991B1B' : '#166534'};margin-right:5px">${esc(lo.relationLabel || 'Связанный заказ')}</span>
        <b>${esc(lo.orderId)}</b> • ${esc(lo.status || '')} • <b>${fmt(lo.sum)} сом</b>
        <div style="font-size:11px;color:#475569">${esc(lo.date || '')} • ${esc(lo.client || '')}</div>
      </div>
      <button type="button" class="btn btn-primary" style="padding:3px 9px;font-size:11px;white-space:nowrap" onclick="openOrderDrawer('${esc(lo.orderId)}')">Открыть ↗</button>
    </div>`).join('')}
  </div>` : '';

  const gridHtml = isAdm
    ? `<div class="doc-grid">
        <div>${linkedOrdersBannerHtml}${depReqHtml}${itemsCardHtml}${infoCardHtml}${paysCardHtml}${partsCardHtml}</div>
        <div>${admHtml}</div>
      </div>`
    : `<div class="doc-grid">
        <div>${linkedOrdersBannerHtml}${depReqHtml}${itemsCardHtml}${infoCardHtml}</div>
        <div>${paysCardHtml}${partsCardHtml}</div>
      </div>`;

  const linkedTreeHtml = buildOrderLinkedTreeHtmlErp(o, canCash, canReturn);

  const backToSearchBtn = (window._curOrderFromSearch && window._lastGlobalSearchRes)
    ? `<button type="button" class="btn" onclick="renderGlobalSearchResultsDrawer(window._lastGlobalSearchRes)">← К результатам «${esc(window._lastGlobalSearchRes.query || '')}» (${Number(window._lastGlobalSearchRes.totalMatches || (window._lastGlobalSearchRes.matches || []).length)})</button>`
    : '';
  openDrawer(`
    <div class="ms-doc-bar">
      ${backToSearchBtn}
      ${isAdm ? `<button type="button" class="btn btn-green" onclick="saveAdminEditOrder('${esc(o.orderId)}', false)">💾 Сохранить</button>` : ''}
      <button type="button" class="btn" onclick="closeDrawer()">Закрыть</button>
      <div class="ms-dd">
        <button type="button" class="btn" onclick="toggleMsDropdown(this)">➕ Создать документ ▾</button>
        <div class="ms-dd-menu">
          ${canCash ? `<button type="button" class="ms-dd-item" onclick="closeAllMsDropdowns();openCashInputDrawer('Приход',{article:'Оплата заказа (Розница)',counterparty:'${esc(o.orderId)}',amount:${Math.max(0,Math.round(o.debt||0))},returnOrderId:'${esc(o.orderId)}'})">💵 Входящий платёж (Касса)</button>` : ''}
          <button type="button" class="ms-dd-item" onclick="closeAllMsDropdowns();openOrderShipDrawer({id:'${esc(o.orderId)}',client:'${esc(o.client||'').replace(/'/g,"")}',address:'${esc(o.address||'').replace(/'/g,"")}',debt:${Number(o.debt)||0},items:window._curOrderObj?window._curOrderObj.items:[]})">🚚 Отгрузка со склада</button>
          ${canEditItems ? `<button type="button" class="ms-dd-item" onclick="closeAllMsDropdowns();openOrderEditItemsDrawerErp()">✏️ Изменить товары / состав заказа</button>` : ''}
          ${canReturn ? `<button type="button" class="ms-dd-item" onclick="closeAllMsDropdowns();openPartialReturnDrawer()">🔄 Возврат / обмен</button>` : ''}
          <button type="button" class="ms-dd-item" onclick="closeAllMsDropdowns();openB2BDocDrawer({orderId:'${esc(o.orderId)}',desc:'${esc(b2bPrefillDesc).replace(/'/g,"")}',qty:${Number(firstItem.qty)||1},price:${Math.round(Number(o.sum)||0)/(Number(firstItem.qty)||1)}})">📄 Счёт / Накладная юрлицу</button>
          ${!isAdm ? `<div class="ms-dd-sep"></div><button type="button" class="ms-dd-item" onclick="closeAllMsDropdowns();requestOrderEditUi('${esc(o.orderId)}')">📝 Запросить правку</button>` : ''}
        </div>
      </div>
      <button type="button" class="btn" onclick="printOrderInvoiceErp()">🖨 Печать</button>
      <div class="ms-dd">
        <button type="button" class="btn btn-primary" onclick="toggleMsDropdown(this)">📨 Отправить ▾</button>
        <div class="ms-dd-menu">
          <button type="button" class="ms-dd-item" onclick="closeAllMsDropdowns();sendOrderToTelegramErp('self')">✈️ В Telegram (себе)</button>
          <button type="button" class="ms-dd-item" onclick="closeAllMsDropdowns();openSendOrderToColleagueBoxErp()">👥 В Telegram коллеге…</button>
          <div class="ms-dd-sep"></div>
          <button type="button" class="ms-dd-item" onclick="closeAllMsDropdowns();sendOrderToWhatsAppErp()">💬 Клиенту в WhatsApp</button>
          <button type="button" class="ms-dd-item" onclick="closeAllMsDropdowns();sendOrderToEmailErp()">✉️ На почту (Email)</button>
          <div class="ms-dd-sep"></div>
          <button type="button" class="ms-dd-item" onclick="closeAllMsDropdowns();copyOrderInvoiceTextErp()">📋 Копировать накладную</button>
        </div>
      </div>
      <div style="margin-left:auto;display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11.5px;color:#475569">
        <span>👨‍💼 <b>${esc(o.manager || '—')}</b></span>
        ${payBadge}
      </div>
    </div>
    <div id="oc-tg-colleague-box" class="alert-bar hidden" style="background:#EFF6FF;border-color:#93C5FD"></div>
    <div class="doc-head">
      <div>
        <div style="font-size:15.5px;font-weight:800;line-height:1.2">Заказ ${esc(o.orderId)} <span style="font-weight:500;color:#64748B;font-size:12px">от ${esc(o.date)}</span></div>
        <div style="margin-top:2px;font-size:11.5px;color:#475569">${statusPill(o.status)} • <b>${esc(o.payType)}</b> • ${esc(o.branch || '')}</div>
      </div>
      <div class="doc-metrics">
        <div class="doc-metric"><span class="lbl">Сумма</span><span class="val">${fmt(o.sum)}</span></div>
        <div class="doc-metric"><span class="lbl">Оплачено</span><span class="val" style="color:var(--green)">${fmt(o.paid)}</span></div>
        <div class="doc-metric"><span class="lbl">Долг</span><span class="val" style="color:${o.debt>0?'var(--red)':'var(--green)'}">${o.debt>0?fmt(o.debt):'0 ✅'}</span></div>
      </div>
    </div>
    <div class="ms-tabs">
      <button type="button" class="ms-tab active" data-octab="main" onclick="switchOrderCardTabErp('main')">Главная</button>
      <button type="button" class="ms-tab" data-octab="linked" onclick="switchOrderCardTabErp('linked')">🔗 Связанные документы (${linkedCount})</button>
      <button type="button" class="ms-tab" data-octab="chat" onclick="switchOrderCardTabErp('chat')">💬 Обсуждение<span id="oc-chat-cnt"></span></button>
    </div>
    <div id="oc-tab-main">
      <div class="doc-actions-bar">${stageChips}</div>
      ${gridHtml}
    </div>
    <div id="oc-tab-linked" class="hidden">
      ${linkedTreeHtml}
    </div>
    <div id="oc-tab-chat" class="hidden" data-order-id="${esc(o.orderId)}" data-order-title="${esc('Заказ ' + o.orderId + (o.client ? (' — ' + o.client) : ''))}"></div>
  `);
  if (window._pendingOrderCardTab === 'chat') {
    window._pendingOrderCardTab = null;
    switchOrderCardTabErp('chat');
  }
}

function toggleMsDropdown(btn) {
  const wrap = btn && btn.closest('.ms-dd');
  if (!wrap) return;
  const wasOpen = wrap.classList.contains('open');
  closeAllMsDropdowns();
  if (!wasOpen) wrap.classList.add('open');
}

function closeAllMsDropdowns() {
  document.querySelectorAll('.ms-dd.open').forEach(el => el.classList.remove('open'));
}

function switchOrderCardTabErp(tab) {
  document.querySelectorAll('.ms-tab[data-octab]').forEach(el => el.classList.toggle('active', el.dataset.octab === tab));
  const m = document.getElementById('oc-tab-main');
  const l = document.getElementById('oc-tab-linked');
  const c = document.getElementById('oc-tab-chat');
  if (m) m.classList.toggle('hidden', tab !== 'main');
  if (l) l.classList.toggle('hidden', tab !== 'linked');
  if (c) {
    c.classList.toggle('hidden', tab !== 'chat');
    if (tab === 'chat' && typeof mountErpDocChat === 'function') {
      const oid = c.dataset.orderId || '';
      const ttl = c.dataset.orderTitle || ('Заказ ' + oid);
      if (oid && (!ERP_CHAT_STATE.activeDoc || ERP_CHAT_STATE.activeDoc.refId !== oid || ERP_CHAT_STATE.activeDoc.containerId !== 'oc-tab-chat')) {
        mountErpDocChat('oc-tab-chat', 'order', oid, ttl);
      }
    }
  }
}

function buildOrderLinkedTreeHtmlErp(o, canCash, canReturn) {
  const linkedOrders = Array.isArray(o.linkedOrders) ? o.linkedOrders : [];
  const depReqs = Array.isArray(o.depositRequests) ? o.depositRequests : [];
  const pays = Array.isArray(o.payments) ? o.payments : [];
  const moves = Array.isArray(o.stockMovements) ? o.stockMovements : [];
  const logs = Array.isArray(o.logistics) ? o.logistics : [];
  const docs = Array.isArray(o.b2bDocs) ? o.b2bDocs : [];
  const rootBarCls = /отмен|возврат|брак/i.test(o.status || '') ? 'ms-bar-red' : (Number(o.debt || 0) <= 0 ? 'ms-bar-green' : 'ms-bar-orange');

  const nodeCard = (opts) => `
    <div class="ms-node${opts.onClick ? ' clickable' : ''}"${opts.onClick ? ` onclick="${opts.onClick}"` : ''}>
      <div class="ms-node-body">
        <div class="ms-node-type">${opts.icon || '📄'} ${esc(opts.type)}</div>
        <div class="ms-node-id">${esc(opts.title)}</div>
        ${opts.meta ? `<div class="ms-node-meta">${opts.meta}</div>` : ''}
        ${opts.sum ? `<div class="ms-node-sum">${opts.sum}</div>` : ''}
        ${opts.extra || ''}
      </div>
      <div class="ms-node-bar ${opts.barCls || 'ms-bar-blue'}">${esc(opts.badge || '')}</div>
    </div>`;

  const groups = [];
  if (linkedOrders.length) {
    groups.push(`<div class="ms-tree-group"><div class="ms-tree-group-title">Связанные заказы / дубликаты (${linkedOrders.length})</div><div class="ms-tree-nodes">
      ${linkedOrders.map(lo => nodeCard({
        icon: lo.isCancelled ? '🚫' : '🔗',
        type: lo.relationLabel || 'Связанный заказ',
        title: lo.orderId,
        meta: `${esc(lo.date || '')} • ${esc(lo.client || '')}`,
        sum: `${fmt(lo.sum)} сом`,
        barCls: lo.isCancelled ? 'ms-bar-red' : (Number(lo.debt || 0) <= 0 ? 'ms-bar-green' : 'ms-bar-orange'),
        badge: lo.status || 'Новый',
        onClick: `openOrderDrawer('${esc(lo.orderId)}')`,
        extra: `<div style="margin-top:3px;font-size:10.5px;color:var(--blue);font-weight:700">Открыть заказ ↗</div>`
      })).join('')}
    </div></div>`);
  }
  if (depReqs.length) {
    groups.push(`<div class="ms-tree-group"><div class="ms-tree-group-title">Заявки на задаток / оплату (ПД-*, ${depReqs.length})</div><div class="ms-tree-nodes">
      ${depReqs.map(d => nodeCard({
        icon: d.status === 'PENDING' ? '⏳' : (d.status === 'APPROVED' ? '✅' : '❌'),
        type: 'Заявка на оплату',
        title: d.id,
        meta: `${esc(d.createdAt || '')} • ${esc(d.wallet)}`,
        sum: `${fmt(d.amount)} сом`,
        barCls: d.status === 'APPROVED' ? 'ms-bar-green' : (d.status === 'REJECTED' ? 'ms-bar-red' : 'ms-bar-orange'),
        badge: d.status === 'PENDING' ? 'Ждёт кассира' : (d.status === 'APPROVED' ? 'Подтверждена' : 'Отклонена'),
        extra: d.receiptUrl ? `<div style="margin-top:3px"><a href="${esc(d.receiptUrl)}" target="_blank" rel="noopener" style="color:var(--blue);font-size:10.5px;font-weight:700" onclick="event.stopPropagation()">🧾 Фото чека</a></div>` : ''
      })).join('')}
    </div></div>`);
  }
  if (pays.length) {
    groups.push(`<div class="ms-tree-group"><div class="ms-tree-group-title">Входящие платежи и возвраты (База_Касса, ${pays.length})</div><div class="ms-tree-nodes">
      ${pays.map(p => {
        const isRet = p.article === 'Возврат покупателю';
        return nodeCard({
          icon: p.isStop ? '🚫' : (isRet ? '↩️' : '💰'),
          type: isRet ? 'Возврат денег' : 'Входящий платёж',
          title: `Стр. ${p.row} • ${p.wallet}`,
          meta: `${esc(p.date || '')}${p.author ? ' • ' + esc(p.author) : ''}`,
          sum: `${isRet ? '−' : '+'}${fmt(p.amount)} сом`,
          barCls: p.isStop ? 'ms-bar-red' : (isRet ? 'ms-bar-orange' : 'ms-bar-green'),
          badge: p.isStop ? 'СТОП' : (p.article || p.type),
          onClick: (canCash && !p.isStop) ? `openCashEditDrawer(${Number(p.row)})` : '',
          extra: p.receiptUrl ? `<div style="margin-top:3px"><a href="${esc(p.receiptUrl)}" target="_blank" rel="noopener" style="color:var(--blue);font-size:10.5px;font-weight:700" onclick="event.stopPropagation()">🧾 Фото чека</a></div>` : ''
        });
      }).join('')}
    </div></div>`);
  }
  if (moves.length) {
    groups.push(`<div class="ms-tree-group"><div class="ms-tree-group-title">Складские отгрузки и возвраты (База_Склад, ${moves.length})</div><div class="ms-tree-nodes">
      ${moves.map(m => {
        const isRet = /возврат/i.test(m.opType || '');
        return nodeCard({
          icon: isRet ? '📦↩️' : '📤',
          type: m.opType || 'Движение склада',
          title: m.docId || `Стр. ${m.row}`,
          meta: `${esc(m.date || '')} • ${esc(m.branch)}`,
          sum: `${esc(m.product)} × ${m.qty}`,
          barCls: isRet ? 'ms-bar-orange' : 'ms-bar-blue',
          badge: m.sumKgs ? `${fmt(m.sumKgs)} сом` : (isRet ? 'Возврат' : 'Отгружено')
        });
      }).join('')}
    </div></div>`);
  }
  if (logs.length) {
    groups.push(`<div class="ms-tree-group"><div class="ms-tree-group-title">Доставка и выкупы (База_Логистика, ${logs.length})</div><div class="ms-tree-nodes">
      ${logs.map(lg => nodeCard({
        icon: '🚚',
        type: 'Рейс / доставка',
        title: lg.carrier || 'Перевозчик',
        meta: `${esc(lg.date || '')}${lg.destination ? ' • ' + esc(lg.destination) : ''}`,
        sum: lg.deliveryCost > 0 ? `Дорога: ${fmt(lg.deliveryCost)} сом` : (lg.cashHolder || ''),
        barCls: /доставлен/i.test(lg.status || '') ? 'ms-bar-green' : (/возврат|отмен/i.test(lg.status || '') ? 'ms-bar-red' : 'ms-bar-blue'),
        badge: lg.status || 'В пути'
      })).join('')}
    </div></div>`);
  }
  if (docs.length) {
    groups.push(`<div class="ms-tree-group"><div class="ms-tree-group-title">Документы юрлицам (${docs.length})</div><div class="ms-tree-nodes">
      ${docs.map(d => nodeCard({
        icon: '📄',
        type: d.docType || 'Документ юрлицу',
        title: d.docId,
        meta: `${esc(d.date || '')} • ${esc(d.counterparty || '')}`,
        sum: `${fmt(d.sum)} сом`,
        barCls: 'ms-bar-blue',
        badge: d.docStatus || 'Сформирован',
        extra: d.pdfUrl ? `<div style="margin-top:3px"><a href="${esc(d.pdfUrl)}" target="_blank" rel="noopener" style="color:var(--blue);font-size:10.5px;font-weight:700" onclick="event.stopPropagation()">📄 Открыть PDF ↗</a></div>` : ''
      })).join('')}
    </div></div>`);
  }

  return `
    <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px">
      ${canCash ? `<button type="button" class="btn btn-green" onclick="openCashInputDrawer('Приход',{article:'Оплата заказа (Розница)',counterparty:'${esc(o.orderId)}',amount:${Math.max(0,Math.round(o.debt||0))},returnOrderId:'${esc(o.orderId)}'})">➕ Принять оплату</button>` : ''}
      <button type="button" class="btn btn-primary" onclick="openOrderShipDrawer({id:'${esc(o.orderId)}',client:'${esc(o.client||'').replace(/'/g,"")}',address:'${esc(o.address||'').replace(/'/g,"")}',debt:${Number(o.debt)||0},items:window._curOrderObj?window._curOrderObj.items:[]})">➕ Отгрузить</button>
      ${canReturn ? `<button type="button" class="btn" onclick="openPartialReturnDrawer()">➕ Возврат / обмен</button>` : ''}
    </div>
    <div class="ms-tree">
      <div class="ms-node ms-root">
        <div class="ms-node-body">
          <div class="ms-node-type">📦 Заказ покупателя</div>
          <div class="ms-node-id">${esc(o.orderId)}</div>
          <div class="ms-node-meta">${esc(o.date || '')} • ${esc(o.client || '—')}</div>
          <div class="ms-node-sum">${fmt(o.sum)} сом</div>
        </div>
        <div class="ms-node-bar ${rootBarCls}">${esc(o.status || 'Новый')}</div>
      </div>
      ${groups.length ? groups.join('') : '<div class="ms-tree-group"><div class="card" style="color:var(--muted);font-size:12px">Связанных документов (оплат, отгрузок, рейсов, B2B) пока нет.</div></div>'}
    </div>`;
}

function buildOrderInvoicePlainText(o) {
  if (!o) return '';
  const items = (o.items || []).map((i, idx) => `${idx + 1}. ${i.product} — ${i.qty} шт. × ${fmt(i.price)} = ${fmt(i.lineSum)} сом`);
  return [
    `ЭЛТОЙ СТРОЙ — Заказ ${o.orderId}`,
    `Дата: ${o.date || '—'} | Точка: ${o.branch || '—'}`,
    `Статус: ${o.status || '—'} | Оплата: ${o.payType || '—'}`,
    `Клиент: ${o.client || '—'}${o.phone ? ' (' + o.phone + ')' : ''}`,
    o.address && o.address !== '-' ? `Адрес: ${o.address}` : '',
    o.manager ? `Менеджер: ${o.manager}` : '',
    '',
    'Состав заказа:',
    ...(items.length ? items : ['—']),
    '',
    `ИТОГО: ${fmt(o.sum)} сом`,
    `Оплачено: ${fmt(o.paid)} сом`,
    `Остаток долга: ${Number(o.debt || 0) > 0 ? fmt(o.debt) + ' сом' : '0 сом'}`
  ].filter(Boolean).join('\n');
}

function printOrderInvoiceErp() {
  const o = window._curOrderObj; if (!o) return;
  const rowsHtml = (o.items || []).map((it, i) => `<tr><td>${i + 1}</td><td>${esc(it.product)}</td><td style="text-align:center">${it.qty}</td><td style="text-align:right">${fmt(it.price)}</td><td style="text-align:right"><b>${fmt(it.lineSum)}</b></td></tr>`).join('');
  const html = `<!DOCTYPE html><html lang="ru"><head><meta charset="UTF-8"><title>Заказ ${esc(o.orderId)}</title>
    <style>body{font-family:Arial,sans-serif;padding:24px;color:#111;font-size:13px}h1{font-size:18px;margin:0 0 6px}table{width:100%;border-collapse:collapse;margin:14px 0}th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left}th{background:#f1f5f9}.tot{text-align:right;font-size:14px;margin-top:6px}@media print{button{display:none}}</style>
    </head><body>
    <button onclick="window.print()" style="float:right;padding:6px 12px;cursor:pointer">🖨 Печать</button>
    <h1>ЭЛТОЙ СТРОЙ — Заказ покупателя ${esc(o.orderId)}</h1>
    <div>Дата: <b>${esc(o.date || '—')}</b> • Точка: <b>${esc(o.branch || '—')}</b> • Статус: <b>${esc(o.status || '—')}</b></div>
    <div>Клиент: <b>${esc(o.client || '—')}</b> ${o.phone ? '(' + esc(o.phone) + ')' : ''} • Адрес: ${esc(o.address || '—')}</div>
    <div>Менеджер: ${esc(o.manager || '—')} • Тип оплаты: ${esc(o.payType || '—')}</div>
    <table><thead><tr><th>#</th><th>Товар</th><th style="text-align:center">Кол-во</th><th style="text-align:right">Цена</th><th style="text-align:right">Сумма</th></tr></thead><tbody>${rowsHtml}</tbody></table>
    <div class="tot">ИТОГО: <b>${fmt(o.sum)} сом</b></div>
    <div class="tot">Оплачено: <b>${fmt(o.paid)} сом</b></div>
    <div class="tot">Остаток долга: <b>${Number(o.debt || 0) > 0 ? fmt(o.debt) + ' сом' : '0 сом'}</b></div>
    ${o.msComment ? `<div style="margin-top:12px;padding:8px;border:1px solid #e2e8f0;background:#f8fafc">Комментарий: ${esc(o.msComment)}</div>` : ''}
    <div style="margin-top:28px;display:flex;justify-content:space-between"><span>Отпустил: ________________</span><span>Получил: ________________</span></div>
    </body></html>`;
  const w = window.open('', '_blank', 'width=820,height=640');
  if (w) { w.document.open(); w.document.write(html); w.document.close(); setTimeout(() => { try { w.print(); } catch (e) {} }, 250); }
  else { openDrawer(`<div style="margin-bottom:8px" class="no-print"><button class="btn btn-primary" onclick="window.print()">🖨 Печать</button> <button class="btn" onclick="openOrderDrawer('${esc(o.orderId)}')">← К заказу</button></div><div class="card"><h1>ЭЛТОЙ СТРОЙ — ${esc(o.orderId)}</h1><table style="margin:8px 0"><thead><tr><th>#</th><th>Товар</th><th>Кол</th><th>Цена</th><th>Сумма</th></tr></thead><tbody>${rowsHtml}</tbody></table><b>Итого: ${fmt(o.sum)} с • Оплачено: ${fmt(o.paid)} с • Долг: ${fmt(o.debt)} с</b></div>`); }
}

async function sendOrderToTelegramErp(mode, targetFio, note) {
  const o = window._curOrderObj; if (!o) return;
  const r = await rpc('sendOrderCardToTelegramV57', STATE.uid, { orderId: o.orderId, mode: mode || 'self', targetFio: targetFio || '', note: note || '' });
  alert((r && r.message) || 'Готово');
  if (r && r.ok) {
    const box = document.getElementById('oc-tg-colleague-box');
    if (box) box.classList.add('hidden');
  }
}

async function openSendOrderToColleagueBoxErp() {
  const box = document.getElementById('oc-tg-colleague-box');
  if (!box) return;
  box.classList.remove('hidden');
  box.innerHTML = '⏳ Загружаем сотрудников с Telegram...';
  const r = await rpc('getTelegramColleaguesV57', STATE.uid);
  if (!r || !r.ok || !(r.colleagues || []).length) {
    box.innerHTML = `⚠️ ${esc((r && r.message) || 'Нет сотрудников с Telegram ID.')} <button class="cbtn" onclick="document.getElementById('oc-tg-colleague-box').classList.add('hidden')">✕</button>`;
    return;
  }
  box.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center">
    <b>👥 Отправить в TG:</b>
    <select id="oc-tg-fio" class="inp" style="min-width:190px">${r.colleagues.map(c => `<option value="${esc(c.fio)}">${esc(c.fio)} (${esc(c.role)})</option>`).join('')}</select>
    <input id="oc-tg-note" class="inp" style="flex:1;min-width:160px" placeholder="Короткое примечание (необяз.)">
    <button type="button" class="btn btn-primary" onclick="sendOrderToTelegramErp('colleague',document.getElementById('oc-tg-fio').value,document.getElementById('oc-tg-note').value)">✈️ Отправить</button>
    <button type="button" class="btn" onclick="document.getElementById('oc-tg-colleague-box').classList.add('hidden')">✕</button>
  </div>`;
}

function sendOrderToWhatsAppErp() {
  const o = window._curOrderObj; if (!o) return;
  const txt = buildOrderInvoicePlainText(o);
  const ph = String(o.phone || '').replace(/\D/g, '');
  const d = ph.length === 10 && ph.startsWith('0') ? '996' + ph.slice(1) : (ph.length === 9 ? '996' + ph : ph);
  const url = d ? `https://wa.me/${d}?text=${encodeURIComponent(txt)}` : `https://wa.me/?text=${encodeURIComponent(txt)}`;
  window.open(url, '_blank');
}

function sendOrderToEmailErp() {
  const o = window._curOrderObj; if (!o) return;
  const txt = buildOrderInvoicePlainText(o);
  const subj = `Элтой Строй — Заказ ${o.orderId} (${fmt(o.sum)} сом)`;
  location.href = `mailto:?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(txt)}`;
}

function copyOrderInvoiceTextErp() {
  const o = window._curOrderObj; if (!o) return;
  const txt = buildOrderInvoicePlainText(o);
  navigator.clipboard.writeText(txt).then(() => alert('✅ Накладная заказа скопирована!')).catch(() => prompt('Скопируйте накладную:', txt));
}

async function respondDepositFromOrderDrawer(reqId, act, orderId, walletOpt, amountOpt) {
  if (/^rej/i.test(String(act || '')) && !window.confirm('Вы уверены, что хотите отклонить заявку на задаток ' + reqId + '?')) return;
  let bankFeeArg;
  if (/^app|^ok/i.test(String(act || '')) && /мадал|ab\s*business|абанк|рассроч/i.test(String(walletOpt || ''))) {
    const amt = Math.max(0, Number(amountOpt) || 0);
    const pt = String((window._curOrderObj && window._curOrderObj.payType) || '').toLowerCase();
    let defPct = /мадал/i.test(String(walletOpt || '') + ' ' + pt) ? 5 : 0;
    if (/зеро\s*12|12\s*м/.test(pt)) defPct = 15;
    else if (/зеро\s*6|6\s*м/.test(pt)) defPct = 10;
    else if (/зеро\s*3|3\s*м/.test(pt)) defPct = 5;
    const defFee = Math.round(amt * defPct / 100);
    const rawFee = prompt(
      `Комиссия банка по заявке ${reqId} (${walletOpt}, ${fmt(amt)} сом):\n` +
      `• Мадал / Зеро 3м = 5% (${fmt(Math.round(amt * 0.05))} сом)\n` +
      `• Зеро 6м = 10% (${fmt(Math.round(amt * 0.10))} сом) | Зеро 12м = 15% (${fmt(Math.round(amt * 0.15))} сом)\n` +
      `Оставьте 0, если комиссии нет:`,
      String(defFee)
    );
    if (rawFee === null) return;
    bankFeeArg = Math.max(0, Number(String(rawFee).replace(/[^\d.,]/g, '').replace(',', '.')) || 0);
  }
  const r = await rpc('respondDepositConfirmRequest', STATE.uid, reqId, act, bankFeeArg);
  alert((r && r.message) || 'Готово');
  if (r && r.ok) {
    openOrderDrawer(orderId);
    refreshCurrentPage();
  }
}

function openPartialReturnDrawer() {
  const o = window._curOrderObj; if (!o) return;
  const items = o.items || [];
  const rawWallets = (STATE.dicts && (STATE.dicts.allWallets || STATE.dicts.wallets)) || ['Наличка Бишкек', 'Наличка Ош'];
  const wallets = (typeof cleanFormWallets === 'function') ? cleanFormWallets(rawWallets) : rawWallets;
  const retBranches = ['Бишкек — Склад №1', 'Бишкек — Магазин №1', 'Ош — Склад №2'];
  const defRetBranch = retBranches.includes(o.branch) ? o.branch : 'Бишкек — Склад №1';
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
      <datalist id="erp-ret-prods-dl">${((STATE.dicts && Array.isArray(STATE.dicts.products)) ? STATE.dicts.products : []).map(p => `<option value="${esc(p)}"></option>`).join('')}</datalist>
      <input id="pr-ex-prod" class="inp" list="erp-ret-prods-dl" style="width:100%;margin-bottom:4px" placeholder="Выберите товар из каталога или начните вводить..." oninput="onPartialReturnExProdInput(this.value)">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
        <input id="pr-ex-qty" class="inp" type="number" min="0" value="0" placeholder="Кол-во">
        <input id="pr-ex-price" class="inp" type="number" min="0" value="0" placeholder="Цена за шт">
      </div>
    </div>
    <label style="display:flex;gap:6px;align-items:center;margin-bottom:8px;font-weight:700"><input type="checkbox" id="pr-tostk" checked> Оприходовать возвращённый товар обратно на склад</label>
    <label style="display:block;margin-bottom:8px;font-weight:700">Склад возврата
      <select id="pr-ret-branch" class="inp" style="width:100%">${retBranches.map(b => `<option${b === defRetBranch ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select>
    </label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px">
      <input id="pr-ref-amt" class="inp" type="number" min="0" placeholder="Возврат денег клиенту (сом)">
      <select id="pr-ref-wal" class="inp"><option value="">Без возврата денег</option>${wallets.map(w => `<option>${esc(w)}</option>`).join('')}</select>
    </div>
    <input id="pr-reason" class="inp" style="width:100%;margin-bottom:10px" placeholder="* Причина возврата / обмена">
    <button class="btn btn-primary" style="width:100%" onclick="submitPartialReturnUi()">✅ Провести возврат / обмен</button>
  `);
}

function onPartialReturnExProdInput(val) {
  const hints = (STATE.dicts && STATE.dicts.priceHints) || {};
  const info = hints[String(val || '').trim()];
  if (info) {
    const pEl = document.getElementById('pr-ex-price');
    const qEl = document.getElementById('pr-ex-qty');
    const defP = Number(info.max || info.retail || info.min || 0);
    if (pEl && defP > 0 && !(Number(pEl.value) > 0)) pEl.value = String(Math.round(defP));
    if (qEl && !(Number(qEl.value) > 0)) qEl.value = '1';
  }
}

function openOrderEditItemsDrawerErp() {
  const o = window._curOrderObj;
  if (!o || !o.row) { alert('Сначала откройте карточку заказа.'); return; }
  const prods = (STATE.dicts && Array.isArray(STATE.dicts.products)) ? STATE.dicts.products : [];
  const payTypes = (STATE.dicts && Array.isArray(STATE.dicts.payTypes)) ? STATE.dicts.payTypes : ['Выкуп (курьер / такси)', 'Наличные', 'Перевод (МБанк / О! / Оптима)', 'Рассрочка (Зеро 3 мес)', 'Рассрочка (Зеро 6 мес)', 'Рассрочка (Зеро 12 мес)', 'Рассрочка (Мадал)', 'Безнал по р/с (ОсОО / ИП)'];
  const items = (Array.isArray(o.items) && o.items.length) ? o.items : [{ product: o.product || '', qty: Number(o.qty) || 1, price: Math.round((Number(o.sum) || 0) / Math.max(1, Number(o.qty) || 1)) }];
  window._erpEditOrderSeq = 0;
  openDrawer(`
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
      <h2>✏️ Изменить товары и состав (${esc(o.orderId)})</h2>
      <button type="button" class="btn" onclick="openOrderDrawer('${esc(o.orderId)}')">← К заказу</button>
    </div>
    <datalist id="erp-edit-ord-prods-dl">${prods.map(p => `<option value="${esc(p)}"></option>`).join('')}</datalist>
    <div class="doc-card">
      <div class="doc-card-title" style="display:flex;justify-content:space-between;align-items:center">
        <span>📦 Позиции заказа</span>
        <button type="button" class="btn btn-primary" style="padding:3px 9px;font-size:11.5px" onclick="addOrderEditItemRowErp()">➕ Добавить товар</button>
      </div>
      <div id="oei-rows"></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
      <label style="font-size:11.5px;font-weight:700">Итого сумма заказа (сом) *
        <input id="oei-total" class="inp" type="number" min="1" step="any" style="width:100%;font-weight:800" value="${Math.round(o.sum || 0)}">
      </label>
      <label style="font-size:11.5px;font-weight:700">Тип оплаты
        <select id="oei-paytype" class="inp" style="width:100%">
          ${Array.from(new Set([o.payType, ...payTypes].filter(Boolean))).map(pt => `<option${pt === o.payType ? ' selected' : ''}>${esc(pt)}</option>`).join('')}
        </select>
      </label>
    </div>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:8px">Адрес доставки
      <input id="oei-addr" class="inp" style="width:100%" value="${esc(o.address || '')}">
    </label>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:10px">* Причина изменения заказа
      <input id="oei-reason" class="inp" style="width:100%" placeholder="Например: клиент выбрал другой товар / изменил количество">
    </label>
    <div style="display:flex;gap:8px">
      <button type="button" id="oei-save-btn" class="btn btn-green" style="flex:1" onclick="submitOrderEditItemsErp()">💾 Сохранить изменения</button>
      <button type="button" class="btn" onclick="openOrderDrawer('${esc(o.orderId)}')">Отмена</button>
    </div>
  `);
  items.forEach(it => addOrderEditItemRowErp(it));
}

function addOrderEditItemRowErp(preset) {
  const wrap = document.getElementById('oei-rows');
  if (!wrap) return;
  const seq = ++window._erpEditOrderSeq;
  const p = (preset && preset.product) || '';
  const q = (preset && Number(preset.qty) > 0) ? Number(preset.qty) : 1;
  const pr = (preset && Number(preset.price) > 0) ? Math.round(Number(preset.price)) : '';
  const div = document.createElement('div');
  div.className = 'oei-row';
  div.style.cssText = 'display:grid;grid-template-columns:1fr 72px 100px 32px;gap:6px;align-items:center;margin-bottom:6px';
  div.innerHTML = `
    <input id="oei-p-${seq}" class="inp oei-prod" list="erp-edit-ord-prods-dl" value="${esc(p)}" placeholder="Товар из каталога..." oninput="onOrderEditProdInputErp(${seq})">
    <input id="oei-q-${seq}" class="inp oei-qty" type="number" min="1" step="1" value="${q}" placeholder="Кол-во" oninput="recalcOrderEditTotalErp()">
    <input id="oei-pr-${seq}" class="inp oei-price" type="number" min="0" step="any" value="${pr}" placeholder="Цена" oninput="recalcOrderEditTotalErp()">
    <button type="button" class="btn btn-danger" style="padding:4px 6px" title="Удалить позицию" onclick="removeOrderEditItemRowErp(this)">✕</button>
  `;
  wrap.appendChild(div);
}

function removeOrderEditItemRowErp(btn) {
  const wrap = document.getElementById('oei-rows');
  if (!wrap || wrap.children.length <= 1) { alert('В заказе должна остаться минимум 1 позиция.'); return; }
  const r = btn.closest('.oei-row');
  if (r) r.remove();
  recalcOrderEditTotalErp();
}

function onOrderEditProdInputErp(seq) {
  const pEl = document.getElementById('oei-p-' + seq);
  const prEl = document.getElementById('oei-pr-' + seq);
  if (!pEl || !prEl) return;
  const hints = (STATE.dicts && STATE.dicts.priceHints) || {};
  const info = hints[String(pEl.value || '').trim()];
  if (info) {
    const defP = Number(info.max || info.retail || info.min || 0);
    if (defP > 0) prEl.value = String(Math.round(defP));
  }
  recalcOrderEditTotalErp();
}

function recalcOrderEditTotalErp() {
  const rows = document.querySelectorAll('#oei-rows .oei-row');
  let sum = 0;
  rows.forEach(r => {
    const q = Number(r.querySelector('.oei-qty').value) || 0;
    const pr = Number(r.querySelector('.oei-price').value) || 0;
    sum += q * pr;
  });
  const tot = document.getElementById('oei-total');
  if (tot && sum > 0) tot.value = String(Math.round(sum));
}

async function submitOrderEditItemsErp() {
  const o = window._curOrderObj;
  if (!o || !o.row) return;
  const items = [];
  document.querySelectorAll('#oei-rows .oei-row').forEach(r => {
    const product = String(r.querySelector('.oei-prod').value || '').trim();
    const qty = Number(r.querySelector('.oei-qty').value) || 0;
    const price = Number(r.querySelector('.oei-price').value) || 0;
    if (product && qty > 0) items.push({ product, qty, price });
  });
  if (!items.length) { alert('Добавьте хотя бы один товар!'); return; }
  const amount = Number((document.getElementById('oei-total') || {}).value) || 0;
  if (!(amount > 0)) { alert('Сумма заказа должна быть больше 0!'); return; }
  const reason = String((document.getElementById('oei-reason') || {}).value || '').trim();
  if (!reason) { alert('Укажите причину изменения заказа!'); document.getElementById('oei-reason').focus(); return; }
  const btn = document.getElementById('oei-save-btn');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Сохраняем...'; }
  try {
    const totalQty = items.reduce((s, it) => s + it.qty, 0);
    const r = await rpc('updateOrCancelOrder', STATE.uid, {
      row: o.row,
      orderId: o.orderId,
      action: 'edit',
      items: items,
      product: items[0].product,
      qty: totalQty,
      amount: amount,
      address: String((document.getElementById('oei-addr') || {}).value || '').trim(),
      payType: String((document.getElementById('oei-paytype') || {}).value || '').trim(),
      reason: reason
    });
    if (!r || !r.ok) { alert((r && r.message) || 'Не удалось обновить заказ'); return; }
    alert('✅ ' + (r.message || 'Заказ обновлён'));
    invalidateErpCaches(['orders']);
    openOrderDrawer(o.orderId);
    refreshCurrentPage();
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '💾 Сохранить изменения'; }
  }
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
    returnBranch: (document.getElementById('pr-ret-branch') || {}).value || o.branch || '',
    refundAmount: Number(document.getElementById('pr-ref-amt').value) || 0,
    refundWallet: document.getElementById('pr-ref-wal').value,
    reason: document.getElementById('pr-reason').value.trim()
  });
  alert(r.message || 'Готово');
  if (r.ok) { invalidateErpCaches(['orders', 'stock']); openOrderDrawer(o.orderId); refreshCurrentPage(); }
}

function onAdminOrderPayTypeChange() {
  const ptEl = document.getElementById('ao-pt');
  const feeEl = document.getElementById('ao-fee');
  if (!ptEl || !feeEl) return;
  if (typeof isInstallmentPayOrWallet === 'function' && !isInstallmentPayOrWallet(ptEl.value)) {
    feeEl.value = '0';
  }
}

async function requestOrderEditUi(oid) {
  const reason = prompt('Опишите, что нужно исправить в заказе ' + oid + ' (уйдёт руководству):');
  if (!reason || !String(reason).trim()) return;
  const r = await rpc('requestOrderEditV56', STATE.uid, { orderId: oid, reason: String(reason).trim() });
  alert((r && r.message) || 'Готово');
}

async function saveAdminEditOrder(oid, closeAfter = false) {
  const receiptBase64 = (typeof fileToBase64 === 'function') ? await fileToBase64('ao-file') : '';
  const r = await rpc('adminEditOrderV52', STATE.uid, {
    orderId: oid,
    manager: (document.getElementById('ao-mgr') || {}).value,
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
  if (r.ok) {
    invalidateErpCaches(['orders', 'crm', 'journal']);
    refreshCurrentPage();
    if (closeAfter) closeDrawer();
    else openOrderDrawer(oid);
  }
}

async function cancelDupOrderErp(oid) {
  const dupOf = prompt('Укажите номер правильного заказа (например МС-02685), дублем которого является ' + oid + ':');
  if (!dupOf) return;
  const r = await rpc('adminEditOrderV52', STATE.uid, { orderId: oid, cancelDuplicateOf: dupOf, reason: document.getElementById('ao-reason').value || 'Дубль' });
  alert(r.message || 'Готово');
  if (r.ok) { invalidateErpCaches(['orders']); closeDrawer(); refreshCurrentPage(); }
}

async function moveOrderStage(oid, st) {
  let reason = '';
  if (st === 'Отменён / Возврат') { reason = prompt('Укажите причину отмены/возврата:'); if (!reason) return; }
  const r = await rpc('moveKanbanStage', STATE.uid, { orderId: oid, toStage: st, reason });
  alert(r.ok ? `✅ ${oid} → ${st}` : r.message);
  if (r.ok) { invalidateErpCaches(['orders']); openOrderDrawer(oid); refreshCurrentPage(); }
}

// ============================================================================
// 4. ПОЛНОЦЕННАЯ CRM В СТИЛЕ amoCRM (v6.5.0: 6 СТАДИЙ + БЮДЖЕТЫ + СВЕТОФОР ЗАДАЧ + 2-КОЛОНОЧНАЯ КАРТОЧКА + КП)
// ============================================================================

function crmInitials_(fio) {
  const parts = String(fio || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function crmTaskLightLabel_(light) {
  if (light === 'red') return 'Просрочена задача / перезвон';
  if (light === 'orange') return 'Нет задачи (нужен след. шаг!)';
  if (light === 'green') return 'Задача поставлена';
  return 'Сделка закрыта';
}

function crmDefaultDueIso_(daysAhead = 0) {
  const d = new Date(Date.now() + daysAhead * 86400000);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function renderCrm(main, forceReload = false) {
  main = resolveSecPane(main, 'crm');
  if (forceReload || !window._crmCache || !window._crmCache.ok) {
    const r = await rpc('getCrmBoardV53', STATE.uid, { period: 'all', manager: 'ALL', source: 'ALL', region: 'ALL', status: 'ALL', overdueOnly: false, search: '' });
    if (!r || !r.ok) { if (!document.getElementById('crm-body')) main.innerHTML = `<div class="card">${esc((r && r.message) || 'Ошибка CRM')}</div>`; return; }
    window._crmCache = r;
  }
  const r = window._crmCache;
  const f = STATE.crmFilter;
  if (f.noTaskOnly === undefined) f.noTaskOnly = false;
  const fc = r.facets || {};
  window._crmLeadMap = {};
  (r.items || []).forEach(l => { window._crmLeadMap[l.row] = l; });

  if (!document.getElementById('crm-body')) {
    const openTasksCnt = (r.tasks || []).filter(t => t.isOpen).length;
    main.innerHTML = `
      <div class="toolbar">
        <h2 style="font-size:18px;margin-right:6px">👥 CRM • Воронка сделок</h2>
        <button class="chip ${STATE.crmView==='kanban'?'active':''}" data-cview="kanban" onclick="switchCrmView('kanban')">🧩 Воронка</button>
        <button class="chip ${STATE.crmView==='table'?'active':''}" data-cview="table" onclick="switchCrmView('table')">📊 Таблица</button>
        <button class="chip ${STATE.crmView==='tasks'?'active':''}" data-cview="tasks" onclick="switchCrmView('tasks')">☑️ Задачи <span id="crm-tasks-tab-cnt">${openTasksCnt ? '(' + openTasksCnt + ')' : ''}</span></button>
        <button class="chip ${STATE.crmView==='dash'?'active':''}" data-cview="dash" onclick="switchCrmView('dash')">📈 Дашборд CRM</button>
        <button class="btn" onclick="renderCrm(document.getElementById('main-content'), true)">↻ Обновить</button>
        <button class="btn" onclick="openCrmImportDrawer()">📥 Импорт</button>
        <button class="btn btn-primary" onclick="openLeadDrawer(null)">➕ Новая сделка</button>
      </div>
      <div class="toolbar">
        <div style="display:inline-flex;gap:4px;align-items:center">
          <input id="crm-q" class="inp" value="${esc(f.search)}" placeholder="Поиск клиента, тел., товара, тега..." style="width:205px" onkeydown="if(event.key==='Enter'){STATE.crmFilter.search=this.value;applyCrmViewLocal()}">
          <button type="button" class="btn btn-primary" onclick="STATE.crmFilter.search=document.getElementById('crm-q').value;applyCrmViewLocal()">🔍 Найти</button>
        </div>
        <select class="inp" onchange="STATE.crmFilter.period=this.value;applyCrmViewLocal()">
          <option value="today"${f.period==='today'?' selected':''}>Сегодня</option>
          <option value="7d"${f.period==='7d'?' selected':''}>7 дней</option>
          <option value="30d"${f.period==='30d'?' selected':''}>30 дней</option>
          <option value="all"${f.period==='all'?' selected':''}>Весь период</option>
        </select>
        <select class="inp" onchange="STATE.crmFilter.manager=this.value;applyCrmViewLocal()"><option value="ALL">Все менеджеры</option>${(fc.managers||[]).map(m=>`<option value="${esc(m)}"${f.manager===m?' selected':''}>${esc(m)}</option>`).join('')}</select>
        <select class="inp" onchange="STATE.crmFilter.source=this.value;applyCrmViewLocal()"><option value="ALL">Все источники</option>${(fc.sources||[]).map(m=>`<option value="${esc(m)}"${f.source===m?' selected':''}>${esc(m)}</option>`).join('')}</select>
        <select class="inp" onchange="STATE.crmFilter.region=this.value;applyCrmViewLocal()"><option value="ALL">Все регионы</option>${(fc.regions||[]).map(m=>`<option value="${esc(m)}"${f.region===m?' selected':''}>${esc(m)}</option>`).join('')}</select>
        <label style="font-size:11.5px;font-weight:700;display:flex;align-items:center;gap:4px;cursor:pointer"><input type="checkbox" ${f.overdueOnly?'checked':''} onchange="STATE.crmFilter.overdueOnly=this.checked;applyCrmViewLocal()"> 🔴 Просроч.</label>
        <label style="font-size:11.5px;font-weight:700;display:flex;align-items:center;gap:4px;cursor:pointer"><input type="checkbox" ${f.noTaskOnly?'checked':''} onchange="STATE.crmFilter.noTaskOnly=this.checked;applyCrmViewLocal()"> 🟠 Без задач</label>
      </div>
      <div id="crm-kpi" class="stat-strip"></div>
      <div id="crm-body"></div>`;
  } else {
    const cntEl = document.getElementById('crm-tasks-tab-cnt');
    if (cntEl) {
      const openTasksCnt = (r.tasks || []).filter(t => t.isOpen).length;
      cntEl.textContent = openTasksCnt ? `(${openTasksCnt})` : '';
    }
  }

  applyCrmViewLocal();
}

function switchCrmView(view) {
  STATE.crmView = view;
  document.querySelectorAll('[data-cview]').forEach(el => el.classList.toggle('active', el.dataset.cview === view));
  applyCrmViewLocal();
}

function toggleCrmSort(key) {
  const st = STATE.crmSort || { key: '', dir: -1 };
  if (st.key === key) st.dir = -st.dir;
  else { st.key = key; st.dir = (key === 'date' || key === 'callbackDate' || key === 'budget') ? -1 : 1; }
  STATE.crmSort = st;
  applyCrmViewLocal();
}

function applyCrmViewLocal() {
  const r = window._crmCache;
  const kpiEl = document.getElementById('crm-kpi');
  const bodyEl = document.getElementById('crm-body');
  if (!r || !r.ok || !kpiEl || !bodyEl) return;

  const f = STATE.crmFilter;
  const q = String(f.search || '').trim().toLowerCase();
  const mgr = f.manager && f.manager !== 'ALL' ? f.manager.toLowerCase() : '';
  const src = f.source && f.source !== 'ALL' ? f.source.toLowerCase() : '';
  const reg = f.region && f.region !== 'ALL' ? f.region.toLowerCase() : '';
  const now = new Date();
  const startTodayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const cutoffMs = f.period === 'today' ? startTodayMs
    : f.period === '7d' ? (now.getTime() - 7 * 86400000)
    : f.period === '30d' ? (now.getTime() - 30 * 86400000)
    : 0;

  const filtered = (r.items || []).filter(l => {
    if (mgr && String(l.manager || '').toLowerCase() !== mgr) return false;
    if (src && String(l.source || '').toLowerCase() !== src) return false;
    if (reg && String(l.region || '').toLowerCase() !== reg) return false;
    if (f.overdueOnly && !l.isOverdue) return false;
    if (f.noTaskOnly && l.taskLight !== 'orange') return false;
    if (cutoffMs > 0) {
      const ms = parseRuDateMs(l.date);
      if (ms && ms < cutoffMs) return false;
    }
    if (q && (String(l.name || '') + ' ' + String(l.phone || '') + ' ' + String(l.product || '') + ' ' + String(l.comment || '') + ' ' + String(l.manager || '') + ' ' + String(l.region || '') + ' ' + (l.tags || []).join(' ') + ' ' + String(l.lostReason || '')).toLowerCase().indexOf(q) === -1) return false;
    return true;
  });

  const total = filtered.length;
  const converted = filtered.filter(x => x.stage === '✅ Заказ жасалды').length;
  const convPct = total > 0 ? Math.round((converted / total) * 1000) / 10 : 0;
  const overdue = filtered.filter(x => x.isOverdue).length;
  const noTask = filtered.filter(x => x.taskLight === 'orange').length;
  const activeBudget = filtered.filter(x => x.stage !== '✅ Заказ жасалды' && x.stage !== '❌ Отказ').reduce((s, x) => s + (Number(x.budget) || 0), 0);

  kpiEl.innerHTML = `
    <div class="stat-pill"><span class="lbl">Сделок:</span><span class="val">${total}</span></div>
    <div class="stat-pill"><span class="lbl">В воронке:</span><span class="val" style="color:var(--blue)">${fmt(activeBudget)} сом</span></div>
    <div class="stat-pill"><span class="lbl">Конверсия:</span><span class="val" style="color:var(--green)">${convPct}% (${converted})</span></div>
    <div class="stat-pill clickable ${f.overdueOnly?'active':''}" onclick="STATE.crmFilter.overdueOnly=!STATE.crmFilter.overdueOnly;applyCrmViewLocal()"><span class="lbl">🔴 Просроч.:</span><span class="val" style="color:var(--red)">${overdue}</span></div>
    <div class="stat-pill clickable ${f.noTaskOnly?'active':''}" onclick="STATE.crmFilter.noTaskOnly=!STATE.crmFilter.noTaskOnly;applyCrmViewLocal()"><span class="lbl">🟠 Без задач:</span><span class="val" style="color:var(--orange)">${noTask}</span></div>`;

  if (STATE.crmView === 'tasks') {
    renderCrmTasksTab_(bodyEl, r.tasks || []);
    return;
  }
  if (STATE.crmView === 'dash') {
    renderCrmDashTab_(bodyEl, filtered, r);
    return;
  }

  if (STATE.crmView === 'kanban') {
    const columns = {};
    const colSums = {};
    (r.stages || []).forEach(st => { columns[st] = []; colSums[st] = 0; });
    filtered.forEach(l => {
      if (columns[l.stage]) {
        colSums[l.stage] += (Number(l.budget) || 0);
        if (columns[l.stage].length < 80) columns[l.stage].push(l);
      }
    });
    bodyEl.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:11px;color:var(--muted);margin-bottom:4px;flex-wrap:wrap">
      <span>🖐 Тяните за пустое место для скролла • <span class="amo-dot red"></span> просрочена &nbsp;<span class="amo-dot orange"></span> нет задачи &nbsp;<span class="amo-dot green"></span> есть задача</span>
      <span style="display:inline-flex;gap:3px">
        <button type="button" class="btn" style="padding:2px 7px;font-size:11px" onclick="scrollKanbanBy(-340)">◀</button>
        <button type="button" class="btn" style="padding:2px 7px;font-size:11px" onclick="scrollKanbanBy(340)">▶</button>
      </span>
    </div>
    <div id="crm-kb-heads-row" class="kb-heads-row">${(r.stages || []).map(st => {
      const cards = columns[st] || [];
      const sumB = colSums[st] || 0;
      const isInbox = st === '📥 Неразобранное';
      return `<div class="kb-col-head-fixed ${isInbox?'kb-gate':''}" data-crm-head="${esc(st)}" style="flex-direction:column;align-items:stretch;gap:2px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(st)}</span>
          <span class="badge" style="background:#fff">${cards.length}</span>
        </div>
        <div style="font-size:11px;color:var(--ms-topbar-dark);font-weight:800">${fmt(sumB)} сом</div>
      </div>`;
    }).join('')}</div>
    <div class="kanban-board" style="align-items:stretch" onscroll="const h=document.getElementById('crm-kb-heads-row');if(h)h.scrollLeft=this.scrollLeft;">${(r.stages || []).map(st => {
      const cards = columns[st] || [];
      const isInbox = st === '📥 Неразобранное';
      return `<div class="kb-col ${isInbox?'kb-gate':''}" data-stage="${esc(st)}"
          ondragover="event.preventDefault();this.classList.add('drag-over')"
          ondragleave="this.classList.remove('drag-over')"
          ondrop="handleLeadDrop(event,'${esc(st).replace(/'/g, "\\'")}',this)">
        ${cards.map(l => {
          const light = l.taskLight || 'orange';
          const nt = l.nextTask;
          return `<div class="kb-card" draggable="true"
              ondragstart="window._dragLeadRow=${l.row};window._dragLeadEl=this;window._dragLeadObj=window._crmLeadMap[${l.row}];this.classList.add('dragging')"
              ondragend="this.classList.remove('dragging')"
              onclick="openLeadDrawer(${l.row})">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:4px">
              <div style="font-weight:700;line-height:1.25">${esc(l.name || 'Без имени')}</div>
              <span class="amo-dot ${light}" title="${esc(crmTaskLightLabel_(light))}"></span>
            </div>
            ${l.budget > 0 ? `<div class="kb-sum" style="margin-top:2px" title="${l.isEstimatedBudget?'Оценка по цене товара из каталога':'Указанный бюджет'}">${l.isEstimatedBudget?'≈ ':''}${fmt(l.budget)} сом</div>` : ''}
            <div style="font-size:11px;color:var(--muted);margin:2px 0">${esc(l.product || '—')}</div>
            ${(l.tags && l.tags.length) ? `<div style="display:flex;flex-wrap:wrap;gap:3px;margin:3px 0">${l.tags.map(t => `<span class="amo-tag">${esc(t)}</span>`).join('')}</div>` : ''}
            ${l.stage === '❌ Отказ' && l.lostReason ? `<div style="font-size:10.5px;color:#991B1B;background:#FEF2F2;padding:2px 5px;border-radius:4px;margin:2px 0">❌ ${esc(l.lostReason)}</div>` : ''}
            ${nt ? `<div style="font-size:10.5px;color:${nt.isOverdue?'#991B1B':'#065F46'};background:${nt.isOverdue?'#FEE2E2':'#ECFDF5'};padding:2px 5px;border-radius:4px;margin:3px 0">${esc(nt.type)}: ${esc(nt.dueAt)}</div>` : (light === 'orange' ? `<div style="font-size:10px;color:#92400E;margin-top:2px">⚠️ Нет задачи</div>` : '')}
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;padding-top:4px;border-top:1px solid #F1F5F9">
              <div style="display:flex;align-items:center;gap:4px;min-width:0">
                <span class="amo-avatar" title="${esc(l.manager)}">${esc(crmInitials_(l.manager))}</span>
                <span style="font-size:10px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(l.region || '')} • ${esc(l.source || '')}</span>
              </div>
              ${light !== 'done' ? `<button type="button" class="cbtn" style="color:var(--blue);border-color:#93C5FD" onclick="event.stopPropagation();openQuickCrmTaskModal(${l.row})" title="Поставить задачу без открытия сделки">+ Задача</button>` : ''}
            </div>
          </div>`;
        }).join('') || '<div style="font-size:11px;color:#94A3B8;text-align:center;padding:18px 6px">Перетащите сделку сюда</div>'}
      </div>`;
    }).join('')}</div>`;
  } else {
    const st = STATE.crmSort || { key: '', dir: -1 };
    const sorted = sortList(filtered, st, {
      date: l => parseRuDateMs(l.date),
      name: l => l.name || '',
      budget: l => Number(l.budget) || 0,
      manager: l => l.manager || '',
      region: l => l.region || '',
      stage: l => l.stage || '',
      callbackDate: l => parseRuDateMs(l.callbackDate)
    });
    bodyEl.innerHTML = `<div class="table-wrap"><table><thead><tr>
      <th></th>
      ${thSort('Дата', 'date', st, 'toggleCrmSort')}
      ${thSort('Клиент', 'name', st, 'toggleCrmSort')}
      ${thSort('Бюджет', 'budget', st, 'toggleCrmSort')}
      <th>Телефон / Связь</th>
      ${thSort('Менеджер', 'manager', st, 'toggleCrmSort')}
      <th>Товар / Теги</th>
      ${thSort('Статус', 'stage', st, 'toggleCrmSort')}
      ${thSort('Задача / Перезвон', 'callbackDate', st, 'toggleCrmSort')}
      <th></th>
    </tr></thead><tbody>
      ${sorted.map(l => `<tr onclick="openLeadDrawer(${l.row})" style="cursor:pointer">
        <td><span class="amo-dot ${l.taskLight || 'orange'}" title="${esc(crmTaskLightLabel_(l.taskLight))}"></span></td>
        <td>${esc(l.date)}</td>
        <td><b>${esc(l.name||'—')}</b><div style="font-size:10.5px;color:var(--muted)">${esc(l.region)} • ${esc(l.source)}</div></td>
        <td style="font-weight:800;white-space:nowrap">${l.budget > 0 ? fmt(l.budget) + ' сом' : '—'}</td>
        <td>${contactHtml(l.phone)}</td>
        <td>${esc(l.manager)}</td>
        <td>${esc(l.product)}${(l.tags && l.tags.length) ? '<div>' + l.tags.map(t => `<span class="amo-tag">${esc(t)}</span>`).join(' ') + '</div>' : ''}</td>
        <td>${statusPill(l.stage)}${l.lostReason ? `<div style="font-size:10px;color:#991B1B">❌ ${esc(l.lostReason)}</div>` : ''}</td>
        <td>${l.nextTask ? `<span style="color:${l.nextTask.isOverdue?'#DC2626':'#0D8A56'};font-weight:700">${esc(l.nextTask.type)} ${esc(l.nextTask.dueAt)}</span>` : esc(l.callbackDate || '—')}</td>
        <td style="white-space:nowrap">
          <button class="cbtn" onclick="event.stopPropagation();openQuickCrmTaskModal(${l.row})">+ Задача</button>
          <button class="cbtn" onclick="event.stopPropagation();openNewOrderDrawer(window._crmLeadMap[${l.row}])">📦 Заказ</button>
        </td>
      </tr>`).join('') || '<tr><td colspan="10" style="text-align:center;color:var(--muted);padding:18px">По фильтру сделок нет</td></tr>'}</tbody></table></div>`;
  }
}

function renderCrmTasksTab_(bodyEl, tasks) {
  const tf = window._crmTaskFilter || 'open';
  const list = (tasks || []).filter(t => {
    if (tf === 'overdue') return t.isOpen && t.isOverdue;
    if (tf === 'today') return t.isOpen && t.isToday;
    if (tf === 'done') return !t.isOpen;
    return t.isOpen;
  });
  const cntOver = (tasks || []).filter(t => t.isOpen && t.isOverdue).length;
  const cntToday = (tasks || []).filter(t => t.isOpen && t.isToday).length;
  const cntOpen = (tasks || []).filter(t => t.isOpen).length;
  bodyEl.innerHTML = `
    <div class="toolbar">
      <button class="chip ${tf==='open'?'active':''}" onclick="window._crmTaskFilter='open';applyCrmViewLocal()">Все открытые (${cntOpen})</button>
      <button class="chip ${tf==='overdue'?'active':''}" style="${cntOver?'border-color:#EF4444;color:#DC2626':''}" onclick="window._crmTaskFilter='overdue';applyCrmViewLocal()">🔴 Просрочено (${cntOver})</button>
      <button class="chip ${tf==='today'?'active':''}" onclick="window._crmTaskFilter='today';applyCrmViewLocal()">📅 На сегодня (${cntToday})</button>
      <button class="chip ${tf==='done'?'active':''}" onclick="window._crmTaskFilter='done';applyCrmViewLocal()">✅ Выполненные</button>
    </div>
    <div class="table-wrap"><table><thead><tr>
      <th>Срок</th><th>Тип</th><th>Задача</th><th>Клиент / Сделка</th><th>Ответственный</th><th>Статус / Действие</th>
    </tr></thead><tbody>
      ${list.map(t => `<tr style="cursor:pointer" onclick="${t.leadRow ? `openLeadDrawer(${t.leadRow})` : ''}">
        <td style="white-space:nowrap;font-weight:700;color:${t.isOverdue?'#DC2626':(t.isToday?'#036CE5':'var(--text)')}">${esc(t.dueAt)} ${t.isOverdue?'🔴':''}</td>
        <td style="white-space:nowrap">${esc(t.type)}</td>
        <td><b>${esc(t.text)}</b>${t.result ? `<div style="font-size:11px;color:#065F46">↳ ${esc(t.result)}</div>` : ''}</td>
        <td><b>${esc(t.clientName || '—')}</b><div style="font-size:11px;color:var(--muted)">${esc(t.phone)}</div></td>
        <td>${esc(t.assignee)}</td>
        <td onclick="event.stopPropagation()">
          ${t.isOpen ? `<button class="btn btn-green" style="padding:3px 8px;font-size:11px" onclick="completeCrmTaskUi('${esc(t.id)}')">✅ Выполнить</button>` : `<span class="badge" style="background:#DCFCE7;color:#166534">${esc(t.status)}</span>`}
        </td>
      </tr>`).join('') || '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:20px">Задач в этой категории нет</td></tr>'}
    </tbody></table></div>`;
}

function renderCrmDashTab_(bodyEl, filtered, r) {
  const active = filtered.filter(x => x.stage !== '✅ Заказ жасалды' && x.stage !== '❌ Отказ');
  const won = filtered.filter(x => x.stage === '✅ Заказ жасалды');
  const lost = filtered.filter(x => x.stage === '❌ Отказ');
  const activeSum = active.reduce((s, x) => s + (Number(x.budget) || 0), 0);
  const wonSum = won.reduce((s, x) => s + (Number(x.budget) || 0), 0);
  const noTaskCnt = active.filter(x => x.taskLight === 'orange').length;
  const overdueCnt = active.filter(x => x.isOverdue).length;

  // Причины отказов по отфильтрованным
  const lostMap = {};
  lost.forEach(x => { const k = x.lostReason || 'Не указана'; lostMap[k] = (lostMap[k] || 0) + 1; });
  const lostList = Object.entries(lostMap).sort((a, b) => b[1] - a[1]);

  // По менеджерам
  const mgrMap = {};
  filtered.forEach(x => {
    const m = x.manager || 'Не указан';
    if (!mgrMap[m]) mgrMap[m] = { total: 0, won: 0, lost: 0, noTask: 0, budget: 0 };
    mgrMap[m].total++;
    if (x.stage === '✅ Заказ жасалды') mgrMap[m].won++;
    else if (x.stage === '❌ Отказ') mgrMap[m].lost++;
    else {
      mgrMap[m].budget += (Number(x.budget) || 0);
      if (x.taskLight === 'orange') mgrMap[m].noTask++;
    }
  });
  const mgrRows = Object.entries(mgrMap).sort((a, b) => b[1].won - a[1].won || b[1].total - a[1].total);

  bodyEl.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi"><div class="lbl">Активных сделок</div><div class="val">${active.length}</div></div>
      <div class="kpi"><div class="lbl">Сумма на кону (воронка)</div><div class="val" style="color:var(--blue)">${fmt(activeSum)} сом</div></div>
      <div class="kpi"><div class="lbl">Выиграно (Заказ)</div><div class="val" style="color:var(--green)">${won.length} (${fmt(wonSum)} сом)</div></div>
      <div class="kpi"><div class="lbl">🟠 Сделок БЕЗ задач</div><div class="val" style="color:var(--orange)">${noTaskCnt}</div></div>
      <div class="kpi"><div class="lbl">🔴 Просроченных задач</div><div class="val" style="color:var(--red)">${overdueCnt}</div></div>
    </div>
    <div class="grid-2">
      <div class="card">
        <h3>📊 Воронка по этапам</h3>
        ${(r.stages || []).map(st => {
          const list = filtered.filter(x => x.stage === st);
          const sum = list.reduce((s, x) => s + (Number(x.budget) || 0), 0);
          const pct = filtered.length ? Math.round((list.length / filtered.length) * 100) : 0;
          return `<div style="margin-bottom:6px">
            <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700"><span>${esc(st)}</span><span>${list.length} шт. • ${fmt(sum)} сом</span></div>
            <div class="prog-track"><div class="prog-fill" style="width:${pct}%;background:${st==='❌ Отказ'?'#EF4444':(st==='✅ Заказ жасалды'?'#10B981':'var(--blue)')}"></div></div>
          </div>`;
        }).join('')}
      </div>
      <div class="card">
        <h3>❌ Топ причин отказов (${lost.length})</h3>
        ${lostList.length ? lostList.map(([reason, cnt]) => {
          const pct = lost.length ? Math.round((cnt / lost.length) * 100) : 0;
          return `<div style="margin-bottom:6px">
            <div style="display:flex;justify-content:space-between;font-size:12px"><span>${esc(reason)}</span><b>${cnt} (${pct}%)</b></div>
            <div class="prog-track"><div class="prog-fill" style="width:${pct}%;background:#EF4444"></div></div>
          </div>`;
        }).join('') : '<div style="color:var(--muted);padding:12px">Отказов за выбранный период нет</div>'}
      </div>
    </div>
    <div class="card">
      <h3>👥 Эффективность менеджеров в CRM</h3>
      <div class="table-wrap"><table><thead><tr><th>Менеджер</th><th>Всего лидов</th><th>Заказов</th><th>Конверсия</th><th>В воронке (сом)</th><th>🟠 Без задач</th><th>❌ Отказов</th></tr></thead><tbody>
        ${mgrRows.map(([m, d]) => `<tr>
          <td><b>${esc(m)}</b></td><td>${d.total}</td><td style="color:var(--green);font-weight:700">${d.won}</td>
          <td><b>${d.total ? Math.round((d.won / d.total) * 100) : 0}%</b></td>
          <td>${fmt(d.budget)} сом</td>
          <td style="color:${d.noTask?'#D97706':'var(--muted)'};font-weight:700">${d.noTask}</td>
          <td style="color:var(--red)">${d.lost}</td>
        </tr>`).join('')}
      </tbody></table></div>
    </div>`;
}

// Модалка обязательной причины отказа (amoCRM защита от слива)
function openLostReasonModal_(lead, onConfirm, onCancel) {
  const reasons = (window._crmCache && window._crmCache.lostReasons && window._crmCache.lostReasons.length)
    ? window._crmCache.lostReasons
    : ['Дорого / не устроила цена', 'Нет в наличии нужного товара', 'Купил у конкурентов', 'Недозвон / не отвечает', 'Отложил покупку на потом', 'Нецелевой / ошибка номера', 'Другое'];
  const wrap = document.createElement('div');
  wrap.className = 'amo-modal-bg';
  wrap.id = 'amo-lost-modal';
  wrap.innerHTML = `<div class="amo-modal">
    <h3 style="margin-bottom:6px;color:#991B1B">❌ Причина отказа — ${esc(lead.name || 'Сделка')}</h3>
    <p style="font-size:12px;color:var(--muted);margin-bottom:10px">В стиле amoCRM нельзя закрыть сделку в «Отказ» без указания причины — это помогает РОПу видеть, где теряются продажи.</p>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:8px">Причина отказа *
      <select id="amo-lost-sel" class="inp" style="width:100%;margin-top:3px">
        <option value="">— Выберите причину —</option>
        ${reasons.map(x => `<option value="${esc(x)}"${lead.lostReason===x?' selected':''}>${esc(x)}</option>`).join('')}
      </select>
    </label>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:12px">Комментарий (необязательно)
      <textarea id="amo-lost-cmt" class="inp" style="width:100%;height:60px;margin-top:3px" placeholder="Подробности: какую цену просил, что выбрал..."></textarea>
    </label>
    <div style="display:flex;gap:8px;justify-content:flex-end">
      <button type="button" class="btn" id="amo-lost-cancel">Отмена</button>
      <button type="button" class="btn btn-danger" id="amo-lost-ok">❌ Закрыть в отказ</button>
    </div>
  </div>`;
  document.body.appendChild(wrap);
  const cleanup = () => { const el = document.getElementById('amo-lost-modal'); if (el) el.remove(); };
  document.getElementById('amo-lost-cancel').onclick = () => { cleanup(); if (onCancel) onCancel(); };
  document.getElementById('amo-lost-ok').onclick = () => {
    const reason = document.getElementById('amo-lost-sel').value.trim();
    const cmt = document.getElementById('amo-lost-cmt').value.trim();
    if (!reason) { alert('Выберите причину отказа из списка!'); return; }
    cleanup();
    if (onConfirm) onConfirm(reason, cmt);
  };
}

// Быстрая постановка задачи прямо с карточки воронки (как в amoCRM)
function openQuickCrmTaskModal(leadRow) {
  const lead = window._crmLeadMap && window._crmLeadMap[leadRow];
  if (!lead) return;
  const types = (window._crmCache && window._crmCache.taskTypes && window._crmCache.taskTypes.length)
    ? window._crmCache.taskTypes
    : ['📞 Позвонить', '💬 Написать WhatsApp', '📄 Отправить КП', '🤝 Встреча', '🔥 Дожим'];
  const wrap = document.createElement('div');
  wrap.className = 'amo-modal-bg';
  wrap.id = 'amo-task-modal';
  wrap.innerHTML = `<div class="amo-modal">
    <h3 style="margin-bottom:6px">☑️ Новая задача — ${esc(lead.name || 'Клиент')}</h3>
    <div style="font-size:11.5px;color:var(--muted);margin-bottom:8px">${esc(lead.phone)} • ${esc(lead.product || '—')}</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
      <label style="font-size:11.5px;font-weight:700">Тип задачи
        <select id="qt-type" class="inp" style="width:100%;margin-top:3px">${types.map(t => `<option>${esc(t)}</option>`).join('')}</select>
      </label>
      <label style="font-size:11.5px;font-weight:700">Срок (дата) *
        <input id="qt-due" type="date" class="inp" style="width:100%;margin-top:3px" value="${crmDefaultDueIso_(0)}">
      </label>
    </div>
    <div style="display:flex;gap:4px;margin-bottom:8px;flex-wrap:wrap">
      <button type="button" class="cbtn" onclick="document.getElementById('qt-due').value='${crmDefaultDueIso_(0)}'">Сегодня</button>
      <button type="button" class="cbtn" onclick="document.getElementById('qt-due').value='${crmDefaultDueIso_(1)}'">Завтра</button>
      <button type="button" class="cbtn" onclick="document.getElementById('qt-due').value='${crmDefaultDueIso_(3)}'">Через 3 дня</button>
      <button type="button" class="cbtn" onclick="document.getElementById('qt-due').value='${crmDefaultDueIso_(7)}'">Через неделю</button>
    </div>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:12px">Что сделать *
      <input id="qt-text" class="inp" style="width:100%;margin-top:3px" placeholder="Например: Уточнить по рассрочке и дожать до оплаты" onkeydown="if(event.key==='Enter')document.getElementById('qt-save').click()">
    </label>
    <div style="display:flex;gap:8px;justify-content:flex-end">
      <button type="button" class="btn" onclick="document.getElementById('amo-task-modal').remove()">Отмена</button>
      <button type="button" class="btn btn-primary" id="qt-save">💾 Поставить задачу</button>
    </div>
  </div>`;
  document.body.appendChild(wrap);
  setTimeout(() => { const inp = document.getElementById('qt-text'); if (inp) inp.focus(); }, 50);
  document.getElementById('qt-save').onclick = async () => {
    const type = document.getElementById('qt-type').value;
    const dueAt = document.getElementById('qt-due').value;
    const text = document.getElementById('qt-text').value.trim();
    if (!text) { alert('Напишите текст задачи.'); return; }
    const btn = document.getElementById('qt-save');
    btn.disabled = true; btn.textContent = '⏳...';
    const r = await rpc('createCrmTaskV65', STATE.uid, { leadRow: lead.row, phone: lead.phone, clientName: lead.name, type, dueAt, text });
    if (r && r.ok) {
      document.getElementById('amo-task-modal').remove();
      invalidateErpCaches(['crm']);
      renderCrm(document.getElementById('main-content'), true);
    } else {
      alert((r && r.message) || 'Ошибка создания задачи');
      btn.disabled = false; btn.textContent = '💾 Поставить задачу';
    }
  };
}

async function completeCrmTaskUi(taskId, reloadLeadRow = 0) {
  const resText = prompt('Результат выполнения задачи (попадёт в ленту сделки):', 'Связались, договорились');
  if (resText === null) return;
  const r = await rpc('completeCrmTaskV65', STATE.uid, { id: taskId, status: 'Выполнена', result: resText });
  if (r && r.ok) {
    invalidateErpCaches(['crm']);
    if (reloadLeadRow) openLeadDrawer(reloadLeadRow);
    renderCrm(document.getElementById('main-content'), true);
  } else {
    alert((r && r.message) || 'Ошибка');
  }
}

async function handleLeadDrop(ev, toStage, colEl) {
  ev.preventDefault();
  colEl.classList.remove('drag-over');
  const lead = window._dragLeadObj;
  const cardEl = window._dragLeadEl;
  if (!lead || lead.stage === toStage) return;
  if (toStage === '✅ Заказ жасалды') {
    if (confirm(`Открыть форму «Новый заказ» для сделки «${lead.name}»?\nПосле сохранения сделка сама закроется как «Заказ жасалды».`)) {
      openNewOrderDrawer(lead);
      return;
    }
  }
  const doMove = async (lostReason, lostComment) => {
    const prevCol = cardEl ? cardEl.parentElement : null;
    const prevNext = cardEl ? cardEl.nextSibling : null;
    const prevStage = lead.stage;
    if (cardEl && prevCol) {
      const head = colEl.querySelector('.kb-col-head');
      if (head && head.nextSibling) colEl.insertBefore(cardEl, head.nextSibling);
      else colEl.appendChild(cardEl);
      lead.stage = toStage;
      if (lostReason) lead.lostReason = lostReason;
      cardEl.classList.add('just-moved');
      setTimeout(() => cardEl.classList.remove('just-moved'), 1400);
      updateKanbanColBadges();
    }
    try {
      const r = await rpc('moveCrmLeadStageV53', STATE.uid, { row: lead.row, phone: lead.phone, toStage, lostReason: lostReason || '', comment: lostComment || '' });
      if (!r.ok) {
        if (cardEl && prevCol) {
          if (prevNext && prevNext.parentElement === prevCol) prevCol.insertBefore(cardEl, prevNext);
          else prevCol.appendChild(cardEl);
          lead.stage = prevStage;
          updateKanbanColBadges();
        }
        alert(r.message);
      } else {
        invalidateErpCaches(['crm']);
        renderCrm(document.getElementById('main-content'), true);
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
  };

  if (toStage === '❌ Отказ') {
    openLostReasonModal_(lead, (reason, cmt) => doMove(reason, cmt));
    return;
  }
  await doMove('', '');
}

// Двухколоночная карточка сделки в стиле amoCRM × 1С (или форма создания новой сделки)
async function openLeadDrawer(row) {
  const isEdit = Boolean(row && Number(row) >= 2);
  const stages = (window._crmCache && window._crmCache.stages) || ['📥 Неразобранное', '🆕 Жаңы кардар', '📞 Байланышта / Ойлонууда', '🔥 Кайра чалуу / Ысык', '✅ Заказ жасалды', '❌ Отказ'];
  const lostReasons = (window._crmCache && window._crmCache.lostReasons) || ['Дорого / не устроила цена', 'Нет в наличии нужного товара', 'Купил у конкурентов', 'Недозвон / не отвечает', 'Отложил покупку на потом', 'Нецелевой / ошибка номера', 'Другое'];

  if (!isEdit) {
    openDrawer(`
      <h2 style="margin-bottom:8px">➕ Новая сделка (CRM)</h2>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
        <label style="font-size:11.5px;font-weight:700">Имя клиента *<input id="ld-name" class="inp" style="width:100%"></label>
        <label style="font-size:11.5px;font-weight:700">Телефон *<input id="ld-ph" class="inp" style="width:100%" placeholder="0555123456"></label>
        <label style="font-size:11.5px;font-weight:700">Бюджет сделки (сом)<input id="ld-budget" type="number" class="inp" style="width:100%" placeholder="Например: 25000"></label>
        <label style="font-size:11.5px;font-weight:700">Теги (через запятую)<input id="ld-tags" class="inp" style="width:100%" placeholder="Опт, Рассрочка, Срочно"></label>
        <label style="font-size:11.5px;font-weight:700">Регион *<input id="ld-reg" class="inp" style="width:100%" value="Бишкек"></label>
        <label style="font-size:11.5px;font-weight:700">Источник *<input id="ld-src" class="inp" style="width:100%" value="Instagram"></label>
        <label style="font-size:11.5px;font-weight:700">Этап воронки<select id="ld-st" class="inp" style="width:100%">${stages.map(s=>`<option${s==='🆕 Жаңы кардар'?' selected':''}>${esc(s)}</option>`).join('')}</select></label>
        <label style="font-size:11.5px;font-weight:700">Дата перезвона<input id="ld-cb" class="inp" type="date" style="width:100%"></label>
      </div>
      <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:8px">Интересующий товар<input id="ld-prod" class="inp" style="width:100%"></label>
      <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:12px">Комментарий<textarea id="ld-cmt" class="inp" style="width:100%;height:70px"></textarea></label>
      <div style="display:flex;gap:8px">
        <button class="btn btn-primary" style="flex:1" onclick="saveLeadFromErp(0, true)">💾 Сохранить сделку</button>
      </div>
    `);
    return;
  }

  openDrawer(`<div style="padding:28px;text-align:center;color:var(--muted)">⏳ Загрузка карточки сделки...</div>`);
  const card = await rpc('getCrmLeadCardV65', STATE.uid, { row: Number(row) });
  if (!card || !card.ok) {
    openDrawer(`<div class="card">${esc((card && card.message) || 'Не удалось загрузить сделку')}</div>`);
    return;
  }
  window._amoActiveCard = card;
  const l = card.lead;
  const cardStages = card.stages || stages;
  const cardReasons = card.lostReasons || lostReasons;
  const taskTypes = card.taskTypes || ['📞 Позвонить', '💬 Написать WhatsApp', '📄 Отправить КП', '🤝 Встреча', '🔥 Дожим'];
  const waTpls = card.waTemplates || [];
  const openTasks = (card.tasks || []).filter(t => t.isOpen);
  const doneTasks = (card.tasks || []).filter(t => !t.isOpen);

  const renderTimelineHtml = () => {
    const items = [];
    (card.timeline || []).forEach(ev => {
      const cls = ev.event === 'CRM_MOVE' ? 'tl-move'
        : (ev.event === 'CRM_WA' || ev.event === 'CRM_TG_IN' || ev.event === 'CRM_TG_OUT') ? 'tl-wa'
        : ev.event === 'CRM_DOC' ? 'tl-doc'
        : ev.event === 'CRM_TASK_DONE' ? 'tl-task-done'
        : ev.event === 'CRM_TASK_NEW' ? 'tl-task' : '';
      const icon = ev.event === 'CRM_MOVE' ? '🔀 Смена этапа'
        : ev.event === 'CRM_WA' ? '💬 WhatsApp'
        : ev.event === 'CRM_TG_IN' ? '✈️ Telegram (входящее)'
        : ev.event === 'CRM_TG_OUT' ? '✈️ Telegram (ответ)'
        : ev.event === 'CRM_DOC' ? '📄 КП / Договор'
        : ev.event === 'CRM_TASK_NEW' ? '☑️ Новая задача'
        : ev.event === 'CRM_TASK_DONE' ? '✅ Задача выполнена'
        : ev.event === 'CRM_MANAGER' ? '👤 Смена менеджера' : '📝 Примечание';
      items.push(`<div class="amo-tl-item ${cls}">
        <div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--muted);margin-bottom:2px">
          <b>${icon} • ${esc(ev.actor || '')}</b><span>${esc(ev.date)}</span>
        </div>
        ${(ev.oldVal || ev.newVal) ? `<div style="font-weight:700">${ev.oldVal ? esc(ev.oldVal) + ' → ' : ''}${esc(ev.newVal)}</div>` : ''}
        ${ev.comment ? `<div style="margin-top:2px">${esc(ev.comment)}</div>` : ''}
      </div>`);
    });
    if (!items.length && l.comment) {
      items.push(`<div class="amo-tl-item"><div style="font-size:10.5px;color:var(--muted)">📝 Комментарий карточки</div><div>${esc(l.comment)}</div></div>`);
    }
    return items.join('') || '<div style="color:var(--muted);font-size:11.5px;padding:8px">История пока пуста — добавьте примечание или задачу ниже.</div>';
  };

  openDrawer(`
    <div class="ms-doc-bar">
      <button class="btn btn-primary" onclick="saveLeadFromErp(${l.row}, false)">💾 Сохранить</button>
      <button class="btn" onclick="saveLeadFromErp(${l.row}, true)">💾 Сохранить и закрыть</button>
      <button class="btn btn-green" onclick="openNewOrderDrawer(window._amoActiveCard.lead)">📦 Создать заказ</button>
      <button class="btn" onclick="printCrmProposalErp()">📄 КП / Договор</button>
      <span style="margin-left:auto;font-size:11.5px;color:var(--muted)">Сделка #${l.row} • ${esc(l.date)}</span>
    </div>

    <div class="amo-stage-bar">
      ${cardStages.map(st => {
        const isAct = l.stage === st;
        const extra = st === '✅ Заказ жасалды' ? 'won' : (st === '❌ Отказ' ? 'lost' : '');
        return `<button type="button" class="amo-stage-step ${extra} ${isAct?'active':''}" onclick="amoQuickStageChange(${l.row}, '${esc(st).replace(/'/g, "\\'")}')">${esc(st)}</button>`;
      }).join('')}
    </div>

    <div class="amo-card-grid">
      <div>
        <div class="doc-card">
          <div class="doc-card-title">👤 Данные сделки и клиента</div>
          <div style="margin-bottom:8px">${contactHtml(l.phone)}</div>
          <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px">
            ${waTpls.map(t => `<button type="button" class="cbtn" style="background:#F0FDF4;border-color:#86EFAC;color:#166534" onclick="sendCrmWaTemplateErp('${esc(t.id)}')">${esc(t.title)}</button>`).join('')}
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px">
            <label style="font-size:11px;font-weight:700">Бюджет (сом)<input id="ld-budget" type="number" class="inp" style="width:100%;font-weight:800;color:var(--blue)" value="${l.budget || ''}"></label>
            <label style="font-size:11px;font-weight:700">Имя клиента *<input id="ld-name" class="inp" style="width:100%" value="${esc(l.name)}"></label>
            <label style="font-size:11px;font-weight:700">Телефон *<input id="ld-ph" class="inp" style="width:100%" value="${esc(l.phone)}"></label>
            <label style="font-size:11px;font-weight:700">Менеджер${card.canChangeManager
              ? `<select id="ld-mgr" class="inp" style="width:100%">${(card.managers||[]).map(m => `<option${m===l.manager?' selected':''}>${esc(m)}</option>`).join('')}</select>`
              : `<input id="ld-mgr" class="inp" style="width:100%;background:#F8FAFC" value="${esc(l.manager)}" readonly>`}</label>
            <label style="font-size:11px;font-weight:700">Регион *<input id="ld-reg" class="inp" style="width:100%" value="${esc(l.region)}"></label>
            <label style="font-size:11px;font-weight:700">Источник *<input id="ld-src" class="inp" style="width:100%" value="${esc(l.source)}"></label>
            <label style="font-size:11px;font-weight:700">Статус<select id="ld-st" class="inp" style="width:100%" onchange="document.getElementById('ld-lost-wrap').style.display=this.value==='❌ Отказ'?'block':'none'">${cardStages.map(s=>`<option${l.stage===s?' selected':''}>${esc(s)}</option>`).join('')}</select></label>
            <label style="font-size:11px;font-weight:700">Перезвон<input id="ld-cb" type="date" class="inp" style="width:100%" value="${esc(l.callbackDate)}"></label>
          </div>
          <div id="ld-lost-wrap" style="display:${l.stage==='❌ Отказ'?'block':'none'};margin-bottom:6px;background:#FEF2F2;padding:6px;border-radius:6px;border:1px solid #FCA5A5">
            <label style="display:block;font-size:11px;font-weight:700;color:#991B1B">Причина отказа *
              <select id="ld-lost" class="inp" style="width:100%;margin-top:2px">
                <option value="">— Выберите причину —</option>
                ${cardReasons.map(x => `<option value="${esc(x)}"${l.lostReason===x?' selected':''}>${esc(x)}</option>`).join('')}
              </select>
            </label>
          </div>
          <label style="display:block;font-size:11px;font-weight:700;margin-bottom:6px">Интересующий товар<input id="ld-prod" class="inp" style="width:100%" value="${esc(l.product)}"></label>
          <label style="display:block;font-size:11px;font-weight:700;margin-bottom:6px">Теги (через запятую)<input id="ld-tags" class="inp" style="width:100%" value="${esc((l.tags||[]).join(', '))}" placeholder="Опт, Рассрочка, Срочно"></label>
          <label style="display:block;font-size:11px;font-weight:700">Основной комментарий<textarea id="ld-cmt" class="inp" style="width:100%;height:54px">${esc(l.comment)}</textarea></label>
        </div>

        <div class="doc-card">
          <div class="doc-card-title">📦 История заказов клиента (${(card.orders||[]).length})</div>
          ${(card.orders && card.orders.length) ? card.orders.map(o => `<div style="display:flex;justify-content:space-between;align-items:center;padding:4px 0;border-bottom:1px solid #F1F5F9;font-size:11.5px;cursor:pointer" onclick="openOrderDrawer('${esc(o.orderId)}')">
            <div><b>${esc(o.orderId)}</b> <span style="color:var(--muted)">${esc(o.date)}</span><div style="font-size:10.5px;color:var(--muted)">${esc(o.product)}</div></div>
            <div style="text-align:right;white-space:nowrap"><b>${fmt(o.sum)} сом</b><div style="font-size:10px;color:${o.debt>0?'#DC2626':'#0D8A56'}">${esc(o.status)}</div></div>
          </div>`).join('') : '<div style="font-size:11.5px;color:var(--muted)">Заказов по этому номеру пока нет</div>'}
        </div>
      </div>

      <div>
        <div class="doc-card" style="background:${openTasks.length?'#FFFBEB':'#FEF2F2'};border-color:${openTasks.length?'#FCD34D':'#FCA5A5'}">
          <div class="doc-card-title">☑️ Активные задачи (${openTasks.length}) ${!openTasks.length && l.stage!=='✅ Заказ жасалды' && l.stage!=='❌ Отказ' ? '<span style="color:#DC2626">— поставьте следующий шаг!</span>' : ''}</div>
          ${openTasks.length ? openTasks.map(t => `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:5px 0;border-bottom:1px solid rgba(0,0,0,0.06)">
            <div style="font-size:11.5px"><b>${esc(t.type)}</b> <span style="color:${t.isOverdue?'#DC2626':'#036CE5'};font-weight:700">до ${esc(t.dueAt)}</span><div>${esc(t.text)}</div></div>
            <button type="button" class="btn btn-green" style="padding:3px 7px;font-size:11px;white-space:nowrap" onclick="completeCrmTaskUi('${esc(t.id)}', ${l.row})">✅ Готово</button>
          </div>`).join('') : '<div style="font-size:11.5px;color:#92400E">Активных задач нет — добавьте ниже, чтобы сделка не зависла.</div>'}
        </div>

        <div class="doc-card">
          <div class="doc-card-title">📜 Лента событий и примечаний</div>
          <div class="amo-timeline">${renderTimelineHtml()}</div>
          ${doneTasks.length ? `<details style="margin-top:6px;font-size:11px;color:var(--muted)"><summary style="cursor:pointer">Выполненные задачи (${doneTasks.length})</summary>${doneTasks.map(t => `<div style="padding:3px 0;border-top:1px solid #F1F5F9">✅ ${esc(t.type)} (${esc(t.completedAt)}): ${esc(t.text)} — <i>${esc(t.result)}</i></div>`).join('')}</details>` : ''}
        </div>

        <div class="doc-card" style="background:#F8FAFC">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;flex-wrap:wrap">
            <div style="display:flex;gap:4px">
              <button type="button" class="chip active" id="amo-add-tab-note" onclick="switchAmoInputMode_('note')">📝 Примечание</button>
              <button type="button" class="chip" id="amo-add-tab-task" onclick="switchAmoInputMode_('task')">☑️ Задача</button>
              <button type="button" class="chip" id="amo-add-tab-tg" onclick="switchAmoInputMode_('tg')">✈️ Telegram ${card.tgMessages && card.tgMessages.length ? '(' + card.tgMessages.length + ')' : ''}</button>
            </div>
            <div style="display:flex;gap:3px;align-items:center;font-size:10.5px">
              <span style="color:var(--muted)">🔁 Повтор:</span>
              <button type="button" class="cbtn" onclick="scheduleRepeatSaleErp(${l.row}, 30)">+30д</button>
              <button type="button" class="cbtn" onclick="scheduleRepeatSaleErp(${l.row}, 90)">+90д</button>
              <button type="button" class="cbtn" onclick="scheduleRepeatSaleErp(${l.row}, 180)">+180д</button>
            </div>
          </div>
          <div id="amo-add-note-box">
            <textarea id="amo-note-txt" class="inp" style="width:100%;height:54px;margin-bottom:5px" placeholder="Напишите итог звонка или заметку по клиенту..."></textarea>
            <button type="button" class="btn btn-primary" onclick="submitAmoNoteErp(${l.row})">📝 Добавить в ленту</button>
          </div>
          <div id="amo-add-task-box" class="hidden">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:5px">
              <select id="amo-t-type" class="inp">${taskTypes.map(t => `<option>${esc(t)}</option>`).join('')}</select>
              <input id="amo-t-due" type="date" class="inp" value="${crmDefaultDueIso_(0)}">
            </div>
            <input id="amo-t-txt" class="inp" style="width:100%;margin-bottom:5px" placeholder="Что нужно сделать по этой сделке?">
            <button type="button" class="btn btn-primary" onclick="submitAmoTaskFromCardErp(${l.row})">☑️ Поставить задачу</button>
          </div>
          <div id="amo-add-tg-box" class="hidden">
            ${card.tgChatId ? `
              <div style="max-height:170px;overflow-y:auto;background:#fff;border:1px solid #E2E8F0;border-radius:6px;padding:6px;margin-bottom:6px;display:flex;flex-direction:column;gap:4px">
                ${(card.tgMessages || []).map(m => `<div style="align-self:${m.dir==='OUT'?'flex-end':'flex-start'};max-width:85%;background:${m.dir==='OUT'?'#DBEAFE':'#F1F5F9'};padding:5px 8px;border-radius:7px;font-size:11.5px">
                  <div style="font-size:9.5px;color:var(--muted)">${esc(m.author)} • ${esc(m.date)}</div>
                  <div>${esc(m.text)}</div>
                </div>`).join('') || '<div style="font-size:11px;color:var(--muted);text-align:center">Сообщений пока нет</div>'}
              </div>
              <div style="display:flex;gap:5px">
                <input id="amo-tg-txt" class="inp" style="flex:1" placeholder="Написать клиенту в Telegram..." onkeydown="if(event.key==='Enter')sendAmoTgMsgErp(${l.row})">
                <button type="button" class="btn btn-primary" onclick="sendAmoTgMsgErp(${l.row})">✈️ Отправить</button>
              </div>
            ` : `
              <div style="font-size:11.5px;color:var(--muted);margin-bottom:6px">Клиент ещё не писал в бот <b>@eltoy_uchet_bot</b>. Отправьте ему эту ссылку (в WhatsApp или SMS) — как только он нажмёт «Старт», переписка откроется прямо здесь:</div>
              <div style="display:flex;gap:5px;align-items:center">
                <input class="inp" style="flex:1;font-size:11px;background:#fff" value="${esc(card.tgDeepLink || '')}" readonly onclick="this.select()">
                <button type="button" class="btn btn-primary" onclick="navigator.clipboard&&navigator.clipboard.writeText('${esc(card.tgDeepLink || '')}');alert('Ссылка скопирована! Отправьте клиенту.')">📋 Копировать</button>
              </div>
            `}
          </div>
        </div>
      </div>
    </div>
  `);
}

function switchAmoInputMode_(mode) {
  document.getElementById('amo-add-tab-note')?.classList.toggle('active', mode === 'note');
  document.getElementById('amo-add-tab-task')?.classList.toggle('active', mode === 'task');
  document.getElementById('amo-add-tab-tg')?.classList.toggle('active', mode === 'tg');
  document.getElementById('amo-add-note-box')?.classList.toggle('hidden', mode !== 'note');
  document.getElementById('amo-add-task-box')?.classList.toggle('hidden', mode !== 'task');
  document.getElementById('amo-add-tg-box')?.classList.toggle('hidden', mode !== 'tg');
}

async function scheduleRepeatSaleErp(leadRow, days) {
  const l = window._amoActiveCard?.lead;
  if (!l) return;
  if (!confirm(`Поставить напоминание на повторную продажу для «${l.name}» через +${days} дней?`)) return;
  const r = await rpc('scheduleRepeatSaleV66', STATE.uid, { leadRow, phone: l.phone, clientName: l.name, product: l.product, days });
  alert((r && r.message) || 'Готово');
  if (r && r.ok) {
    invalidateErpCaches(['crm']);
    openLeadDrawer(leadRow);
    renderCrm(document.getElementById('main-content'), true);
  }
}

async function sendAmoTgMsgErp(leadRow) {
  const inp = document.getElementById('amo-tg-txt');
  const text = (inp ? inp.value : '').trim();
  if (!text) return;
  const card = window._amoActiveCard;
  const r = await rpc('sendCrmTelegramMessageV66', STATE.uid, {
    leadRow, phone: card?.lead?.phone, tgChatId: card?.tgChatId, text
  });
  if (r && r.ok) {
    openLeadDrawer(leadRow).then(() => switchAmoInputMode_('tg'));
  } else alert((r && r.message) || 'Ошибка отправки в Telegram');
}

function parseCrmImportText_(rawText) {
  const lines = String(rawText || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (!lines.length) return [];
  const sep = lines[0].includes('\t') ? '\t' : (lines[0].includes(';') ? ';' : ',');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(sep).map(c => c.replace(/^"|"$/g, '').trim());
    if (i === 0 && /имя|клиент|name|телефон|phone/i.test(cols.join(' '))) continue;
    if (cols.length < 2) continue;
    // Автоопределение: где телефон (9+ цифр)
    let phoneIdx = cols.findIndex(c => c.replace(/\D/g, '').length >= 9);
    if (phoneIdx === -1) phoneIdx = 1;
    const nameIdx = phoneIdx === 0 ? 1 : 0;
    out.push({
      name: cols[nameIdx] || '',
      phone: cols[phoneIdx] || '',
      product: cols[2] || '',
      budget: cols[3] || '',
      region: cols[4] || '',
      comment: cols.slice(5).join(' ')
    });
  }
  return out;
}

function openCrmImportDrawer() {
  const stages = (window._crmCache && window._crmCache.stages) || ['📥 Неразобранное', '🆕 Жаңы кардар'];
  openDrawer(`
    <h2 style="margin-bottom:6px">📥 Массовый импорт лидов (Excel / CSV / Google Таблицы)</h2>
    <p style="font-size:12px;color:var(--muted);margin-bottom:10px">
      Вставьте строки из Excel/Таблиц или выберите CSV-файл. Формат колонок: <b>Имя | Телефон | Товар | Бюджет | Регион | Комментарий</b>. Дубли по номеру телефона пропускаются автоматически.
    </p>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:8px">
      <label style="font-size:11.5px;font-weight:700">Стадия воронки
        <select id="imp-stage" class="inp" style="width:100%">${stages.map(s => `<option${s==='📥 Неразобранное'?' selected':''}>${esc(s)}</option>`).join('')}</select>
      </label>
      <label style="font-size:11.5px;font-weight:700">Источник по умолчанию
        <input id="imp-src" class="inp" style="width:100%" value="Импорт таблицы">
      </label>
      <label style="font-size:11.5px;font-weight:700">Загрузить CSV-файл
        <input type="file" accept=".csv,.tsv,.txt" class="inp" style="width:100%" onchange="const f=this.files[0];if(!f)return;const fr=new FileReader();fr.onload=()=>{document.getElementById('imp-raw').value=fr.result;previewCrmImportErp();};fr.readAsText(f);">
      </label>
    </div>
    <textarea id="imp-raw" class="inp" style="width:100%;height:140px;font-family:monospace;font-size:11.5px;margin-bottom:8px" placeholder="Азамат; 0555123456; Бетономешалка 220л; 28000; Бишкек; Срочно&#10;Бекзат; 0700987654; Дробилка СМЕРЧ; 35000; Ош" oninput="previewCrmImportErp()"></textarea>
    <div id="imp-preview" style="margin-bottom:10px;font-size:11.5px;color:var(--muted)">Вставьте данные выше для предпросмотра...</div>
    <button type="button" id="imp-run-btn" class="btn btn-primary" onclick="runCrmImportErp()">📥 Загрузить лиды в CRM</button>
  `);
}

function previewCrmImportErp() {
  const rows = parseCrmImportText_(document.getElementById('imp-raw')?.value || '');
  const el = document.getElementById('imp-preview');
  if (!el) return;
  if (!rows.length) { el.innerHTML = 'Строк для импорта пока не распознано.'; return; }
  el.innerHTML = `<div style="margin-bottom:4px;font-weight:700;color:var(--green)">Распознано строк: ${rows.length} (показаны первые 8):</div>
    <div class="table-wrap"><table><thead><tr><th>Имя</th><th>Телефон</th><th>Товар</th><th>Бюджет</th><th>Регион</th></tr></thead><tbody>
      ${rows.slice(0, 8).map(r => `<tr><td>${esc(r.name)}</td><td>${esc(r.phone)}</td><td>${esc(r.product)}</td><td>${esc(r.budget)}</td><td>${esc(r.region)}</td></tr>`).join('')}
    </tbody></table></div>`;
}

async function runCrmImportErp() {
  const rows = parseCrmImportText_(document.getElementById('imp-raw')?.value || '');
  if (!rows.length) { alert('Нет строк для импорта.'); return; }
  const btn = document.getElementById('imp-run-btn');
  btn.disabled = true; btn.textContent = '⏳ Импорт...';
  const r = await rpc('importCrmLeadsBatchV66', STATE.uid, {
    rows,
    stage: document.getElementById('imp-stage')?.value || '📥 Неразобранное',
    source: document.getElementById('imp-src')?.value || 'Импорт таблицы'
  });
  alert((r && r.message) || 'Ошибка импорта');
  btn.disabled = false; btn.textContent = '📥 Загрузить лиды в CRM';
  if (r && r.ok) {
    invalidateErpCaches(['crm']);
    closeDrawer();
    renderCrm(document.getElementById('main-content'), true);
  }
}

async function submitAmoNoteErp(leadRow) {
  const el = document.getElementById('amo-note-txt');
  const text = (el ? el.value : '').trim();
  if (!text) return;
  const r = await rpc('addCrmTimelineNoteV65', STATE.uid, { leadRow, phone: window._amoActiveCard?.lead?.phone, event: 'CRM_NOTE', text });
  if (r && r.ok) {
    invalidateErpCaches(['crm']);
    openLeadDrawer(leadRow);
  } else alert((r && r.message) || 'Ошибка');
}

async function submitAmoTaskFromCardErp(leadRow) {
  const type = document.getElementById('amo-t-type')?.value || '📞 Позвонить';
  const dueAt = document.getElementById('amo-t-due')?.value || crmDefaultDueIso_(0);
  const text = (document.getElementById('amo-t-txt')?.value || '').trim();
  if (!text) { alert('Введите текст задачи.'); return; }
  const l = window._amoActiveCard?.lead || {};
  const r = await rpc('createCrmTaskV65', STATE.uid, { leadRow, phone: l.phone, clientName: l.name, type, dueAt, text });
  if (r && r.ok) {
    invalidateErpCaches(['crm']);
    openLeadDrawer(leadRow);
    renderCrm(document.getElementById('main-content'), true);
  } else alert((r && r.message) || 'Ошибка');
}

async function amoQuickStageChange(leadRow, toStage) {
  const l = window._amoActiveCard?.lead;
  if (!l || l.stage === toStage) return;
  if (toStage === '✅ Заказ жасалды') {
    if (confirm(`Создать заказ для «${l.name}»?`)) { openNewOrderDrawer(l); return; }
  }
  const run = async (lostReason, comment) => {
    const r = await rpc('moveCrmLeadStageV53', STATE.uid, { row: leadRow, phone: l.phone, toStage, lostReason: lostReason || '', comment: comment || '' });
    if (r && r.ok) {
      invalidateErpCaches(['crm']);
      openLeadDrawer(leadRow);
      renderCrm(document.getElementById('main-content'), true);
    } else alert((r && r.message) || 'Ошибка');
  };
  if (toStage === '❌ Отказ') {
    openLostReasonModal_(l, (reason, cmt) => run(reason, cmt));
    return;
  }
  await run('', '');
}

async function sendCrmWaTemplateErp(tplId) {
  const card = window._amoActiveCard;
  if (!card || !card.lead) return;
  const l = card.lead;
  const tpl = (card.waTemplates || []).find(t => t.id === tplId);
  if (!tpl) return;
  const text = tpl.text
    .replace(/\{name\}/g, l.name || 'клиент')
    .replace(/\{manager\}/g, l.manager || STATE.user?.fio || 'менеджер')
    .replace(/\{product\}/g, l.product || 'оборудование')
    .replace(/\{budget\}/g, l.budget > 0 ? fmt(l.budget) : 'уточняется');
  const digits = String(l.phone || '').replace(/\D/g, '');
  const waNum = digits.length === 9 ? ('996' + digits) : (digits.startsWith('0') ? ('996' + digits.slice(1)) : digits);
  window.open(`https://wa.me/${waNum}?text=${encodeURIComponent(text)}`, '_blank');
  await rpc('addCrmTimelineNoteV65', STATE.uid, { leadRow: l.row, phone: l.phone, event: 'CRM_WA', label: tpl.title, text });
  openLeadDrawer(l.row);
}

async function printCrmProposalErp() {
  const card = window._amoActiveCard;
  if (!card || !card.lead) return;
  const l = card.lead;
  const today = new Date().toLocaleDateString('ru-RU');
  const sumStr = l.budget > 0 ? (fmt(l.budget) + ' сом') : 'по согласованию';
  const html = `<!DOCTYPE html><html lang="ru"><head><meta charset="UTF-8"><title>КП / Договор — ${esc(l.name)}</title>
  <style>body{font-family:Arial,sans-serif;padding:28px;color:#111;max-width:780px;margin:0 auto;font-size:13.5px;line-height:1.45}
  .hdr{display:flex;justify-content:space-between;border-bottom:2px solid #1F75A8;padding-bottom:10px;margin-bottom:16px}
  table{width:100%;border-collapse:collapse;margin:14px 0}th,td{border:1px solid #CBD5E1;padding:8px;text-align:left}th{background:#F1F5F9}
  .tot{font-size:16px;font-weight:800;text-align:right;margin-top:10px}.sign{display:flex;justify-content:space-between;margin-top:36px}</style></head><body>
  <div class="hdr"><div><h2 style="margin:0;color:#1F75A8">⚡ ЭЛТОЙ СТРОЙ</h2><div>Строительное и промышленное оборудование • Бишкек / Ош</div></div>
  <div style="text-align:right"><b>Коммерческое предложение № КП-${l.row}</b><div>от ${today}</div></div></div>
  <p><b>Клиент:</b> ${esc(l.name || '—')} &nbsp;|&nbsp; <b>Телефон:</b> ${esc(l.phone || '—')} &nbsp;|&nbsp; <b>Регион:</b> ${esc(l.region || '—')}</p>
  <table><thead><tr><th>№</th><th>Наименование товара / оборудования</th><th>Сумма</th></tr></thead>
  <tbody><tr><td>1</td><td>${esc(l.product || 'Оборудование по согласованию')}</td><td><b>${sumStr}</b></td></tr></tbody></table>
  <div class="tot">Итого к оплате: ${sumStr}</div>
  <p style="margin-top:14px"><b>Условия:</b> оплата наличными, переводом (MBank / Айыл Банк / Оптима) или в рассрочку <b>Зеро (3/6/12 мес.)</b> и <b>Мадал (4 мес.)</b>. Доставка по Бишкеку, Ошу и всем регионам КР.</p>
  <div class="sign"><div><b>Менеджер:</b> ${esc(l.manager || STATE.user?.fio || '—')}</div><div><b>Клиент:</b> ___________________</div></div>
  <script>window.onload=function(){window.print();}</script></body></html>`;
  const w = window.open('', '_blank', 'width=840,height=720');
  if (w) { w.document.write(html); w.document.close(); }
  await rpc('addCrmTimelineNoteV65', STATE.uid, { leadRow: l.row, phone: l.phone, event: 'CRM_DOC', label: 'КП / Договор', text: `Сформировано КП № КП-${l.row} (${l.product || '—'}, ${sumStr})` });
  openLeadDrawer(l.row);
}

async function saveLeadFromErp(editRow, closeAfter = true) {
  const isEdit = Number(editRow) >= 2;
  const stVal = document.getElementById('ld-st').value;
  const lostEl = document.getElementById('ld-lost');
  const lostReason = lostEl ? lostEl.value.trim() : '';
  if (stVal === '❌ Отказ' && !lostReason) {
    alert('Выберите причину отказа перед сохранением!');
    return;
  }
  const mgrEl = document.getElementById('ld-mgr');
  const r = await rpc('updateCrmLeadAmoV65', STATE.uid, {
    row: isEdit ? Number(editRow) : undefined,
    allowUpdate: isEdit,
    replaceFields: isEdit,
    name: document.getElementById('ld-name').value.trim(),
    phone: document.getElementById('ld-ph').value.trim(),
    region: document.getElementById('ld-reg').value.trim(),
    leadSource: document.getElementById('ld-src').value.trim(),
    leadStatus: stVal,
    callbackDate: document.getElementById('ld-cb').value,
    product: document.getElementById('ld-prod').value.trim(),
    comment: document.getElementById('ld-cmt').value.trim(),
    budget: document.getElementById('ld-budget') ? document.getElementById('ld-budget').value : '',
    tags: document.getElementById('ld-tags') ? document.getElementById('ld-tags').value : '',
    lostReason: lostReason,
    manager: (mgrEl && !mgrEl.readOnly) ? mgrEl.value : undefined
  });
  alert(r.message || (r.ok ? '✅ Сохранено' : 'Ошибка'));
  if (r.ok) {
    invalidateErpCaches(['crm', 'orders']);
    renderCrm(document.getElementById('main-content'), true);
    if (closeAfter) closeDrawer();
    else if (r.row) openLeadDrawer(r.row);
  }
}
