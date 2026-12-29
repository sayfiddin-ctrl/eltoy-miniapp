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
  try { history.replaceState(null, '', location.pathname + '?v=576'); } catch (e) {}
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
  sec: 'journal',
  reportsTab: 'dashboard',
  ordersView: 'kanban',
  ordersFilter: { search: '', branch: 'ALL', manager: 'ALL', days: 21 },
  ordersSort: { key: '', dir: -1 },
  crmView: 'kanban',
  crmFilter: { manager: 'ALL', source: 'ALL', region: 'ALL', status: 'ALL', period: '30d', overdueOnly: false, search: '' },
  crmSort: { key: '', dir: -1 },
  stockTab: 'balances',
  stockBranch: localStorage.getItem('ERP_STOCK_BR') || 'ALL',
  stockOnlyMinus: false,
  stockOnlyLow: false,
  stockSearch: '',
  stockSort: { key: '', dir: 1 },
  debtsTab: 'old',
  debtsSearch: '',
  suppliersSearch: '',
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
const fmtNum = fmt;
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
  return `<span class="contact-bar" onclick="event.stopPropagation()">
    <span class="tel-copy">${esc(p)}</span>
    <button class="cbtn" onclick="copyText('${esc(p)}',this)" title="Скопировать">📋</button>
    <a class="cbtn" href="tel:+${d}" title="Позвонить">📞</a>
    <a class="cbtn" href="https://wa.me/${d}" target="_blank" title="WhatsApp">WA</a>
    <a class="cbtn" href="https://t.me/+${d}" target="_blank" title="Telegram">TG</a>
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

function parseRuDateMs(s) {
  const txt = String(s || '').trim();
  if (!txt) return 0;
  let m = txt.match(/^(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{2}):(\d{2}))?/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4] || 0), Number(m[5] || 0)).getTime();
  m = txt.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] || 0), Number(m[5] || 0)).getTime();
  const parsed = Date.parse(txt);
  return isNaN(parsed) ? 0 : parsed;
}

function parseMoneyNum(v) {
  if (typeof v === 'number') return isNaN(v) ? 0 : v;
  const cleaned = String(v == null ? '' : v).replace(/\s+/g, '').replace(/,/g, '.').replace(/[^\d.\-]/g, '');
  const n = Number(cleaned);
  return isNaN(n) ? 0 : n;
}

function sortList(list, sortState, getters) {
  const arr = Array.isArray(list) ? list.slice() : [];
  if (!sortState || !sortState.key || !getters || !getters[sortState.key]) return arr;
  const get = getters[sortState.key];
  const dir = sortState.dir >= 0 ? 1 : -1;
  arr.sort((a, b) => {
    const va = get(a), vb = get(b);
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
    return String(va == null ? '' : va).localeCompare(String(vb == null ? '' : vb), 'ru') * dir;
  });
  return arr;
}

function thSort(label, key, sortState, fnCall) {
  const active = sortState && sortState.key === key;
  const arrow = active ? (sortState.dir >= 0 ? ' ▲' : ' ▼') : ' ↕';
  return `<th style="cursor:pointer;user-select:none" onclick="${fnCall}('${key}')">${label}<span style="opacity:${active ? 1 : 0.4};font-size:10px">${arrow}</span></th>`;
}

// --- v6.3.0: Единый SWR-кэш, Keep-Alive вкладки и точечный DOM-патч (0 лишних перерисовок) ---
window.ERP_SWR_CACHE = window.ERP_SWR_CACHE || {};
window._erpSecScrollY = window._erpSecScrollY || {};
window._erpSecLastSync = window._erpSecLastSync || {};

function erpHashStr_(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36) + '_' + s.length;
}

function patchHtmlIfChanged(el, html) {
  if (!el) return false;
  const nextStr = String(html == null ? '' : html);
  const nextHash = erpHashStr_(nextStr);
  if (el.dataset && el.dataset._h === nextHash) return false;
  const wraps = Array.from(el.querySelectorAll('.table-wrap'));
  const saved = wraps.map(w => ({ t: w.scrollTop || 0, l: w.scrollLeft || 0 }));
  el.innerHTML = nextStr;
  if (el.dataset) el.dataset._h = nextHash;
  if (saved.length) {
    const newWraps = Array.from(el.querySelectorAll('.table-wrap'));
    saved.forEach((s, i) => {
      if (newWraps[i]) { newWraps[i].scrollTop = s.t; newWraps[i].scrollLeft = s.l; }
    });
  }
  return true;
}

function swrGet(key, maxAgeMs) {
  const rec = window.ERP_SWR_CACHE[key];
  if (!rec) return null;
  if (maxAgeMs && (Date.now() - rec.ts > maxAgeMs)) return null;
  return rec.data;
}

function swrSet(key, data) {
  window.ERP_SWR_CACHE[key] = { data, ts: Date.now() };
  return data;
}

function swrClear(key) {
  if (!key) { window.ERP_SWR_CACHE = {}; return; }
  delete window.ERP_SWR_CACHE[key];
}

function markSecDirty_(sec) {
  const host = document.getElementById('main-content');
  if (!host) return;
  const pane = host.querySelector(':scope > .erp-sec-pane[data-sec-pane="' + sec + '"]');
  if (pane) pane.dataset.dirty = '1';
  delete window._erpSecLastSync[sec];
}

function getSecPane(sec) {
  const host = document.getElementById('main-content');
  if (!host) return null;
  // Удаляем стартовый «⏳ Загрузка рабочего места...» и любые узлы вне .erp-sec-pane
  Array.from(host.children).forEach(ch => {
    if (!ch.classList || !ch.classList.contains('erp-sec-pane')) ch.remove();
  });
  const key = sec || STATE.sec || 'orders';
  let pane = host.querySelector(':scope > .erp-sec-pane[data-sec-pane="' + key + '"]');
  if (!pane) {
    pane = document.createElement('div');
    pane.className = 'erp-sec-pane';
    pane.dataset.secPane = key;
    host.appendChild(pane);
  }
  return pane;
}

function resolveSecPane(container, sec) {
  if (container && container.id !== 'main-content') return container;
  return getSecPane(sec || STATE.sec);
}

function invalidateErpCaches(keys) {
  const arr = Array.isArray(keys) ? keys : [keys];
  arr.forEach(k => {
    swrClear(k);
    if (k === 'crm') { window._crmCache = null; markSecDirty_('crm'); }
    else if (k === 'orders') { window._ordersKanbanCache = null; window._ordersTableCache = null; markSecDirty_('orders'); }
    else if (k === 'stock') { window._stockOvCache = null; STATE.catalogCache = null; markSecDirty_('stock'); }
    else if (k === 'transfers') { window._trfCacheV534 = null; markSecDirty_('stock'); }
    else if (k === 'cash') { window._cashTopCache = null; window._cashLookupCache = null; STATE.cashItems = []; markSecDirty_('cash'); }
    else if (k === 'salary') { window._lastPayroll = null; markSecDirty_('salary'); }
    else if (k === 'debts') { window._oldDebtsCache = null; window._orderDebtsCache = null; markSecDirty_('old_debts'); }
    else if (k === 'suppliers') { window._suppliersCache = null; window._otherCreditorsCache = null; markSecDirty_('suppliers'); }
    else if (k === 'inv') { if (STATE.inv) { STATE.inv.items = []; STATE.inv.history = null; } markSecDirty_('inventory'); }
    else if (k === 'anomalies') { window._anomaliesCacheV55 = null; markSecDirty_('reports'); markSecDirty_('anomalies'); }
    else if (k === 'journal') { window._journalCacheV55 = null; markSecDirty_('journal'); }
    else if (k === 'logistCod') { window._logistCodCacheV55 = null; markSecDirty_('logistics'); }
    else { markSecDirty_(k); }
  });
}

// --- v5.6.0: Единый 100% русский словарь сущностей, событий и ID ---
const RU_ENTITY_DICT = {
  ORDER: '📦 Заказ',
  ORDERS: '📦 Заказ',
  CASH: '💰 Касса',
  STOCK: '🏭 Склад',
  WAREHOUSE: '🏭 Склад',
  LOGISTICS: '🚚 Логистика',
  CRM: '👥 CRM',
  CRM_LEAD: '👤 Лид (CRM)',
  CLIENT: '👤 Клиент',
  TRANSFER: '🔁 Перемещение',
  INVENTORY: '📋 Ревизия',
  SERVICE: '🔧 Сервис',
  B2B: '📄 Документ юрлицу',
  PURCHASE_REQ: '🛒 Заявка на закуп',
  PERSONAL_DEBT: '💳 Личный счёт',
  SALARY: '💵 Зарплата',
  TABEL: '⏰ Табель',
  PERIOD: '📅 Период',
  PAYROLL_BACKUP: '💾 Архив ЗП',
  ANOMALY: '⚠️ Разбор',
  WEB_AUTH: '🔐 Вход в кабинет',
  OTP: '🔑 Код входа',
  SYSTEM: '⚙️ Система',
  SETTINGS: '⚙️ Настройки',
  AUDIT: '🛡️ Аудит',
  MONTH_CLOSE: '🔒 Закрытие месяца',
  HIRE_INVITE: '📩 Анкета найма',
  OPENING_BALANCE: '⚖️ Баланс 01.12',
  RECEIPT_OCR: '🔍 Проверка чека',
  PURCHASE_CART: '🛒 Корзина закупа'
};

const RU_EVENT_DICT = {
  ADMIN_EDIT: 'Правка',
  ADMIN_STORNO: 'Отмена',
  STORNO: 'Отмена',
  KANBAN_MOVE: 'Смена стадии',
  KANBAN_MOVE_CUSTOM: 'Своя стадия',
  CRM_MOVE: 'Этап воронки',
  CREATE_SKU: 'Новый товар',
  TRANSFER_CREATE: 'Отправка перемещения',
  TRANSFER_SENT: 'Отправлено в путь',
  TRANSFER_RECEIVE: 'Приёмка перемещения',
  TRANSFER_RECEIVED: 'Принято на склад',
  TRANSFER_DIFF: 'Расхождение приёмки',
  TRANSFER_CANCEL: 'Отмена перемещения',
  TRANSFER_CANCELLED: 'Перемещение отменено',
  CASH_DUP_OVERRIDE: 'Повтор проведён вручную',
  PARTIAL_RETURN: 'Частичный возврат',
  PRE_CLOSE_BACKUP: 'Бэкап перед закрытием',
  MONTH_CLOSE: 'Закрытие месяца',
  MONTH_CLOSED: 'Месяц закрыт',
  WEB_OTP_LOGIN: 'Вход по коду',
  OTP: 'Вход по коду',
  ANOMALY_RESOLVED: 'Разобрано / Норма',
  ANOMALY_REOPEN: 'Возвращено в разбор',
  ANOMALY_REOPENED: 'Возвращено в разбор',
  CREATE: 'Создание',
  UPDATE: 'Обновление',
  CANCEL: 'Отмена',
  DELETE: 'Удаление',
  APPROVE: 'Подтверждено',
  REJECT: 'Отклонено',
  INV_APPROVE: 'Утверждение ревизии',
  EDIT_REQUEST: 'Запрос на правку',
  HIRE_INVITE_CREATED: 'Анкета отправлена',
  HIRE_INVITE_CAPTURED: 'TG ID захвачен',
  HIRE_INVITE_APPROVED: 'Принят в штат',
  HIRE_INVITE_REJECTED: 'Анкета отклонена',
  OPENING_BALANCE_BACKUP: 'Бэкап баланса 01.12',
  OPENING_BALANCE_APPLIED: 'Применён баланс 01.12',
  SEND_TELEGRAM: 'Отправлено в Telegram'
};

function ruEntityLabel(code) {
  const k = String(code || '').trim().toUpperCase();
  return RU_ENTITY_DICT[k] || String(code || '—');
}

function ruEventLabel(ev) {
  const k = String(ev || '').trim().toUpperCase();
  return RU_EVENT_DICT[k] || String(ev || '—');
}

function ruDocIdLabel(id) {
  return String(id || '—').replace(/\bROW-(\d+)\b/gi, 'Стр. $1');
}

function clampCellHtml(text, lines = 2) {
  const raw = String(text == null ? '' : text).trim();
  if (!raw) return '—';
  const cls = Number(lines) === 1 ? 'cell-clamp-1' : 'cell-clamp-2';
  return `<div class="${cls}" title="${esc(raw)}">${esc(raw)}</div>`;
}

function isInstallmentPayOrWallet(val) {
  return /зеро|мадал|рассроч|ab\s*business|абанк/i.test(String(val || ''));
}

function formatWalletOptionLabel(w) {
  const s = String(w || '').trim();
  const low = s.toLowerCase();
  if (low === 'ab business') return 'AB Business (рассрочка)';
  if (low === 'ab business (ип жоодар)') return 'AB Business (ИП Жоодар, рассрочка)';
  return s;
}

function cleanFormWallets(list, keepValOpt) {
  const arr = Array.isArray(list) ? list.filter(Boolean) : [];
  const keepLow = String(keepValOpt || '').trim().toLowerCase();
  const hasAb = arr.some(w => String(w || '').trim().toLowerCase() === 'ab business');
  const out = [];
  const seen = {};
  arr.forEach(w => {
    const clean = String(w || '').trim();
    const low = clean.toLowerCase();
    if (low === 'абанк (рассрочка)' && low !== keepLow) {
      if (!hasAb && !seen['ab business']) {
        seen['ab business'] = true;
        out.push('AB Business');
      }
      return;
    }
    if (!seen[low]) {
      seen[low] = true;
      out.push(clean);
    }
  });
  return out;
}

// --- v5.6.0: Плотность строк таблиц + авто-высота контейнеров ---
const ERP_DENSITY_KEY = 'ELTOY_TABLE_DENSITY_V1';
const ERP_CARD_MODE_KEY = 'ELTOY_CARD_MODE_V1';

function applyTableDensity() {
  const mode = localStorage.getItem(ERP_DENSITY_KEY) || 'normal';
  const isCompact = mode === 'compact';
  document.body.classList.toggle('density-compact', isCompact);
  const btn = document.getElementById('density-toggle-btn');
  if (btn) {
    btn.textContent = isCompact ? '📏 Обычный' : '📏 Компактно';
    btn.title = isCompact ? 'Переключить на обычный размер строк' : 'Переключить на компактный режим строк';
  }
}

function toggleTableDensity() {
  const cur = localStorage.getItem(ERP_DENSITY_KEY) || 'normal';
  const next = cur === 'compact' ? 'normal' : 'compact';
  try { localStorage.setItem(ERP_DENSITY_KEY, next); } catch (e) {}
  applyTableDensity();
  requestAnimationFrame(autoSizeTableWraps);
}

function autoSizeTableWraps() {
  const wraps = Array.from(document.querySelectorAll('#main-content .table-wrap')).filter(w => {
    if (w.dataset.userResized === '1' || w.dataset.fixedHeight === '1') return false;
    if (w.closest('details') || w.closest('#drawer-body')) return false;
    const rect = w.getBoundingClientRect();
    return rect.width > 0 && rect.top > 0;
  });
  if (!wraps.length) return;
  if (wraps.length === 1) {
    const w = wraps[0];
    const rect = w.getBoundingClientRect();
    if (w.style.maxHeight) w.style.maxHeight = '';
    const avail = Math.floor(window.innerHeight - rect.top - 14);
    w.style.height = Math.max(240, avail) + 'px';
  } else {
    const maxH = Math.max(200, Math.floor((window.innerHeight - 160) / Math.min(wraps.length, 2.2)));
    wraps.forEach(w => {
      if (w.style.height) w.style.height = '';
      w.style.maxHeight = maxH + 'px';
    });
  }
}

// --- v5.6.0: 2 режима карточки документа (На весь экран / Плавающее окно) + сохранение позиции списка ---
let _savedListScroll = null;
let _drawerMode = localStorage.getItem(ERP_CARD_MODE_KEY) || 'full';

function applyDrawerModeClass() {
  const wrap = document.getElementById('drawer-wrap');
  const body = document.getElementById('drawer-body');
  if (!wrap || !body) return;
  wrap.classList.toggle('drawer-mode-full', _drawerMode !== 'float');
  wrap.classList.toggle('drawer-mode-float', _drawerMode === 'float');
  if (_drawerMode !== 'float') {
    body.style.left = ''; body.style.top = ''; body.style.right = '';
    body.style.width = ''; body.style.height = '';
  }
  const modeBtn = document.getElementById('drawer-mode-btn');
  if (modeBtn) {
    modeBtn.textContent = _drawerMode === 'float' ? '⛶ На весь экран' : '🗗 В окне';
  }
}

function toggleDrawerMode() {
  _drawerMode = _drawerMode === 'float' ? 'full' : 'float';
  try { localStorage.setItem(ERP_CARD_MODE_KEY, _drawerMode); } catch (e) {}
  applyDrawerModeClass();
}

function bindFloatingDrawerDrag() {
  const bar = document.getElementById('drawer-topbar');
  const box = document.getElementById('drawer-body');
  if (!bar || !box || bar.dataset.dragBound === '1') return;
  bar.dataset.dragBound = '1';
  bar.addEventListener('mousedown', (e) => {
    if (_drawerMode !== 'float' || e.button !== 0) return;
    if (e.target.closest('button, a, input, select')) return;
    e.preventDefault();
    const rect = box.getBoundingClientRect();
    const startX = e.clientX, startY = e.clientY;
    const origLeft = rect.left, origTop = rect.top;
    box.style.right = 'auto';
    box.style.left = origLeft + 'px';
    box.style.top = origTop + 'px';
    const onMove = (mv) => {
      const nextL = Math.max(8, Math.min(window.innerWidth - 120, origLeft + (mv.clientX - startX)));
      const nextT = Math.max(48, Math.min(window.innerHeight - 60, origTop + (mv.clientY - startY)));
      box.style.left = nextL + 'px';
      box.style.top = nextT + 'px';
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  });
}

function onDrawerBackdropClick(ev) {
  if (ev.target !== ev.currentTarget) return;
  if (_drawerMode === 'float') return;
  closeDrawer();
}

function openDrawer(html) {
  const wrap = document.getElementById('drawer-wrap');
  const body = document.getElementById('drawer-body');
  if (!wrap || !body) return;
  if (wrap.classList.contains('hidden')) {
    const tblScrolls = [];
    document.querySelectorAll('#main-content .table-wrap').forEach((el, idx) => {
      tblScrolls.push({ idx, top: el.scrollTop, left: el.scrollLeft });
    });
    _savedListScroll = { winY: window.scrollY || 0, tblScrolls };
  }
  const modeLabel = _drawerMode === 'float' ? '⛶ На весь экран' : '🗗 В окне';
  body.innerHTML = `<div class="drawer-topbar" id="drawer-topbar">
    <button type="button" class="btn" style="padding:4px 9px;font-size:11.5px" onclick="closeDrawer()">← Назад в список</button>
    <div style="flex:1"></div>
    <button type="button" class="btn" id="drawer-mode-btn" style="padding:4px 9px;font-size:11.5px" onclick="toggleDrawerMode()">${modeLabel}</button>
    <button type="button" class="btn" style="padding:4px 9px;font-size:11.5px" onclick="closeDrawer()" title="Закрыть (Esc)">✕</button>
  </div><div class="drawer-scroll">${html}</div>`;
  applyDrawerModeClass();
  bindFloatingDrawerDrag();
  wrap.classList.remove('hidden');
}

function closeDrawer() {
  const wrap = document.getElementById('drawer-wrap');
  if (wrap) wrap.classList.add('hidden');
  if (_savedListScroll) {
    const s = _savedListScroll;
    _savedListScroll = null;
    requestAnimationFrame(() => {
      window.scrollTo(0, s.winY || 0);
      const wraps = document.querySelectorAll('#main-content .table-wrap');
      (s.tblScrolls || []).forEach(it => {
        if (wraps[it.idx]) { wraps[it.idx].scrollTop = it.top; wraps[it.idx].scrollLeft = it.left; }
      });
    });
  }
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const wrap = document.getElementById('drawer-wrap');
    if (wrap && !wrap.classList.contains('hidden')) {
      const tag = (document.activeElement && document.activeElement.tagName || '').toUpperCase();
      if (tag !== 'SELECT') closeDrawer();
    }
  }
});

// Закрытие выпадающих меню .ms-dd при клике вне них
document.addEventListener('click', (e) => {
  if (!e.target.closest('.ms-dd')) {
    document.querySelectorAll('.ms-dd.open').forEach(el => el.classList.remove('open'));
  }
});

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
    chat: true,     // внутренний чат команды доступен всем активным сотрудникам
    tabel: true,    // свой чекин/табель доступен всем (управляющие/админ видят команду)
    salary: true,   // «Моя ЗП» доступна всем сотрудникам
    ms_reconcile: isAdmOrOwn || isAcc || isMgr,
    anomalies: isAdmOrOwn || isAcc || isMgr,
    opening_balance: isAdmOrOwn || isAcc,
    journal: isAdmOrOwn || isAcc || isMgr,
    audit: isAdmOrOwn || isAcc
  };
  allow.reports = Boolean(allow.dashboard || allow.opreport || allow.ms_reconcile || allow.anomalies || allow.opening_balance);
  STATE.reportsAllow = {
    dashboard: allow.dashboard,
    opreport: allow.opreport,
    ms_reconcile: allow.ms_reconcile,
    anomalies: allow.anomalies,
    opening_balance: allow.opening_balance
  };

  document.querySelectorAll('#sidebar .nav-item').forEach(el => {
    const s = el.dataset.sec;
    el.classList.toggle('hidden', !allow[s]);
  });
  if (!allow[STATE.sec]) {
    STATE.sec = allow.journal ? 'journal' : (allow.orders ? 'orders' : (allow.cash ? 'cash' : (allow.stock ? 'stock' : (allow.reports ? 'reports' : 'salary'))));
  }
}

function goSec(sec, force) {
  const isRepSub = ['dashboard', 'opreport', 'ms_reconcile', 'anomalies', 'opening_balance'].includes(sec);
  const nextSec = isRepSub ? 'reports' : sec;
  const nextRepTab = isRepSub ? sec : STATE.reportsTab;
  if (!force && STATE._renderedSec === nextSec && STATE.sec === nextSec && (!isRepSub || STATE.reportsTab === nextRepTab)) {
    return;
  }
  // Сохраняем позицию прокрутки текущей вкладки
  if (STATE.sec) window._erpSecScrollY[STATE.sec] = window.scrollY || 0;

  if (isRepSub) {
    STATE.reportsTab = nextRepTab;
    STATE.sec = 'reports';
  } else {
    STATE.sec = sec;
  }
  STATE._renderedSec = STATE.sec;
  document.querySelectorAll('#sidebar .nav-item').forEach(el => el.classList.toggle('active', el.dataset.sec === STATE.sec));

  // Keep-Alive переключение (0 мс): показываем уже смонтированную панель без стирания DOM
  const host = document.getElementById('main-content');
  if (host) {
    host.querySelectorAll(':scope > .erp-sec-pane').forEach(p => {
      p.classList.toggle('hidden', p.dataset.secPane !== STATE.sec);
    });
  }
  const pane = getSecPane(STATE.sec);
  if (pane) pane.classList.remove('hidden');

  const alreadyMounted = Boolean(pane && pane.dataset.mounted === '1' && pane.children.length > 0);
  if (alreadyMounted && !force) {
    const savedY = Number(window._erpSecScrollY[STATE.sec]) || 0;
    window.scrollTo(0, savedY);
    const lastTs = Number(window._erpSecLastSync[STATE.sec]) || 0;
    const isStale = (Date.now() - lastTs) > 25000;
    if (isRepSub || pane.dataset.dirty === '1' || isStale) {
      pane.dataset.dirty = '0';
      refreshCurrentPage({ hard: false, background: true });
    }
    return;
  }
  refreshCurrentPage({ hard: !alreadyMounted });
}

// v5.7.14 + v6.3.0: мягкое обновление в Keep-Alive панель без белого экрана и скачка скролла
function setSoftLoadingBar(on) {
  let bar = document.getElementById('erp-soft-bar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'erp-soft-bar';
    bar.style.cssText = 'position:fixed;top:0;left:0;right:0;height:3px;background:linear-gradient(90deg,#0EA5E9,#2563EB,#0EA5E9);z-index:9999;transition:opacity .2s;pointer-events:none;opacity:0';
    document.body.appendChild(bar);
  }
  bar.style.opacity = on ? '1' : '0';
}

async function refreshCurrentPage(opts) {
  const host = document.getElementById('main-content');
  if (!host) return;
  const sec = STATE.sec;
  host.querySelectorAll(':scope > .erp-sec-pane').forEach(p => {
    p.classList.toggle('hidden', p.dataset.secPane !== sec);
  });
  const main = getSecPane(sec);
  if (!main) return;
  main.classList.remove('hidden');

  const isHard = Boolean((opts && opts.hard) || main.dataset.mounted !== '1' || !main.children.length);
  const prevScrollY = window.scrollY || 0;
  const prevWrapScrolls = Array.from(main.querySelectorAll('.table-wrap')).map(el => ({ t: el.scrollTop || 0, l: el.scrollLeft || 0 }));
  const prevKb = main.querySelector('.kanban-board');
  const prevKbScroll = prevKb ? { top: prevKb.scrollTop || 0, left: prevKb.scrollLeft || 0 } : null;
  if (isHard && !main.children.length) {
    main.innerHTML = '<div style="padding:32px;text-align:center;color:#5F6D79">⏳ Загрузка...</div>';
  } else {
    setSoftLoadingBar(true);
  }
  try {
    if (!isHard && sec === 'cash' && document.getElementById('cash-j-wrap')) {
      await loadCashJournalOnly(false);
    } else if (sec === 'reports') await renderReportsHub(main);
    else if (sec === 'dashboard') await renderDashboard(main);
    else if (sec === 'orders') await renderOrders(main);
    else if (sec === 'crm') await renderCrm(main);
    else if (sec === 'shop') await renderShop(main);
    else if (sec === 'opreport') await renderOpReport(main);
    else if (sec === 'logistics') await renderLogistics(main);
    else if (sec === 'service') await renderService(main);
    else if (sec === 'b2b') await renderB2B(main);
    else if (sec === 'cash') await renderCash(main);
    else if (sec === 'stock') await renderStock(main);
    else if (sec === 'inventory') await renderInventory(main);
    else if (sec === 'purchase') await renderPurchase(main);
    else if (sec === 'old_debts') await renderOldDebts(main);
    else if (sec === 'suppliers') await renderSuppliers(main);
    else if (sec === 'tabel') await renderTabel(main);
    else if (sec === 'salary') await renderSalary(main);
    else if (sec === 'ms_reconcile') await renderMsReconcile(main);
    else if (sec === 'anomalies') await renderAnomaliesReview(main);
    else if (sec === 'journal') await renderUnifiedJournal(main);
    else if (sec === 'chat') await renderChatSectionErp(main);
    else if (sec === 'audit') await renderAudit(main);

    main.dataset.mounted = '1';
    main.dataset.dirty = '0';
    window._erpSecLastSync[sec] = Date.now();

    if (!isHard && STATE.sec === sec) {
      window.scrollTo(0, prevScrollY);
      Array.from(main.querySelectorAll('.table-wrap')).forEach((el, idx) => {
        if (prevWrapScrolls[idx]) {
          el.scrollTop = prevWrapScrolls[idx].t;
          el.scrollLeft = prevWrapScrolls[idx].l;
        }
      });
      if (prevKbScroll) {
        const kb = main.querySelector('.kanban-board');
        const kh = document.getElementById('kb-heads-row');
        if (kb) { kb.scrollTop = prevKbScroll.top; kb.scrollLeft = prevKbScroll.left; }
        if (kh) kh.scrollLeft = prevKbScroll.left;
      }
    }
  } catch (e) {
    if (isHard) {
      main.innerHTML = `<div class="card" style="border-color:#FCA5A5;background:#FEF2F2;color:#991B1B"><b>Ошибка:</b> ${esc(e.message)}</div>`;
    } else {
      console.error('Background refresh error [' + sec + ']:', e);
    }
  } finally {
    setSoftLoadingBar(false);
  }
}

async function openGlobalSearch(q, opts) {
  const trimmed = String(q || '').trim();
  if (!trimmed) { const el = document.getElementById('global-search'); if (el) el.focus(); return; }
  openDrawer(`<div style="padding:18px">⏳ Ищем «<b>${esc(trimmed)}</b>»...</div>`);
  // v5.7.11: поиск по КРД-* (прочая кредиторка: инвесторы, налоги, Зеро) и КРЗ-* (долги)
  if (/^(крд|крз)[\-\s]?\d*/i.test(trimmed)) {
    const isKrd = /^крд/i.test(trimmed);
    const ql = trimmed.toLowerCase();
    try {
      const reg = await rpc('getErpRegistryData', STATE.uid, isKrd ? 'suppliers' : 'old_debts', {});
      const list = isKrd ? ((reg && reg.otherCreditors) || []) : ((reg && reg.rows) || []);
      const hits = list.filter(x => (String(x.name || '') + ' ' + String(x.category || '') + ' ' + String(x.dueDate || '')).toLowerCase().indexOf(ql) !== -1);
      if (hits.length) {
        openDrawer(`
          <div class="toolbar" style="margin-bottom:8px">
            <h2>🔎 ${isKrd ? 'Кредиторка (КРД)' : 'Дебиторка (КРЗ)'}: «${esc(trimmed)}»</h2>
            <button class="btn" style="margin-left:auto" onclick="closeDrawer();navigate('${isKrd ? 'suppliers' : 'debts'}')">Открыть раздел →</button>
          </div>
          <div class="table-wrap"><table><thead><tr><th>Код / Контрагент</th><th>Категория</th><th>Сумма</th><th>Оплачено</th><th>Остаток</th><th>Срок</th><th>Действие</th></tr></thead><tbody>
          ${hits.map(x => {
            const nEsc = esc(x.name).replace(/'/g, "\\'");
            const art = isKrd ? (/зеро|возврат/i.test((x.category || '') + ' ' + (x.name || '')) ? 'Возврат покупателю' : (/налог/i.test(x.name || '') ? 'Налоги' : (/инвест/i.test((x.category || '') + ' ' + (x.name || '')) ? 'Проценты инвестору' : 'Прочие расходы'))) : 'Погашение долга (Дебиторка)';
            return `<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.category || '')}</td><td>${fmt(x.sum)}</td><td style="color:var(--green)">${fmt(x.paid)}</td><td style="font-weight:800;color:${x.remaining>0?'var(--red)':'var(--green)'}">${fmt(x.remaining)}</td><td style="font-size:11.5px">${esc(x.dueDate || '')}</td>
            <td>${x.remaining > 0 ? `<button class="cbtn" style="color:${isKrd?'#DC2626':'#0D8A56'}" onclick="openCashInputDrawer('${isKrd?'Расход':'Приход'}',{article:'${art}',counterparty:'${nEsc}',amount:${Math.round(x.remaining*100)/100}})">${isKrd?'💸 Оплатить':'💵 Принять'}</button>` : '✅ Погашен'}</td></tr>`;
          }).join('')}</tbody></table></div>`);
        return;
      }
    } catch (_) {}
  }
  let r;
  try {
    r = await rpc('searchOrdersQuick', STATE.uid, trimmed, opts || {});
  } catch (e) {
    openDrawer(`<div class="card" style="border-color:#FCA5A5;background:#FEF2F2;color:#991B1B"><b>Ошибка поиска:</b> ${esc(e.message)}</div>`);
    return;
  }
  if (!r || !r.ok) {
    openDrawer(`<div class="card">${esc((r && r.message) || 'Ошибка поиска')}</div>`);
    return;
  }
  const matches = Array.isArray(r.matches) ? r.matches : [];
  if (!matches.length && !r.order) {
    window._lastGlobalSearchRes = null;
    const hidCnt = Number(r.hiddenCancelledCount) || 0;
    openDrawer(`
      <h2 style="margin-bottom:8px">🔎 Поиск: «${esc(trimmed)}»</h2>
      <div class="card" style="background:#FEF2F2;border-color:#FECACA;color:#991B1B;text-align:center;padding:18px">
        <div style="font-size:15px;font-weight:800;margin-bottom:4px">${esc(r.message || ('По запросу «' + trimmed + '» заказов не найдено'))}</div>
        <div style="font-size:12px">Попробуйте номер (<code>2569</code>), имя, телефон, город или сумму.</div>
        ${hidCnt > 0 ? `<div style="margin-top:10px"><button type="button" class="btn btn-danger" onclick="openGlobalSearch('${esc(trimmed).replace(/'/g, "\\'")}', { includeCancelled: true })">🚫 Показать отменённые (${hidCnt})</button></div>` : ''}
      </div>
      <div class="toolbar" style="margin-top:8px">
        <input id="gs-retry-inp" class="inp" style="flex:1" value="${esc(trimmed)}" placeholder="Другой запрос..." onkeydown="if(event.key==='Enter')openGlobalSearch(this.value)">
        <button type="button" class="btn btn-primary" onclick="openGlobalSearch(document.getElementById('gs-retry-inp').value)">🔍 Найти</button>
      </div>
    `);
    return;
  }
  if ((matches.length === 1 && r.order) || (r.isExactIdMatch && r.order)) {
    window._lastGlobalSearchRes = null;
    openOrderDrawer(r.order.orderId, r, { fromSearch: false });
    return;
  }
  window._lastGlobalSearchRes = r;
  renderGlobalSearchResultsDrawer(r);
}

function renderGlobalSearchResultsDrawer(res) {
  const r = res || window._lastGlobalSearchRes;
  if (!r) return;
  const matches = Array.isArray(r.matches) ? r.matches : [];
  const total = Number(r.totalMatches || matches.length) || matches.length;
  const sumAll = matches.reduce((s, x) => s + (Number(x.sum) || 0), 0);
  const paidAll = matches.reduce((s, x) => s + (Number(x.paid) || 0), 0);
  const debtAll = matches.reduce((s, x) => s + (Number(x.debt) || 0), 0);

  openDrawer(`
    <div class="toolbar" style="margin-bottom:6px">
      <h2>🔎 Результаты поиска: «${esc(r.query || '')}»</h2>
      ${(Number(r.hiddenCancelledCount) > 0 || (r.isSalesManagerOnly && r.includeCancelled)) ? `<button type="button" class="chip ${r.includeCancelled ? 'active' : ''}" onclick="openGlobalSearch('${esc(r.query || '').replace(/'/g, "\\'")}', { includeCancelled: ${!r.includeCancelled} })">${r.includeCancelled ? '✅ Скрыть отменённые' : `🚫 Показать отменённые (${Number(r.hiddenCancelledCount) || 0})`}</button>` : ''}
      <div style="display:inline-flex;gap:4px;margin-left:auto;align-items:center">
        <input id="gs-drawer-inp" class="inp" style="width:200px" value="${esc(r.query || '')}" placeholder="Уточнить запрос..." onkeydown="if(event.key==='Enter')openGlobalSearch(this.value)">
        <button type="button" class="btn btn-primary" onclick="openGlobalSearch(document.getElementById('gs-drawer-inp').value)">🔍</button>
      </div>
    </div>
    <div class="stat-strip">
      <div class="stat-pill"><span class="lbl">Найдено:</span><span class="val">${total}${total > matches.length ? ` (показаны ${matches.length})` : ''}</span></div>
      <div class="stat-pill"><span class="lbl">Сумма:</span><span class="val">${fmt(sumAll)} с</span></div>
      <div class="stat-pill"><span class="lbl">Оплачено:</span><span class="val" style="color:var(--green)">${fmt(paidAll)} с</span></div>
      <div class="stat-pill"><span class="lbl">Долг:</span><span class="val" style="color:${debtAll>0?'var(--red)':'var(--green)'}">${fmt(debtAll)} с</span></div>
    </div>
    <div style="font-size:11px;color:var(--muted);margin-bottom:5px">💡 Нажмите на строку заказа, чтобы открыть карточку (можно вернуться обратно к этому списку).</div>
    <div class="table-wrap" data-fixed-height="1" style="max-height:calc(100vh - 210px)">
      <table>
        <thead><tr><th>ID</th><th>Дата</th><th>Клиент / Телефон</th><th>Товар</th><th>Менеджер</th><th>Сумма</th><th>Оплачено</th><th>Долг</th><th>Статус</th></tr></thead>
        <tbody>
          ${matches.map(m => `<tr class="clickable-row" onclick="openOrderDrawer('${esc(m.orderId)}', null, { fromSearch: true })">
            <td style="white-space:nowrap"><b>${esc(m.orderId)}</b></td>
            <td style="white-space:nowrap">${esc(m.date || '')}</td>
            <td><b>${esc(m.client || '—')}</b>${m.phone ? `<br><span style="font-size:11px;color:var(--muted)">${esc(m.phone)}</span>` : ''}</td>
            <td style="max-width:220px">${clampCellHtml(m.product, 2)}</td>
            <td style="white-space:nowrap">${esc(m.manager || '')}</td>
            <td style="white-space:nowrap;font-weight:700">${fmt(m.sum)}</td>
            <td style="white-space:nowrap;color:var(--green)">${fmt(m.paid)}</td>
            <td style="white-space:nowrap;color:${Number(m.debt)>0?'var(--red)':'var(--muted)'};font-weight:700">${fmt(m.debt)}</td>
            <td>${statusPill(m.status)}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>
  `);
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
    if (typeof initErpChatNotifications === 'function') initErpChatNotifications();
    if (typeof initErpNotifBell === 'function') initErpNotifBell();
  } catch (e) {
    document.getElementById('auth-msg').textContent = 'Ошибка соединения: ' + e.message;
    document.getElementById('auth-screen').classList.remove('hidden');
  }
}

// --- v5.8.4: Колокольчик уведомлений в шапке (🔔) и счётчики на кнопках/меню ---
function initErpNotifBell() {
  refreshErpNotifications();
  if (window._erpNotifTimer) clearInterval(window._erpNotifTimer);
  window._erpNotifTimer = setInterval(refreshErpNotifications, 60000);
  if (window._erpAutoJournalTimer) clearInterval(window._erpAutoJournalTimer);
  window._erpAutoJournalTimer = setInterval(softAutoRefreshActiveJournal_, 60000);
  if (!window._erpNotifClickBound) {
    window._erpNotifClickBound = true;
    document.addEventListener('click', (ev) => {
      const wrap = document.querySelector('.notif-wrap');
      const menu = document.getElementById('notif-menu');
      if (menu && wrap && !wrap.contains(ev.target)) menu.classList.add('hidden');
    });
  }
}

async function refreshErpNotifications() {
  if (!STATE.uid) return;
  try {
    const r = await rpc('getErpNotificationsBadgeV58', STATE.uid);
    if (!r || !r.ok) return;
    STATE.notifData = r;
    const total = Number(r.total) || 0;
    const badge = document.getElementById('notif-bell-badge');
    if (badge) {
      badge.textContent = total > 99 ? '99+' : String(total);
      badge.classList.toggle('hidden', total <= 0);
    }
    const c = r.counts || {};
    const setNavBadge = (sec, cnt) => {
      const nav = document.querySelector(`#sidebar .nav-item[data-sec="${sec}"]`);
      if (!nav) return;
      let b = nav.querySelector('.nav-badge');
      if (cnt > 0) {
        if (!b) { b = document.createElement('span'); b.className = 'nav-badge'; nav.appendChild(b); }
        b.textContent = cnt > 99 ? '99+' : String(cnt);
      } else if (b) {
        b.remove();
      }
    };
    setNavBadge('tabel', Number(c.hire) || 0);
    setNavBadge('cash', Number(c.deposits) || 0);
    setNavBadge('logistics', Number(c.cod) || 0);
    setNavBadge('stock', Number(c.transfers) || 0);
    document.querySelectorAll('.hire-invite-badge').forEach(el => {
      const hc = Number(c.hire) || 0;
      el.textContent = hc > 99 ? '99+' : String(hc);
      el.classList.toggle('hidden', hc <= 0);
    });
    if (typeof renderErpNotifBadge === 'function') renderErpNotifBadge();
    const pop = document.getElementById('erp-notif-popover');
    if (pop && !pop.classList.contains('hidden') && typeof renderErpNotifPopoverBody === 'function') renderErpNotifPopoverBody();
    const menu = document.getElementById('notif-menu');
    if (menu && !menu.classList.contains('hidden')) renderErpNotifMenuContent();
  } catch (_) {}
}

function renderErpNotifMenuContent() {
  const menu = document.getElementById('notif-menu');
  if (!menu) return;
  const d = STATE.notifData || { total: 0, items: [] };
  const items = Array.isArray(d.items) ? d.items : [];
  const head = `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-bottom:1px solid #E2E8F0;background:#F8FAFC;font-weight:800;font-size:12px">
    <span>🔔 Ожидают внимания (${d.total || 0})</span>
    <button type="button" class="cbtn" onclick="refreshErpNotifications()">↻</button>
  </div>`;
  if (!items.length) {
    menu.innerHTML = head + `<div style="padding:16px 12px;text-align:center;color:var(--muted);font-size:12px">✅ Все задачи разобраны!</div>`;
    return;
  }
  menu.innerHTML = head + items.map(it => `
    <div class="notif-item" onclick="handleErpNotifClick('${esc(it.kind)}')">
      <span style="font-size:16px;line-height:1.2">${esc(it.icon || '🔔')}</span>
      <div style="min-width:0;flex:1">
        <div style="font-weight:700;font-size:12px;line-height:1.25">${esc(it.title || '')}</div>
        ${it.sub ? `<div style="font-size:11px;color:var(--muted);margin-top:2px;line-height:1.25">${esc(it.sub)}</div>` : ''}
      </div>
    </div>`).join('');
}

function toggleErpNotifMenu() {
  const menu = document.getElementById('notif-menu');
  if (!menu) return;
  const wasHidden = menu.classList.contains('hidden');
  if (wasHidden) {
    renderErpNotifMenuContent();
    menu.classList.remove('hidden');
    refreshErpNotifications();
  } else {
    menu.classList.add('hidden');
  }
}

function handleErpNotifClick(kind) {
  const menu = document.getElementById('notif-menu');
  if (menu) menu.classList.add('hidden');
  if (kind === 'hire') {
    if (typeof openSendHireInviteDrawer === 'function') openSendHireInviteDrawer();
    else goSec('tabel');
  } else if (kind === 'deposits' || kind === 'missingZ') {
    goSec('cash');
  } else if (kind === 'cod') {
    goSec('logistics');
  } else if (kind === 'transfers') {
    STATE.stockTab = 'transfers';
    goSec('stock');
  } else if (kind === 'pendingPrices' || kind === 'expectedSupplies') {
    STATE.stockTab = 'expected';
    goSec('stock');
  }
}

function scrollKanbanBy(deltaX) {
  const b = document.querySelector('.kanban-board');
  if (b) {
    b.scrollBy({ left: deltaX, behavior: 'smooth' });
    setTimeout(() => {
      const h = document.getElementById('kb-heads-row');
      if (h) h.scrollLeft = b.scrollLeft;
    }, 180);
  }
}

// Тихое автообновление только журнала/данных раз в 60 сек без перерисовки верхней шапки и фильтров
async function softAutoRefreshActiveJournal_() {
  if (document.hidden || !STATE.uid || window._erpAutoJournalBusy) return;
  const dw = document.getElementById('drawer-wrap');
  if (dw && !dw.classList.contains('hidden')) return;
  const ae = document.activeElement;
  if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
  if (window._dragOrderId || window._dragLeadRow) return;

  window._erpAutoJournalBusy = true;
  try {
    if (STATE.sec === 'orders' && typeof loadOrdersDataIfNeeded_ === 'function' && typeof applyOrdersViewLocal === 'function') {
      const kb = document.querySelector('.kanban-board');
      const tw = document.querySelector('#ord-body .table-wrap');
      const sTop = kb ? kb.scrollTop : (tw ? tw.scrollTop : 0);
      const sLeft = kb ? kb.scrollLeft : (tw ? tw.scrollLeft : 0);
      await loadOrdersDataIfNeeded_(true);
      applyOrdersViewLocal();
      const kb2 = document.querySelector('.kanban-board');
      const tw2 = document.querySelector('#ord-body .table-wrap');
      const kh2 = document.getElementById('kb-heads-row');
      if (kb2) { kb2.scrollTop = sTop; kb2.scrollLeft = sLeft; }
      if (kh2) kh2.scrollLeft = sLeft;
      if (tw2) { tw2.scrollTop = sTop; tw2.scrollLeft = sLeft; }
    } else if (STATE.sec === 'cash' && typeof loadCashJournalOnly === 'function' && document.getElementById('cash-j-wrap')) {
      const tw = document.querySelector('#cash-j-wrap .table-wrap');
      const sTop = tw ? tw.scrollTop : 0;
      await loadCashJournalOnly(false);
      const tw2 = document.querySelector('#cash-j-wrap .table-wrap');
      if (tw2) tw2.scrollTop = sTop;
    } else if (STATE.sec === 'stock' && STATE.stockTab === 'journal' && typeof loadStockJournalOnly === 'function' && document.getElementById('stk-j-wrap')) {
      const tw = document.querySelector('#stk-j-wrap .table-wrap');
      const sTop = tw ? tw.scrollTop : 0;
      await loadStockJournalOnly(false);
      const tw2 = document.querySelector('#stk-j-wrap .table-wrap');
      if (tw2) tw2.scrollTop = sTop;
    }
  } catch (_) {
  } finally {
    window._erpAutoJournalBusy = false;
  }
}

(function initKanbanDragToScroll() {
  let activeBoard = null;
  let activeCol = null;
  let startX = 0;
  let startY = 0;
  let startScrollLeft = 0;
  let startScrollTop = 0;
  let startColScrollTop = 0;
  let startWinY = 0;

  document.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const board = e.target.closest('.kanban-board');
    if (!board) return;
    if (e.target.closest('.kb-card, button, a, input, select, textarea, label')) return;
    activeBoard = board;
    activeCol = e.target.closest('.kb-col');
    startX = e.clientX;
    startY = e.clientY;
    startScrollLeft = board.scrollLeft;
    startScrollTop = board.scrollTop;
    startColScrollTop = activeCol ? activeCol.scrollTop : 0;
    startWinY = window.scrollY || 0;
    board.classList.add('panning');
    e.preventDefault();
  });

  window.addEventListener('mousemove', (e) => {
    if (!activeBoard) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    activeBoard.scrollLeft = startScrollLeft - dx;
    const kh = document.getElementById('kb-heads-row');
    if (kh) kh.scrollLeft = activeBoard.scrollLeft;

    if (activeBoard.scrollHeight > activeBoard.clientHeight + 2) {
      activeBoard.scrollTop = startScrollTop - dy;
    } else if (activeCol && activeCol.scrollHeight > activeCol.clientHeight + 2) {
      activeCol.scrollTop = startColScrollTop - dy;
    } else {
      window.scrollTo(window.scrollX || 0, Math.max(0, startWinY - dy));
    }
  });

  const endPan = () => {
    if (!activeBoard) return;
    activeBoard.classList.remove('panning');
    activeBoard = null;
    activeCol = null;
  };
  window.addEventListener('mouseup', endPan);
  window.addEventListener('blur', endPan);
})();

// --- Универсальный движок таблиц: управляемая ширина столбцов + поколоночные фильтры ---
const ERP_COL_WIDTHS_KEY = 'ELTOY_COL_WIDTHS_V1';
window._erpColFilters = window._erpColFilters || {};

function loadSavedColWidths() {
  try {
    const raw = localStorage.getItem(ERP_COL_WIDTHS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (e) { return {}; }
}

function saveColWidths(map) {
  try { localStorage.setItem(ERP_COL_WIDTHS_KEY, JSON.stringify(map || {})); } catch (e) {}
}

function getCleanThLabel(th) {
  if (!th) return '';
  return String(th.textContent || '').replace(/[▲▼↕]/g, '').replace(/\s+/g, ' ').trim();
}

function getTableEnhKey(table) {
  const ths = Array.from(table.querySelectorAll('thead tr:first-child th'));
  return (STATE.sec || 'erp') + '::' + ths.map(getCleanThLabel).join('|');
}

function isActionColHeader(label) {
  const s = String(label || '').trim().toLowerCase();
  if (!s) return true;
  return /^(действия|решения|переход|оплата|кнопки|управление)$/.test(s);
}

function matchColFilterValue(cellText, rawQuery) {
  const q = String(rawQuery || '').trim();
  if (!q) return true;
  const cmp = q.match(/^(>=|<=|>|<|=)\s*(-?\d[\d\s.,]*)$/);
  if (cmp) {
    const op = cmp[1];
    const target = parseMoneyNum(cmp[2]);
    const actual = parseMoneyNum(cellText);
    if (isNaN(target) || isNaN(actual)) return false;
    if (op === '>=') return actual >= target;
    if (op === '<=') return actual <= target;
    if (op === '>') return actual > target;
    if (op === '<') return actual < target;
    return Math.abs(actual - target) < 0.01;
  }
  const hay = String(cellText || '').toLowerCase();
  const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
  for (let i = 0; i < tokens.length; i++) {
    if (hay.indexOf(tokens[i]) === -1) return false;
  }
  return true;
}

function updateTableToolsVisibility(table, tableKey, activeFilterCount) {
  const scopeEl = table.closest('.table-wrap') || table;
  const resetFltBtn = scopeEl.querySelector('.col-flt-reset-btn');
  const resetWBtn = scopeEl.querySelector('.col-w-reset-btn');
  const hasCustomW = table.classList.contains('has-custom-widths');
  const hasFlt = activeFilterCount > 0;
  if (resetFltBtn) {
    resetFltBtn.classList.toggle('is-hidden', !hasFlt);
    if (hasFlt) {
      resetFltBtn.textContent = '✕ Сброс фильтров (' + activeFilterCount + ')';
      resetFltBtn.style.background = '#FEE2E2';
      resetFltBtn.style.borderColor = '#FCA5A5';
      resetFltBtn.style.color = '#991B1B';
      resetFltBtn.title = 'Сбросить активные фильтры столбцов';
    }
  }
  if (resetWBtn) {
    resetWBtn.classList.toggle('is-hidden', !hasCustomW);
    resetWBtn.textContent = '↔ Автоширина';
  }
  const bar = scopeEl.querySelector('.col-tbl-bar');
  if (bar) bar.classList.toggle('empty-tools', !hasFlt && !hasCustomW);
}

function applyTableColFilters(table, tableKey) {
  const flts = window._erpColFilters[tableKey] || {};
  const activeEntries = Object.entries(flts).filter(([, v]) => String(v || '').trim() !== '');
  const tbody = table.querySelector('tbody');
  if (tbody) {
    const rows = Array.from(tbody.children);
    rows.forEach(tr => {
      if (tr.tagName !== 'TR') return;
      const cells = tr.children;
      if (cells.length === 1 && cells[0].colSpan > 1) return;
      let visible = true;
      for (let i = 0; i < activeEntries.length; i++) {
        const colIdx = Number(activeEntries[i][0]);
        const query = activeEntries[i][1];
        const td = cells[colIdx];
        const txt = td ? (td.innerText || td.textContent || '') : '';
        if (!matchColFilterValue(txt, query)) { visible = false; break; }
      }
      tr.style.display = visible ? '' : 'none';
    });
  }
  updateTableToolsVisibility(table, tableKey, activeEntries.length);
}

function applySavedColWidths(table, tableKey) {
  const all = loadSavedColWidths();
  const widths = all[tableKey];
  const headerRow = table.querySelector('thead tr:first-child');
  if (!headerRow) return;
  const ths = Array.from(headerRow.querySelectorAll('th'));
  if (!Array.isArray(widths) || widths.length !== ths.length) return;
  let total = 0;
  ths.forEach((th, i) => {
    const w = Math.max(48, Math.min(900, Number(widths[i]) || 100));
    th.style.width = w + 'px';
    th.style.minWidth = w + 'px';
    total += w;
  });
  table.style.width = total + 'px';
  table.classList.add('has-custom-widths');
}

function resetTableColWidths(table, tableKey) {
  const all = loadSavedColWidths();
  if (all[tableKey]) {
    delete all[tableKey];
    saveColWidths(all);
  }
  const headerRow = table.querySelector('thead tr:first-child');
  if (headerRow) {
    headerRow.querySelectorAll('th').forEach(th => {
      th.style.width = '';
      th.style.minWidth = '';
    });
  }
  table.style.width = '';
  table.classList.remove('has-custom-widths');
  const flts = window._erpColFilters[tableKey] || {};
  const cnt = Object.values(flts).filter(v => String(v || '').trim() !== '').length;
  updateTableToolsVisibility(table, tableKey, cnt);
}

function enhanceSingleTable(table) {
  if (!table || table.dataset.colEnhanced === '1' || table.classList.contains('tabel-matrix')) return;
  const thead = table.querySelector('thead');
  const headerRow = thead ? thead.querySelector('tr') : null;
  if (!headerRow) return;
  const ths = Array.from(headerRow.querySelectorAll('th'));
  if (ths.length < 2) return;

  table.dataset.colEnhanced = '1';
  const tableKey = getTableEnhKey(table);

  // 1) Управляемая ширина столбцов (drag на правой границе заголовка)
  ths.forEach((th, idx) => {
    const resizer = document.createElement('span');
    resizer.className = 'col-resizer';
    resizer.title = 'Тяните для изменения ширины • Двойной клик — сброс';
    resizer.addEventListener('click', (e) => { e.stopPropagation(); });
    resizer.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      resetTableColWidths(table, tableKey);
    });
    resizer.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      if (!table.classList.contains('has-custom-widths')) {
        let sumW = 0;
        const measured = ths.map(h => Math.max(48, Math.round(h.getBoundingClientRect().width)));
        ths.forEach((h, i) => {
          h.style.width = measured[i] + 'px';
          h.style.minWidth = measured[i] + 'px';
          sumW += measured[i];
        });
        table.style.width = sumW + 'px';
        table.classList.add('has-custom-widths');
      }

      const startX = e.clientX;
      const startW = Math.max(48, Math.round(th.getBoundingClientRect().width));
      const startTableW = Math.max(startW, Math.round(table.getBoundingClientRect().width));
      resizer.classList.add('active');
      document.body.classList.add('col-resizing');

      const onMove = (mv) => {
        const nextW = Math.max(48, Math.min(900, startW + (mv.clientX - startX)));
        th.style.width = nextW + 'px';
        th.style.minWidth = nextW + 'px';
        table.style.width = (startTableW + (nextW - startW)) + 'px';
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        resizer.classList.remove('active');
        document.body.classList.remove('col-resizing');
        const widths = ths.map(h => Math.max(48, Math.min(900, Math.round(h.getBoundingClientRect().width))));
        const all = loadSavedColWidths();
        all[tableKey] = widths;
        saveColWidths(all);
        window._suppressNextThClickUntil = Date.now() + 260;
        const flts = window._erpColFilters[tableKey] || {};
        const cnt = Object.values(flts).filter(v => String(v || '').trim() !== '').length;
        updateTableToolsVisibility(table, tableKey, cnt);
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });
    th.appendChild(resizer);
  });

  applySavedColWidths(table, tableKey);

  // 2) Строка фильтров по каждому столбцу
  const filterTr = document.createElement('tr');
  filterTr.className = 'col-filter-row';
  const savedFlt = window._erpColFilters[tableKey] || {};
  let hasToolsCell = false;

  const makeToolsHtml = () => {
    hasToolsCell = true;
    const box = document.createElement('div');
    box.className = 'col-flt-tools';
    const resetFltBtn = document.createElement('button');
    resetFltBtn.type = 'button';
    resetFltBtn.className = 'col-flt-btn col-flt-reset-btn is-hidden';
    resetFltBtn.textContent = '✕ Сброс фильтров';
    resetFltBtn.title = 'Сбросить активные фильтры столбцов';
    resetFltBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      window._erpColFilters[tableKey] = {};
      filterTr.querySelectorAll('.col-flt-inp').forEach(inp => { inp.value = ''; inp.classList.remove('active'); });
      applyTableColFilters(table, tableKey);
    });
    const resetWBtn = document.createElement('button');
    resetWBtn.type = 'button';
    resetWBtn.className = 'col-flt-btn col-w-reset-btn is-hidden';
    resetWBtn.textContent = '↔ Автоширина';
    resetWBtn.title = 'Вернуть автоматическую ширину столбцов';
    resetWBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      resetTableColWidths(table, tableKey);
    });
    box.appendChild(resetFltBtn);
    box.appendChild(resetWBtn);
    return box;
  };

  ths.forEach((th, idx) => {
    const fth = document.createElement('th');
    const label = getCleanThLabel(th);
    if (isActionColHeader(label)) {
      if (!hasToolsCell) fth.appendChild(makeToolsHtml());
      else fth.innerHTML = '';
    } else {
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'col-flt-inp';
      inp.placeholder = 'Фильтр...';
      inp.title = 'Текст (несколько слов) или >число / <число / =число';
      inp.value = savedFlt[idx] || '';
      if (inp.value) inp.classList.add('active');
      inp.addEventListener('click', (e) => e.stopPropagation());
      inp.addEventListener('mousedown', (e) => e.stopPropagation());
      inp.addEventListener('input', () => {
        window._erpColFilters[tableKey] = window._erpColFilters[tableKey] || {};
        window._erpColFilters[tableKey][idx] = inp.value;
        inp.classList.toggle('active', String(inp.value || '').trim() !== '');
        applyTableColFilters(table, tableKey);
      });
      fth.appendChild(inp);
    }
    filterTr.appendChild(fth);
  });

  thead.appendChild(filterTr);
  if (!hasToolsCell) {
    const wrap = table.closest('.table-wrap');
    if (wrap && !wrap.querySelector('.col-tbl-bar')) {
      const bar = document.createElement('div');
      bar.className = 'col-tbl-bar';
      const hint = document.createElement('span');
      hint.textContent = 'Тяните край заголовка для ширины столбца';
      hint.style.marginRight = 'auto';
      bar.appendChild(hint);
      bar.appendChild(makeToolsHtml());
      wrap.insertBefore(bar, table);
    }
  }
  applyTableColFilters(table, tableKey);
}

(function initSmartErpTables() {
  let isEnhancing = false;
  let rafPending = false;

  const enhanceAllErpTables = () => {
    if (isEnhancing) return;
    isEnhancing = true;
    try {
      document.querySelectorAll('.table-wrap table:not([data-col-enhanced]):not(.tabel-matrix)').forEach(enhanceSingleTable);
    } finally {
      isEnhancing = false;
    }
  };

  document.addEventListener('click', (e) => {
    if (Date.now() < (window._suppressNextThClickUntil || 0) && e.target.closest('th')) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  const scheduleEnhance = () => {
    if (rafPending || isEnhancing) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      enhanceAllErpTables();
    });
  };

  const attachObservers = () => {
    applyTableDensity();
    ['main-content', 'drawer-body'].forEach(id => {
      const el = document.getElementById(id);
      if (el && !el.dataset.tblObs) {
        el.dataset.tblObs = '1';
        new MutationObserver(() => {
          scheduleEnhance();
          requestAnimationFrame(autoSizeTableWraps);
        }).observe(el, { childList: true, subtree: true });
      }
    });
    let rszTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(rszTimer);
      rszTimer = setTimeout(autoSizeTableWraps, 120);
    });
    enhanceAllErpTables();
    requestAnimationFrame(autoSizeTableWraps);
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attachObservers);
  else attachObservers();
})();

// ============================================================================
// v6.0.0 (Волна 1): Единый конструктор карточки документа 1С / МойСклад
// Командная панель + Шапка + 3 вкладки (Главная | 🔗 Связанные | 💬 Обсуждение)
// ============================================================================
function renderUnifiedDocShellErp(cfg) {
  const prefix = cfg.prefix || 'udoc';
  const createItems = Array.isArray(cfg.createBasedOn) ? cfg.createBasedOn : [];
  const createDdHtml = createItems.length ? `
    <div class="ms-dd">
      <button type="button" class="btn" onclick="toggleMsDropdown(this)">➕ Создать на основании ▾</button>
      <div class="ms-dd-menu">
        ${createItems.map(it => `<button type="button" class="ms-dd-item" onclick="closeAllMsDropdowns();${it.onClick}">${it.label}</button>`).join('')}
      </div>
    </div>` : '';

  const metricsHtml = (cfg.metrics || []).map(m =>
    `<div class="doc-metric"><span class="lbl">${esc(m.label)}</span><span class="val" style="${m.color ? ('color:' + m.color) : ''}">${m.value}</span></div>`
  ).join('');

  const linkedCount = Number(cfg.linkedCount || 0);
  const chatRefType = cfg.chatRefType || '';
  const chatRefId = cfg.chatRefId || '';
  const chatTitle = cfg.chatTitle || cfg.title || '';

  const extraBtnsHtml = (cfg.extraButtons || []).map(b =>
    `<button type="button" class="btn ${b.cls || ''}" style="${b.style || ''}" onclick="${b.onClick}">${b.label}</button>`
  ).join('');

  return `
    <div style="max-width:980px;margin:0 auto">
    <div class="ms-cmdbar no-print" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding-bottom:8px;margin-bottom:8px;border-bottom:1px solid #E2E8F0">
      ${cfg.saveOnClick ? `<button type="button" class="btn btn-primary" onclick="${cfg.saveOnClick}">💾 Сохранить</button>` : ''}
      ${extraBtnsHtml}
      ${createDdHtml}
      ${cfg.printOnClick ? `<button type="button" class="btn" onclick="${cfg.printOnClick}">${cfg.printLabel || '🖨 Печать'}</button>` : ''}
      ${cfg.copyOnClick ? `<button type="button" class="btn" onclick="${cfg.copyOnClick}">📋 Копия</button>` : ''}
      ${cfg.stornoOnClick ? `<button type="button" class="btn" style="color:#DC2626;border-color:#FCA5A5;margin-left:auto" title="Отменить ошибочную запись с сохранением в истории аудита" onclick="${cfg.stornoOnClick}">🚫 Отменить</button>` : ''}
    </div>
    <div class="doc-head">
      <div>
        <div style="font-size:15.5px;font-weight:800;line-height:1.25">${esc(cfg.title || 'Документ')} ${cfg.date ? `<span style="font-weight:500;color:#64748B;font-size:12px">от ${esc(cfg.date)}</span>` : ''}</div>
        ${cfg.subtitleHtml ? `<div style="margin-top:3px;font-size:11.5px;color:#475569">${cfg.subtitleHtml}</div>` : ''}
      </div>
      ${metricsHtml ? `<div class="doc-metrics">${metricsHtml}</div>` : ''}
    </div>
    <div class="ms-tabs no-print">
      <button type="button" class="ms-tab active" data-udtab="${prefix}:main" onclick="switchUnifiedDocTabErp('${prefix}','main')">Главная</button>
      <button type="button" class="ms-tab" data-udtab="${prefix}:linked" onclick="switchUnifiedDocTabErp('${prefix}','linked')">🔗 Связанные документы (${linkedCount})</button>
      ${chatRefId ? `<button type="button" class="ms-tab" data-udtab="${prefix}:chat" onclick="switchUnifiedDocTabErp('${prefix}','chat')">💬 Обсуждение<span id="${prefix}-chat-cnt"></span></button>` : ''}
    </div>
    <div id="${prefix}-tab-main">${cfg.mainHtml || ''}</div>
    <div id="${prefix}-tab-linked" class="hidden">${cfg.linkedHtml || '<div style="padding:18px;color:#64748B;font-size:12.5px">Связанных документов не найдено</div>'}</div>
    ${chatRefId ? `<div id="${prefix}-tab-chat" class="hidden" data-ref-type="${esc(chatRefType)}" data-ref-id="${esc(chatRefId)}" data-ref-title="${esc(chatTitle)}"></div>` : ''}
    </div>
  `;
}

function switchUnifiedDocTabErp(prefix, tab) {
  document.querySelectorAll(`.ms-tab[data-udtab^="${prefix}:"]`).forEach(el => {
    el.classList.toggle('active', el.dataset.udtab === `${prefix}:${tab}`);
  });
  ['main', 'linked', 'chat'].forEach(t => {
    const pane = document.getElementById(`${prefix}-tab-${t}`);
    if (pane) pane.classList.toggle('hidden', t !== tab);
  });
  if (tab === 'chat' && typeof mountErpDocChat === 'function') {
    const box = document.getElementById(`${prefix}-tab-chat`);
    if (box) {
      const rt = box.dataset.refType || 'order';
      const rid = box.dataset.refId || '';
      const ttl = box.dataset.refTitle || rid;
      if (rid) mountErpDocChat(`${prefix}-tab-chat`, rt, rid, ttl);
    }
  }
}

function printHtmlDocumentErp(title, bodyHtml) {
  const w = window.open('', '_blank', 'width=820,height=700');
  if (!w) { alert('Разрешите всплывающие окна для печати.'); return; }
  w.document.write(`<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${esc(title)}</title>
    <style>body{font-family:Segoe UI,Arial,sans-serif;padding:24px;color:#0F172A;font-size:13px}h1{font-size:18px;margin:0 0 6px}table{width:100%;border-collapse:collapse;margin:12px 0}th,td{border:1px solid #94A3B8;padding:6px 8px;text-align:left}th{background:#F1F5F9}.meta{color:#475569;font-size:12px;margin-bottom:12px}.signs{display:flex;justify-content:space-between;margin-top:32px;gap:24px}.sign{flex:1;border-top:1px solid #334155;padding-top:4px;font-size:12px;color:#475569}@media print{button{display:none}}</style>
    </head><body>${bodyHtml}<div style="margin-top:18px"><button onclick="window.print()">🖨 Распечатать</button></div></body></html>`);
  w.document.close();
  setTimeout(() => { try { w.print(); } catch (e) {} }, 250);
}

function copyTextErp(txt, msg) {
  try {
    navigator.clipboard.writeText(txt);
    alert(msg || 'Скопировано в буфер обмена');
  } catch (e) {
    prompt('Скопируйте текст:', txt);
  }
}

boot();
