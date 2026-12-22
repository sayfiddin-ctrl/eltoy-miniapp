/**
 * Элтой Строй ERP v5.3.A1 — Ядро (Auth/OTP, RPC, состояние, RBAC 7 отделов, утилиты)
 */
const GAS_API_URL = 'https://script.google.com/macros/s/AKfycbwlHTp3_Rv2TVfeFw90rVS7aU4HgInCJtdN5blTQ7PRBg4nFuwLHDWjOC5BiDWlRcCk/exec';
const SESSION_KEY = 'ELTOY_ERP_SESSION_V52'; // обратная совместимость с 30-дневной сессией v5.2
const params = new URLSearchParams(location.search);

function loadSavedSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (obj && obj.uid && obj.wsig) {
      if (obj.expTs && Math.floor(Date.now() / 1000) > Number(obj.expTs)) {
        localStorage.removeItem(SESSION_KEY);
        return null;
      }
      return obj;
    }
  } catch (e) {}
  return null;
}
function saveSession(uid, wsig, expTs) {
  try { localStorage.setItem(SESSION_KEY, JSON.stringify({ uid: String(uid), wsig: String(wsig), expTs: Number(expTs) || 0 })); } catch (e) {}
}

const _urlUid = params.get('uid') || '';
const _urlWsig = params.get('wsig') || '';
const _urlSig = params.get('sig') || '';
if (_urlUid && _urlWsig) {
  const _exp = Number(_urlWsig.split('.')[0]) || 0;
  saveSession(_urlUid, _urlWsig, _exp);
  try { history.replaceState(null, '', location.pathname + '?v=531'); } catch (e) {}
}
const _saved = loadSavedSession() || {};

const STATE = {
  uid: _urlUid || _saved.uid || '',
  sig: _urlSig || '',
  wsig: _urlWsig || _saved.wsig || '',
  user: null,
  perms: null,
  dicts: {},
  catalogCache: null,
  sec: 'dashboard',
  ordersView: 'kanban',
  ordersFilter: { search: '', branch: 'ALL', manager: '', days: 21 },
  crmView: 'kanban',
  crmFilter: { manager: 'ALL', source: 'ALL', region: 'ALL', status: 'ALL', period: '30d', overdueOnly: false, search: '' },
  stockTab: 'balances',
  stockBranch: localStorage.getItem('ERP_STOCK_BR') || 'ALL',
  stockOnlyMinus: false,
  stockOnlyLow: false,
  stockSearch: '',
  debtsTab: 'old',
  salaryFilter: 'all',
  tabelMonth: '',
  tabelRegion: 'ALL',
  usdRate: 87.45,
  receiptItems: [],
  cashFilter: { q: '', wallet: '', type: '', dateFrom: '', dateTo: '', offset: 0 },
  cashItems: [],
  stockFilter: { q: '', branch: '', opType: '', dateFrom: '', dateTo: '', offset: 0 },
  stockJournalItems: [],
  inv: { branch: localStorage.getItem('ERP_INV_BR') || 'Бишкек — Склад №1', items: [], counts: {}, filter: 'nz', q: '', draftId: '', zeroUncounted: false, canApprove: false, lastCsvRows: null }
};

function logoutErp() {
  try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
  STATE.uid = ''; STATE.wsig = ''; STATE.sig = '';
  document.getElementById('app-shell').classList.add('hidden');
  document.getElementById('auth-screen').classList.remove('hidden');
}

async function requestOtpErp() {
  const ident = (document.getElementById('otp-ident').value || '').trim();
  if (!ident) { alert('Введите телефон или Telegram ID.'); return; }
  const btn = document.getElementById('otp-send-btn');
  btn.disabled = true; btn.textContent = '⏳ Отправляем код...';
  try {
    const r = await rpc('requestWebLoginCode', ident);
    if (!r || !r.ok) { alert((r && r.message) || 'Ошибка'); return; }
    window._OTP_UID = r.uid || ident;
    document.getElementById('otp-who').textContent = '✅ Код отправлен: ' + (r.maskedFio || '') + ' (в @eltoy_uchet_bot)';
    document.getElementById('otp-step2').classList.remove('hidden');
    document.getElementById('otp-code').focus();
  } finally {
    btn.disabled = false; btn.textContent = '📲 Отправить код в Telegram';
  }
}

async function verifyOtpErp() {
  const code = (document.getElementById('otp-code').value || '').trim();
  const ident = window._OTP_UID || (document.getElementById('otp-ident').value || '').trim();
  const btn = document.getElementById('otp-verify-btn');
  btn.disabled = true; btn.textContent = '⏳ Проверка...';
  try {
    const r = await rpc('verifyWebLoginCode', ident, code);
    if (!r || !r.ok) { alert((r && r.message) || 'Неверный код'); return; }
    saveSession(r.uid, r.wsig, r.expTs);
    STATE.uid = r.uid; STATE.wsig = r.wsig; STATE.sig = '';
    document.getElementById('auth-screen').classList.add('hidden');
    await boot();
  } finally {
    btn.disabled = false; btn.textContent = '🔓 Войти на 30 дней';
  }
}

const reqId = (p) => (p || 'erp') + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
const fmt = (n) => Number(n || 0).toLocaleString('ru-RU');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function normPhone(raw) {
  const d = String(raw || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.length === 12 && d.startsWith('996')) return '+' + d;
  if (d.length === 10 && d.startsWith('0')) return '+996' + d.slice(1);
  if (d.length === 9) return '+996' + d;
  return d.length >= 10 ? '+' + d : '';
}

function copyText(txt, btn) {
  navigator.clipboard.writeText(txt).then(() => {
    if (btn) { const o = btn.textContent; btn.textContent = '✅'; setTimeout(() => btn.textContent = o, 1100); }
  }).catch(() => {});
}

function singleContactBar(p) {
  const d = p.replace(/\D/g, '');
  const e = encodeURIComponent(p);
  return `<span class="contact-bar" onclick="event.stopPropagation()">
    <span class="tel-copy">${esc(p)}</span>
    <button class="cbtn" onclick="copyText('${esc(p)}',this)" title="Скопировать">📋</button>
    <a class="cbtn" href="tel:+${d}" title="Позвонить">📞</a>
    <a class="cbtn" href="https://wa.me/${d}" target="_blank" title="WhatsApp">WA</a>
    <a class="cbtn" href="https://t.me/+${d}" target="_blank" title="Telegram">TG</a>
    <a class="cbtn" href="viber://chat?number=${e}" title="Viber">Vb</a>
    <a class="cbtn" href="https://signal.me/#p/+${d}" target="_blank" title="Signal">Sg</a>
    <a class="cbtn" href="sms:+${d}" title="SMS">SMS</a>
  </span>`;
}

// Поддержка 2+ телефонов в одной ячейке (через , ; | / перенос строки)
function contactHtml(raw) {
  const parts = String(raw || '').split(/[,;|/\n]+/).map(normPhone).filter(Boolean);
  const uniq = [...new Set(parts)];
  if (!uniq.length) return '<span style="color:#94A3B8;font-size:11px">—</span>';
  return uniq.map(singleContactBar).join('<br>');
}

function statusPill(st) {
  const s = String(st || '').toLowerCase();
  let cls = 'st-zero';
  if (/оплачен|заказ жасалды|закрыт/.test(s)) cls = 'st-paid';
  else if (/предоплат|байланышта/.test(s)) cls = 'st-prepay';
  else if (/мадал/.test(s)) cls = 'st-madal';
  else if (/отгружен|пути|доставлен/.test(s)) cls = 'st-ship';
  else if (/отмен|возврат|брак|долг|отказ|ысык/.test(s)) cls = 'st-red';
  return `<span class="st-pill ${cls}">${esc(st || '—')}</span>`;
}

async function rpc(method, ...args) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 35000);
  try {
    const resp = await fetch(GAS_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ rpc: method, args, initData: '', uidSig: STATE.sig, webSig: STATE.wsig, authVer: '5.3' }),
      signal: ctrl.signal
    });
    clearTimeout(t);
    return await resp.json();
  } catch (e) {
    clearTimeout(t);
    throw new Error(e.name === 'AbortError' ? 'Таймаут сервера 35 сек' : e.message);
  }
}

function exportCsv(filename, headers, rows) {
  const csv = [headers, ...rows].map(r => r.map(v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(';')).join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
}

function openDrawer(html) {
  document.getElementById('drawer-body').innerHTML = html;
  document.getElementById('drawer-wrap').classList.remove('hidden');
}
function closeDrawer() { document.getElementById('drawer-wrap').classList.add('hidden'); }

// Строгая ролевая матрица всех 7 отделов «Элтой Строй»
function applyRbacMenu() {
  const p = STATE.perms || {};
  const tabs = p.tabs || [];
  const hasBiz = Boolean(p.hasBusinessTabs || p.isAdmin || p.isAccountant || p.isShopManager || p.isSupplier);
  const isAdmOrOwn = Boolean(p.isAdmin || p.isSuperAdmin || p.isOwner);
  const isAcc = Boolean(p.isAccountant);
  const isMgr = Boolean(p.isShopManager);
  const hasCash = tabs.includes('cash');
  const hasOrd = tabs.includes('order');
  const hasLog = tabs.includes('logistics');
  const hasCrm = tabs.includes('crm');
  const hasStk = tabs.includes('stock') || p.canManageStock;

  const allow = {
    dashboard: isAdmOrOwn || isAcc || isMgr || p.canViewPulse,
    orders: isAdmOrOwn || isAcc || isMgr || hasOrd || hasLog || hasCash,
    crm: isAdmOrOwn || isMgr || hasCrm,
    shop: isAdmOrOwn || isMgr || tabs.includes('shop'),
    opreport: isAdmOrOwn || isAcc || isMgr || tabs.includes('opreport') || hasOrd,
    logistics: isAdmOrOwn || isAcc || isMgr || hasLog,
    service: isAdmOrOwn || isMgr || tabs.includes('service'),
    b2b: isAdmOrOwn || isAcc || isMgr || hasOrd || p.isSupplier,
    cash: isAdmOrOwn || isAcc || isMgr || hasCash,
    old_debts: isAdmOrOwn || isAcc || isMgr || hasCash,
    suppliers: isAdmOrOwn || isAcc || p.isSupplier,
    stock: hasBiz && (isAdmOrOwn || isAcc || isMgr || hasStk || hasOrd || p.isSupplier || tabs.includes('service')),
    inventory: isAdmOrOwn || isAcc || isMgr || p.canManageStock || p.isSupplier,
    purchase: true, // хоз. заявки доступны всем сотрудникам
    tabel: true,    // свой чекин/табель доступен всем (управляющие/админ видят команду)
    salary: true,   // «Моя ЗП» доступна всем сотрудникам
    ms_reconcile: isAdmOrOwn || isAcc || isMgr,
    audit: isAdmOrOwn || isAcc
  };

  document.querySelectorAll('#sidebar .nav-item').forEach(el => {
    const s = el.dataset.sec;
    el.classList.toggle('hidden', !allow[s]);
  });
  if (!allow[STATE.sec]) {
    STATE.sec = allow.dashboard ? 'dashboard' : (allow.orders ? 'orders' : (allow.cash ? 'cash' : (allow.stock ? 'stock' : 'salary')));
  }
}

function goSec(sec) {
  STATE.sec = sec;
  document.querySelectorAll('#sidebar .nav-item').forEach(el => el.classList.toggle('active', el.dataset.sec === sec));
  refreshCurrentPage();
}

async function refreshCurrentPage() {
  const main = document.getElementById('main-content');
  main.innerHTML = '<div style="padding:32px;text-align:center;color:#5F6D79">⏳ Загрузка...</div>';
  try {
    if (STATE.sec === 'dashboard') await renderDashboard(main);
    else if (STATE.sec === 'orders') await renderOrders(main);
    else if (STATE.sec === 'crm') await renderCrm(main);
    else if (STATE.sec === 'shop') await renderShop(main);
    else if (STATE.sec === 'opreport') await renderOpReport(main);
    else if (STATE.sec === 'logistics') await renderLogistics(main);
    else if (STATE.sec === 'service') await renderService(main);
    else if (STATE.sec === 'b2b') await renderB2B(main);
    else if (STATE.sec === 'cash') await renderCash(main);
    else if (STATE.sec === 'stock') await renderStock(main);
    else if (STATE.sec === 'inventory') await renderInventory(main);
    else if (STATE.sec === 'purchase') await renderPurchase(main);
    else if (STATE.sec === 'old_debts') await renderOldDebts(main);
    else if (STATE.sec === 'suppliers') await renderSuppliers(main);
    else if (STATE.sec === 'tabel') await renderTabel(main);
    else if (STATE.sec === 'salary') await renderSalary(main);
    else if (STATE.sec === 'ms_reconcile') await renderMsReconcile(main);
    else if (STATE.sec === 'audit') await renderAudit(main);
  } catch (e) {
    main.innerHTML = `<div class="card" style="border-color:#FCA5A5;background:#FEF2F2;color:#991B1B"><b>Ошибка:</b> ${esc(e.message)}</div>`;
  }
}

async function openGlobalSearch(q) {
  const trimmed = String(q || '').trim();
  if (!trimmed) { const el = document.getElementById('global-search'); if (el) el.focus(); return; }
  openOrderDrawer(trimmed);
}

async function boot() {
  if (!STATE.uid || (!STATE.wsig && !STATE.sig)) {
    document.getElementById('auth-screen').classList.remove('hidden');
    return;
  }
  try {
    const init = await rpc('getInitData', STATE.uid);
    if (!init || !init.ok) {
      document.getElementById('auth-msg').textContent = (init && init.message) || 'Ошибка авторизации';
      document.getElementById('auth-screen').classList.remove('hidden');
      return;
    }
    STATE.user = init.user;
    STATE.perms = init.permissions;
    STATE.dicts = init.dicts || {};
    document.getElementById('ui-user').textContent = `${STATE.user.fio} (${STATE.user.role})`;
    document.getElementById('ui-scope').textContent = STATE.perms.isSuperAdmin ? 'Админ' : STATE.perms.isOwner ? 'Собственник' : STATE.perms.isAccountant ? 'Бухгалтер' : STATE.user.branch || 'Точка';
    document.getElementById('app-shell').classList.remove('hidden');
    applyRbacMenu();
    goSec(STATE.sec);
  } catch (e) {
    document.getElementById('auth-msg').textContent = 'Ошибка соединения: ' + e.message;
    document.getElementById('auth-screen').classList.remove('hidden');
  }
}

boot();
