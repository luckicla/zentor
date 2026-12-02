'use strict';
// Choosing several songs at once (2.5): «Seleccionar» in a song's menu (⋮ / long-press / right click), or
// Ctrl/⌘ + click on the PC. Then a tap on a row ticks it or unticks it (it doesn't play), and a bar at the
// bottom says how many and what to do with them: all of the list, add to a playlist, to the queue, out of
// MixUp, or delete the files (on the phone with Android's own dialog for files MixUp didn't create). Back,
// Esc or ✕ leave it.
//
//   V25.select.start(id?, rowEl?)   on (with that song ticked)      V25.select.stop()
//   V25.select.has(id)              ticked? (LV.row paints it)       V25.select.active()
(() => {
  if (typeof V25 === 'undefined' || typeof Mix === 'undefined') return;
  const { icon, esc } = V25;
  const t = s => Mix.t(s);
  // (the same drawings as the song menu's: menus.js)
  const IC = {
    queueEnd: '<path d="M4 6h16M4 12h16M4 18h9"/><path d="M18 15v6M15 18h6"/>',
    addList: '<path d="M4 6h12M4 12h12M4 18h7"/><path d="M18 14v7M14.5 17.5h7"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    hide: '<path d="M3 3l18 18"/><path d="M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 9 6 9 6a17 17 0 0 1-3 3.5M6.6 6.6C4.3 8.1 3 12 3 12s4 6 9 6a8.6 8.6 0 0 0 4.4-1.2"/>',
  };
  const sel = new Set();
  let on = false, bar = null, host = null;
  const isFile = tr => tr && !tr.yt && !String(tr.id).startsWith('yt-') && !String(tr.id).startsWith('sc-');
  const tracksOf = () => { const by = new Map(Mix.tracks().map(x => [x.id, x])); return [...sel].map(id => by.get(id)).filter(Boolean); };

  // the rows on screen show it (the ones drawn later ask has())
  const paintRows = () => document.querySelectorAll('#v25 .lv-row[data-track]').forEach(r => r.classList.toggle('lv-sel', on && sel.has(r.dataset.track)));

  function paintBar() {
    if (!bar) return;
    const n = sel.size, files = tracksOf().filter(isFile).length;
    // (the phone: just the number; the rows already show which)
    bar.querySelector('.sel-n').innerHTML = `${n}<span> ${esc(n === 1 ? t('seleccionada') : t('seleccionadas'))}</span>`;
    bar.querySelectorAll('[data-sel-need]').forEach(b => { b.disabled = !n; });
    const del = bar.querySelector('[data-sel="del"]');
    del.hidden = !files; del.disabled = !files;
    const all = ids();
    bar.querySelector('[data-sel="all"] span').textContent = all.length && all.every(id => sel.has(id)) ? t('Ninguna') : t('Todas');
  }
  // the songs of the list it started in (all of them, not only the rows drawn on screen)
  function ids() {
    if (host && host.isConnected && host._ids) return host._ids;
    return [...document.querySelectorAll('#v25 .v-view.on .lv-row[data-track], #v25 .lv-row[data-track]')].map(r => r.dataset.track);
  }

  function build() {
    bar = document.createElement('div');
    bar.className = 'v25-selbar';
    bar.setAttribute('role', 'toolbar');
    bar.innerHTML = `
      <button type="button" class="v-ibtn" data-sel="close" aria-label="${esc(t('Salir de la selección'))}" title="${esc(t('Salir de la selección'))}">${icon('<path d="M6 6l12 12M18 6L6 18"/>', 20)}</button>
      <b class="sel-n"></b>
      <button type="button" class="v-btn ghost sm" data-sel="all"><span></span></button>
      <span class="sel-acts">
        <button type="button" class="v-ibtn" data-sel="list" data-sel-need aria-label="${esc(t('Añadir a una playlist'))}" title="${esc(t('Añadir a una playlist'))}">${icon(IC.addList, 22)}</button>
        <button type="button" class="v-ibtn" data-sel="queue" data-sel-need aria-label="${esc(t('Añadir a la cola'))}" title="${esc(t('Añadir a la cola'))}">${icon(IC.queueEnd, 22)}</button>
        <button type="button" class="v-ibtn" data-sel="out" data-sel-need aria-label="${esc(t('Quitar de MixUp'))}" title="${esc(t('Quitar de MixUp'))}">${icon(IC.hide, 22)}</button>
        <button type="button" class="v-ibtn danger" data-sel="del" data-sel-need aria-label="${esc(t(Mix.android ? 'Borrar del móvil…' : 'Borrar del disco…'))}" title="${esc(t(Mix.android ? 'Borrar del móvil…' : 'Borrar del disco…'))}">${icon(IC.trash, 22)}</button>
      </span>`;
    bar.addEventListener('click', async e => {
      const b = e.target.closest('[data-sel]'); if (!b || b.disabled) return;
      const k = b.dataset.sel, list = tracksOf();
      if (k === 'close') return stop();
      if (k === 'all') { const all = ids(); const every = all.length && all.every(id => sel.has(id)); if (every) sel.clear(); else all.forEach(id => sel.add(id)); paintRows(); paintBar(); Mix.haptic?.('select'); return; }
      if (!list.length) return;
      if (k === 'list') { V25.popMenu(V25.addItems(list), b, { head: { title: t('Añadir a una playlist'), sub: LV.songs(list.length) } }); return; }
      if (k === 'queue') { Mix.enqueue(list); Mix.toast(`${LV.songs(list.length)} ${t('al final de la cola')}`); stop(); return; }
      if (k === 'out') {
        const files = list.filter(isFile).length;
        if (!await V25.confirm({ title: `${t('¿Quitar')} ${LV.songs(list.length)} ${t('de MixUp')}?`, text: files ? 'Los archivos no se borran: puedes volver a traerlas desde Ajustes.' : 'Sale de tu música, de tus playlists y de Me gusta.', ok: 'Quitar', danger: !files })) return;
        await Mix.forgetTracks(list); stop(); return;
      }
      if (k === 'del') { const files = list.filter(isFile); if (!files.length) return; await Mix.deleteTracks(files); stop(); }
    });
    document.getElementById('v25')?.append(bar) || document.body.append(bar);
  }

  function start(id, el) {
    if (!on) {
      on = true; sel.clear();
      host = el?.closest?.('.lv-vlist') || null;
      if (!bar) build();
      document.documentElement.classList.add('lv-selecting');
      requestAnimationFrame(() => bar.classList.add('on'));
    }
    if (id) sel.add(id);
    paintRows(); paintBar();
    Mix.haptic?.('select');
  }
  function stop() {
    if (!on) return;
    on = false; sel.clear(); host = null;
    document.documentElement.classList.remove('lv-selecting');
    bar?.classList.remove('on');
    paintRows();
  }
  function toggle(id) { if (sel.has(id)) sel.delete(id); else sel.add(id); paintRows(); paintBar(); Mix.haptic?.('tap'); }

  // while choosing: a tap (or long-press, or right click) on a song ticks it; nothing plays nor opens its menu
  const rowOf = e => e.target instanceof Element && e.target.closest('#v25') && !e.target.closest('.v25-selbar, .v-sheets, .v-sheet-wrap') ? e.target.closest('.lv-row[data-track]') : null;
  addEventListener('click', e => {
    const r = rowOf(e);
    if (on) { if (r) { e.preventDefault(); e.stopPropagation(); toggle(r.dataset.track); } return; }
    // PC: Ctrl/⌘ + click starts it
    if (r && (e.ctrlKey || e.metaKey) && V25.formFactor() === 'pc') { e.preventDefault(); e.stopPropagation(); start(r.dataset.track, r); }
  }, true);
  addEventListener('contextmenu', e => { if (!on) return; const r = rowOf(e); if (r) { e.preventDefault(); e.stopPropagation(); } }, true);
  addEventListener('pointerdown', e => { if (on && rowOf(e)) e.stopPropagation(); }, true);
  addEventListener('keydown', e => { if (on && e.key === 'Escape') { e.stopPropagation(); stop(); } }, true);
  // the back button leaves the selection first
  const hookBack = () => {
    if (window.ztBack?._sel) return;
    const prev = window.ztBack;
    if (typeof prev !== 'function') return;
    const f = () => { if (on) { stop(); return true; } return prev(); };
    f._sel = true; window.ztBack = f;
  };
  setTimeout(hookBack, 0); addEventListener('load', () => setTimeout(hookBack, 500));
  // another view (the list it started in is gone): out of the selection
  setInterval(() => { if (on && host && !host.isConnected) stop(); }, 700);
  // the library changed (songs taken out…): the bar's counts
  Mix.on('library', () => { if (!on) return; const have = new Set(Mix.tracks().map(x => x.id)); for (const id of [...sel]) if (!have.has(id)) sel.delete(id); paintBar(); });

  V25.select = { start, stop, has: id => on && sel.has(id), active: () => on };

  I18N.add({
    'Seleccionar': ['Select', 'Selecciona'], 'seleccionada': ['selected', 'seleccionada'], 'seleccionadas': ['selected', 'seleccionades'],
    'Todas': ['All', 'Totes'], 'Ninguna': ['None', 'Cap'], 'Salir de la selección': ['Leave selection', 'Surt de la selecció'],
  });
})();
