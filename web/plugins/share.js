'use strict';
// Plugin «Compartir»: the «Compartir» item of a song's menu (⋮, right click).
// The phone sends the song's file itself; the PC the file if Windows can share
// it, if not a link to the song (copied). library.js adds the menu item only
// while this plugin is on and window.ztShare exists.
Plugins.describe({
  id: 'share', kind: 'plugin', name: 'Compartir',
  desc: 'Manda una canción a otra app o persona desde su menú (el archivo, o un enlace).',
  legacy: true, starter: true,
  icon: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/>',
});
(() => {
  const ANDROID = /MixUpAndroid/.test(navigator.userAgent);
  const toast = (m, ms) => { try { ZT.toast(m, ms); } catch {} };
  async function share(t) {
    if (!t) return;
    const link = t.yt ? `https://youtu.be/${t.yt}` : `https://music.youtube.com/search?q=${encodeURIComponent(`${t.artist && !/^artista desconocido$/i.test(t.artist) ? t.artist + ' ' : ''}${t.title}`)}`;
    const text = `«${t.title}»${t.artist ? ' de ' + t.artist : ''} · ${link}`;
    if (ANDROID) {
      try { if (!t.yt && MixUpAndroid.shareSong && MixUpAndroid.shareSong(t.id, text)) return; } catch {}
      try { MixUpAndroid.shareText(text); return; } catch {}
    }
    try {
      if (!t.yt && navigator.canShare) {
        const r = await fetch('/audio/' + t.id);
        if (r.ok) {
          const b = await r.blob();
          const name = (t.file ? String(t.file).split(/[\\/]/).pop() : `${t.artist ? t.artist + ' - ' : ''}${t.title}.${(t.fmt || 'mp3').toLowerCase()}`);
          const f = new File([b], name, { type: b.type || 'audio/mpeg' });
          if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: t.title, text }); return; }
        }
      }
      if (navigator.share) { await navigator.share({ title: t.title, text, url: link }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); toast('Enlace de la canción copiado: pégalo donde quieras'); } catch { toast(text, 6000); }
  }
  // A whole album, artist or playlist (PC: the menus of Legacy, Compacto and 2.5):
  // a text with its name and one link per song (the same links as one song), shared
  // with Windows if it can, if not copied. kind: 'album' | 'artist' | 'playlist'
  const songLink = t => t.yt ? `https://youtu.be/${t.yt}` : `https://music.youtube.com/search?q=${encodeURIComponent(`${t.artist && !/^artista desconocido$/i.test(t.artist) ? t.artist + ' ' : ''}${t.title}`)}`;
  async function shareList(o) {
    const list = (o && o.tracks || []).filter(Boolean);
    if (!list.length) return;
    const tr = s => { try { return I18N.t(s); } catch { return s; } };
    const n = list.length, MAX = 50;
    const songs = `${n} ${tr(n === 1 ? 'canción' : 'canciones')}`;
    const artist = o.artist && !/^(varios artistas|artista desconocido)$/i.test(o.artist) ? o.artist : '';
    const head = o.kind === 'album' ? `«${o.name}»${artist ? ` · ${tr('álbum de')} ${artist}` : ''} · ${songs}`
      : o.kind === 'artist' ? `${o.name} · ${songs}`
      : `${tr('Playlist «')}${o.name}» · ${songs}`;
    const find = o.kind === 'album' || o.kind === 'artist'
      ? `https://music.youtube.com/search?q=${encodeURIComponent(o.kind === 'album' ? `${artist ? artist + ' ' : ''}${o.name}` : o.name)}` : '';
    const lines = list.slice(0, MAX).map((t, i) => `${i + 1}. ${t.title}${t.artist && o.kind !== 'artist' ? ' — ' + t.artist : ''} · ${songLink(t)}`);
    if (n > MAX) lines.push(`… (+${n - MAX})`);
    const text = [head, find, '', ...lines].filter((l, i) => l || i === 2).join('\n');
    try {
      if (navigator.share) { await navigator.share({ title: o.name, text }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); toast(tr('Lista copiada: pégala donde quieras')); } catch { toast(head, 6000); }
  }
  Plugins.define('share', {
    onEnable() { window.ztShare = share; window.ztShareList = shareList; },
    onDisable() { delete window.ztShare; delete window.ztShareList; },
  });
})();
I18N.add({
  "Compartir": ["Share", "Compartir"],
  "álbum de": ["album by", "àlbum de"], "Playlist «": ["Playlist «", "Llista «"],
  "Lista copiada: pégala donde quieras": ["List copied: paste it wherever you like", "Llista copiada: enganxa-la on vulguis"],
  "Manda una canción a otra app o persona desde su menú (el archivo, o un enlace).": [
    "Send a song to another app or person from its menu (the file, or a link).",
    "Envia una cançó a una altra app o persona des del seu menú (el fitxer, o un enllaç)."],
});
