'use strict';
// Ficha de álbum (2.5): V25.go('album', { key }) (key = Mix.albums()[i].key). Big cover over its own
// blurred backdrop, title, artist (to the artist), year, songs and time, play / shuffle / Ordenar / ⋮,
// the songs (in the album's order, or the one chosen with Ordenar: Mix.albumTracks; dragged by their
// handle, in yours), and more albums of the same artist.
(() => {
  const { icon, esc } = V25;
  const t = s => Mix.t(s);
  let offs = [], pOffs = [];
  // Ordenar (like a playlist's): the album's own order, yours (dragged), or the Legacy sorts (Library.sortTracks)
  const SORTS = {
    disc: ['Orden del álbum', 'Del álbum'], custom: ['Tu orden (arrastrando)', 'Tu orden'],
    title: ['Título (A-Z)', 'Título'], recent: ['Añadidas recientemente', 'Recientes'], oldest: ['Añadidas hace más tiempo', 'Antiguas'],
    duration: ['Duración (lo más largo primero)', 'Duración'],
  };
  const sortOf = key => { const k = Mix.albumSort(key); return SORTS[k] ? k : 'disc'; };
  const SORT_IC = '<path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/>';
  V25.view('album', {
    title: '', icon: V25.ICONS.album,
    mount(el, params = {}) {
      const key = params.key ?? params.album ?? '';
      let list = [];
      offs.push(LV.headBack());
      const paint = (keepScroll) => {
        const main = el.closest('.v-main'), sc = main ? main.scrollTop : 0;
        pOffs.forEach(f => f()); pOffs = [];
        const g = Mix.album(key);
        if (!g) { el.innerHTML = V25.html.empty(t('Este álbum ya no está en tu música'), 'album'); return; }
        list = Mix.albumTracks(key);
        const sk = sortOf(key);
        const years = [...new Set(list.map(x => x.year).filter(Boolean))].sort();
        const artistKey = String(list[0].artist || '').trim().toLowerCase();
        const various = g.artist === 'Varios artistas';
        const meta = `${various ? `<span>${esc(t('Varios artistas'))}</span>` : `<button type="button" class="lv-h-link" data-artist="${esc(artistKey)}">${LV.cover(Mix.artist(artistKey) || {}, 'round lv-h-av', 'artist')}<b>${esc(g.artist)}</b></button>`}`
          + `${years.length ? `<span>${years[0]}${years.length > 1 ? '–' + years[years.length - 1] : ''}</span>` : ''}<span>${esc(LV.songs(list.length))}, ${esc(LV.total(list))}</span>`;
        const more = various ? [] : Mix.albums().filter(a => a.key !== key && a.artist === g.artist);
        el.innerHTML = `<div class="lv-detail">${LV.hero({ kind: t('Álbum'), title: g.name, meta, art: LV.cover({ cover: g.cover }, 'lv-big', 'album'), back: g.cover, actions: LV.playBtns(true, LV.dlAll('g:album:' + key, g.name, { tracks: list })
            + (list.length > 1 ? `<button type="button" class="v-ibtn lv-act${sk !== 'disc' ? ' on' : ''}" data-act="sort" aria-label="${esc(t('Ordenar'))}" title="${esc(t('Ordenar') + ': ' + t(SORTS[sk][1]))}">${icon(SORT_IC, 22)}</button>` : '')) })}
          <div class="lv-tracks lv-album-tracks"></div>
          ${more.length ? V25.html.shelf(`${t('Más de')} ${g.artist}`, more.map(a => `<div class="lv-tile" role="button" tabindex="0" data-open="album" data-key="${esc(a.key)}" data-group="album:${esc(a.key)}">${LV.cover(a, '', 'album')}<b>${esc(a.name)}</b><small>${esc(a.tracks.map(x => x.year).filter(Boolean)[0] || LV.songs(a.count))}</small></div>`).join(''), { id: 'more' }) : ''}</div>`;
        const host = el.querySelector('.lv-tracks');
        // (the handle in the album's order and in yours: dragging one makes the order yours; sorted by
        // title, length… it would be confusing)
        const drag = (sk === 'disc' || sk === 'custom') && list.length > 1;
        host._ids = list.map(x => x.id);
        const vl = LV.vlist(host, { count: list.length, rowH: () => (V25.formFactor() === 'phone' ? 60 : 54), render: i => LV.row(list[i], { num: sk === 'disc' ? list[i].num || i + 1 : i + 1, like: V25.formFactor() === 'pc', drag }) });
        const live = LV.liveRows(host);
        const offDrag = drag ? LV.dragReorder(host, vl, () => list, (from, to) => {
          const next = list.slice(); const [x] = next.splice(from, 1); next.splice(to, 0, x);
          list = next; host._ids = list.map(y => y.id);
          Mix.setAlbumOrder(key, list.map(y => y.id));
          paint(true); playState();
        }) : () => {};
        pOffs.push(LV.fadeTitle(g.name, el.querySelector('.lv-hero')), () => vl.destroy(), () => live.off(), offDrag);
        if (keepScroll && main) main.scrollTop = sc;
      };
      el.onclick = e => {
        const a = e.target.closest('[data-act]');
        if (a) {
          const k = a.dataset.act;
          if (k === 'play') { const cur = Mix.context(); if (cur?.type === 'album' && cur.key === key && list.some(x => x.id === Mix.track()?.id)) Mix.toggle(); else Mix.playAlbum(key, list[0]?.id); }
          else if (k === 'shuffle') LV.shufflePlay(id => Mix.playAlbum(key, id), list);
          else if (k === 'more') V25.groupMenu('album', key, a);
          else if (k === 'sort') V25.popMenu(Object.entries(SORTS).map(([s, [label]]) => ({ label: t(label), icon: s === sortOf(key) ? 'check' : '<path d="M0 0"/>', on: s === sortOf(key), run: () => { Mix.setAlbumSort(key, s); paint(true); playState(); } })), a, { head: { title: t('Ordenar por') } });
          return;
        }
        const ar = e.target.closest('[data-artist]'); if (ar) { V25.go('artist', { key: ar.dataset.artist }); return; }
        const o = e.target.closest('[data-open]'); if (o) { V25.go('album', { key: o.dataset.key }); return; }
        const lk = e.target.closest('[data-like]'); if (lk) { Mix.toggleLike(lk.dataset.like); Mix.haptic('like'); return; }
        const r = e.target.closest('[data-track]'); if (r && !e.target.closest('[data-drag]')) { Mix.playAlbum(key, r.dataset.track); Mix.haptic('tap'); }
      };
      el.onkeydown = e => { const r = e.target.closest?.('[data-track]'); if (r && e.key === 'Enter') { e.preventDefault(); r.click(); } };
      // (only the reorder handle; `ondragstart`, not a listener: the content box is shared by every view)
      el.ondragstart = e => { if (e.target.closest?.('[data-drag]')) e.preventDefault(); };
      // the big button shows pause while this album plays
      const playState = () => { const b = el.querySelector('.lv-playbig'); if (!b) return; const c = Mix.context(); const mine = c?.type === 'album' && c.key === key && Mix.playing(); b.innerHTML = icon(mine ? 'pause' : 'play', 28); };
      let libT = 0;
      offs.push(Mix.on('library', () => { clearTimeout(libT); libT = setTimeout(() => { paint(true); playState(); }, 150); }), Mix.on('state', playState), Mix.on('track', playState), () => clearTimeout(libT));
      paint(); playState();
    },
    unmount() { [...pOffs, ...offs].forEach(f => f()); offs = []; pOffs = []; },
  });
  I18N.add({ 'Orden del álbum': ['Album order', 'Ordre de l\'àlbum'], 'Del álbum': ['Album\'s', 'De l\'àlbum'], 'Tu orden (arrastrando)': ['Your order (drag)', 'El teu ordre (arrossegant)'], 'Tu orden': ['Your order', 'El teu ordre'] });
  I18N.add({ 'Este álbum ya no está en tu música': ['This album isn\'t in your music any more', 'Aquest àlbum ja no és a la teva música'], 'Varios artistas': ['Various artists', 'Diversos artistes'], 'Más de': ['More by', 'Més de'] });
})();
