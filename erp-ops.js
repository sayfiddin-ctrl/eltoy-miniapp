/**
 * Элтой Строй ERP v5.3.A2 — Отделы: Логистика/Выкупы, Магазин (офлайн-касса),
 * Сервисный центр, Документы B2B, Отчёты ОП и Заявки на закуп.
 */

// 1. ЛОГИСТИКА И ВЫКУПЫ (С КОНТУРОМ «ВЫКУПЫ У ЛОГИСТОВ» v5.5)
async function renderLogistics(main) {
  main = resolveSecPane(main, 'logistics');
  const [r, cod] = await Promise.all([
    rpc('getLogisticsData', STATE.uid),
    rpc('getLogistCodOverviewV55', STATE.uid).catch(() => ({ ok: false }))
  ]);
  if (!r || !r.ok) { main.innerHTML = `<div class="card">${esc((r&&r.message)||'Нет доступа')}</div>`; return; }
  window._logistCodCacheV55 = (cod && cod.ok) ? cod : null;
  const toShip = r.toShip || [];
  const active = r.activeShipments || [];
  const archive = r.deliveredArchive || [];
  const codTotal = active.reduce((s, x) => s + (Number(x.debt || x.codAmount) || 0), 0);
  const codOnHand = (cod && cod.ok) ? Number(cod.totalOnHand || 0) : 0;
  const codPendList = (cod && cod.ok && cod.pendingHandovers) || [];
  const codLogists = (cod && cod.ok && cod.logists) || [];
  const codRecent = (cod && cod.ok && cod.recent) || [];

  const codBtnsHtml = `<div style="display:flex;gap:4px;flex-wrap:wrap">
    <button class="btn" style="padding:2px 7px;font-size:11px" onclick="openLogistPickupDrawer()">➕ Выкуп</button>
    <button class="btn btn-green" style="padding:2px 7px;font-size:11px" onclick="openLogistHandoverDrawer()">💵 Сдать</button>
    <button class="btn" style="padding:2px 7px;font-size:11px" onclick="openLogistDeductionDrawer()">🛣 Дорога</button>
    <button class="btn" style="padding:2px 7px;font-size:11px" onclick="submitLogistExplanationUi()">📝 Объяснение</button>
  </div>`;
  const codIsEmpty = codOnHand <= 0 && !codPendList.length;
  const codBlockHtml = (cod && cod.ok) ? (codIsEmpty
    ? `<div class="alert-bar">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
          <span>💼 <b>Выкупы у логистов:</b> <span style="color:var(--green);font-weight:800">0 сом</span></span>
          ${codBtnsHtml}
        </div>
        ${codRecent.length ? `<details style="font-size:11px;margin-top:4px"><summary style="cursor:pointer;font-weight:600;color:var(--muted)">История операций ВЛ-* (${codRecent.length})</summary>
          <div class="table-wrap" data-fixed-height="1" style="max-height:20vh;margin-top:4px"><table><thead><tr><th>ID</th><th>Дата</th><th>Логист</th><th>Тип</th><th>Заказ</th><th>Сумма</th><th>Статус</th><th>Комментарий</th></tr></thead><tbody>
            ${codRecent.slice(0,25).map(x=>`<tr><td><b>${esc(x.id)}</b></td><td>${esc(x.date)}</td><td>${esc(x.logistFio)}</td><td>${esc(x.type)}</td><td>${esc(x.orderId||'—')}</td><td><b>${fmt(x.amount)}</b></td><td>${esc(x.status)}</td><td style="max-width:220px">${esc(x.comment)}</td></tr>`).join('')}
          </tbody></table></div></details>` : ''}
      </div>`
    : `<div class="alert-bar" style="border-color:${codOnHand > 0 ? '#F59E0B' : '#CBD5E1'};background:${codOnHand > 0 ? '#FFFBEB' : '#FFFFFF'}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:5px">
          <span>💼 <b>Выкупы у логистов</b> (на руках: <span style="color:${codOnHand>0?'var(--red)':'var(--green)'};font-weight:800">${fmt(codOnHand)} сом</span>)</span>
          ${codBtnsHtml}
        </div>
        ${codPendList.length ? `<div style="background:#FFFFFF;border:1px solid #F59E0B;border-radius:6px;padding:5px 8px;margin-bottom:5px">
          <b style="display:block;font-size:11.5px;margin-bottom:3px">⏳ Заявки на сдачу выкупа кассиру (ВЛ-*): ${codPendList.length}</b>
          ${codPendList.map(p => `<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;padding:3px 0;border-top:1px solid #FEF3C7;font-size:11.5px">
            <div><b>${esc(p.id)}</b> • <b>${esc(p.logistFio)}</b> → <b>${fmt(p.amount)} с</b> в <b>${esc(p.wallet)}</b> ${p.orderId ? `(${esc(p.orderId)})` : ''} ${p.photoUrl ? `<a href="${esc(p.photoUrl)}" target="_blank" style="color:var(--blue);font-weight:700;margin-left:4px">🧾 Чек</a>` : ''}</div>
            ${p.canApprove ? `<div style="display:flex;gap:4px">
              <button class="btn btn-green" style="padding:2px 7px;font-size:11px" onclick="respondLogistCodUi('${esc(p.id)}','approve')">✅ Принять</button>
              <button class="btn btn-danger" style="padding:2px 7px;font-size:11px" onclick="respondLogistCodUi('${esc(p.id)}','reject')">❌ Нет</button>
            </div>` : `<span style="font-size:11px;color:#92400E">Ждёт кассира</span>`}
          </div>`).join('')}
        </div>` : ''}
        ${codLogists.length ? `<div class="table-wrap" data-fixed-height="1" style="max-height:20vh;margin-bottom:5px"><table><thead><tr><th>Логист</th><th>Собрано</th><th>Сдано</th><th>Доставка / Взаимозачёт</th><th>Ждёт кассира</th><th>На руках</th><th>20:00</th></tr></thead><tbody>
          ${codLogists.map(l => `<tr style="${l.balanceOnHand>0?'background:#FEF2F2':''}">
            <td><b>${esc(l.fio)}</b></td><td>${fmt(l.collected)}</td><td>${fmt(l.handedOver)}</td>
            <td>${fmt((l.deliveryDeducted||0)+(l.taxiOffset||0))}</td><td>${fmt(l.pendingHandover)}</td>
            <td style="font-weight:900;color:${l.balanceOnHand>0?'var(--red)':'var(--green)'}">${fmt(l.balanceOnHand)} с</td>
            <td style="font-size:11px">${l.balanceOnHand<=0?'🟢 чисто':(l.hasExplanationToday?'📝 объяснил':'🔴 нет объясн.')}</td>
          </tr>`).join('')}
        </tbody></table></div>` : ''}
        ${codRecent.length ? `<details style="font-size:11px"><summary style="cursor:pointer;font-weight:600;color:var(--muted)">История операций ВЛ-* (${codRecent.length})</summary>
          <div class="table-wrap" data-fixed-height="1" style="max-height:20vh;margin-top:4px"><table><thead><tr><th>ID</th><th>Дата</th><th>Логист</th><th>Тип</th><th>Заказ</th><th>Сумма</th><th>Статус</th><th>Комментарий</th></tr></thead><tbody>
            ${codRecent.slice(0,25).map(x=>`<tr><td><b>${esc(x.id)}</b></td><td>${esc(x.date)}</td><td>${esc(x.logistFio)}</td><td>${esc(x.type)}</td><td>${esc(x.orderId||'—')}</td><td><b>${fmt(x.amount)}</b></td><td>${esc(x.status)}</td><td style="max-width:220px">${esc(x.comment)}</td></tr>`).join('')}
          </tbody></table></div></details>` : ''}
      </div>`) : '';

  window._logSubTabV68 = window._logSubTabV68 || 'work';
  patchHtmlIfChanged(main, `
    <div class="toolbar">
      <h2>🚚 Доставки и выкупы (ДС)</h2>
      <div style="display:flex;gap:4px">
        <button class="btn ${window._logSubTabV68 === 'work' ? 'btn-primary' : ''}" onclick="switchLogisticsSubTabV68('work')">🛣 Текущая работа</button>
        <button class="btn ${window._logSubTabV68 === 'registry' ? 'btn-primary' : ''}" onclick="switchLogisticsSubTabV68('registry')">📋 Реестр доставок (ДС-*)</button>
      </div>
      <div class="stat-strip" style="margin:0 0 0 auto">
        <div class="stat-pill"><span class="lbl">К отгрузке:</span><span class="val" style="color:var(--orange)">${toShip.length}</span></div>
        <div class="stat-pill"><span class="lbl">Активные рейсы:</span><span class="val" style="color:var(--blue)">${active.length}</span></div>
        <div class="stat-pill"><span class="lbl">Выкуп в пути:</span><span class="val" style="color:var(--red)">${fmt(codTotal)} с</span></div>
        <div class="stat-pill"><span class="lbl">У логистов:</span><span class="val" style="color:${codOnHand>0?'var(--red)':'var(--green)'}">${fmt(codOnHand)} с</span></div>
      </div>
    </div>
    <div id="log-sub-work" class="${window._logSubTabV68 === 'work' ? '' : 'hidden'}">
    ${codBlockHtml}
    <div class="card"><h3 style="margin-bottom:5px">📦 Очередь заказов к отгрузке (${toShip.length})</h3>
      <div class="table-wrap" data-fixed-height="1" style="max-height:38vh"><table><thead><tr><th>Заказ</th><th>Клиент / Адрес</th><th>Товар</th><th>Сумма</th><th>Долг</th><th>Действия</th></tr></thead><tbody>
        ${toShip.map(o => `<tr class="clickable-row" onclick="openOrderDrawer('${esc(o.orderId || o.id)}')"><td><b>${esc(o.orderId || o.id)}</b></td><td><b>${esc(o.client)}</b><br><span style="font-size:11px;color:var(--muted)">${esc(o.address || o.region || '')}</span></td><td style="max-width:240px">${clampCellHtml(o.product, 2)}</td><td>${fmt(o.amount || o.sum)}</td><td style="color:${(o.debt||0)>0?'var(--red)':'var(--green)'};font-weight:700">${fmt(o.debt||0)}</td>
          <td onclick="event.stopPropagation()"><button class="btn btn-primary" style="padding:2px 7px;font-size:11px" onclick="event.stopPropagation();openOrderShipDrawer({id:'${esc(o.orderId||o.id)}',client:'${esc(o.client||'').replace(/'/g,"")}',address:'${esc(o.address||'').replace(/'/g,"")}',branch:'${esc(o.branch||'').replace(/'/g,"")}',debt:${Number(o.debt)||0}})">🚚 Отгрузить</button></td></tr>`).join('') || '<tr><td colspan="6">Все заказы отгружены ✅</td></tr>'}
      </tbody></table></div>
    </div>
    <div class="card"><h3 style="margin-bottom:5px">🛣 Активные рейсы и выкупы (${active.length})</h3>
      <div class="table-wrap" data-fixed-height="1" style="max-height:38vh"><table><thead><tr><th>Доставка / Заказ</th><th>Перевозчик</th><th>Клиент / Адрес</th><th>Статус</th><th>Выкуп / Долг</th><th>Действия</th></tr></thead><tbody>
        ${active.map(s => {
          const stLow = String(s.status || '').trim().toLowerCase();
          const isAlreadyDelivered = (stLow === 'доставлен' || stLow === 'доставлен и оплачен' || stLow === 'деньги в кассе');
          const dId = s.deliveryId || ('ДС-ROW-' + s.logRow);
          return `<tr class="clickable-row" onclick="openDeliveryCardErp('${esc(dId)}')"><td><b style="color:var(--blue)">${esc(dId)}</b><br><a href="javascript:void(0)" style="font-size:11px;font-weight:700;color:#475569" onclick="event.stopPropagation();openOrderDrawer('${esc(s.orderId)}')">${esc(s.orderId)}</a></td><td>${esc(s.service || s.driver || s.carrier || '')}</td><td><b>${esc(s.client)}</b><br><span style="font-size:11px">${esc(s.address || s.destination || '')}</span></td><td>${statusPill(s.status)}</td><td style="font-weight:800;color:${(s.debt||s.codAmount||0)>0?'var(--red)':'var(--green)'}">${fmt(s.debt||s.codAmount||0)}</td>
            <td style="white-space:nowrap" onclick="event.stopPropagation()">
              ${isAlreadyDelivered ? '' : `<button class="cbtn" style="color:#0D8A56" onclick="event.stopPropagation();deliverFromLogUi('${esc(s.orderId)}')">✅ Доставлен</button> `}
              <button class="cbtn" style="color:#DC2626" onclick="event.stopPropagation();returnFromLogUi('${esc(s.orderId)}')">↩️ Возврат</button>
            </td></tr>`;
        }).join('') || '<tr><td colspan="6">Активных рейсов нет</td></tr>'}
      </tbody></table></div>
    </div>
    ${archive.length ? `<details class="card"><summary style="cursor:pointer;font-weight:800;font-size:14px">📦 Архив доставленных рейсов (${archive.length})</summary>
      <div class="table-wrap" data-fixed-height="1" style="max-height:36vh;margin-top:8px"><table><thead><tr><th>Доставка / Заказ</th><th>Перевозчик</th><th>Клиент / Адрес</th><th>Статус</th><th>Долг</th></tr></thead><tbody>
        ${archive.map(s => { const dId = s.deliveryId || ('ДС-ROW-' + s.logRow); return `<tr class="clickable-row" onclick="openDeliveryCardErp('${esc(dId)}')"><td><b style="color:var(--blue)">${esc(dId)}</b><br><span style="font-size:11px;color:#475569">${esc(s.orderId)}</span></td><td>${esc(s.service || s.driver || s.carrier || '')}</td><td><b>${esc(s.client)}</b><br><span style="font-size:11px;color:var(--muted)">${esc(s.address || s.destination || '')}</span></td><td>${statusPill(s.status)}</td><td style="color:var(--green);font-weight:700">${fmt(s.debt||s.codAmount||0)}</td></tr>`; }).join('')}
      </tbody></table></div>
    </details>` : ''}
    </div>
    <div id="log-sub-registry" class="${window._logSubTabV68 === 'registry' ? '' : 'hidden'}">
      <div class="card">
        <div class="toolbar" style="margin-bottom:8px">
          <input id="ds-reg-q" class="inp" style="flex:1;min-width:200px" placeholder="Поиск: ДС-..., заказ, клиент, водитель, телефон..." onkeydown="if(event.key==='Enter')loadDeliveriesRegistryErp()">
          <select id="ds-reg-st" class="inp" onchange="loadDeliveriesRegistryErp()"><option value="">Все статусы</option><option value="В пути">В пути</option><option value="Доставлен">Доставлен</option><option value="Возврат">Возврат</option></select>
          <select id="ds-reg-reg" class="inp" onchange="loadDeliveriesRegistryErp()"><option value="">Все регионы</option></select>
          <button class="btn btn-primary" onclick="loadDeliveriesRegistryErp()">🔍 Найти</button>
          <button class="btn" onclick="exportDeliveriesCsvErp()">⬇ CSV</button>
        </div>
        <div id="ds-reg-kpi" class="stat-strip" style="margin-bottom:8px"></div>
        <div id="ds-reg-table" class="table-wrap"><div style="padding:18px;text-align:center;color:var(--muted)">Нажмите «Реестр доставок» для загрузки…</div></div>
      </div>
    </div>`);
  if (window._logSubTabV68 === 'registry') loadDeliveriesRegistryErp();
}

function switchLogisticsSubTabV68(tab) {
  window._logSubTabV68 = tab;
  const w = document.getElementById('log-sub-work');
  const reg = document.getElementById('log-sub-registry');
  if (w) w.classList.toggle('hidden', tab !== 'work');
  if (reg) reg.classList.toggle('hidden', tab !== 'registry');
  const pane = resolveSecPane(null, 'logistics');
  if (pane) {
    pane.querySelectorAll('.toolbar .btn').forEach(b => {
      if (b.textContent.includes('Текущая работа')) b.classList.toggle('btn-primary', tab === 'work');
      if (b.textContent.includes('Реестр доставок')) b.classList.toggle('btn-primary', tab === 'registry');
    });
  }
  if (tab === 'registry') loadDeliveriesRegistryErp();
}

async function loadDeliveriesRegistryErp() {
  const box = document.getElementById('ds-reg-table');
  const kpiBox = document.getElementById('ds-reg-kpi');
  if (!box) return;
  box.innerHTML = '<div style="padding:18px;text-align:center;color:var(--muted)">⏳ Загрузка реестра доставок ДС-*...</div>';
  const r = await rpc('getDeliveriesRegistryV68', STATE.uid, {
    query: (document.getElementById('ds-reg-q') || {}).value || '',
    status: (document.getElementById('ds-reg-st') || {}).value || '',
    region: (document.getElementById('ds-reg-reg') || {}).value || '',
    limit: 200
  });
  if (!r || !r.ok) { box.innerHTML = `<div style="padding:12px;color:var(--red)">${esc((r && r.message) || 'Ошибка загрузки')}</div>`; return; }
  window._deliveriesRegCacheV68 = r.items || [];
  const regSel = document.getElementById('ds-reg-reg');
  if (regSel && regSel.options.length <= 1 && Array.isArray(r.regions)) {
    regSel.innerHTML = '<option value="">Все регионы</option>' + r.regions.map(rg => `<option value="${esc(rg)}">${esc(rg)}</option>`).join('');
  }
  const k = r.kpi || {};
  if (kpiBox) {
    kpiBox.innerHTML = `
      <div class="stat-pill"><span class="lbl">Всего рейсов:</span><span class="val">${k.total || 0}</span></div>
      <div class="stat-pill"><span class="lbl">В пути:</span><span class="val" style="color:var(--orange)">${k.inTransit || 0}</span></div>
      <div class="stat-pill"><span class="lbl">Доставлено:</span><span class="val" style="color:var(--green)">${k.delivered || 0}</span></div>
      <div class="stat-pill"><span class="lbl">Дорога всего:</span><span class="val">${fmt(k.totalCost || 0)} с</span></div>
      <div class="stat-pill"><span class="lbl">Выкупов в пути:</span><span class="val" style="color:var(--red)">${fmt(k.codOpenSum || 0)} с</span></div>`;
  }
  const rows = r.items || [];
  box.innerHTML = `<table><thead><tr><th>№ Доставки</th><th>Дата</th><th>Заказ</th><th>Клиент / Регион</th><th>Перевозчик / Водитель</th><th>Дорога</th><th>Долг / Выкуп</th><th>Статус</th></tr></thead><tbody>
    ${rows.map(x => `<tr class="clickable-row" onclick="openDeliveryCardErp('${esc(x.deliveryId)}')">
      <td><b style="color:var(--blue)">${esc(x.deliveryId)}</b></td>
      <td style="white-space:nowrap;font-size:11px">${esc(x.date)}</td>
      <td><a href="javascript:void(0)" style="font-weight:700;color:#0F172A" onclick="event.stopPropagation();openOrderDrawer('${esc(x.orderId)}')">${esc(x.orderId)}</a></td>
      <td><b>${esc(x.client || '—')}</b><br><span style="font-size:11px;color:var(--muted)">${esc(x.region)} • ${esc(x.destination)}</span></td>
      <td>${esc(x.carrier)}${x.driverPhone && x.driverPhone !== '-' ? `<br><span style="font-size:11px;color:#475569">${esc(x.carTrack && x.carTrack !== '-' ? x.carTrack + ' • ' : '')}${esc(x.driverPhone)}</span>` : ''}</td>
      <td style="white-space:nowrap;font-weight:700">${fmt(x.deliveryCost)} с</td>
      <td style="white-space:nowrap;font-weight:800;color:${x.orderDebt > 0 ? 'var(--red)' : 'var(--green)'}">${fmt(x.orderDebt)} с</td>
      <td>${statusPill(x.status)}</td>
    </tr>`).join('') || '<tr><td colspan="8" style="text-align:center;color:var(--muted);padding:16px">Доставок по фильтру не найдено</td></tr>'}
  </tbody></table>`;
}

function exportDeliveriesCsvErp() {
  const rows = window._deliveriesRegCacheV68 || [];
  if (!rows.length) { alert('Сначала загрузите реестр доставок.'); return; }
  const hdr = ['ID_Доставки', 'Дата', 'Заказ', 'Филиал', 'Клиент', 'Регион', 'Адрес', 'Перевозчик', 'Авто/Трек', 'Тел. водителя', 'Дорога (сом)', 'Долг/Выкуп (сом)', 'Статус', 'Дата доставки', 'Комментарий'];
  const csv = [hdr.join(';'), ...rows.map(x => [x.deliveryId, x.date, x.orderId, x.branch, x.client, x.region, x.destination, x.carrier, x.carTrack, x.driverPhone, x.deliveryCost, x.orderDebt, x.status, x.deliveredAt, x.comment].map(v => '"' + String(v || '').replace(/"/g, '""') + '"').join(';'))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'Реестр_доставок_ДС.csv';
  a.click();
}

async function openDeliveryCardErp(idOrRow) {
  openDrawer(`<div style="padding:20px">⏳ Загружаю документ доставки ${esc(idOrRow)}...</div>`);
  const r = await rpc('getDeliveryCardV68', STATE.uid, idOrRow);
  if (!r || !r.ok || !r.doc) { openDrawer(`<div class="card">${esc((r && r.message) || 'Документ доставки не найден')}</div>`); return; }
  const d = r.doc;
  const o = r.order || null;
  window._lastDeliveryCardV68 = r;
  const dis = r.canEdit ? '' : 'disabled';
  const statuses = Array.from(new Set([d.status, 'В пути', 'Передано курьеру / такси', 'Доставлен', 'Доставлен и оплачен', 'Возврат / Отказ'].filter(Boolean)));
  const mainHtml = `
    <div class="doc-grid">
      <div>
        <div class="doc-card">
          <div class="doc-card-title">🚚 Реквизиты рейса ${esc(d.deliveryId)}</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
            <label style="font-size:11px">Статус доставки<select id="ds-st" class="inp" style="width:100%" ${dis}>${statuses.map(s => `<option${s === d.status ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
            <label style="font-size:11px">Стоимость дороги (сом)<input id="ds-cost" class="inp" type="number" min="0" style="width:100%" value="${d.deliveryCost || 0}" ${dis}></label>
            <label style="font-size:11px">Перевозчик / Такси / Служба<input id="ds-car" class="inp" style="width:100%" value="${esc(d.carrier)}" ${dis}></label>
            <label style="font-size:11px">Авто / Трек-номер<input id="ds-trk" class="inp" style="width:100%" value="${esc(d.carTrack)}" ${dis}></label>
            <label style="font-size:11px">Телефон водителя<input id="ds-ph" class="inp" style="width:100%" value="${esc(d.driverPhone)}" ${dis}></label>
            <label style="font-size:11px">Кто забрал деньги (выкуп)<input id="ds-ch" class="inp" style="width:100%" value="${esc(d.cashHolder)}" ${dis}></label>
            <label style="font-size:11px">Регион<input id="ds-reg" class="inp" style="width:100%" value="${esc(d.region)}" ${dis}></label>
            <label style="font-size:11px">Адрес / Куда<input id="ds-dst" class="inp" style="width:100%" value="${esc(d.destination)}" ${dis}></label>
          </div>
          <label style="display:block;font-size:11px;margin-top:6px">Комментарий<textarea id="ds-cmt" class="inp" rows="2" style="width:100%;font-family:inherit" ${dis}>${esc(d.comment)}</textarea></label>
          <div style="margin-top:6px;font-size:11.5px;color:#475569">Водитель: ${contactHtml(d.driverPhone)} • Ответственный: <b>${esc(d.responsible || '—')}</b> • Отгрузка: <b>${esc(d.branch)}</b></div>
        </div>
      </div>
      <div>
        <div class="doc-card" style="background:#F8FAFC">
          <div class="doc-card-title" style="display:flex;justify-content:space-between;align-items:center">
            <span>📦 Связанный заказ ${esc(d.orderId)}</span>
            ${d.orderId ? `<button type="button" class="btn btn-primary" style="padding:2px 8px;font-size:11px" onclick="openOrderDrawer('${esc(d.orderId)}')">Открыть заказ ↗</button>` : ''}
          </div>
          ${o ? `<div style="font-size:12px;line-height:1.5">
            <div><b>Клиент:</b> ${esc(o.client)} ${contactHtml(o.phone)}</div>
            <div><b>Товар:</b> ${esc(o.product)} (× ${o.qty})</div>
            <div><b>Сумма:</b> <b>${fmt(o.sum)} с</b> • Оплачено: <b style="color:var(--green)">${fmt(o.paid)} с</b> • Долг: <b style="color:${o.debt > 0 ? 'var(--red)' : 'var(--green)'}">${fmt(o.debt)} с</b></div>
            <div><b>Менеджер:</b> ${esc(o.manager)} • Оплата: ${esc(o.payType)}</div>
          </div>` : '<div style="font-size:12px;color:#64748B">Данные заказа недоступны</div>'}
        </div>
      </div>
    </div>`;

  const moves = (o && Array.isArray(o.stockMovements)) ? o.stockMovements : [];
  const pays = (o && Array.isArray(o.payments)) ? o.payments : [];
  const linkedHtml = `<div class="ms-tree">
    ${d.orderId ? `<div class="ms-node ms-root clickable" onclick="openOrderDrawer('${esc(d.orderId)}')"><div class="ms-node-body"><div class="ms-node-type">📦 Заказ покупателя</div><div class="ms-node-id">${esc(d.orderId)}</div><div class="ms-node-meta">${o ? esc(o.client) : ''}</div><div class="ms-node-sum">${o ? fmt(o.sum) + ' с' : ''}</div></div><div class="ms-node-bar ms-bar-blue">${o ? esc(o.status) : 'Заказ'}</div></div>` : ''}
    <div class="ms-tree-group"><div class="ms-tree-group-title">🚚 Текущая доставка</div><div class="ms-tree-nodes">
      <div class="ms-node"><div class="ms-node-body"><div class="ms-node-type">🚚 Доставка</div><div class="ms-node-id">${esc(d.deliveryId)}</div><div class="ms-node-meta">${esc(d.date)} • ${esc(d.carrier)}</div><div class="ms-node-sum">Дорога: ${fmt(d.deliveryCost)} с</div></div><div class="ms-node-bar ${/доставлен/i.test(d.status) ? 'ms-bar-green' : 'ms-bar-orange'}">${esc(d.status)}</div></div>
    </div></div>
    ${moves.length ? `<div class="ms-tree-group"><div class="ms-tree-group-title">🏭 Складские отгрузки (${moves.length})</div><div class="ms-tree-nodes">${moves.map(m => `<div class="ms-node"><div class="ms-node-body"><div class="ms-node-type">🏭 Отгрузка</div><div class="ms-node-id">${esc(m.id)}</div><div class="ms-node-meta">${esc(m.date)} • ${esc(m.product)} × ${m.qty}</div></div><div class="ms-node-bar ms-bar-blue">${esc(m.branch)}</div></div>`).join('')}</div></div>` : ''}
    ${pays.length ? `<div class="ms-tree-group"><div class="ms-tree-group-title">💰 Оплаты заказа (${pays.length})</div><div class="ms-tree-nodes">${pays.map(p => `<div class="ms-node"><div class="ms-node-body"><div class="ms-node-type">💵 Касса</div><div class="ms-node-id">${fmt(p.amount)} с</div><div class="ms-node-meta">${esc(p.date)} • ${esc(p.wallet)}</div></div><div class="ms-node-bar ms-bar-green">${esc(p.article || p.type)}</div></div>`).join('')}</div></div>` : ''}
  </div>`;

  openDrawer(renderUnifiedDocShellErp({
    prefix: 'ds',
    title: `Документ доставки ${d.deliveryId}`,
    subtitleHtml: `от ${esc(d.date)} • Заказ <b>${esc(d.orderId)}</b> • ${esc(d.branch)} • ${statusPill(d.status)}`,
    saveLabel: r.canEdit ? '💾 Сохранить' : '',
    saveOnClick: r.canEdit ? `saveDeliveryCardErp(${d.row})` : '',
    metrics: [
      { label: 'Дорога', value: fmt(d.deliveryCost) + ' с' },
      { label: 'Выкуп / Долг', value: fmt(o ? o.debt : 0) + ' с', color: (o && o.debt > 0) ? 'var(--red)' : 'var(--green)' },
      { label: 'Доставлен', value: d.deliveredAt || 'В пути' }
    ],
    createBasedOn: [
      { label: '💵 Оплатить дорогу из Кассы', onClick: `openCashInputDrawer('Расход',{article:'Логистика и доставка',counterparty:'${esc(d.orderId)}',amount:${Number(d.deliveryCost)||0}})` },
      { label: '💼 Зафиксировать выкуп на руки (ВЛ-*)', onClick: `openLogistPickupDrawer()` },
      ...(d.orderId ? [{ label: '📦 Открыть заказ ' + d.orderId, onClick: `openOrderDrawer('${esc(d.orderId)}')` }] : [])
    ],
    printLabel: '🖨 Маршрутный лист',
    printOnClick: `printDeliveryWaybillErp()`,
    copyOnClick: `copyTextErp('Доставка ${esc(d.deliveryId)} (Заказ ${esc(d.orderId)})\\nКуда: ${esc(d.region)}, ${esc(d.destination)}\\nВодитель: ${esc(d.carrier)} ${esc(d.driverPhone)}\\nДорога: ${fmt(d.deliveryCost)} с\\nСтатус: ${esc(d.status)}','Данные доставки скопированы')`,
    mainHtml: mainHtml,
    linkedCount: (d.orderId ? 1 : 0) + moves.length + pays.length,
    linkedHtml: linkedHtml,
    chatRefType: 'delivery',
    chatRefId: d.deliveryId,
    chatTitle: `Доставка ${d.deliveryId} (${d.orderId})`
  }));
}

async function saveDeliveryCardErp(row) {
  const r = await rpc('updateDeliveryDocV68', STATE.uid, {
    row: row,
    status: (document.getElementById('ds-st') || {}).value,
    deliveryCost: Number((document.getElementById('ds-cost') || {}).value) || 0,
    carrier: (document.getElementById('ds-car') || {}).value,
    carTrack: (document.getElementById('ds-trk') || {}).value,
    driverPhone: (document.getElementById('ds-ph') || {}).value,
    cashHolder: (document.getElementById('ds-ch') || {}).value,
    region: (document.getElementById('ds-reg') || {}).value,
    destination: (document.getElementById('ds-dst') || {}).value,
    comment: (document.getElementById('ds-cmt') || {}).value
  });
  alert((r && r.message) || 'Готово');
  if (r && r.ok) {
    invalidateErpCaches(['logistics', 'orders']);
    openDeliveryCardErp(row);
    if (window._logSubTabV68 === 'registry') loadDeliveriesRegistryErp();
    else refreshCurrentPage();
  }
}

function printDeliveryWaybillErp() {
  const c = window._lastDeliveryCardV68;
  if (!c || !c.doc) return;
  const d = c.doc;
  const o = c.order || {};
  const w = window.open('', '_blank', 'width=800,height=650');
  if (!w) { alert('Разрешите всплывающие окна для печати.'); return; }
  w.document.write(`<html><head><title>Маршрутный лист ${esc(d.deliveryId)}</title><style>body{font-family:Arial,sans-serif;padding:24px;font-size:13px}h1{font-size:18px;margin-bottom:4px}table{width:100%;border-collapse:collapse;margin-top:12px}td,th{border:1px solid #cbd5e1;padding:7px 9px;text-align:left}</style></head><body>
    <h1>МАРШРУТНЫЙ ЛИСТ ДОСТАВКИ ${esc(d.deliveryId)}</h1>
    <div>Дата отправки: <b>${esc(d.date)}</b> • Склад отгрузки: <b>${esc(d.branch)}</b> • Ответственный: <b>${esc(d.responsible)}</b></div>
    <table>
      <tr><th style="width:220px">Заказ</th><td><b>${esc(d.orderId)}</b></td></tr>
      <tr><th>Клиент и телефон</th><td><b>${esc(o.client || '—')}</b> • ${esc(o.phone || '—')}</td></tr>
      <tr><th>Товар</th><td>${esc(o.product || '—')} (× ${o.qty || 1})</td></tr>
      <tr><th>Регион и адрес доставки</th><td>${esc(d.region)} — ${esc(d.destination)}</td></tr>
      <tr><th>Перевозчик / Водитель</th><td>${esc(d.carrier)} • ${esc(d.carTrack)} • ${esc(d.driverPhone)}</td></tr>
      <tr><th>Стоимость дороги</th><td><b>${fmt(d.deliveryCost)} сом</b></td></tr>
      <tr><th>Выкуп к получению (долг)</th><td><b>${fmt(o.debt || 0)} сом</b></td></tr>
      <tr><th>Статус / Комментарий</th><td>${esc(d.status)} ${d.comment ? ('— ' + esc(d.comment)) : ''}</td></tr>
    </table>
    <div style="margin-top:32px;display:flex;justify-content:space-between"><div>Отгрузил: ____________________</div><div>Принял (водитель/клиент): ____________________</div></div>
    <script>window.onload=()=>window.print();</script></body></html>`);
  w.document.close();
}

function openLogistPickupDrawer() {
  openDrawer(`<h2 style="margin-bottom:8px">➕ Выкуп на руки логисту</h2>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:6px">№ заказа (если есть)<input id="lp-oid" class="inp" style="width:100%" placeholder="ЗК-26-..."></label>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:6px">Сумма (сом) *<input id="lp-amt" class="inp" type="number" min="1" style="width:100%"></label>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:6px">От кого (таксист/клиент)<input id="lp-car" class="inp" style="width:100%"></label>
    <label style="display:block;font-size:11.5px;margin-bottom:10px">Комментарий<input id="lp-cmt" class="inp" style="width:100%"></label>
    <button class="btn btn-primary" style="width:100%" onclick="submitLogistPickupUi()">✅ Зафиксировать выкуп</button>`);
}
async function submitLogistPickupUi() {
  const r = await rpc('recordLogistCodPickupV55', STATE.uid, {
    clientReqId: reqId('v55pk'),
    orderId: document.getElementById('lp-oid').value.trim(),
    amount: Number(document.getElementById('lp-amt').value) || 0,
    carrier: document.getElementById('lp-car').value.trim(),
    comment: document.getElementById('lp-cmt').value.trim()
  });
  alert((r && r.message) || 'Готово');
  if (r && r.ok) { invalidateErpCaches(['logistCod', 'anomalies']); closeDrawer(); refreshCurrentPage(); }
}

function openLogistHandoverDrawer() {
  const cod = window._logistCodCacheV55 || {};
  const rawWallets = cod.wallets || (STATE.dicts && (STATE.dicts.allWallets || STATE.dicts.wallets)) || ['Наличка Бишкек', 'Наличка Магазин №1', 'Наличка Ош', 'Эл. переводы Ош'];
  const wallets = (typeof cleanFormWallets === 'function') ? cleanFormWallets(rawWallets) : rawWallets;
  const avail = (cod.myBalance && cod.myBalance.availableForHandover) || '';
  openDrawer(`<h2 style="margin-bottom:8px">💵 Сдача выкупа кассиру</h2>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:6px">Сумма сдачи (сом) *<input id="lh-amt" class="inp" type="number" min="1" style="width:100%" value="${avail || ''}"></label>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:6px">Кошелёк / Касса получателя *<select id="lh-wal" class="inp" style="width:100%">${wallets.map(w=>`<option>${esc(w)}</option>`).join('')}</select></label>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:6px">№ заказа (необяз.)<input id="lh-oid" class="inp" style="width:100%" placeholder="ЗК-26-..."></label>
    <label style="display:block;font-size:11.5px;margin-bottom:6px">Фото чека (необяз.)<input id="lh-file" type="file" accept="image/*" style="width:100%"></label>
    <label style="display:block;font-size:11.5px;margin-bottom:10px">Комментарий<input id="lh-cmt" class="inp" style="width:100%"></label>
    <button class="btn btn-green" style="width:100%" onclick="submitLogistHandoverUi()">⏳ Отправить кассиру на подтверждение</button>`);
}
async function submitLogistHandoverUi() {
  const receiptBase64 = (typeof fileToBase64 === 'function') ? await fileToBase64('lh-file') : '';
  const r = await rpc('submitLogistCodHandoverV55', STATE.uid, {
    clientReqId: reqId('v55ho'),
    amount: Number(document.getElementById('lh-amt').value) || 0,
    wallet: document.getElementById('lh-wal').value,
    orderId: document.getElementById('lh-oid').value.trim(),
    comment: document.getElementById('lh-cmt').value.trim(),
    receiptBase64
  });
  alert((r && r.message) || 'Готово');
  if (r && r.ok) { invalidateErpCaches(['logistCod', 'anomalies']); closeDrawer(); refreshCurrentPage(); }
}

function openLogistDeductionDrawer() {
  openDrawer(`<h2 style="margin-bottom:8px">🛣 Доставка из выкупа / Взаимозачёт</h2>
    <div style="font-size:11.5px;background:#EFF6FF;border:1px solid #93C5FD;border-radius:7px;padding:7px 9px;margin-bottom:8px">🛡 Работает защита от двойного удержания: система не даст списать доставку по одному заказу дважды. Баланс кассы не сбивается (зеркальная проводка).</div>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:6px">Тип зачёта<select id="ldd-mode" class="inp" style="width:100%"><option value="DELIVERY">Оплата доставки из выкупа</option><option value="TAXI_OFFSET">Взаимозачёт с таксистом</option></select></label>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:6px">№ заказа (для защиты от дубля)<input id="ldd-oid" class="inp" style="width:100%" placeholder="ЗК-26-..."></label>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:6px">Сумма (сом) *<input id="ldd-amt" class="inp" type="number" min="1" style="width:100%"></label>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:6px">Таксист / служба<input id="ldd-car" class="inp" style="width:100%"></label>
    <label style="display:block;font-size:11.5px;margin-bottom:10px">Комментарий<input id="ldd-cmt" class="inp" style="width:100%"></label>
    <button class="btn btn-primary" style="width:100%" onclick="submitLogistDeductionUi()">✅ Зачесть доставку</button>`);
}
async function submitLogistDeductionUi() {
  const r = await rpc('recordLogistCodDeliveryDeductionV55', STATE.uid, {
    clientReqId: reqId('v55dd'),
    mode: document.getElementById('ldd-mode').value,
    orderId: document.getElementById('ldd-oid').value.trim(),
    amount: Number(document.getElementById('ldd-amt').value) || 0,
    carrier: document.getElementById('ldd-car').value.trim(),
    comment: document.getElementById('ldd-cmt').value.trim()
  });
  alert((r && r.message) || 'Готово');
  if (r && r.ok) { invalidateErpCaches(['logistCod', 'anomalies', 'cash', 'orders']); closeDrawer(); refreshCurrentPage(); }
}

async function respondLogistCodUi(docId, action) {
  if ((action === 'rej' || action === 'reject') && !window.confirm('Вы уверены, что хотите отклонить выкуп ' + docId + '?')) return;
  const r = await rpc('respondLogistCodHandoverV55', STATE.uid, docId, action, '');
  alert((r && r.message) || 'Готово');
  if (r && r.ok) { invalidateErpCaches(['logistCod', 'anomalies', 'cash', 'orders']); refreshCurrentPage(); }
}

async function submitLogistExplanationUi() {
  const text = prompt('Краткое объяснение, почему выкуп ещё не сдан в кассу (уйдёт собственникам):');
  if (!text) return;
  const r = await rpc('submitLogistCodExplanationV55', STATE.uid, { comment: text });
  alert((r && r.message) || 'Готово');
  if (r && r.ok) { invalidateErpCaches(['logistCod', 'anomalies']); refreshCurrentPage(); }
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
  main = resolveSecPane(main, 'shop');
  const r = await rpc('getShopDashboard', STATE.uid, '');
  if (!r || !r.ok) { main.innerHTML = `<div class="card">${esc((r&&r.message)||'Нет доступа')}</div>`; return; }
  const k = r.kpi || r.stats || {};
  patchHtmlIfChanged(main, `
    <div class="toolbar"><h2 style="font-size:18px">🏪 Магазин (касса)</h2>
      <button class="btn btn-green" onclick="openShopSaleDrawer()">➕ Быстрая продажа</button>
      <button class="btn" onclick="openZReportDrawer()">🧾 Z-отчёт</button>
    </div>
    <div class="kpi-grid">
      <div class="kpi"><div class="lbl">Выручка сегодня</div><div class="val" style="color:var(--green)">${fmt(k.todaySales || r.todaySales || 0)} сом</div></div>
      <div class="kpi"><div class="lbl">Чеков / заказов сегодня</div><div class="val">${k.todayOrders || r.todayOrders || 0}</div></div>
      <div class="kpi"><div class="lbl">В кассе точки</div><div class="val" style="color:var(--blue)">${fmt(k.cashBalance || r.cashBalance || 0)} сом</div></div>
    </div>
    <div class="alert-bar" style="font-size:11.5px;color:var(--muted)"><b>Продавец-консультант ≠ Кассир:</b> при оформлении офлайн-продажи укажите, кто продал товар — деньги лягут в вашу кассу, а % начислится нужному консультанту в <code>Расчет_ЗП_Текущий</code>.</div>`);
}
async function openShopSaleDrawer() {
  const cat = await ensureCatalogCache();
  const rawWallets = (STATE.dicts && STATE.dicts.wallets) || ['Наличка Магазин №1', 'Наличка Бишкек', 'Наличка Ош'];
  const wallets = (typeof cleanFormWallets === 'function') ? cleanFormWallets(rawWallets) : rawWallets;
  window._shopSaleWalletsErp = wallets;
  const opts = cat.slice(0, 1200).map(x => `<option value="${esc(x.name || x.search)}">`).join('');
  openDrawer(`
    <h2 style="margin-bottom:8px">🏪 Быстрая офлайн-продажа</h2>
    <datalist id="shop-dl">${opts}</datalist>
    <label style="display:block;margin-bottom:6px;font-weight:700">Товар *<input id="shs-prod" class="inp" list="shop-dl" style="width:100%" onchange="const f=(STATE.catalogCache||[]).find(x=>(x.name||x.search)===this.value);if(f){document.getElementById('shs-price').value=f.max||f.min||0;updateShopMixedTotalErp();}"></label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:6px">
      <label style="font-weight:700">Кол-во<input id="shs-qty" class="inp" type="number" min="1" value="1" style="width:100%" oninput="updateShopMixedTotalErp()"></label>
      <label style="font-weight:700">Цена за шт<input id="shs-price" class="inp" type="number" min="0" value="0" style="width:100%" oninput="updateShopMixedTotalErp()"></label>
    </div>
    <div style="display:grid;grid-template-columns:1.5fr 1fr;gap:6px;margin-bottom:6px">
      <label style="font-weight:700">Кошелёк 1<select id="shs-wal" class="inp" style="width:100%">${wallets.map(w=>`<option>${esc(w)}</option>`).join('')}</select></label>
      <label style="font-weight:700">Сумма 1 (пусто = вся)<input id="shs-amt1" class="inp" type="number" min="0" step="any" placeholder="Вся сумма" style="width:100%" oninput="updateShopMixedTotalErp()"></label>
    </div>
    <div style="margin-bottom:8px;padding:7px 9px;border:1px dashed #93C5FD;border-radius:8px;background:#F8FAFC">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
        <span style="font-size:11.5px;font-weight:700;color:#1E3A8A">🔀 Смешанная оплата (2–3+ кошелька)</span>
        <button type="button" class="btn" style="font-size:11px;padding:3px 8px" onclick="addShopMixedPartErp()">➕ Добавить кошелёк</button>
      </div>
      <div id="shs-mix-box" style="margin-top:6px"></div>
      <div id="shs-mix-tot" style="font-size:11.5px;font-weight:800;color:#065F46;margin-top:4px;display:none"></div>
    </div>
    <label style="display:block;margin-bottom:6px;font-weight:700">Кто продал (консультант)<input id="shs-cons" class="inp" style="width:100%" value="${esc(STATE.user.fio)}"></label>
    <label style="display:block;margin-bottom:10px">Покупатель (необяз.)<input id="shs-cli" class="inp" style="width:100%" value="Покупатель магазина"></label>
    <button class="btn btn-green" style="width:100%;padding:10px" onclick="submitShopSaleUi()">✅ Провести продажу</button>
  `);
}
function addShopMixedPartErp() {
  const box = document.getElementById('shs-mix-box');
  if (!box) return;
  const wallets = window._shopSaleWalletsErp || ['Наличка Магазин №1', 'МБанк Эрбол', 'AB Business'];
  const mainWal = (document.getElementById('shs-wal') || {}).value || '';
  const used = new Set([mainWal, ...Array.from(box.querySelectorAll('.shs-mp-wal')).map(s => s.value)]);
  const nextWal = wallets.find(w => !used.has(w)) || wallets[0] || '';
  const total = (Number((document.getElementById('shs-qty') || {}).value) || 1) * (Number((document.getElementById('shs-price') || {}).value) || 0);
  const a1 = Number((document.getElementById('shs-amt1') || {}).value) || 0;
  let prevExtra = 0;
  box.querySelectorAll('.shs-mp-amt').forEach(el => { prevExtra += Number(el.value) || 0; });
  const rest = Math.max(0, Math.round(total - a1 - prevExtra));
  const row = document.createElement('div');
  row.className = 'shs-mp-row';
  row.style.cssText = 'display:grid;grid-template-columns:1.5fr 1fr 28px;gap:5px;margin-bottom:5px;align-items:center';
  row.innerHTML = `<select class="inp shs-mp-wal" style="width:100%;font-size:11.5px">${wallets.map(w => `<option${w===nextWal?' selected':''}>${esc(w)}</option>`).join('')}</select>` +
    `<input class="inp shs-mp-amt" type="number" min="0" step="any" value="${rest || ''}" placeholder="Сумма" style="width:100%;font-size:11.5px" oninput="updateShopMixedTotalErp()">` +
    `<button type="button" class="cbtn" onclick="this.parentElement.remove();updateShopMixedTotalErp()">×</button>`;
  box.appendChild(row);
  updateShopMixedTotalErp();
}
function updateShopMixedTotalErp() {
  const box = document.getElementById('shs-mix-box');
  const totEl = document.getElementById('shs-mix-tot');
  if (!box || !totEl) return;
  const rows = box.querySelectorAll('.shs-mp-row');
  if (!rows.length) { totEl.style.display = 'none'; return; }
  const total = (Number((document.getElementById('shs-qty') || {}).value) || 1) * (Number((document.getElementById('shs-price') || {}).value) || 0);
  const a1 = Number((document.getElementById('shs-amt1') || {}).value) || 0;
  let sum = a1;
  rows.forEach(r => { sum += Number((r.querySelector('.shs-mp-amt') || {}).value) || 0; });
  const diff = total - sum;
  totEl.style.display = 'block';
  totEl.textContent = `Оплата по ${rows.length + 1} кошелькам: ${fmt(sum)} из ${fmt(total)} сом` + (Math.abs(diff) < 1 ? ' ✅' : (diff > 0 ? ` (остаток: ${fmt(diff)})` : ` (⚠️ лишнее: +${fmt(-diff)})`));
}
async function submitShopSaleUi() {
  const qty = Number(document.getElementById('shs-qty').value) || 1;
  const price = Number(document.getElementById('shs-price').value) || 0;
  const mainWal = document.getElementById('shs-wal').value;
  const amt1Raw = String((document.getElementById('shs-amt1') || {}).value || '').trim();
  const extraRows = Array.from(document.querySelectorAll('#shs-mix-box .shs-mp-row'));
  const paymentParts = [];
  if (extraRows.length > 0) {
    const a1 = Number(amt1Raw) || 0;
    if (a1 > 0) paymentParts.push({ wallet: mainWal, amount: a1 });
    extraRows.forEach(row => {
      const w = (row.querySelector('.shs-mp-wal') || {}).value || '';
      const a = Number((row.querySelector('.shs-mp-amt') || {}).value) || 0;
      if (w && a > 0) paymentParts.push({ wallet: w, amount: a });
    });
  }
  const r = await rpc('createShopOfflineSale', STATE.uid, {
    clientReqId: reqId('shop'),
    branch: STATE.user.branch && !/все/i.test(STATE.user.branch) ? STATE.user.branch : 'Бишкек — Магазин №1',
    items: [{ product: document.getElementById('shs-prod').value.trim(), qty, price }],
    wallet: mainWal,
    paymentParts: paymentParts.length > 1 ? paymentParts : undefined,
    consultantFio: document.getElementById('shs-cons').value.trim(),
    clientName: document.getElementById('shs-cli').value.trim(),
    payType: paymentParts.length > 1 ? 'Смешанная оплата' : 'Наличные',
    inputMethod: 'Web ERP'
  });
  alert(r.message || 'Готово'); if (r.ok) { window._stockOvCache = null; closeDrawer(); refreshCurrentPage(); }
}

// 3. СЕРВИСНЫЙ ЦЕНТР
async function renderService(main) {
  main = resolveSecPane(main, 'service');
  const r = await rpc('getServiceTickets', STATE.uid);
  if (!r || !r.ok) { main.innerHTML = `<div class="card">${esc((r&&r.message)||'Нет доступа')}</div>`; return; }
  const items = r.tickets || r.items || [];
  window._serviceTicketsV67 = items;
  patchHtmlIfChanged(main, `
    <div class="toolbar"><h2 style="font-size:18px">🔧 Сервис (ремонт)</h2><button class="btn btn-primary" onclick="openNewServiceDrawer()">➕ Новая заявка</button></div>
    <div class="table-wrap"><table><thead><tr><th>ID</th><th>Клиент / Тел</th><th>Инструмент и проблема</th><th>Мастер</th><th>Запчасти / Работа</th><th>Итого</th><th>Оплачено</th><th>Статус</th><th>Действия</th></tr></thead><tbody>
      ${items.map((t, idx) => `<tr class="clickable-row" onclick="openEditServiceDrawer(${idx})"><td><b>${esc(t.serviceId || t.id)}</b></td><td><b>${esc(t.client)}</b><br>${contactHtml(t.phone)}</td><td>${esc(t.issue)}${t.parts ? `<div style="font-size:11px;color:var(--muted)">🔩 ${esc(t.parts)}</div>` : ''}</td><td>${esc(t.master || '—')}</td><td style="font-size:11.5px">${fmt(t.partsCost||0)} / ${fmt(t.workCost||0)}</td><td><b>${fmt(t.total || ((t.partsCost||0)+(t.workCost||0)))}</b></td><td>${fmt(t.paid||0)}</td><td>${statusPill(t.status)}</td>
        <td style="white-space:nowrap" onclick="event.stopPropagation()">
          <button class="cbtn" onclick="openEditServiceDrawer(${idx})">✏️ Карточка</button>
          <select class="inp" style="padding:2px 5px;font-size:10.5px" onchange="updateServiceStUi(${t.row},'${esc(t.serviceId||t.id)}',this.value)"><option value="">Статус...</option><option>Принят</option><option>В ремонте</option><option>Ждёт запчасть</option><option>Готов</option><option>Выдан</option></select>
        </td></tr>`).join('') || '<tr><td colspan="9">Заявок нет</td></tr>'}
    </tbody></table></div>`);
}
function openEditServiceDrawer(idx) {
  const t = (window._serviceTicketsV67 || [])[idx];
  if (!t) return;
  const sid = t.serviceId || t.id || '';
  const stOpts = ['Принят', 'Диагностика', 'В ремонте', 'Ждёт запчасть', 'Готов', 'Выдан', 'Отказ / Без ремонта'];
  openDrawer(`<h2 style="margin-bottom:6px">🔧 Заявка сервиса ${esc(sid)}</h2>
    <div class="card" style="font-size:12px;margin-bottom:8px;background:#F8FAFC">
      <b>${esc(t.client)}</b> ${t.phone ? '• ' + esc(t.phone) : ''}<br>
      <span style="color:var(--muted)">${esc(t.issue)}</span>
    </div>
    <label style="display:block;font-size:12px;font-weight:700;margin-bottom:6px">Мастер / Ответственный<input id="sve-master" class="inp" style="width:100%;margin-top:2px" value="${esc(t.master || '')}" placeholder="Имя мастера"></label>
    <label style="display:block;font-size:12px;font-weight:700;margin-bottom:6px">Статус ремонта
      <select id="sve-status" class="inp" style="width:100%;margin-top:2px">
        ${stOpts.map(s => `<option value="${esc(s)}"${String(t.status||'')===s?' selected':''}>${esc(s)}</option>`).join('')}
        ${!stOpts.includes(String(t.status||'')) && t.status ? `<option value="${esc(t.status)}" selected>${esc(t.status)}</option>` : ''}
      </select>
    </label>
    <label style="display:block;font-size:12px;font-weight:700;margin-bottom:6px">Использованные запчасти<input id="sve-parts" class="inp" style="width:100%;margin-top:2px" value="${esc(t.parts || '')}" placeholder="Например: Щётки 2 шт, подшипник 6202"></label>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:6px">
      <label style="font-size:11.5px;font-weight:700">Запчасти (сом)<input id="sve-pcost" class="inp" type="number" min="0" style="width:100%;margin-top:2px" value="${Math.round(Number(t.partsCost)||0)}"></label>
      <label style="font-size:11.5px;font-weight:700">Работа (сом)<input id="sve-wcost" class="inp" type="number" min="0" style="width:100%;margin-top:2px" value="${Math.round(Number(t.workCost)||0)}"></label>
      <label style="font-size:11.5px;font-weight:700">Оплачено (сом)<input id="sve-paid" class="inp" type="number" min="0" style="width:100%;margin-top:2px" value="${Math.round(Number(t.paid)||0)}"></label>
    </div>
    <label style="display:block;font-size:12px;font-weight:700;margin-bottom:10px">Добавить комментарий / диагноз<input id="sve-cmt" class="inp" style="width:100%;margin-top:2px" placeholder="Необязательно"></label>
    <button class="btn btn-green" style="width:100%" onclick="saveEditServiceUi(${Number(t.row)},'${esc(sid).replace(/'/g,"\\'")}')">💾 Сохранить изменения</button>`);
}
async function saveEditServiceUi(row, sid) {
  const r = await rpc('updateServiceTicket', STATE.uid, {
    row: row,
    serviceId: sid,
    master: document.getElementById('sve-master').value.trim(),
    status: document.getElementById('sve-status').value,
    parts: document.getElementById('sve-parts').value.trim(),
    partsCost: Number(document.getElementById('sve-pcost').value) || 0,
    workCost: Number(document.getElementById('sve-wcost').value) || 0,
    paid: Number(document.getElementById('sve-paid').value) || 0,
    comment: document.getElementById('sve-cmt').value.trim()
  });
  alert((r && r.message) || 'Готово');
  if (r && r.ok) { closeDrawer(); refreshCurrentPage(); }
}
function openNewServiceDrawer() {
  openDrawer(`<h2 style="margin-bottom:8px">➕ Новая заявка сервиса</h2>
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

// 4. СЧЕТА И ДОКУМЕНТЫ ЮРЛИЦАМ (СЧЁТ, НАКЛАДНАЯ, ДОГОВОР)
async function renderB2B(main) {
  main = resolveSecPane(main, 'b2b');
  const r = await rpc('getB2BDocsInitData', STATE.uid);
  if (!r || !r.ok) { main.innerHTML = `<div class="card">${esc((r&&r.message)||'Нет доступа')}</div>`; return; }
  window._b2bInit = r;
  const docs = r.recentDocs || r.docs || [];
  const canEditOur = Boolean(STATE.perms && (STATE.perms.isAdmin || STATE.perms.isAccountant));
  patchHtmlIfChanged(main, `
    <div class="toolbar"><h2 style="font-size:18px">📄 Счета юрлицам</h2>
      ${canEditOur ? `<button class="btn" onclick="openOurEntitiesDrawer()">🏢 Наши реквизиты</button>` : ''}
      <button class="btn" onclick="openB2BCounterpartyDrawer()">➕ Юрлицо</button>
      <button class="btn btn-primary" onclick="openB2BDocDrawer()">➕ Новый документ</button>
    </div>
    <div class="table-wrap"><table><thead><tr><th>ID</th><th>Дата</th><th>Тип</th><th>Контрагент</th><th>Сумма</th><th>Налог ЕНД</th><th>Статус</th></tr></thead><tbody>
      ${docs.map(d => `<tr><td><b>${esc(d.docId || d.id)}</b></td><td>${esc(d.date)}</td><td>${esc(d.docType || d.type)}</td><td>${esc(d.counterparty)}</td><td><b>${fmt(d.amount || d.sum)}</b></td><td>${fmt(d.tax || 0)}</td><td>${statusPill(d.status || 'Готов')}</td></tr>`).join('') || '<tr><td colspan="7">Документов пока нет</td></tr>'}
    </tbody></table></div>`);
}
async function openOurEntitiesDrawer() {
  openDrawer('<div style="padding:18px">⏳ Загружаем реквизиты нашей компании...</div>');
  const r = await rpc('getOurB2BEntitiesV67', STATE.uid);
  if (!r || !r.ok) { openDrawer(`<div class="card">${esc((r && r.message) || 'Ошибка')}</div>`); return; }
  window._ourEntitiesV67 = r.entities || [];
  openDrawer(`
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
      <h2 style="margin:0">🏢 Наши реквизиты (ОсОО / ИП)</h2>
      ${r.canEdit ? `<button class="btn btn-primary" onclick="openEditOurEntityDrawer(-1)">➕ Добавить юрлицо / ИП</button>` : ''}
    </div>
    <div style="font-size:12px;color:var(--muted);margin-bottom:10px">Используются при формировании счетов на оплату, накладных и договоров юрлицам.</div>
    ${(r.entities || []).map((e, i) => `<div class="card" style="margin-bottom:8px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
        <div><b>${esc(e.name)}</b> <span class="badge">${esc(e.code)}</span> ${e.active === 'Нет' ? '<span class="badge" style="background:#FEE2E2;color:#991B1B">Неактивно</span>' : '<span class="badge" style="background:#DCFCE7;color:#166534">Активно</span>'}</div>
        ${r.canEdit ? `<button class="cbtn" onclick="openEditOurEntityDrawer(${i})">✏️ Изменить</button>` : ''}
      </div>
      <div style="font-size:11.5px;color:var(--muted);margin-top:4px;line-height:1.5">
        ИНН: <b>${esc(e.inn || '—')}</b> • Банк: ${esc(e.bank || '—')} (БИК ${esc(e.bik || '—')}) • р/с: <b>${esc(e.account || '—')}</b><br>
        Руководитель: ${esc(e.director || '—')} • Режим: ${esc(e.taxMode || '—')} (безнал ${e.rateCashless}% / нал ${e.rateCash}%)
      </div>
    </div>`).join('') || '<div class="card">Реквизиты ещё не заполнены.</div>'}
  `);
}
function openEditOurEntityDrawer(idx) {
  const e = idx >= 0 ? ((window._ourEntitiesV67 || [])[idx] || {}) : {};
  const isNew = idx < 0;
  openDrawer(`<h2 style="margin-bottom:8px">${isNew ? '➕ Новые реквизиты компании' : ('✏️ Реквизиты: ' + esc(e.code || ''))}</h2>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px">
      <label style="font-size:11.5px;font-weight:700">Код (латиницей) *<input id="oe-code" class="inp" style="width:100%" value="${esc(e.code || '')}" ${isNew ? '' : 'readonly'} placeholder="OSOO или IP_1"></label>
      <label style="font-size:11.5px;font-weight:700">Форма<select id="oe-form" class="inp" style="width:100%"><option${e.form==='ОсОО'?' selected':''}>ОсОО</option><option${e.form==='ИП'||!e.form?' selected':''}>ИП</option></select></label>
    </div>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:6px">Полное наименование *<input id="oe-name" class="inp" style="width:100%" value="${esc(e.name || '')}" placeholder="ОсОО «ЭЛТОЙ СТРОЙ» или ИП ..."></label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px">
      <label style="font-size:11.5px;font-weight:700">ИНН<input id="oe-inn" class="inp" style="width:100%" value="${esc(e.inn || '')}"></label>
      <label style="font-size:11.5px;font-weight:700">ОКПО<input id="oe-okpo" class="inp" style="width:100%" value="${esc(e.okpo || '')}"></label>
    </div>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:6px">Юридический адрес<input id="oe-addr" class="inp" style="width:100%" value="${esc(e.address || '')}"></label>
    <div style="display:grid;grid-template-columns:2fr 1fr;gap:6px;margin-bottom:6px">
      <label style="font-size:11.5px;font-weight:700">Банк<input id="oe-bank" class="inp" style="width:100%" value="${esc(e.bank || '')}"></label>
      <label style="font-size:11.5px;font-weight:700">БИК<input id="oe-bik" class="inp" style="width:100%" value="${esc(e.bik || '')}"></label>
    </div>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:6px">Расчётный счёт<input id="oe-acc" class="inp" style="width:100%" value="${esc(e.account || '')}"></label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px">
      <label style="font-size:11.5px;font-weight:700">Руководитель<input id="oe-dir" class="inp" style="width:100%" value="${esc(e.director || '')}"></label>
      <label style="font-size:11.5px;font-weight:700">Налоговый режим<input id="oe-tax" class="inp" style="width:100%" value="${esc(e.taxMode || 'ЕНД (Без НДС)')}"></label>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:10px">
      <label style="font-size:11.5px;font-weight:700">Безнал %<input id="oe-r1" class="inp" type="number" step="0.5" style="width:100%" value="${e.rateCashless || 2}"></label>
      <label style="font-size:11.5px;font-weight:700">Нал %<input id="oe-r2" class="inp" type="number" step="0.5" style="width:100%" value="${e.rateCash || 4}"></label>
      <label style="font-size:11.5px;font-weight:700">Активно<select id="oe-act" class="inp" style="width:100%"><option${e.active!=='Нет'?' selected':''}>Да</option><option${e.active==='Нет'?' selected':''}>Нет</option></select></label>
    </div>
    <div style="display:flex;gap:8px">
      <button class="btn" onclick="openOurEntitiesDrawer()">← Назад</button>
      <button class="btn btn-green" style="flex:1" onclick="saveOurEntityUi(${Number(e.row) || 0})">💾 Сохранить реквизиты</button>
    </div>`);
}
async function saveOurEntityUi(row) {
  const r = await rpc('saveOurB2BEntityV67', STATE.uid, {
    row: row,
    code: document.getElementById('oe-code').value.trim(),
    form: document.getElementById('oe-form').value,
    name: document.getElementById('oe-name').value.trim(),
    inn: document.getElementById('oe-inn').value.trim(),
    okpo: document.getElementById('oe-okpo').value.trim(),
    address: document.getElementById('oe-addr').value.trim(),
    bank: document.getElementById('oe-bank').value.trim(),
    bik: document.getElementById('oe-bik').value.trim(),
    account: document.getElementById('oe-acc').value.trim(),
    director: document.getElementById('oe-dir').value.trim(),
    taxMode: document.getElementById('oe-tax').value.trim(),
    rateCashless: Number(document.getElementById('oe-r1').value) || 2,
    rateCash: Number(document.getElementById('oe-r2').value) || 4,
    active: document.getElementById('oe-act').value
  });
  alert((r && r.message) || 'Готово');
  if (r && r.ok) { window._b2bInit = null; openOurEntitiesDrawer(); }
}
function openB2BCounterpartyDrawer() {
  openDrawer(`<h2 style="margin-bottom:8px">➕ Новое юрлицо (контрагент)</h2>
    <input id="bc-name" class="inp" style="width:100%;margin-bottom:6px" placeholder="* Наименование (ОсОО / ИП)">
    <input id="bc-inn" class="inp" style="width:100%;margin-bottom:6px" placeholder="* ИНН (14 цифр)">
    <input id="bc-addr" class="inp" style="width:100%;margin-bottom:6px" placeholder="Юридический адрес">
    <input id="bc-bank" class="inp" style="width:100%;margin-bottom:10px" placeholder="Банк / р/с">
    <button class="btn btn-primary" style="width:100%" onclick="rpc('saveB2BCounterparty',STATE.uid,{name:document.getElementById('bc-name').value.trim(),inn:document.getElementById('bc-inn').value.trim(),address:document.getElementById('bc-addr').value.trim(),bank:document.getElementById('bc-bank').value.trim()}).then(x=>{alert(x.message||'Готово');if(x.ok){closeDrawer();renderB2B(document.getElementById('main-content'));}})">✅ Сохранить</button>`);
}
async function openB2BDocDrawer(prefillOpt) {
  const pf = prefillOpt || {};
  if (!window._b2bInit || !window._b2bInit.ok) {
    openDrawer('<div style="padding:18px">⏳ Загружаем реквизиты и юрлица...</div>');
    try {
      const rInit = await rpc('getB2BDocsInitData', STATE.uid);
      if (rInit && rInit.ok) window._b2bInit = rInit;
    } catch (e) {}
  }
  const init = window._b2bInit || {};
  const cps = init.counterparties || [];
  const our = (init.ourEntities && init.ourEntities.length) ? init.ourEntities : [{ code: 'OSOO', name: 'ОсОО Элтой Строй' }, { code: 'IP', name: 'ИП' }];
  openDrawer(`<h2 style="margin-bottom:8px">➕ Новый документ юрлицу</h2>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:6px">Тип документа
      <select id="bd-type" class="inp" style="width:100%"><option>Счёт на оплату</option><option>Расходная накладная</option><option>Договор поставки</option></select>
    </label>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:6px">Наше юрлицо
      <select id="bd-our" class="inp" style="width:100%">${our.map(e => `<option value="${esc(e.code || 'OSOO')}">${esc(e.name || e.shortName || e.code)}</option>`).join('')}</select>
    </label>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:4px">Контрагент (ОсОО / ИП) *
      <select id="bd-cp" class="inp" style="width:100%">
        ${cps.length ? cps.map(c => `<option value="${esc(c.id)}">${esc(c.name)} (ИНН ${esc(c.inn || '—')})</option>`).join('') : '<option value="">— Сначала добавьте юрлицо —</option>'}
      </select>
    </label>
    <div style="font-size:11px;color:var(--muted);margin-bottom:6px">Если нужного контрагента нет в списке — сначала нажмите <b>➕ Юрлицо</b>.</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:6px">
      <label style="font-size:11.5px;font-weight:700">Форма оплаты<select id="bd-pay" class="inp" style="width:100%"><option>Безнал по р/с (ЕНД 2%)</option><option>Наличные</option><option>Перевод</option></select></label>
      <label style="font-size:11.5px;font-weight:700">№ заказа (необяз.)<input id="bd-oid" class="inp" style="width:100%" placeholder="ЗК-26-..." value="${esc(pf.orderId || '')}"></label>
    </div>
    <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:6px">Позиция / наименование товара *<textarea id="bd-desc" class="inp" style="width:100%;height:56px" placeholder="Например: Бетономешалка 220л">${esc(pf.desc || '')}</textarea></label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:6px">
      <label style="font-size:11.5px;font-weight:700">Кол-во *<input id="bd-qty" class="inp" type="number" min="1" value="${Number(pf.qty) || 1}" style="width:100%"></label>
      <label style="font-size:11.5px;font-weight:700">Цена за шт (сом) *<input id="bd-amt" class="inp" type="number" min="0" style="width:100%" placeholder="0" value="${pf.price ? Math.round(Number(pf.price)) : ''}"></label>
    </div>
    <label style="display:block;font-size:11.5px;margin-bottom:10px">Комментарий<input id="bd-cmt" class="inp" style="width:100%"></label>
    <button class="btn btn-green" style="width:100%" onclick="submitB2BDocUi()">✅ Сформировать PDF</button>`);
}
async function submitB2BDocUi() {
  const cpId = document.getElementById('bd-cp').value;
  const desc = document.getElementById('bd-desc').value.trim();
  const qty = Math.max(1, Number(document.getElementById('bd-qty').value) || 1);
  const price = Math.max(0, Number(document.getElementById('bd-amt').value) || 0);
  if (!cpId) { alert('Выберите контрагента (или сначала добавьте через «➕ Юрлицо»).'); return; }
  if (!desc || price <= 0) { alert('Укажите позицию и цену больше 0.'); return; }
  const r = await rpc('createB2BDocument', STATE.uid, {
    direction: 'Исходящий (Продажа)',
    docType: document.getElementById('bd-type').value,
    ourEntityCode: document.getElementById('bd-our').value,
    counterpartyId: cpId,
    orderId: document.getElementById('bd-oid').value.trim(),
    payForm: document.getElementById('bd-pay').value,
    withStamp: true,
    comment: document.getElementById('bd-cmt').value.trim(),
    items: [{ name: desc, unit: 'шт', qty, price }]
  });
  alert((r && r.message) || 'Готово');
  if (r && r.ok) { closeDrawer(); refreshCurrentPage(); }
}

// 5. ОТЧЁТЫ ОТДЕЛА ПРОДАЖ (ОП) + ЖИВАЯ АВТОПОДТЯЖКА ИЗ CRM (v6.6.1)
async function renderOpReport(main) {
  main = resolveSecPane(main, 'opreport');
  const r = await rpc('getOpReportsControlV53', STATE.uid, '');
  if (!r || !r.ok) { if (!document.getElementById('op-submitted-wrap')) main.innerHTML = `<div class="card">${esc((r&&r.message)||'Ошибка')}</div>`; return; }
  const ms = r.myStats || {};
  const mc = r.myCrmAuto || {};
  const tc = r.teamCrmSummary || null;

  const teamCrmHtml = tc ? `
    <div class="card" style="background:#F8FAFC;border-color:#CBD5E1">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px">
        <h3 style="margin:0">🧩 Живая сводка CRM для РОПа (авто из воронки)</h3>
        <button type="button" class="btn" style="font-size:11px" onclick="goSec('crm')">Открыть воронку →</button>
      </div>
      <div class="stat-strip">
        <div class="stat-pill"><span class="lbl">В воронке:</span><span class="val" style="color:var(--blue)">${fmt(tc.activeBudget)} сом (${tc.activeCount})</span></div>
        <div class="stat-pill"><span class="lbl">Новых лидов сегодня:</span><span class="val">${tc.newLeadsToday}</span></div>
        <div class="stat-pill"><span class="lbl">📥 Неразобрано:</span><span class="val">${tc.unprocessedInbox}</span></div>
        <div class="stat-pill"><span class="lbl">🟠 Без задач:</span><span class="val" style="color:var(--orange)">${tc.noTaskActive}</span></div>
        <div class="stat-pill"><span class="lbl">🔴 Просроч.:</span><span class="val" style="color:var(--red)">${tc.overdueTasks}</span></div>
        <div class="stat-pill"><span class="lbl">✅ Задач за день:</span><span class="val" style="color:var(--green)">${tc.doneTasksToday}</span></div>
      </div>
      ${(tc.topLostReasons && tc.topLostReasons.length) ? `<div style="font-size:11.5px;color:#991B1B;margin-bottom:6px"><b>❌ Главные причины отказов:</b> ${tc.topLostReasons.map(x=>`${esc(x.reason)} (${x.count})`).join(' • ')}</div>` : ''}
      ${(tc.byManager && tc.byManager.length) ? `<div class="table-wrap"><table><thead><tr><th>Менеджер (CRM)</th><th>Лидов сегодня</th><th>📥 Неразобр.</th><th>Активных</th><th>В воронке (сом)</th><th>🟠 Без задач</th><th>🔴 Просроч.</th><th>✅ Задач за день</th></tr></thead><tbody>
        ${tc.byManager.map(m=>`<tr><td><b>${esc(m.fio)}</b></td><td>${m.newToday}</td><td>${m.inbox}</td><td>${m.active}</td><td><b>${fmt(m.budget)}</b></td><td style="color:${m.noTask?'#D97706':'var(--muted)'};font-weight:700">${m.noTask}</td><td style="color:${m.overdue?'#DC2626':'var(--muted)'};font-weight:700">${m.overdue}</td><td style="color:var(--green);font-weight:700">${m.doneToday}</td></tr>`).join('')}
      </tbody></table></div>` : ''}
    </div>` : '';

  const listHtml =
    (r.canSeeAll && (r.missing||[]).length ? `<div class="alert-bar" style="background:#FEF2F2;border-color:#FCA5A5"><b>⚠️ Не сдали отчёт (Жазган жок):</b> ${r.missing.map(m=>esc(m.fio)).join(', ')}</div>` : '') +
    teamCrmHtml +
    `<div class="card"><h3 style="margin-bottom:6px">Сданные отчёты ОП (${(r.submitted||[]).length})</h3>
      <div class="table-wrap"><table><thead><tr><th>Менеджер</th><th>Лиды</th><th>Звонки</th><th>През.</th><th>Перезв.</th><th>Продажи</th><th>Комментарий</th></tr></thead><tbody>
        ${(r.submitted||[]).map(x=>`<tr><td><b>${esc(x.fio)}</b></td><td>${x.newLeads}</td><td>${x.calls}</td><td>${x.presentations}</td><td>${x.callbacks}</td><td><b>${fmt(x.salesSum)}</b></td><td>${esc(x.comment)}</td></tr>`).join('') || '<tr><td colspan="7">Пока нет отчётов за этот день</td></tr>'}
      </tbody></table></div>
    </div>`;
  if (document.getElementById('op-submitted-wrap')) {
    const stEl = document.getElementById('op-my-stats-txt');
    if (stEl) stEl.innerHTML = `<b>${fmt(ms.sum||0)} сом / ${ms.qty||0} шт.</b> • CRM: лидов <b>${mc.newLeadsToday||0}</b>, 🟠 без задач <b>${mc.noTaskActive||0}</b>, 🔴 просроч. <b>${mc.overdueTasks||0}</b>`;
    patchHtmlIfChanged(document.getElementById('op-submitted-wrap'), listHtml);
    return;
  }
  main.innerHTML = `
    <div class="toolbar"><h2 style="font-size:18px">📝 Вечерние отчёты ОП (${esc(r.dateIso)})</h2></div>
    <div class="card">
      <b>Сдать мой отчёт за сегодня</b> (продажи и лиды CRM подтянулись сами: <span id="op-my-stats-txt"><b>${fmt(ms.sum||0)} сом / ${ms.qty||0} шт.</b> • CRM: лидов <b>${mc.newLeadsToday||0}</b>, 🟠 без задач <b>${mc.noTaskActive||0}</b>, 🔴 просроч. <b>${mc.overdueTasks||0}</b></span>)
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(95px,1fr));gap:5px;margin:5px 0">
        <label style="font-size:10.5px">Новые лиды (авто)<input id="op-l" class="inp" type="number" value="${mc.newLeadsToday||0}" style="width:100%"></label>
        <label style="font-size:10.5px">Звонки<input id="op-c" class="inp" type="number" value="0" style="width:100%"></label>
        <label style="font-size:10.5px">Презентации<input id="op-p" class="inp" type="number" value="0" style="width:100%"></label>
        <label style="font-size:10.5px">Перезвоны (авто)<input id="op-cb" class="inp" type="number" value="${mc.doneTasksToday||0}" style="width:100%"></label>
        <label style="font-size:10.5px">Неразобрано (авто)<input id="op-un" class="inp" type="number" value="${mc.unprocessedInbox||0}" style="width:100%"></label>
        <label style="font-size:10.5px">Статус-видео<input id="op-v" class="inp" type="number" value="0" style="width:100%"></label>
      </div>
      <div style="display:flex;gap:6px">
        <input id="op-cmt" class="inp" style="flex:1" placeholder="Комментарий / итоги дня">
        <button class="btn btn-green" onclick="submitOpReportUi()">✅ Сдать отчёт</button>
      </div>
    </div>
    <div id="op-submitted-wrap">${listHtml}</div>`;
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
  main = resolveSecPane(main, 'purchase');
  const r = await rpc('getPurchaseRequests', STATE.uid, {});
  patchHtmlIfChanged(main, `<div class="toolbar"><h2 style="font-size:18px">🛒 Заявки на закуп</h2>
      <button class="btn btn-primary" onclick="openNewPurchaseDrawer()">➕ Новая заявка</button>
    </div>
    <div class="table-wrap"><table><thead><tr><th>ID</th><th>Дата</th><th>Тип</th><th>Позиция</th><th>Кол-во</th><th>Регион</th><th>Срочность</th><th>Ответственный</th><th>Статус</th><th>Действия</th></tr></thead><tbody>
    ${(r.items||[]).map(x=>`<tr style="${x.overdue?'background:#FEF2F2':''}"><td><b>${esc(x.id)}</b></td><td>${esc(x.date)}</td><td>${esc(x.type)}</td><td>${esc(x.item)}</td><td><b>${x.qty}</b></td><td>${esc(x.region)}</td><td>${esc(x.urgency)}</td><td>${esc(x.responsible)} (${x.rank})</td><td>${statusPill(x.status)}</td>
    <td><button class="cbtn" onclick="openPurchaseChatDrawerErp('${esc(x.id)}','${esc(x.item)}')" title="Обсуждение заявки">💬</button> <button class="cbtn" onclick="updatePurchaseStUi('${esc(x.id)}','Взята в работу')">В работу</button> <button class="cbtn" onclick="updatePurchaseStUi('${esc(x.id)}','Заказано')">Заказано</button> <button class="cbtn" onclick="updatePurchaseStUi('${esc(x.id)}','Закрыта')">Закрыть</button></td></tr>`).join('')}</tbody></table></div>`);
}
async function updatePurchaseStUi(reqIdVal, status) {
  const x = await rpc('updatePurchaseRequestStatus', STATE.uid, { reqId: reqIdVal, status });
  if (!x || !x.ok) { alert((x && x.message) || 'Ошибка обновления статуса'); return; }
  refreshCurrentPage();
}
function openNewPurchaseDrawer() {
  openDrawer(`<h2 style="margin-bottom:8px">➕ Новая заявка на закуп</h2>
    <select id="prq-type" class="inp" style="width:100%;margin-bottom:6px"><option value="Товар">📦 Товар на склад</option><option value="Хоз. нужды">🧹 Хоз. нужды / офис</option></select>
    <input id="prq-item" class="inp" style="width:100%;margin-bottom:6px" placeholder="* Что нужно купить">
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:6px">
      <input id="prq-qty" class="inp" type="number" min="1" value="1" placeholder="Кол-во">
      <select id="prq-urg" class="inp"><option value="Обычная">Обычная (4 ч)</option><option value="Срочная">Срочная (1 ч)</option></select>
    </div>
    <select id="prq-br" class="inp" style="width:100%;margin-bottom:6px"><option>Бишкек — Склад №1</option><option>Бишкек — Магазин №1</option><option>Ош — Склад №2</option></select>
    <textarea id="prq-cmt" class="inp" style="width:100%;height:60px;margin-bottom:10px" placeholder="Комментарий / ориентир цены"></textarea>
    <button class="btn btn-green" style="width:100%" onclick="rpc('createPurchaseRequest',STATE.uid,{clientReqId:reqId('prq'),type:document.getElementById('prq-type').value,item:document.getElementById('prq-item').value.trim(),qty:Number(document.getElementById('prq-qty').value)||1,urgency:document.getElementById('prq-urg').value,branch:document.getElementById('prq-br').value,comment:document.getElementById('prq-cmt').value.trim()}).then(x=>{alert(x.message||'Готово');if(x.ok){closeDrawer();refreshCurrentPage();}})">✅ Отправить заявку</button>`);
}
