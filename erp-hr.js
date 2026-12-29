/**
 * Элтой Строй ERP v5.3.A2 — Табель-шахматка (1..31 + фото/GPS), Ведомость ЗП
 * + «Все мои продажи за месяц» (без обрезки), Сверка с МойСклад, Администрирование.
 */

// 1. ТАБЕЛЬ УЧЁТА РАБОЧЕГО ВРЕМЕНИ (МЕСЯЧНАЯ ШАХМАТКА + ЖУРНАЛ)
async function renderTabel(main) {
  main = resolveSecPane(main, 'tabel');
  const mIso = STATE.tabelMonth || new Date().toISOString().slice(0, 7);
  const r = await rpc('getTabelMonthlyMatrixV53', STATE.uid, mIso, STATE.tabelRegion);
  if (!r || !r.ok) { main.innerHTML = `<div class="card">${esc((r&&r.message)||'Ошибка')}</div>`; return; }
  window._tabelData = r;
  const isAdm = Boolean(STATE.perms && STATE.perms.isAdmin);
  const days = r.dayHeaders || [];
  const headDays = days.map(d => `<th style="${d.isSun?'background:#FEE2E2;color:#991B1B':''}">${d.day}<br><span style="font-size:9px">${d.dow}</span></th>`).join('');
  const bodyRows = (r.employees || []).map((e, empIdx) => {
    const tds = days.map(d => {
      const c = e.cells[d.day];
      if (!c) return `<td></td>`;
      const cls = c.code === 'О' ? 'tm-late' : c.code === 'Н' ? 'tm-abs' : c.code === 'В' ? 'tm-off' : c.code === 'С' ? 'tm-exc' : 'tm-ok';
      return `<td class="${cls}" title="${esc(c.status + ' ' + c.time + (c.fine>0?' штрафы:'+c.fine:'') + ' ' + c.comment)}" onclick="showTabelCellInfo(${empIdx},${d.day})">${c.code}</td>`;
    }).join('');
    return `<tr><td class="tm-fio">${esc(e.fio)}<div style="font-size:9.5px;color:var(--muted);font-weight:400">${esc(e.role)} ${e.daysOff?'• вых:'+esc(e.daysOff):''}</div></td>${tds}
      <td style="font-weight:700">${e.workDays}</td><td style="color:var(--orange);font-weight:700">${e.lateDays}</td><td style="color:${e.totalFines>0?'var(--red)':'var(--green)'};font-weight:800">${fmt(e.totalFines)}</td></tr>`;
  }).join('');

  patchHtmlIfChanged(main, `
    <div class="toolbar"><h2 style="font-size:18px;margin-right:6px">⏰ Табель</h2>
      <input type="month" class="inp" value="${esc(r.month)}" onchange="STATE.tabelMonth=this.value;refreshCurrentPage()">
      ${r.canManageAll ? `<select class="inp" onchange="STATE.tabelRegion=this.value;refreshCurrentPage()"><option value="ALL"${r.activeRegion==='ALL'?' selected':''}>Все регионы</option><option value="BISHKEK"${r.activeRegion==='BISHKEK'?' selected':''}>Бишкек</option><option value="OSH"${r.activeRegion==='OSH'?' selected':''}>Ош</option></select>` : ''}
      <button class="btn btn-green" onclick="quickSelfCheckinUi()">☀️ Я на работе</button>
      ${r.canManageRegion ? `<button class="btn btn-primary" onclick="openTabelEntryDrawer()">➕ Отметка</button><button class="btn" onclick="rpc('exportMonthlyTabelSheet',STATE.uid,'${esc(r.month)}','${esc(r.activeRegion)}').then(x=>alert(x.url?('✅ Таблица создана: '+x.url):(x.message||'Готово')))">📊 В Google Sheets</button>` : ''}
      ${isAdm ? `<button class="btn" onclick="openHireEmployeeDrawer()">➕ Принять сотрудника</button><span class="btn-badge-wrap"><button class="btn btn-primary" onclick="openSendHireInviteDrawer()">📩 Отправить анкету</button><span class="btn-corner-badge hire-invite-badge${((STATE.notifData&&STATE.notifData.counts&&STATE.notifData.counts.hire)||0)>0?'':' hidden'}">${(STATE.notifData&&STATE.notifData.counts&&STATE.notifData.counts.hire)||0}</span></span>` : ''}
    </div>
    <div style="font-size:10.5px;color:var(--muted);margin-bottom:4px">Коды: <b>Я</b> — вовремя/на работе, <b>О</b> — опоздание, <b>Н</b> — отсутствие, <b>В</b> — выходной (Эс алуу), <b>С</b> — отпросился (Суранды)</div>
    <div class="table-wrap" data-fixed-height="1" style="max-height:46vh;margin-bottom:7px"><table class="tabel-matrix"><thead><tr><th style="position:sticky;left:0;z-index:3;min-width:148px">Сотрудник</th>${headDays}<th>Раб.</th><th>Оп.</th><th>Штр.</th></tr></thead><tbody>${bodyRows}</tbody></table></div>
    <div class="card"><h3 style="margin-bottom:5px">Журнал отметок (${(r.journal||[]).length})</h3>
      <div class="table-wrap" data-fixed-height="1" style="max-height:34vh"><table><thead><tr><th>Дата</th><th>ФИО</th><th>Точка</th><th>Время</th><th>Статус</th><th>Штраф</th><th>Фото / GPS</th><th>Комментарий</th>${r.canManageRegion?'<th></th>':''}</tr></thead><tbody>
        ${(r.journal||[]).map((j, jIdx)=>`<tr${r.canManageRegion?` class="clickable-row" onclick="openEditTabelEntryByJournalIdx(${jIdx})"`:''}><td>${esc(j.date)}</td><td><b>${esc(j.fio)}</b></td><td>${esc(j.branch)}</td><td>${esc(j.time)}</td><td>${esc(j.status)}</td><td style="color:${j.fine>0?'var(--red)':'var(--green)'};font-weight:700">${fmt(j.fine)}</td>
          <td style="white-space:nowrap" onclick="event.stopPropagation()">${j.photoUrl?`<a class="cbtn" href="${esc(j.photoUrl)}" target="_blank">📷 Фото</a> `:''}${j.gpsUrl?`<a class="cbtn" href="${esc(j.gpsUrl)}" target="_blank">📍 GPS</a>`:''}</td>
          <td style="max-width:220px;font-size:11px">${esc((j.comment||'').replace(/https?:\/\/\S+/g,'').trim())}</td>${r.canManageRegion?`<td><button class="cbtn" onclick="event.stopPropagation();openEditTabelEntryByJournalIdx(${jIdx})">✏️</button></td>`:''}</tr>`).join('')}
      </tbody></table></div>
    </div>`);
}

function showTabelCellInfo(empIdx, day) {
  const r = window._tabelData;
  const e = r && r.employees && r.employees[empIdx];
  const c = e && e.cells && e.cells[day];
  if (!e || !c) return;
  if (r.canManageRegion && c.id) {
    openEditTabelEntryDrawer({
      id: c.id,
      date: (day < 10 ? '0' + day : String(day)) + '.' + String(r.month || '').split('-').reverse().join('.'),
      fio: e.fio,
      time: c.time || '',
      status: c.status || '',
      fine: c.fine || 0,
      comment: c.comment || ''
    });
    return;
  }
  alert(`${e.fio} (${day}.${r.month}): ${c.status} ${c.time || ''}\nШтраф: ${c.fine || 0} сом\n${c.comment || ''}`);
}

function openEditTabelEntryByJournalIdx(idx) {
  const r = window._tabelData;
  const j = r && r.journal && r.journal[idx];
  if (!j) return;
  openEditTabelEntryDrawer(j);
}

function openEditTabelEntryDrawer(entry) {
  const stOpts = [
    'Вовремя (<09:00)', 'Опоздание 09:00-09:29', 'Опоздание 09:30-10:29',
    'Опоздание ≥10:30', 'Смена открыта (без штрафа)', 'Выход в свой выходной',
    'Эс алуу (выходной)', 'Суранды (отпросился)', 'Отсутствовал'
  ];
  const curSt = String(entry.status || '');
  openDrawer(`
    <h2 style="margin-bottom:6px">✏️ Правка отметки табеля (${esc(entry.id)})</h2>
    <div class="card" style="background:#F8FAFC;font-size:12.5px;margin-bottom:8px">
      <b>${esc(entry.fio)}</b> • Дата: <b>${esc(entry.date || '')}</b>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px">
      <label style="font-size:12px;font-weight:700">Время прихода<input id="te-time" class="inp" style="width:100%;margin-top:2px" value="${esc(entry.time || '')}" placeholder="08:55"></label>
      <label style="font-size:12px;font-weight:700">Штраф (сом)
        <div style="display:flex;gap:4px;margin-top:2px">
          <input id="te-fine" class="inp" type="number" min="0" style="flex:1" value="${Math.round(Number(entry.fine) || 0)}">
          <button type="button" class="btn" style="padding:4px 8px;font-size:11px" onclick="document.getElementById('te-fine').value=0">0 сом</button>
        </div>
      </label>
    </div>
    <label style="display:block;font-size:12px;font-weight:700;margin-bottom:6px">Статус
      <select id="te-st" class="inp" style="width:100%;margin-top:2px">
        ${stOpts.map(s => `<option value="${esc(s)}"${curSt === s ? ' selected' : ''}>${esc(s)}</option>`).join('')}
        ${curSt && !stOpts.includes(curSt) ? `<option value="${esc(curSt)}" selected>${esc(curSt)}</option>` : ''}
      </select>
    </label>
    <label style="display:block;font-size:12px;font-weight:700;margin-bottom:10px">Комментарий<textarea id="te-cmt" class="inp" style="width:100%;height:60px;margin-top:2px">${esc(entry.comment || '')}</textarea></label>
    <div style="display:flex;gap:8px">
      <button class="btn btn-green" style="flex:1" onclick="saveEditTabelEntryUi('${esc(entry.id).replace(/'/g,"\\'")}')">💾 Сохранить</button>
      <button class="btn btn-danger" onclick="deleteTabelEntryUi('${esc(entry.id).replace(/'/g,"\\'")}')">🗑 Удалить</button>
    </div>
  `);
}

async function saveEditTabelEntryUi(entryId) {
  const r = await rpc('updateTabelEntryAdminV67', STATE.uid, {
    entryId: entryId,
    time: document.getElementById('te-time').value.trim(),
    status: document.getElementById('te-st').value,
    fine: Number(document.getElementById('te-fine').value) || 0,
    comment: document.getElementById('te-cmt').value.trim()
  });
  alert((r && r.message) || 'Готово');
  if (r && r.ok) { closeDrawer(); refreshCurrentPage(); }
}

async function deleteTabelEntryUi(entryId) {
  if (!confirm('Удалить отметку табеля ' + entryId + '?\n(Используйте для удаления дублей или ошибочных отметок)')) return;
  const r = await rpc('deleteTabelEntryV67', STATE.uid, entryId);
  alert((r && r.message) || 'Готово');
  if (r && r.ok) { closeDrawer(); refreshCurrentPage(); }
}

async function quickSelfCheckinUi() {
  const status = confirm('Вы на рабочем месте вовремя?\nОК = «Вовремя (<09:00)» | Отмена = выбрать вручную через форму отметки.') ? 'Вовремя (<09:00)' : '';
  if (!status) { openTabelEntryDrawer(); return; }
  const r = await rpc('saveTabelEntry', STATE.uid, { employeeFio: STATE.user.fio, branch: STATE.user.branch, status, comment: 'Самоотметка через Web ERP' });
  alert(r.message || 'Готово'); if (r.ok) refreshCurrentPage();
}

function openTabelEntryDrawer() {
  const emps = (window._tabelData && window._tabelData.employees) || [];
  const dlHtml = emps.map(e => `<option value="${esc(e.fio)}">`).join('');
  openDrawer(`<h2 style="margin-bottom:8px">➕ Отметка в Табеле</h2>
    <datalist id="tb-emps-dl">${dlHtml}</datalist>
    <input id="tb-fio" class="inp" list="tb-emps-dl" style="width:100%;margin-bottom:6px" value="${esc(STATE.user.fio)}" placeholder="* ФИО сотрудника">
    <select id="tb-st" class="inp" style="width:100%;margin-bottom:6px"><option>Вовремя (<09:00)</option><option>Опоздание 09:00-09:29</option><option>Опоздание 09:30-10:29</option><option>Опоздание ≥10:30</option><option>Эс алуу (выходной)</option><option>Суранды (отпросился)</option><option>Отсутствовал</option></select>
    <input id="tb-dt" class="inp" type="date" style="width:100%;margin-bottom:6px" value="${new Date().toISOString().slice(0,10)}">
    <input id="tb-cmt" class="inp" style="width:100%;margin-bottom:10px" placeholder="Комментарий">
    <button class="btn btn-green" style="width:100%" onclick="rpc('saveTabelEntry',STATE.uid,{employeeFio:document.getElementById('tb-fio').value.trim(),status:document.getElementById('tb-st').value,dateIso:document.getElementById('tb-dt').value,comment:document.getElementById('tb-cmt').value.trim()}).then(x=>{alert(x.message||'Готово');if(x.ok){closeDrawer();refreshCurrentPage();}})">✅ Сохранить отметку</button>`);
}

function openHireEmployeeDrawer() {
  openDrawer(`<h2 style="margin-bottom:8px">➕ Принять сотрудника</h2>
    <input id="he-fio" class="inp" style="width:100%;margin-bottom:6px" placeholder="* Фамилия Имя">
    <input id="he-ph" class="inp" style="width:100%;margin-bottom:6px" placeholder="Телефон (0555...)">
    <input id="he-tid" class="inp" style="width:100%;margin-bottom:6px" placeholder="Telegram ID (если уже нажал /start)">
    <select id="he-role" class="inp" style="width:100%;margin-bottom:6px"><option>Менеджер (ОП)</option><option>Касса</option><option>Склад</option><option>Логист</option><option>Сервис</option><option>Управляющий</option><option>Бухгалтер</option></select>
    <select id="he-br" class="inp" style="width:100%;margin-bottom:6px"><option>Бишкек — Магазин №1</option><option>Бишкек — Склад №1</option><option>Ош — Склад №2</option><option>Все</option></select>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:10px">
      <input id="he-sal" class="inp" type="number" value="0" placeholder="Оклад (сом)">
      <input id="he-rate" class="inp" type="number" value="4" placeholder="Ставка %">
    </div>
    <button class="btn btn-green" style="width:100%" onclick="rpc('hireEmployeeDirect',STATE.uid,{fio:document.getElementById('he-fio').value,phone:document.getElementById('he-ph').value,telegramId:document.getElementById('he-tid').value,rolePreset:document.getElementById('he-role').value,branch:document.getElementById('he-br').value,salary:+document.getElementById('he-sal').value||0,ratePct:+document.getElementById('he-rate').value||0}).then(x=>{alert(x.message||'Готово');if(x.ok){closeDrawer();refreshCurrentPage();}})">✅ Добавить в штат</button>`);
}

// --- v5.7.0: 📩 Приём сотрудника через отправку анкеты в мессенджер ---
async function openSendHireInviteDrawer() {
  openDrawer(`
    <h2 style="margin-bottom:8px">📩 Отправить анкету сотруднику</h2>
    <div style="font-size:12px;color:var(--muted);margin-bottom:10px">Новичок перейдёт по ссылке в <b>@eltoy_uchet_bot</b> — бот сам захватит его Telegram ID, выдаст анкету и пришлёт вам карточку с кнопкой <b>«✅ Принять в штат»</b>.</div>
    <input id="hi-ph" class="inp" style="width:100%;margin-bottom:6px" placeholder="* Телефон / WhatsApp (0555...)">
    <input id="hi-fio" class="inp" style="width:100%;margin-bottom:6px" placeholder="ФИО (если известно)">
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px">
      <select id="hi-role" class="inp"><option>Менеджер (ОП)</option><option>Касса</option><option>Склад</option><option>Логист</option><option>Сервис</option><option>Управляющий</option><option>СММ / Маркетолог (только Табель)</option></select>
      <select id="hi-br" class="inp"><option>Бишкек — Магазин №1</option><option>Бишкек — Склад №1</option><option>Ош — Склад №2</option><option>Все</option></select>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px">
      <input id="hi-sal" class="inp" type="number" value="0" placeholder="Оклад (сом)">
      <input id="hi-rate" class="inp" type="number" value="4" placeholder="Ставка %">
    </div>
    <button class="btn btn-primary" style="width:100%;margin-bottom:10px" onclick="createHireInviteUi()">🔗 Сгенерировать ссылку</button>
    <div id="hi-share-box"></div>
    <div id="hi-list-box" style="margin-top:10px;font-size:12px;color:var(--muted)">⏳ Загрузка отправленных анкет...</div>
  `);
  loadHireInvitesListUi();
}

async function createHireInviteUi() {
  const r = await rpc('createHireInviteV57', STATE.uid, {
    phone: document.getElementById('hi-ph').value.trim(),
    fio: document.getElementById('hi-fio').value.trim(),
    rolePreset: document.getElementById('hi-role').value,
    branch: document.getElementById('hi-br').value,
    salary: Number(document.getElementById('hi-sal').value) || 0,
    ratePct: Number(document.getElementById('hi-rate').value) || 0
  });
  if (!r || !r.ok) { alert((r && r.message) || 'Ошибка'); return; }
  const box = document.getElementById('hi-share-box');
  if (box) {
    box.innerHTML = `<div class="card" style="background:#ECFDF5;border-color:#6EE7B7">
      <div style="font-weight:800;margin-bottom:4px">✅ Ссылка готова (${esc(r.code)})</div>
      <input class="inp" readonly value="${esc(r.deepLink)}" style="width:100%;margin-bottom:8px;font-size:12px">
      <div style="display:flex;flex-wrap:wrap;gap:6px">
        <a class="btn btn-green" href="${esc(r.waUrl)}" target="_blank" style="text-decoration:none">WA WhatsApp</a>
        <a class="btn btn-primary" href="${esc(r.tgUrl)}" target="_blank" style="text-decoration:none">TG Telegram</a>
        <a class="btn" href="${esc(r.smsUrl)}" style="text-decoration:none">SMS</a>
        <button class="btn" onclick="copyText('${esc(r.inviteText).replace(/'/g,"\\'")}', this)">📋 Копировать текст</button>
      </div>
    </div>`;
  }
  loadHireInvitesListUi();
}

async function loadHireInvitesListUi() {
  const box = document.getElementById('hi-list-box');
  if (!box) return;
  const r = await rpc('getHireInvitesListV57', STATE.uid);
  if (!r || !r.ok) { box.innerHTML = ''; return; }
  const list = r.invites || [];
  window._hireInvitesCache = { list, canApprove: Boolean(r.canApprove) };
  const stMap = { PENDING: '⏳ Ждёт перехода', CAPTURED: '📲 TG ID захвачен', HIRED: '✅ В штате', REJECTED: '❌ Отклонено' };
  box.innerHTML = list.length ? `<div class="card"><b>Отправленные анкеты (${list.length}) — нажмите на строку для карточки</b>
    ${list.slice(0, 15).map(inv => `<div onclick="openHireInviteDocCardErp('${esc(inv.code)}')" style="cursor:pointer;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;padding:7px 4px;border-bottom:1px solid #F1F5F9">
      <div><b>${esc(inv.fio || inv.tgFullName || inv.phone)}</b> • ${esc(inv.phone)} • <span style="font-size:11px">${stMap[inv.status] || esc(inv.status)}</span>
        <div style="font-size:11px;color:var(--muted)">${esc(inv.rolePreset)} • ${esc(inv.branch)}${inv.telegramId ? ` • TG: <b>${esc(inv.telegramId)}</b>` : ''}</div>
      </div>
      ${(r.canApprove && inv.status === 'CAPTURED') ? `<div style="display:flex;gap:4px" onclick="event.stopPropagation()">
        <button class="btn btn-green" style="padding:3px 8px;font-size:11px" onclick="respondHireInviteUi('${esc(inv.code)}','approve')">✅ Принять в штат</button>
        <button class="btn btn-danger" style="padding:3px 8px;font-size:11px" onclick="respondHireInviteUi('${esc(inv.code)}','reject')">❌</button>
      </div>` : ''}
    </div>`).join('')}
  </div>` : '<div style="font-size:11.5px;color:var(--muted)">Приглашений пока нет.</div>';
}

function openHireInviteDocCardErp(code) {
  const cache = window._hireInvitesCache || { list: [], canApprove: false };
  const inv = (cache.list || []).find(x => String(x.code) === String(code));
  if (!inv) return;
  const stMap = { PENDING: '⏳ Ждёт перехода', CAPTURED: '📲 TG ID захвачен', HIRED: '✅ Принят в штат', REJECTED: '❌ Отклонено' };
  const canDecide = Boolean(cache.canApprove && inv.status === 'CAPTURED');
  const extraButtons = [];
  if (canDecide) {
    extraButtons.push({ label: '✅ Принять в штат', cls: 'btn-green', onClick: `respondHireInviteUi('${esc(inv.code)}','approve')` });
    extraButtons.push({ label: '❌ Отклонить', cls: 'btn-danger', onClick: `respondHireInviteUi('${esc(inv.code)}','reject')` });
  }
  const mainHtml = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:12.5px">
      <div class="card" style="margin:0;padding:10px"><div style="font-size:11px;color:#64748B">ФИО кандидата</div><b>${esc(inv.fio || inv.tgFullName || '—')}</b></div>
      <div class="card" style="margin:0;padding:10px"><div style="font-size:11px;color:#64748B">Телефон</div><b>${esc(inv.phone || '—')}</b></div>
      <div class="card" style="margin:0;padding:10px"><div style="font-size:11px;color:#64748B">Должность / Роль</div><b>${esc(inv.rolePreset || '—')}</b></div>
      <div class="card" style="margin:0;padding:10px"><div style="font-size:11px;color:#64748B">Филиал / Точка</div><b>${esc(inv.branch || '—')}</b></div>
      <div class="card" style="margin:0;padding:10px"><div style="font-size:11px;color:#64748B">Telegram ID</div><b>${esc(inv.telegramId || 'Ещё не перешёл по ссылке')}</b></div>
      <div class="card" style="margin:0;padding:10px"><div style="font-size:11px;color:#64748B">Код приглашения</div><b>${esc(inv.code)}</b></div>
    </div>
  `;
  const linkedHtml = `<div class="ms-tree-nodes" style="display:flex;flex-wrap:wrap;gap:10px;padding:6px 0">
    <div class="ms-node clickable" onclick="closeDrawer();goSec('tabel')"><div class="ms-node-body"><div class="ms-node-type">⏰ Табель учёта времени</div><div class="ms-node-id">${esc(inv.branch || 'Табель')}</div><div class="ms-node-meta">Открыть табель подразделения</div></div><div class="ms-node-bar ms-bar-blue">Табель</div></div>
    <div class="ms-node clickable" onclick="closeDrawer();goSec('salary')"><div class="ms-node-body"><div class="ms-node-type">💵 Ведомость ЗП</div><div class="ms-node-id">${esc(inv.fio || 'Сотрудник')}</div><div class="ms-node-meta">Открыть расчёт ЗП</div></div><div class="ms-node-bar ms-bar-green">Зарплата</div></div>
  </div>`;

  openDrawer(renderUnifiedDocShellErp({
    prefix: 'hi',
    title: `Анкета найма № ${inv.code}`,
    subtitleHtml: `<b>${esc(inv.fio || inv.tgFullName || inv.phone)}</b> • ${stMap[inv.status] || esc(inv.status)}`,
    metrics: [
      { label: 'Статус', value: stMap[inv.status] || esc(inv.status), color: inv.status === 'HIRED' ? 'var(--green)' : (inv.status === 'REJECTED' ? 'var(--red)' : 'var(--ms-topbar)') },
      { label: 'Роль', value: esc(inv.rolePreset || '—') }
    ],
    extraButtons: extraButtons,
    printLabel: '🖨 Печать анкеты',
    printOnClick: `printHtmlDocumentErp('Анкета найма ${esc(inv.code)}','<h1>Анкета найма № ${esc(inv.code)}</h1><table><tr><th>ФИО</th><td><b>${esc(inv.fio || inv.tgFullName || '—')}</b></td></tr><tr><th>Телефон</th><td>${esc(inv.phone || '—')}</td></tr><tr><th>Должность</th><td>${esc(inv.rolePreset || '—')}</td></tr><tr><th>Филиал</th><td>${esc(inv.branch || '—')}</td></tr><tr><th>Telegram ID</th><td>${esc(inv.telegramId || '—')}</td></tr><tr><th>Статус</th><td><b>${esc(stMap[inv.status] || inv.status)}</b></td></tr></table><div class="signs"><div class="sign">Руководитель: ___________________</div><div class="sign">Сотрудник: ___________________</div></div>')`,
    copyOnClick: `copyTextErp('Анкета найма ${esc(inv.code)}: ${esc(inv.fio || inv.phone)} (${esc(inv.rolePreset)}, ${esc(inv.branch)}) — ${esc(stMap[inv.status] || inv.status)}', 'Данные анкеты скопированы')`,
    mainHtml: mainHtml,
    linkedCount: 2,
    linkedHtml: linkedHtml,
    chatRefType: 'hire',
    chatRefId: inv.code,
    chatTitle: `Анкета найма: ${inv.fio || inv.phone}`
  }));
}

async function respondHireInviteUi(code, action) {
  if (action === 'reject' && !window.confirm('Вы уверены, что хотите отклонить анкету кандидата ' + code + '?')) return;
  const r = await rpc('respondHireInviteV57', STATE.uid, code, action);
  alert((r && r.message) || 'Готово');
  if (r && r.ok) { loadHireInvitesListUi(); if (typeof refreshErpNotifications === 'function') refreshErpNotifications(); refreshCurrentPage(); }
}

// 2. ЗАРАБОТНАЯ ПЛАТА (ВЕДОМОСТЬ + МИНИ-ОТЧЁТ + «ВСЕ МОИ ПРОДАЖИ ЗА МЕСЯЦ»)
async function renderSalary(main, fio='') {
  main = resolveSecPane(main, 'salary');
  const r = await rpc('getPayrollFullReportV53', STATE.uid, '', fio);
  if (!r || !r.ok) { main.innerHTML = `<div class="card">${esc((r&&r.message)||'Ошибка')}</div>`; return; }
  window._lastPayroll = r;
  const s = r.summary || {};
  const mr = r.salesMiniReport || {};
  const flt = STATE.salaryFilter || 'active';
  const activeCount = (r.orders || []).filter(o => o.bucket !== 'cancel').length;
  const sel = (r.selectableEmployees||[]).length>1 ? `<select class="inp" onchange="renderSalary(document.getElementById('main-content'),this.value)">${r.selectableEmployees.map(f=>`<option${f===s.fio?' selected':''}>${esc(f)}</option>`).join('')}</select>` : '';

  const tableHtml = (r.payrollTable && r.payrollTable.length > 1) ? `
    <div class="card"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px">
      <h3>📊 Ведомость ЗП за ${esc(r.month)} (${r.payrollTable.length} сотр.)</h3>
      <button class="btn" onclick="exportCsv('vedomost_zp_${esc(r.month)}.csv',['ФИО','Роль','Режим','Оклад','Ставка','Оплач. продажи','Комиссия','Бонус','Штрафы','Начислено','Удержано','К выплате'],window._lastPayroll.payrollTable.map(x=>[x.fio,x.role,x.zpMode,x.salary,x.ratePct,x.paidSales,x.commission,x.bonus,x.fines,x.accrued,x.withheld,x.toPayTotal]))">⬇️ CSV для 1С</button>
    </div>
    <div class="table-wrap" data-fixed-height="1" style="max-height:30vh"><table><thead><tr><th>ФИО</th><th>Роль</th><th>Оклад</th><th>Ставка</th><th>Продажи (опл.)</th><th>Начислено</th><th>Удержано</th><th>Долг до 01.12</th><th>К выплате</th><th>Действия</th></tr></thead><tbody>
      ${r.payrollTable.map(x => `<tr style="${x.fio===s.fio?'background:#E4F1FA':''};cursor:pointer" onclick="renderSalary(document.getElementById('main-content'),'${esc(x.fio).replace(/'/g,"\\'")}')">
        <td><b>${esc(x.fio)}</b></td><td>${esc(x.role)}</td><td>${fmt(x.salary)}</td><td>${(x.ratePct*100).toFixed(0)}%</td><td>${fmt(x.paidSales)}</td>
        <td style="color:var(--green);font-weight:700">${fmt(x.accrued)}</td><td style="color:var(--red)">${fmt(x.withheld)}</td><td>${fmt(x.preDecDebt)}</td>
        <td style="font-weight:900;color:var(--blue)">${fmt(x.toPayTotal)}</td>
        <td><button class="cbtn" onclick="event.stopPropagation();openCashInputDrawer('Расход',{article:'ЗП и Аванс',counterparty:'${esc(x.fio).replace(/'/g,"\\'")}',amount:${Math.max(0,Math.round(x.toPayTotal||0))}})">💸 Выдать</button></td></tr>`).join('')}
    </tbody></table></div></div>` : '';

  const canBonusFine = Boolean(STATE.perms && (STATE.perms.isAdmin || STATE.perms.isAccountant));
  patchHtmlIfChanged(main, `
    <div class="toolbar"><h2 style="font-size:18px;margin-right:6px">💵 Зарплата (Ведомость) — ${esc(r.month)}</h2>${sel}${canBonusFine ? `<button class="btn btn-primary" onclick="openPayrollBonusFineDrawer('${esc(s.fio || '').replace(/'/g,"\\'")}')">➕ Бонус / Штраф</button>` : ''}</div>
    ${tableHtml}
    <div class="kpi-grid">
      <div class="kpi"><div class="lbl">Начислено (${esc(s.fio)})</div><div class="val" style="color:var(--green)">${fmt(s.accrued)} сом</div><div style="font-size:11px;color:var(--muted)">Оклад: ${fmt(s.salary)} • %: ${fmt(s.commission)} • Бонус: ${fmt(s.bonus)}</div></div>
      <div class="kpi"><div class="lbl">К выплате (всего)</div><div class="val" style="color:var(--blue)">${fmt(s.toPayTotal)} сом</div><div style="font-size:11px;color:var(--muted)">Долг до 01.12: ${fmt(s.preDecDebt)}</div></div>
      <div class="kpi"><div class="lbl">В зачёт ЗП (оплачено)</div><div class="val">${fmt(s.paidSales)} сом</div><div style="font-size:11px;color:var(--muted)">Ставка: <b>${(s.ratePct*100).toFixed(0)}%</b> (${esc(s.zpMode||'')})</div></div>
      <div class="kpi"><div class="lbl">Удержано (Аванс + Штрафы)</div><div class="val" style="color:var(--red)">${fmt(s.withheld)} сом</div><div style="font-size:11px;color:var(--muted)">Штрафы: ${fmt(s.fines)} • Отчётов ОП: ${s.opDays||0}</div></div>
    </div>
    <div class="alert-bar" style="background:#EFF6FF;border-color:#93C5FD;font-size:11.5px">
      <b>📈 Мини-отчёт по продажам (${esc(s.fio)}):</b>
      Заказов: <b>${mr.totalOrdersCount} шт.</b> (${fmt(mr.totalOrdersSum)} с) •
      В ЗП: <b>${mr.paidInPayrollCount} шт.</b> (${fmt(mr.paidInPayrollSum)} с × <b>${((mr.ratePct||0)*100).toFixed(0)}%</b> = <b style="color:var(--green)">${fmt(mr.accruedCommission)} с</b>) •
      Ждут: <b>${mr.awaitingCount} шт.</b> (${fmt(mr.awaitingSum)} с) •
      Отмены: <b>${mr.cancelledCount} шт.</b> •
      <span style="color:#475569">Сверка: Δ <b>${fmt(mr.exactMatchDiff)} с</b> ${Math.abs(mr.exactMatchDiff)<=5?'✅':''}</span>
    </div>
    <div class="card">
      <div class="toolbar" style="margin-bottom:5px">
        <h3 style="margin:0 6px 0 0">📋 Все мои продажи за ${esc(r.month)} (${activeCount} шт.)</h3>
        <button class="chip ${flt==='active'?'active':''}" data-sflt="active" onclick="applySalaryOrdersFilterLocal('active')">Действующие (${activeCount})</button>
        <button class="chip ${flt==='paid'?'active':''}" data-sflt="paid" onclick="applySalaryOrdersFilterLocal('paid')">Оплачены / в ЗП (${mr.paidInPayrollCount})</button>
        <button class="chip ${flt==='debt'?'active':''}" data-sflt="debt" onclick="applySalaryOrdersFilterLocal('debt')">В долгу (${mr.awaitingCount})</button>
        <button class="chip ${flt==='cancel'?'active':''}" data-sflt="cancel" onclick="applySalaryOrdersFilterLocal('cancel')">Отмена (${mr.cancelledCount})</button>
      </div>
      <div id="sal-orders-wrap"></div>
    </div>
    ${(r.prevMonthReceipts||[]).length ? `<div class="alert-bar"><b>Поступления в этом месяце по заказам прошлых месяцев (${r.prevMonthReceipts.length}):</b> ${r.prevMonthReceipts.map(x=>`${esc(x.date)} — <b>${esc(x.orderId)}</b>: +${fmt(x.amount)} с (${esc(x.wallet)})`).join(' • ')}</div>` : ''}
    <div class="grid-2">
      <div class="card"><b>Личные авансы / удержания (${(r.advances||[]).length})</b><div style="max-height:160px;overflow-y:auto;margin-top:4px">${(r.advances||[]).map(a=>`<div style="font-size:11.5px;padding:2px 0;border-bottom:1px solid #F1F5F9">${esc(a.date)} — <b>${fmt(a.amount)} с</b> (${esc(a.article)}) ${esc(a.comment)}</div>`).join('') || 'Нет записей'}</div></div>
      <div class="card"><b>Штрафы табеля (${(r.tabelFines||[]).length})</b><div style="max-height:160px;overflow-y:auto;margin-top:4px">${(r.tabelFines||[]).map(f=>`<div style="font-size:11.5px;padding:2px 0;border-bottom:1px solid #F1F5F9">${esc(f.date)} ${esc(f.time)} — <b style="color:var(--red)">${fmt(f.fine)} с</b> (${esc(f.status)})</div>`).join('') || 'Штрафов нет ✅'}</div></div>
    </div>`);
  applySalaryOrdersFilterLocal(flt);
}

function applySalaryOrdersFilterLocal(flt) {
  STATE.salaryFilter = flt || 'active';
  document.querySelectorAll('[data-sflt]').forEach(el => el.classList.toggle('active', el.dataset.sflt === STATE.salaryFilter));
  const wrap = document.getElementById('sal-orders-wrap');
  const r = window._lastPayroll;
  if (!wrap || !r) return;
  const filteredOrders = (r.orders || []).filter(o => STATE.salaryFilter === 'active' ? (o.bucket !== 'cancel') : (STATE.salaryFilter === 'all' ? true : o.bucket === STATE.salaryFilter));
  wrap.innerHTML = `<div class="table-wrap" data-fixed-height="1" style="max-height:38vh"><table><thead><tr><th>№ заказа</th><th>Дата</th><th>Клиент</th><th>Товар</th><th>Сумма</th><th>Поступило</th><th>Комиссия (сом)</th><th>Статус</th></tr></thead><tbody>
    ${filteredOrders.map(o => `<tr style="cursor:pointer" onclick="openOrderDrawer('${esc(o.id)}')">
      <td><b>${esc(o.id)}</b></td><td>${esc(o.date)}</td><td>${esc(o.client)}</td><td style="max-width:220px">${esc(o.product)}</td>
      <td>${fmt(o.sum)}</td><td style="color:${o.paid>0?'var(--green)':'var(--muted)'};font-weight:700">${fmt(o.paid)}</td>
      <td style="font-weight:800;color:${o.commissionSom>0?'var(--blue)':'var(--muted)'}">${fmt(o.commissionSom)}</td><td>${statusPill(o.status)}</td></tr>`).join('') || '<tr><td colspan="8" style="text-align:center;color:var(--muted);padding:14px">Заказов нет</td></tr>'}
  </tbody></table></div>`;
}

// 3. ЕДИНЫЙ ЭКРАН СВЕРКИ МОЙСКЛАД ↔ НАША СИСТЕМА
async function renderMsReconcile(main) {
  main = resolveSecPane(main, 'ms_reconcile');
  const r = await rpc('getMoySkladReconciliationV53', STATE.uid);
  if (!r || !r.ok) { main.innerHTML = `<div class="card">${esc((r&&r.message)||'Ошибка')}</div>`; return; }
  window._zeroCostRows = (r.zeroCostSales || []).map(x => [x.product, x.qty, x.revenue, x.lines]);
  const a = r.anomalies || {};
  patchHtmlIfChanged(main, `
    <div class="toolbar"><h2 style="font-size:18px">🔄 Сверка МойСклад ↔ Наша система</h2>
      <button class="btn btn-primary" onclick="rpc('syncAndVerifyMoySkladFull',STATE.uid,'',{dryRun:false}).then(x=>{alert(x.message||'Синхронизация завершена');refreshCurrentPage();})">🔄 Синхронизировать МС сейчас</button>
    </div>
    <div class="stat-strip">
      <div class="stat-pill"><span class="lbl">Посл. синхр. МС:</span><span class="val">${esc(r.lastSyncAt || 'крон 5 мин')}</span></div>
      <div class="stat-pill"><span class="lbl">Аномалии (USD/перепл./дубли):</span><span class="val" style="color:${((a.usdAnomalies||[]).length+(a.overpaidOrders||[]).length)>0?'var(--red)':'var(--green)'}">${(a.usdAnomalies||[]).length} / ${(a.overpaidOrders||[]).length} / ${(a.duplicateZkMsPairs||[]).length}</span></div>
      <div class="stat-pill"><span class="lbl">Минусы / Неликвид 90 дн.:</span><span class="val">${r.minusCount} / ${r.illiquidCount}</span></div>
      <div class="stat-pill"><span class="lbl">Без цены закупа (${esc(r.month)}):</span><span class="val" style="color:var(--orange)">${fmt(r.zeroCostTotalRev)} с</span><span class="lbl">(${r.zeroCostCount} поз.)</span></div>
    </div>
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px">
        <h3>⚠️ ТОП товаров ${esc(r.month)} БЕЗ себестоимости (для точного ОПиУ)</h3>
        <button class="btn" onclick="exportCsv('zero_cost_sales.csv',['Товар','Кол-во','Выручка сом','Строк'],window._zeroCostRows)">⬇️ CSV</button>
      </div>
      <div class="table-wrap"><table><thead><tr><th>Товар</th><th>Кол-во</th><th>Выручка (сом)</th><th>Строк заказов</th><th>Цена закупа</th></tr></thead><tbody>
        ${(r.zeroCostSales||[]).map(x=>`<tr class="clickable-row" onclick="openEditSkuDrawer('${esc(x.product).replace(/'/g,"\\'")}')"><td><b>${esc(x.product)}</b></td><td>${x.qty}</td><td><b>${fmt(x.revenue)}</b></td><td>${x.lines}</td><td><button class="cbtn" onclick="event.stopPropagation();openEditSkuDrawer('${esc(x.product).replace(/'/g,"\\'")}')">✏️ Вписать цену</button></td></tr>`).join('') || '<tr><td colspan="5">Все позиции имеют себестоимость ✅</td></tr>'}
      </tbody></table></div>
    </div>`);
}

function openPayrollBonusFineDrawer(defaultFio) {
  const emps = (window._lastPayroll && window._lastPayroll.selectableEmployees) || [];
  openDrawer(`
    <h2 style="margin-bottom:6px">➕ Начислить бонус или удержать штраф</h2>
    <div style="font-size:12px;color:var(--muted);margin-bottom:10px">Проводится через Кассу (статья «Бонус / Мотивация» или «Штраф / Недостача») и автоматически отражается в Ведомости ЗП и всех 4 таблицах.</div>
    <label style="display:block;font-size:12px;font-weight:700;margin-bottom:6px">Сотрудник *
      <select id="pbf-emp" class="inp" style="width:100%;margin-top:2px">${emps.map(f => `<option value="${esc(f)}"${f === defaultFio ? ' selected' : ''}>${esc(f)}</option>`).join('')}</select>
    </label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px">
      <label style="font-size:12px;font-weight:700">Тип операции *
        <select id="pbf-art" class="inp" style="width:100%;margin-top:2px">
          <option value="Бонус / Мотивация">🏆 Бонус / Премия (+ к ЗП)</option>
          <option value="Штраф / Недостача">⚠️ Штраф / Удержание (− из ЗП)</option>
        </select>
      </label>
      <label style="font-size:12px;font-weight:700">Сумма (сом) *<input id="pbf-amt" class="inp" type="number" min="1" style="width:100%;margin-top:2px" placeholder="0"></label>
    </div>
    <label style="display:block;font-size:12px;font-weight:700;margin-bottom:6px">Кошелёк
      <select id="pbf-wal" class="inp" style="width:100%;margin-top:2px"><option>Наличка Бишкек</option><option>МБанк Эрбол</option><option>МБанк Нур</option><option>Наличка Ош</option><option>Наличка Магазин №1</option></select>
    </label>
    <label style="display:block;font-size:12px;font-weight:700;margin-bottom:10px">Причина / Комментарий *<input id="pbf-cmt" class="inp" style="width:100%;margin-top:2px" placeholder="За выполнение плана / за недостачу..."></label>
    <button class="btn btn-green" style="width:100%" onclick="submitPayrollBonusFineUi()">✅ Провести</button>
  `);
}

async function submitPayrollBonusFineUi() {
  const emp = document.getElementById('pbf-emp').value;
  const art = document.getElementById('pbf-art').value;
  const amt = Math.round(Number(document.getElementById('pbf-amt').value) || 0);
  const wal = document.getElementById('pbf-wal').value;
  const cmt = document.getElementById('pbf-cmt').value.trim();
  if (!emp || !(amt > 0) || !cmt) { alert('Выберите сотрудника, сумму больше 0 и укажите причину.'); return; }
  const r = await rpc('saveCashOperation', STATE.uid, {
    type: 'Расход',
    wallet: wal,
    article: art,
    counterparty: emp,
    amount: amt,
    comment: cmt,
    branch: (STATE.user && STATE.user.branch) || 'Бишкек — Магазин №1'
  });
  alert((r && r.message) || 'Готово');
  if (r && r.ok) { closeDrawer(); refreshCurrentPage(); }
}

// 4. АДМИНИСТРИРОВАНИЕ И АУДИТ
async function renderAudit(main) {
  main = resolveSecPane(main, 'audit');
  const [r, ros] = await Promise.all([
    rpc('getErpRegistryData', STATE.uid, 'audit', { limit: 60 }),
    rpc('getRolesRosterV53', STATE.uid).catch(() => ({ ok: false, employees: [] }))
  ]);
  const isSupAdm = Boolean(STATE.perms && STATE.perms.isSuperAdmin);
  const isAcc = Boolean(STATE.perms && STATE.perms.isAccountant);
  window._rolesRosterV67 = (ros && ros.employees) || [];
  patchHtmlIfChanged(main, `<div class="toolbar"><h2 style="font-size:18px">⚙️ Настройки и проверки</h2>
    <button class="btn btn-primary" onclick="runAudit4BooksUi()">🔍 Проверить 4 таблицы</button>
    ${(isSupAdm || isAcc) ? `<button class="btn btn-primary" onclick="openDictManagerDrawer()">📚 Справочники</button><button class="btn" onclick="openMonthCloseDrawer()">🔒 Закрытие месяца</button>` : ''}
    ${isSupAdm ? `<button class="btn" onclick="diagnoseLoginPromptUi()">🩺 Проверка входа по коду</button>
    <button class="btn" onclick="openHireEmployeeDrawer()">➕ Принять сотрудника</button>
    <span class="btn-badge-wrap"><button class="btn btn-primary" onclick="openSendHireInviteDrawer()">📩 Отправить анкету</button><span class="btn-corner-badge hire-invite-badge${((STATE.notifData&&STATE.notifData.counts&&STATE.notifData.counts.hire)||0)>0?'':' hidden'}">${(STATE.notifData&&STATE.notifData.counts&&STATE.notifData.counts.hire)||0}</span></span>
    <button class="btn" onclick="rpc('broadcastPhoneRequest',STATE.uid,{onlyMissing:true}).then(x=>alert('Отправлено: '+x.sent+'/'+x.total))">📱 Запросить телефоны в TG</button>
    <button class="btn" onclick="rpc('sendTabel10amSummary',STATE.uid,{dryRun:true}).then(x=>alert('Получателей: '+(x.recipients||[]).length))">⏰ Тест сводки 10:00</button>` : '<span class="badge" style="background:#FEF9C3">Режим просмотра</span>'}
  </div>
  ${ros && ros.ok ? `<div class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
      <h3>👥 Штат и роли (${ros.employees.length})${isSupAdm ? ' <span style="font-size:11px;font-weight:500;color:var(--muted)">— нажмите на сотрудника, чтобы выдать/снять роль или уволить</span>' : ''}</h3>
      ${(ros.missingTgIds||[]).length ? `<span class="badge" style="background:#FEE2E2;color:#991B1B">Без Telegram ID: ${ros.missingTgIds.map(x=>esc(x.fio)).join(', ')}</span>` : ''}
    </div>
    <div class="table-wrap" data-fixed-height="1" style="max-height:38vh"><table><thead><tr><th>ФИО</th><th>Роль</th><th>Точка</th><th>Статус</th><th>Telegram ID</th><th>Телефон</th><th>Снабж.</th>${isSupAdm?'<th>Управление</th>':''}</tr></thead><tbody>
      ${ros.employees.map((e, idx)=>{
        const isFired = !/^актив/i.test(String(e.status||''));
        const rowStyle = isFired ? 'opacity:.55;background:#F8FAFC' : (!e.hasTgId ? 'background:#FEF2F2' : '');
        return `<tr${isSupAdm ? ` class="clickable-row" onclick="openEditEmployeeRoleDrawer(${idx})"` : ''} style="${rowStyle}"><td><b>${esc(e.fio)}</b></td><td>${esc(e.role)}</td><td>${esc(e.branch)}</td><td><span class="st-pill ${isFired?'st-red':'st-paid'}">${esc(e.status)}</span></td><td>${e.hasTgId?esc(e.telegramId):'<b style="color:#DC2626">Не указан</b>'}</td><td>${esc(e.phone)}</td><td>${e.isSupplier?('Да ('+esc(e.supplierRegions)+')'):'—'}</td>${isSupAdm?`<td><button class="cbtn" onclick="event.stopPropagation();openEditEmployeeRoleDrawer(${idx})">✏️ Роль / доступ</button></td>`:''}</tr>`;
      }).join('')}
    </tbody></table></div>
  </div>` : ''}
  ${r.ok ? `
  <details class="card" open><summary style="cursor:pointer;font-weight:800;font-size:13px">Журнал событий системы (последние 60)</summary>
    <div class="table-wrap" data-fixed-height="1" style="max-height:38vh;margin-top:6px"><table><thead><tr><th>Время</th><th>Событие</th><th>Объект</th><th>Было → Стало</th><th>Автор</th></tr></thead><tbody>
    ${(r.eventLog||[]).map((row, i)=>{
      const mod = ruJournalModule(row[2]);
      const ev = ruJournalEvent(row[4]);
      const obj = ruDocIdLabel(row[3]);
      const diffTxt = [row[5], row[6]].filter(Boolean).join(' → ');
      return `<tr class="clickable-row" onclick="openAuditRawEventDrawer(${i})">
        <td style="white-space:nowrap;font-size:11px">${esc(row[1])}</td>
        <td style="white-space:nowrap"><span class="st-pill st-ship">${esc(mod)}</span> <span style="font-size:11px;font-weight:700">${esc(ev)}</span></td>
        <td style="max-width:170px">${clampCellHtml(obj, 1)}</td>
        <td style="max-width:300px;font-size:11px">${clampCellHtml(diffTxt, 2)}</td>
        <td style="white-space:nowrap;font-size:11px">${esc(row[7])}</td>
      </tr>`;
    }).join('')}</tbody></table></div>
  </details>
  <details class="card"><summary style="cursor:pointer;font-weight:800;font-size:13px">Журнал ручных правок таблиц (Журнал_Аудит, ${(r.auditLog||[]).length})</summary>
    <div class="table-wrap" data-fixed-height="1" style="max-height:34vh;margin-top:6px"><table><thead><tr><th>Время</th><th>Лист</th><th>Ячейка</th><th>Стр.</th><th>Объект</th><th>Кол.</th><th>Было</th><th>Стало</th><th>Кто</th><th>Тип</th></tr></thead><tbody>
    ${(r.auditLog||[]).map(row=>`<tr>${row.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  </details>` : `<div class="card">${esc(r.message || 'Журнал доступен руководству')}</div>`}`);
  window._auditRawEventsV56 = (r && r.eventLog) || [];
}

function openAuditRawEventDrawer(idx) {
  const row = (window._auditRawEventsV56 || [])[idx];
  if (!row) return;
  openDrawer(`
    <h2 style="margin-bottom:10px">${esc(ruJournalModule(row[2]))} · ${esc(ruJournalEvent(row[4]))}</h2>
    <div class="card" style="font-size:12.5px;line-height:1.55">
      <div><b>ID:</b> ${esc(row[0] || '—')}</div>
      <div><b>Время:</b> ${esc(row[1] || '—')}</div>
      <div><b>Объект:</b> ${esc(ruDocIdLabel(row[3] || '—'))}</div>
      <div><b>Автор:</b> ${esc(row[7] || '—')}</div>
    </div>
    <div class="card"><b>Изменения:</b><div style="margin-top:6px;font-size:12px">${formatJournalDiffHtml(row[5], row[6])}</div></div>
    ${row[8] ? `<div class="card"><b>Комментарий:</b><div style="margin-top:4px;white-space:pre-wrap">${esc(row[8])}</div></div>` : ''}
  `);
}

async function runAudit4BooksUi() {
  const [fRes, cRes] = await Promise.all([rpc('runFormulaAudit', STATE.uid), rpc('auditCrossBookConsistency', STATE.uid)]);
  alert(`Формулы (4 книги): ошибок = ${fRes.totalErrors ?? '?'}\nСверка показателей: проверено ${cRes.checkedMetrics ?? '?'}, расхождений = ${cRes.mismatchCount ?? '?'}`);
}

// 5. ЭКРАН «⚠️ ТРЕБУЮТ РАЗБОРА» (УСИЛЕННЫЙ КОНТРОЛЬ АНОМАЛИЙ v5.5, 0-МС ФИЛЬТРЫ)
async function renderAnomaliesReview(main, forceReload = false) {
  main = resolveSecPane(main, 'anomalies');
  if (forceReload || !window._anomaliesCacheV55) {
    const r = await rpc('getAnomaliesReviewV55', STATE.uid);
    if (!r || !r.ok) { main.innerHTML = `<div class="card">${esc((r && r.message) || 'Нет доступа')}</div>`; return; }
    window._anomaliesCacheV55 = r;
  }
  const r = window._anomaliesCacheV55;
  const c = r.counts || {};
  const allPool = (r.items || []).concat(r.resolvedItems || []);
  const cats = [...new Set(allPool.map(x => x.category))].sort((a, b) => a.localeCompare(b, 'ru'));
  const curCat = STATE.anomaliesCat || 'ALL';
  const curSev = STATE.anomaliesSev || 'ALL';
  const curQ = STATE.anomaliesQ || '';
  const showRes = Boolean(STATE.anomaliesShowResolved);

  if (!document.getElementById('ano-wrap')) {
    main.innerHTML = `
      <div class="toolbar">
        <h2>⚠️ Пульт решений — Требуют разбора</h2>
        <span style="font-size:11px;color:var(--muted)">Срез: ${esc(r.generatedAt || '')}</span>
        <button class="btn" onclick="renderAnomaliesReview(document.querySelector('#reports-tab-body .rep-sub-pane[data-rep-pane=\"anomalies\"]') || getSecPane('anomalies'), true)">↻</button>
        <div class="stat-strip" style="margin:0 0 0 auto">
          <div class="stat-pill clickable${curSev==='ALL'&&!showRes?' active':''}" data-ano-sev="ALL" onclick="setAnomaliesSevQuick('ALL')"><span class="lbl">Всего:</span><span class="val">${c.total || 0}</span></div>
          <div class="stat-pill clickable${curSev==='CRIT'?' active':''}" data-ano-sev="CRIT" onclick="setAnomaliesSevQuick('CRIT')"><span class="lbl">🔴 Крит:</span><span class="val" style="color:var(--red)">${c.crit || 0}</span></div>
          <div class="stat-pill clickable${curSev==='WARN'?' active':''}" data-ano-sev="WARN" onclick="setAnomaliesSevQuick('WARN')"><span class="lbl">🟡 Внимание:</span><span class="val" style="color:var(--orange)">${c.warn || 0}</span></div>
          <div class="stat-pill clickable${showRes?' active':''}" id="ano-show-res-btn" onclick="STATE.anomaliesShowResolved=!STATE.anomaliesShowResolved;this.classList.toggle('active',STATE.anomaliesShowResolved);applyAnomaliesFilterLocal()"><span class="lbl">✅ Разобрано:</span><span class="val" style="color:var(--green)">${c.resolvedCount || 0}</span></div>
        </div>
      </div>
      <div class="toolbar">
        <input id="ano-q" class="inp" value="${esc(curQ)}" placeholder="Поиск по заказу, клиенту, сумме..." style="width:210px" oninput="STATE.anomaliesQ=this.value;applyAnomaliesFilterLocal()">
        <select id="ano-sev-sel" class="inp" onchange="STATE.anomaliesSev=this.value;syncAnomaliesStatPills();applyAnomaliesFilterLocal()">
          <option value="ALL"${curSev==='ALL'?' selected':''}>Любая важность</option>
          <option value="CRIT"${curSev==='CRIT'?' selected':''}>🔴 Критичные</option>
          <option value="WARN"${curSev==='WARN'?' selected':''}>🟡 Внимание</option>
        </select>
        <select class="inp" onchange="STATE.anomaliesCat=this.value;applyAnomaliesFilterLocal()">
          <option value="ALL"${curCat==='ALL'?' selected':''}>Все категории</option>
          ${cats.map(cat => `<option value="${esc(cat)}"${curCat===cat?' selected':''}>${esc(cat)}</option>`).join('')}
        </select>
      </div>
      <div id="ano-wrap"></div>`;
  }
  applyAnomaliesFilterLocal();
}

function syncAnomaliesStatPills() {
  const sev = STATE.anomaliesSev || 'ALL';
  document.querySelectorAll('[data-ano-sev]').forEach(el => {
    el.classList.toggle('active', el.dataset.anoSev === sev);
  });
}

function setAnomaliesSevQuick(sev) {
  STATE.anomaliesSev = sev;
  const sel = document.getElementById('ano-sev-sel');
  if (sel) sel.value = sev;
  syncAnomaliesStatPills();
  applyAnomaliesFilterLocal();
}

function applyAnomaliesFilterLocal() {
  const wrap = document.getElementById('ano-wrap');
  const r = window._anomaliesCacheV55;
  if (!wrap || !r) return;
  const q = String(STATE.anomaliesQ || '').trim().toLowerCase();
  const sev = STATE.anomaliesSev || 'ALL';
  const cat = STATE.anomaliesCat || 'ALL';
  const showRes = Boolean(STATE.anomaliesShowResolved);
  const src = showRes ? (r.items || []).concat(r.resolvedItems || []) : (r.items || []);
  const filtered = src.filter(it => {
    if (sev !== 'ALL' && it.severity !== sev) return false;
    if (cat !== 'ALL' && it.category !== cat) return false;
    if (q && (String(it.title||'') + ' ' + String(it.detail||'') + ' ' + String(it.suggestion||'') + ' ' + String(it.category||'') + ' ' + String(it.orderId||'')).toLowerCase().indexOf(q) === -1) return false;
    return true;
  });

  wrap.innerHTML = `<div class="table-wrap"><table><thead><tr><th>Уровень</th><th>Категория / Объект</th><th>Суть и рекомендация</th><th>Сумма</th><th>Дата</th><th>Решения</th></tr></thead><tbody>
    ${filtered.map(it => {
      const rowBg = it.resolved ? 'background:#F0FDF4;opacity:.88' : (it.severity==='CRIT'?'background:#FEF2F2':'');
      const badge = it.resolved
        ? '<span class="st-pill st-paid">✅ Разобрано</span>'
        : (it.severity === 'CRIT' ? '<span class="st-pill st-red">🔴 Крит</span>' : '<span class="st-pill st-prepay">🟡 Внимание</span>');
      return `<tr style="${rowBg}">
        <td>${badge}</td>
        <td><div style="font-size:11.5px;color:var(--muted)">${esc(it.category)}</div><b>${esc(it.title)}</b></td>
        <td style="max-width:360px;font-size:12px">
          <div>${esc(it.detail)}</div>
          ${it.suggestion ? `<div style="margin-top:2px;padding:2px 5px;border-radius:4px;background:#EFF6FF;color:#1E40AF;font-size:10.5px">💡 ${esc(it.suggestion)}</div>` : ''}
          ${it.resolved ? `<div style="margin-top:2px;font-size:10.5px;color:#15803D"><b>Разобрано:</b> ${esc(it.resolvedBy || '')} (${esc(it.resolvedAt || '')})${it.resolvedReason ? ' — ' + esc(it.resolvedReason) : ''}</div>` : ''}
        </td>
        <td style="white-space:nowrap;font-weight:800">${it.amount ? fmt(it.amount) : '—'}</td>
        <td style="white-space:nowrap">${esc(it.date || '')}</td>
        <td style="min-width:170px">
          <div style="display:flex;flex-wrap:wrap;gap:3px">
            ${it.cashRow ? `<button class="btn btn-primary" style="padding:2px 6px;font-size:10.5px" onclick="openCashEditDrawer(${Number(it.cashRow)})">✏️ Править Кассу</button>` : ''}
            ${(it.canPayOrder && it.orderId) ? `<button class="btn btn-green" style="padding:2px 6px;font-size:10.5px" onclick="openCashInputDrawer('Приход',{article:'Оплата заказа',counterparty:'${esc(it.orderId)}',amount:${Math.max(0,Math.round(it.debt||it.amount||0))},comment:'Оплата из Пульта решений'})">💵 Провести оплату</button>` : ''}
            ${it.orderId ? `<button class="btn" style="padding:2px 6px;font-size:10.5px" onclick="openOrderDrawer('${esc(it.orderId)}')">📦 Заказ</button>` : ''}
            ${it.canReopenDeposit ? `<button class="btn" style="padding:2px 6px;font-size:10.5px" onclick="reopenDepFromAnoUi('${esc(it.docId)}')">♻️ Вернуть ПД</button>` : ''}
            ${(it.code === 'LOGIST_COD_UNSETTLED' || it.code === 'DELIVERED_UNPAID') ? `<button class="btn" style="padding:2px 6px;font-size:10.5px" onclick="goSec('logistics')">🚚 Логистика</button>` : ''}
            ${it.canGoCash ? `<button class="btn" style="padding:2px 6px;font-size:10.5px" onclick="goSec('cash')">💵 Касса / Z</button>` : ''}
            ${it.canGoStock ? `<button class="btn" style="padding:2px 6px;font-size:10.5px" onclick="goSec('stock')">📦 Склад</button>` : ''}
            ${!it.resolved
              ? `<button class="btn" style="padding:2px 6px;font-size:10.5px;border-color:#16A34A;color:#15803D;background:#F0FDF4" onclick="resolveAnomalyUi('${esc(it.id)}','resolve')">✅ Разобрано</button>`
              : `<button class="btn" style="padding:2px 6px;font-size:10.5px" onclick="resolveAnomalyUi('${esc(it.id)}','reopen')">↩️ Вернуть</button>`}
          </div>
        </td>
      </tr>`;
    }).join('') || '<tr><td colspan="6" style="text-align:center;color:var(--green);padding:20px;font-weight:700">🟢 По выбранным фильтрам проблем нет!</td></tr>'}
  </tbody></table></div>`;
}

async function resolveAnomalyUi(anoId, action) {
  const cache = window._anomaliesCacheV55;
  if (!cache) return;
  const it = (cache.items || []).concat(cache.resolvedItems || []).find(x => x.id === anoId);
  if (!it) return;
  let reason = '';
  if (action === 'reopen') {
    if (!confirm('Вернуть «' + it.title + '» обратно в список разбора?')) return;
    reason = 'Возвращено в разбор';
  } else {
    const inp = prompt('Комментарий к решению (почему это норма / что сделано):', 'Проверено бухгалтером — норма');
    if (inp === null) return;
    reason = String(inp || '').trim() || 'Проверено — норма';
  }
  const r = await rpc('resolveAnomalyV55', STATE.uid, {
    id: it.id,
    code: it.code,
    title: it.title,
    amount: it.amount || 0,
    reason,
    action
  });
  alert((r && r.message) || 'Готово');
  if (r && r.ok) {
    invalidateErpCaches(['anomalies', 'journal']);
    renderAnomaliesReview(document.getElementById('reports-tab-body') || document.getElementById('main-content'), true);
  }
}

async function reopenDepFromAnoUi(reqIdVal) {
  if (!confirm('Вернуть отклонённую заявку ' + reqIdVal + ' в статус «Ждёт кассира»?')) return;
  const r = await rpc('reopenRejectedDepositRequest', STATE.uid, reqIdVal);
  alert((r && r.message) || 'Готово');
  if (r && r.ok) { invalidateErpCaches(['anomalies', 'journal']); renderAnomaliesReview(document.getElementById('reports-tab-body') || document.getElementById('main-content'), true); }
}

// --- 📜 ОБЩИЙ ЖУРНАЛ (АУДИТ + ЛЕНТА ВСЕХ ОПЕРАЦИЙ) ---
async function renderUnifiedJournal(main, forceReload=false) {
  main = resolveSecPane(main, 'journal');
  const days = Number(STATE.journalDays) || 7;
  if (forceReload || !window._journalCacheV55 || (Number(window._journalCacheV55.days) || 0) < days) {
    const r = await rpc('getUnifiedAuditJournalV55', STATE.uid, { days, maxEvents: 400, maxFeed: 200 });
    if (!r || !r.ok) { main.innerHTML = `<div class="card">${esc((r && r.message) || 'Нет доступа')}</div>`; return; }
    window._journalCacheV55 = r;
  }
  const r = window._journalCacheV55;
  const tab = STATE.journalTab || 'audit';
  const curMod = STATE.journalMod || 'ALL';
  const curActor = STATE.journalActor || 'ALL';
  const curQ = STATE.journalQ || '';
  const allActors = [...new Set((r.events || []).map(x => x.actor).concat((r.feed || []).map(x => x.actor)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ru'));

  if (!document.getElementById('jrn-wrap')) {
    main.innerHTML = `
      <div class="toolbar" style="margin-bottom:5px">
        <h2>📜 Общий журнал</h2>
        <button class="chip ${tab==='audit'?'active':''}" data-jtab="audit" onclick="STATE.journalTab='audit';document.querySelectorAll('[data-jtab]').forEach(b=>b.classList.toggle('active',b.dataset.jtab==='audit'));applyJournalFilterLocal()">🛡️ Журнал действий (${(r.events||[]).length})</button>
        <button class="chip ${tab==='feed'?'active':''}" data-jtab="feed" onclick="STATE.journalTab='feed';document.querySelectorAll('[data-jtab]').forEach(b=>b.classList.toggle('active',b.dataset.jtab==='feed'));applyJournalFilterLocal()">⚡ Лента операций (${(r.feed||[]).length})</button>
        <span style="font-size:11px;color:var(--muted);margin-left:auto">Срез: ${esc(r.generatedAt || '')}</span>
        <button class="btn" onclick="exportJournalCsvUi()">⬇️ CSV</button>
        <button class="btn" onclick="renderUnifiedJournal(getSecPane('journal'),true)">↻</button>
      </div>
      <div class="toolbar" style="margin-bottom:5px">
        <input id="jrn-q" class="inp" value="${esc(curQ)}" placeholder="Поиск: ID, заказ, ФИО, текст..." style="width:230px" oninput="STATE.journalQ=this.value;applyJournalFilterLocal()">
        <select class="inp" onchange="STATE.journalMod=this.value;applyJournalFilterLocal()">
          <option value="ALL"${curMod==='ALL'?' selected':''}>Все модули</option>
          <option value="ORDER"${curMod==='ORDER'?' selected':''}>📦 Заказы</option>
          <option value="CASH"${curMod==='CASH'?' selected':''}>💰 Касса</option>
          <option value="STOCK"${curMod==='STOCK'?' selected':''}>🏭 Склад</option>
          <option value="LOGISTICS"${curMod==='LOGISTICS'?' selected':''}>🚚 Логистика</option>
          <option value="CRM"${curMod==='CRM'?' selected':''}>👥 CRM</option>
          <option value="ANOMALY"${curMod==='ANOMALY'?' selected':''}>⚠️ Аномалии</option>
          <option value="AUDIT"${curMod==='AUDIT'?' selected':''}>🛡️ Аудит</option>
          <option value="WEB_AUTH"${curMod==='WEB_AUTH'?' selected':''}>🔐 Входы</option>
        </select>
        <select class="inp" onchange="STATE.journalActor=this.value;applyJournalFilterLocal()">
          <option value="ALL"${curActor==='ALL'?' selected':''}>Все сотрудники</option>
          ${allActors.map(a => `<option value="${esc(a)}"${curActor===a?' selected':''}>${esc(a)}</option>`).join('')}
        </select>
        <select class="inp" onchange="STATE.journalDays=Number(this.value)||7;renderUnifiedJournal(getSecPane('journal'),true)">
          ${[1,3,7,14,30].map(d => `<option value="${d}"${days===d?' selected':''}>За ${d} дн.</option>`).join('')}
        </select>
        <span id="jrn-count" style="font-size:11.5px;color:var(--muted)"></span>
      </div>
      <div id="jrn-wrap"></div>`;
  }
  applyJournalFilterLocal();
}

function ruJournalModule(mod) {
  return (typeof ruEntityLabel === 'function') ? ruEntityLabel(mod) : String(mod || '—');
}

function ruJournalEvent(ev) {
  return (typeof ruEventLabel === 'function') ? ruEventLabel(ev) : String(ev || '—');
}

function parseLooseJsonEntries(raw) {
  const s = String(raw || '').trim();
  const keyMap = {
    branch: 'Точка',
    client: 'Клиент',
    phone: 'Телефон',
    address: 'Адрес',
    sum: 'Сумма',
    paid: 'Оплачено',
    status: 'Статус',
    hasComm: 'Комиссия',
    payType: 'Тип оплаты',
    bankFee: 'Комиссия банка',
    closeStatus: 'Закрытие',
    externalId: 'Заметка / МС',
    type: 'Тип',
    wallet: 'Кошелёк',
    article: 'Статья',
    amount: 'Сумма',
    counterparty: 'Контрагент',
    comment: 'Комментарий',
    product: 'Товар',
    qty: 'Кол-во',
    price: 'Цена',
    currency: 'Валюта'
  };
  const out = [];
  let obj = null;
  try { obj = JSON.parse(s); } catch (e) { obj = null; }
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    Object.keys(obj).forEach(k => {
      const v = obj[k];
      if (v === '' || v === null || v === undefined) return;
      out.push((keyMap[k] || k) + ': ' + String(v));
    });
    return out;
  }
  const rx = /"([a-zA-Z0-9_]+)"\s*:\s*("([^"\\]*(?:\\.[^"\\]*)*)"|-?\d+(?:\.\d+)?|true|false)/g;
  let m;
  while ((m = rx.exec(s)) !== null) {
    const k = m[1];
    const v = m[3] !== undefined ? m[3].replace(/\\"/g, '"') : m[2];
    if (v === '' || v === 'null') continue;
    out.push((keyMap[k] || k) + ': ' + v);
  }
  return out;
}

function formatJournalDiffHtml(oldVal, newVal) {
  const oldStr = String(oldVal || '').trim();
  const newStr = String(newVal || '').trim();
  if (!oldStr && !newStr) return '—';

  if (oldStr.startsWith('{')) {
    const newLines = newStr
      ? newStr.split(/\s*;\s*/).filter(Boolean).map(line => `<div>• <b>${esc(line)}</b></div>`).join('')
      : '<div style="color:var(--muted)">Изменён комментарий</div>';
    const beforeLines = parseLooseJsonEntries(oldStr);
    const detailsHtml = beforeLines.length
      ? `<details style="margin-top:4px"><summary style="cursor:pointer;font-size:10.5px;color:#64748B;font-weight:700">📄 Данные до правки</summary><div style="margin-top:3px;padding:4px 6px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:5px;font-size:11px;color:#334155">${beforeLines.map(x => `<div>${esc(x)}</div>`).join('')}</div></details>`
      : '';
    return `${newLines}${detailsHtml}`;
  }

  if (oldStr && newStr) return `${esc(oldStr)} → <b>${esc(newStr)}</b>`;
  if (newStr) return `<b>${esc(newStr)}</b>`;
  return esc(oldStr);
}

function extractCashRowFromEventObj(e) {
  if (!e || String(e.module || '').toUpperCase() !== 'CASH') return 0;
  const m = String(e.object || '').match(/ROW-(\d+)/i);
  return m ? Number(m[1]) : 0;
}

function openJournalEventDetailDrawer(idx) {
  const e = (window._lastJournalExportRows || [])[idx];
  if (!e) return;
  const canEditCash = Boolean(STATE.perms && (STATE.perms.isAdmin || STATE.perms.isAccountant));
  const cashRow = extractCashRowFromEventObj(e);
  openDrawer(`
    <h2 style="margin-bottom:10px">${esc(ruJournalModule(e.module))} · ${esc(ruJournalEvent(e.event))}</h2>
    <div class="card" style="font-size:12.5px;line-height:1.55">
      <div><b>Дата и время:</b> ${esc(e.date || '—')}</div>
      <div><b>Объект:</b> ${esc(ruDocIdLabel(e.object || '—'))}</div>
      <div><b>Автор:</b> ${esc(e.actor || '—')}${e.role ? ` (${esc(e.role)})` : ''}</div>
    </div>
    <div class="card"><b>Изменения (Было → Стало):</b><div style="margin-top:6px;font-size:12px">${formatJournalDiffHtml(e.oldVal, e.newVal)}</div></div>
    ${e.comment ? `<div class="card"><b>Комментарий:</b><div style="margin-top:4px;white-space:pre-wrap">${esc(e.comment)}</div></div>` : ''}
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      ${e.orderId ? `<button class="btn btn-primary" onclick="openOrderDrawer('${esc(e.orderId)}')">📦 Открыть заказ ${esc(e.orderId)}</button>` : ''}
      ${(canEditCash && cashRow) ? `<button class="btn btn-green" onclick="openCashEditDrawer(${cashRow})">✏️ Править строку Кассы ${cashRow}</button>` : ''}
    </div>
  `);
}

function openJournalFeedDetailDrawer(idx) {
  const f = (window._lastJournalExportRows || [])[idx];
  if (!f) return;
  const canEditCash = Boolean(STATE.perms && (STATE.perms.isAdmin || STATE.perms.isAccountant));
  openDrawer(`
    <h2 style="margin-bottom:10px">${esc(f.moduleLabel || ruJournalModule(f.module))} · ${esc(ruDocIdLabel(f.docId || '—'))}</h2>
    <div class="card" style="font-size:12.5px;line-height:1.55">
      <div><b>Дата и время:</b> ${esc(f.date || '—')}</div>
      <div><b>Автор:</b> ${esc(f.actor || '—')}</div>
      ${f.amount ? `<div><b>Сумма:</b> <b>${fmt(f.amount)} сом</b></div>` : ''}
    </div>
    <div class="card"><b>Детали операции:</b><div style="margin-top:6px;white-space:pre-wrap;font-size:12.5px">${esc(f.detail || '—')}</div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      ${f.orderId ? `<button class="btn btn-primary" onclick="openOrderDrawer('${esc(f.orderId)}')">📦 Открыть заказ ${esc(f.orderId)}</button>` : ''}
      ${(canEditCash && f.cashRow) ? `<button class="btn btn-green" onclick="openCashEditDrawer(${Number(f.cashRow)})">✏️ Править Кассу (стр. ${Number(f.cashRow)})</button>` : ''}
    </div>
  `);
}

function onJournalAuditRowClick(idx) {
  const e = (window._lastJournalExportRows || [])[idx];
  if (!e) return;
  const canEditCash = Boolean(STATE.perms && (STATE.perms.isAdmin || STATE.perms.isAccountant));
  if (e.orderId) { openOrderDrawer(e.orderId); return; }
  const cashRow = extractCashRowFromEventObj(e);
  if (canEditCash && cashRow) { openCashEditDrawer(cashRow); return; }
  openJournalEventDetailDrawer(idx);
}

function onJournalFeedRowClick(idx) {
  const f = (window._lastJournalExportRows || [])[idx];
  if (!f) return;
  const canEditCash = Boolean(STATE.perms && (STATE.perms.isAdmin || STATE.perms.isAccountant));
  if (f.orderId) { openOrderDrawer(f.orderId); return; }
  if (canEditCash && f.cashRow) { openCashEditDrawer(Number(f.cashRow)); return; }
  openJournalFeedDetailDrawer(idx);
}

function formatJournalDiffCompactText(oldVal, newVal) {
  const oldStr = String(oldVal || '').trim();
  const newStr = String(newVal || '').trim();
  if (!oldStr && !newStr) return '—';
  if (oldStr.startsWith('{')) return newStr || 'Изменён комментарий';
  if (oldStr && newStr) return oldStr + ' → ' + newStr;
  return newStr || oldStr;
}

function applyJournalFilterLocal() {
  const wrap = document.getElementById('jrn-wrap');
  const cntEl = document.getElementById('jrn-count');
  const r = window._journalCacheV55;
  if (!wrap || !r) return;
  const tab = STATE.journalTab || 'audit';
  const mod = STATE.journalMod || 'ALL';
  const actor = STATE.journalActor || 'ALL';
  const q = String(STATE.journalQ || '').trim().toLowerCase();
  const days = Number(STATE.journalDays) || 7;
  const cutoffMs = Date.now() - days * 86400000;

  if (tab === 'audit') {
    const rows = (r.events || []).filter(e => {
      if (e.ts && e.ts < cutoffMs) return false;
      if (mod !== 'ALL' && e.module !== mod && !(mod === 'AUDIT' && e.module === 'SYSTEM')) return false;
      if (actor !== 'ALL' && e.actor !== actor) return false;
      if (q) {
        const modRu = ruJournalModule(e.module);
        const evRu = ruJournalEvent(e.event);
        const objRu = ruDocIdLabel(e.object);
        const hay = (String(e.id||'')+' '+String(e.module||'')+' '+modRu+' '+String(e.object||'')+' '+objRu+' '+String(e.event||'')+' '+evRu+' '+String(e.oldVal||'')+' '+String(e.newVal||'')+' '+String(e.actor||'')+' '+String(e.comment||'')).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    window._lastJournalExportRows = rows;
    if (cntEl) cntEl.textContent = `Показано: ${rows.length} • клик по строке открывает карточку`;
    wrap.innerHTML = `<div class="table-wrap"><table><thead><tr><th>Дата/время</th><th>Событие</th><th>Объект</th><th>Было → Стало</th><th>Автор</th><th>Комментарий</th></tr></thead><tbody>
      ${rows.map((e, idx) => {
        const diffCompact = formatJournalDiffCompactText(e.oldVal, e.newVal);
        const fullTitle = [e.newVal || '', e.oldVal ? ('До: ' + e.oldVal) : ''].filter(Boolean).join('\n');
        return `<tr class="clickable-row" onclick="onJournalAuditRowClick(${idx})" title="Клик — открыть карточку">
          <td style="white-space:nowrap;font-size:11.5px">${esc(e.date)}</td>
          <td style="white-space:nowrap"><span class="st-pill st-ship">${esc(ruJournalModule(e.module))}</span> <span style="font-size:11.5px;font-weight:700">· ${esc(ruJournalEvent(e.event))}</span></td>
          <td style="max-width:170px"><b>${clampCellHtml(ruDocIdLabel(e.object), 1)}</b></td>
          <td style="max-width:300px;font-size:11.5px"><div class="cell-clamp-2" title="${esc(fullTitle)}">${esc(diffCompact)}</div></td>
          <td style="white-space:nowrap;font-size:11.5px">${esc(e.actor)}${e.role ? `<br><span style="color:var(--muted)">${esc(e.role)}</span>` : ''}</td>
          <td style="max-width:220px;font-size:11.5px">${clampCellHtml(e.comment || '—', 2)}</td>
        </tr>`;
      }).join('') || '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:20px">Событий по фильтрам нет</td></tr>'}
    </tbody></table></div>`;
  } else {
    const rows = (r.feed || []).filter(f => {
      if (f.ts && f.ts < cutoffMs) return false;
      if (mod !== 'ALL' && f.module !== mod) return false;
      if (actor !== 'ALL' && f.actor !== actor) return false;
      if (q && (String(f.moduleLabel||'')+' '+String(f.docId||'')+' '+ruDocIdLabel(f.docId)+' '+String(f.actor||'')+' '+String(f.detail||'')+' '+String(f.orderId||'')).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    window._lastJournalExportRows = rows;
    if (cntEl) cntEl.textContent = `Показано: ${rows.length} • клик по строке открывает карточку`;
    wrap.innerHTML = `<div class="table-wrap"><table><thead><tr><th>Дата/время</th><th>Раздел</th><th>Документ</th><th>Автор</th><th>Операция и детали</th><th>Сумма</th></tr></thead><tbody>
      ${rows.map((f, idx) => `<tr class="clickable-row" onclick="onJournalFeedRowClick(${idx})" title="Клик — открыть карточку">
        <td style="white-space:nowrap;font-size:11.5px">${esc(f.date)}</td>
        <td style="white-space:nowrap">${esc(f.moduleLabel || ruJournalModule(f.module))}</td>
        <td><b>${esc(ruDocIdLabel(f.docId))}</b></td>
        <td style="white-space:nowrap;font-size:11.5px">${esc(f.actor || '—')}</td>
        <td style="max-width:360px;font-size:12px">${clampCellHtml(f.detail, 2)}</td>
        <td style="white-space:nowrap;font-weight:800">${f.amount ? fmt(f.amount) : '—'}</td>
      </tr>`).join('') || '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:20px">Операций по фильтрам нет</td></tr>'}
    </tbody></table></div>`;
  }
}

function exportJournalCsvUi() {
  const rows = window._lastJournalExportRows || [];
  if ((STATE.journalTab || 'audit') === 'audit') {
    exportCsv('audit_journal.csv', ['Дата', 'Модуль', 'Объект', 'Действие', 'Было', 'Стало', 'Автор', 'Роль', 'Комментарий'],
      rows.map(e => [e.date, e.module, e.object, e.event, e.oldVal, e.newVal, e.actor, e.role, e.comment]));
  } else {
    exportCsv('operations_feed.csv', ['Дата', 'Раздел', 'Документ', 'Автор', 'Детали', 'Сумма', 'Заказ'],
      rows.map(f => [f.date, f.moduleLabel, f.docId, f.actor, f.detail, f.amount, f.orderId]));
  }
}

async function diagnoseLoginPromptUi() {
  const id = prompt('Введите Telegram ID или телефон для проверки входа по коду:', '607834503');
  if (!id) return;
  const r = await rpc('diagnoseWebLoginV53', STATE.uid, id);
  if (!r.ok) { alert(r.message); return; }
  openDrawer(`
    <h2 style="margin-bottom:8px">🩺 Диагностика входа (${esc(id)})</h2>
    <div class="card">${r.found
      ? `✅ Найден: <b>${esc(r.employee.fio)}</b> (${esc(r.employee.role)})<br>Telegram ID: <b>${esc(r.employee.telegramId)}</b><br>Телефоны: <b>${esc((r.employee.parsedPhones||[]).join(', ') || 'нет')}</b>`
      : '❌ Сотрудник не найден среди активных.'}</div>
    <div class="card">Блокировка смены с: <b>${esc(r.shiftLockStart)}</b> • OTP исключён из блокировки: <b>${r.otpExemptFromShiftLock ? '✅ ДА' : '❌ НЕТ'}</b><br>
      Активный OTP-код: ${r.cacheState?.otpCodeActive ? '⏳ да' : 'нет'} • Rate-limit (45с): ${r.cacheState?.rateLimitActive ? '⏳ да' : 'нет'}</div>
    <div class="card"><b>Последние входы:</b><br>${(r.recentLogins||[]).map(x=>`• ${esc(x.time)} — ${esc(x.event)} (${esc(x.actor)})`).join('<br>') || 'Нет записей'}</div>
  `);
}

// --- v6.7.0: РЕДАКТИРОВАНИЕ РОЛЕЙ, ПРАВ И СТАТУСА СОТРУДНИКА ---
const ERP_ROLE_CHIPS_V67 = [
  'Менеджер', 'РОП', 'Касса', 'Склад', 'Логист', 'Сервис',
  'Управляющий', 'Бухгалтер', 'Снабженец', 'Собственник', 'Админ', 'Сотрудник (только Табель)'
];

function openEditEmployeeRoleDrawer(idx) {
  const e = (window._rolesRosterV67 || [])[idx];
  if (!e) return;
  const curRoles = String(e.role || '').split(/[,;/+]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
  const hasRoleChip = (lbl) => {
    const l = lbl.toLowerCase();
    return curRoles.some(r => r === l || (l === 'менеджер' && (r === 'продажи' || r === 'продавец')) || (l === 'логист' && r === 'логистика'));
  };
  const rateDisplay = e.ratePct > 0 && e.ratePct <= 1 ? Math.round(e.ratePct * 1000) / 10 : (Number(e.ratePct) || 0);
  const branches = ['Все', 'Бишкек — Магазин №1', 'Бишкек — Склад №1', 'Ош — Склад №2'];
  const isFired = !/^актив/i.test(String(e.status || ''));

  openDrawer(`
    <h2 style="margin-bottom:6px">👤 ${esc(e.fio)}</h2>
    <div style="font-size:12px;color:var(--muted);margin-bottom:10px">Выдача / снятие ролей, прав доступа и отключение сотрудника без входа в Google Таблицу.</div>

    <div class="card" style="margin-bottom:8px;background:${isFired?'#FEF2F2':'#F0FDF4'};border-color:${isFired?'#FCA5A5':'#86EFAC'}">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <div><b>Доступ к системе (Бот, Mini App, ПК-кабинет):</b></div>
        <select id="er-status" class="inp" style="font-weight:800;min-width:170px">
          <option value="Активен"${!isFired?' selected':''}>✅ Активен (доступ есть)</option>
          <option value="Уволен"${isFired?' selected':''}>🚫 Уволен (доступ закрыт)</option>
        </select>
      </div>
    </div>

    <div class="card" style="margin-bottom:8px">
      <div style="font-size:12px;font-weight:800;margin-bottom:6px">🔑 Выберите роли (можно несколько сразу):</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px">
        ${ERP_ROLE_CHIPS_V67.map(rl => `<label style="display:inline-flex;align-items:center;gap:4px;padding:4px 8px;border-radius:8px;border:1px solid #CBD5E1;background:#F8FAFC;font-size:12px;cursor:pointer">
          <input type="checkbox" class="er-role-cb" value="${esc(rl)}"${hasRoleChip(rl)?' checked':''} onchange="syncEmpRoleInputFromCbs()"> ${esc(rl)}
        </label>`).join('')}
      </div>
      <label style="display:block;font-size:11.5px;color:var(--muted)">Итоговая строка ролей (через запятую):
        <input id="er-role-txt" class="inp" style="width:100%;margin-top:2px;font-weight:700" value="${esc(e.role || '')}">
      </label>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
      <label style="font-size:12px;font-weight:700">ФИО<input id="er-fio" class="inp" style="width:100%;margin-top:2px" value="${esc(e.fio)}"></label>
      <label style="font-size:12px;font-weight:700">Точка / Филиал
        <select id="er-branch" class="inp" style="width:100%;margin-top:2px">
          ${branches.map(b => `<option value="${esc(b)}"${e.branch===b?' selected':''}>${esc(b)}</option>`).join('')}
          ${e.branch && !branches.includes(e.branch) ? `<option value="${esc(e.branch)}" selected>${esc(e.branch)}</option>` : ''}
        </select>
      </label>
      <label style="font-size:12px;font-weight:700">Telegram ID (цифры)<input id="er-tid" class="inp" style="width:100%;margin-top:2px" value="${esc(e.telegramId || '')}" placeholder="Например: 607834503"></label>
      <label style="font-size:12px;font-weight:700">Телефон<input id="er-phone" class="inp" style="width:100%;margin-top:2px" value="${esc(e.phone || '')}" placeholder="+996..."></label>
      <label style="font-size:12px;font-weight:700">Оклад (сом)<input id="er-sal" class="inp" type="number" min="0" style="width:100%;margin-top:2px" value="${Math.round(Number(e.salary) || 0)}"></label>
      <label style="font-size:12px;font-weight:700">Базовая ставка (%)<input id="er-rate" class="inp" type="number" min="0" max="100" step="0.5" style="width:100%;margin-top:2px" value="${rateDisplay}"></label>
      <label style="font-size:12px;font-weight:700">Выходные дни<input id="er-off" class="inp" style="width:100%;margin-top:2px" value="${esc(e.daysOff || '')}" placeholder="Например: Вс или Сб, Вс"></label>
      <label style="font-size:12px;font-weight:700">Google Email (для ПК)<input id="er-email" class="inp" style="width:100%;margin-top:2px" value="${esc(e.email || '')}" placeholder="name@gmail.com"></label>
    </div>

    <div class="card" style="margin-bottom:12px;display:grid;gap:6px;font-size:12.5px">
      <label style="display:flex;align-items:center;gap:6px;cursor:pointer"><input type="checkbox" id="er-nofine"${e.noFine?' checked':''}> <b>Без штрафов в табеле</b> (0 сом при любом времени прихода)</label>
      <label style="display:flex;align-items:center;gap:6px;cursor:pointer"><input type="checkbox" id="er-taball"${e.tabelAllRegions?' checked':''}> <b>Табель: видеть все регионы</b> (Бишкек + Ош)</label>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer"><input type="checkbox" id="er-issup"${e.isSupplier?' checked':''}> <b>Право снабженца (Закуп)</b></label>
        <select id="er-supreg" class="inp" style="padding:3px 6px;font-size:12px">
          <option value="Все"${!e.supplierRegions||e.supplierRegions==='Все'?' selected':''}>Регион: Все</option>
          <option value="Бишкек"${e.supplierRegions==='Бишкек'?' selected':''}>Регион: Бишкек</option>
          <option value="Ош"${e.supplierRegions==='Ош'?' selected':''}>Регион: Ош</option>
        </select>
      </div>
    </div>

    <button class="btn btn-green" style="width:100%" onclick="saveEmployeeRoleUi(${Number(e.row)})">💾 Сохранить права и роль</button>
  `);
}

function syncEmpRoleInputFromCbs() {
  const checked = Array.from(document.querySelectorAll('.er-role-cb:checked')).map(cb => cb.value);
  const inp = document.getElementById('er-role-txt');
  if (inp) inp.value = checked.join(', ');
}

async function saveEmployeeRoleUi(row) {
  const r = await rpc('updateEmployeeRoleV67', STATE.uid, {
    row: row,
    fio: document.getElementById('er-fio').value.trim(),
    telegramId: document.getElementById('er-tid').value.trim(),
    branch: document.getElementById('er-branch').value,
    role: document.getElementById('er-role-txt').value.trim(),
    status: document.getElementById('er-status').value,
    salary: Number(document.getElementById('er-sal').value) || 0,
    ratePct: Number(document.getElementById('er-rate').value) || 0,
    daysOff: document.getElementById('er-off').value.trim(),
    email: document.getElementById('er-email').value.trim(),
    phone: document.getElementById('er-phone').value.trim(),
    noFine: document.getElementById('er-nofine').checked,
    tabelAllRegions: document.getElementById('er-taball').checked,
    isSupplier: document.getElementById('er-issup').checked,
    supplierRegions: document.getElementById('er-supreg').value
  });
  alert((r && r.message) || 'Готово');
  if (r && r.ok) { closeDrawer(); refreshCurrentPage(); }
}

// --- v6.7.0: УПРАВЛЕНИЕ СПРАВОЧНИКАМИ (БЕЗ GOOGLE ТАБЛИЦЫ) ---
async function openDictManagerDrawer(activeKeyOpt) {
  openDrawer('<div style="padding:20px">⏳ Загружаем справочники системы...</div>');
  const r = await rpc('getDictionaryManagerV67', STATE.uid);
  if (!r || !r.ok) { openDrawer(`<div class="card">${esc((r && r.message) || 'Ошибка')}</div>`); return; }
  window._dictMgrV67 = r;
  const curKey = activeKeyOpt || window._dictMgrKeyV67 || ((r.lists && r.lists[0] && r.lists[0].key) || 'expenseArts');
  window._dictMgrKeyV67 = curKey;

  openDrawer(`
    <h2 style="margin-bottom:6px">📚 Справочники системы</h2>
    <div style="font-size:12px;color:var(--muted);margin-bottom:10px">Добавляйте и редактируйте статьи расходов, кошельки, контрагентов, курьеров, бренды и другие списки прямо здесь. Системные элементы с замком 🔒 защищены от удаления.</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
      ${(r.lists || []).map(l => `<button class="chip${l.key===curKey?' active':''}" data-dkey="${esc(l.key)}" onclick="switchDictManagerListUi('${esc(l.key)}')">${esc(l.title)} (${l.count})</button>`).join('')}
    </div>
    ${r.canEdit ? `<div style="display:flex;gap:6px;margin-bottom:10px">
      <input id="dm-new-val" class="inp" style="flex:1" placeholder="Введите новое значение и нажмите «Добавить»..." onkeydown="if(event.key==='Enter')dictManagerActionUi('add')">
      <button class="btn btn-primary" onclick="dictManagerActionUi('add')">➕ Добавить</button>
    </div>` : ''}
    <div id="dm-items-wrap"></div>
  `);
  renderDictManagerListUi();
}

function switchDictManagerListUi(key) {
  window._dictMgrKeyV67 = key;
  document.querySelectorAll('[data-dkey]').forEach(el => el.classList.toggle('active', el.dataset.dkey === key));
  renderDictManagerListUi();
}

function renderDictManagerListUi() {
  const wrap = document.getElementById('dm-items-wrap');
  const r = window._dictMgrV67;
  if (!wrap || !r) return;
  const list = (r.lists || []).find(l => l.key === window._dictMgrKeyV67);
  if (!list) { wrap.innerHTML = '<div class="card">Список не найден</div>'; return; }
  wrap.innerHTML = `<div class="table-wrap" style="max-height:52vh"><table><thead><tr><th>№</th><th>Значение (${esc(list.title)})</th>${r.canEdit?'<th style="width:150px">Действия</th>':''}</tr></thead><tbody>
    ${list.items.map((it, i) => `<tr>
      <td style="width:36px;color:var(--muted)">${i + 1}</td>
      <td><b>${esc(it.value)}</b> ${it.isProtected ? '<span class="badge" style="background:#EFF6FF;color:#1D4ED8">🔒 Системный</span>' : ''}</td>
      ${r.canEdit ? `<td style="white-space:nowrap">${it.isProtected ? '<span style="font-size:11px;color:var(--muted)">Защищён</span>' : `
        <button class="cbtn" onclick="dictManagerActionUi('rename','${esc(it.value).replace(/'/g,"\\'")}')">✏️</button>
        <button class="cbtn" style="color:var(--red)" onclick="dictManagerActionUi('delete','${esc(it.value).replace(/'/g,"\\'")}')">🗑</button>
      `}</td>` : ''}
    </tr>`).join('') || '<tr><td colspan="3" style="text-align:center;color:var(--muted);padding:14px">Список пуст</td></tr>'}
  </tbody></table></div>`;
}

async function dictManagerActionUi(action, oldVal) {
  const listKey = window._dictMgrKeyV67;
  if (!listKey) return;
  const payload = { listKey, action };
  if (action === 'add') {
    const inp = document.getElementById('dm-new-val');
    payload.value = inp ? inp.value.trim() : '';
    if (!payload.value) { alert('Введите название нового элемента.'); return; }
  } else if (action === 'rename') {
    const nv = prompt('Новое название для «' + oldVal + '»:', oldVal);
    if (!nv || nv.trim() === oldVal) return;
    payload.oldValue = oldVal;
    payload.newValue = nv.trim();
  } else if (action === 'delete') {
    if (!confirm('Удалить «' + oldVal + '» из справочника?')) return;
    payload.oldValue = oldVal;
  }
  const r = await rpc('manageDictionaryItemV67', STATE.uid, payload);
  alert((r && r.message) || 'Готово');
  if (r && r.ok) openDictManagerDrawer(listKey);
}
