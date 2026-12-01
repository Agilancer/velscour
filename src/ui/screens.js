// Full-screen menus: title, class select, hero save slots, death, victory, settings, help.
import { G, saveSettings } from '../state.js';
import { TICKER_KINDS } from './ticker.js';
import { camera } from '../core/view.js';
import { el, escapeHtml, fmtInt } from '../core/util.js';
import { sfx, applyVolumes, initAudio } from '../core/audio.js';
import { CLASS_IDS, A } from '../core/assets.js';
import { CLASSES, ATTRS } from '../data/classes.js';
import { UI, $ } from './ui.js';
import { listSaves, heroesByClass, deleteClassSaves, classSaves, writeSave, savesReadable, unreadableSaves } from '../game/save.js';
import { backupHeroes, listBackups } from '../game/herobackup.js';
import { heroCanvas, excitable, preloadPortraits } from './heroanim.js';
import { savedGearPreview } from '../core/gearart.js';
import { attachTitleFx } from './titlefx.js';
import { creditsScreen } from './credits.js';
import { RARITY, shownEquip } from '../data/items.js';
import { FILTER_ROWS, lootFilter } from '../game/lootfilter.js';
import { Cloud } from '../game/cloud.js';
import { isProfaneName, validateCharName } from '../core/profanity.js';

let current = null;

/** On phones, hide the browser chrome and prefer landscape (where supported). */
function goFullscreen() {
  if (!G.touch || document.fullscreenElement) return;
  const de = document.documentElement;
  const req = de.requestFullscreen || de.webkitRequestFullscreen;
  if (!req) return;
  try { const p = req.call(de, { navigationUI: 'hide' }); if (p && p.catch) p.catch(() => {}); } catch (e) { /* not allowed - fine */ }
}
function show(node) {
  hide();
  current = node;
  UI.screensEl.appendChild(node);
}
export function hide() { if (current) { current.remove(); current = null; } }

export function titleScreen() {
  G.mode = 'title';
  const s = el('div', 'screen');
  s.classList.add('title-screen');
  s.innerHTML = `<img class="title-logo intro" src="assets/ui/logo.webp" alt="VELSCOUR"><div class="title-tag">A world built upon something that should have stayed dead.</div>`;
  const menu = el('div', 'title-menu');
  const add = (label, fn, cls = 'btn big') => { const b = el('button', cls, label); b.onclick = () => { if (!s.classList.contains('title-ready')) return; initAudio(); sfx('ui'); goFullscreen(); fn(); }; menu.appendChild(b); return b; };
  // rebuilt when the cloud brings heroes in while the title is up
  const fill = () => {
    menu.textContent = '';
    const last = listSaves()[0];
    const used = Object.keys(heroesByClass()).length;
    if (last) add(`Continue<br><span style="font-size:13px;color:#a8977c">${escapeHtml(last.name)} · Lv ${last.level} ${CLASSES[last.classId].name} · Depth ${last.depth}</span>`, async () => {
      await Cloud.settle();
      const c = listSaves()[0];
      if (c) G.game.loadChar(c);
    });
    add(`Heroes <span style="font-size:13px;color:#a8977c">· ${used}/${CLASS_IDS.length}</span>`, () => classSelect(last ? last.classId : 'paladin'));
    add('VELSCOUR DEFENSE', () => { location.href = 'defense/index.html'; }, 'btn blue'); // the Riftgate's game (defense/), from the title too
    add('Settings', settingsDialog, 'btn');
    add('Credits', () => creditsScreen(titleScreen), 'btn');
    add('How to Play', helpDialog, 'btn');
  };
  fill();
  s.refresh = fill;
  s.appendChild(menu);
  const foot = el('div', 'title-foot');
  s.appendChild(foot);
  s.cloudFoot = () => { foot.textContent = 'Rough draft · placeholder art · ' + cloudLine(); };
  s.cloudFoot();
  const gate = el('div', 'title-gate', G.touch ? 'Tap to awaken' : 'Click to awaken');
  s.appendChild(gate);
  show(s);
  attachTitleFx(s, s.querySelector('.title-logo'), {
    tag: s.querySelector('.title-tag'),
    menu,
    gate,
    onAwaken: (proceed) => {   // once a visit (not again back from a game), never once "Don't show this window again" is ticked
      if (flashWarned || G.settings.flashWarning === false) return proceed();
      flashWarned = true;
      showSeizureWarningSplash(proceed);
    },
  });
  Cloud.flush();
  Cloud.sync();
  if (Cloud.conflicts.size) conflictDialogs();
  if (!unreadableNoted && !savesReadable()) {
    unreadableNoted = true;
    UI.dialog({ title: 'Saved heroes unreadable', html: `<p>The heroes saved in this browser could not be read. VELSCOUR will not write over them: before anything new is saved, the old data is set aside.</p><p class="dim">Settings &gt; Hero backups can download it, so it can be recovered.${Cloud.signedIn ? ' Heroes in your Google cloud save come back on their own once the next save is made.' : ''}</p>`, buttons: [{ label: 'OK' }] });
  }
}

/** Photosensitive Epilepsy & Seizure Warning splash screen shown upon awakening the game. */
export function showSeizureWarningSplash(onContinue) {
  const splash = el('div', 'seizure-warning-splash');
  const card = el('div', 'seizure-warning-card');

  card.innerHTML = `
    <div class="seizure-warning-icon">⚠️</div>
    <h2 class="seizure-warning-title">PHOTOSENSITIVE EPILEPSY &amp; SEIZURE WARNING</h2>
    <h3 class="seizure-warning-subtitle">WARNING: FLASHING LIGHTS AND VISUAL EFFECTS</h3>
    <div class="seizure-warning-body">
      <p>This game contains flashing lights, strobing effects, rapidly changing colors, and visual patterns that may trigger seizures or other adverse reactions in individuals with photosensitive epilepsy or other visual sensitivities.</p>
      <p>Some individuals may experience seizures when exposed to certain flashing lights or visual patterns, even if they have no prior history of epilepsy or seizures.</p>
      <p>Stop playing immediately if you experience dizziness, visual disturbances, eye or muscle twitching, involuntary movements, confusion, disorientation, or loss of awareness.</p>
      <p>If you experience a seizure, seek medical attention. Consult a healthcare professional before playing if you have a history of seizures or photosensitivity.</p>
      <p class="seizure-warning-advisory">PLAYER DISCRETION IS ADVISED.</p>
    </div>
    <div class="seizure-warning-toggle">
      <label class="seizure-toggle-label">
        <input type="checkbox" id="seizure-reduce-flashing-checkbox" ${G.settings.reduceFlashing ? 'checked' : ''}>
        <span>Reduce flashing &amp; strobing visual effects</span>
      </label>
      <label class="seizure-toggle-label">
        <input type="checkbox" id="seizure-dont-show-checkbox">
        <span>Don't show this window again</span>
      </label>
      <div class="seizure-warning-hint">Both can be changed later in Settings &gt; Graphics.</div>
    </div>
    <div class="seizure-warning-prompt">${G.touch ? 'Tap anywhere to continue' : 'Click anywhere to continue'}</div>
  `;

  splash.appendChild(card);
  document.body.appendChild(splash);

  // each box saves at once: reduce flashing, and "don't show again" (Settings > Graphics > Flashing-lights warning at start)
  for (const [id, apply] of [['#seizure-reduce-flashing-checkbox', (on) => { G.settings.reduceFlashing = on; }], ['#seizure-dont-show-checkbox', (on) => { G.settings.flashWarning = !on; }]]) {
    const box = card.querySelector(id);
    if (!box) continue;
    box.onchange = (e) => {
      e.stopPropagation();
      apply(!!box.checked);
      saveSettings();
    };
    box.onclick = (e) => e.stopPropagation();
    box.onpointerdown = (e) => e.stopPropagation();
  }

  let closed = false;
  const allowDismissAt = performance.now() + 400; // guard against the awaken tap immediately dismissing

  const dismiss = (e) => {
    if (closed || performance.now() < allowDismissAt) return;
    if (e && e.target && e.target.closest && e.target.closest('.seizure-toggle-label')) return;
    closed = true;
    window.removeEventListener('keydown', onKeyDown);
    splash.classList.add('fading');
    setTimeout(() => {
      splash.remove();
      if (onContinue) onContinue();
    }, 280);
  };

  const onKeyDown = (e) => {
    if (closed || performance.now() < allowDismissAt) return;
    if (e.key === 'Tab') return;
    dismiss();
  };

  splash.addEventListener('click', dismiss);
  splash.addEventListener('pointerup', dismiss);
  window.addEventListener('keydown', onKeyDown);
}
let unreadableNoted = false, flashWarned = false;
if (typeof addEventListener === 'function') addEventListener('velscour-save-blocked', () => {
  UI.dialog({ title: 'Not saving', html: '<p>The heroes saved in this browser could not be read, and there was no room to set them aside, so the game is not saving over them. Free some browser storage (or use another browser) and reload.</p>', buttons: [{ label: 'OK' }] });
});

// ------------------------------------------------------------ cloud saves (game/cloud.js)
const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  return !t ? 'never' : m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};
function cloudLine() {
  if (!Cloud.signedIn) return 'progress saves in this browser';
  return { loading: 'connecting to Google…', syncing: 'syncing with Google…', ok: 'saves sync with your Google account', conflict: 'a hero needs a choice of copies', offline: 'offline: saving in this browser', error: 'cloud save problem (see Settings)' }[Cloud.status] || 'saves sync with your Google account';
}
const heroLine = (h, cls) => h
  ? `<b>${escapeHtml(h.name)}</b><br>Level ${h.level} · Depth ${h.depth} · ${fmtInt(h.gold || 0)} gold<br><span class="dim">played ${ago(h.lastPlayed)}</span>`
  : `<span class="dim">No ${CLASSES[cls] ? CLASSES[cls].name : 'hero'} (deleted)</span>`;
let asking = false;
/** Both this device and the cloud changed a class's hero since they last synced: the player keeps one of them. */
export function conflictDialogs(onDone) {
  if (asking) return;
  const c = [...Cloud.conflicts.values()].find((x) => !x.later && !(G.mode === 'game' && G.char && G.char.classId === x.cls));
  if (!c) { onDone && onDone(); return; }
  asking = true;
  const name = CLASSES[c.cls] ? CLASSES[c.cls].name : c.cls;
  const html = `<p>Your ${name} changed both here and on another device since they last synced. Which copy do you keep?</p>
    <div class="cloud-pick"><div><h3>This device</h3>${heroLine(c.local, c.cls)}</div><div><h3>Google cloud</h3>${heroLine(c.cloud, c.cls)}</div></div>
    <p class="dim" style="font-size:12px">The other copy is replaced. Later keeps both apart for now (this hero won't sync until you choose).</p>`;
  const next = () => { asking = false; setTimeout(() => conflictDialogs(onDone), 0); };
  UI.dialog({
    title: 'Two copies of a hero', html, closable: false, cls: 'cloud-conflict',
    buttons: [
      { label: 'Later', fn: () => { c.later = true; next(); } },
      { label: 'Keep this device', fn: () => Cloud.resolve(c.cls, 'local').then(next) },
      { label: 'Keep the cloud', cls: 'red', fn: () => Cloud.resolve(c.cls, 'cloud').then(next) },
    ],
  });
}
Cloud.on((what) => {
  if (what === 'change' && current && current.refresh) current.refresh();
  if (what === 'status' && current && current.cloudFoot) current.cloudFoot();
  if (what === 'status' && cloudRow) cloudRow();
  if (what !== 'conflict') return;
  if (G.mode !== 'game') { conflictDialogs(); return; }
  const cls = G.char && G.char.classId;
  if (Cloud.conflicts.has(cls) && Cloud.warnOnce(cls)) UI.log(`This hero was also played on another device. Its cloud save is paused: you will choose which copy to keep on the title screen.`, '#ffb060');
});

const WHY = { cloud: 'replaced by the cloud copy', deleted: 'deleted on another device', cloudcopy: 'cloud copy, replaced by this device', restore: 'replaced by a restored backup' };
/** Settings > Hero backups: every hero cloud sync replaced or deleted, newest first; Restore puts one back. */
export function backupsDialog() {
  const d = UI.dialog({ title: 'Hero Backups', html: '<p class="dim">Loading…</p>', buttons: [{ label: 'Done' }], cls: 'backups-dialog' });
  const body = d.box.querySelector('.dlg-body');
  Promise.all([listBackups().catch(() => null), unreadableSaves()]).then(([list, raws]) => {
    if (!d.box.isConnected) return;
    if (!list && !raws.length) { body.innerHTML = '<p>Backups can\'t be opened in this browser.</p>'; return; }
    list = list || [];
    if (!list.length && !raws.length) { body.innerHTML = '<p>No backups yet. Whenever cloud sync replaces or deletes a hero on this device, the old one is kept here.</p>'; return; }
    body.innerHTML = `<p class="dim" style="font-size:12px">${G.mode === 'game' ? 'Return to the title screen to restore a hero.' : 'Restoring makes that copy the class\'s hero; the one it replaces is backed up too.'}</p><div class="backup-list"></div>`;
    const box = body.querySelector('.backup-list');
    for (const r of raws) {   // unreadable save data set aside by save.js: download it for recovery
      const row = el('div', 'backup-row', `<span><b>Unreadable saved heroes</b> · ${fmtInt(Math.ceil(r.text.length / 1024))} KB<br><span class="dim">set aside before a new save · ${new Date(r.at).toLocaleString()}</span></span>`);
      const btn = el('button', 'btn small', 'Download');
      btn.onclick = () => {
        sfx('ui');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([r.text], { type: 'application/json' }));
        a.download = `velscour-unreadable-saves-${new Date(r.at).toISOString().slice(0, 19).replace(/:/g, '-')}.json`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      };
      row.appendChild(btn);
      box.appendChild(row);
    }
    for (const b of list) {
      const h = b.hero, C = CLASSES[b.cls];
      const row = el('div', 'backup-row', `<span><b>${escapeHtml(h.name)}</b> · ${C ? C.name : escapeHtml(b.cls)} · Lv ${h.level} · Depth ${h.depth} · ${fmtInt(h.gold || 0)} gold<br><span class="dim">${WHY[b.why] || escapeHtml(b.why)} · ${new Date(b.at).toLocaleString()}</span></span>`);
      const btn = el('button', 'btn small', 'Restore');
      btn.disabled = G.mode === 'game';
      btn.onclick = () => {
        sfx('ui');
        UI.confirm('Restore hero?', `Make this copy of ${escapeHtml(h.name)} (Level ${h.level}) your ${C ? C.name : 'hero'}? The current one is kept as a backup.`, async () => {
          try { await backupHeroes(classSaves(b.cls), 'restore'); } catch (e) { UI.dialog({ title: 'Hero Backups', html: '<p>Could not back up the current hero first, so nothing was restored.</p>', buttons: [{ label: 'OK' }] }); return; }
          writeSave(JSON.parse(JSON.stringify(h)));
          d.close();
          if (current && current.refresh) current.refresh();
          UI.dialog({ title: 'Hero Backups', html: `<p>${escapeHtml(h.name)} is restored.</p>`, buttons: [{ label: 'OK' }] });
        }, 'Restore');
      };
      row.appendChild(btn);
      box.appendChild(row);
    }
  }).catch((e) => { console.warn(e); if (d.box.isConnected) body.innerHTML = '<p>Backups can\'t be opened in this browser.</p>'; });
  return d;
}

let cloudRow = null;
/** Settings > Cloud save: sign in with Google, or the account, last sync, Sync now and Sign out. */
export function cloudDialog(onDone) {
  const u = Cloud.user;
  const html = `<p>Signed in with Google as <b>${escapeHtml(u.name || u.email)}</b>${u.name && u.email ? `<br><span class="dim">${escapeHtml(u.email)}</span>` : ''}</p>
    <p>Your heroes are saved in this browser and copied to your Google account, so you can play them on any device where you sign in.</p>
    <p class="dim" data-cloud-status></p>`;
  const d = UI.dialog({
    title: 'Cloud Save', html,
    buttons: [
      { label: 'Sign out', cls: 'red', fn: () => Cloud.signOut().then(() => onDone && onDone()) },
      { label: 'Sync now', keepOpen: true, fn: () => Cloud.sync(true).then(() => { stat(); if (Cloud.conflicts.size && G.mode !== 'game') conflictDialogs(); }) },
      { label: 'Done', fn: () => onDone && onDone() },
    ],
  });
  const stat = () => {
    const p = d.box.querySelector('[data-cloud-status]');
    if (p) p.textContent = (Cloud.error || ({ syncing: 'Syncing…', loading: 'Connecting…', conflict: 'A hero has two copies to choose from.' }[Cloud.status] || '')) + ` Last synced ${ago(Cloud.lastSync)}.`;
  };
  stat();
  Cloud.on((w) => { if (w === 'status' && d.box.isConnected) stat(); });
  return d;
}
const cloudErr = (e) => {
  const c = String(e && e.code || '');
  if (c === 'auth/popup-closed-by-user' || c === 'auth/cancelled-popup-request') return '';
  if (c === 'auth/popup-blocked') return 'Your browser blocked the Google sign-in window. Allow pop-ups for this site, then try again.';
  if (c === 'auth/unauthorized-domain') return 'Google sign-in is not set up for this web address yet.';
  if (c === 'auth/network-request-failed' || !navigator.onLine) return 'Could not reach Google. Check your connection and try again.';
  return 'Google sign-in failed: ' + escapeHtml(String(e && (e.message || e)));
};

const plaque = (name) => `<div class="plaque"><span>${escapeHtml(name)}</span></div>`;

/** Hero select: one hero per class. A class with a hero plays it; an empty class names and starts a new one.
 * Delete arms delete mode: the next class picked with a hero is deleted (after a confirm), freeing that class. */
export function classSelect(sel = 'paladin', back = titleScreen) {
  const heroes = heroesByClass();
  let delMode = false;
  preloadPortraits(CLASS_IDS);
  const s = el('div', 'screen class-screen');
  s.appendChild(el('h2', 'screen-title', `CHOOSE YOUR HERO <small>${Object.keys(heroes).length} of ${CLASS_IDS.length} heroes</small>`));
  const grid = el('div', 'class-grid');
  const info = el('div', 'class-info');
  const bigBox = el('div', 'class-big');
  const big = heroCanvas(sel, 'hero-cv');
  bigBox.appendChild(big.canvas);
  excitable(bigBox, big);
  const text = el('div', 'class-text');
  info.append(bigBox, text);
  const cards = {};
  const showSavedGear = (id, anim) => {
    const h = heroes[id];
    if (!h || !h.equip) return;
    const look = shownEquip(h), held = G.settings.heldGear !== false;   // in his hands too, as in play
    savedGearPreview(id, look.body, look.head, held ? look.weapon : null, held ? look.offhand : null).then(art => {
      if (!art || !s.isConnected || anim.id !== id) return;
      anim.setArt(art);
      anim.canvas.dataset.gearPreview = 'ready';
    });
  };
  const row = el('div', 'row');
  const name = el('input', 'name-input');
  const go = el('button', 'btn big', 'Begin');
  const delBtn = el('button', 'btn red', 'Delete');
  const renderInfo = () => {
    const C = CLASSES[sel], h = heroes[sel];
    big.setId(sel);
    showSavedGear(sel, big);
    const slots = { weapon: 'Weapon', offhand: 'Offhand', body: 'Armor', head: 'Helm', hands: 'Gloves', legs: 'Legs', feet: 'Boots', ring1: 'Ring I', ring2: 'Ring II', ring3: 'Ring III', ring4: 'Ring IV' };
    const gear = h && h.equip ? Object.entries(slots).filter(([slot]) => h.equip[slot])
      .map(([slot, label]) => '<span><b>' + label + ':</b> ' + escapeHtml(h.equip[slot].name || h.equip[slot].base || 'Equipped') + '</span>').join('') : '';
    text.innerHTML = (h ? `<h2>${escapeHtml(h.name)}</h2><p><b style="color:#ffd34a">Level ${h.level} ${C.name}</b> · Depth ${h.depth} · Deepest ${h.deepest || 0} · ${fmtInt(h.gold)} gold</p>` : `<h2>${C.name}</h2>`) +
      `<p>${escapeHtml(C.desc)}</p><p class="dim">Skill trees: <b style="color:#e9dcc4">${C.trees.join(' · ')}</b><br>Primary attribute: <b style="color:#ffd34a">${ATTRS[C.primary].name}</b> · Life ${C.life} · Mana ${C.mana}</p>` +
      (gear ? '<div class="class-gear-summary" aria-label="Saved equipped gear">' + gear + '</div>' : '');
    for (const id in cards) cards[id].classList.toggle('sel', id === sel);
    name.style.display = h ? 'none' : '';
    go.innerHTML = h ? 'Play' : 'Begin';
    s.classList.toggle('del-mode', delMode);
    delBtn.innerHTML = delMode ? 'Cancel' : 'Delete';
  };
  const delHero = (id) => {
    delMode = false;
    renderInfo();
    UI.confirm('Delete hero?', `Permanently delete ${escapeHtml(heroes[id].name)}, the ${CLASSES[id].name}? You can then start a new ${CLASSES[id].name}.`, () => { deleteClassSaves(id); classSelect(id, back); }, 'Delete');
  };
  for (const id of CLASS_IDS) {
    const card = el('div', 'class-card' + (heroes[id] ? ' has-hero' : ''));
    const anim = heroCanvas(id);
    card.appendChild(anim.canvas);
    showSavedGear(id, anim);
    const h = heroes[id];
    if (h) card.insertAdjacentHTML('beforeend', `<div class="card-lv">Lv ${h.level}</div>`);
    card.insertAdjacentHTML('beforeend', plaque(h ? h.name : CLASSES[id].name));
    card.dataset.id = id;
    excitable(card, anim);
    card.onclick = () => {
      if (delMode && heroes[id]) { sfx('ui'); delHero(id); return; }
      if (sel !== id) { sel = id; sfx('ui'); renderInfo(); } anim.burst(1.2); big.burst(1.4);
    };
    card.ondblclick = () => { if (!delMode) start(); };
    grid.appendChild(card);
    cards[id] = card;
  }
  s.appendChild(grid);
  s.appendChild(info);
  row.style.justifyContent = 'center';
  row.style.margin = '6px 0 14px';
  name.placeholder = 'Hero name';
  name.maxLength = 18;
  const backBtn = el('button', 'btn', 'Back');
  backBtn.onclick = () => { sfx('ui'); back(); };
  delBtn.onclick = () => {
    sfx('ui');
    if (!Object.keys(heroes).length) return;
    if (!delMode && heroes[sel]) { delHero(sel); return; }
    delMode = !delMode;
    renderInfo();
  };
  const start = async () => {
    sfx('ui');
    await Cloud.settle();
    const h = heroesByClass()[sel];   // fresh: the cloud may have brought this class's hero in
    if (h) {
      G.game.loadChar(h);
    } else {
      const enteredName = name.value.trim() || CLASSES[sel].name;
      const val = validateCharName(enteredName);
      if (!val.valid) {
        UI.alert('Invalid Name', val.error);
        return;
      }
      G.game.newChar(sel, val.name);
    }
  };
  go.onclick = start;
  name.onkeydown = (e) => { if (e.key === 'Enter') start(); };
  row.append(backBtn, delBtn, name, go);
  s.appendChild(row);
  renderInfo();
  show(s);
  s.refresh = () => classSelect(sel, back);
}

/** o.where / o.note replace the "Depth N" line and the descent note (the Eternal Breach). */
export function deathScreen(depth, killer, onReturn, o = {}) {
  const s = el('div', 'screen');
  s.innerHTML = `<div class="death-title">YOU HAVE DIED</div><p style="font-size:18px">Slain ${o.where || `on Depth ${depth}`}${killer ? ` by <b style="color:#ff8060">${escapeHtml(killer)}</b>` : ''}.</p><p class="dim" style="max-width:520px;text-align:center;padding:0 12px">${o.note || `Your gear, levels and skills endure — but you must fight back down from Depth ${Math.max(1, Math.floor((depth - 1) / 5) * 5 - 4)}.`}</p>`;
  const b = el('button', 'btn big red', 'Return to Town');
  b.onclick = () => { sfx('ui'); hide(); onReturn(); };
  s.appendChild(b);
  show(s);
}

export function victoryScreen(onContinue) {
  const c = G.char;
  const s = el('div', 'screen');
  s.innerHTML = `<img class="title-logo" src="assets/ui/logo.webp" style="max-height:28vh"><div class="death-title" style="color:#ffb030;text-shadow:0 0 30px #f80">VELSCOUR HAS FALLEN</div>
  <p style="font-size:18px;text-align:center;max-width:620px;padding:0 12px">${escapeHtml(c.name)} the ${CLASSES[c.classId].name} has slain the Demon Lord at the bottom of the world.</p>
  <p class="dim">Level ${c.level} · ${fmtInt(c.kills || 0)} kills · ${c.deaths || 0} deaths</p>
  <p class="dim" style="text-align:center;max-width:560px">The abyss stirs still. Endless Torment depths beyond 500 now await the truly mad.</p>`;
  const b = el('button', 'btn big', 'Continue');
  b.onclick = () => { sfx('ui'); hide(); onContinue(); };
  s.appendChild(b);
  show(s);
}

let activeSettingsTab = 'general';

export function settingsDialog() {
  const st = G.settings;
  const html = `<div class="settings-tabs">
    <button type="button" class="settings-tab-btn" data-tab="general">General</button>
    <button type="button" class="settings-tab-btn" data-tab="audio">Audio</button>
    <button type="button" class="settings-tab-btn" data-tab="graphics">Graphics</button>
    <button type="button" class="settings-tab-btn" data-tab="hud">HUD &amp; UI</button>
    <button type="button" class="settings-tab-btn" data-tab="autoplay">Auto-Play</button>
  </div>
  <div class="settings-tab-pane" data-pane="general">
    <div class="settings-grid">
      <label>Cloud save (Google account)</label><button class="btn small" data-cloud></button>
      <label>Hero backups</label><button class="btn small" data-backups>View</button>
      <label>Pause while menus open</label><input type="checkbox" data-k="pauseMenus" ${st.pauseMenus !== false ? 'checked' : ''}>
      <label title="Off: a Sky Battle cut scene you have already watched once plays at 20x">Don't skip cutscenes</label><input type="checkbox" data-k="noSkipCine" ${st.noSkipCine ? 'checked' : ''}>
      <label title="Summons, totems and turrets on your skill bar are cast again the moment one is missing (timed ones only with an enemy near). Auto-play does its own summoning">Auto-cast summons</label><input type="checkbox" data-k="autoSummon" ${st.autoSummon !== false ? 'checked' : ''}>
    </div>
  </div>
  <div class="settings-tab-pane" data-pane="audio">
    <div class="settings-grid">
      <label>Sound effects</label><input type="range" min="0" max="1" step="0.05" value="${st.sfx}" data-k="sfx">
      <label>Music</label><input type="range" min="0" max="1" step="0.05" value="${st.music}" data-k="music">
      <label>Ambience</label><input type="range" min="0" max="1" step="0.05" value="${st.amb ?? 0.5}" data-k="amb">
    </div>
  </div>
  <div class="settings-tab-pane" data-pane="graphics">
    <div class="settings-grid">
      <label title="Watch the game through the hero's eyes. A/D or the joystick turn, W/S walk; click the floor to walk there">First-person view</label><input type="checkbox" data-k="firstPerson" ${st.firstPerson ? 'checked' : ''}>
      <label>Camera zoom</label><input type="range" min="0.7" max="1.6" step="0.05" value="${st.zoom}" data-k="zoom">
      <label title="30 draws half the frames: smoother than a frame rate that keeps dipping, and a phone stays cooler (a hot phone slows itself down after a long session)">Frame rate cap</label><select data-k="fpsCap"><option value="0">None</option><option value="30">30 fps (cooler phone)</option></select>
      <label>Gore</label><select data-k="gore"><option value="0">Off</option><option value="1">Bloody</option><option value="2">Extreme</option></select>
      <label>Screen shake</label><input type="checkbox" data-k="shake" ${st.shake ? 'checked' : ''}>
      <label title="Reduce full-screen flashes, flashbangs, and rapid hit strobing">Reduce flashing effects</label><input type="checkbox" data-k="reduceFlashing" ${st.reduceFlashing ? 'checked' : ''}>
      <label title="The spell effects pass: forked lightning, layered explosions, flame tongues, lasers, rifts, frost ferns, elite auras and more (off: the plain looks)">Spell effects</label><input type="checkbox" data-k="spellFx" ${st.spellFx !== false ? 'checked' : ''}>
      <label title="Shockwaves bend the scene behind them, black holes lens it, fire shimmers with heat (costs a little GPU time)">Distortion (shockwaves, heat)</label><input type="checkbox" data-k="distort" ${st.distort !== false ? 'checked' : ''}>
      <label title="The photosensitive epilepsy warning shown after &quot;Click to awaken&quot; (its &quot;Don't show this window again&quot; box turns this off)">Flashing-lights warning at start</label><input type="checkbox" data-k="flashWarning" ${st.flashWarning !== false ? 'checked' : ''}>
      <label title="The hero, monsters and pets keep a coloured outline over spells, walls and darkness (hidden only behind another creature)">See-through outlines</label><input type="checkbox" data-k="outlines" ${st.outlines !== false ? 'checked' : ''}>
      <label title="A line along the foot of the dungeon's walls, drawn over every spell (not over creatures)">Outline wall bases</label><input type="checkbox" data-k="wallLines" ${st.wallLines ? 'checked' : ''}>
      <label title="Heroes, their armor and their helmets as smooth high-resolution paintings instead of pixel art (downloads a little more as you change gear)">High-resolution player sprites</label><input type="checkbox" data-k="hiResHero" ${st.hiResHero ? 'checked' : ''}>
      <label title="The hero holds his weapon and off-hand, each in its own look">Show weapons and off-hands</label><input type="checkbox" data-k="heldGear" ${st.heldGear !== false ? 'checked' : ''}>
      <label title="Glows, particles and gem sparks on held weapons, and sparkles on rare armor and helmets (with weapons shown)">Weapon and gear effects</label><input type="checkbox" data-k="heldFx" ${st.heldFx !== false ? 'checked' : ''}>
      <label title="The Death Knight's flying sword: his equipped sword as a flat 2D object, the same sword as a live 3D model, or the old Runeblade">Death Knight's flying sword</label><select data-k="dkBlade" data-str="1">${[['sprite', 'Equipped sword (2D)'], ['model', 'Equipped sword (3D)'], ['runeblade', 'Runeblade']].map(([v, n]) => `<option value="${v}"${(st.dkBlade || 'sprite') === v ? ' selected' : ''}>${n}</option>`).join('')}</select>
    </div>
  </div>
  <div class="settings-tab-pane" data-pane="hud">
    <div class="settings-grid">
      <label title="WARNINGs for enemy attacks, quest updates and a few notices at a time crawl along a bar across the top of the screen; everything else goes to the small log lines. Off: the old centre messages and log lines">Top-of-screen ticker</label><input type="checkbox" data-k="ticker" ${st.ticker !== false ? 'checked' : ''}>
      <label>Ticker size</label><input type="range" min="0.6" max="1.8" step="0.05" value="${st.tickerSize ?? 1}" data-k="tickerSize">
      ${TICKER_KINDS.map(([, k, n, d]) => `<label>&nbsp;&nbsp;Ticker shows ${n}</label><input type="checkbox" data-k="${k}" ${(st[k] ?? d) !== false ? 'checked' : ''}>`).join('')}
      <label>Damage numbers</label><input type="checkbox" data-k="dmgNumbers" ${st.dmgNumbers ? 'checked' : ''}>
      <label title="Off: a bar shows only for a moment over a monster you hit, and never over bosses">Life bars over every enemy (bosses too)</label><input type="checkbox" data-k="lifeBars" ${st.lifeBars !== false ? 'checked' : ''}>
      <label>Hero stats plaque (Battle Ledger)</label><input type="checkbox" data-k="showHeroStats" ${st.showHeroStats !== false ? 'checked' : ''}>
      <label>Target info box</label><input type="checkbox" data-k="showTargetBox" ${st.showTargetBox !== false ? 'checked' : ''}>
      <label>Target portrait sprite</label><input type="checkbox" data-k="showTargetSprite" ${st.showTargetSprite !== false ? 'checked' : ''}>
      <label title="An icon per summoning skill next to the buffs, with how many of its minions are out">Minion counts with the buffs</label><input type="checkbox" data-k="minionCounts" ${st.minionCounts !== false ? 'checked' : ''}>
      <label>Show gold labels</label><input type="checkbox" data-k="showGoldLabels" ${st.showGoldLabels ? 'checked' : ''}>
      <label>Hide dropped item names</label><input type="checkbox" data-k="hideItemNames" ${st.hideItemNames ? 'checked' : ''}>
      <label title="Off: the best drops are named first and lesser ones only close by, so a big fight's loot doesn't bury the screen; hover any item for its name">Show every item name</label><input type="checkbox" data-k="allItemNames" ${st.allItemNames ? 'checked' : ''}>
      <label>Standard skill bar on mobile (landscape)</label><input type="checkbox" data-k="mobileSkillBar" ${st.mobileSkillBar !== false ? 'checked' : ''}>
    </div>
  </div>
  <div class="settings-tab-pane" data-pane="autoplay">
    <div class="settings-grid">
      <label>Auto-pickup items</label><input type="checkbox" data-k="autoLoot" ${st.autoLoot ? 'checked' : ''}>
      <label>Loot filter (what auto-pickup and auto-play pick up)</label><button class="btn small" data-loot-filter>${lootFilter().on ? 'On' : 'Off'} · Set up</button>
      <label>Lock skill bar (auto-play only fills empty slots)</label><input type="checkbox" data-k="lockSkillBar" ${st.lockSkillBar ? 'checked' : ''}>
      <label>Auto skill point assignment (auto-play)</label><input type="checkbox" data-k="autoSkillPoints" ${st.autoSkillPoints !== false ? 'checked' : ''}>
      <label title="Off: auto-play leaves your attribute points (Strength, Dexterity, Vitality, Energy) for you to spend">Auto attribute point assignment (auto-play)</label><input type="checkbox" data-k="autoStatPoints" ${st.autoStatPoints !== false ? 'checked' : ''}>
      <label title="Off: auto-play never equips, sells, buys, stashes, sockets, upgrades or enchants gear; in town it only buys potions. A full bag doesn't stop it: it keeps playing and leaves new gear on the ground. Locked items (the lock in the item's panel) are never touched either way">Auto-play manages gear (equip, sell, buy, upgrade)</label><input type="checkbox" data-k="autoGear" ${st.autoGear !== false ? 'checked' : ''}>
    </div>
  </div>`;
  const d = UI.dialog({ title: 'Settings', html, cls: 'settings-dialog', buttons: [{ label: 'Done', fn: () => { camera.computeZoom(); if (UI.hud && UI.hud.applyVisibilitySettings) UI.hud.applyVisibilitySettings(); saveSettings(); } }] });
  const tabBtns = d.box.querySelectorAll('.settings-tab-btn');
  const tabPanes = d.box.querySelectorAll('.settings-tab-pane');
  const setTab = (name) => {
    activeSettingsTab = name;
    tabBtns.forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === name));
    tabPanes.forEach((pane) => pane.classList.toggle('active', pane.dataset.pane === name));
  };
  tabBtns.forEach((btn) => {
    btn.onclick = () => {
      sfx('ui');
      setTab(btn.dataset.tab);
    };
  });
  if (!['general', 'audio', 'graphics', 'hud', 'autoplay'].includes(activeSettingsTab)) activeSettingsTab = 'general';
  setTab(activeSettingsTab);
  d.box.querySelector('[data-k=gore]').value = String(st.gore);
  d.box.querySelector('[data-k=fpsCap]').value = String(st.fpsCap || 0);
  d.box.querySelector('[data-backups]').onclick = () => { sfx('ui'); backupsDialog(); };
  const cb = d.box.querySelector('[data-cloud]');
  cloudRow = () => {
    if (!cb.isConnected) { cloudRow = null; return; }
    const u = Cloud.user;
    cb.textContent = u ? `${u.name || u.email || 'Signed in'} · ${{ syncing: 'syncing…', loading: 'connecting…', offline: 'offline', error: 'problem', conflict: 'choose a copy' }[Cloud.status] || 'synced'}` : 'Sign in with Google';
  };
  cloudRow();
  // the SDK loads as the pointer reaches the button, so the popup can open inside the tap (only sign-ins load it)
  const warm = () => { if (!Cloud.signedIn) Cloud.preload().catch(() => {}); };
  cb.onpointerenter = cb.onpointerdown = cb.onfocus = warm;
  cb.onclick = () => {
    sfx('ui');
    if (Cloud.signedIn) { cloudDialog(() => cloudRow && cloudRow()); return; }
    cb.textContent = 'Signing in…';
    Cloud.signIn().then(() => { if (cloudRow) cloudRow(); if (G.mode !== 'game') conflictDialogs(); }).catch((e) => {
      if (cloudRow) cloudRow();
      if (String(e && e.code) === 'auth/popup-blocked' && !cb.dataset.again) { cb.dataset.again = 1; cb.textContent = 'Tap again to sign in'; return; }
      const msg = cloudErr(e);
      if (msg) UI.dialog({ title: 'Cloud Save', html: `<p>${msg}</p>`, buttons: [{ label: 'OK' }] });
    });
  };
  const lf = d.box.querySelector('[data-loot-filter]');
  lf.onclick = () => { sfx('ui'); lootFilterDialog(() => { lf.textContent = `${lootFilter().on ? 'On' : 'Off'} · Set up`; }); };
  d.box.querySelectorAll('[data-k]').forEach((inp) => {
    inp.oninput = inp.onchange = () => {
      const k = inp.dataset.k;
      st[k] = inp.type === 'checkbox' ? inp.checked : inp.dataset.str ? inp.value : Number(inp.value);
      if (k === 'mobileSkillBar' && UI.hud) UI.hud.layoutMobile();
      if ((k === 'showHeroStats' || k === 'showTargetBox' || k === 'showTargetSprite') && UI.hud && UI.hud.applyVisibilitySettings) UI.hud.applyVisibilitySettings();
      applyVolumes();
      saveSettings();
    };
  });
}

/** Settings > Loot filter: the lowest rarity of each item type auto-pickup grabs (game/lootfilter.js). */
export function lootFilterDialog(onDone) {
  const f = lootFilter() || {};
  const hue = ['white', 'green', 'blue', 'purple', 'orange', 'red', 'cyan'];
  const opts = `<option value="-1">None</option>` + RARITY.map((r, i) => `<option value="${i}" style="color:${r.color}">${r.name}${i < RARITY.length - 1 ? ' or better' : ''} (${hue[i]})</option>`).join('');
  const gemGradeNames = ['Chipped', 'Flawed', 'Standard', 'Flawless', 'Perfect', 'Royal', 'Imperial', 'Celestial', 'Abyssal', 'Eternal'];
  const gemOpts = `<option value="-1">None</option>` + gemGradeNames.map((name, i) => `<option value="${i}">${name}${i < gemGradeNames.length - 1 ? ' or better' : ''}</option>`).join('');
  const html = `<div class="settings-grid">
    <label><b>Use the loot filter</b></label><input type="checkbox" data-f="on" ${f.on ? 'checked' : ''}>
    ${(FILTER_ROWS || []).map((r) => `<label>${r.name}</label><select data-f="${r.k}">${opts}</select>`).join('')}
    <label>Gems & Runes</label><select data-f="gems">${gemOpts}</select>
    <label>Auto-play also picks up upgrades it will wear</label><input type="checkbox" data-f="upgrades" ${f.upgrades ? 'checked' : ''}>
    <label>Auto-play keeps what passes (stores it in the chest instead of selling it)</label><input type="checkbox" data-f="keep" ${f.keep ? 'checked' : ''}>
  </div><p class="dim" style="font-size:12px;max-width:520px">With the filter on, auto-play and walk-over pickup take only what passes. Clicking or tapping an item still picks it up, and sealed treasures always pass.</p>`;
  const d = UI.dialog({ title: 'Loot Filter', html, buttons: [{ label: 'Done', fn: () => { saveSettings(); onDone && onDone(); } }] });
  d.box.querySelectorAll('[data-f]').forEach((inp) => {
    if (inp.tagName === 'SELECT') inp.value = String(f[inp.dataset.f] ?? 0);
    inp.onchange = () => { f[inp.dataset.f] = inp.type === 'checkbox' ? inp.checked : Number(inp.value); saveSettings(); onDone && onDone(); };
  });
  return d;
}

export function helpDialog() {
  const html = `<div class="help-keys">
    <div><b style="color:#ffe2a0">PC</b></div>
    <div><kbd>Left click</kbd> move / attack / pick up / talk</div>
    <div><kbd>Shift</kbd>+click attack in place</div>
    <div><kbd>W A S D</kbd> move directly</div>
    <div><kbd>Right click</kbd> right-click skill</div>
    <div><kbd>&#96;</kbd> <kbd>1</kbd>–<kbd>9</kbd> <kbd>0</kbd> <kbd>-</kbd> <kbd>=</kbd> cast skills at the cursor (13 keys + both mouse buttons)</div>
    <div><kbd>Z</kbd> <kbd>X</kbd> <kbd>C</kbd> <kbd>V</kbd> potions</div>
    <div><kbd>R</kbd> <kbd>E</kbd> <kbd>Y</kbd> <kbd>U</kbd> <kbd>O</kbd> macros: several skills on one key, set up from the skill tree's <b>Macros</b> button (or the menu)</div>
    <div><kbd>C</kbd> character · <kbd>I</kbd> bag · <kbd>K</kbd> skill tree · <kbd>T</kbd> passive talent tree · <kbd>Q</kbd> quest log</div>
    <div><kbd>Tab</kbd>/<kbd>M</kbd> map · <kbd>Esc</kbd> menu · wheel zoom</div>
    <div><kbd>Alt</kbd>+<kbd>P</kbd> or the <b>Auto</b> button: auto-play (the hero fights, loots, shops and delves on autopilot)</div>
    <div><kbd>G</kbd> MADNESS · <kbd>F</kbd> CLASS ULTIMATE (Smite, Cataclysm, Supernova, etc.), then click where it should strike (both fill as you fight) · <kbd>H</kbd> HEARTHSTONE (two-way town portal) · <kbd>F1</kbd> How to Play</div>
    <div><b style="color:#ffe2a0">While the hero plays</b></div>
    <div>Click or tap <b style="color:#ffd040">gilded critters</b> before they get away (follow the red arrows): each is worth a big sum of experience (a Golden Scarab, a pile of gold). Auto-play leaves them to you.</div>
    <div>Now and then an Epic or better drops <b style="color:#ffdf8a">sealed</b>: break the seals from the SEALED button or the inventory. Auto-play waits in town when the bag is full of what it can't sell, until a slot is free.</div>
    <div><b>Loot filter</b> (Settings): pick which weapons, off-hands, armor and rings (by rarity) and whether gems get picked up, by auto-play and by walking over them.</div>
    <div>Pick one of three portals down at each cleared exit (auto-play picks after 8 seconds). Set auto-play's stance, and pull the <b style="color:#ffc040">Greed</b> lever for tougher depths and richer drops; a death loses the Hoard.</div>
    <div><b style="color:#ffe2a0">Mobile</b></div>
    <div>Left thumb: virtual joystick</div>
    <div>Tap the world: move / attack / talk</div>
    <div>Right cluster: skills (hold to repeat, long-press to change; the &#8644; button flips to the second page of skills)</div>
    <div>Tap potions on the bar to drink</div>
    <div>Pinch with two fingers: zoom in and out</div>
    <div>Macros you set up (skill tree, <b>Macros</b>) get a purple button each by the skills</div>
    <div><b style="color:#ffe2a0">Goal</b></div>
    <div>Enter the portal in town. Find the exit of each depth — it is sealed until its guardian falls.</div>
    <div>Die and you restart a few depths back (the start of the previous five), keeping everything else.</div>
    <div>Reach Depth 500 and slay Demon Lord Velscour.</div>
    <div><b style="color:#ffe2a0">Growing stronger</b></div>
    <div><b>Rings</b> (four slots): each carries augments that change a skill, a kind of skill or every skill — burning or venomous hits, chain lightning, a storm tether to your orbiting weapons, meteors, extra projectiles and more. The Jeweler sells them; guardians drop them.</div>
    <div><b>Skill mastery</b>: every skill levels from 1 to 1000 as you use it and kill with it, growing stronger and its effects bigger.</div>
    <div><b>Gem Forge</b> (Gem Merchant): fuse three gems into the next grade, or refine one, up to Eternal.</div>
  </div>`;
  UI.dialog({ title: 'How to Play', html, buttons: [{ label: 'Got it' }] });
}

export function pauseMenu() {
  const d = UI.dialog({
    title: 'Paused',
    html: `<p class="dim">${escapeHtml(G.char.name)} · Level ${G.char.level} · Depth ${G.char.depth}</p>`,
    buttons: [
      { label: 'Resume' },
      { label: 'Settings', fn: settingsDialog },
      { label: 'Macros', fn: () => G.ui.macros.open() },
      { label: 'How to Play', fn: helpDialog },
      {
        label: 'Save & Quit',
        cls: 'red',
        keepOpen: true,
        fn: async (close) => {
          const btn = d.box.querySelector('button.red');
          if (btn) {
            btn.disabled = true;
            btn.textContent = 'Saving...';
          }
          try {
            await G.game.quitToTitle();
          } finally {
            close();
          }
        },
      },
    ],
  });
  return d;
}

export { $, A };
