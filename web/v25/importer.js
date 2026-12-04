'use strict';
// «+» (the phone's bottom bar, the PC's sidebar, an empty library): add songs of this device, or
// import a playlist from YouTube, Spotify or SoundCloud.
//
//   V25.addMenu(anchor?)          the «+» menu: «Canciones de este móvil/PC» · «Importar de [logos]»
//   V25.importer({ src?, text? }) the importer: paste any link (a song, album, playlist, artist / profile of
//                                 YouTube, Spotify or SoundCloud: where it's from is recognised by itself) or
//                                 type a name and pick what's found, see what comes, and choose where it goes:
//                                 a new playlist (its name, editable), one you already have (Me gusta
//                                 too: only what's missing is added) or just your music.
//
// A bottom sheet on the phone (drag it down to close), a dialog on the PC that can be moved by its top.
// The songs are saved in your music as with «Guardar todo» (Mix.sources): YouTube and SoundCloud at once,
// Spotify found on YouTube one by one (a bar shows how it goes; closing the sheet stops it).
(() => {
  if (typeof V25 === 'undefined' || typeof Mix === 'undefined') return;
  const { icon, esc } = V25;
  const t = s => Mix.t(s);
  const S = () => Mix.sources;
  const SRCS = ['youtube', 'spotify', 'soundcloud'];
  const isPC = () => V25.formFactor() === 'pc';
  const IC = {
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 10v6M9 13h6"/>',
    import: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>',
    paste: '<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 10h6M9 14h6M9 18h3"/>',
    newList: '<path d="M4 6h12M4 12h12M4 18h7"/><path d="M18 14v7M14.5 17.5h7"/>',
    toList: '<path d="M4 6h16M4 12h16M4 18h9"/><path d="M15 18l2.5 2.5L22 16"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
  };
  const logos = (px = 16) => `<span class="imp-logos">${SRCS.map(s => S().logo(s, px)).join('')}</span>`;

  /* ---------------- the «+» ---------------- */
  function addMenu(anchor) {
    Mix.haptic?.('tap');
    return V25.popMenu([
      { icon: IC.folder, label: Mix.android ? 'Canciones de este móvil' : 'Canciones de este PC', run: () => Mix.addLocalFiles() },
      { icon: IC.import, label: 'Importar de', after: logos(18), run: () => importer() },
    ], anchor, { head: { title: t('Añadir música') } });
  }

  /* ---------------- what a link is ---------------- */
  // Any link of the three, whatever it is: a song, an album, a playlist, an artist / channel / profile.
  // → { src, r } (r: a result of Mix.sources: a song, or something Mix.sources.load opens), { src, error } or
  // null (not a link: a name to look for)
  const getJSON = async (u, signal, bad) => { const res = await fetch(u, { signal }); if (!res.ok) throw new Error((await res.text().catch(() => '')).trim() || bad); return res.json(); };
  async function fromLink(text, signal) {
    const s = String(text || '').trim();
    const u = (s.match(/(?:https?:\/\/|spotify:)\S+/) || [])[0] || (/^(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be|open\.spotify\.com|soundcloud\.com|on\.soundcloud\.com)\//i.test(s) ? 'https://' + s.split(/\s/)[0] : '');
    if (!u) return null;
    // Spotify: open.spotify.com/(intl-xx/)<kind>/<id>, spotify:<kind>:<id>
    let m = u.match(/open\.spotify\.com\/(?:intl-[\w-]+\/)?(playlist|album|track|artist)\/([A-Za-z0-9]{22})/) || u.match(/^spotify:(playlist|album|track|artist):([A-Za-z0-9]{22})/);
    if (m) {
      const [, kind, id] = m, link = `https://open.spotify.com/${kind}/${id}`;
      if (kind === 'playlist' || kind === 'album') return { src: 'spotify', r: { src: 'spotify', type: kind, key: `sp${kind}:${id}`, id, title: '', artist: '', img: '', url: link } };
      const j = await getJSON('/api/spinfo?u=' + encodeURIComponent(link), signal, t('Spotify no responde'));
      if (kind === 'track') return { src: 'spotify', r: { src: 'spotify', type: 'song', key: 'sp:' + id, id, title: j.title || '', artist: j.artist || '', album: '', dur: 0, img: '', url: link } };
      return { src: 'spotify', r: { src: 'spotify', type: 'artist', key: 'spartist:' + id, id, title: j.title || '', artist: '', img: '', url: link } };
    }
    if (/spotify\.(com|link)/.test(u)) return { src: 'spotify', error: t('No reconozco ese enlace de Spotify') };
    // YouTube / YouTube Music
    if (/(?:youtube\.com|youtu\.be)\//.test(u)) {
      const v = (u.match(/[?&]v=([\w-]{11})/) || u.match(/youtu\.be\/([\w-]{11})/) || u.match(/\/(?:shorts|live|embed)\/([\w-]{11})/) || [])[1];
      const list = (u.match(/[?&]list=([\w-]{10,})/) || [])[1];
      // a playlist (an automatic mix of a song, RD…, is the song)
      if (list && !(v && /^RD/.test(list))) {
        const mix = /^RD/.test(list);
        return { src: 'youtube', r: { src: 'youtube', type: 'playlist', key: 'yt:' + list, title: '', artist: '', img: '', playlistId: list, browseId: mix ? '' : 'VL' + list, url: 'https://music.youtube.com/playlist?list=' + list } };
      }
      if (v) {
        const j = await getJSON('/api/ytinfo?v=' + v, signal, t('YouTube no responde')).catch(() => ({}));
        return { src: 'youtube', r: { src: 'youtube', type: 'song', key: 'yt:' + v, v, title: j.title || v, artist: String(j.author || '').replace(/ - Topic$/, ''), album: '', dur: 0, img: `https://i.ytimg.com/vi/${v}/hqdefault.jpg`, url: 'https://music.youtube.com/watch?v=' + v } };
      }
      m = u.match(/\/browse\/((?:MPRE|VL|UC)[\w-]+)/);
      if (m) {
        const id = m[1], type = /^MPRE/.test(id) ? 'album' : /^UC/.test(id) ? 'artist' : 'playlist';
        return { src: 'youtube', r: { src: 'youtube', type, key: 'yt:' + id, title: '', artist: '', img: '', browseId: id, playlistId: type === 'playlist' ? id.replace(/^VL/, '') : '', url: 'https://music.youtube.com/browse/' + id } };
      }
      m = u.match(/\/channel\/(UC[\w-]{20,})/);
      if (m) return { src: 'youtube', r: { src: 'youtube', type: 'artist', key: 'yt:' + m[1], title: '', artist: '', img: '', browseId: m[1], url: 'https://music.youtube.com/channel/' + m[1] } };
      // youtube.com/@name: that artist on YouTube Music
      m = u.match(/\/@([\w.-]+)/);
      if (m) {
        const res = await S().search('youtube', m[1], { type: 'artists', signal });
        const a = (res.artists || [])[0];
        if (a) return { src: 'youtube', r: a };
        return { src: 'youtube', error: t('No encontré ese canal en YouTube Music') };
      }
      return { src: 'youtube', error: t('No reconozco ese enlace de YouTube') };
    }
    // SoundCloud: whatever the link is, SoundCloud says what it is
    if (/soundcloud\.(com|app\.goo\.gl)/.test(u)) {
      const j = await getJSON('/api/sc/resolve?u=' + encodeURIComponent(u), signal, t('SoundCloud no responde'));
      const id = String(j.id);
      if (j.kind === 'playlist' || j.kind === 'system-playlist') return { src: 'soundcloud', r: { src: 'soundcloud', type: 'playlist', key: 'scpl:' + id, id, title: j.title || '', artist: j.artist || '', img: j.img || '', url: j.url || u } };
      if (j.kind === 'user') return { src: 'soundcloud', r: { src: 'soundcloud', type: 'profile', key: 'scu:' + id, id, title: j.title || '', artist: '', img: j.img || '', url: j.url || u } };
      if (j.kind === 'track') return { src: 'soundcloud', r: { src: 'soundcloud', type: 'song', key: 'sc:' + id, id, title: j.title || '', artist: j.artist || '', album: '', dur: +j.dur || 0, img: j.img || '', url: j.url || u } };
      return { src: 'soundcloud', error: t('No reconozco ese enlace de SoundCloud') };
    }
    return { src: '', error: t('Ese enlace no es de YouTube, Spotify ni SoundCloud') };
  }

  /* ---------------- saving: the songs in your music, their ids in order ---------------- */
  async function saveSongs(songs, onStep, alive) {
    const yt = songs.filter(x => x.src === 'youtube' && x.v), sc = songs.filter(x => x.src === 'soundcloud'), sp = songs.filter(x => x.src === 'spotify');
    const Y = typeof YouTube !== 'undefined' ? YouTube : null;
    let done = 0;
    const step = () => onStep(done, songs.length);
    // YouTube and SoundCloud: at once (Mix.sources.saveAll, without the reload: once at the end)
    if (yt.length) await S().saveAll(yt);
    if (sc.length) await S().saveAll(sc);
    done = yt.length + sc.length; step();
    // Spotify: each one found on YouTube, three at a time
    const spYT = new Map();
    let i = 0;
    const lane = async () => {
      while (i < sp.length && alive()) {
        const r = sp[i++];
        let y = null;
        try { y = await S().spToYT(r); } catch {}
        if (y && y.v) spYT.set(r.key, y);
        done++; step();
      }
    };
    if (sp.length && Y) await Promise.all([lane(), lane(), lane()]);
    if (!alive()) return null;
    // (all of them in your music at once; then one reload)
    if (spYT.size) Y.save([...spYT.values()]);
    await window.ZT?.reload?.();
    const have = new Set(Mix.tracks().map(x => x.id));
    const ids = [];
    for (const x of songs) {
      const id = x.src === 'youtube' ? 'yt-' + x.v : x.src === 'soundcloud' ? 'sc-' + String(x.id).replace(/^sc-/, '') : (spYT.get(x.key) ? 'yt-' + spYT.get(x.key).v : '');
      if (id && have.has(id) && !ids.includes(id)) ids.push(id);
    }
    return ids;
  }

  /* ---------------- the importer ---------------- */
  const HINT = {
    youtube: 'Una canción, un álbum, una playlist o un artista: Compartir → Copiar enlace. Se reconoce solo de dónde es',
    spotify: 'Una canción, un álbum, una playlist o un artista: ⋯ → Compartir → Copiar enlace. Se reconoce solo de dónde es',
    soundcloud: 'Una canción, una playlist o un perfil: Compartir → Copiar enlace. Se reconoce solo de dónde es',
  };
  const PLACE = { youtube: 'Pega un enlace o busca en YouTube', spotify: 'Pega un enlace o busca en Spotify', soundcloud: 'Pega un enlace o busca en SoundCloud' };
  let last = { src: 'youtube', dest: 'new' };
  try { last = { ...last, ...JSON.parse(localStorage.getItem('zt.v25import') || '{}') }; } catch {}
  const remember = () => { try { localStorage.setItem('zt.v25import', JSON.stringify(last)); } catch {} };

  function importer(o = {}) {
    let src = SRCS.includes(o.src) ? o.src : last.src;
    let page = null, picked = null;       // what will be imported: { r, page }
    let dest = last.dest, listId = '', name = '';
    let busy = false, run = 0, ac = null, closed = false, typeT = 0;

    const sh = V25.sheet({ title: t('Importar música'), onClose: () => { closed = true; run++; ac?.abort(); }, body: (b, close) => {
      b.classList.add('imp');
      b.innerHTML = `
        <div class="imp-src" role="radiogroup" aria-label="${esc(t('De dónde'))}">${SRCS.map(s => `<button type="button" role="radio" class="imp-srcb" data-imp-src="${s}">${S().logo(s, 22)}<span>${esc(S().LABEL[s])}</span></button>`).join('')}</div>
        <form class="imp-in" autocomplete="off">
          <input class="lv-dlg-in" type="text" enterkeyhint="search" spellcheck="false" aria-label="${esc(t('Enlace o nombre de la playlist'))}">
          <button type="button" class="v-ibtn imp-paste" data-imp-paste aria-label="${esc(t('Pegar'))}" title="${esc(t('Pegar'))}">${icon(IC.paste, 20)}</button>
        </form>
        <p class="v-hint imp-hint"></p>
        <div class="imp-found" aria-live="polite"></div>
        <div class="imp-next" hidden>
          <h4 class="imp-h">${esc(t('¿Dónde la guardo?'))}</h4>
          <div class="imp-dest" role="radiogroup">
            <button type="button" role="radio" class="imp-opt" data-imp-dest="new">${icon(IC.newList, 22)}<span><b>${esc(t('Playlist nueva'))}</b><small>${esc(t('Con su nombre y sus canciones, en orden'))}</small></span><i class="imp-dot"></i></button>
            <div class="imp-more" data-for="new"><input class="lv-dlg-in imp-name" type="text" maxlength="120" aria-label="${esc(t('Nombre de la playlist'))}" placeholder="${esc(t('Nombre de la playlist'))}"></div>
            <button type="button" role="radio" class="imp-opt" data-imp-dest="list">${icon(IC.toList, 22)}<span><b>${esc(t('En una playlist tuya'))}</b><small>${esc(t('Solo se añaden las que falten'))}</small></span><i class="imp-dot"></i></button>
            <div class="imp-more" data-for="list"><div class="imp-lists" data-noswipe></div></div>
            <button type="button" role="radio" class="imp-opt" data-imp-dest="music">${icon(IC.music, 22)}<span><b>${esc(t('Solo en tu música'))}</b><small>${esc(t('Las canciones, sin playlist'))}</small></span><i class="imp-dot"></i></button>
          </div>
          <div class="imp-bar" hidden><i></i></div>
          <div class="lv-dlg-btns"><button type="button" class="v-btn ghost" data-imp-cancel>${esc(t('Cancelar'))}</button><button type="button" class="v-btn" data-imp-go></button></div>
        </div>`;
      const $ = s => b.querySelector(s);
      const inp = $('.imp-in input'), found = $('.imp-found'), next = $('.imp-next'), go = $('[data-imp-go]'), bar = $('.imp-bar');

      const paintSrc = () => {
        b.querySelectorAll('[data-imp-src]').forEach(x => { const on = x.dataset.impSrc === src; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
        inp.placeholder = t(PLACE[src]);
        $('.imp-hint').textContent = t(HINT[src]);
      };
      const songsN = () => (picked?.page?.tracks || []).length;
      const paintGo = () => {
        const n = songsN();
        const ok = n && !busy && (dest !== 'list' || listId) && (dest !== 'new' || $('.imp-name').value.trim());
        go.disabled = !ok;
        go.textContent = busy ? t('Importando…') : n ? `${t('Importar')} ${LV.songs(n)}` : t('Importar');
      };
      const paintDest = () => {
        b.querySelectorAll('[data-imp-dest]').forEach(x => { const on = x.dataset.impDest === dest; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
        b.querySelectorAll('.imp-more').forEach(x => x.classList.toggle('on', x.dataset.for === dest));
        paintGo();
      };
      const paintLists = () => {
        const ls = Mix.playlists();
        $('.imp-lists').innerHTML = ls.length ? ls.map(l => `<button type="button" class="imp-pl${l.id === listId ? ' on' : ''}" data-imp-pl="${esc(l.id)}">${LV.cover(l, 'imp-plart', 'list')}<b>${esc(l.liked ? t('Me gusta') : l.name)}</b><small>${esc(LV.songs(l.count))}</small><i class="imp-tick">${icon(IC.check, 14)}</i></button>`).join('')
          : `<p class="v-hint">${esc(t('Aún no tienes playlists'))}</p>`;
      };
      // a playlist chosen (from a link or the results): load it and show what comes
      const choose = async r => {
        const my = ++run; ac?.abort(); ac = new AbortController();
        picked = null; next.hidden = true;
        found.innerHTML = `<div class="imp-card sk"><span class="lv-art imp-cart"></span><span><b></b><small></small></span></div>`;
        try {
          const p = S().isSong(r) ? { name: r.title, img: r.img, sub: r.artist, tracks: [r] } : await S().load(r, { signal: ac.signal });
          if (my !== run) return;
          const tracks = (p.tracks || []).filter(S().isSong);
          if (!tracks.length) { found.innerHTML = `<p class="v-hint imp-err">${esc(t('Esa playlist no tiene canciones que se puedan traer'))}</p>`; return; }
          picked = { r, page: { ...p, tracks } };
          const title = p.name || r.title || t('Playlist');
          found.innerHTML = `<div class="imp-card">${V25.html.art(p.img || r.img || tracks[0]?.img, 'list', 'lv-art imp-cart')}<span><b>${esc(title)}</b><small>${S().logo(r.src, 14)} ${esc([t(S().TYPE_LABEL[r.type] || ''), p.sub, S().isSong(r) ? '' : LV.songs(tracks.length)].filter(Boolean).join(' · '))}</small>
              <span class="imp-peek">${tracks.slice(0, 3).map(x => esc(x.title)).join(' · ')}${tracks.length > 3 ? ' …' : ''}</span></span>
            <button type="button" class="v-ibtn" data-imp-clear aria-label="${esc(t('Otra playlist'))}" title="${esc(t('Otra playlist'))}">${icon(IC.x, 18)}</button></div>`;
          name = title; $('.imp-name').value = title;
          // (a playlist of yours with the same name: that's probably where it goes)
          const same = Mix.playlists().find(l => !l.liked && Mix.sources.fold(l.name) === Mix.sources.fold(title));
          if (same) { listId = same.id; if (dest === 'new') dest = 'list'; }
          // (one song: into a playlist of yours, or your music; a playlist named after it isn't what you want)
          if (S().isSong(r) && dest === 'new') dest = Mix.playlists().some(l => !l.liked) ? 'list' : 'music';
          paintLists(); paintDest();
          next.hidden = false;
          Mix.haptic?.('tap');
        } catch (e) {
          if (my !== run || e?.name === 'AbortError') return;
          found.innerHTML = `<p class="v-hint imp-err">${esc(e?.message && e.message.length < 140 ? e.message : t('No se pudo abrir (¿hay internet?)'))}</p>`;
        }
      };
      // what's typed: a link → that playlist; a name → the playlists found with it
      const results = new Map();
      const typed = async () => {
        const v = inp.value.trim(), my = ++run; ac?.abort(); ac = new AbortController();
        picked = null; next.hidden = true;
        if (!v) { found.innerHTML = ''; return; }
        let l = null;
        try { l = await fromLink(v, ac.signal); } catch (e) { if (e?.name === 'AbortError') return; l = { src, error: t('No se pudo abrir (¿hay internet?)') }; }
        if (my !== run) return;
        if (l) {
          if (l.src && l.src !== src) { src = l.src; last.src = src; remember(); paintSrc(); }
          if (l.error) { found.innerHTML = `<p class="v-hint imp-err">${esc(l.error)}</p>`; return; }
          choose(l.r); return;
        }
        if (v.length < 2) { found.innerHTML = ''; return; }
        found.innerHTML = '<div class="imp-res">' + '<div class="imp-row sk"><span class="lv-art"></span><span><b></b><small></small></span></div>'.repeat(3) + '</div>';
        try {
          // (by name: whatever there is, as the search shows it: playlists and albums first, then artists and songs)
          const res = await S().search(src, v, { type: 'all', signal: ac.signal });
          if (my !== run) return;
          const seen = new Set(), ls = [...(res.playlists || []).slice(0, 3), ...(res.albums || []).slice(0, 3), ...(res.artists || []).slice(0, 2), ...(res.songs || []).slice(0, 4)]
            .filter(x => x && x.key && !seen.has(x.key) && seen.add(x.key)).slice(0, 10);
          results.clear();
          found.innerHTML = ls.length ? `<div class="imp-res">${ls.map(r => { results.set(r.key, r); return `<button type="button" class="imp-row" data-imp-key="${esc(r.key)}">${V25.html.art(r.img, 'list', 'lv-art')}<span><b>${esc(r.title)}</b><small>${esc(S().subline(r))}</small></span></button>`; }).join('')}</div>`
            : `<p class="v-hint imp-err">${esc(t('No encontré nada con ese nombre'))}</p>`;
        } catch (e) {
          if (my !== run || e?.name === 'AbortError') return;
          found.innerHTML = `<p class="v-hint imp-err">${esc(t('No se pudo buscar (¿hay internet?)'))}</p>`;
        }
      };

      inp.addEventListener('input', () => { clearTimeout(typeT); typeT = setTimeout(typed, /^\s*(https?:|spotify:)/.test(inp.value) ? 50 : 450); });
      $('.imp-in').onsubmit = e => { e.preventDefault(); clearTimeout(typeT); typed(); };
      $('.imp-name').addEventListener('input', paintGo);
      b.addEventListener('click', async e => {
        const sb = e.target.closest('[data-imp-src]');
        if (sb && !busy) { if (src !== sb.dataset.impSrc) { src = sb.dataset.impSrc; last.src = src; remember(); paintSrc(); Mix.haptic?.('tap'); if (inp.value.trim() && !/^\s*(https?:|spotify:)/.test(inp.value)) typed(); } inp.focus({ preventScroll: true }); return; }
        if (e.target.closest('[data-imp-paste]')) {
          let v = '';
          try { v = await navigator.clipboard.readText(); } catch {}
          if (!v) { inp.focus(); Mix.toast(t('Pega el enlace en la casilla')); return; }
          inp.value = v.trim(); typed(); return;
        }
        if (e.target.closest('[data-imp-clear]')) { run++; picked = null; next.hidden = true; found.innerHTML = ''; inp.value = ''; inp.focus(); return; }
        const rw = e.target.closest('[data-imp-key]'); if (rw) { const r = results.get(rw.dataset.impKey); if (r) choose(r); return; }
        const d = e.target.closest('[data-imp-dest]');
        if (d && !busy) { dest = d.dataset.impDest; last.dest = dest; remember(); paintDest(); if (dest === 'new') $('.imp-name').focus({ preventScroll: true }); return; }
        const pl = e.target.closest('[data-imp-pl]');
        if (pl && !busy) { listId = pl.dataset.impPl; b.querySelectorAll('.imp-pl').forEach(x => x.classList.toggle('on', x === pl)); Mix.haptic?.('tap'); paintGo(); return; }
        if (e.target.closest('[data-imp-cancel]')) { close(); return; }
        if (e.target.closest('[data-imp-go]') && !go.disabled) start();
      });

      // importing
      const start = async () => {
        if (!picked || busy) return;
        busy = true; const my = run;
        b.classList.add('busy'); bar.hidden = false; bar.firstChild.style.width = '2%';
        paintGo();
        const songs = picked.page.tracks, title = $('.imp-name').value.trim() || name;
        const alive = () => !closed && my === run;
        try {
          const ids = await saveSongs(songs, (n, all) => { bar.firstChild.style.width = Math.max(2, Math.round(n / all * 100)) + '%'; go.textContent = `${t('Importando…')} ${n}/${all}`; }, alive);
          if (!ids) return; // (closed meanwhile: what's saved stays in your music)
          if (!ids.length) { Mix.toast(t('No se ha podido añadir')); return; }
          let msg = '', view = null;
          if (dest === 'new') {
            const l = Mix.pl.create(title, ids);
            msg = `${t('Playlist creada')}: «${title}» · ${LV.songs(ids.length)}`;
            if (l) view = { list: l.id };
          } else if (dest === 'list') {
            const n = Mix.pl.add(listId, ids), l = Mix.playlists().find(x => x.id === listId), nm = l ? (l.liked ? t('Me gusta') : l.name) : '';
            msg = n ? `${t('Añadidas a')} «${nm}»: ${n}` : `${t('Ya estaban todas en')} «${nm}»`;
            view = { list: listId };
          } else {
            msg = `${t('Guardadas en tu música')}: ${ids.length}`;
            view = { ids };
          }
          const miss = songs.length - ids.length;
          if (miss > 0) msg += ` · ${miss} ${t('no encontradas')}`;
          close();
          Mix.toast(msg, 4000, view ? { label: t('Ver'), run: () => Mix.showSaved(view) } : undefined);
        } catch (e) {
          console.error(e);
          Mix.toast(t('No se pudo importar'));
        } finally {
          busy = false;
          if (!closed) { b.classList.remove('busy'); bar.hidden = true; paintGo(); }
        }
      };

      paintSrc();
      if (o.text) { inp.value = o.text; typed(); }
      if (!isPC()) setTimeout(() => inp.focus({ preventScroll: true }), 260); else setTimeout(() => inp.focus(), 60);
    } });

    // PC: the dialog moves by its top (the title), and stays inside the window
    const box = sh.el?.querySelector('.v-sheet');
    if (box && isPC()) {
      const grip = box.querySelector('.v-sheet-title');
      box.classList.add('imp-sheet');
      let dx = 0, dy = 0, st = null;
      grip?.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        st = { x: e.clientX - dx, y: e.clientY - dy };
        grip.setPointerCapture(e.pointerId); box.classList.add('moving');
      });
      grip?.addEventListener('pointermove', e => {
        if (!st) return;
        const r = box.getBoundingClientRect(), W = innerWidth, H = innerHeight;
        const nx = e.clientX - st.x, ny = e.clientY - st.y;
        // (how far it can go: the dialog's centre position ± the room around it)
        const ox = (W - r.width) / 2 - 8, oy = (H - r.height) / 2 - 8;
        dx = Math.max(-ox, Math.min(ox, nx)); dy = Math.max(-oy, Math.min(oy, ny));
        box.style.translate = `${dx}px ${dy}px`;
      });
      const up = () => { st = null; box.classList.remove('moving'); };
      grip?.addEventListener('pointerup', up); grip?.addEventListener('pointercancel', up);
      grip?.addEventListener('dblclick', () => { dx = dy = 0; box.style.translate = ''; });
    } else box?.classList.add('imp-sheet');
    return sh;
  }

  /* ---------------- saving a long list, a little at a time ---------------- */
  // V25.saveJob.start({ key, songs, name, mode: 'playlist' | 'music', album?: { art } }) → the job; V25.saveJob.get(key).
  // The playlist (mode playlist) exists from the first moment (it shows in your playlists at once) and
  // fills as the songs are found, in their order: YouTube and SoundCloud at once, Spotify found on
  // YouTube three at a time. job: { key, name, mode, total, done, found, plId, state: 'run'|'done'|'stopped',
  // stop(), on(fn) → off }. It goes on if you leave the page.
  const jobs = new Map();
  const saveJob = {
    get: key => jobs.get(key) || null,
    start(o) {
      const old = jobs.get(o.key);
      if (old && old.state === 'run') return old;
      const subs = new Set();
      const job = { key: o.key, name: o.name, mode: o.mode, total: o.songs.length, done: 0, found: 0, plId: '', state: 'run',
        stop() { if (job.state === 'run') { job.state = 'stopped'; emit(); } }, on(f) { subs.add(f); return () => subs.delete(f); } };
      const emit = () => subs.forEach(f => { try { f(job); } catch {} });
      jobs.set(o.key, job);
      // an album: its songs keep their place (num: the album plays and shows in its own order, even though
      // Spotify's are found three at a time) and all of them take the album's picture as cover (art)
      if (o.album) o = { ...o, songs: o.songs.map((x, i) => ({ ...x, num: i + 1, album: x.album || o.name, ...(o.album.art ? { art: o.album.art } : {}) })) };
      if (o.mode === 'playlist') {
        const had = Mix.playlists().find(l => !l.liked && l.name === o.name);
        job.plId = had ? had.id : (Mix.pl.create(o.name, [])?.id || '');
        job.existed = !!had;
      }
      run(job, o.songs, emit);
      return job;
    },
  };
  async function run(job, songs, emit) {
    const Y = typeof YouTube !== 'undefined' ? YouTube : null;
    const res = new Array(songs.length); // id, or null: not found
    let flushed = 0, added = 0;
    const flush = () => {
      const ids = [];
      while (flushed < songs.length && res[flushed] !== undefined) { if (res[flushed]) ids.push(res[flushed]); flushed++; }
      if (ids.length && job.plId) added += Mix.pl.add(job.plId, ids);
      job.found = res.filter(Boolean).length;
      emit();
    };
    try {
      // YouTube and SoundCloud: at once
      const yt = songs.filter(x => x.src === 'youtube' && x.v), sc = songs.filter(x => x.src === 'soundcloud');
      if (yt.length) await S().saveAll(yt);
      if (sc.length) await S().saveAll(sc);
      songs.forEach((x, i) => { if (x.src === 'youtube' && x.v) res[i] = 'yt-' + x.v; else if (x.src === 'soundcloud') res[i] = 'sc-' + String(x.id).replace(/^sc-/, ''); else if (x.src !== 'spotify') res[i] = null; });
      job.done = yt.length + sc.length;
      if (job.done) { await window.ZT?.reload?.(); flush(); }
      // Spotify: found on YouTube three at a time; into your music (and the playlist) every few songs
      const sp = songs.map((x, i) => [x, i]).filter(([, i]) => res[i] === undefined);
      let k = 0, batch = [], last = Date.now(), saving = Promise.resolve();
      const commit = async () => {
        const b = batch; batch = []; last = Date.now();
        if (b.length && Y) Y.save(b.map(([y, i]) => (songs[i].num ? { ...y, num: songs[i].num, album: songs[i].album || y.album, ...(songs[i].art ? { art: songs[i].art } : {}) } : y)));
        await window.ZT?.reload?.();
        b.forEach(([y, i]) => { res[i] = 'yt-' + y.v; });
        flush();
      };
      const lane = async () => {
        while (k < sp.length && job.state === 'run') {
          const [x, i] = sp[k++];
          let y = null;
          try { y = await S().spToYT(x); } catch {}
          if (y && y.v) batch.push([y, i]); else { res[i] = null; }
          job.done++;
          if (batch.length >= 8 || Date.now() - last > 2500) saving = saving.then(commit);
          else emit();
        }
      };
      if (sp.length && Y) await Promise.all([lane(), lane(), lane()]);
      await saving; await commit();
      if (job.state === 'run') job.state = 'done';
    } catch (e) { console.error(e); job.state = job.state === 'run' ? 'stopped' : job.state; job.error = true; }
    job.added = added;
    emit();
    // the end, wherever you are
    const nm = job.name, view = job.plId ? { list: job.plId } : null;
    const miss = job.done - job.found;
    if (job.mode === 'playlist' && job.plId) {
      if (!job.found && !job.existed) Mix.pl.remove(job.plId);
      Mix.toast(job.found ? `«${nm}»: ${LV.songs(job.found)}${miss > 0 ? ` · ${miss} ${t('no encontradas')}` : ''}${job.state === 'stopped' ? ' · ' + t('parado') : ''}` : t('No se ha podido añadir'), 4000, job.found ? { label: t('Ver'), run: () => Mix.showSaved(view) } : undefined);
    } else Mix.toast(`${t('Guardadas en tu música')}: ${job.found}${miss > 0 ? ` · ${miss} ${t('no encontradas')}` : ''}`, 3500);
  }
  V25.saveJob = saveJob;

  V25.addMenu = addMenu;
  V25.importer = importer;

  I18N.add({
    'Añadir música': ['Add music', 'Afegir música'], 'Canciones de este móvil': ['Songs on this phone', 'Cançons d\'aquest mòbil'], 'Canciones de este PC': ['Songs on this PC', 'Cançons d\'aquest PC'],
    'Importar de': ['Import from', 'Importar de'], 'Importar playlist': ['Import playlist', 'Importar llista'], 'De dónde': ['From where', 'D\'on'],
    'Enlace o nombre de la playlist': ['Playlist link or name', 'Enllaç o nom de la llista'], 'Pegar': ['Paste', 'Enganxa'],
    'Enlace o nombre de una playlist de YouTube': ['Link or name of a YouTube playlist', 'Enllaç o nom d\'una llista de YouTube'],
    'Enlace o nombre de una playlist de Spotify': ['Link or name of a Spotify playlist', 'Enllaç o nom d\'una llista de Spotify'],
    'Enlace o nombre de una playlist de SoundCloud': ['Link or name of a SoundCloud playlist', 'Enllaç o nom d\'una llista de SoundCloud'],
    'En YouTube o YouTube Music: la playlist → Compartir → Copiar enlace': ['On YouTube or YouTube Music: the playlist → Share → Copy link', 'A YouTube o YouTube Music: la llista → Comparteix → Copia l\'enllaç'],
    'En Spotify: la playlist → ⋯ → Compartir → Copiar enlace': ['On Spotify: the playlist → ⋯ → Share → Copy link', 'A Spotify: la llista → ⋯ → Comparteix → Copia l\'enllaç'],
    'En SoundCloud: la playlist → Compartir → Copiar enlace': ['On SoundCloud: the playlist → Share → Copy link', 'A SoundCloud: la llista → Comparteix → Copia l\'enllaç'],
    '¿Dónde la guardo?': ['Where shall I save it?', 'On la deso?'], 'Playlist nueva': ['New playlist', 'Llista nova'], 'Con su nombre y sus canciones, en orden': ['With its name and its songs, in order', 'Amb el seu nom i les seves cançons, en ordre'],
    'En una playlist tuya': ['In one of your playlists', 'En una llista teva'], 'Solo se añaden las que falten': ['Only the missing ones are added', 'Només s\'hi afegeixen les que faltin'],
    'Solo en tu música': ['Just in your music', 'Només a la teva música'], 'Las canciones, sin playlist': ['The songs, no playlist', 'Les cançons, sense llista'],
    'Nombre de la playlist': ['Playlist name', 'Nom de la llista'], 'Importar': ['Import', 'Importar'], 'Importando…': ['Importing…', 'Important…'],
    'Otra playlist': ['Another playlist', 'Una altra llista'], 'Aún no tienes playlists': ['You have no playlists yet', 'Encara no tens llistes'],
    'Esa playlist no tiene canciones que se puedan traer': ['That playlist has no songs that can be brought in', 'Aquesta llista no té cançons que es puguin portar'],
    'No encontré playlists con ese nombre': ['I found no playlists with that name', 'No he trobat llistes amb aquest nom'], 'No se pudo buscar (¿hay internet?)': ['Couldn\'t search (are you online?)', 'No s\'ha pogut cercar (hi ha internet?)'],
    'Pega el enlace en la casilla': ['Paste the link in the box', 'Enganxa l\'enllaç a la casella'],
    'Ese enlace de Spotify no es de una playlist ni de un álbum': ['That Spotify link isn\'t a playlist or an album', 'Aquest enllaç de Spotify no és d\'una llista ni d\'un àlbum'],
    'Ese enlace de YouTube no es de una playlist': ['That YouTube link isn\'t a playlist', 'Aquest enllaç de YouTube no és d\'una llista'],
    'Ese enlace de SoundCloud es de una canción, no de una playlist': ['That SoundCloud link is a song, not a playlist', 'Aquest enllaç de SoundCloud és d\'una cançó, no d\'una llista'],
    'Ese enlace no es de YouTube, Spotify ni SoundCloud': ['That link isn\'t from YouTube, Spotify or SoundCloud', 'Aquest enllaç no és de YouTube, Spotify ni SoundCloud'],
    'SoundCloud no responde': ['SoundCloud isn\'t answering', 'SoundCloud no respon'], 'Playlist creada': ['Playlist created', 'Llista creada'], 'Añadidas a': ['Added to', 'Afegides a'],
    'Ya estaban todas en': ['They were all already in', 'Ja hi eren totes a'], 'no encontradas': ['not found', 'no trobades'], 'No se pudo importar': ['Couldn\'t import', 'No s\'ha pogut importar'],
    'parado': ['stopped', 'aturat'], 'Playlist': ['Playlist', 'Llista'], 'Importar música': ['Import music', 'Importar música'],
    'Pega un enlace o busca en YouTube': ['Paste a link or search YouTube', 'Enganxa un enllaç o cerca a YouTube'],
    'Pega un enlace o busca en Spotify': ['Paste a link or search Spotify', 'Enganxa un enllaç o cerca a Spotify'],
    'Pega un enlace o busca en SoundCloud': ['Paste a link or search SoundCloud', 'Enganxa un enllaç o cerca a SoundCloud'],
    'Una canción, un álbum, una playlist o un artista: Compartir → Copiar enlace. Se reconoce solo de dónde es': ['A song, an album, a playlist or an artist: Share → Copy link. Where it\'s from is recognised by itself', 'Una cançó, un àlbum, una llista o un artista: Comparteix → Copia l\'enllaç. Es reconeix sol d\'on és'],
    'Una canción, un álbum, una playlist o un artista: ⋯ → Compartir → Copiar enlace. Se reconoce solo de dónde es': ['A song, an album, a playlist or an artist: ⋯ → Share → Copy link. Where it\'s from is recognised by itself', 'Una cançó, un àlbum, una llista o un artista: ⋯ → Comparteix → Copia l\'enllaç. Es reconeix sol d\'on és'],
    'Una canción, una playlist o un perfil: Compartir → Copiar enlace. Se reconoce solo de dónde es': ['A song, a playlist or a profile: Share → Copy link. Where it\'s from is recognised by itself', 'Una cançó, una llista o un perfil: Comparteix → Copia l\'enllaç. Es reconeix sol d\'on és'],
    'No reconozco ese enlace de Spotify': ['I don\'t recognise that Spotify link', 'No reconec aquest enllaç de Spotify'],
    'No reconozco ese enlace de YouTube': ['I don\'t recognise that YouTube link', 'No reconec aquest enllaç de YouTube'],
    'No reconozco ese enlace de SoundCloud': ['I don\'t recognise that SoundCloud link', 'No reconec aquest enllaç de SoundCloud'],
    'No encontré ese canal en YouTube Music': ['I couldn\'t find that channel on YouTube Music', 'No he trobat aquest canal a YouTube Music'],
    'No encontré nada con ese nombre': ['I found nothing with that name', 'No he trobat res amb aquest nom'],
    'Spotify no responde': ['Spotify isn\'t answering', 'Spotify no respon'], 'YouTube no responde': ['YouTube isn\'t answering', 'YouTube no respon'],
  });
})();
