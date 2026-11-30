'use strict';

// «What's playing», marked everywhere in the 2.5 interface (v25d-phoneui):
// the playlist / album / artist it plays from and the song itself get the
// accent colour and a small animated equalizer (like the PC side menu's
// .pc-pl.live + .pc-eq), on every view (Inicio, Biblioteca, Buscar, fichas…),
// and it follows song / context changes and repaints of the views.
//
// It works on the attributes the views already use for their menus:
//   data-group="playlist:<id>" | "album:<key>" | "artist:<key>"  → live when the context is that one
//   data-track="<song id>"                                        → live when that song plays
//   data-ytv="<YouTube video id>"                                  → live when that YouTube video plays
// The element gets the class .v-live (and html gets .v-is-playing while it
// plays, for the animation); tiles get a little equalizer before their title.
// Rows that draw their own (libkit's .lv-row with .lv-eq) are left alone.
// Only under #v25: Legacy never sees any of this.

(() => {
  const EQ = '<i class="v-eq" aria-hidden="true"><b></b><b></b><b></b></i>';
  const SEL = '[data-group],[data-track],[data-ytv]';
  const OWN = '.lv-row, .p25-q-row, .pc-qrow, [data-no-live]'; // (they mark themselves)
  const norm = s => String(s == null ? '' : s).trim().toLowerCase();
  let raf = 0, mo = null, offs = [], root = null;
  let full = true, added = []; // what the next pass looks at: everything (a song / context change) or only the nodes that came in

  function now() {
    const t = Mix.track(), c = (t && Mix.context()) || {};
    return {
      id: t ? t.id : '', yt: t && t.yt ? String(t.yt) : '',
      list: c.type === 'list' && c.id != null ? String(c.id) : null,
      album: c.type === 'album' ? norm(c.key) : null,
      artist: c.type === 'artist' ? norm(c.key) : null,
    };
  }
  function live(el, n) {
    const g = el.dataset.group;
    if (g) {
      const i = g.indexOf(':'), kind = g.slice(0, i), key = g.slice(i + 1);
      if (kind === 'playlist') return n.list !== null && n.list === key;
      if (kind === 'album') return n.album !== null && n.album === norm(key);
      if (kind === 'artist') return n.artist !== null && n.artist === norm(key);
      return false;
    }
    if (el.dataset.track) return !!n.id && el.dataset.track === n.id;
    if (el.dataset.ytv) return !!n.yt && el.dataset.ytv === n.yt;
    return false;
  }
  // is this album / artist / playlist (kind: 'album' | 'artist' | 'playlist') what plays now?
  function is(kind, key) {
    const n = now();
    if (!n.id) return false;
    if (kind === 'playlist') return n.list !== null && n.list === String(key);
    if (kind === 'album') return n.album !== null && n.album === norm(key);
    if (kind === 'artist') return n.artist !== null && n.artist === norm(key);
    return false;
  }
  // the round ▶ of a card that is what plays turns into ‖ (and back); only touched when it changes
  const PLAYBTN = '.hm-play[data-go="play"], .lv-gplay';
  function playIcon(el, on, playing) {
    const b = el.querySelector(PLAYBTN); if (!b) return;
    const st = on && playing ? 'pause' : 'play';
    if (b.dataset.st === st) return;
    b.dataset.st = st;
    const svg = b.querySelector('svg'), sz = svg ? parseInt(svg.getAttribute('width'), 10) || 20 : 20;
    b.innerHTML = V25.icon(st, sz);
    const lbl = Mix.t(st === 'pause' ? 'Pausa' : 'Reproducir');
    b.setAttribute('aria-label', lbl); if (b.hasAttribute('title')) b.title = lbl;
  }
  function pass() {
    raf = 0;
    if (!root || !root.isConnected) return;
    const n = now(), playing = !!n.id && Mix.playing();
    document.documentElement.classList.toggle('v-is-playing', !!n.id && Mix.playing());
    // (a list that scrolls adds rows all the time: those alone are looked at, not the whole view again)
    let els;
    if (full) els = root.querySelectorAll(SEL);
    else {
      els = [];
      for (const x of added) { if (!x.isConnected) continue; if (x.matches(SEL)) els.push(x); els.push(...x.querySelectorAll(SEL)); }
    }
    full = false; added = [];
    for (const el of els) {
      if (el.closest(OWN)) continue;
      const on = live(el, n);
      if (el.classList.contains('v-live') !== on) el.classList.toggle('v-live', on);
      if (el.dataset.group) playIcon(el, on, playing);
      const title = el.querySelector('b');
      const eq = title && title.firstElementChild && title.firstElementChild.classList.contains('v-eq') ? title.firstElementChild : null;
      if (on && title && !eq) title.insertAdjacentHTML('afterbegin', EQ);
      else if (!on && eq) eq.remove();
    }
  }
  const soon = () => { full = true; if (!raf) raf = requestAnimationFrame(pass); };

  function start() {
    stop();
    root = document.getElementById('v25');
    if (!root) return;
    offs = [Mix.on('track', soon), Mix.on('state', soon), Mix.on('queue', soon)];
    // the views repaint (virtual lists, shelves arriving…): mark what comes in
    mo = new MutationObserver(ms => {
      for (const m of ms) for (const x of m.addedNodes) if (x.nodeType === 1 && !(x.classList && x.classList.contains('v-eq'))) added.push(x);
      if (added.length && !raf) raf = requestAnimationFrame(pass);
    });
    mo.observe(root, { childList: true, subtree: true });
    soon();
  }
  function stop() {
    offs.forEach(f => f()); offs = [];
    mo?.disconnect(); mo = null;
    if (raf) cancelAnimationFrame(raf); raf = 0; full = true; added = [];
    document.documentElement.classList.remove('v-is-playing');
    root = null;
  }
  V25.onActive(on => { if (on) setTimeout(start, 0); else stop(); });
  if (V25.active()) setTimeout(start, 0);
  window.Live25 = { refresh: soon, now, is };
})();
