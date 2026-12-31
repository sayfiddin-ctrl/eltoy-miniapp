/* ============================================================================
 * Web ERP — Внутренний чат и уведомления (v5.9.0, Шаг 1)
 * Обсуждения внутри карточек (Заказы, Заявки на закуп), @упоминания, колокольчик 🔔
 * ============================================================================ */

const ERP_CHAT_STATE = {
  notifTimer: null,
  docPollTimer: null,
  activeDoc: null, // { containerId, refType, refId, title, messages, colleagues, pendingPhoto, selectedMentions }
  notifs: [],
  unreadCount: 0,
  colleaguesCache: null
};

function initErpChatNotifications() {
  if (ERP_CHAT_STATE.notifTimer) clearInterval(ERP_CHAT_STATE.notifTimer);
  pollErpChatNotifications();
  ERP_CHAT_STATE.notifTimer = setInterval(() => {
    if (document.visibilityState === 'visible' && STATE && STATE.uid) {
      pollErpChatNotifications();
    }
  }, 25000);
  // Deep-link из Telegram-бота (?chatRef=order:ЗК-26-00043 или purchase:ЗКП-26-00001)
  try {
    const params = new URLSearchParams(location.search);
    const chatRef = params.get('chatRef');
    if (chatRef && chatRef.includes(':')) {
      const idx = chatRef.indexOf(':');
      const refType = chatRef.slice(0, idx);
      const refId = chatRef.slice(idx + 1).trim();
      params.delete('chatRef');
      const cleanUrl = location.pathname + (params.toString() ? ('?' + params.toString()) : '') + location.hash;
      history.replaceState(null, '', cleanUrl);
      if (refId) {
        setTimeout(() => {
          if (refType === 'room') {
            window._pendingChatRoomId = refId;
            goSec('chat', true);
          } else if (refType === 'purchase') {
            openPurchaseChatDrawerErp(refId, 'Заявка ' + refId);
          } else if (typeof openOrderDrawer === 'function') {
            window._pendingOrderCardTab = 'chat';
            openOrderDrawer(refId);
          }
        }, 350);
      }
    }
  } catch (e) {}
}

async function pollErpChatNotifications() {
  try {
    const r = await rpc('getChatNotificationsV59', STATE.uid);
    if (!r || !r.ok) return;
    ERP_CHAT_STATE.notifs = Array.isArray(r.items) ? r.items : [];
    ERP_CHAT_STATE.unreadCount = Number(r.unreadCount || 0);
    renderErpNotifBadge();
    const pop = document.getElementById('erp-notif-popover');
    if (pop && !pop.classList.contains('hidden')) {
      renderErpNotifPopoverBody();
    }
  } catch (e) {}
}

function renderErpNotifBadge() {
  const badge = document.getElementById('erp-notif-badge');
  if (!badge) return;
  const sysCnt = Number((typeof STATE !== 'undefined' && STATE.notifData && STATE.notifData.total) || 0);
  const n = (ERP_CHAT_STATE.unreadCount || 0) + sysCnt;
  if (n > 0) {
    badge.textContent = n > 99 ? '99+' : String(n);
    badge.classList.remove('hidden');
  } else {
    badge.textContent = '';
    badge.classList.add('hidden');
  }
}

function toggleErpNotifPopover(ev) {
  if (ev) ev.stopPropagation();
  let pop = document.getElementById('erp-notif-popover');
  if (!pop) {
    pop = document.createElement('div');
    pop.id = 'erp-notif-popover';
    pop.className = 'hidden';
    pop.style.cssText = 'position:fixed;top:44px;right:14px;width:360px;max-width:calc(100vw - 24px);max-height:70vh;background:#fff;border:1px solid #CBD5E1;border-radius:10px;box-shadow:0 12px 30px rgba(15,23,42,0.2);z-index:1200;display:flex;flex-direction:column;overflow:hidden;color:#0F172A';
    document.body.appendChild(pop);
    document.addEventListener('click', (e) => {
      if (!pop.classList.contains('hidden') && !pop.contains(e.target) && !e.target.closest('#erp-notif-btn')) {
        pop.classList.add('hidden');
      }
    });
  }
  const willOpen = pop.classList.contains('hidden');
  pop.classList.toggle('hidden', !willOpen);
  if (willOpen) {
    renderErpNotifPopoverBody();
    pollErpChatNotifications();
    if (typeof refreshErpNotifications === 'function') refreshErpNotifications();
  }
}

function renderErpNotifPopoverBody() {
  const pop = document.getElementById('erp-notif-popover');
  if (!pop) return;
  const items = ERP_CHAT_STATE.notifs || [];
  const unread = ERP_CHAT_STATE.unreadCount || 0;
  const sysItems = (typeof STATE !== 'undefined' && STATE.notifData && Array.isArray(STATE.notifData.items)) ? STATE.notifData.items : [];
  const sysTotal = Number((typeof STATE !== 'undefined' && STATE.notifData && STATE.notifData.total) || 0);
  const allCnt = unread + sysTotal;
  const sysHtml = sysItems.length ? `
    <div style="padding:5px 12px;font-size:10.5px;font-weight:800;color:#64748B;background:#F8FAFC;border-bottom:1px solid #F1F5F9;text-transform:uppercase">⚡ Ожидают решения (${sysTotal})</div>
    ${sysItems.map(it => `
      <div onclick="document.getElementById('erp-notif-popover').classList.add('hidden');handleErpNotifClick('${esc(it.kind)}')" style="display:flex;gap:8px;align-items:flex-start;padding:8px 12px;border-bottom:1px solid #F1F5F9;cursor:pointer;background:#FFFBEB">
        <span style="font-size:15px;line-height:1.2">${esc(it.icon || '🔔')}</span>
        <div style="min-width:0;flex:1">
          <div style="font-weight:700;font-size:11.5px;color:#0F172A">${esc(it.title || '')}</div>
          ${it.sub ? `<div style="font-size:11px;color:#475569;margin-top:2px">${esc(it.sub)}</div>` : ''}
        </div>
      </div>`).join('')}` : '';
  pop.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 12px;background:#F8FAFC;border-bottom:1px solid #E2E8F0">
      <div style="font-weight:800;font-size:13px">🔔 Уведомления ${allCnt > 0 ? `<span class="badge" style="background:#DC2626;color:#fff;margin-left:4px">${allCnt}</span>` : ''}</div>
      ${unread > 0 ? `<button type="button" class="btn" style="padding:2px 8px;font-size:11px" onclick="markAllErpNotifsRead()">✓ Прочитать чат</button>` : ''}
    </div>
    <div style="overflow-y:auto;max-height:60vh">
      ${sysHtml}
      ${items.length ? `<div style="padding:5px 12px;font-size:10.5px;font-weight:800;color:#64748B;background:#F8FAFC;border-bottom:1px solid #F1F5F9;text-transform:uppercase">💬 Сообщения и @упоминания</div>` : ''}
      ${items.length === 0
        ? (sysItems.length ? '' : `<div style="padding:22px;text-align:center;color:#64748B;font-size:12px">✅ Новых уведомлений и сообщений пока нет</div>`)
        : items.map(it => `
          <div onclick="openErpNotifTarget('${esc(it.notifId)}','${esc(it.refType)}','${esc(it.refId)}','${esc(it.title)}')" style="padding:9px 12px;border-bottom:1px solid #F1F5F9;cursor:pointer;background:${it.isRead ? '#fff' : '#EFF6FF'}">
            <div style="display:flex;justify-content:space-between;gap:6px;font-size:11.5px">
              <b style="color:#0F172A">${it.refType === 'room' ? '💬' : (it.refType === 'cash' ? '💵' : (it.refType === 'purchase' ? '🛒' : (it.refType === 'stock' ? '🏭' : (it.refType === 'counterparty' ? '🏢' : (it.refType === 'service' ? '🔧' : '📦')))))} ${esc(it.title || it.refId)}</b>
              <span style="color:#64748B;font-size:10.5px;white-space:nowrap">${esc((it.createdAt || '').slice(0, 16))}</span>
            </div>
            <div style="font-size:11.5px;color:#334155;margin-top:2px"><b>${esc(it.authorName)}:</b> ${esc(it.preview)}</div>
          </div>
        `).join('')}
    </div>
  `;
}

async function markAllErpNotifsRead() {
  ERP_CHAT_STATE.unreadCount = 0;
  ERP_CHAT_STATE.notifs.forEach(x => { x.isRead = true; });
  renderErpNotifBadge();
  renderErpNotifPopoverBody();
  try { await rpc('markChatNotificationReadV59', STATE.uid, { markAll: true }); } catch (e) {}
}

async function openErpNotifTarget(notifId, refType, refId, title) {
  const pop = document.getElementById('erp-notif-popover');
  if (pop) pop.classList.add('hidden');
  const found = ERP_CHAT_STATE.notifs.find(x => x.notifId === notifId);
  if (found && !found.isRead) {
    found.isRead = true;
    ERP_CHAT_STATE.unreadCount = Math.max(0, ERP_CHAT_STATE.unreadCount - 1);
    renderErpNotifBadge();
    rpc('markChatNotificationReadV59', STATE.uid, { notifId }).catch(() => {});
  }
  if (refType === 'room') {
    window._pendingChatRoomId = refId;
    goSec('chat', true);
  } else if (refType === 'purchase') {
    openPurchaseChatDrawerErp(refId, title || ('Заявка ' + refId));
  } else if (refType === 'cash') {
    const rowNum = Number(String(refId).replace(/\D+/g, '')) || 0;
    if (rowNum && typeof openCashDocCardErp === 'function') {
      openCashDocCardErp(rowNum).then(() => { setTimeout(() => { if (typeof switchUnifiedDocTabErp === 'function') switchUnifiedDocTabErp('cd', 'chat'); }, 150); });
    } else {
      openDrawer(`<h2 style="font-size:15.5px;margin-bottom:10px">💬 ${esc(title || ('Касса ' + refId))}</h2><div id="doc-notif-chat-box"></div>`);
      mountErpDocChat('doc-notif-chat-box', 'cash', refId, title || ('Касса ' + refId));
    }
  } else if (refType === 'order' && typeof openOrderDrawer === 'function') {
    window._pendingOrderCardTab = 'chat';
    openOrderDrawer(refId);
  } else {
    openDrawer(`<h2 style="font-size:15.5px;margin-bottom:10px">💬 Обсуждение ${esc(title || refId)}</h2><div id="doc-notif-chat-box"></div>`);
    mountErpDocChat('doc-notif-chat-box', refType || 'doc', refId, title || refId);
  }
}

function stopErpDocChatPolling() {
  if (ERP_CHAT_STATE.docPollTimer) {
    clearInterval(ERP_CHAT_STATE.docPollTimer);
    ERP_CHAT_STATE.docPollTimer = null;
  }
  ERP_CHAT_STATE.activeDoc = null;
}

function formatErpChatTextHtml(text) {
  const safe = esc(text || '');
  return safe
    .replace(/(@[А-Яа-яЁёA-Za-z0-9_]+(?:\s+[А-Яа-яЁёA-Za-z0-9_]+)?)/g, '<span style="background:#DBEAFE;color:#1D4ED8;padding:0 4px;border-radius:4px;font-weight:700">$1</span>')
    .replace(/\b(ЗК-\d{2}-\d+|ZK-\d{2}-\d+|МС-\d+|#[БО]-\d+)\b/gi, function(m) {
      return '<a href="javascript:void(0)" onclick="if(typeof openOrderDrawer===\'function\')openOrderDrawer(\'' + m + '\')" style="color:#1D4ED8;font-weight:800;text-decoration:underline">' + m + '</a>';
    })
    .replace(/\bКАС-(\d+)\b/gi, '<a href="javascript:void(0)" onclick="if(typeof openCashDocCardErp===\'function\')openCashDocCardErp($1)" style="color:#166534;font-weight:800;text-decoration:underline">КАС-$1</a>')
    .replace(/\n/g, '<br>');
}

async function mountErpDocChat(containerId, refType, refId, title) {
  const box = document.getElementById(containerId);
  if (!box) return;
  stopErpDocChatPolling();

  const ctx = {
    containerId,
    refType: refType || 'order',
    refId: String(refId || '').trim(),
    title: title || (refType === 'purchase' ? ('Заявка ' + refId) : ('Заказ ' + refId)),
    messages: [],
    colleagues: ERP_CHAT_STATE.colleaguesCache || [],
    pendingPhoto: null,
    selectedMentions: []
  };
  ERP_CHAT_STATE.activeDoc = ctx;

  box.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:8px">
      <div id="ec-feed" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:10px;min-height:220px;max-height:46vh;overflow-y:auto;display:flex;flex-direction:column;gap:8px">
        <div style="text-align:center;color:#64748B;font-size:12px;padding:24px">⏳ Загружаю обсуждение...</div>
      </div>
      <div id="ec-mention-menu" class="hidden" style="background:#fff;border:1px solid #93C5FD;border-radius:8px;box-shadow:0 4px 12px rgba(15,23,42,0.12);max-height:150px;overflow-y:auto;padding:4px"></div>
      <div id="ec-photo-preview" class="hidden" style="display:flex;align-items:center;gap:8px;background:#EFF6FF;border:1px solid #BFDBFE;border-radius:6px;padding:4px 8px;font-size:11.5px"></div>
      <div style="display:flex;gap:6px;align-items:flex-end">
        <div style="flex:1;display:flex;flex-direction:column;gap:4px">
          <textarea id="ec-input" class="inp" rows="2" style="width:100%;resize:vertical;font-size:12.5px" placeholder="Напишите сообщение… @Имя — упомянуть (Enter — отправить, Shift+Enter — перенос)" oninput="onErpChatInputChange(this)" onkeydown="if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();sendErpDocChatMsg();}"></textarea>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn" style="padding:3px 8px;font-size:11px" onclick="toggleErpMentionMenuForce()">@ Упомянуть коллегу</button>
            <label class="btn" style="padding:3px 8px;font-size:11px;cursor:pointer;margin:0">📎 Фото/чек<input type="file" accept="image/*" style="display:none" onchange="onErpChatPhotoPick(this)"></label>
            <span style="font-size:11px;color:#64748B">Упомянутый коллега получит пуш в Telegram</span>
          </div>
        </div>
        <button type="button" id="ec-send-btn" class="btn btn-primary" style="height:56px;padding:0 16px;font-weight:700" onclick="sendErpDocChatMsg()">Отправить</button>
      </div>
    </div>
  `;

  await refreshErpDocChat(true);
  ERP_CHAT_STATE.docPollTimer = setInterval(() => {
    if (document.visibilityState === 'visible' && document.getElementById('ec-feed') && ERP_CHAT_STATE.activeDoc === ctx) {
      refreshErpDocChat(false);
    } else if (!document.getElementById('ec-feed')) {
      stopErpDocChatPolling();
    }
  }, 9000);
}

async function refreshErpDocChat(scrollToBottom) {
  const ctx = ERP_CHAT_STATE.activeDoc;
  if (!ctx) return;
  try {
    const r = await rpc('getDocChatV59', STATE.uid, { refType: ctx.refType, refId: ctx.refId, markRead: true });
    if (!r || !r.ok || ERP_CHAT_STATE.activeDoc !== ctx) return;
    ctx.messages = Array.isArray(r.messages) ? r.messages : [];
    if (Array.isArray(r.colleagues) && r.colleagues.length) {
      ctx.colleagues = r.colleagues;
      ERP_CHAT_STATE.colleaguesCache = r.colleagues;
    }
    renderErpDocChatFeed(scrollToBottom);
    const cntEl = document.getElementById('oc-chat-cnt');
    if (cntEl && ctx.refType === 'order') {
      cntEl.textContent = ctx.messages.length ? ` (${ctx.messages.length})` : '';
    }
    pollErpChatNotifications();
  } catch (e) {
    const feed = document.getElementById('ec-feed');
    if (feed && !ctx.messages.length) {
      feed.innerHTML = `<div style="color:#DC2626;font-size:12px;padding:12px">Ошибка загрузки чата: ${esc(e.message)}</div>`;
    }
  }
}

function renderErpDocChatFeed(scrollToBottom) {
  const feed = document.getElementById('ec-feed');
  const ctx = ERP_CHAT_STATE.activeDoc;
  if (!feed || !ctx) return;
  const msgs = ctx.messages || [];
  if (!msgs.length) {
    feed.innerHTML = `<div style="text-align:center;color:#64748B;font-size:12px;padding:28px">Пока сообщений нет. Напишите первым — например, упомяните коллегу через <b>@Имя</b>.</div>`;
    return;
  }
  const nearBottom = scrollToBottom || (feed.scrollHeight - feed.scrollTop - feed.clientHeight < 60);
  feed.innerHTML = msgs.map(m => {
    const mine = !!m.isMine;
    return `
      <div style="display:flex;flex-direction:column;align-items:${mine ? 'flex-end' : 'flex-start'}">
        <div style="max-width:82%;background:${mine ? '#DBEAFE' : '#FFFFFF'};border:1px solid ${mine ? '#93C5FD' : '#E2E8F0'};border-radius:10px;padding:7px 10px;box-shadow:0 1px 2px rgba(15,23,42,0.04)">
          <div style="display:flex;justify-content:space-between;gap:10px;font-size:10.5px;color:#475569;margin-bottom:3px">
            <b>${esc(m.authorName)}${m.authorRole ? ` <span style="font-weight:500;color:#64748B">(${esc(m.authorRole)})</span>` : ''}</b>
            <span style="white-space:nowrap;color:#64748B">${esc((m.createdAt || '').slice(0, 16))}</span>
          </div>
          ${m.text ? `<div style="font-size:12.5px;color:#0F172A;line-height:1.4;word-break:break-word">${formatErpChatTextHtml(m.text)}</div>` : ''}
          ${m.attachmentUrl ? `<div style="margin-top:5px"><a href="${esc(m.attachmentUrl)}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:700;color:#1D4ED8;text-decoration:none">📎 ${esc(m.attachmentName || 'Открыть вложение')}</a></div>` : ''}
        </div>
      </div>
    `;
  }).join('');
  if (nearBottom) feed.scrollTop = feed.scrollHeight;
}

function onErpChatInputChange(el) {
  const val = el.value || '';
  const pos = el.selectionStart || val.length;
  const before = val.slice(0, pos);
  const m = before.match(/@([А-Яа-яЁёA-Za-z0-9_]*)$/);
  if (m) {
    showErpMentionMenu(m[1] || '');
  } else {
    const menu = document.getElementById('ec-mention-menu');
    if (menu) menu.classList.add('hidden');
  }
}

function toggleErpMentionMenuForce() {
  const menu = document.getElementById('ec-mention-menu');
  if (!menu) return;
  if (!menu.classList.contains('hidden')) {
    menu.classList.add('hidden');
    return;
  }
  showErpMentionMenu('');
}

function showErpMentionMenu(query) {
  const menu = document.getElementById('ec-mention-menu');
  const ctx = ERP_CHAT_STATE.activeDoc;
  if (!menu || !ctx) return;
  const q = String(query || '').trim().toLowerCase();
  const list = (ctx.colleagues || []).filter(c => !q || c.fio.toLowerCase().includes(q) || (c.role || '').toLowerCase().includes(q)).slice(0, 12);
  if (!list.length) {
    menu.classList.add('hidden');
    return;
  }
  menu.innerHTML = list.map(c => `
    <div onclick="pickErpMention('${esc(c.uid)}','${esc(c.fio)}')" style="padding:5px 8px;border-radius:6px;cursor:pointer;display:flex;justify-content:space-between;align-items:center;font-size:12px" onmouseover="this.style.background='#EFF6FF'" onmouseout="this.style.background=''">
      <span><b>@${esc(c.fio)}</b> <span style="color:#64748B;font-size:11px">(${esc(c.role || c.branch || '')})</span></span>
      <span style="font-size:10.5px;color:${c.hasTg ? '#059669' : '#94A3B8'}">${c.hasTg ? '✈️ TG' : 'в системе'}</span>
    </div>
  `).join('');
  menu.classList.remove('hidden');
}

function pickErpMention(uid, fio) {
  const inp = document.getElementById('ec-input');
  const ctx = ERP_CHAT_STATE.activeDoc;
  if (!inp || !ctx) return;
  const val = inp.value || '';
  const pos = inp.selectionStart || val.length;
  const before = val.slice(0, pos);
  const after = val.slice(pos);
  const tag = '@' + fio + ' ';
  const replaced = before.match(/@[А-Яа-яЁёA-Za-z0-9_]*$/)
    ? before.replace(/@[А-Яа-яЁёA-Za-z0-9_]*$/, tag)
    : (before + (before && !/\s$/.test(before) ? ' ' : '') + tag);
  inp.value = replaced + after;
  inp.focus();
  if (uid && !ctx.selectedMentions.some(x => x.uid === uid)) {
    ctx.selectedMentions.push({ uid, fio });
  }
  const menu = document.getElementById('ec-mention-menu');
  if (menu) menu.classList.add('hidden');
}

function onErpChatPhotoPick(fileInput) {
  const ctx = ERP_CHAT_STATE.activeDoc;
  if (!ctx || !fileInput || !fileInput.files || !fileInput.files[0]) return;
  const f = fileInput.files[0];
  if (f.size > 3600000) {
    alert('Файл слишком большой (максимум 3.5 МБ).');
    fileInput.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    ctx.pendingPhoto = { base64: reader.result, name: f.name };
    const pv = document.getElementById('ec-photo-preview');
    if (pv) {
      pv.innerHTML = `<span>📎 <b>${esc(f.name)}</b></span> <button type="button" class="btn" style="padding:1px 6px;font-size:11px;margin-left:auto" onclick="clearErpChatPhoto()">✕ Убрать</button>`;
      pv.classList.remove('hidden');
    }
  };
  reader.readAsDataURL(f);
}

function clearErpChatPhoto() {
  const ctx = ERP_CHAT_STATE.activeDoc;
  if (ctx) ctx.pendingPhoto = null;
  const pv = document.getElementById('ec-photo-preview');
  if (pv) { pv.innerHTML = ''; pv.classList.add('hidden'); }
}

async function sendErpDocChatMsg() {
  const ctx = ERP_CHAT_STATE.activeDoc;
  const inp = document.getElementById('ec-input');
  const btn = document.getElementById('ec-send-btn');
  if (!ctx || !inp) return;
  const text = (inp.value || '').trim();
  const photo = ctx.pendingPhoto;
  if (!text && !photo) return;

  if (btn) { btn.disabled = true; btn.textContent = '⏳'; }
  try {
    const r = await rpc('sendDocChatMessageV59', STATE.uid, {
      refType: ctx.refType,
      refId: ctx.refId,
      title: ctx.title,
      text: text,
      mentions: ctx.selectedMentions,
      photoBase64: photo ? photo.base64 : '',
      photoName: photo ? photo.name : ''
    });
    if (!r || !r.ok) {
      alert((r && r.message) || 'Не удалось отправить сообщение');
      return;
    }
    inp.value = '';
    ctx.selectedMentions = [];
    clearErpChatPhoto();
    if (r.messageObj) {
      ctx.messages.push(r.messageObj);
      renderErpDocChatFeed(true);
    }
    const cntEl = document.getElementById('oc-chat-cnt');
    if (cntEl && ctx.refType === 'order') {
      cntEl.textContent = ` (${r.totalCount || ctx.messages.length})`;
    }
  } catch (e) {
    alert('Ошибка отправки: ' + e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Отправить'; }
  }
}

function openPurchaseChatDrawerErp(reqIdVal, title) {
  openDrawer(`
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
      <h2 style="font-size:15.5px;margin:0">💬 Обсуждение заявки ${esc(reqIdVal)}</h2>
      <span style="font-size:12px;color:#64748B">${esc(title || '')}</span>
    </div>
    <div id="purchase-chat-box"></div>
  `);
  mountErpDocChat('purchase-chat-box', 'purchase', reqIdVal, 'Заявка ' + reqIdVal + (title ? (' — ' + title) : ''));
}

// ============================================================================
// v6.2.0 (Волна 3 / Чат Шаг 2): Раздел «💬 Чат команды» (Каналы + 1-на-1 + Тихий архив Админа)
// ============================================================================
const ERP_CHAT_WS = {
  tab: 'channels',
  data: null,
  auditRooms: [],
  activeRoom: null,
  messages: [],
  pendingPhoto: null,
  selectedMentions: [],
  pollTimer: null
};

async function renderChatSectionErp(main) {
  main = resolveSecPane(main, 'chat');
  const alreadyMounted = Boolean(document.getElementById('cws-room-list') && document.getElementById('cws-feed'));
  if (!alreadyMounted) {
    if (ERP_CHAT_WS.pollTimer) { clearInterval(ERP_CHAT_WS.pollTimer); ERP_CHAT_WS.pollTimer = null; }
    main.innerHTML = `<div style="padding:30px;text-align:center;color:#64748B">⏳ Загружаю чат команды...</div>`;
  }
  const r = await rpc('getChatWorkspaceV59', STATE.uid);
  if (!r || !r.ok) {
    if (!alreadyMounted) main.innerHTML = `<div class="card" style="color:#DC2626">${esc((r && r.message) || 'Ошибка загрузки чата')}</div>`;
    return;
  }
  ERP_CHAT_WS.data = r;
  ERP_CHAT_STATE.colleaguesCache = r.colleagues || [];

  if (alreadyMounted) {
    renderErpChatWsRoomList();
    if (window._pendingChatRoomId) {
      const rid = window._pendingChatRoomId;
      window._pendingChatRoomId = null;
      if (rid.startsWith('dm:')) ERP_CHAT_WS.tab = 'dms';
      else if (rid.startsWith('ch:')) ERP_CHAT_WS.tab = 'channels';
      else ERP_CHAT_WS.tab = 'docs';
      document.querySelectorAll('[data-cwtab]').forEach(el => el.classList.toggle('active', el.dataset.cwtab === ERP_CHAT_WS.tab));
      renderErpChatWsRoomList();
      openErpChatWsRoom(rid, '', false);
    } else if (ERP_CHAT_WS.activeRoomId) {
      refreshErpWsMessages(false);
    }
    return;
  }

  main.innerHTML = `
    <div style="display:grid;grid-template-columns:300px 1fr;gap:10px;height:calc(100vh - 68px);min-height:460px">
      <div class="card" style="margin:0;padding:8px;display:flex;flex-direction:column;overflow:hidden">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px">
          <b style="font-size:14px">💬 Чат команды</b>
          <button type="button" class="btn btn-primary" style="padding:3px 8px;font-size:11px" onclick="openNewDmPickerErp()">➕ Личка</button>
        </div>
        <div style="display:flex;gap:4px;margin-bottom:6px;flex-wrap:wrap">
          <button type="button" class="chip ${ERP_CHAT_WS.tab==='channels'?'active':''}" data-cwtab="channels" onclick="switchErpChatWsTab('channels')">Каналы</button>
          <button type="button" class="chip ${ERP_CHAT_WS.tab==='dms'?'active':''}" data-cwtab="dms" onclick="switchErpChatWsTab('dms')">1-на-1</button>
          <button type="button" class="chip ${ERP_CHAT_WS.tab==='docs'?'active':''}" data-cwtab="docs" onclick="switchErpChatWsTab('docs')">Документы</button>
          ${r.isAuditAdmin ? `<button type="button" class="chip ${ERP_CHAT_WS.tab==='audit'?'active':''}" data-cwtab="audit" onclick="switchErpChatWsTab('audit')" title="Тихий просмотр всех переписок (только Админ)">🔍 Архив</button>` : ''}
        </div>
        <div id="cws-audit-search" class="${ERP_CHAT_WS.tab==='audit'?'':'hidden'}" style="margin-bottom:6px">
          <input id="cws-audit-q" class="inp" style="width:100%;font-size:11.5px" placeholder="Поиск по сотруднику или тексту..." oninput="loadErpAuditChatsList()">
        </div>
        <div id="cws-room-list" style="flex:1;overflow-y:auto"></div>
      </div>

      <div class="card" style="margin:0;padding:10px;display:flex;flex-direction:column;overflow:hidden">
        <div id="cws-room-head" style="padding-bottom:7px;margin-bottom:7px;border-bottom:1px solid #E2E8F0;display:flex;justify-content:space-between;align-items:center">
          <b>Выберите чат слева</b>
        </div>
        <div id="cws-feed" style="flex:1;overflow-y:auto;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:7px">
          <div style="text-align:center;color:#64748B;font-size:12.5px;padding:40px">Выберите канал отдела или коллегу слева, чтобы начать переписку.<br>Номера заказов (<b>МС-02657</b>, <b>ЗК-26-00044</b>) и кассы (<b>КАС-1147</b>) становятся кликабельными ссылками!</div>
        </div>
        <div id="cws-composer" class="hidden" style="margin-top:8px">
          <div id="cws-mention-menu" class="hidden" style="background:#fff;border:1px solid #93C5FD;border-radius:8px;max-height:140px;overflow-y:auto;padding:4px;margin-bottom:4px"></div>
          <div id="cws-photo-pv" class="hidden" style="background:#EFF6FF;border:1px solid #BFDBFE;border-radius:6px;padding:4px 8px;font-size:11.5px;margin-bottom:4px;display:flex;align-items:center;justify-content:space-between"></div>
          <div style="display:flex;gap:6px;align-items:flex-end">
            <div style="flex:1;display:flex;flex-direction:column;gap:4px">
              <textarea id="cws-input" class="inp" rows="2" style="width:100%;resize:none;font-size:12.5px" placeholder="Сообщение… @Имя — упомянуть (Enter — отправить, Shift+Enter — перенос)" oninput="onErpWsInputChange(this)" onkeydown="if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();sendErpWsMsg();}"></textarea>
              <div style="display:flex;gap:6px;align-items:center">
                <button type="button" class="btn" style="padding:2px 8px;font-size:11px" onclick="showErpWsMentionMenu('')">@ Коллега</button>
                <label class="btn" style="padding:2px 8px;font-size:11px;cursor:pointer;margin:0">📎 Фото<input type="file" accept="image/*" style="display:none" onchange="onErpWsPhotoPick(this)"></label>
              </div>
            </div>
            <button type="button" id="cws-send-btn" class="btn btn-primary" style="height:54px;padding:0 16px;font-weight:700" onclick="sendErpWsMsg()">Отправить</button>
          </div>
        </div>
      </div>
    </div>
  `;

  renderErpChatWsRoomList();

  if (window._pendingChatRoomId) {
    const rid = window._pendingChatRoomId;
    window._pendingChatRoomId = null;
    if (rid.startsWith('dm:')) ERP_CHAT_WS.tab = 'dms';
    else if (rid.startsWith('ch:')) ERP_CHAT_WS.tab = 'channels';
    else ERP_CHAT_WS.tab = 'docs';
    switchErpChatWsTab(ERP_CHAT_WS.tab);
    openErpChatWsRoom(rid, rid, false);
  } else if (r.channels && r.channels.length) {
    openErpChatWsRoom(r.channels[0].roomId, r.channels[0].title, false);
  }

  ERP_CHAT_WS.pollTimer = setInterval(() => {
    if (document.visibilityState === 'visible' && STATE.sec === 'chat' && ERP_CHAT_WS.activeRoom && !ERP_CHAT_WS.activeRoom.silentAudit) {
      refreshErpChatWsMessages(false);
    } else if (STATE.sec !== 'chat') {
      clearInterval(ERP_CHAT_WS.pollTimer);
      ERP_CHAT_WS.pollTimer = null;
    }
  }, 8500);
}

function switchErpChatWsTab(tab) {
  ERP_CHAT_WS.tab = tab;
  document.querySelectorAll('[data-cwtab]').forEach(el => el.classList.toggle('active', el.dataset.cwtab === tab));
  const as = document.getElementById('cws-audit-search');
  if (as) as.classList.toggle('hidden', tab !== 'audit');
  if (tab === 'audit') loadErpAuditChatsList();
  else renderErpChatWsRoomList();
}

async function loadErpAuditChatsList() {
  const box = document.getElementById('cws-room-list');
  if (!box) return;
  box.innerHTML = `<div style="padding:14px;color:#64748B;font-size:12px">⏳ Загружаю архив...</div>`;
  const q = (document.getElementById('cws-audit-q') || {}).value || '';
  const r = await rpc('adminListAllChatsV59', STATE.uid, { q });
  if (!r || !r.ok) { box.innerHTML = `<div style="color:#DC2626;padding:10px;font-size:12px">${esc((r && r.message) || 'Нет доступа')}</div>`; return; }
  ERP_CHAT_WS.auditRooms = r.rooms || [];
  renderErpChatWsRoomList();
}

function renderErpChatWsRoomList() {
  const box = document.getElementById('cws-room-list');
  const d = ERP_CHAT_WS.data;
  if (!box || !d) return;
  const tab = ERP_CHAT_WS.tab;
  const list = tab === 'channels' ? (d.channels || [])
    : (tab === 'dms' ? (d.dms || [])
    : (tab === 'docs' ? (d.docRooms || []) : (ERP_CHAT_WS.auditRooms || [])));
  const isSilent = tab === 'audit';

  if (!list.length) {
    box.innerHTML = `<div style="padding:16px;text-align:center;color:#64748B;font-size:12px">${tab === 'dms' ? 'Личных чатов пока нет.<br>Нажмите <b>➕ Личка</b> сверху.' : 'Пусто'}</div>`;
    return;
  }
  const activeId = ERP_CHAT_WS.activeRoom ? ERP_CHAT_WS.activeRoom.roomId : '';
  box.innerHTML = list.map(it => {
    const icon = it.type === 'channel' ? '#' : (it.type === 'dm' ? '👤' : '📄');
    const isAct = it.roomId === activeId;
    return `<div onclick="openErpChatWsRoom('${esc(it.roomId)}','${esc(it.title).replace(/'/g, "\\'")}',${isSilent})" style="padding:8px;border-radius:8px;cursor:pointer;margin-bottom:4px;border:1px solid ${isAct ? '#93C5FD' : '#F1F5F9'};background:${isAct ? '#EFF6FF' : '#fff'}">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
        <b style="font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${it.type === 'channel' ? '' : (icon + ' ')}${esc(it.title)}</b>
        ${it.unread > 0 ? `<span class="badge" style="background:#DC2626;color:#fff;font-size:10px">${it.unread}</span>` : `<span style="font-size:10px;color:#94A3B8;white-space:nowrap">${esc((it.lastMsgAt || '').slice(0, 16))}</span>`}
      </div>
      <div style="font-size:11px;color:#64748B;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px">${it.lastMsgPreview ? (esc(it.lastMsgAuthor ? (it.lastMsgAuthor + ': ') : '') + esc(it.lastMsgPreview)) : esc(it.desc || 'Нет сообщений')}</div>
    </div>`;
  }).join('');
}

function openNewDmPickerErp() {
  const cols = (ERP_CHAT_WS.data && ERP_CHAT_WS.data.colleagues) || [];
  openDrawer(`<div style="max-width:520px;margin:0 auto">
    <h2 style="font-size:15.5px;margin-bottom:10px">💬 Написать коллеге (1-на-1)</h2>
    <div style="display:flex;flex-direction:column;gap:5px">
      ${cols.map(c => `<div onclick="closeDrawer();startErpDmWith('${esc(c.uid)}','${esc(c.fio).replace(/'/g, "\\'")}')" style="padding:8px 10px;border:1px solid #E2E8F0;border-radius:8px;cursor:pointer;display:flex;justify-content:space-between;align-items:center" onmouseover="this.style.background='#EFF6FF'" onmouseout="this.style.background=''">
        <div><b>${esc(c.fio)}</b><div style="font-size:11px;color:#64748B">${esc(c.role || '')}${c.branch ? (' • ' + esc(c.branch)) : ''}</div></div>
        <span style="font-size:11px;color:${c.hasTg ? '#059669' : '#94A3B8'}">${c.hasTg ? '✈️ TG' : 'в системе'}</span>
      </div>`).join('')}
    </div>
  </div>`);
}

function startErpDmWith(peerUid, peerFio) {
  const myUid = (ERP_CHAT_WS.data && ERP_CHAT_WS.data.actorUid) || String(STATE.uid);
  const a = String(myUid), b = String(peerUid);
  const rid = 'dm:' + (a < b ? (a + '_' + b) : (b + '_' + a));
  ERP_CHAT_WS.tab = 'dms';
  switchErpChatWsTab('dms');
  openErpChatWsRoom(rid, peerFio, false, peerUid);
}

async function openErpChatWsRoom(roomId, title, silentAudit, peerUid) {
  ERP_CHAT_WS.activeRoom = { roomId, title, silentAudit: !!silentAudit, peerUid: peerUid || '' };
  ERP_CHAT_WS.pendingPhoto = null;
  ERP_CHAT_WS.selectedMentions = [];
  renderErpChatWsRoomList();

  const head = document.getElementById('cws-room-head');
  const comp = document.getElementById('cws-composer');
  if (head) {
    head.innerHTML = `<div><b style="font-size:14px">${esc(title)}</b>${silentAudit ? ' <span class="badge" style="background:#FEF3C7;color:#92400E">🔒 Тихий просмотр (участникам не видно)</span>' : ''}</div>
      <button type="button" class="btn" style="padding:3px 8px;font-size:11px" onclick="refreshErpChatWsMessages(true)">🔄 Обновить</button>`;
  }
  if (comp) comp.classList.toggle('hidden', !!silentAudit);
  const feed = document.getElementById('cws-feed');
  if (feed) feed.innerHTML = `<div style="text-align:center;color:#64748B;font-size:12px;padding:24px">⏳ Загружаю сообщения...</div>`;
  await refreshErpChatWsMessages(true);
}

async function refreshErpChatWsMessages(scrollBottom) {
  const rm = ERP_CHAT_WS.activeRoom;
  if (!rm) return;
  try {
    const r = rm.silentAudit
      ? await rpc('adminReadChatSilentV59', STATE.uid, { roomId: rm.roomId })
      : await rpc('getChatRoomMessagesV59', STATE.uid, { roomId: rm.roomId, peerUid: rm.peerUid, markRead: true });
    if (!r || !r.ok || ERP_CHAT_WS.activeRoom !== rm) return;
    ERP_CHAT_WS.messages = r.messages || [];
    renderErpChatWsFeed(scrollBottom);
    if (!rm.silentAudit) pollErpChatNotifications();
  } catch (e) {}
}

function renderErpChatWsFeed(scrollBottom) {
  const feed = document.getElementById('cws-feed');
  if (!feed) return;
  const msgs = ERP_CHAT_WS.messages || [];
  if (!msgs.length) {
    feed.innerHTML = `<div style="text-align:center;color:#64748B;font-size:12px;padding:30px">Сообщений пока нет. Напишите первым!</div>`;
    return;
  }
  feed.innerHTML = msgs.map(m => {
    const mine = !!m.isMine;
    return `<div style="display:flex;flex-direction:column;align-items:${mine ? 'flex-end' : 'flex-start'}">
      <div style="max-width:78%;background:${mine ? '#DBEAFE' : '#FFFFFF'};border:1px solid ${mine ? '#93C5FD' : '#E2E8F0'};border-radius:10px;padding:7px 10px">
        <div style="display:flex;justify-content:space-between;gap:10px;font-size:10.5px;color:#475569;margin-bottom:3px">
          <b>${esc(m.authorName)}${m.authorRole ? ` <span style="font-weight:500;color:#64748B">(${esc(m.authorRole)})</span>` : ''}</b>
          <span style="white-space:nowrap;color:#64748B">${esc(m.createdAt || '')}</span>
        </div>
        ${m.text ? `<div style="font-size:12.5px;color:#0F172A;line-height:1.4;word-break:break-word">${formatErpChatTextHtml(m.text)}</div>` : ''}
        ${m.attachmentUrl ? `<div style="margin-top:5px"><a href="${esc(m.attachmentUrl)}" target="_blank" rel="noopener" style="font-size:11.5px;font-weight:700;color:#1D4ED8;text-decoration:none">📎 ${esc(m.attachmentName || 'Вложение')}</a></div>` : ''}
      </div>
    </div>`;
  }).join('');
  if (scrollBottom) feed.scrollTop = feed.scrollHeight;
}

function onErpWsInputChange(el) {
  const val = el.value || '';
  const pos = el.selectionStart || val.length;
  const m = val.slice(0, pos).match(/@([А-Яа-яЁёA-Za-z0-9_]*)$/);
  if (m) showErpWsMentionMenu(m[1] || '');
  else { const menu = document.getElementById('cws-mention-menu'); if (menu) menu.classList.add('hidden'); }
}

function showErpWsMentionMenu(query) {
  const menu = document.getElementById('cws-mention-menu');
  if (!menu) return;
  const q = String(query || '').trim().toLowerCase();
  const list = (ERP_CHAT_STATE.colleaguesCache || []).filter(c => !q || c.fio.toLowerCase().includes(q)).slice(0, 10);
  if (!list.length) { menu.classList.add('hidden'); return; }
  menu.innerHTML = list.map(c => `<div onclick="pickErpWsMention('${esc(c.uid)}','${esc(c.fio).replace(/'/g, "\\'")}')" style="padding:5px 8px;border-radius:6px;cursor:pointer;font-size:12px" onmouseover="this.style.background='#EFF6FF'" onmouseout="this.style.background=''"><b>@${esc(c.fio)}</b> <span style="color:#64748B;font-size:11px">(${esc(c.role || '')})</span></div>`).join('');
  menu.classList.remove('hidden');
}

function pickErpWsMention(uid, fio) {
  const inp = document.getElementById('cws-input');
  if (!inp) return;
  const val = inp.value || '', pos = inp.selectionStart || val.length;
  const before = val.slice(0, pos), after = val.slice(pos), tag = '@' + fio + ' ';
  inp.value = (before.match(/@[А-Яа-яЁёA-Za-z0-9_]*$/) ? before.replace(/@[А-Яа-яЁёA-Za-z0-9_]*$/, tag) : (before + (before && !/\s$/.test(before) ? ' ' : '') + tag)) + after;
  inp.focus();
  if (uid && !ERP_CHAT_WS.selectedMentions.some(x => x.uid === uid)) ERP_CHAT_WS.selectedMentions.push({ uid, fio });
  const menu = document.getElementById('cws-mention-menu');
  if (menu) menu.classList.add('hidden');
}

function onErpWsPhotoPick(fileInput) {
  if (!fileInput || !fileInput.files || !fileInput.files[0]) return;
  const f = fileInput.files[0];
  if (f.size > 3600000) { alert('Максимум 3.5 МБ'); fileInput.value = ''; return; }
  const rd = new FileReader();
  rd.onload = () => {
    ERP_CHAT_WS.pendingPhoto = { base64: rd.result, name: f.name };
    const pv = document.getElementById('cws-photo-pv');
    if (pv) { pv.innerHTML = `<span>📎 ${esc(f.name)}</span><button type="button" class="btn" style="padding:1px 6px;font-size:11px" onclick="ERP_CHAT_WS.pendingPhoto=null;document.getElementById('cws-photo-pv').classList.add('hidden')">✕</button>`; pv.classList.remove('hidden'); }
  };
  rd.readAsDataURL(f);
}

async function sendErpWsMsg() {
  const rm = ERP_CHAT_WS.activeRoom;
  const inp = document.getElementById('cws-input');
  const btn = document.getElementById('cws-send-btn');
  if (!rm || rm.silentAudit || !inp) return;
  const text = (inp.value || '').trim();
  const photo = ERP_CHAT_WS.pendingPhoto;
  if (!text && !photo) return;
  if (btn) { btn.disabled = true; btn.textContent = '⏳'; }
  try {
    const r = await rpc('sendChatRoomMessageV59', STATE.uid, {
      roomId: rm.roomId, peerUid: rm.peerUid, title: rm.title, text,
      mentions: ERP_CHAT_WS.selectedMentions,
      photoBase64: photo ? photo.base64 : '', photoName: photo ? photo.name : ''
    });
    if (!r || !r.ok) { alert((r && r.message) || 'Ошибка отправки'); return; }
    inp.value = '';
    ERP_CHAT_WS.selectedMentions = [];
    ERP_CHAT_WS.pendingPhoto = null;
    const pv = document.getElementById('cws-photo-pv');
    if (pv) pv.classList.add('hidden');
    if (r.messageObj) { ERP_CHAT_WS.messages.push(r.messageObj); renderErpChatWsFeed(true); }
  } catch (e) { alert('Ошибка: ' + e.message); }
  finally { if (btn) { btn.disabled = false; btn.textContent = 'Отправить'; } }
}
