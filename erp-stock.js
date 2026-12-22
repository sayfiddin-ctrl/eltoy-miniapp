/**
 * Элтой Строй ERP v5.3.A2 — Профессиональный Складской учёт (как МойСклад) + Инвентаризация
 * Итоги, фильтры Минусы/Низкие, 4 документа, умный «Новый товар», умная «Приёмка» с живым курсом USD.
 */

async function ensureStockOverview() {
  if (window._stockOvCache && window._stockOvCache.ok) return window._stockOvCache;
  const r = await rpc('getStockOverviewV53', STATE.uid);
  if (r && r.ok) {
    window._stockOvCache = r;
    STATE.catalogCache = r.items || [];
    if (r.usdRate) STATE.usdRate = r.usdRate;
  }
  return r;
}

async function renderStock(main, appendJournal=false) {
  let trfData = window._trfCacheV534 || { pending: [], recent: [], canReceiveCount: 0, totalInTransitQty: 0 };
  if (!appendJournal) {
    try {
      const tr = await rpc('getPendingTransfersV534', STATE.uid);
      if (tr && tr.ok) { trfData = tr; window._trfCacheV534 = tr; }
    } catch (_) {}
  }
  const trfCnt = (trfData.pending || []).length;
  const tabsHtml = `<div class="toolbar"><h2 style="font-size:18px;margin-right:6px">📦 Склад и остатки</h2>
    <button class="chip ${STATE.stockTab==='balances'?'active':''}" onclick="STATE.stockTab='balances';refreshCurrentPage()">📊 Остатки по точкам</button>
    <button class="chip ${STATE.stockTab==='transfers'?'active':''}" style="${trfCnt>0&&STATE.stockTab!=='transfers'?'border-color:#D97706;color:#92400E;background:#FFFBEB':''}" onclick="STATE.stockTab='transfers';refreshCurrentPage()">🚚 В пути (${trfCnt})</button>
    <button class="chip ${STATE.stockTab==='journal'?'active':''}" onclick="STATE.stockTab='journal';refreshCurrentPage()">📋 Журнал документов</button>
    <button class="btn btn-green" onclick="openNewSkuDrawer()">➕ Новый товар</button>
    <button class="btn btn-primary" onclick="openBatchReceiptDrawer()">📥 Приёмка</button>
    <button class="btn" onclick="openStockDocDrawer()">📝 Новый документ</button>
    <button class="btn" onclick="goSec('inventory')">📋 Ревизия (Инвентаризация)</button>
  </div>`;

  if (STATE.stockTab === 'transfers') {
    const pend = trfData.pending || [];
    const rec = trfData.recent || [];
    const stLbl = s => s === 'RECEIVED' ? '<span class="st-pill st-paid">✅ Принято</span>'
      : s === 'RECEIVED_WITH_DIFF' ? '<span class="st-pill st-red">⚠️ С расхождением</span>'
      : s === 'CANCELLED' ? '<span class="st-pill" style="background:#E2E8F0;color:#475569">❌ Отменено</span>'
      : '<span class="st-pill st-prepay">🚚 В пути</span>';
    main.innerHTML = tabsHtml + `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px">
          <b>🚚 Активные перемещения в пути (${pend.length} док., ${trfData.totalInTransitQty || 0} шт.)</b>
          <button class="btn" onclick="window._trfCacheV534=null;refreshCurrentPage()">↻ Обновить</button>
        </div>
        <div style="font-size:12px;color:var(--muted);margin-bottom:10px">
          Двухшаговый контроль: при отправке товар списывается со склада «Откуда» в статус «В пути». На склад «Куда» он попадает только после подтверждения фактического количества. При расхождении обязателен комментарий — собственникам уходит красный алерт.
        </div>
        ${pend.length ? `<div class="table-wrap"><table><thead><tr><th>№</th><th>Отправлено</th><th>Маршрут</th><th>Товар</th><th>План</th><th>Отправил</th><th>Факт и приёмка</th></tr></thead><tbody>
        ${pend.map(t => `<tr>
          <td><b>${esc(t.id)}</b></td>
          <td style="white-space:nowrap">${esc(t.createdAt)}</td>
          <td>${esc(t.fromBranch)} →<br><b>${esc(t.toBranch)}</b></td>
          <td><b>${esc(t.product)}</b>${t.comment?`<div style="font-size:11px;color:var(--muted)">${esc(t.comment)}</div>`:''}${t.photoUrl?`<div><a href="${esc(t.photoUrl)}" target="_blank" style="font-size:11px">📷 Фото</a></div>`:''}</td>
          <td><b>${t.sentQty} шт.</b></td>
          <td>${esc(t.senderFio)}</td>
          <td style="min-width:230px">
            ${t.canReceive ? `<div style="display:flex;gap:5px;align-items:center;margin-bottom:5px">
              <input id="trf-qty-${esc(t.id)}" class="inp" type="number" min="0" step="1" value="${t.sentQty}" style="width:74px" title="Факт шт.">
              <button class="btn btn-green" style="padding:5px 9px;font-size:11.5px" onclick="confirmTransferErp('${esc(t.id)}', ${t.sentQty})">✅ Принять</button>
            </div>
            <input id="trf-cmt-${esc(t.id)}" class="inp" placeholder="Комментарий (обяз. при расхождении)" style="width:100%;font-size:11.5px;margin-bottom:4px">` : `<div style="font-size:11px;color:var(--muted);margin-bottom:4px">Ожидает приёмки на «${esc(t.toBranch)}»</div>`}
            ${t.canCancel ? `<button class="btn btn-danger" style="padding:4px 8px;font-size:11px" onclick="cancelTransferErp('${esc(t.id)}')">❌ Отменить / Вернуть</button>` : ''}
          </td>
        </tr>`).join('')}</tbody></table></div>` : '<div style="padding:18px;text-align:center;color:var(--muted)">Сейчас нет товаров в пути между складами.</div>'}
      </div>
      <div class="card">
        <b style="display:block;margin-bottom:8px">📜 История последних перемещений (${rec.length})</b>
        ${rec.length ? `<div class="table-wrap"><table><thead><tr><th>№</th><th>Маршрут</th><th>Товар</th><th>План / Факт</th><th>Статус</th><th>Отправил / Принял</th><th>Комментарий</th></tr></thead><tbody>
        ${rec.map(t => `<tr>
          <td><b>${esc(t.id)}</b></td>
          <td>${esc(t.fromBranch)} → ${esc(t.toBranch)}</td>
          <td>${esc(t.product)}</td>
          <td>${t.sentQty} / <b>${t.receivedQty === null || t.receivedQty === undefined ? '—' : t.receivedQty}</b> шт.</td>
          <td>${stLbl(t.status)}</td>
          <td style="font-size:11px">${esc(t.senderFio)} → ${esc(t.receiverFio || '—')}<br>${esc(t.receivedAt || '')}</td>
          <td style="font-size:11px">${esc(t.receiveComment || t.comment || '')}</td>
        </tr>`).join('')}</tbody></table></div>` : '<div style="font-size:12px;color:var(--muted)">История пока пуста.</div>'}
      </div>`;
    return;
  }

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
        <div style="display:inline-flex;gap:4px;align-items:center">
          <input id="sf-q" class="inp" value="${esc(sf.q)}" placeholder="Поиск: СК-, товар, поставщик..." style="width:210px" onkeydown="if(event.key==='Enter')applyStockFilterErp()">
          <button type="button" class="btn btn-primary" onclick="applyStockFilterErp()">🔍 Найти</button>
        </div>
        <select id="sf-br" class="inp" onchange="applyStockFilterErp()"><option value="">Все точки</option>${(r.branches||[]).map(b=>`<option value="${esc(b)}"${b===sf.branch?' selected':''}>${esc(b)}</option>`).join('')}</select>
        <select id="sf-op" class="inp" onchange="applyStockFilterErp()"><option value="">Все операции</option>${(r.opTypes||[]).map(b=>`<option value="${esc(b)}"${b===sf.opType?' selected':''}>${esc(b)}</option>`).join('')}</select>
        <input id="sf-from" class="inp" type="date" value="${esc(sf.dateFrom)}" onchange="applyStockFilterErp()">
        <input id="sf-to" class="inp" type="date" value="${esc(sf.dateTo)}" onchange="applyStockFilterErp()">
        <span style="font-size:11.5px;color:var(--muted)">Показано ${STATE.stockJournalItems.length} из ${r.total}</span>
      </div>
      <div class="table-wrap"><table><thead><tr><th>ID</th><th>Дата</th><th>Точка</th><th>Операция</th><th>Товар</th><th>Кол-во</th><th>Цена</th><th>Вал.</th><th>Сумма сом</th><th>Пост./Контр.</th><th>Оплата</th>${canEdit?'<th>Действия</th>':''}</tr></thead><tbody>
      ${STATE.stockJournalItems.map(x=>`<tr style="${x.isStop?'background:#FEF2F2;color:#94A3B8':''}"><td><b>${esc(x.id)}</b></td><td>${esc(x.date)}</td><td>${esc(x.branch)}</td><td>${esc(x.opType)}</td><td style="max-width:240px"><b>${esc(x.product)}</b></td><td><b>${x.qty}</b></td><td>${x.price}</td><td>${esc(x.currency)}</td><td><b>${fmt(x.sumKgs)}</b></td><td>${esc(x.supplier)}</td><td>${esc(x.payStatus)}</td>${canEdit?`<td style="white-space:nowrap">${!x.isStop?`<button class="cbtn" onclick="openStockEditDrawer(${x.row})">✏️</button> <button class="cbtn" style="color:#DC2626" onclick="stornoStockErp(${x.row})">🚫</button>`:'СТОП'}</td>`:''}</tr>`).join('')}
      </tbody></table></div>
      ${r.hasMore?`<div style="text-align:center;margin-top:10px"><button class="btn" onclick="renderStock(document.getElementById('main-content'),true)">Показать ещё 60</button></div>`:''}`;
    return;
  }

  const ov = await ensureStockOverview();
  if (!ov || !ov.ok) { main.innerHTML = tabsHtml + `<div class="card">${esc((ov&&ov.message)||'Ошибка')}</div>`; return; }
  const sm = ov.summary || {};
  const br = STATE.stockBranch;
  const q = (STATE.stockSearch || '').toLowerCase();
  const filtered = (ov.items || []).filter(it => {
    const qty = br === 'mag' ? it.mag : br === 'rear' ? it.rear : br === 'osh' ? it.osh : it.total;
    if (br !== 'ALL' && qty === 0) return false;
    if (STATE.stockOnlyMinus && !it.isMinus) return false;
    if (STATE.stockOnlyLow && !it.isLow) return false;
    if (q && (it.name + ' ' + it.code + ' ' + it.ean + ' ' + it.firm + ' ' + it.supplier).toLowerCase().indexOf(q) === -1) return false;
    return true;
  });

  main.innerHTML = tabsHtml +
    (trfData.canReceiveCount > 0 ? `<div class="day-banner" style="background:#FFFBEB;border-color:#FCD34D;color:#92400E;margin-bottom:10px;padding:10px 14px">
      <div><b>🚚 К вам в пути ${trfData.canReceiveCount} перемещений</b> — проверьте товар по факту и подтвердите приёмку.</div>
      <button class="btn btn-primary" onclick="STATE.stockTab='transfers';refreshCurrentPage()">Открыть «В пути» →</button>
    </div>` : '') + `
    <div class="kpi-grid">
      <div class="kpi"><div class="lbl">Товаров в каталоге / С остатком</div><div class="val">${sm.totalSkus} <span style="font-size:13px;color:var(--muted)">/ ${sm.nonZeroSkus}</span></div></div>
      <div class="kpi"><div class="lbl">Всего штук на складах</div><div class="val">${fmt(sm.qtyTotal)}</div><div style="font-size:11px;color:var(--muted);margin-top:3px">Маг: ${sm.qtyMag} • Скл1: ${sm.qtyRear} • Ош: ${sm.qtyOsh}</div></div>
      <div class="kpi"><div class="lbl">Себестоимость запасов</div><div class="val" style="color:var(--blue)">${fmt(sm.costTotal)} сом</div><div style="font-size:11px;color:var(--muted);margin-top:3px">Курс USD: <b>${ov.usdRate}</b></div></div>
      <div class="kpi"><div class="lbl">Розничная оценка</div><div class="val" style="color:var(--green)">${fmt(sm.retailTotal)} сом</div><div style="font-size:11px;color:var(--muted);margin-top:3px">Минусов: <b style="color:var(--red)">${sm.minusCount}</b> • Ниже мин: <b>${sm.lowStockCount}</b></div></div>
    </div>
    <div class="toolbar">
      <button class="chip ${br==='ALL'?'active':''}" onclick="STATE.stockBranch='ALL';localStorage.setItem('ERP_STOCK_BR','ALL');refreshCurrentPage()">🏢 Все точки</button>
      <button class="chip ${br==='rear'?'active':''}" onclick="STATE.stockBranch='rear';localStorage.setItem('ERP_STOCK_BR','rear');refreshCurrentPage()">📦 Склад №1</button>
      <button class="chip ${br==='mag'?'active':''}" onclick="STATE.stockBranch='mag';localStorage.setItem('ERP_STOCK_BR','mag');refreshCurrentPage()">🏪 Магазин №1</button>
      <button class="chip ${br==='osh'?'active':''}" onclick="STATE.stockBranch='osh';localStorage.setItem('ERP_STOCK_BR','osh');refreshCurrentPage()">🏔 Ош</button>
      <button class="chip ${STATE.stockOnlyMinus?'active':''}" onclick="STATE.stockOnlyMinus=!STATE.stockOnlyMinus;refreshCurrentPage()">📉 Минусы (${sm.minusCount})</button>
      <button class="chip ${STATE.stockOnlyLow?'active':''}" onclick="STATE.stockOnlyLow=!STATE.stockOnlyLow;refreshCurrentPage()">⚠️ Ниже мин. (${sm.lowStockCount})</button>
      <div style="display:inline-flex;gap:4px;align-items:center">
        <input id="stk-bal-q" class="inp" value="${esc(STATE.stockSearch)}" placeholder="Поиск по названию, коду, штрихкоду..." style="width:230px" onkeydown="if(event.key==='Enter'){STATE.stockSearch=this.value;refreshCurrentPage()}">
        <button type="button" class="btn btn-primary" onclick="STATE.stockSearch=document.getElementById('stk-bal-q').value;refreshCurrentPage()">🔍 Найти</button>
      </div>
      <button class="btn" onclick="window._stockOvCache=null;refreshCurrentPage()">↻ Обновить</button>
    </div>
    <div class="table-wrap"><table><thead><tr><th>Товар</th><th>Код / Штрихкод</th><th>Маг №1</th><th>Скл №1</th><th>Ош</th><th>Итого</th><th>Себест.</th><th>Мин / Макс</th><th>Статус</th><th>Печать</th></tr></thead><tbody>
    ${filtered.slice(0, 350).map(it => `<tr style="${it.isMinus?'background:#FEF2F2':''}">
      <td><b>${esc(it.name)}</b><div style="font-size:10.5px;color:var(--muted)">${esc(it.category || '')} ${it.supplier ? '• '+esc(it.supplier) : ''}</div></td>
      <td style="font-size:11px">${esc(it.code)}<br>${esc(it.ean)}</td>
      <td>${it.mag}</td><td>${it.rear}</td><td>${it.osh}</td><td><b>${it.total}</b></td>
      <td>${fmt(it.avgCost)}</td><td style="white-space:nowrap">${fmt(it.min)} / ${fmt(it.max)}</td>
      <td><span style="font-size:11px">${esc(it.status)}</span></td>
      <td><button class="cbtn" onclick="printLabel('${esc(it.name).replace(/'/g,'')}')">🖨 QR</button></td>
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

async function openStockDocDrawer() {
  const ov = await ensureStockOverview();
  const listOpts = ((ov && ov.items) || []).slice(0, 1200).map(x => `<option value="${esc(x.name)}">`).join('');
  const brs = ['Бишкек — Склад №1', 'Бишкек — Магазин №1', 'Ош — Склад №2'];
  openDrawer(`
    <div style="display:flex;justify-content:space-between;margin-bottom:10px"><h2>📝 Складской документ</h2><button class="btn" onclick="closeDrawer()">✕</button></div>
    <datalist id="stk-prod-dl">${listOpts}</datalist>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
      <label style="font-size:11.5px;font-weight:700">Тип операции<select id="sd-op" class="inp" style="width:100%" onchange="document.getElementById('sd-to-wrap').classList.toggle('hidden',this.value!=='Перемещение между точками')"><option>Перемещение между точками</option><option>Списание / Брак</option><option>Возврат от клиента</option><option>Приход от поставщика</option></select></label>
      <label style="font-size:11.5px;font-weight:700">Точка / откуда<select id="sd-br" class="inp" style="width:100%">${brs.map(b=>`<option>${b}</option>`).join('')}</select></label>
    </div>
    <label id="sd-to-wrap" style="display:block;font-size:11.5px;font-weight:700;margin-bottom:8px">Точка назначения (куда)<select id="sd-to" class="inp" style="width:100%">${brs.map((b,i)=>`<option${i===2?' selected':''}>${b}</option>`).join('')}</select></label>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:8px">Товар *<input id="sd-prod" class="inp" list="stk-prod-dl" style="width:100%"></label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
      <label style="font-size:11.5px;font-weight:700">Кол-во *<input id="sd-qty" class="inp" type="number" min="1" value="1" style="width:100%"></label>
      <label style="font-size:11.5px;font-weight:700">Дата (необяз.)<input id="sd-dt" class="inp" type="date" style="width:100%"></label>
    </div>
    <label style="display:block;font-size:11.5px;margin-bottom:12px">Комментарий<input id="sd-cmt" class="inp" style="width:100%"></label>
    <div style="font-size:11.5px;color:#92400E;background:#FFFBEB;border:1px solid #FCD34D;border-radius:7px;padding:7px 9px;margin-bottom:10px">🚚 При <b>Перемещении между точками</b> товар сначала спишется в статус <b>«В пути»</b>. На склад получателя он попадёт только после подтверждения фактической приёмки.</div>
    <button class="btn btn-primary" style="width:100%" onclick="submitStockDocUi()">✅ Провести документ</button>
  `);
}

async function submitStockDocUi() {
  const r = await rpc('saveStockOperation', STATE.uid, {
    clientReqId: reqId('stk'),
    opType: document.getElementById('sd-op').value,
    branch: document.getElementById('sd-br').value,
    toBranch: document.getElementById('sd-to').value,
    product: document.getElementById('sd-prod').value.trim(),
    qty: Number(document.getElementById('sd-qty').value) || 0,
    docDateIso: document.getElementById('sd-dt').value || '',
    comment: document.getElementById('sd-cmt').value.trim(),
    inputMethod: 'Web ERP'
  });
  alert(r.message || 'Готово');
  if (r.ok) { window._stockOvCache = null; window._trfCacheV534 = null; closeDrawer(); refreshCurrentPage(); }
}

async function confirmTransferErp(trId, sentQty) {
  const qtyEl = document.getElementById('trf-qty-' + trId);
  const cmtEl = document.getElementById('trf-cmt-' + trId);
  const recQty = qtyEl ? Number(qtyEl.value) : sentQty;
  const cmt = cmtEl ? cmtEl.value.trim() : '';
  if (recQty !== sentQty && !cmt) {
    alert('При расхождении (отправлено ' + sentQty + ', факт ' + recQty + ') обязательно укажите комментарий!');
    if (cmtEl) cmtEl.focus();
    return;
  }
  const msg = recQty === sentQty
    ? ('Подтвердить приёмку ' + trId + ' (' + recQty + ' шт.)?')
    : ('Подтвердить приёмку ' + trId + ' с расхождением: ' + recQty + ' из ' + sentQty + ' шт.? Собственникам уйдёт алерт!');
  if (!confirm(msg)) return;
  const r = await rpc('confirmStockTransferV534', STATE.uid, { transferId: trId, receivedQty: recQty, comment: cmt, inputMethod: 'Web ERP' });
  alert((r && r.message) || 'Готово');
  if (r && r.ok) { window._stockOvCache = null; window._trfCacheV534 = null; refreshCurrentPage(); }
}

async function cancelTransferErp(trId) {
  const reason = prompt('Причина отмены перемещения ' + trId + ' (товар вернётся на склад отправления):');
  if (reason === null) return;
  const r = await rpc('cancelStockTransferV534', STATE.uid, { transferId: trId, reason: reason.trim(), inputMethod: 'Web ERP' });
  alert((r && r.message) || 'Готово');
  if (r && r.ok) { window._stockOvCache = null; window._trfCacheV534 = null; refreshCurrentPage(); }
}

function genLocalEan13() {
  let body = '2000000' + String(Math.floor(10000 + Math.random() * 89999));
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(body[i]) * (i % 2 === 0 ? 1 : 3);
  return body + ((10 - (sum % 10)) % 10);
}

async function openNewSkuDrawer() {
  const ov = await ensureStockOverview();
  const fc = (ov && ov.facets) || { categories: [], brands: [], suppliers: [] };
  openDrawer(`
    <div style="display:flex;justify-content:space-between;margin-bottom:10px"><h2>➕ Новый товар</h2><button class="btn" onclick="closeDrawer()">✕</button></div>
    <datalist id="sku-cat-dl">${(fc.categories||[]).map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
    <datalist id="sku-br-dl">${(fc.brands||[]).map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
    <datalist id="sku-sup-dl">${(fc.suppliers||[]).map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
    <input id="d-name" class="inp" style="width:100%;margin-bottom:4px" placeholder="* Наименование товара" oninput="suggestSimilarSku(this.value)">
    <div id="d-similar" style="margin-bottom:8px;font-size:11.5px"></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
      <input id="d-art" class="inp" placeholder="Артикул">
      <input id="d-brand" class="inp" list="sku-br-dl" placeholder="Марка / Бренд">
      <input id="d-buy" class="inp" type="number" placeholder="Закуп (сом)">
      <input id="d-min" class="inp" type="number" placeholder="Мин. цена (сом)">
      <input id="d-sale" class="inp" type="number" placeholder="Цена продажи (сом)">
      <input id="d-minstk" class="inp" type="number" value="2" placeholder="Мин. остаток">
    </div>
    <input id="d-cat" class="inp" list="sku-cat-dl" style="width:100%;margin-bottom:8px" placeholder="Категория">
    <div style="display:flex;gap:6px;margin-bottom:8px">
      <input id="d-sup" class="inp" list="sku-sup-dl" style="flex:1" placeholder="Поставщик">
      <button class="btn" onclick="inlineAddSupplier('d-sup')">➕ Новый поставщик</button>
    </div>
    <div style="display:flex;gap:6px;margin-bottom:4px">
      <input id="d-ean" class="inp" style="flex:1" placeholder="Штрихкод EAN-13 (пусто = авто)">
      <button class="btn" onclick="document.getElementById('d-ean').value=genLocalEan13()">🎲 Сгенерировать</button>
    </div>
    <div style="font-size:11px;color:var(--muted);margin-bottom:10px">EAN-13 можно оставить пустым — система присвоит уникальный внутренний код автоматически.</div>
    <button class="btn btn-green" style="width:100%" onclick="saveNewSkuErp()">✅ Создать товар</button>
  `);
}

function suggestSimilarSku(val) {
  const box = document.getElementById('d-similar'); if (!box) return;
  const q = String(val || '').trim().toLowerCase();
  if (q.length < 3 || !STATE.catalogCache) { box.innerHTML = ''; return; }
  const matches = STATE.catalogCache.filter(x => (x.name || '').toLowerCase().includes(q)).slice(0, 4);
  if (!matches.length) { box.innerHTML = ''; return; }
  window._simSkus = matches;
  box.innerHTML = '<b>Похожие (клик — взять за основу):</b> ' + matches.map((m, i) => `<button class="cbtn" style="margin:2px" onclick="cloneSimilarSku(${i})">${esc(m.name.slice(0,32))}</button>`).join('');
}

function cloneSimilarSku(i) {
  const m = (window._simSkus || [])[i]; if (!m) return;
  document.getElementById('d-cat').value = m.category || '';
  document.getElementById('d-brand').value = m.firm || '';
  document.getElementById('d-sup').value = m.supplier || '';
  document.getElementById('d-buy').value = m.avgCost || 0;
  document.getElementById('d-min').value = m.min || 0;
  document.getElementById('d-sale').value = m.max || 0;
}

async function inlineAddSupplier(targetInputId) {
  const nm = prompt('Название нового поставщика:');
  if (!nm || !nm.trim()) return;
  const r = await rpc('addNewCounterparty', STATE.uid, { type: 'Поставщик', name: nm.trim() });
  alert(r.message || (r.ok ? '✅ Поставщик добавлен' : 'Ошибка'));
  if (r.ok) {
    window._stockOvCache = null;
    const el = document.getElementById(targetInputId);
    if (el) el.value = nm.trim();
  }
}

async function saveNewSkuErp() {
  const r = await rpc('createProductSku', STATE.uid, {
    clientReqId: reqId('sku'), name: document.getElementById('d-name').value, article: document.getElementById('d-art').value,
    brand: document.getElementById('d-brand').value, buyPrice: +document.getElementById('d-buy').value || 0,
    minPrice: +document.getElementById('d-min').value || 0, salePrice: +document.getElementById('d-sale').value || 0,
    minStock: +document.getElementById('d-minstk').value || 2, category: document.getElementById('d-cat').value,
    supplier: document.getElementById('d-sup').value, barcode: document.getElementById('d-ean').value
  });
  alert(r.message); if (r.ok) { window._stockOvCache = null; STATE.catalogCache = null; closeDrawer(); refreshCurrentPage(); }
}

async function openBatchReceiptDrawer(prefillSupplier) {
  const ov = await ensureStockOverview();
  STATE.receiptItems = [{ product: '', qty: 1, price: 0, salePrice: 0 }];
  window._rcSupPrefill = prefillSupplier || '';
  window._rcRate = (ov && ov.usdRate) || STATE.usdRate || 87.45;
  renderReceiptDrawer();
}

function renderReceiptDrawer() {
  const ov = window._stockOvCache || {};
  const fc = ov.facets || { suppliers: [] };
  const prodOpts = (ov.items || []).slice(0, 1200).map(x => `<option value="${esc(x.name)}">`).join('');
  openDrawer(`<div style="display:flex;justify-content:space-between;margin-bottom:10px"><h2>📥 Приёмка от поставщика</h2><button class="btn" onclick="closeDrawer()">✕</button></div>
    <datalist id="rc-sup-dl">${(fc.suppliers||[]).map(s=>`<option value="${esc(s)}">`).join('')}</datalist>
    <datalist id="rc-prod-dl">${prodOpts}</datalist>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
      <select id="rc-br" class="inp"><option>Бишкек — Склад №1</option><option>Бишкек — Магазин №1</option><option>Ош — Склад №2</option></select>
      <select id="rc-cur" class="inp" onchange="document.getElementById('rc-rate-wrap').style.display=this.value==='USD'?'block':'none'"><option value="KGS">KGS (Сомы — по умолчанию)</option><option value="USD">USD (Доллары)</option></select>
    </div>
    <div id="rc-rate-wrap" style="display:none;margin-bottom:8px"><label style="font-size:11.5px;font-weight:700">Курс USD (редактируемый, из Дашборда)<input id="rc-rate" class="inp" type="number" step="0.01" style="width:100%" value="${window._rcRate || 87.45}"></label></div>
    <div style="display:flex;gap:6px;margin-bottom:8px">
      <input id="rc-sup" class="inp" list="rc-sup-dl" style="flex:1" value="${esc(window._rcSupPrefill || '')}" placeholder="* Поставщик">
      <button class="btn" onclick="inlineAddSupplier('rc-sup')">➕ Новый</button>
    </div>
    <input id="rc-date" class="inp" type="date" style="width:100%;margin-bottom:8px" title="Можно задним числом">
    <div id="rc-rows">${STATE.receiptItems.map((it, i) => `<div style="display:grid;grid-template-columns:2fr 58px 85px 85px;gap:4px;margin-bottom:5px">
      <input class="inp" list="rc-prod-dl" value="${esc(it.product)}" onchange="pickReceiptSku(${i},this.value)" placeholder="Товар / штрихкод">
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

function pickReceiptSku(i, val) {
  STATE.receiptItems[i].product = val;
  const f = (STATE.catalogCache || []).find(x => (x.name || '').toLowerCase() === String(val || '').trim().toLowerCase());
  if (f) {
    if (!STATE.receiptItems[i].price && f.avgCost) STATE.receiptItems[i].price = f.avgCost;
    if (!STATE.receiptItems[i].salePrice && f.max) STATE.receiptItems[i].salePrice = f.max;
  }
  renderReceiptDrawer();
}

async function submitBatchReceipt() {
  const cur = document.getElementById('rc-cur').value;
  const r = await rpc('saveBatchSupplyReceipt', STATE.uid, {
    clientReqId: reqId('rcpt'),
    branch: document.getElementById('rc-br').value,
    currency: cur,
    rate: cur === 'USD' ? (Number(document.getElementById('rc-rate').value) || window._rcRate || 87.45) : 1,
    supplier: document.getElementById('rc-sup').value.trim(),
    docDateIso: document.getElementById('rc-date').value,
    comment: document.getElementById('rc-comm').value,
    items: STATE.receiptItems.filter(x => x.product && x.qty > 0)
  });
  alert(r.message); if (r.ok) { window._stockOvCache = null; closeDrawer(); refreshCurrentPage(); }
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
    <button class="btn btn-primary" style="width:100%" onclick="saveStockEditErp(${row})">💾 Сохранить</button>`);
}
async function saveStockEditErp(row) {
  const r = await rpc('adminEditStockEntry', STATE.uid, {
    row, product: document.getElementById('se-prod').value, branch: document.getElementById('se-br').value,
    opType: document.getElementById('se-op').value, qty: document.getElementById('se-qty').value,
    currency: document.getElementById('se-cur').value, price: document.getElementById('se-price').value,
    rate: document.getElementById('se-rate').value, supplier: document.getElementById('se-sup').value,
    payStatus: document.getElementById('se-pay').value, reason: document.getElementById('se-reason').value
  });
  alert(r.message || 'Готово'); if (r.ok) { window._stockOvCache = null; closeDrawer(); renderStock(document.getElementById('main-content'), false); }
}
async function stornoStockErp(row) {
  const reason = prompt('Укажите причину сторно документа Склада стр. ' + row + ':');
  if (!reason) return;
  const r = await rpc('adminStornoStockEntry', STATE.uid, { row, reason });
  alert(r.message || 'Готово'); if (r.ok) { window._stockOvCache = null; renderStock(document.getElementById('main-content'), false); }
}

function printLabel(name) {
  const url = 'https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=' + encodeURIComponent(name);
  openDrawer(`<div style="text-align:center;border:2px dashed #334155;padding:24px;border-radius:10px">
    <h3>${esc(name)}</h3><img src="${url}" style="width:180px;height:180px;margin:12px 0">
    <div class="no-print"><button class="btn btn-primary" onclick="window.print()">🖨 Печать</button> <button class="btn" onclick="closeDrawer()">Закрыть</button></div>
  </div>`);
}

// --- ИНВЕНТАРИЗАЦИЯ + ВСТРОЕННЫЙ ИНСТРУКТАЖ ---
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
      <div style="display:inline-flex;gap:4px;align-items:center">
        <input id="inv-q" class="inp" value="${esc(inv.q)}" placeholder="Поиск / код / EAN..." oninput="STATE.inv.q=this.value" onkeydown="if(event.key==='Enter')renderInventory(document.getElementById('main-content'),false)">
        <button type="button" class="btn btn-primary" onclick="STATE.inv.q=document.getElementById('inv-q').value;renderInventory(document.getElementById('main-content'),false)">🔍 Найти</button>
      </div>
      <button class="chip ${inv.filter==='nz'?'active':''}" onclick="STATE.inv.filter='nz';renderInventory(document.getElementById('main-content'),false)">Остаток ≠ 0</button>
      <button class="chip ${inv.filter==='all'?'active':''}" onclick="STATE.inv.filter='all';renderInventory(document.getElementById('main-content'),false)">Все</button>
      <button class="chip ${inv.filter==='cnt'?'active':''}" onclick="STATE.inv.filter='cnt';renderInventory(document.getElementById('main-content'),false)">Введённые</button>
      <button class="chip ${inv.filter==='diff'?'active':''}" onclick="STATE.inv.filter='diff';renderInventory(document.getElementById('main-content'),false)">Расхождения</button>
    </div>
    <details class="card" style="background:#EFF6FF;border-color:#93C5FD;padding:10px 14px">
      <summary style="font-weight:800;cursor:pointer;color:#1E40AF">📖 Инструктаж: как правильно провести ревизию</summary>
      <ol style="margin:8px 0 0 18px;font-size:12px;line-height:1.55">
        <li>Выберите свою точку (склад/магазин) — пересчёт ведётся строго отдельно по каждой точке.</li>
        <li>Вбивайте фактическое количество в столбец «Факт». Можно сохранять <b>«💾 Черновик»</b> и продолжить позже.</li>
        <li>Если пересчитали <b>всё</b> на точке — отметьте «Обнулить ненайденные позиции точки».</li>
        <li>Нажмите <b>«✅ Утвердить ревизию»</b> (только Админ) — излишки и недостачи проведутся в <code>База_Склад</code> без искажения Кассы и «Аласа бересе». Скачайте CSV для переноса в МойСклад.</li>
      </ol>
    </details>
    <div class="card" style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between">
      <div>${inv.draftId?`<b>Черновик ${esc(inv.draftId)}</b> • `:''}Введено: <b>${cnt}</b> • Излишки: <b style="color:var(--green)">+${surp} шт (${fmt(Math.round(surpS))} с)</b> • Недостачи: <b style="color:var(--red)">−${shor} шт (${fmt(Math.round(shorS))} с)</b></div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <label style="font-size:12px;font-weight:700"><input type="checkbox" ${inv.zeroUncounted?'checked':''} onchange="STATE.inv.zeroUncounted=this.checked"> Обнулить ненайденные</label>
        <button class="btn" onclick="saveInvDraftErp()">💾 Черновик</button>
        <button class="btn" onclick="downloadInvCsvErp()">📥 CSV для МС</button>
        ${inv.canApprove?`<button class="btn btn-green" onclick="approveInvErp()">✅ Утвердить ревизию (ИНВ)</button>`:''}
      </div>
    </div>
    <div class="table-wrap" style="max-height:50vh"><table><thead><tr><th>Товар</th><th>Код</th><th>Учёт</th><th>Факт</th><th>Разница (шт)</th><th>Разница (сом)</th></tr></thead><tbody>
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
  if (!confirm('УТВЕРДИТЬ инвентаризацию по «'+STATE.inv.branch+'»?')) return;
  const counts = Object.keys(STATE.inv.counts).map(k=>({ product: k, factQty: STATE.inv.counts[k] }));
  const r = await rpc('approveInventoryAudit', STATE.uid, { clientReqId: reqId('inv'), draftId: STATE.inv.draftId, branch: STATE.inv.branch, zeroUncounted: STATE.inv.zeroUncounted, counts, comment: 'Ревизия через Web ERP' });
  alert(r.message || 'Готово');
  if (r.ok) { window._stockOvCache = null; STATE.inv.lastCsvRows = r.csvRows || null; renderInventory(document.getElementById('main-content'), true); }
}
function downloadInvCsvErp() {
  const rows = STATE.inv.lastCsvRows || STATE.inv.items
    .filter(it=>STATE.inv.counts[it.name]!==undefined || (STATE.inv.zeroUncounted && it.bookQty!==0))
    .map(it=>{ const fq = STATE.inv.counts[it.name]!==undefined ? STATE.inv.counts[it.name] : 0; return [it.code||'', it.name, fq, it.bookQty, fq - it.bookQty, it.avgCost]; });
  exportCsv('inventarizaciya_'+STATE.inv.branch.replace(/[^а-яa-z0-9]+/gi,'_')+'.csv', ['Код','Наименование','Фактический остаток','Учётный остаток','Разница','Себестоимость'], rows);
}
