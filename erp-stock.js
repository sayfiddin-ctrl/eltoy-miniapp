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
  main = resolveSecPane(main, 'stock');
  let trfData = window._trfCacheV534 || { pending: [], recent: [], canReceiveCount: 0, totalInTransitQty: 0 };
  let expData = window._expSupplyCacheV58 || { showPrices: false, pending: [], recent: [], pendingPrices: [] };
  if (!appendJournal) {
    try {
      const [tr, ex] = await Promise.all([
        rpc('getPendingTransfersV534', STATE.uid),
        rpc('getExpectedSuppliesV58', STATE.uid)
      ]);
      if (tr && tr.ok) { trfData = tr; window._trfCacheV534 = tr; }
      if (ex && ex.ok) { expData = ex; window._expSupplyCacheV58 = ex; }
    } catch (_) {}
  }
  const trfCnt = (trfData.pending || []).length;
  const expCnt = (expData.pending || []).length + (expData.pendingPrices || []).length;
  const canCreateExp = Boolean(expData.showPrices || (STATE.permissions && (STATE.permissions.isAdmin || STATE.permissions.isSupplier || STATE.permissions.isAccountant)));
  const tabsHtml = `<div class="toolbar"><h2 style="font-size:18px;margin-right:6px">📦 Склад и остатки</h2>
    <button class="chip ${STATE.stockTab==='balances'?'active':''}" onclick="STATE.stockTab='balances';refreshCurrentPage()">📊 Остатки по точкам</button>
    <button class="chip ${STATE.stockTab==='expected'?'active':''}" style="${expCnt>0&&STATE.stockTab!=='expected'?'border-color:#DC2626;color:#991B1B;background:#FEF2F2':''}" onclick="STATE.stockTab='expected';refreshCurrentPage()">📥 Приёмка / Ожидается (${expCnt})</button>
    <button class="chip ${STATE.stockTab==='transfers'?'active':''}" style="${trfCnt>0&&STATE.stockTab!=='transfers'?'border-color:#D97706;color:#92400E;background:#FFFBEB':''}" onclick="STATE.stockTab='transfers';refreshCurrentPage()">🚚 В пути (${trfCnt})</button>
    <button class="chip ${STATE.stockTab==='journal'?'active':''}" onclick="STATE.stockTab='journal';refreshCurrentPage()">📋 Журнал документов</button>
    <button class="btn btn-green" onclick="openNewSkuDrawer()">➕ Новый товар</button>
    ${canCreateExp ? `<button class="btn btn-primary" onclick="openExpectedSupplyDrawer()">📋 Ожидаемое поступление</button>` : ''}
    <button class="btn" onclick="openBatchReceiptDrawer()">📥 Быстрая приёмка</button>
    <button class="btn" onclick="openStockDocDrawer()">📝 Новый документ</button>
    <button class="btn" onclick="goSec('inventory')">📋 Ревизия</button>
  </div>`;

  if (!document.getElementById('stk-tabs-bar') || !document.getElementById('stk-sub-body')) {
    main.innerHTML = `<div id="stk-tabs-bar">${tabsHtml}</div><div id="stk-sub-body"></div>`;
  } else {
    patchHtmlIfChanged(document.getElementById('stk-tabs-bar'), tabsHtml);
  }
  const subBody = document.getElementById('stk-sub-body') || main;

  if (STATE.stockTab === 'expected') {
    const pp = expData.pendingPrices || [];
    const pend = expData.pending || [];
    const rec = expData.recent || [];
    const showP = Boolean(expData.showPrices);
    const usdDef = Number(STATE.usdRate || (window._stockOvCache && window._stockOvCache.usdRate) || 87.45);
    patchHtmlIfChanged(subBody,
      (showP && pp.length ? `<div class="card" style="border-color:#FCA5A5;background:#FFFBFB">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px">
          <b style="color:#991B1B">💰 Внеплановые приходы без закупочной цены (${pp.length}) — ждут офис</b>
          <button class="btn" onclick="window._expSupplyCacheV58=null;refreshCurrentPage()">↻ Обновить</button>
        </div>
        <div class="table-wrap" data-fixed-height="1" style="max-height:32vh"><table><thead><tr><th>№ / Дата</th><th>Склад / Поставщик</th><th>Товар × Кол-во</th><th>Принял</th><th>Цена закуп / Валюта / Оплата</th></tr></thead><tbody>
        ${pp.map(x => `<tr id="pp-row-${x.row}">
          <td><b>${esc(x.id)}</b><div style="font-size:10.5px;color:var(--muted)">${esc(x.date)}</div></td>
          <td>${esc(x.branch)}<div style="font-size:11px;font-weight:700">${esc(x.supplier)}</div></td>
          <td><b>${esc(x.product)}</b> × <b>${x.qty} шт.</b>${x.photoUrl ? ` <div><a href="${esc(x.photoUrl)}" target="_blank" style="font-size:11px">📷 Фото накладной</a></div>` : ''}</td>
          <td style="font-size:11.5px">${esc(x.author)}${x.comment ? `<div style="font-size:10.5px;color:var(--muted)">${esc(x.comment)}</div>` : ''}</td>
          <td style="min-width:290px">
            <div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap">
              <input id="pp-price-${x.row}" class="inp" type="number" step="any" placeholder="Цена за 1 шт" style="width:95px">
              <select id="pp-cur-${x.row}" class="inp" style="width:72px"><option value="KGS">KGS</option><option value="USD">USD</option></select>
              <select id="pp-pay-${x.row}" class="inp" style="width:115px"><option value="Карыз (в долг)">Карыз</option><option value="Оплачено">Оплачено</option></select>
              <button class="btn btn-green" style="padding:5px 9px;font-size:11.5px" onclick="savePendingPriceErp(${x.row}, ${usdDef})">💾 Сохранить</button>
            </div>
          </td>
        </tr>`).join('')}</tbody></table></div>
      </div>` : '') +
      `<div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px">
          <b>📥 Ожидаемые поступления от поставщиков (${pend.length})</b>
          <div style="display:flex;gap:6px">
            ${canCreateExp ? `<button class="btn btn-primary" onclick="openExpectedSupplyDrawer()">➕ Создать ожидаемое</button>` : ''}
            <button class="btn" onclick="window._expSupplyCacheV58=null;refreshCurrentPage()">↻ Обновить</button>
          </div>
        </div>
        <div class="alert-bar" style="background:#F8FAFC;margin-bottom:8px;font-size:12px">
          ℹ️ Офис создаёт ожидаемое поступление с ценами → завсклад видит только <b>товары и количество (без цен)</b>, пересчитывает факт и нажимает «Принять». При расхождении план ≠ факт офису уходит алерт.
        </div>
        ${pend.length ? `<div class="table-wrap" data-fixed-height="1" style="max-height:42vh"><table><thead><tr><th>№ / Дата</th><th>Склад / Поставщик</th><th>Позиции (План / Факт)</th><th>Создал</th><th>Действие</th></tr></thead><tbody>
        ${pend.map(e => `<tr>
          <td><b>${esc(e.id)}</b><div style="font-size:10.5px;color:var(--muted)">${esc(e.createdAt)}</div></td>
          <td><b>${esc(e.branch)}</b><div style="font-size:11.5px">${esc(e.supplier)}</div>${showP && e.currency ? `<div style="font-size:10.5px;color:var(--muted)">Валюта: ${esc(e.currency)}</div>` : ''}</td>
          <td style="min-width:260px">${(e.items || []).map((it, idx) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:3px 0;border-bottom:1px dashed #E2E8F0">
            <span style="font-size:12px"><b>${esc(it.product)}</b>${showP && it.price !== null ? ` <span style="color:var(--muted)">(${fmt(it.price)} ${esc(e.currency || 'KGS')})</span>` : ''}</span>
            <span style="white-space:nowrap;font-size:11.5px">План: <b>${it.planQty}</b> ${e.canReceive ? `→ Факт: <input id="exp-fq-${esc(e.id)}-${idx}" class="inp" type="number" min="0" value="${it.planQty}" style="width:62px;padding:3px 6px">` : ''}</span>
          </div>`).join('')}</td>
          <td style="font-size:11.5px">${esc(e.createdBy)}${e.comment ? `<div style="font-size:10.5px;color:var(--muted)">${esc(e.comment)}</div>` : ''}</td>
          <td style="min-width:170px">
            ${e.canReceive ? `<input id="exp-cmt-${esc(e.id)}" class="inp" placeholder="Комментарий приёмки" style="width:100%;font-size:11px;margin-bottom:4px">
            <button class="btn btn-green" style="width:100%;padding:5px 8px;font-size:11.5px;margin-bottom:4px" onclick="confirmExpectedSupplyErp('${esc(e.id)}', ${(e.items || []).length})">✅ Принять на склад</button>` : ''}
            ${e.canCancel ? `<button class="btn btn-danger" style="width:100%;padding:4px 8px;font-size:11px" onclick="cancelExpectedSupplyErp('${esc(e.id)}')">❌ Отменить</button>` : ''}
          </td>
        </tr>`).join('')}</tbody></table></div>` : '<div style="padding:18px;text-align:center;color:var(--muted)">Сейчас нет ожидаемых поступлений.</div>'}
      </div>
      <div class="card">
        <b style="display:block;margin-bottom:8px">📜 История последних приёмок по ОП-* (${rec.length})</b>
        ${rec.length ? `<div class="table-wrap" data-fixed-height="1" style="max-height:30vh"><table><thead><tr><th>№</th><th>Склад / Поставщик</th><th>Позиции (План → Факт)</th><th>Статус</th><th>Принял</th></tr></thead><tbody>
        ${rec.map(e => `<tr>
          <td><b>${esc(e.id)}</b>${e.stockDocId ? `<div style="font-size:10.5px;color:var(--muted)">→ ${esc(e.stockDocId)}</div>` : ''}</td>
          <td>${esc(e.branch)}<div style="font-size:11px">${esc(e.supplier)}</div></td>
          <td style="font-size:11.5px">${(e.items || []).map(it => `${esc(it.product)}: ${it.planQty} → <b>${it.factQty === null ? '—' : it.factQty}</b>`).join('<br>')}</td>
          <td><span class="st-pill ${e.status==='Принято'?'st-paid':e.status==='Отменено'?'':'st-red'}">${esc(e.status)}</span></td>
          <td style="font-size:11px">${esc(e.receivedBy || '—')}<br>${esc(e.receivedAt || '')}</td>
        </tr>`).join('')}</tbody></table></div>` : '<div style="font-size:12px;color:var(--muted)">История пока пуста.</div>'}
      </div>`);
    return;
  }

  if (STATE.stockTab === 'transfers') {
    const pend = trfData.pending || [];
    const rec = trfData.recent || [];
    const stLbl = s => s === 'RECEIVED' ? '<span class="st-pill st-paid">✅ Принято</span>'
      : s === 'RECEIVED_WITH_DIFF' ? '<span class="st-pill st-red">⚠️ С расхождением</span>'
      : s === 'CANCELLED' ? '<span class="st-pill" style="background:#E2E8F0;color:#475569">❌ Отменено</span>'
      : '<span class="st-pill st-prepay">🚚 В пути</span>';
    patchHtmlIfChanged(subBody, `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px">
          <b>🚚 Активные перемещения в пути (${pend.length} док., ${trfData.totalInTransitQty || 0} шт.)</b>
          <button class="btn" onclick="window._trfCacheV534=null;refreshCurrentPage()">↻ Обновить</button>
        </div>
        <details class="alert-bar" style="background:#F8FAFC;margin-bottom:6px">
          <summary><span>Двухшаговый контроль: при отправке товар переходит в «В пути» и зачисляется только после приёмки. <span style="font-weight:400;color:var(--muted);margin-left:4px">▸ подробнее</span></span></summary>
          <div style="font-size:11.5px;color:var(--muted);margin-top:4px;padding-top:4px;border-top:1px solid #E2E8F0">При расхождении обязателен комментарий — собственникам уходит красный алерт.</div>
        </details>
        ${pend.length ? `<div class="table-wrap" data-fixed-height="1" style="max-height:36vh"><table><thead><tr><th>№</th><th>Отправлено</th><th>Маршрут</th><th>Товар</th><th>План</th><th>Отправил</th><th>Факт и приёмка</th></tr></thead><tbody>
        ${pend.map(t => `<tr>
          <td><b>${esc(t.id)}</b></td>
          <td style="white-space:nowrap">${esc(t.createdAt)}</td>
          <td>${esc(t.fromBranch)} →<br><span style="display:inline-block;margin-top:2px;padding:2px 7px;border-radius:6px;background:${/магазин/i.test(t.toBranch)?'#FEF3C7':'#DBEAFE'};color:${/магазин/i.test(t.toBranch)?'#92400E':'#1E40AF'};font-weight:800;font-size:11.5px">📍 ${esc(t.toBranch)}</span></td>
          <td><b>${esc(t.product)}</b>${t.comment?`<div style="font-size:11px;color:var(--muted)">${esc(t.comment)}</div>`:''}${t.photoUrl?`<div><a href="${esc(t.photoUrl)}" target="_blank" style="font-size:11px">📷 Фото</a></div>`:''}</td>
          <td><b>${t.sentQty} шт.</b></td>
          <td>${esc(t.senderFio)}</td>
          <td style="min-width:250px">
            ${t.canReceive ? `<div style="display:flex;gap:5px;align-items:center;margin-bottom:5px">
              <input id="trf-qty-${esc(t.id)}" class="inp" type="number" min="0" step="1" value="${t.sentQty}" style="width:74px" title="Факт шт.">
              <button class="btn btn-green" style="padding:5px 9px;font-size:11.5px" onclick="confirmTransferErp('${esc(t.id)}', ${t.sentQty}, '${esc(t.toBranch)}', '${esc(t.product)}')">✅ Принять на «${esc(t.toBranch)}»</button>
            </div>
            <input id="trf-cmt-${esc(t.id)}" class="inp" placeholder="Комментарий (обяз. при расхождении)" style="width:100%;font-size:11.5px;margin-bottom:4px">` : `<div style="font-size:11px;color:var(--muted);margin-bottom:4px">Ожидает приёмки на «${esc(t.toBranch)}»</div>`}
            ${t.canCancel ? `<button class="btn btn-danger" style="padding:4px 8px;font-size:11px" onclick="cancelTransferErp('${esc(t.id)}')">❌ Отменить / Вернуть</button>` : ''}
          </td>
        </tr>`).join('')}</tbody></table></div>` : '<div style="padding:18px;text-align:center;color:var(--muted)">Сейчас нет товаров в пути между складами.</div>'}
      </div>
      <div class="card">
        <b style="display:block;margin-bottom:8px">📜 История последних перемещений (${rec.length})</b>
        ${rec.length ? `<div class="table-wrap" data-fixed-height="1" style="max-height:36vh"><table><thead><tr><th>№</th><th>Маршрут</th><th>Товар</th><th>План / Факт</th><th>Статус</th><th>Отправил / Принял</th><th>Комментарий</th></tr></thead><tbody>
        ${rec.map(t => `<tr>
          <td><b>${esc(t.id)}</b></td>
          <td>${esc(t.fromBranch)} → ${esc(t.toBranch)}</td>
          <td>${esc(t.product)}</td>
          <td>${t.sentQty} / <b>${t.receivedQty === null || t.receivedQty === undefined ? '—' : t.receivedQty}</b> шт.</td>
          <td>${stLbl(t.status)}</td>
          <td style="font-size:11px">${esc(t.senderFio)} → ${esc(t.receiverFio || '—')}<br>${esc(t.receivedAt || '')}</td>
          <td style="font-size:11px">${esc(t.receiveComment || t.comment || '')}</td>
        </tr>`).join('')}</tbody></table></div>` : '<div style="font-size:12px;color:var(--muted)">История пока пуста.</div>'}
      </div>`);
    return;
  }

  if (STATE.stockTab === 'journal') {
    const sf = STATE.stockFilter;
    const brs = (window._stockBranchesCache && window._stockBranchesCache.length) ? window._stockBranchesCache : ['Бишкек — Склад №1', 'Бишкек — Магазин №1', 'Ош — Склад №2'];
    const ops = (window._stockOpsCache && window._stockOpsCache.length) ? window._stockOpsCache : ['Приход от поставщика', 'Выдача по заказу', 'Перемещение между точками', 'Списание / Брак', 'Возврат от клиента'];
    if (!document.getElementById('stk-j-wrap')) {
      subBody.innerHTML = `
        <div class="toolbar">
          <div style="display:inline-flex;gap:4px;align-items:center">
            <input id="sf-q" class="inp" value="${esc(sf.q)}" placeholder="Поиск: СК-, товар, поставщик..." style="width:210px" onkeydown="if(event.key==='Enter')applyStockFilterErp()">
            <button type="button" class="btn btn-primary" onclick="applyStockFilterErp()">🔍 Найти</button>
          </div>
          <select id="sf-br" class="inp" onchange="applyStockFilterErp()"><option value="">Все точки</option>${brs.map(b=>`<option value="${esc(b)}"${b===sf.branch?' selected':''}>${esc(b)}</option>`).join('')}</select>
          <select id="sf-op" class="inp" onchange="applyStockFilterErp()"><option value="">Все операции</option>${ops.map(b=>`<option value="${esc(b)}"${b===sf.opType?' selected':''}>${esc(b)}</option>`).join('')}</select>
          <input id="sf-from" class="inp" type="date" value="${esc(sf.dateFrom)}" onchange="applyStockFilterErp()">
          <input id="sf-to" class="inp" type="date" value="${esc(sf.dateTo)}" onchange="applyStockFilterErp()">
          <span id="stk-j-count" style="font-size:11.5px;color:var(--muted)">⏳ Загрузка...</span>
        </div>
        <div id="stk-j-wrap"><div style="padding:20px;text-align:center;color:var(--muted)">⏳ Загрузка журнала документов...</div></div>`;
    }
    await loadStockJournalOnly(false);
    return;
  }

  const ov = await ensureStockOverview();
  if (!ov || !ov.ok) { subBody.innerHTML = `<div class="card">${esc((ov&&ov.message)||'Ошибка')}</div>`; return; }
  const sm = ov.summary || {};
  const br = STATE.stockBranch;
  const statHtml = `
    <div class="stat-pill"><span class="lbl">Каталог / с ост.:</span><span class="val">${sm.totalSkus} / ${sm.nonZeroSkus}</span></div>
    <div class="stat-pill"><span class="lbl">Штук:</span><span class="val">${fmt(sm.qtyTotal)}</span><span class="lbl">(Маг ${sm.qtyMag} · Скл1 ${sm.qtyRear} · Ош ${sm.qtyOsh})</span></div>
    <div class="stat-pill"><span class="lbl">Себестоимость:</span><span class="val" style="color:var(--blue)">${fmt(sm.costTotal)} с</span><span class="lbl">(USD ${ov.usdRate})</span></div>
    <div class="stat-pill"><span class="lbl">Розница:</span><span class="val" style="color:var(--green)">${fmt(sm.retailTotal)} с</span></div>`;

  if (document.getElementById('stk-bal-wrap') && document.getElementById('stk-stat-strip')) {
    patchHtmlIfChanged(document.getElementById('stk-stat-strip'), statHtml);
    const mBtn = document.getElementById('stk-chip-minus'); if (mBtn) mBtn.textContent = `📉 Минусы (${sm.minusCount})`;
    const lBtn = document.getElementById('stk-chip-low'); if (lBtn) lBtn.textContent = `⚠️ Ниже мин. (${sm.lowStockCount})`;
    applyStockBalancesLocal();
    return;
  }

  subBody.innerHTML =
    (trfData.canReceiveCount > 0 ? `<div class="alert-bar" style="background:#FFFBEB;border-color:#FCD34D;color:#92400E;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
      <span>🚚 К вам в пути <b>${trfData.canReceiveCount}</b> перемещений — проверьте факт и подтвердите приёмку.</span>
      <button class="btn btn-primary" style="padding:2px 8px;font-size:11px" onclick="STATE.stockTab='transfers';refreshCurrentPage()">Открыть «В пути» →</button>
    </div>` : '') + `
    <div id="stk-stat-strip" class="stat-strip">${statHtml}</div>
    <div class="toolbar">
      <button class="chip ${br==='ALL'?'active':''}" data-sbr="ALL" onclick="setStockBranchLocal('ALL')">🏢 Все точки</button>
      <button class="chip ${br==='rear'?'active':''}" data-sbr="rear" onclick="setStockBranchLocal('rear')">📦 Склад №1</button>
      <button class="chip ${br==='mag'?'active':''}" data-sbr="mag" onclick="setStockBranchLocal('mag')">🏪 Магазин №1</button>
      <button class="chip ${br==='osh'?'active':''}" data-sbr="osh" onclick="setStockBranchLocal('osh')">🏔 Ош</button>
      <button class="chip ${STATE.stockOnlyMinus?'active':''}" id="stk-chip-minus" onclick="STATE.stockOnlyMinus=!STATE.stockOnlyMinus;this.classList.toggle('active',STATE.stockOnlyMinus);applyStockBalancesLocal()">📉 Минусы (${sm.minusCount})</button>
      <button class="chip ${STATE.stockOnlyLow?'active':''}" id="stk-chip-low" onclick="STATE.stockOnlyLow=!STATE.stockOnlyLow;this.classList.toggle('active',STATE.stockOnlyLow);applyStockBalancesLocal()">⚠️ Ниже мин. (${sm.lowStockCount})</button>
      <button class="btn" onclick="fillPurchaseCartDeficits()">⚡ Дефициты</button>
      <button class="btn btn-primary" id="stk-cart-btn" onclick="openPurchaseCartDrawer()">🛒 Корзина (${getPurchaseCartTotalItems()})</button>
      <div style="display:inline-flex;gap:4px;align-items:center">
        <input id="stk-bal-q" class="inp" value="${esc(STATE.stockSearch)}" placeholder="Поиск: товар, код, EAN..." style="width:190px" onkeydown="if(event.key==='Enter'){STATE.stockSearch=this.value;applyStockBalancesLocal()}">
        <button type="button" class="btn btn-primary" onclick="STATE.stockSearch=document.getElementById('stk-bal-q').value;applyStockBalancesLocal()">🔍</button>
      </div>
      <button class="btn" onclick="invalidateErpCaches(['stock','transfers']);refreshCurrentPage()">↻</button>
    </div>
    <div id="stk-bal-wrap"></div>`;
  applyStockBalancesLocal();
}

function setStockBranchLocal(b) {
  STATE.stockBranch = b;
  localStorage.setItem('ERP_STOCK_BR', b);
  document.querySelectorAll('[data-sbr]').forEach(el => el.classList.toggle('active', el.dataset.sbr === b));
  applyStockBalancesLocal();
}

function toggleStockSort(key) {
  const st = STATE.stockSort || { key: '', dir: 1 };
  if (st.key === key) st.dir = -st.dir;
  else { st.key = key; st.dir = (key === 'name') ? 1 : -1; }
  STATE.stockSort = st;
  applyStockBalancesLocal();
}

function applyStockBalancesLocal() {
  const wrap = document.getElementById('stk-bal-wrap');
  const ov = window._stockOvCache;
  if (!wrap || !ov || !ov.ok) return;
  const br = STATE.stockBranch;
  const q = String(STATE.stockSearch || '').trim().toLowerCase();
  const filtered = (ov.items || []).filter(it => {
    const qty = br === 'mag' ? it.mag : br === 'rear' ? it.rear : br === 'osh' ? it.osh : it.total;
    if (br !== 'ALL' && qty === 0) return false;
    if (STATE.stockOnlyMinus && !it.isMinus) return false;
    if (STATE.stockOnlyLow && !it.isLow) return false;
    if (q && (String(it.name || '') + ' ' + String(it.code || '') + ' ' + String(it.ean || '') + ' ' + String(it.firm || '') + ' ' + String(it.supplier || '')).toLowerCase().indexOf(q) === -1) return false;
    return true;
  });
  const sorted = sortList(filtered, STATE.stockSort, {
    name: x => x.name || '',
    mag: x => Number(x.mag) || 0,
    rear: x => Number(x.rear) || 0,
    osh: x => Number(x.osh) || 0,
    total: x => Number(x.total) || 0,
    avgCost: x => Number(x.avgCost) || 0
  });
  const st = STATE.stockSort || { key: '', dir: 1 };
  wrap.innerHTML = `<div class="table-wrap"><table><thead><tr>
    ${thSort('Товар', 'name', st, 'toggleStockSort')}
    <th>Код / Штрихкод</th>
    ${thSort('Маг №1', 'mag', st, 'toggleStockSort')}
    ${thSort('Скл №1', 'rear', st, 'toggleStockSort')}
    ${thSort('Ош', 'osh', st, 'toggleStockSort')}
    ${thSort('Итого', 'total', st, 'toggleStockSort')}
    ${thSort('Себест.', 'avgCost', st, 'toggleStockSort')}
    <th>Мин / Макс</th><th>Статус</th><th>Закуп</th><th>Печать</th>
  </tr></thead><tbody>
    ${sorted.slice(0, 350).map(it => {
      const cartQty = getPurchaseCartItemQty(it.name);
      const safeNm = esc(it.name).replace(/'/g, '');
      const encNm = encodeURIComponent(it.name || '');
      const cartCell = cartQty > 0
        ? `<div style="display:inline-flex;align-items:center;gap:3px"><button class="cbtn" onclick="addToPurchaseCart('${safeNm}',-1)">−</button><b>${cartQty}</b><button class="cbtn" onclick="addToPurchaseCart('${safeNm}',1)">+</button></div>`
        : `<button class="cbtn" onclick="addToPurchaseCart('${safeNm}',1)">🛒 В закуп</button>`;
      return `<tr style="${it.isMinus?'background:#FEF2F2':''}">
      <td><a href="javascript:void(0)" onclick="openEditSkuDrawer(decodeURIComponent('${encNm}'))" style="color:var(--navy);text-decoration:none;font-weight:700" title="Открыть карточку товара">${esc(it.name)}</a><div style="font-size:10.5px;color:var(--muted)">${esc(it.category || '')} ${it.supplier ? '• '+esc(it.supplier) : ''}</div></td>
      <td style="font-size:11px">${esc(it.code)}<br>${esc(it.ean)}</td>
      <td>${it.mag}</td><td>${it.rear}</td><td>${it.osh}</td><td><b>${it.total}</b></td>
      <td>${fmt(it.avgCost)}</td><td style="white-space:nowrap">${fmt(it.min)} / ${fmt(it.max)}</td>
      <td><span style="font-size:11px">${esc(it.status)}</span></td>
      <td style="white-space:nowrap">${cartCell}</td>
      <td style="white-space:nowrap"><button class="cbtn" onclick="openEditSkuDrawer(decodeURIComponent('${encNm}'))" title="Редактировать товар">✏️</button> <button class="cbtn" onclick="printLabel('${safeNm}')" title="Печать QR">🖨</button></td>
    </tr>`;
    }).join('') || '<tr><td colspan="11" style="text-align:center;color:var(--muted);padding:18px">Ничего не найдено</td></tr>'}</tbody></table></div>`;
}

// --- v5.7.0: 🛒 Корзина закупа на Складе ---
const PURCHASE_CART_KEY = 'ELTOY_PURCHASE_CART_V1';

function loadPurchaseCart() {
  try {
    const raw = localStorage.getItem(PURCHASE_CART_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return (obj && typeof obj === 'object' && !Array.isArray(obj)) ? obj : {};
  } catch (e) { return {}; }
}

function savePurchaseCart(cart) {
  try { localStorage.setItem(PURCHASE_CART_KEY, JSON.stringify(cart || {})); } catch (e) {}
  const btn = document.getElementById('stk-cart-btn');
  if (btn) btn.textContent = `🛒 Корзина закупа (${getPurchaseCartTotalItems()})`;
}

function getPurchaseCartTotalItems() {
  return Object.keys(loadPurchaseCart()).length;
}

function getPurchaseCartItemQty(name) {
  const c = loadPurchaseCart();
  return (c[name] && Number(c[name].qty)) || 0;
}

function addToPurchaseCart(name, delta) {
  const ov = window._stockOvCache;
  const it = (ov && ov.items || []).find(x => x.name === name || x.name.replace(/'/g, '') === name);
  const key = it ? it.name : name;
  const cart = loadPurchaseCart();
  const cur = cart[key] || {
    product: key,
    qty: 0,
    supplier: (it && it.supplier) || 'Без поставщика',
    estPrice: (it && Number(it.avgCost)) || 0
  };
  const nextQty = Math.max(0, (Number(cur.qty) || 0) + Number(delta || 1));
  if (nextQty <= 0) delete cart[key];
  else {
    cur.qty = nextQty;
    cart[key] = cur;
  }
  savePurchaseCart(cart);
  if (document.getElementById('stk-bal-wrap')) applyStockBalancesLocal();
}

function fillPurchaseCartDeficits() {
  const ov = window._stockOvCache;
  if (!ov || !Array.isArray(ov.items)) { alert('Сначала дождитесь загрузки остатков.'); return; }
  const br = STATE.stockBranch || 'ALL';
  const cart = loadPurchaseCart();
  let added = 0;
  ov.items.forEach(it => {
    const qtyBr = br === 'mag' ? it.mag : br === 'rear' ? it.rear : br === 'osh' ? it.osh : it.total;
    const minStk = Math.max(1, Number(it.minStock) || 2);
    if (it.isMinus || it.isLow || qtyBr <= 0) {
      const need = Math.max(1, Math.ceil(minStk - Math.min(qtyBr, minStk) + (qtyBr < 0 ? 0 : 1)));
      if (!cart[it.name]) {
        cart[it.name] = {
          product: it.name,
          qty: need,
          supplier: it.supplier || 'Без поставщика',
          estPrice: Number(it.avgCost) || 0
        };
        added++;
      }
    }
  });
  savePurchaseCart(cart);
  applyStockBalancesLocal();
  alert(`⚡ В корзину добавлено дефицитных позиций: ${added}. Всего в корзине: ${Object.keys(cart).length}.`);
}

function openPurchaseCartDrawer() {
  const cart = loadPurchaseCart();
  const entries = Object.values(cart).filter(x => x && x.qty > 0);
  const ov = window._stockOvCache || { items: [], usdRate: STATE.usdRate || 87.45 };
  const usdRate = Number(ov.usdRate) || 87.45;
  const itemByName = {};
  (ov.items || []).forEach(x => { itemByName[x.name] = x; });

  if (!entries.length) {
    openDrawer(`<h2 style="margin-bottom:10px">🛒 Корзина закупа</h2><div class="card">Корзина пуста. Нажмите <b>«🛒 В закуп»</b> на товаре или <b>«⚡ Закинуть все дефициты»</b>.</div>`);
    return;
  }

  const groups = {};
  let grandTotal = 0;
  entries.forEach(e => {
    const sup = e.supplier || 'Без поставщика';
    if (!groups[sup]) groups[sup] = [];
    groups[sup].push(e);
    grandTotal += (Number(e.qty) || 0) * (Number(e.estPrice) || 0);
  });

  const groupsHtml = Object.keys(groups).map(sup => {
    const g = groups[sup];
    const gSum = Math.round(g.reduce((s, x) => s + (Number(x.qty)||0)*(Number(x.estPrice)||0), 0));
    const safeSup = esc(sup).replace(/'/g, "\\'");
    return `<div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px">
        <b>🏭 ${esc(sup)} (${g.length} поз., ~${fmt(gSum)} сом / $${(gSum/usdRate).toFixed(0)})</b>
        <div style="display:flex;gap:4px">
          <button class="cbtn" onclick="copyPurchaseCartTextUi('${safeSup}')">📋 WA/TG текст</button>
          <button class="cbtn" onclick="movePurchaseCartToReceiptUi('${safeSup}')">📥 В Приёмку</button>
        </div>
      </div>
      ${g.map(x => {
        const meta = itemByName[x.product] || {};
        const showTransferHint = (Number(meta.rear) > 0) && (STATE.stockBranch === 'mag' || STATE.stockBranch === 'osh' || Number(meta.mag) <= 0 || Number(meta.osh) <= 0);
        const safeP = esc(x.product).replace(/'/g, "\\'");
        return `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:5px 0;border-bottom:1px solid #F1F5F9;font-size:12px">
          <div style="flex:1">
            <b>${esc(x.product)}</b>
            ${showTransferHint ? `<div style="font-size:10.5px;color:#0369A1">💡 Есть на Складе №1 (${meta.rear} шт.) — лучше перемещение <button class="cbtn" style="font-size:10px" onclick="openStockDocDrawer()">🔁 Переместить</button></div>` : ''}
          </div>
          <div style="display:inline-flex;align-items:center;gap:4px">
            <button class="cbtn" onclick="addToPurchaseCart('${safeP}',-1);openPurchaseCartDrawer()">−</button>
            <b>${x.qty} шт.</b>
            <button class="cbtn" onclick="addToPurchaseCart('${safeP}',1);openPurchaseCartDrawer()">+</button>
            <span style="min-width:68px;text-align:right;font-weight:700">${fmt(Math.round(x.qty * (x.estPrice || 0)))} с</span>
          </div>
        </div>`;
      }).join('')}
    </div>`;
  }).join('');

  openDrawer(`
    <h2 style="margin-bottom:8px">🛒 Корзина закупа (${entries.length} поз.)</h2>
    <div class="card" style="background:#EFF6FF;border-color:#93C5FD;font-size:12.5px">
      Ориентировочный бюджет: <b>${fmt(Math.round(grandTotal))} сом</b> (~<b>$${(grandTotal / usdRate).toFixed(0)}</b> по курсу ${usdRate}) • Поставщиков: <b>${Object.keys(groups).length}</b>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
      <select id="pc-br" class="inp"><option>Бишкек — Склад №1</option><option>Бишкек — Магазин №1</option><option>Ош — Склад №2</option></select>
      <select id="pc-urg" class="inp"><option value="Обычная">Обычная (4 ч)</option><option value="Срочная">Срочная (1 ч)</option></select>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">
      <button class="btn btn-green" onclick="submitPurchaseCartToSuppliersUi()">📤 Отправить заявку снабженцу</button>
      <button class="btn" onclick="copyPurchaseCartTextUi('')">📋 Скопировать всё для WA/TG</button>
      <button class="btn" onclick="movePurchaseCartToReceiptUi('')">📥 Перенести всё в Приёмку</button>
      <button class="btn btn-danger" onclick="if(confirm('Очистить корзину?')){savePurchaseCart({});closeDrawer();applyStockBalancesLocal();}">🗑 Очистить</button>
    </div>
    ${groupsHtml}
  `);
}

async function submitPurchaseCartToSuppliersUi() {
  const items = Object.values(loadPurchaseCart()).filter(x => x && x.qty > 0);
  if (!items.length) return;
  const r = await rpc('createPurchaseRequestsFromCartV57', STATE.uid, {
    clientReqId: reqId('cart'),
    items,
    branch: document.getElementById('pc-br')?.value || 'Бишкек — Склад №1',
    urgency: document.getElementById('pc-urg')?.value || 'Обычная'
  });
  alert((r && r.message) || 'Готово');
  if (r && r.ok) { savePurchaseCart({}); closeDrawer(); applyStockBalancesLocal(); }
}

function copyPurchaseCartTextUi(supplierOpt) {
  const items = Object.values(loadPurchaseCart()).filter(x => x && x.qty > 0 && (!supplierOpt || (x.supplier || 'Без поставщика') === supplierOpt));
  if (!items.length) return;
  const header = supplierOpt ? (`Заказ поставщику «${supplierOpt}» (Элтой Строй):`) : 'Список к закупу (Элтой Строй):';
  const txt = [header, ...items.map((x, i) => `${i + 1}. ${x.product} — ${x.qty} шт.`)].join('\n');
  navigator.clipboard.writeText(txt).then(() => alert('✅ Список скопирован для WhatsApp / Telegram!')).catch(() => prompt('Скопируйте список:', txt));
}

function movePurchaseCartToReceiptUi(supplierOpt) {
  const items = Object.values(loadPurchaseCart()).filter(x => x && x.qty > 0 && (!supplierOpt || (x.supplier || 'Без поставщика') === supplierOpt));
  if (!items.length) return;
  STATE.receiptItems = items.map(x => ({ product: x.product, qty: x.qty, price: x.estPrice || 0, salePrice: 0 }));
  window._rcSupPrefill = supplierOpt || (items[0].supplier && items[0].supplier !== 'Без поставщика' ? items[0].supplier : '');
  window._rcRate = (window._stockOvCache && window._stockOvCache.usdRate) || STATE.usdRate || 87.45;
  renderReceiptDrawer();
}

async function loadStockJournalOnly(append = false) {
  const wrap = document.getElementById('stk-j-wrap');
  const cntEl = document.getElementById('stk-j-count');
  if (!wrap) return;
  if (!append) { STATE.stockFilter.offset = 0; STATE.stockJournalItems = []; wrap.style.opacity = '0.6'; }
  const sf = STATE.stockFilter;
  const r = await rpc('getStockJournalPage', STATE.uid, { offset: sf.offset, limit: 60, q: sf.q, branch: sf.branch, opType: sf.opType, dateFrom: sf.dateFrom, dateTo: sf.dateTo });
  wrap.style.opacity = '1';
  if (!r || !r.ok) { wrap.innerHTML = `<div class="card">${esc((r&&r.message)||'Ошибка')}</div>`; return; }
  if (Array.isArray(r.branches) && r.branches.length) {
    window._stockBranchesCache = r.branches;
    const brSel = document.getElementById('sf-br');
    if (brSel) brSel.innerHTML = `<option value="">Все точки</option>` + r.branches.map(b => `<option value="${esc(b)}"${b===sf.branch?' selected':''}>${esc(b)}</option>`).join('');
  }
  if (Array.isArray(r.opTypes) && r.opTypes.length) {
    window._stockOpsCache = r.opTypes;
    const opSel = document.getElementById('sf-op');
    if (opSel) opSel.innerHTML = `<option value="">Все операции</option>` + r.opTypes.map(b => `<option value="${esc(b)}"${b===sf.opType?' selected':''}>${esc(b)}</option>`).join('');
  }
  STATE.stockJournalItems = append ? STATE.stockJournalItems.concat(r.items || []) : (r.items || []);
  STATE.stockFilter.offset = STATE.stockJournalItems.length;
  const canEdit = Boolean(r.canAdminEdit);
  if (cntEl) cntEl.textContent = `Показано ${STATE.stockJournalItems.length} из ${r.total}`;
  wrap.innerHTML = `<div class="table-wrap"><table><thead><tr><th>ID</th><th>Дата</th><th>Точка</th><th>Операция</th><th>Товар</th><th>Кол-во</th><th>Цена</th><th>Вал.</th><th>Сумма сом</th><th>Пост./Контр.</th><th>Оплата</th>${canEdit?'<th>Действия</th>':''}</tr></thead><tbody>
    ${STATE.stockJournalItems.map(x=>`<tr class="clickable-row" style="${x.isStop?'background:#FEF2F2;color:#94A3B8':''}" onclick="openStockDocCardErp(${x.row})"><td><b>${esc(x.id)}</b></td><td>${esc(x.date)}</td><td>${esc(x.branch)}</td><td>${esc(x.opType)}</td><td style="max-width:240px"><b>${clampCellHtml(x.product, 2)}</b></td><td><b>${x.qty}</b></td><td>${x.price}</td><td>${esc(x.currency)}</td><td><b>${fmt(x.sumKgs)}</b></td><td>${esc(x.supplier)}</td><td>${esc(x.payStatus)}</td>${canEdit?`<td style="white-space:nowrap" onclick="event.stopPropagation()">${!x.isStop?`<button class="cbtn" onclick="event.stopPropagation();openStockDocCardErp(${x.row})">✏️</button> <button class="cbtn" style="color:#DC2626" onclick="event.stopPropagation();stornoStockErp(${x.row})">🚫</button>`:'СТОП'}</td>`:''}</tr>`).join('') || '<tr><td colspan="12" style="text-align:center;color:var(--muted);padding:18px">Записей нет</td></tr>'}
    </tbody></table></div>
    ${r.hasMore?`<div style="text-align:center;margin-top:10px"><button class="btn" onclick="loadStockJournalOnly(true)">Показать ещё 60</button></div>`:''}`;
}

function applyStockFilterErp() {
  STATE.stockFilter.q = document.getElementById('sf-q').value;
  STATE.stockFilter.branch = document.getElementById('sf-br').value;
  STATE.stockFilter.opType = document.getElementById('sf-op').value;
  STATE.stockFilter.dateFrom = document.getElementById('sf-from').value;
  STATE.stockFilter.dateTo = document.getElementById('sf-to').value;
  loadStockJournalOnly(false);
}

async function openStockDocDrawer() {
  const ov = await ensureStockOverview();
  const listOpts = ((ov && ov.items) || []).slice(0, 1200).map(x => `<option value="${esc(x.name)}">`).join('');
  const brs = ['Бишкек — Склад №1', 'Бишкек — Магазин №1', 'Ош — Склад №2'];
  openDrawer(`
    <h2 style="margin-bottom:8px">📝 Складской документ</h2>
    <datalist id="stk-prod-dl">${listOpts}</datalist>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
      <label style="font-size:11.5px;font-weight:700">Тип операции<select id="sd-op" class="inp" style="width:100%" onchange="document.getElementById('sd-to-wrap').classList.toggle('hidden',this.value!=='Перемещение между точками')"><option>Перемещение между точками</option><option>Списание / Брак</option><option>Возврат от клиента</option></select></label>
      <label style="font-size:11.5px;font-weight:700">Точка / откуда<select id="sd-br" class="inp" style="width:100%">${brs.map(b=>`<option>${b}</option>`).join('')}</select></label>
    </div>
    <div style="font-size:11px;color:var(--muted);margin-bottom:8px">💡 Для прихода от поставщика используйте кнопку <b>📥 Приёмка</b> (с закупочной ценой и курсом USD).</div>
    <label id="sd-to-wrap" style="display:block;font-size:11.5px;font-weight:700;margin-bottom:8px">Точка назначения (куда)<select id="sd-to" class="inp" style="width:100%">${brs.map((b,i)=>`<option${i===2?' selected':''}>${b}</option>`).join('')}</select></label>
    <div style="margin-bottom:8px">
      <div style="font-size:11.5px;font-weight:700;margin-bottom:3px">Товар *</div>
      <div style="display:flex;gap:5px">
        <input id="sd-prod" class="inp" list="stk-prod-dl" style="flex:1" placeholder="Выберите или начните вводить товар...">
        <button type="button" class="btn" style="white-space:nowrap;padding:4px 8px;font-size:11.5px" onclick="inlineCreateQuickSkuErp((nm)=>{const el=document.getElementById('sd-prod');if(el)el.value=nm;}, (document.getElementById('sd-prod')||{}).value)">➕ Новый товар</button>
      </div>
    </div>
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

async function confirmTransferErp(trId, sentQty, toBranch, product) {
  const qtyEl = document.getElementById('trf-qty-' + trId);
  const cmtEl = document.getElementById('trf-cmt-' + trId);
  const recQty = qtyEl ? Number(qtyEl.value) : sentQty;
  const cmt = cmtEl ? cmtEl.value.trim() : '';
  if (recQty !== sentQty && !cmt) {
    alert('При расхождении (отправлено ' + sentQty + ', факт ' + recQty + ') обязательно укажите комментарий!');
    if (cmtEl) cmtEl.focus();
    return;
  }
  const whLine = toBranch ? ('\n\n📍 СКЛАД ПРИЁМКИ: «' + toBranch + '»\nТовар физически приехал именно на этот склад?') : '';
  const prodLine = product ? ('\nТовар: ' + product) : '';
  const msg = recQty === sentQty
    ? ('Подтвердить приёмку ' + trId + ' (' + recQty + ' шт.)?' + prodLine + whLine)
    : ('Подтвердить приёмку ' + trId + ' с расхождением: ' + recQty + ' из ' + sentQty + ' шт.? Собственникам уйдёт алерт!' + prodLine + whLine);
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

function calcAutoSkuPricesErp(buyRaw) {
  const buy = Number(String(buyRaw || '').replace(/\s+/g, '').replace(',', '.')) || 0;
  if (buy <= 0) return { min: 0, sale: 0, safe: 0 };
  const step = buy < 400 ? 10 : 100;
  const mround = (v, s) => Math.round(v / s) * s;
  return {
    min: mround(buy * 1.25, step),
    sale: mround(buy * 1.45, step),
    safe: Math.ceil((buy / 0.75) / 10) * 10
  };
}

function recalcSkuPricesErp(force) {
  const buyEl = document.getElementById('d-buy');
  const minEl = document.getElementById('d-min');
  const saleEl = document.getElementById('d-sale');
  const hintEl = document.getElementById('d-price-hint');
  if (!buyEl || !minEl || !saleEl) return;
  const p = calcAutoSkuPricesErp(buyEl.value);
  if (p.min > 0) {
    if (force || minEl.dataset.manual !== '1') { minEl.value = p.min; if (force) minEl.dataset.manual = ''; }
    if (force || saleEl.dataset.manual !== '1') { saleEl.value = p.sale; if (force) saleEl.dataset.manual = ''; }
    if (hintEl) {
      hintEl.style.display = 'flex';
      hintEl.innerHTML = `<span>💡 Авто (+25% / +45%, шаг ${Number(buyEl.value) < 400 ? '10' : '100'}): Мин <b>${fmt(p.min)}</b> • Продажа <b>${fmt(p.sale)}</b> • Безопасн. ≈ <b>${fmt(p.safe)}</b> сом</span>` +
        `<button type="button" class="cbtn" onclick="recalcSkuPricesErp(true)">↻ Пересчитать</button>`;
    }
  } else {
    if (force) { minEl.value = ''; saleEl.value = ''; minEl.dataset.manual = ''; saleEl.dataset.manual = ''; }
    if (hintEl) { hintEl.style.display = 'none'; hintEl.innerHTML = ''; }
  }
}

async function openNewSkuDrawer() {
  const ov = await ensureStockOverview();
  const fc = (ov && ov.facets) || { categories: [], brands: [], suppliers: [] };
  const uniq = (...arrs) => {
    const seen = Object.create(null), res = [];
    arrs.forEach(a => (a || []).forEach(v => {
      const s = String(v || '').trim();
      if (!s || s === '-') return;
      const k = s.toLowerCase();
      if (!seen[k]) { seen[k] = 1; res.push(s); }
    }));
    return res.sort((x, y) => x.localeCompare(y, 'ru'));
  };
  const brands = uniq(fc.brands, STATE.dicts && STATE.dicts.brands);
  const suppliers = uniq(fc.suppliers, STATE.dicts && STATE.dicts.counterparties);
  const categories = uniq(fc.categories);
  const lbl = 'display:block;font-size:11px;font-weight:700;color:var(--muted);margin-bottom:3px';
  openDrawer(`
    <h2 style="margin-bottom:8px">➕ Новый товар</h2>
    <datalist id="sku-cat-dl">${categories.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
    <datalist id="sku-br-dl">${brands.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
    <datalist id="sku-sup-dl">${suppliers.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
    <div style="margin-bottom:6px">
      <label for="d-name" style="${lbl}">Наименование товара *</label>
      <input id="d-name" class="inp" style="width:100%" placeholder="Например: Перфоратор Bosch 2-26" oninput="suggestSimilarSku(this.value)">
    </div>
    <div id="d-similar" style="margin-bottom:8px;font-size:11.5px"></div>
    <div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;margin-bottom:8px">
      <div><label for="d-art" style="${lbl}">Артикул</label><input id="d-art" class="inp" style="width:100%" placeholder="Код / модель"></div>
      <div><label for="d-brand" style="${lbl}">Марка / Бренд</label><input id="d-brand" class="inp" style="width:100%" list="sku-br-dl" placeholder="Выберите или введите"></div>
      <div><label for="d-buy" style="${lbl}">Закупочная (сом)</label><input id="d-buy" class="inp" style="width:100%" type="number" placeholder="0" oninput="recalcSkuPricesErp(false)"></div>
      <div><label for="d-min" style="${lbl}">Мин. цена (+25%, сом)</label><input id="d-min" class="inp" style="width:100%" type="number" placeholder="Авто из закупа" oninput="this.dataset.manual=this.value?'1':''"></div>
      <div><label for="d-sale" style="${lbl}">Цена продажи (+45%, сом)</label><input id="d-sale" class="inp" style="width:100%" type="number" placeholder="Авто из закупа" oninput="this.dataset.manual=this.value?'1':''"></div>
      <div><label for="d-minstk" style="${lbl}">Мин. остаток (к закупу, шт)</label><input id="d-minstk" class="inp" style="width:100%" type="number" value="2" placeholder="2"></div>
    </div>
    <div id="d-price-hint" style="display:none;align-items:center;justify-content:space-between;gap:8px;background:#F0FDF4;border:1px solid #BBF7D0;color:#166534;border-radius:8px;padding:6px 8px;font-size:11.5px;margin-bottom:8px"></div>
    <div style="margin-bottom:8px">
      <label for="d-cat" style="${lbl}">Категория</label>
      <input id="d-cat" class="inp" list="sku-cat-dl" style="width:100%" placeholder="Выберите или введите">
    </div>
    <div style="margin-bottom:8px">
      <label for="d-sup" style="${lbl}">Поставщик</label>
      <div style="display:flex;gap:6px">
        <input id="d-sup" class="inp" list="sku-sup-dl" style="flex:1" placeholder="Выберите или введите">
        <button class="btn" onclick="inlineAddSupplier('d-sup')">➕ Новый поставщик</button>
      </div>
    </div>
    <div style="margin-bottom:4px">
      <label for="d-ean" style="${lbl}">Штрихкод EAN-13</label>
      <div style="display:flex;gap:6px">
        <input id="d-ean" class="inp" style="flex:1" placeholder="Пусто = автогенерация">
        <button class="btn" onclick="document.getElementById('d-ean').value=genLocalEan13()">🎲 Сгенерировать</button>
      </div>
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
  const cleanName = nm.trim();
  let r = await rpc('addNewCounterparty', STATE.uid, { type: 'Поставщик', name: cleanName });
  if (r && !r.ok && (r.duplicateCheck || r.isDuplicateWarning)) {
    const simList = Array.isArray(r.similar) && r.similar.length ? ('\n• ' + r.similar.join('\n• ')) : '';
    const msg = (r.message || 'Похожий поставщик уже есть.') + simList +
      '\n\nНажмите OK, чтобы всё равно создать нового «' + cleanName + '»' +
      (Array.isArray(r.similar) && r.similar[0] ? ('\n(или ОТМЕНА, чтобы выбрать «' + r.similar[0] + '»).') : '.');
    if (!confirm(msg)) {
      if (Array.isArray(r.similar) && r.similar[0]) {
        const elSim = document.getElementById(targetInputId);
        if (elSim) elSim.value = r.similar[0];
      }
      return;
    }
    r = await rpc('addNewCounterparty', STATE.uid, { type: 'Поставщик', name: cleanName, force: true });
  }
  alert(r.message || (r.ok ? '✅ Поставщик добавлен' : 'Ошибка'));
  if (r.ok) {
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
    window._stockOvCache = null;
    const el = document.getElementById(targetInputId);
    if (el) el.value = finalName;
  }
}

async function inlineCreateQuickSkuErp(onCreatedCb, defaultName) {
  const nm = prompt('Название нового товара (сразу добавится в Каталог и Склад):', String(defaultName || '').trim());
  if (!nm || !nm.trim()) return;
  const cleanName = nm.trim();
  const priceRaw = prompt('Розничная цена продажи в сомах (можно оставить 0):', '0');
  if (priceRaw === null) return;
  const salePrice = Math.max(0, Number(String(priceRaw).replace(/\s+/g, '').replace(',', '.')) || 0);
  const r = await rpc('createProductSku', STATE.uid, {
    clientReqId: reqId('sku'),
    name: cleanName,
    salePrice: salePrice,
    minStock: 1
  });
  alert((r && r.message) || (r && r.ok ? '✅ Товар добавлен в каталог' : 'Ошибка создания товара'));
  if (!r || !r.ok) return;
  window._stockOvCache = null;
  if (Array.isArray(STATE.catalogCache)) {
    STATE.catalogCache.unshift({ name: cleanName, search: cleanName, max: salePrice, min: 0 });
  }
  ['erp-cat-list', 'stk-prod-dl'].forEach(dlId => {
    const dl = document.getElementById(dlId);
    if (dl) {
      const opt = document.createElement('option');
      opt.value = cleanName;
      dl.insertBefore(opt, dl.firstChild);
    }
  });
  if (typeof onCreatedCb === 'function') onCreatedCb(cleanName, salePrice);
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

// --- v5.8.5: Карточка редактирования товара (1-в-1 МойСклад) ---
function recalcEditSkuPricesErp(force) {
  const buyEl = document.getElementById('es-buy');
  const minEl = document.getElementById('es-min');
  const saleEl = document.getElementById('es-sale');
  const hintEl = document.getElementById('es-price-hint');
  if (!buyEl || !minEl || !saleEl) return;
  const p = calcAutoSkuPricesErp(buyEl.value);
  if (p.min > 0) {
    if (force) { minEl.value = p.min; saleEl.value = p.sale; minEl.dataset.manual = ''; saleEl.dataset.manual = ''; }
    if (hintEl) {
      hintEl.style.display = 'flex';
      hintEl.innerHTML = `<span>💡 По формуле (+25% / +45%): Мин <b>${fmt(p.min)}</b> • Продажа <b>${fmt(p.sale)}</b> • Безопасн. ≈ <b>${fmt(p.safe)}</b> сом</span>` +
        `<button type="button" class="cbtn" onclick="recalcEditSkuPricesErp(true)">↻ Подставить</button>`;
    }
  } else if (hintEl) {
    hintEl.style.display = 'none';
  }
}

async function openEditSkuDrawer(skuName) {
  if (!skuName) return;
  openDrawer('<div style="padding:24px;text-align:center;color:var(--muted)">⏳ Загрузка карточки товара...</div>');
  const [cardRes, ov] = await Promise.all([
    rpc('getProductSkuCard', STATE.uid, { name: skuName }),
    ensureStockOverview()
  ]);
  if (!cardRes || !cardRes.ok || !cardRes.sku) {
    openDrawer(`<div class="banner banner-err">${esc((cardRes && cardRes.message) || 'Не удалось загрузить карточку товара')}</div>`);
    return;
  }
  const s = cardRes.sku;
  const canEdit = Boolean(cardRes.canEdit);
  const fc = (ov && ov.facets) || { categories: [], brands: [], suppliers: [] };
  const uniq = (...arrs) => {
    const seen = Object.create(null), res = [];
    arrs.forEach(a => (a || []).forEach(v => {
      const str = String(v || '').trim();
      if (!str || str === '-') return;
      const k = str.toLowerCase();
      if (!seen[k]) { seen[k] = 1; res.push(str); }
    }));
    return res.sort((x, y) => x.localeCompare(y, 'ru'));
  };
  const brands = uniq(fc.brands, STATE.dicts && STATE.dicts.brands, [s.brand]);
  const suppliers = uniq(fc.suppliers, STATE.dicts && STATE.dicts.counterparties, [s.supplier]);
  const categories = uniq(fc.categories, [s.category]);
  const lbl = 'display:block;font-size:11px;font-weight:700;color:var(--muted);margin-bottom:3px';
  const dis = canEdit ? '' : 'disabled';
  const encOld = encodeURIComponent(s.name || '');
  const safePrint = esc(s.name || '').replace(/'/g, '');

  openDrawer(`
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px">
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
        ${canEdit ? `<button class="btn btn-green" id="es-save-btn" onclick="saveEditSkuErp(decodeURIComponent('${encOld}'))">💾 Сохранить</button>` : ''}
        <button class="btn" onclick="closeDrawer()">Отмена</button>
        <button class="btn" onclick="printLabel('${safePrint}')">🖨 Печать QR</button>
      </div>
      <span style="font-size:11.5px;color:var(--muted)">Код: <b>${esc(s.code || '—')}</b> • стр. ${s.catRow}</span>
    </div>

    <div class="stat-strip" style="margin-bottom:10px">
      <div class="stat-pill"><span class="lbl">Итого:</span><span class="val">${s.total} шт</span></div>
      <div class="stat-pill"><span class="lbl">Маг №1:</span><span class="val">${s.mag}</span></div>
      <div class="stat-pill"><span class="lbl">Скл №1:</span><span class="val">${s.rear}</span></div>
      <div class="stat-pill"><span class="lbl">Ош:</span><span class="val">${s.osh}</span></div>
      <div class="stat-pill"><span class="lbl">Резерв:</span><span class="val">${s.reserved}</span></div>
      <div class="stat-pill"><span class="lbl">Доступно:</span><span class="val" style="color:var(--green)">${s.avail}</span></div>
    </div>

    <datalist id="es-cat-dl">${categories.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
    <datalist id="es-br-dl">${brands.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
    <datalist id="es-sup-dl">${suppliers.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>

    <div style="margin-bottom:10px">
      <label for="es-name" style="${lbl}">* Наименование товара</label>
      <input id="es-name" class="inp" style="width:100%;font-size:14.5px;font-weight:700" value="${esc(s.name)}" ${dis}>
    </div>

    <div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px;margin-bottom:8px">
      <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:10px">
        <div style="font-size:12px;font-weight:800;color:var(--navy);margin-bottom:8px">📋 Общие данные</div>
        <div style="margin-bottom:7px"><label for="es-brand" style="${lbl}">Марка / Бренд</label><input id="es-brand" class="inp" style="width:100%" list="es-br-dl" value="${esc(s.brand)}" ${dis}></div>
        <div style="margin-bottom:7px"><label for="es-cat" style="${lbl}">Категория (Группа)</label><input id="es-cat" class="inp" style="width:100%" list="es-cat-dl" value="${esc(s.category)}" ${dis}></div>
        <div style="margin-bottom:7px"><label for="es-sup" style="${lbl}">Поставщик</label>
          <div style="display:flex;gap:4px"><input id="es-sup" class="inp" style="flex:1;min-width:0" list="es-sup-dl" value="${esc(s.supplier)}" ${dis}>${canEdit ? `<button class="btn" onclick="inlineAddSupplier('es-sup')" title="Новый поставщик">➕</button>` : ''}</div>
        </div>
        <div style="margin-bottom:7px"><label for="es-art" style="${lbl}">Артикул</label><input id="es-art" class="inp" style="width:100%" value="${esc(s.article)}" ${dis}></div>
        <div style="margin-bottom:7px"><label for="es-ean" style="${lbl}">Штрихкод EAN-13</label>
          <div style="display:flex;gap:4px"><input id="es-ean" class="inp" style="flex:1;min-width:0" value="${esc(s.barcode)}" ${dis}>${canEdit ? `<button class="btn" onclick="document.getElementById('es-ean').value=genLocalEan13()" title="Сгенерировать">🎲</button>` : ''}</div>
        </div>
        <div><label for="es-minstk" style="${lbl}">Мин. остаток (порог «К закупу», шт)</label><input id="es-minstk" class="inp" style="width:100%" type="number" value="${s.minStock}" ${dis}></div>
      </div>

      <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:10px">
        <div style="font-size:12px;font-weight:800;color:var(--navy);margin-bottom:8px">💰 Цены и маржа</div>
        <div style="margin-bottom:7px"><label for="es-buy" style="${lbl}">Закупочная цена (сом)</label><input id="es-buy" class="inp" style="width:100%" type="number" value="${s.buyPrice || ''}" oninput="recalcEditSkuPricesErp(false)" ${dis}></div>
        <div style="margin-bottom:7px"><label for="es-min" style="${lbl}">Минимальная цена (сом) ${s.minPriceIsFormula ? '<span style="color:#0D8A56">• ⚙️ авто</span>' : ''}</label><input id="es-min" class="inp" style="width:100%" type="number" value="${s.minPrice || ''}" placeholder="Пусто = формула +25%" ${dis}></div>
        <div style="margin-bottom:7px"><label for="es-sale" style="${lbl}">Цена продажи (сом) ${s.salePriceIsFormula ? '<span style="color:#0D8A56">• ⚙️ авто</span>' : ''}</label><input id="es-sale" class="inp" style="width:100%" type="number" value="${s.salePrice || ''}" placeholder="Пусто = формула +45%" ${dis}></div>
        <div id="es-price-hint" style="display:none;align-items:center;justify-content:space-between;gap:6px;background:#F0FDF4;border:1px solid #BBF7D0;color:#166534;border-radius:8px;padding:6px 8px;font-size:11px;margin-bottom:8px"></div>
        <div style="font-size:11.5px;color:var(--muted);line-height:1.6;border-top:1px dashed #CBD5E1;padding-top:6px">
          <div>Ср. себестоимость: <b>${fmt(s.avgCost)} сом</b></div>
          <div>Безопасная мин. цена: <b>${s.safeMinPrice ? fmt(s.safeMinPrice) + ' сом' : '—'}</b></div>
          <div>Факт. маржа: <b>${s.marginPct !== null ? s.marginPct + '%' : '—'}</b></div>
        </div>
      </div>
    </div>

    <div style="font-size:11px;color:var(--muted)">
      ℹ️ При изменении наименования система автоматически обновит его в Каталоге, Остатках, Справочнике, Складе и Заказах — остатки и себестоимость не потеряются.
    </div>
  `);
  recalcEditSkuPricesErp(false);
}

async function saveEditSkuErp(oldName) {
  const btn = document.getElementById('es-save-btn');
  const newName = (document.getElementById('es-name')?.value || '').trim();
  if (!newName) { alert('Введите наименование товара'); return; }
  const minRaw = (document.getElementById('es-min')?.value || '').trim();
  const saleRaw = (document.getElementById('es-sale')?.value || '').trim();
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Сохраняем...'; }
  try {
    const r = await rpc('updateProductSku', STATE.uid, {
      oldName: oldName,
      name: newName,
      brand: (document.getElementById('es-brand')?.value || '').trim(),
      category: (document.getElementById('es-cat')?.value || '').trim(),
      supplier: (document.getElementById('es-sup')?.value || '').trim(),
      article: (document.getElementById('es-art')?.value || '').trim(),
      barcode: (document.getElementById('es-ean')?.value || '').trim(),
      buyPrice: Number(document.getElementById('es-buy')?.value) || 0,
      minPrice: minRaw ? (Number(minRaw) || 0) : 0,
      salePrice: saleRaw ? (Number(saleRaw) || 0) : 0,
      useAutoMin: !minRaw,
      useAutoSale: !saleRaw,
      minStock: Number(document.getElementById('es-minstk')?.value) || 0
    });
    if (!r || !r.ok) { alert((r && r.message) || 'Ошибка сохранения'); return; }
    // Точечно обновляем кэш (0-мс UX без перезагрузки всей вкладки!)
    const s = r.sku || {};
    const oldLow = String(oldName || '').toLowerCase();
    if (window._stockOvCache && Array.isArray(window._stockOvCache.items)) {
      const it = window._stockOvCache.items.find(x => String(x.name || '').toLowerCase() === oldLow);
      if (it) {
        it.name = s.name || newName;
        it.search = s.name || newName;
        it.firm = s.brand || '';
        it.category = s.category || '';
        it.supplier = s.supplier || '';
        it.ean = s.barcode || it.ean;
        if (s.buyPrice > 0 && !it.avgCost) it.avgCost = s.buyPrice;
        if (s.minPrice > 0) it.min = s.minPrice;
        if (s.salePrice > 0) it.max = s.salePrice;
        it.minStock = s.minStock;
      }
    }
    if (Array.isArray(STATE.catalogCache)) {
      const c = STATE.catalogCache.find(x => String(x.name || '').toLowerCase() === oldLow);
      if (c) {
        c.name = s.name || newName;
        c.search = s.name || newName;
        c.firm = s.brand || '';
        c.category = s.category || '';
        c.supplier = s.supplier || '';
        if (s.minPrice > 0) c.min = s.minPrice;
        if (s.salePrice > 0) c.max = s.salePrice;
      }
    }
    closeDrawer();
    applyStockBalancesLocal();
    if (typeof toast === 'function') toast(r.message || '✅ Сохранено');
    else alert(r.message || '✅ Сохранено');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '💾 Сохранить'; }
  }
}

async function openBatchReceiptDrawer(prefillSupplier) {
  const ov = await ensureStockOverview();
  STATE.receiptItems = [{ product: '', qty: 1, price: 0, salePrice: 0 }];
  window._rcSupPrefill = prefillSupplier || '';
  window._rcRate = (ov && ov.usdRate) || STATE.usdRate || 87.45;
  renderReceiptDrawer();
}

// --- v5.8.7: Ожидаемое поступление (Офис создаёт с ценами -> Завсклад принимает вслепую) ---
async function openExpectedSupplyDrawer() {
  const ov = await ensureStockOverview();
  STATE.expSupplyItems = [{ product: '', qty: 1, price: 0 }];
  window._rcRate = (ov && ov.usdRate) || STATE.usdRate || 87.45;
  const fc = (ov && ov.facets) || { suppliers: [] };
  const prodOpts = ((ov && ov.items) || []).slice(0, 1200).map(x => `<option value="${esc(x.name)}">`).join('');
  openDrawer(`<h2 style="margin-bottom:6px">📋 Создать ожидаемое поступление</h2>
    <div style="font-size:11.5px;color:var(--muted);margin-bottom:8px">Товар НЕ встанет на остатки, пока завсклад не пересчитает факт и не нажмёт «Принять». Цены завскладу скрыты.</div>
    <datalist id="ex-sup-dl">${(fc.suppliers||[]).map(s=>`<option value="${esc(s)}">`).join('')}</datalist>
    <datalist id="ex-prod-dl">${prodOpts}</datalist>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
      <select id="ex-br" class="inp"><option>Бишкек — Склад №1</option><option>Бишкек — Магазин №1</option><option>Ош — Склад №2</option></select>
      <select id="ex-cur" class="inp" onchange="document.getElementById('ex-rate-wrap').style.display=this.value==='USD'?'block':'none'"><option value="KGS">KGS (Сомы)</option><option value="USD">USD (Доллары)</option></select>
    </div>
    <div id="ex-rate-wrap" style="display:none;margin-bottom:8px"><label style="font-size:11.5px;font-weight:700">Курс USD<input id="ex-rate" class="inp" type="number" step="0.01" style="width:100%" value="${window._rcRate || 87.45}"></label></div>
    <div style="display:flex;gap:6px;margin-bottom:8px">
      <input id="ex-sup" class="inp" list="ex-sup-dl" style="flex:1" placeholder="* Поставщик">
      <button class="btn" onclick="inlineAddSupplier('ex-sup')">➕ Новый</button>
    </div>
    <div id="ex-rows"></div>
    <button class="btn" style="width:100%;margin-bottom:8px" onclick="STATE.expSupplyItems.push({product:'',qty:1,price:0});renderExpectedSupplyRows()">➕ Добавить позицию</button>
    <input id="ex-comm" class="inp" style="width:100%;margin-bottom:10px" placeholder="Комментарий (машина, ожидаемая дата...)">
    <button class="btn btn-primary" style="width:100%" onclick="submitExpectedSupplyErp()">✅ Отправить завскладу на приёмку</button>`);
  renderExpectedSupplyRows();
}

function renderExpectedSupplyRows() {
  const box = document.getElementById('ex-rows');
  if (!box) return;
  box.innerHTML = (STATE.expSupplyItems || []).map((it, i) => `<div style="display:grid;grid-template-columns:2fr 64px 95px 28px;gap:4px;margin-bottom:5px;align-items:center">
    <input class="inp" list="ex-prod-dl" value="${esc(it.product)}" onchange="STATE.expSupplyItems[${i}].product=this.value" placeholder="Товар">
    <input class="inp" type="number" min="1" value="${it.qty}" onchange="STATE.expSupplyItems[${i}].qty=+this.value" placeholder="План">
    <input class="inp" type="number" step="any" value="${it.price}" onchange="STATE.expSupplyItems[${i}].price=+this.value" placeholder="Закуп">
    <button class="cbtn" onclick="STATE.expSupplyItems.splice(${i},1);if(!STATE.expSupplyItems.length)STATE.expSupplyItems.push({product:'',qty:1,price:0});renderExpectedSupplyRows()">×</button>
  </div>`).join('');
}

async function submitExpectedSupplyErp() {
  const cur = document.getElementById('ex-cur').value;
  const r = await rpc('createExpectedSupplyV58', STATE.uid, {
    branch: document.getElementById('ex-br').value,
    supplier: document.getElementById('ex-sup').value.trim(),
    currency: cur,
    rate: cur === 'USD' ? (Number(document.getElementById('ex-rate').value) || window._rcRate || 87.45) : 1,
    comment: document.getElementById('ex-comm').value,
    items: (STATE.expSupplyItems || []).filter(x => x.product && x.qty > 0)
  });
  if (!r || !r.ok) { alert((r && r.message) || 'Ошибка'); return; }
  window._expSupplyCacheV58 = null;
  closeDrawer();
  STATE.stockTab = 'expected';
  refreshCurrentPage();
  if (typeof toast === 'function') toast(r.message);
}

async function confirmExpectedSupplyErp(expId, count) {
  const factQtys = [];
  for (let i = 0; i < count; i++) {
    const el = document.getElementById('exp-fq-' + expId + '-' + i);
    factQtys.push(el ? Number(el.value) : 0);
  }
  const cmt = (document.getElementById('exp-cmt-' + expId)?.value || '').trim();
  const r = await rpc('confirmExpectedSupplyV58', STATE.uid, { id: expId, factQtys: factQtys, comment: cmt });
  alert((r && r.message) || 'Готово');
  if (r && r.ok) { window._expSupplyCacheV58 = null; window._stockOvCache = null; refreshCurrentPage(); }
}

async function cancelExpectedSupplyErp(expId) {
  if (!confirm('Отменить ожидаемое поступление ' + expId + '?')) return;
  const r = await rpc('cancelExpectedSupplyV58', STATE.uid, { id: expId });
  if (r && r.ok) { window._expSupplyCacheV58 = null; refreshCurrentPage(); }
  else alert((r && r.message) || 'Ошибка');
}

async function savePendingPriceErp(row, usdDef) {
  const price = Number(document.getElementById('pp-price-' + row)?.value) || 0;
  const currency = document.getElementById('pp-cur-' + row)?.value || 'KGS';
  const payStatus = document.getElementById('pp-pay-' + row)?.value || 'Карыз (в долг)';
  if (!(price > 0)) { alert('Укажите закупочную цену больше 0'); return; }
  const r = await rpc('setPendingStockPriceV58', STATE.uid, { row: row, price: price, currency: currency, rate: usdDef || 87.45, payStatus: payStatus });
  if (!r || !r.ok) { alert((r && r.message) || 'Ошибка'); return; }
  const tr = document.getElementById('pp-row-' + row);
  if (tr) tr.remove();
  window._expSupplyCacheV58 = null;
  window._stockOvCache = null;
  if (typeof toast === 'function') toast(r.message);
}

function renderReceiptDrawer() {
  const ov = window._stockOvCache || {};
  const fc = ov.facets || { suppliers: [] };
  const prodOpts = (ov.items || []).slice(0, 1200).map(x => `<option value="${esc(x.name)}">`).join('');
  openDrawer(`<h2 style="margin-bottom:8px">📥 Приёмка от поставщика</h2>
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
    <div id="rc-rows"></div>
    <div style="display:flex;gap:6px;margin-bottom:10px">
      <button class="btn" style="flex:1" onclick="STATE.receiptItems.push({product:'',qty:1,price:0,salePrice:0});renderReceiptRowsOnly()">➕ Добавить позицию</button>
      <button class="btn btn-green" onclick="openNewSkuDrawer()">➕ Новый товар</button>
    </div>
    <input id="rc-comm" class="inp" style="width:100%;margin-bottom:10px" placeholder="Комментарий">
    <button class="btn btn-primary" style="width:100%" onclick="submitBatchReceipt()">✅ Провести приёмку</button>`);
  renderReceiptRowsOnly();
}

function renderReceiptRowsOnly() {
  const box = document.getElementById('rc-rows');
  if (!box) return;
  box.innerHTML = STATE.receiptItems.map((it, i) => `<div style="display:grid;grid-template-columns:2fr 58px 85px 85px 28px;gap:4px;margin-bottom:5px;align-items:center">
    <input class="inp" list="rc-prod-dl" value="${esc(it.product)}" onchange="pickReceiptSku(${i},this.value)" placeholder="Товар / штрихкод">
    <input class="inp" type="number" value="${it.qty}" onchange="STATE.receiptItems[${i}].qty=+this.value" placeholder="Кол">
    <input class="inp" type="number" value="${it.price}" onchange="STATE.receiptItems[${i}].price=+this.value" placeholder="Закуп">
    <input class="inp" type="number" value="${it.salePrice}" onchange="STATE.receiptItems[${i}].salePrice=+this.value" placeholder="Прод.">
    <button class="cbtn" onclick="STATE.receiptItems.splice(${i},1);if(!STATE.receiptItems.length)STATE.receiptItems.push({product:'',qty:1,price:0,salePrice:0});renderReceiptRowsOnly()">×</button>
  </div>`).join('');
}

function pickReceiptSku(i, val) {
  STATE.receiptItems[i].product = val;
  const f = (STATE.catalogCache || []).find(x => (x.name || '').toLowerCase() === String(val || '').trim().toLowerCase());
  if (f) {
    if (!STATE.receiptItems[i].price && f.avgCost) STATE.receiptItems[i].price = f.avgCost;
    if (!STATE.receiptItems[i].salePrice && f.max) STATE.receiptItems[i].salePrice = f.max;
  }
  renderReceiptRowsOnly();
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
  return openStockDocCardErp(row);
}

function openStockDocCardErp(row) {
  const it = (STATE.stockJournalItems || []).find(x => x.row === row);
  if (!it) return;
  const canEdit = Boolean(STATE.perms && STATE.perms.isAdmin && !it.isStop);
  const isPurchase = /приход/i.test(it.opType || '');
  const orderMatch = String(it.supplier || it.comment || '').match(/(МС-\d+|ЗК-\d{2}-\d+|#?[БО]-\d+)/i);
  const linkedOrderId = orderMatch ? orderMatch[1] : '';

  const createBasedOn = [];
  if (isPurchase && it.supplier && !it.isStop) {
    createBasedOn.push({
      label: '💸 Оплатить поставщику',
      onClick: `openCashInputDrawer('Расход',{article:'Оплата поставщику',counterparty:'${esc(it.supplier)}',amount:${Number(it.sumKgs)||0},comment:'По документу ${esc(it.id)}'})`
    });
  }
  if (!it.isStop) {
    createBasedOn.push({
      label: '🔄 Переместить этот товар',
      onClick: `openStockDocDrawer()`
    });
  }

  const mainHtml = canEdit ? `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
      <label style="grid-column:1/-1;font-size:12px">Товар<input id="se-prod" class="inp" style="width:100%" value="${esc(it.product)}"></label>
      <label style="font-size:12px">Склад / Точка<select id="se-br" class="inp" style="width:100%"><option${it.branch==='Бишкек — Склад №1'?' selected':''}>Бишкек — Склад №1</option><option${it.branch==='Бишкек — Магазин №1'?' selected':''}>Бишкек — Магазин №1</option><option${it.branch==='Ош — Склад №2'?' selected':''}>Ош — Склад №2</option></select></label>
      <label style="font-size:12px">Операция<input id="se-op" class="inp" style="width:100%" value="${esc(it.opType)}"></label>
      <label style="font-size:12px">Кол-во (шт)<input id="se-qty" class="inp" type="number" step="any" style="width:100%" value="${it.qty}"></label>
      <label style="font-size:12px">Валюта<select id="se-cur" class="inp" style="width:100%"><option value="KGS"${it.currency==='KGS'?' selected':''}>KGS</option><option value="USD"${it.currency==='USD'?' selected':''}>USD</option></select></label>
      <label style="font-size:12px">Цена за 1 шт<input id="se-price" class="inp" type="number" step="any" style="width:100%" value="${it.price}"></label>
      <label style="font-size:12px">Курс<input id="se-rate" class="inp" type="number" step="any" style="width:100%" value="${it.rate}"></label>
      <label style="font-size:12px">Поставщик / Контрагент<input id="se-sup" class="inp" style="width:100%" value="${esc(it.supplier)}"></label>
      <label style="font-size:12px">Статус оплаты<input id="se-pay" class="inp" style="width:100%" value="${esc(it.payStatus)}"></label>
      <label style="grid-column:1/-1;font-size:12px">Причина правки (в журнал аудита)<input id="se-reason" class="inp" style="width:100%" placeholder="Укажите причину при изменении..."></label>
    </div>
  ` : `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:12.5px">
      <div class="card" style="margin:0;padding:10px;grid-column:1/-1"><div style="font-size:11px;color:#64748B">Товар</div><div style="font-weight:800;font-size:14px">${esc(it.product)}</div></div>
      <div class="card" style="margin:0;padding:10px"><div style="font-size:11px;color:#64748B">Склад / Точка</div><b>${esc(it.branch)}</b></div>
      <div class="card" style="margin:0;padding:10px"><div style="font-size:11px;color:#64748B">Операция</div><b>${esc(it.opType)}</b></div>
      <div class="card" style="margin:0;padding:10px"><div style="font-size:11px;color:#64748B">Поставщик / Контрагент</div><b>${esc(it.supplier || '—')}</b></div>
      <div class="card" style="margin:0;padding:10px"><div style="font-size:11px;color:#64748B">Статус оплаты</div><b>${esc(it.payStatus || '—')}</b></div>
      ${it.comment ? `<div class="card" style="margin:0;padding:10px;grid-column:1/-1"><div style="font-size:11px;color:#64748B">Комментарий</div>${esc(it.comment)}</div>` : ''}
    </div>
  `;

  const linkedNodes = [];
  if (linkedOrderId) {
    linkedNodes.push(`<div class="ms-node clickable" onclick="openOrderDrawer('${esc(linkedOrderId)}')"><div class="ms-node-body"><div class="ms-node-type">📦 Заказ покупателя</div><div class="ms-node-id">${esc(linkedOrderId)}</div><div class="ms-node-meta">Открыть карточку заказа</div></div><div class="ms-node-bar ms-bar-blue">Связан</div></div>`);
  }
  if (isPurchase && it.supplier) {
    linkedNodes.push(`<div class="ms-node clickable" onclick="closeDrawer();goSec('suppliers')"><div class="ms-node-body"><div class="ms-node-type">🏭 Поставщик (Аласа бересе)</div><div class="ms-node-id">${esc(it.supplier)}</div><div class="ms-node-meta">Перейти к расчётам с поставщиком</div></div><div class="ms-node-bar ms-bar-orange">${esc(it.payStatus || 'Поставщик')}</div></div>`);
  }
  linkedNodes.push(`<div class="ms-node clickable" onclick="closeDrawer();goSec('stock')"><div class="ms-node-body"><div class="ms-node-type">📦 Товар в каталоге</div><div class="ms-node-id">${esc(it.product)}</div><div class="ms-node-meta">${esc(it.branch)} • ${it.qty} шт.</div></div><div class="ms-node-bar ms-bar-green">Склад</div></div>`);

  openDrawer(renderUnifiedDocShellErp({
    prefix: 'sd',
    title: `${it.opType || 'Складской документ'} ${it.id || ('стр. ' + row)}`,
    date: it.date,
    subtitleHtml: `${it.isStop ? '<span class="badge" style="background:#FEE2E2;color:#DC2626">🚫 ОТМЕНЕНО</span> • ' : ''}<b>${esc(it.branch)}</b>${it.supplier ? (' • ' + esc(it.supplier)) : ''}`,
    metrics: [
      { label: 'Кол-во', value: `${it.qty} шт.` },
      { label: 'Цена', value: `${it.price} ${esc(it.currency || 'KGS')}` },
      { label: 'Сумма', value: fmt(it.sumKgs), color: 'var(--ms-topbar)' }
    ],
    saveOnClick: canEdit ? `saveStockEditErp(${row}, true)` : '',
    createBasedOn: createBasedOn,
    printOnClick: `printStockDocErp(${row})`,
    copyOnClick: `copyTextErp('Складской документ ${esc(it.id)} от ${esc(it.date)}\\n${esc(it.opType)} • ${esc(it.branch)}\\nТовар: ${esc(it.product)} × ${it.qty} шт.\\nСумма: ${fmt(it.sumKgs)}\\nПоставщик: ${esc(it.supplier || '-')}', 'Реквизиты документа скопированы')`,
    stornoOnClick: canEdit ? `stornoStockErp(${row})` : '',
    mainHtml: mainHtml,
    linkedCount: linkedNodes.length,
    linkedHtml: `<div class="ms-tree-nodes" style="display:flex;flex-wrap:wrap;gap:10px;padding:6px 0">${linkedNodes.join('')}</div>`,
    chatRefType: 'stock',
    chatRefId: it.id || ('СК-стр-' + row),
    chatTitle: `${it.opType || 'Склад'} ${it.id || row} — ${it.product || ''}`
  }));
}

function printStockDocErp(row) {
  const it = (STATE.stockJournalItems || []).find(x => x.row === row);
  if (!it) return;
  const html = `
    <h1>${esc(it.opType || 'Складская накладная')} № ${esc(it.id || row)}</h1>
    <div class="meta">Дата: <b>${esc(it.date)}</b> • Склад / Точка: <b>${esc(it.branch)}</b> • Компания: <b>Элтой Строй</b></div>
    <div class="meta">Поставщик / Контрагент: <b>${esc(it.supplier || '—')}</b> • Статус оплаты: <b>${esc(it.payStatus || '—')}</b></div>
    <table>
      <thead><tr><th>№</th><th>Наименование товара</th><th>Кол-во</th><th>Цена</th><th>Валюта</th><th>Сумма (сом)</th></tr></thead>
      <tbody><tr><td>1</td><td><b>${esc(it.product)}</b></td><td>${it.qty} шт.</td><td>${it.price}</td><td>${esc(it.currency || 'KGS')}</td><td><b>${fmt(it.sumKgs)}</b></td></tr></tbody>
    </table>
    ${it.comment ? `<div class="meta">Комментарий: ${esc(it.comment)}</div>` : ''}
    <div class="signs"><div class="sign">Сдал / Отпустил: ___________________</div><div class="sign">Принял (Склад): ___________________</div></div>
  `;
  printHtmlDocumentErp(`Накладная ${it.id || row}`, html);
}
async function saveStockEditErp(row, closeAfter = true) {
  const r = await rpc('adminEditStockEntry', STATE.uid, {
    row, product: document.getElementById('se-prod').value, branch: document.getElementById('se-br').value,
    opType: document.getElementById('se-op').value, qty: document.getElementById('se-qty').value,
    currency: document.getElementById('se-cur').value, price: document.getElementById('se-price').value,
    rate: document.getElementById('se-rate').value, supplier: document.getElementById('se-sup').value,
    payStatus: document.getElementById('se-pay').value, reason: document.getElementById('se-reason').value
  });
  alert(r.message || 'Готово');
  if (r.ok) {
    window._stockOvCache = null;
    renderStock(document.getElementById('main-content'), false);
    if (closeAfter) closeDrawer();
  }
}
async function stornoStockErp(row) {
  const reason = prompt('Укажите причину отмены документа Склада стр. ' + row + ':');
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

// --- ИНВЕНТАРИЗАЦИЯ + ВСТРОЕННЫЙ ИНСТРУКТАЖ (0-МС ФИЛЬТРЫ И ВВОД БЕЗ ПЕРЕРИСОВКИ) ---
async function renderInventory(main, forceReload=false) {
  main = resolveSecPane(main, 'inventory');
  const inv = STATE.inv;
  if (forceReload || !inv.items.length) {
    const [r, hist] = await Promise.all([
      rpc('getInventoryCatalogForBranch', STATE.uid, inv.branch),
      rpc('getInventoryAuditsList', STATE.uid, 15).catch(() => ({ items: [] }))
    ]);
    if (!r || !r.ok) { main.innerHTML = `<div class="card">${esc((r&&r.message)||'Ошибка')}</div>`; return; }
    inv.items = r.items || [];
    inv.canApprove = Boolean(r.canApprove);
    inv.draftId = r.draft ? r.draft.invId : '';
    inv.counts = r.draft ? Object.assign({}, r.draft.countsMap || {}) : {};
    inv.zeroUncounted = r.draft ? Boolean(r.draft.zeroUncounted) : false;
    inv.history = (hist && hist.items) || [];
  } else if (!inv.history) {
    const hist = await rpc('getInventoryAuditsList', STATE.uid, 15).catch(() => ({ items: [] }));
    inv.history = (hist && hist.items) || [];
  }

  main.innerHTML = `
    <div class="toolbar"><h2 style="font-size:18px">📋 Инвентаризация (Ревизия точки)</h2>
      <select class="inp" onchange="STATE.inv.branch=this.value;localStorage.setItem('ERP_INV_BR',this.value);renderInventory(document.getElementById('main-content'),true)">
        <option${inv.branch==='Бишкек — Склад №1'?' selected':''}>Бишкек — Склад №1</option>
        <option${inv.branch==='Бишкек — Магазин №1'?' selected':''}>Бишкек — Магазин №1</option>
        <option${inv.branch==='Ош — Склад №2'?' selected':''}>Ош — Склад №2</option>
      </select>
      <div style="display:inline-flex;gap:4px;align-items:center">
        <input id="inv-q" class="inp" value="${esc(inv.q)}" placeholder="Поиск / код / EAN..." oninput="STATE.inv.q=this.value" onkeydown="if(event.key==='Enter')applyInvFilterLocal()">
        <button type="button" class="btn btn-primary" onclick="STATE.inv.q=document.getElementById('inv-q').value;applyInvFilterLocal()">🔍 Найти</button>
      </div>
      <button class="chip ${inv.filter==='nz'?'active':''}" data-iflt="nz" onclick="setInvFilterLocal('nz')">Остаток ≠ 0</button>
      <button class="chip ${inv.filter==='all'?'active':''}" data-iflt="all" onclick="setInvFilterLocal('all')">Все</button>
      <button class="chip ${inv.filter==='cnt'?'active':''}" data-iflt="cnt" onclick="setInvFilterLocal('cnt')">Введённые</button>
      <button class="chip ${inv.filter==='diff'?'active':''}" data-iflt="diff" onclick="setInvFilterLocal('diff')">Расхождения</button>
      <button class="btn" onclick="renderInventory(document.getElementById('main-content'),true)">↻ Обновить</button>
    </div>
    <details class="alert-bar" style="background:#EFF6FF;border-color:#93C5FD">
      <summary style="color:#1E40AF"><span>📖 Инструктаж: как правильно провести ревизию <span style="font-weight:400;margin-left:4px">▸ открыть</span></span></summary>
      <ol style="margin:5px 0 0 18px;font-size:11.5px;line-height:1.45">
        <li>Выберите свою точку (склад/магазин) — пересчёт ведётся строго отдельно по каждой точке.</li>
        <li>Вбивайте фактическое количество в столбец «Факт». Можно сохранять <b>«💾 Черновик»</b> и продолжить позже.</li>
        <li>Если пересчитали <b>всё</b> на точке — отметьте «Обнулить ненайденные позиции точки».</li>
        <li>Нажмите <b>«✅ Утвердить ревизию»</b> (только Админ) — излишки и недостачи проведутся в <code>База_Склад</code> без искажения Кассы и «Аласа бересе». Скачайте CSV для переноса в МойСклад.</li>
      </ol>
    </details>
    <div class="alert-bar" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between">
      <div id="inv-summary"></div>
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
        <label style="font-size:11.5px;font-weight:700"><input type="checkbox" ${inv.zeroUncounted?'checked':''} onchange="STATE.inv.zeroUncounted=this.checked"> Обнулить ненайденные</label>
        <button class="btn" onclick="saveInvDraftErp()">💾 Черновик</button>
        <button class="btn" onclick="downloadInvCsvErp()">📥 CSV для МС</button>
        ${inv.canApprove?`<button class="btn btn-green" onclick="approveInvErp()">✅ Утвердить (ИНВ)</button>`:''}
      </div>
    </div>
    <div id="inv-table-wrap"></div>
    <details id="inv-hist-wrap" class="card" style="margin-top:8px">
      <summary style="cursor:pointer;font-weight:800;font-size:12.5px">📜 История инвентаризаций (${(inv.history||[]).length})</summary>
      <div class="table-wrap" data-fixed-height="1" style="max-height:24vh;margin-top:6px"><table><thead><tr><th>ID</th><th>Дата</th><th>Точка</th><th>Статус</th><th>Автор</th><th>Поз.</th><th>Излишки</th><th>Недостачи</th></tr></thead><tbody>
      ${(inv.history||[]).map(x=>`<tr><td><b>${esc(x.invId)}</b></td><td>${esc(x.date)}</td><td>${esc(x.branch)}</td><td>${statusPill(x.status)}</td><td>${esc(x.author)}</td><td>${x.countedItems}</td><td style="color:var(--green)">+${x.surplusQty} (${fmt(x.surplusSom)} с)</td><td style="color:var(--red)">−${x.shortageQty} (${fmt(x.shortageSom)} с)</td></tr>`).join('')}
      </tbody></table></div></details>`;
  updateInvSummaryOnly();
  applyInvFilterLocal();
}

function setInvFilterLocal(flt) {
  STATE.inv.filter = flt;
  document.querySelectorAll('[data-iflt]').forEach(el => el.classList.toggle('active', el.dataset.iflt === flt));
  applyInvFilterLocal();
}

function updateInvSummaryOnly() {
  const el = document.getElementById('inv-summary');
  if (!el) return;
  const inv = STATE.inv;
  let cnt=0, surp=0, shor=0, surpS=0, shorS=0;
  inv.items.forEach(it=>{
    if(inv.counts[it.name]!==undefined){
      cnt++; const d = inv.counts[it.name] - it.bookQty;
      if(d>0){ surp+=d; surpS+=d*it.avgCost; } else if(d<0){ shor+=Math.abs(d); shorS+=Math.abs(d)*it.avgCost; }
    }
  });
  el.innerHTML = `${inv.draftId?`<b>Черновик ${esc(inv.draftId)}</b> • `:''}Введено: <b>${cnt}</b> • Излишки: <b style="color:var(--green)">+${surp} шт (${fmt(Math.round(surpS))} с)</b> • Недостачи: <b style="color:var(--red)">−${shor} шт (${fmt(Math.round(shorS))} с)</b>`;
}

function onInvQtyChange(visIdx, inputEl) {
  const it = (window._invVisibleItems || [])[visIdx];
  if (!it) return;
  const raw = String(inputEl.value || '').trim();
  if (raw === '') delete STATE.inv.counts[it.name];
  else STATE.inv.counts[it.name] = Number(raw);
  const diff = raw === '' ? null : (Number(raw) - it.bookQty);
  const col = diff === null ? 'var(--muted)' : (diff > 0 ? 'var(--green)' : (diff < 0 ? 'var(--red)' : 'var(--muted)'));
  const tr = inputEl.closest('tr');
  if (tr && tr.children.length >= 6) {
    tr.children[4].style.color = col;
    tr.children[4].textContent = diff === null ? '—' : ((diff > 0 ? '+' : '') + diff);
    tr.children[5].style.color = col;
    tr.children[5].textContent = diff === null ? '—' : fmt(Math.round(diff * it.avgCost));
  }
  updateInvSummaryOnly();
}

function applyInvFilterLocal() {
  const wrap = document.getElementById('inv-table-wrap');
  if (!wrap) return;
  const inv = STATE.inv;
  const q = String(inv.q || '').trim().toLowerCase();
  const list = inv.items.filter(it=>{
    const has = inv.counts[it.name] !== undefined;
    const diff = has ? (inv.counts[it.name] - it.bookQty) : 0;
    if (q && (String(it.name||'')+' '+String(it.code||'')+' '+String(it.ean||'')).toLowerCase().indexOf(q)===-1) return false;
    if (inv.filter==='nz' && it.bookQty===0 && !has) return false;
    if (inv.filter==='cnt' && !has) return false;
    if (inv.filter==='diff' && (!has || diff===0)) return false;
    return true;
  }).slice(0, 250);
  window._invVisibleItems = list;
  wrap.innerHTML = `<div class="table-wrap" style="max-height:50vh"><table><thead><tr><th>Товар</th><th>Код</th><th>Учёт</th><th>Факт</th><th>Разница (шт)</th><th>Разница (сом)</th></tr></thead><tbody>
    ${list.map((it, idx)=>{
      const fv = inv.counts[it.name]!==undefined ? inv.counts[it.name] : '';
      const diff = fv!=='' ? (Number(fv)-it.bookQty) : null;
      const col = diff===null?'var(--muted)':(diff>0?'var(--green)':diff<0?'var(--red)':'var(--muted)');
      return `<tr><td><b>${esc(it.name)}</b></td><td>${esc(it.code)}</td><td><b>${it.bookQty}</b></td>
        <td><input class="inp" type="number" min="0" step="1" style="width:82px;text-align:center;font-weight:800" value="${fv}" oninput="onInvQtyChange(${idx}, this)"></td>
        <td style="font-weight:800;color:${col}">${diff===null?'—':(diff>0?'+':'')+diff}</td>
        <td style="font-weight:700;color:${col}">${diff===null?'—':fmt(Math.round(diff*it.avgCost))}</td></tr>`;
    }).join('') || '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:18px">Позиций нет</td></tr>'}
  </tbody></table></div>`;
}

async function saveInvDraftErp() {
  const counts = Object.keys(STATE.inv.counts).map(k=>({ product: k, factQty: STATE.inv.counts[k] }));
  const r = await rpc('saveInventoryDraft', STATE.uid, { invId: STATE.inv.draftId, branch: STATE.inv.branch, zeroUncounted: STATE.inv.zeroUncounted, counts, comment: 'Ревизия через Web ERP' });
  alert(r.message || 'Готово'); if (r.ok) { STATE.inv.draftId = r.invId; updateInvSummaryOnly(); }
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
