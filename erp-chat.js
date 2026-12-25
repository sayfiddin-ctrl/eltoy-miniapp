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
          if (refType === 'purchase') {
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
              <b style="color:#0F172A">${it.refType === 'purchase' ? '🛒' : '📦'} ${esc(it.title || it.refId)}</b>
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
  if (refType === 'purchase') {
    openPurchaseChatDrawerErp(refId, title || ('Заявка ' + refId));
  } else if (refType === 'cash') {
    const rowNum = Number(String(refId).replace(/\D+/g, '')) || 0;
    if (rowNum && typeof openCashDocCardErp === 'function') {
      openCashDocCardErp(rowNum).then(() => { setTimeout(() => { if (typeof switchUnifiedDocTabErp === 'function') switchUnifiedDocTabErp('cd', 'chat'); }, 150); });
    }
  } else if (refType === 'stock') {
    openDrawer(`<h2 style="font-size:15.5px;margin-bottom:10px">💬 Обсуждение ${esc(title || refId)}</h2><div id="stock-notif-chat-box"></div>`);
    mountErpDocChat('stock-notif-chat-box', 'stock', refId, title || ('Склад ' + refId));
  } else if (typeof openOrderDrawer === 'function') {
    window._pendingOrderCardTab = 'chat';
    openOrderDrawer(refId);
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
          <textarea id="ec-input" class="inp" rows="2" style="width:100%;resize:vertical;font-size:12.5px" placeholder="Напишите сообщение… Введите @ чтобы упомянуть коллегу (Ctrl+Enter — отправить)" oninput="onErpChatInputChange(this)" onkeydown="if((event.ctrlKey||event.metaKey)&&event.key==='Enter'){event.preventDefault();sendErpDocChatMsg();}"></textarea>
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
