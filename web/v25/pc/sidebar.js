'use strict';

// MixUp 2.5 on the PC: the menu on the left (in the spirit of MixMusic's).
// The phone's sections (Inicio, Biblioteca, Plugins) plus Estadísticas and the
// DJ (if it's on), a small «Añadir música», then «Tus playlists» with covers:
// create one, drop songs on one, right-click for more.
// Collapsible to icons only and resizable (drag its edge).
// (2.5 PC fixes: the logo and the collapse button moved to the top bar; no
// «Buscar» here — the search box is the one at the top —, and nothing under
// «Biblioteca»: its tabs are inside the library view.)

(() => {
  const { esc, html } = V25;
  const { ic } = PC25;

  // the playlist on screen (the «playlist» view, or the library's old form)
  const plOpen = c => (c && c.id === 'playlist' ? c.params?.id : c && c.id === 'library' ? c.params?.playlist : null) || null;
  let offs = [];
  const OTHERS_SVG = '<svg class="v-ic" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="4" width="13" height="10" rx="1.6"/><path d="M6 18h6"/><rect x="15.5" y="8" width="6" height="12" rx="1.4"/></svg>';
  const NAV = {
    home: { label: 'Inicio', attrs: 'data-go="home"', icon: () => ic('home') },
    library: { label: 'Biblioteca', attrs: 'data-go="library"', icon: () => ic('library') },
    store: { label: 'Plugins', attrs: 'data-go="store"', icon: () => ic('store') },
    stats: { label: 'Estadísticas', attrs: 'data-act="stats"', icon: () => ic('stats') },
    others: { label: 'Otros aparatos', attrs: 'data-others hidden', icon: () => OTHERS_SVG },
    dj: { label: 'Modo DJ', attrs: 'data-act="dj" data-plugin="dj"', icon: () => ic('dj') },
    add: { label: 'Añadir música' },
  };
  const NAV_IDS = Object.keys(NAV);
  const navItems = () => { const l = PC25.prefs.sideItems; return Array.isArray(l) && l.length ? l.filter(id => NAV[id]) : NAV_IDS.slice(); };
  V25.part('sidebar', {
    mount(el) {
      offs = [];
      el.innerHTML = `<div class="pc-side">
        <div class="pc-nav"></div>
        <div class="pc-plhead"><h3>Tus playlists</h3><button type="button" class="v-ibtn" data-act="new" aria-label="Nueva playlist" title="Nueva playlist">${ic('plus', 18)}</button></div>
        <div class="pc-pls" role="list"></div>
      </div>
      <div class="pc-resize" data-resize="side" role="separator" aria-orientation="vertical" aria-label="Cambiar el ancho del menú" title="Arrastra para cambiar el ancho · doble clic: tamaño normal"></div>`;
      const pls = el.querySelector('.pc-pls'), nav = el.querySelector('.pc-nav');
      // the top of the menu: which buttons and in what order — this computer's (PC25.prefs.sideItems),
      // «Personalizar el menú» (the pencil on hover, or a right click), like the phone's bar
      const paintNav = () => {
        const on = navItems(), all = [...on, ...NAV_IDS.filter(id => !on.includes(id))];
        nav.innerHTML = all.map(id => {
          const it = NAV[id], off = !on.includes(id) ? ' pc-nb-off' : '';
          if (id === 'add') return `<button type="button" class="pc-add${off}" data-act="add" data-nav-id="add" title="${esc(Mix.t(it.label))}">${ic('plus', 16)}<span>${esc(Mix.t(it.label))}</span></button>`;
          return `<button type="button" class="pc-nb${off}" ${it.attrs} data-nav-id="${id}" title="${esc(Mix.t(it.label))}">${it.icon()}<span>${esc(Mix.t(it.label))}</span></button>`;
        }).join('') + `<button type="button" class="v-ibtn pc-navedit" data-act="navedit" aria-label="${esc(Mix.t('Personalizar el menú'))}" title="${esc(Mix.t('Personalizar el menú'))}">${ic('edit', 16)}</button>`;
        // (the «Otros aparatos» button is shown by gdrive-now.js only when it makes sense)
        try { const b = nav.querySelector('[data-others]'); if (b && typeof OtherDevices !== 'undefined' && OtherDevices.available) b.hidden = !OtherDevices.available(); } catch {}
        markNav();
      };
      function editNav() {
        V25.sheet({ title: Mix.t('Personalizar el menú'), body: (b) => {
          const paint = () => {
            const on = navItems(), all = [...on, ...NAV_IDS.filter(id => !on.includes(id))];
            b.innerHTML = `<p class="v-hint lv-ed-hint">${esc(Mix.t('Elige qué sale arriba en el menú y en qué orden.'))}</p><div class="lv-ed">${all.map(id => {
              const i = on.indexOf(id), it = NAV[id];
              return `<div class="lv-ed-row${i < 0 ? ' off' : ''}" data-id="${id}"><span class="lv-ed-ic">${id === 'add' ? ic('plus', 20) : it.icon()}</span><span class="lv-ed-name">${esc(Mix.t(it.label))}</span>
                <button type="button" class="v-ibtn" data-up ${i <= 0 ? 'disabled' : ''} aria-label="${esc(Mix.t('Subir'))}">${ic('<path d="M6 15l6-6 6 6"/>', 20)}</button>
                <button type="button" class="v-ibtn" data-down ${i < 0 || i === on.length - 1 ? 'disabled' : ''} aria-label="${esc(Mix.t('Bajar'))}">${ic('<path d="M6 9l6 6 6-6"/>', 20)}</button>
                <button type="button" class="v-switch${i >= 0 ? ' on' : ''}" data-tog role="switch" aria-checked="${i >= 0}" aria-label="${esc(Mix.t(it.label))}"></button></div>`;
            }).join('')}</div><div class="lv-dlg-btns"><button type="button" class="v-btn ghost sm" data-reset>${esc(Mix.t('Restablecer'))}</button></div>`;
          };
          b.onclick = e => {
            if (e.target.closest('[data-reset]')) { PC25.setPrefs({ sideItems: null }); paint(); return; }
            const r = e.target.closest('[data-id]'); if (!r) return;
            const id = r.dataset.id, on = navItems().slice(), i = on.indexOf(id);
            if (e.target.closest('[data-tog]')) { if (i >= 0) { if (on.length > 1) on.splice(i, 1); else return Mix.toast(Mix.t('Deja al menos uno')); } else on.push(id); }
            else if (e.target.closest('[data-up]') && i > 0) on.splice(i - 1, 0, on.splice(i, 1)[0]);
            else if (e.target.closest('[data-down]') && i >= 0 && i < on.length - 1) on.splice(i + 1, 0, on.splice(i, 1)[0]);
            else return;
            if (!e.target.closest('[data-tog]')) Mix.haptic('select');
            V25.flip ? V25.flip(b, '.lv-ed-row', 'data-id', () => { PC25.setPrefs({ sideItems: on }); paint(); }) : (PC25.setPrefs({ sideItems: on }), paint());
          };
          paint();
        } });
      }

      const paintPls = () => {
        const list = Mix.playlists(), ctx = Mix.context(), playing = Mix.playing();
        const cur = V25.current();
        const h = list.map(p => {
          const live = ctx && ctx.type === 'list' && ctx.id === p.id;
          const sel = plOpen(cur) === p.id;
          const art0 = p.cover ? html.art(p.cover, 'list') : p.liked ? `<span class="v-art pc-liked-art">${ic('heart', 20)}</span>` : mosaic(p);
          // ▶ over the cover on hover (‖ while it's the one playing): plays it, or pauses / resumes it
          const pp = live && playing, lbl = Mix.t(pp ? 'Pausa' : live ? 'Reanudar' : 'Reproducir');
          const art = `<span class="pc-plart">${art0}<button type="button" class="pc-plplay${live ? ' live' : ''}" data-plplay="${esc(p.id)}" aria-label="${esc(lbl)}" title="${esc(lbl)}">${ic(pp ? 'pause' : 'play', 18)}</button></span>`;
          return `<div class="pc-pl${sel ? ' sel' : ''}${live ? ' live' : ''}" role="listitem button" tabindex="0" data-pl="${esc(p.id)}" data-drop-pl="${esc(p.id)}" title="${esc(p.name)}">
            ${art}<span class="pc-pl-tx"><b>${esc(p.name)}</b><small>${p.liked ? Mix.t('Playlist automática') : Mix.t('Playlist')} · ${p.count} ${Mix.t(p.count === 1 ? 'canción' : 'canciones')}</small></span>
            ${live ? `<span class="pc-eq${playing ? ' on' : ''}" aria-label="Sonando"><i></i><i></i><i></i></span>` : ''}</div>`;
        }).join('') || `<p class="pc-plempty">${esc(Mix.t('Crea tu primera playlist con el botón +'))}</p>`;
        // (only when something changed: never under a song being dragged onto it)
        if (h !== lastPls) { lastPls = h; pls.innerHTML = h; }
      };
      let lastPls = '';
      const mosaic = p => p.covers && p.covers.length >= 4
        ? `<span class="v-art pc-mosaic">${p.covers.slice(0, 4).map(u => `<img src="${esc(u)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`).join('')}</span>`
        : html.art(p.covers && p.covers[0], 'list');
      const markNav = () => {
        const c = V25.current(), id = c?.id, tab = c?.params?.tab;
        const libSub = id === 'library' && (c.params.playlist || c.params.album || c.params.artist);
        el.querySelectorAll('.pc-nb[data-go]').forEach(b => b.classList.toggle('sel', b.dataset.go === id && !(id === 'library' && libSub && !tab)));
        el.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('sel', id === 'library' && b.dataset.tab === (tab || '')));
        const po = plOpen(c);
        el.querySelectorAll('.pc-pl').forEach(b => b.classList.toggle('sel', po === b.dataset.pl));
      };
      // (the collapse button lives in the top bar now: topbar.js)
      const paintMode = () => {};

      el.onclick = e => {
        const pb = e.target.closest('[data-plplay]');
        if (pb) { e.stopPropagation(); const id = pb.dataset.plplay, c = Mix.context(); if (c && c.type === 'list' && c.id === id) Mix.toggle(); else Mix.playPlaylist(id); return; }
        const g = e.target.closest('[data-go]');
        if (g) { PC25.goRoot(g.dataset.go); return; }
        const t = e.target.closest('[data-tab]');
        if (t) { PC25.goRoot('library', { tab: t.dataset.tab }); return; }
        const p = e.target.closest('[data-pl]');
        if (p) { PC25.open.playlist(p.dataset.pl); return; }
        const a = e.target.closest('[data-act]'); if (!a) return;
        const k = a.dataset.act;
        if (k === 'add') V25.addMenu ? V25.addMenu(a) : Mix.addLocalFiles();
        else if (k === 'new') newPlaylist();
        else if (k === 'stats') Mix.stats.open();
        else if (k === 'dj') Mix.dj.open();
        else if (k === 'collapse') PC25.setPrefs({ sideMini: !PC25.prefs.sideMini });
        else if (k === 'navedit') editNav();
      };
      el.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.pc-pl')) { e.preventDefault(); e.stopPropagation(); e.target.click(); } };
      // right click on a playlist: play, queue, rename, delete
      el.oncontextmenu = e => {
        // (on the top of the menu: «Personalizar el menú»)
        if (e.target.closest('.pc-nav')) { e.preventDefault(); e.stopPropagation(); if (V25.popMenu) V25.popMenu([{ icon: 'edit', label: 'Personalizar el menú', run: editNav }], e); else editNav(); return; }
        const p = e.target.closest('[data-pl]'); if (!p) return;
        e.preventDefault(); e.stopPropagation();
        // the 2.5 playlist menu (menus.js), if it's there
        if (V25.playlistMenu) { V25.playlistMenu(p.dataset.pl, e); return; }
        const pl = Mix.playlist(p.dataset.pl); if (!pl) return;
        const items = [
          { label: Mix.t('Reproducir'), icon: 'play', run: () => Mix.playPlaylist(pl.id) },
          { label: Mix.t('Añadir a la cola'), icon: 'queue', run: () => { Mix.enqueue(pl.tracks); Mix.toast(Mix.t('Añadida a la cola')); } },
        ];
        if (!pl.liked) {
          items.push({ label: Mix.t('Cambiar el nombre'), icon: PC25.ICONS.edit, run: () => askName(Mix.t('Cambiar el nombre'), pl.name, n => Mix.pl.rename(pl.id, n)) });
          items.push({ label: Mix.t('Eliminar la playlist'), icon: PC25.ICONS.trash, run: () => confirmDel(pl) });
        }
        V25.menu(items, { title: pl.name });
      };

      function askName(title, value, done) {
        V25.sheet({ title, body: (b, close) => {
          b.innerHTML = `<form class="pc-form"><label class="v-search v-search-big"><input type="text" maxlength="80" value="${esc(value || '')}" placeholder="${esc(Mix.t('Nombre de la playlist'))}" aria-label="${esc(Mix.t('Nombre de la playlist'))}"></label>
            <div class="pc-form-btns"><button type="button" class="v-btn ghost" data-x>${esc(Mix.t('Cancelar'))}</button><button type="submit" class="v-btn">${esc(Mix.t('Guardar'))}</button></div></form>`;
          const i = b.querySelector('input');
          setTimeout(() => { i.focus(); i.select(); }, 60);
          b.querySelector('[data-x]').onclick = close;
          b.querySelector('form').onsubmit = ev => { ev.preventDefault(); const n = i.value.trim(); if (!n) { i.focus(); return; } close(); done(n); };
        } });
      }
      function newPlaylist() {
        const n = Mix.playlists().filter(p => !p.liked).length + 1;
        askName(Mix.t('Nueva playlist'), `${Mix.t('Mi playlist')} n.º ${n}`, name => {
          const r = Mix.pl.create(name);
          const id = r && (r.id || r);
          if (typeof id === 'string') PC25.open.playlist(id);
        });
      }
      function confirmDel(pl) {
        V25.sheet({ title: Mix.t('¿Eliminar la playlist?'), body: (b, close) => {
          b.innerHTML = `<p class="v-hint">«${esc(pl.name)}» · ${pl.count} ${esc(Mix.t(pl.count === 1 ? 'canción' : 'canciones'))}. ${esc(Mix.t('Las canciones no se borran de tu música.'))}</p>
            <div class="pc-form-btns"><button type="button" class="v-btn ghost" data-x>${esc(Mix.t('Cancelar'))}</button><button type="button" class="v-btn pc-danger" data-ok>${esc(Mix.t('Eliminar'))}</button></div>`;
          b.querySelector('[data-x]').onclick = close;
          b.querySelector('[data-ok]').onclick = () => { close(); const c = V25.current(); Mix.pl.remove(pl.id); if (plOpen(c) === pl.id) PC25.goRoot('home'); };
        } });
      }

      /* ---- resizing: drag the edge; narrower than ~150 px = icons only ---- */
      const handle = el.querySelector('[data-resize]');
      handle.addEventListener('pointerdown', e => {
        if (e.button !== 0 || innerWidth < 1100) return;
        e.preventDefault();
        handle.setPointerCapture(e.pointerId);
        const left = el.getBoundingClientRect().left;
        document.getElementById('v25')?.classList.add('pc-resizing');
        const move = ev => {
          const w = ev.clientX - left;
          if (w < 150) { if (!PC25.prefs.sideMini) PC25.setPrefs({ sideMini: true }); }
          else PC25.setPrefs({ sideMini: false, sideW: PC25.clamp(w, 220, 400) });
        };
        const up = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up); document.getElementById('v25')?.classList.remove('pc-resizing'); };
        handle.addEventListener('pointermove', move);
        handle.addEventListener('pointerup', up);
        handle.addEventListener('pointercancel', up);
      });
      handle.addEventListener('dblclick', () => PC25.setPrefs({ sideMini: false, sideW: 264 }));

      // (the MixUp logo is in the top bar now: topbar.js)
      const all = () => { paintPls(); markNav(); paintMode(); };
      let navKey = JSON.stringify(navItems());
      paintNav();
      offs.push(PC25.onPrefs(() => { const k = JSON.stringify(navItems()); if (k !== navKey) { navKey = k; paintNav(); } }));
      const onResize = () => paintMode();
      addEventListener('resize', onResize);
      offs.push(Mix.on('playlists', all), Mix.on('library', all), Mix.on('track', paintPls), Mix.on('state', paintPls), V25.onNav(markNav), PC25.onPrefs(paintMode), () => removeEventListener('resize', onResize));
      all();
      PC25.layout();
    },
    unmount() { offs.forEach(f => f()); offs = []; },
  });

  I18N.add({
    'Tus playlists': ['Your playlists', 'Les teves llistes'],
    'Contraer el menú': ['Collapse the menu', 'Replegar el menú'], 'Expandir el menú': ['Expand the menu', 'Desplegar el menú'],
    'Nueva playlist': ['New playlist', 'Nova llista'], 'Mi playlist': ['My playlist', 'La meva llista'],
    'Playlist automática': ['Automatic playlist', 'Llista automàtica'],
    'Crea tu primera playlist con el botón +': ['Create your first playlist with the + button', 'Crea la teva primera llista amb el botó +'],
    'Cambiar el nombre': ['Rename', 'Canviar el nom'], 'Eliminar la playlist': ['Delete playlist', 'Eliminar la llista'],
    '¿Eliminar la playlist?': ['Delete the playlist?', 'Eliminar la llista?'],
    'Las canciones no se borran de tu música.': ['The songs stay in your music.', 'Les cançons no s\'esborren de la teva música.'],
    'Nombre de la playlist': ['Playlist name', 'Nom de la llista'],
    'Cancelar': ['Cancel', 'Cancel·lar'], 'Guardar': ['Save', 'Desar'], 'Eliminar': ['Delete', 'Eliminar'],
    'Reproducir': ['Play', 'Reproduir'], 'Añadir a la cola': ['Add to queue', 'Afegir a la cua'],
    'Cambiar el ancho del menú': ['Resize the menu', 'Canviar l\'amplada del menú'],
    'Arrastra para cambiar el ancho · doble clic: tamaño normal': ['Drag to resize · double-click: normal size', 'Arrossega per canviar l\'amplada · doble clic: mida normal'],
    'Modo DJ': ['DJ mode', 'Mode DJ'], 'Estadísticas': ['Statistics', 'Estadístiques'],
    'Sonando': ['Playing', 'Sonant'],
    'Personalizar el menú': ['Customize the menu', 'Personalitzar el menú'],
    'Elige qué sale arriba en el menú y en qué orden.': ['Choose what shows at the top of the menu and in what order.', 'Tria què surt a dalt del menú i en quin ordre.'],
    'Deja al menos uno': ['Keep at least one', 'Deixa\'n almenys un'],
    'Otros aparatos': ['Other devices', 'Altres aparells'], 'Añadir música': ['Add music', 'Afegir música'],
    'Inicio': ['Home', 'Inici'], 'Biblioteca': ['Library', 'Biblioteca'], 'Plugins': ['Plugins', 'Plugins'],
    'Subir': ['Move up', 'Puja'], 'Bajar': ['Move down', 'Baixa'], 'Restablecer': ['Reset', 'Restableix'],
    'Pausa': ['Pause', 'Pausa'], 'Reanudar': ['Resume', 'Reprèn'],
  });
})();
