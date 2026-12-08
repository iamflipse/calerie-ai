/* Calerie.ai Group: Real, Live, End-to-End Encrypted Group Sync (AES-256-GCM over public Nostr relays).
   - Zero accounts, zero passwords, $0 forever, zero hosting.
   - Up to 60+ people scan one QR code to share live Steps, Sunlight, Protein, Streaks, Cheers & Meals.
   - Relays see ONLY AES-256 ciphertext; blood work NEVER leaves your phone. */
'use strict';

const APP_SHARE_BASE = 'https://iamflipse.github.io/calerie-ai/app/';
let _syncBusy = false;

function renderQrSvg(text) {
  try {
    if (typeof window.qrcode !== 'function') return '';
    const qr = window.qrcode(0, 'M');
    qr.addData(String(text));
    qr.make();
    return qr.createSvgTag({ scalable: true, margin: 2 });
  } catch (e) { return ''; }
}

function b64uEncode(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64uDecode(str) {
  let s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function shareOrCopy(title, text, url) {
  try {
    if (navigator.share) {
      await navigator.share(url ? { title, text, url } : { title, text });
      return true;
    }
  } catch (e) {}
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(url ? `${text}\n${url}` : text);
      toast('Copied to clipboard');
      return true;
    }
  } catch (e) {}
  toast('Ready to share');
  return false;
}

const GROUP_COLORS = ['#FF6B2C', '#0E9F9E', '#7C5CD6', '#3B82F6', '#16803C', '#D45C9C'];

function ensureDisplayName() {
  return new Promise(resolve => {
    const cur = (S.profile && S.profile.name || '').trim();
    if (cur && cur.toLowerCase() !== 'me') return resolve(cur);
    let pickColor = (S.profile && S.profile.color) || GROUP_COLORS[0];
    const sh = openSheet(`<h2>What should your group call you?</h2>
      <p class="note" style="margin:0 0 12px">Your first name or nickname shows up on Today’s Board and Leaderboards so everyone knows who’s who.</p>
      <input class="inp" id="dninp" placeholder="e.g. Steve, Sarah, Jordan" maxlength="32" style="height:48px;font-size:16px">
      <div style="display:flex;gap:10px;margin:14px 0 16px;justify-content:center">${GROUP_COLORS.map(c =>
        `<button type="button" data-col="${c}" style="width:34px;height:34px;border-radius:50%;background:${c};border:3px solid ${c === pickColor ? '#111316' : 'transparent'}"></button>`
      ).join('')}</div>
      <button class="btn" id="dnsave">Continue</button>`, { panel: true });
    setTimeout(() => $('#dninp', sh) && $('#dninp', sh).focus(), 200);
    sh.onclick = e => {
      const cb = e.target.closest('[data-col]');
      if (!cb) return;
      pickColor = cb.dataset.col;
      $$('[data-col]', sh).forEach(x => { x.style.borderColor = x.dataset.col === pickColor ? '#111316' : 'transparent'; });
    };
    $('#dnsave', sh).onclick = async () => {
      const name = $('#dninp', sh).value.trim();
      if (!name) return toast('Enter a name first');
      S.profile = await PUT('/api/profile', { name, color: pickColor });
      await closeSheet();
      resolve(name);
    };
  });
}

async function ensureIdentity(state) {
  if (!state.community) state.community = { groups: [], active_group_id: null, identity: null };
  if (!state.community.identity && window.CalerieSync) {
    state.community.identity = window.CalerieSync.generateDeviceIdentity();
    await window.CalerieDB.saveState();
  }
  return state.community.identity;
}

async function syncGroupLive(meRow, silent = true) {
  if (_syncBusy || !window.CalerieSync) return false;
  const state = await window.CalerieDB.loadState();
  const groups = (state.community && state.community.groups) || [];
  const g = groups.find(x => x.id === state.community.active_group_id) || groups[0];
  if (!g || !g.key) return false;

  _syncBusy = true;
  try {
    const id = await ensureIdentity(state);
    const day = meRow.day || today();
    // 1. Publish my encrypted daily check-in (replaces earlier update for today automatically via NIP-78)
    await window.CalerieSync.publishEncrypted(id, g.key, `day:${day}`, {
      type: 'checkin',
      name: meRow.name,
      color: meRow.color,
      day,
      steps: meRow.steps,
      daylight_min: meRow.daylight_min,
      protein: meRow.protein,
      kcal: meRow.kcal,
      streak: meRow.streak,
      invited_by: g.invited_by || '',
      invited_by_name: g.invited_by_name || ''
    }).catch(() => {});

    // 2. Fetch & decrypt all group events from the last 7 days
    const since = Math.floor(Date.now() / 1000) - 7 * 86400;
    const events = await window.CalerieSync.fetchGroupEvents(g.key, since);
    const byMember = new Map();
    const cheerCounts = new Map();
    const mealsById = new Map();
    const chatById = new Map();
    for (const old of (g.messages || [])) {
      if (old && old.id) chatById.set(old.id, old);
    }

    // Sort oldest -> newest so latest update per member wins
    events.sort((a, b) => a.created_at - b.created_at);
    for (const ev of events) {
      const p = ev.data;
      if (!p || !p.type) continue;
      if (p.type === 'checkin' && p.day === day && ev.pubkey !== id.pubkey) {
        byMember.set(ev.pubkey, {
          id: ev.pubkey,
          name: String(p.name || 'Member').slice(0, 40),
          color: p.color || '#0E9F9E',
          day: p.day,
          steps: Number(p.steps) || 0,
          daylight_min: Number(p.daylight_min) || 0,
          protein: Math.round(Number(p.protein) || 0),
          kcal: Math.round(Number(p.kcal) || 0),
          streak: Number(p.streak) || 0,
          invited_by: String(p.invited_by || '').slice(0, 80),
          invited_by_name: String(p.invited_by_name || '').slice(0, 40),
          cheers: 0,
          ts: ev.created_at * 1000
        });
      } else if (p.type === 'cheer' && p.day === day && p.target) {
        const key = `${p.target}:${ev.pubkey}`;
        cheerCounts.set(key, p.target);
      } else if (p.type === 'chat' && p.msg_id && p.text) {
        chatById.set(String(p.msg_id), {
          id: String(p.msg_id),
          pubkey: ev.pubkey,
          name: String(p.name || 'Member').slice(0, 40),
          color: p.color || '#0E9F9E',
          text: String(p.text).slice(0, 500),
          ts: Number(p.ts) || (ev.created_at * 1000)
        });
      } else if (p.type === 'meal' && p.meal_id) {
        mealsById.set(p.meal_id, {
          id: p.meal_id,
          by: String(p.by || 'Member').slice(0, 40),
          name: String(p.name || 'Meal').slice(0, 80),
          kcal: Math.round(Number(p.kcal) || 0),
          protein: Math.round((Number(p.protein) || 0) * 10) / 10,
          carbs: Math.round((Number(p.carbs) || 0) * 10) / 10,
          fat: Math.round((Number(p.fat) || 0) * 10) / 10,
          items: Array.isArray(p.items) ? p.items : [],
          day: p.day || day
        });
      }
    }

    for (const target of cheerCounts.values()) {
      if (byMember.has(target)) byMember.get(target).cheers++;
    }

    g.members = Array.from(byMember.values());
    g.messages = Array.from(chatById.values()).sort((a, b) => (a.ts || 0) - (b.ts || 0)).slice(-60);
    g.shared_meals = Array.from(mealsById.values()).slice(-20);
    g.last_sync = Date.now();
    await window.CalerieDB.saveState();
    if (!silent) toast('Group synced');
    return true;
  } catch (e) {
    if (!silent) toast('Offline — showing last synced board');
    return false;
  } finally {
    _syncBusy = false;
  }
}

async function openGroupQrScanner() {
  let stream = null, scanT = null, reader = null, busy = false;
  const stop = () => {
    clearTimeout(scanT);
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
  };
  const el = openSheet(`<video autoplay playsinline muted></video>
    <div class="head"><button class="iconbtn" data-act="close" aria-label="Close">${icon('x')}</button><h2>Scan Group QR</h2><span style="width:44px"></span></div>
    <div class="hint" id="qrhint">Point your camera at a group invite QR code</div>
    <div class="frame bc"><i></i><i></i><i></i><i></i></div>
    <div class="ctl" style="padding-bottom:24px">
      <div style="max-width:340px;margin:0 auto;display:flex;gap:8px">
        <input class="inp" id="qrlink" placeholder="Or paste group invite link" style="height:46px;font-size:14px">
        <button class="btn sm" id="qrgo" style="background:#fff;color:#000;height:46px">Join</button>
      </div>
    </div>`, { cls: 'cam', onClose: stop });

  const acceptLink = async (raw) => {
    if (busy) return;
    const m = String(raw || '').match(/[#?&]join=([A-Za-z0-9_-]+)/);
    if (!m) return toast('Not a valid Calerie group QR or link');
    busy = true;
    try {
      const g = b64uDecode(m[1]);
      if (!g || !g.name || !g.key) throw new Error('Invalid group');
      await closeSheet();
      await ensureDisplayName();
      await POST('/api/community/group', g);
      S.tab = 'family';
      render();
      toast('Joined ' + g.name + ' — syncing…');
    } catch (e) {
      busy = false;
      toast('Could not read that group invite');
    }
  };

  $('#qrgo', el).onclick = () => acceptLink($('#qrlink', el).value.trim());

  const v = $('video', el);
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } });
    v.srcObject = stream;
    await v.play().catch(() => {});
    let detect = null;
    if ('BarcodeDetector' in window) {
      try {
        const bd = new BarcodeDetector({ formats: ['qr_code'] });
        detect = async () => { const r = await bd.detect(v); return r.length ? r[0].rawValue : null; };
      } catch (e) {}
    }
    if (!detect) {
      if (!window.ZXing) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = './vendor/zxing.min.js'; s.onload = res; s.onerror = rej; document.head.append(s); });
      reader = new ZXing.BrowserMultiFormatReader();
      detect = async () => { try { return reader.decode(v).getText(); } catch (e) { return null; } };
    }
    const tick = async () => {
      if (!stream || busy) return;
      try {
        if (v.videoWidth) {
          const val = await detect();
          if (val && val.includes('join=')) return acceptLink(val);
        }
      } catch (e) {}
      scanT = setTimeout(tick, 250);
    };
    tick();
  } catch (e) {
    $('#qrhint', el).textContent = 'Camera unavailable — paste the invite link below';
  }
}

async function renderFamily(el, skipAutoSync = false) {
  const day = today();
  const d = await GET('/api/community?date=' + day);
  if (S.tab !== 'family') return;

  const groups = d.groups || [];
  const g = d.group;
  const me = d.me;
  const members = d.members || [];
  const messages = d.messages || [];
  const myPub = d.my_pubkey || 'me';
  const allBoard = [me, ...members];
  const todayMeals = d.today_meals || [];
  const sharedMeals = d.shared_meals || [];
  const hasInvites = allBoard.some(m => (m.tree_invites || 0) > 0);
  const fmtChatTime = ts => {
    try { return new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
    catch (e) { return ''; }
  };
  const prettyDay = dparse(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const checkinText = `Calerie.ai · ${prettyDay}\n🔥 ${me.streak}-day streak · ${fmt(me.steps)} steps · ${me.daylight_min}m sun · ${me.protein}g protein`;

  const boardHtml = (title, rows, unit) => {
    const max = Math.max(1, ...rows.map(r => r.value || 0));
    return `<div class="card" style="padding:14px 16px;margin-bottom:10px">
      <div style="font-weight:800;font-size:15px;margin-bottom:8px">${title}</div>
      ${rows.map((r, i) => `<div class="lb ${r.me ? 'me' : ''}">
        <span class="rk">${i + 1}</span>${avatar(r)}
        <span class="nm">${esc(r.name)}${r.me ? ' (you)' : ''}</span>
        <div class="bar"><i style="width:${Math.round(((r.value || 0) / max) * 100)}%;background:${esc(r.color || '#FF6B2C')}"></i></div>
        <b>${fmt(r.value || 0)}${unit}</b>
      </div>`).join('')}
    </div>`;
  };

  const switcherHtml = groups.length ? `<div style="display:flex;gap:7px;overflow-x:auto;padding:2px 2px 12px;scrollbar-width:none">
    ${groups.map(x => `<button data-selgrp="${esc(x.id)}" style="white-space:nowrap;height:36px;padding:0 14px;border-radius:999px;font-size:13px;font-weight:700;border:1px solid var(--line);background:${g && x.id === g.id ? 'var(--btn)' : 'var(--card)'};color:${g && x.id === g.id ? 'var(--btn-ink)' : 'var(--ink)'}">${esc(x.name)}</button>`).join('')}
    <button id="commAddMore" style="white-space:nowrap;height:36px;padding:0 13px;border-radius:999px;font-size:13px;font-weight:700;border:1px dashed var(--line);background:transparent;color:var(--muted)">+ New</button>
    <button id="commScanMore" style="white-space:nowrap;height:36px;padding:0 13px;border-radius:999px;font-size:13px;font-weight:700;border:1px dashed var(--line);background:transparent;color:var(--muted)">Scan QR</button>
  </div>` : '';

  el.innerHTML = `<header class="top">
      <h2 class="title">Group</h2>
      <button class="btn sm soft" id="commQrApp">${icon('share')}Share app</button>
    </header>
    ${switcherHtml}

    ${g && g.key ? `<div class="comm-hero">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
          <div>
            <div class="eyebrow">Encrypted Live Group${g.city ? ' · ' + esc(g.city) : ''}</div>
            <h3>${esc(g.name)}</h3>
            ${g.meetup ? `<div class="sub">Next meetup · <strong style="color:var(--ink)">${esc(g.meetup)}</strong></div>` : '<div class="sub">End-to-end encrypted · zero accounts</div>'}
          </div>
          <button class="btn sm soft" id="commEditGrp" style="min-height:34px;padding:0 12px;font-size:12.5px">Edit</button>
        </div>
        <div class="comm-row" style="margin-top:16px">
          <button class="btn sm" id="commInvite" style="background:var(--btn);color:var(--btn-ink)">Invite QR</button>
          <button class="btn sm soft" id="commSync">${_syncBusy ? 'Syncing…' : 'Sync now'}</button>
        </div>
      </div>`
    : `<div class="comm-hero">
        <div class="eyebrow">End-to-End Encrypted · $0 · Zero Login</div>
        <h3>Live Local Group</h3>
        <div class="sub">Start a group or scan a friend’s QR code. Up to 60+ people automatically sync Steps, Sunlight, Protein, Streaks, Cheers &amp; Shared Meals — blood work never leaves your phone.</div>
        <div class="comm-row" style="margin-top:16px">
          <button class="btn sm" id="commCreateGrp" style="background:var(--btn);color:var(--btn-ink)">Start a group</button>
          <button class="btn sm soft" id="commScanGrp">Scan QR</button>
        </div>
      </div>`}

    <div class="section"><h3>Today’s Board</h3><span class="link">${allBoard.length} ${allBoard.length === 1 ? 'person' : 'people'}</span></div>
    <div class="card" style="padding:16px;margin-bottom:10px">
      <div class="comm-stats">
        <div class="comm-stat"><b>${me.streak}d</b><small>Streak</small></div>
        <div class="comm-stat"><b>${fmt(me.steps)}</b><small>Steps</small></div>
        <div class="comm-stat"><b>${me.daylight_min}m</b><small>Sun</small></div>
        <div class="comm-stat"><b>${me.protein}g</b><small>Protein</small></div>
      </div>
      <div class="comm-row">
        <button class="btn sm soft" id="commShareChk">${icon('share')}Share check-in</button>
        ${todayMeals.length && g && g.key ? `<button class="btn sm soft" id="commPushMeal">Share meal to group</button>` : ''}
      </div>
    </div>

    ${me.invited_by_name || (me.tree_invites || 0) > 0 ? `<div class="muted small" style="margin:-4px 2px 10px;font-weight:600">
      ${me.invited_by_name ? `Invited by <b>${esc(me.invited_by_name)}</b>` : ''}${me.invited_by_name && (me.tree_invites || 0) > 0 ? ' · ' : ''}${(me.tree_invites || 0) > 0 ? `<b>${me.direct_invites}</b> direct · <b>${me.tree_invites}</b> in your invite tree` : ''}
    </div>` : ''}

    ${members.length ? members.map(m => `<div class="card" style="padding:13px 15px;margin-bottom:8px">
      <div style="display:flex;align-items:center;gap:10px">
        ${avatar(m)}
        <div style="flex:1;min-width:0">
          <div style="font-weight:800;font-size:15px">${esc(m.name)}${(m.tree_invites || 0) > 0 ? ` <span class="muted small" style="font-weight:700">· ${m.direct_invites} invited</span>` : ''}</div>
          <div class="muted small" style="margin-top:2px;font-weight:600">
            ${fmt(m.steps)} steps · ${m.daylight_min}m sun · ${m.protein}g P · 🔥 ${m.streak}
          </div>
          ${m.invited_by_name ? `<div class="muted small" style="margin-top:2px;font-size:11.5px">Sponsored by ${esc(m.invited_by_name)}</div>` : ''}
        </div>
        <button class="btn sm soft" data-cheer="${esc(m.id)}">👏 ${m.cheers || 0}</button>
      </div>
    </div>`).join('')
    : (g && g.key ? `<div class="card" style="padding:14px 16px;margin-bottom:12px"><p class="note" style="margin:0">Tap <b>Invite QR</b> above and have friends scan your screen — their live steps, sunlight, protein &amp; streaks will appear here automatically.</p></div>` : '')}

    ${g && g.key ? `
      <div class="section"><h3>Group Chat</h3><span class="link">E2E encrypted</span></div>
      <div class="card" style="padding:14px 14px 12px;margin-bottom:10px">
        <div id="commChatFeed" style="max-height:240px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;margin-bottom:10px;padding-right:2px">
          ${messages.length ? messages.map(msg => {
            const mine = msg.pubkey === myPub || msg.pubkey === 'me';
            return `<div style="display:flex;flex-direction:column;align-items:${mine ? 'flex-end' : 'flex-start'}">
              <div style="font-size:11px;font-weight:700;color:var(--muted);margin:0 4px 2px;display:flex;align-items:center;gap:5px">
                <span style="width:7px;height:7px;border-radius:50%;background:${esc(msg.color || '#FF6B2C')};display:inline-block"></span>
                <span>${esc(msg.name)}${mine ? ' (you)' : ''}</span>
                <span style="font-weight:500">${fmtChatTime(msg.ts)}</span>
              </div>
              <div style="max-width:85%;padding:8px 12px;border-radius:14px;font-size:13.5px;line-height:1.4;word-break:break-word;background:${mine ? 'var(--btn)' : 'var(--bg)'};color:${mine ? 'var(--btn-ink)' : 'var(--ink)'};border:1px solid var(--line)">${esc(msg.text)}</div>
            </div>`;
          }).join('') : `<div class="muted small" style="text-align:center;padding:10px 0">No messages yet — say hi to ${esc(g.name)}.</div>`}
        </div>
        <div style="display:flex;gap:8px">
          <input class="inp" id="commChatInp" placeholder="Message ${esc(g.name)}…" maxlength="500" style="height:42px;font-size:14px;flex:1">
          <button class="btn sm" id="commChatSend" style="height:42px;padding:0 16px">Send</button>
        </div>
      </div>
    ` : ''}

    ${members.length ? `
      <div class="section"><h3>Leaderboards</h3><span class="link">today</span></div>
      ${boardHtml('Steps', d.boards.steps, '')}
      ${boardHtml('Outdoor Sunlight', d.boards.sunlight, 'm')}
      ${boardHtml('Streak', d.boards.streak, 'd')}
      ${hasInvites ? `<div class="card" style="padding:14px 16px;margin-bottom:10px">
        <div style="font-weight:800;font-size:15px;margin-bottom:8px">Sponsors &amp; Invite Tree</div>
        ${d.boards.invites.filter(r => r.tree > 0).map((r, i) => `<div class="lb ${r.me ? 'me' : ''}">
          <span class="rk">${i + 1}</span>${avatar(r)}
          <span class="nm">${esc(r.name)}${r.me ? ' (you)' : ''}</span>
          <span class="muted small" style="margin-right:6px;white-space:nowrap">${r.direct} direct</span>
          <b>${r.tree} total</b>
        </div>`).join('')}
      </div>` : ''}
    ` : ''}

    ${sharedMeals.length ? `
      <div class="section"><h3>Group Meals</h3><span class="link">${sharedMeals.length} shared</span></div>
      ${sharedMeals.map(sm => `<div class="card" style="padding:13px 15px;margin-bottom:8px;display:flex;align-items:center;gap:10px">
        <div style="flex:1;min-width:0">
          <div style="font-weight:800;font-size:15px">${esc(sm.name)}</div>
          <div class="muted small" style="margin-top:2px">By ${esc(sm.by)} · ${fmt(sm.kcal)} kcal · P ${r1(sm.protein)}g · C ${r1(sm.carbs)}g · F ${r1(sm.fat)}g</div>
        </div>
        <button class="btn sm soft" data-copymeal="${esc(sm.id)}">Log today</button>
      </div>`).join('')}
    ` : ''}

    <div class="section"><h3>Peer-to-Peer</h3></div>
    <div class="card" style="padding:16px">
      <div style="font-weight:800;font-size:16px;margin-bottom:4px">Give Calerie.ai to a friend</div>
      <p class="note" style="margin:0 0 12px">No App Store, no gatekeepers. Show your QR code at a meetup or start a local group in your city.</p>
      <div class="comm-row">
        <button class="btn sm" id="commQrApp2">Show QR</button>
        <a class="btn sm soft" href="https://iamflipse.github.io/calerie-ai/#community" style="text-decoration:none;text-align:center">Lead a group</a>
      </div>
    </div>`;

  /* ---------- Events ---------- */
  const openGroupEditor = async (existing) => {
    if (!existing) await ensureDisplayName();
    const sh = openSheet(`<h2>${existing ? 'Edit Local Group' : 'Start a Live Group'}</h2>
      <p class="note" style="margin:0 0 12px">Generates a private 256-bit encryption key on your phone. Only people who scan your QR code can read or join this group.</p>
      <div class="card list" style="padding:12px 14px;display:flex;flex-direction:column;gap:10px">
        <label>Group name<input class="inp" id="gname" placeholder="Austin Morning Walkers" value="${esc(existing ? existing.name : '')}" style="height:44px;margin-top:4px"></label>
        <label>City (optional)<input class="inp" id="gcity" placeholder="Austin, TX" value="${esc(existing ? existing.city : '')}" style="height:44px;margin-top:4px"></label>
        <label>Next meetup (optional)<input class="inp" id="gmeet" placeholder="Sat 8:00 AM · Town Lake Trail" value="${esc(existing ? existing.meetup : '')}" style="height:44px;margin-top:4px"></label>
      </div>
      <button class="btn" id="gsave" style="margin-top:14px">${existing ? 'Save group' : 'Create encrypted group'}</button>
      ${existing ? '<button class="btn ghost" id="gleave" style="margin-top:8px;color:var(--danger)">Leave group</button>' : ''}`, { panel: true });
    $('#gsave', sh).onclick = async () => {
      const name = $('#gname', sh).value.trim();
      if (!name) return toast('Enter a group name');
      const key = (existing && existing.key) || (window.CalerieSync ? window.CalerieSync.generateGroupKey() : '');
      await POST('/api/community/group', {
        id: existing ? existing.id : undefined,
        name, city: $('#gcity', sh).value.trim(), meetup: $('#gmeet', sh).value.trim(), key
      });
      await closeSheet();
      render();
      toast('Encrypted group ready!');
    };
    if (existing && $('#gleave', sh)) {
      $('#gleave', sh).onclick = async () => {
        await POST('/api/community/group', { clear: true, id: existing.id });
        await closeSheet();
        render();
        toast('Left group');
      };
    }
  };

  const showAppQr = () => {
    const url = 'https://iamflipse.github.io/calerie-ai/';
    const svg = renderQrSvg(url);
    const sh = openSheet(`<h2>Share Calerie.ai</h2>
      <p class="note" style="margin:0 0 14px">Point a friend’s phone camera at this QR code — works on iPhone &amp; Android with no App Store.</p>
      <div style="background:#fff;padding:18px;border-radius:18px;max-width:240px;margin:0 auto 14px">${svg}</div>
      <button class="btn" id="qrshare">${icon('share')}Share link</button>`, { panel: true });
    $('#qrshare', sh).onclick = () => shareOrCopy('Calerie.ai', 'Open-source personal longevity super intelligence — 100% on your own device.', url);
  };

  if ($('#commCreateGrp', el)) $('#commCreateGrp', el).onclick = () => openGroupEditor(null);
  if ($('#commAddMore', el)) $('#commAddMore', el).onclick = () => openGroupEditor(null);
  if ($('#commEditGrp', el)) $('#commEditGrp', el).onclick = () => openGroupEditor(g);
  if ($('#commScanGrp', el)) $('#commScanGrp', el).onclick = openGroupQrScanner;
  if ($('#commScanMore', el)) $('#commScanMore', el).onclick = openGroupQrScanner;
  $$('[data-selgrp]', el).forEach(b => {
    b.onclick = async () => {
      await POST('/api/community/select', { id: b.dataset.selgrp });
      render();
    };
  });
  if ($('#commQrApp', el)) $('#commQrApp', el).onclick = showAppQr;
  if ($('#commQrApp2', el)) $('#commQrApp2', el).onclick = showAppQr;
  $('#commShareChk', el).onclick = () => shareOrCopy('Calerie.ai Check-in', checkinText);

  if ($('#commSync', el)) {
    $('#commSync', el).onclick = async () => {
      $('#commSync', el).textContent = 'Syncing…';
      await syncGroupLive(me, false);
      if (S.tab === 'family') renderFamily(el, true);
    };
  }

  const chatFeed = $('#commChatFeed', el);
  if (chatFeed) chatFeed.scrollTop = chatFeed.scrollHeight;

  const sendChat = async () => {
    const inp = $('#commChatInp', el);
    if (!inp || !g || !g.key) return;
    const text = inp.value.trim();
    if (!text) return;
    inp.value = '';
    const state = await window.CalerieDB.loadState();
    const id = await ensureIdentity(state);
    const msgId = 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    const ts = Date.now();
    await POST('/api/community/chat', { id: msgId, name: me.name, color: me.color, text, ts });
    if (S.tab === 'family') renderFamily(el, true);
    window.CalerieSync && window.CalerieSync.publishEncrypted(id, g.key, `chat:${msgId}`, {
      type: 'chat', msg_id: msgId, name: me.name, color: me.color, text, ts
    }).catch(() => {});
  };
  if ($('#commChatSend', el)) $('#commChatSend', el).onclick = sendChat;
  if ($('#commChatInp', el)) {
    $('#commChatInp', el).onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); } };
  }

  if ($('#commInvite', el)) {
    $('#commInvite', el).onclick = async () => {
      const state = await window.CalerieDB.loadState();
      const id = await ensureIdentity(state);
      const link = APP_SHARE_BASE + '#join=' + b64uEncode({
        name: g.name, city: g.city || '', meetup: g.meetup || '', key: g.key,
        by: id ? id.pubkey : '', by_name: me.name || ''
      });
      const svg = renderQrSvg(link);
      const sh = openSheet(`<h2>Invite to ${esc(g.name)}</h2>
        <p class="note" style="margin:0 0 12px">Have friends scan this QR code (in Calerie → Group → Scan QR, or iPhone Camera) or tap the invite link. Automatically tracks you as their sponsor.</p>
        ${svg ? `<div style="background:#fff;padding:16px;border-radius:18px;max-width:230px;margin:0 auto 12px">${svg}</div>` : ''}
        <button class="btn" id="grpshare">${icon('share')}Share invite link</button>`, { panel: true });
      $('#grpshare', sh).onclick = () => shareOrCopy(`Join ${g.name}`, `Join ${g.name} on Calerie.ai:`, link);
    };
  }

  if ($('#commPushMeal', el)) {
    $('#commPushMeal', el).onclick = () => {
      const sh = openSheet(`<h2>Share a Meal to ${esc(g.name)}</h2>
        <p class="note" style="margin:0 0 10px">Pick one of today’s meals — it will appear in everyone’s Group tab with 1-tap logging.</p>
        <div class="card list">${todayMeals.map(m => `<button class="li" data-pm="${m.id}">
          <span class="k">${esc(m.name)}<small>${fmt(m.kcal)} kcal · P ${r1(m.protein)}g</small></span><span class="v">${icon('share')}</span>
        </button>`).join('')}</div>`, { panel: true });
      sh.onclick = async e => {
        const b = e.target.closest('[data-pm]');
        if (!b) return;
        const m = todayMeals.find(x => String(x.id) === String(b.dataset.pm));
        if (!m) return;
        const state = await window.CalerieDB.loadState();
        const id = await ensureIdentity(state);
        const mealId = 'm_' + Date.now();
        await window.CalerieSync.publishEncrypted(id, g.key, `meal:${mealId}`, {
          type: 'meal', meal_id: mealId, by: me.name, name: m.name,
          kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat, day
        });
        await closeSheet();
        toast('Shared to ' + g.name);
        await syncGroupLive(me, true);
        if (S.tab === 'family') renderFamily(el, true);
      };
    };
  }

  el.addEventListener('click', async e => {
    const ch = e.target.closest('[data-cheer]');
    if (ch && g && g.key) {
      const target = ch.dataset.cheer;
      const state = await window.CalerieDB.loadState();
      const id = await ensureIdentity(state);
      ch.disabled = true;
      await window.CalerieSync.publishEncrypted(id, g.key, `cheer:${target}:${day}`, { type: 'cheer', target, day }).catch(() => {});
      await POST('/api/community/cheer', { id: target });
      toast('Cheer sent!');
      if (S.tab === 'family') renderFamily(el, true);
      return;
    }
    const cm = e.target.closest('[data-copymeal]');
    if (cm) {
      const sm = sharedMeals.find(x => String(x.id) === String(cm.dataset.copymeal));
      if (!sm) return;
      const it = {
        name: sm.name, brand: '', portion: '1 serving', grams: 100, qty: 1,
        kcal: sm.kcal, protein: sm.protein, carbs: sm.carbs, fat: sm.fat,
        fiber: null, sugar: null, sodium: null, source: 'manual', micro: null, match: null, ai: null
      };
      await POST('/api/meals', { day: today(), name: sm.name, source: 'manual', servings: 1, items: [it] });
      toast(`Logged ${sm.name}`);
    }
  });

  // Auto-sync live encrypted group in background whenever Group tab opens
  if (!skipAutoSync && g && g.key) {
    syncGroupLive(me, true).then(ok => {
      if (ok && S.tab === 'family') renderFamily(el, true);
    });
  }
}

/* Auto-handle 1-tap #join=... encrypted group invite links on boot */
async function handleCommunityLinks() {
  try {
    const raw = (location.hash || '') + '&' + (location.search || '');
    const m = raw.match(/[#?&]join=([A-Za-z0-9_-]+)/);
    if (m) {
      const g = b64uDecode(m[1]);
      if (g && g.name && g.key) {
        history.replaceState({ depth: 0 }, '', location.pathname);
        await ensureDisplayName();
        await POST('/api/community/group', g);
        S.tab = 'family'; render();
        toast('Joined ' + g.name + ' — syncing…', 3000);
      }
    }
  } catch (e) { console.warn('Group join link error:', e); }
}

window.addEventListener('hashchange', handleCommunityLinks);
ACT.famShare = () => { S.tab = 'family'; render(); };
