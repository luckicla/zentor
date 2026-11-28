// Your statistics (Ajustes → Estadísticas, a page of their own) and the Wrapped.
//
// Everything comes from History (history.js): the listens of MixUp on the PC
// and the phone, and those brought from Spotify. Periods: a day, a week, a
// month, a quarter, a year, or all of it, and back in time with the arrows.
const Stats = (() => {
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]/gu, '');
  const songKey = e => fold(e.ti) + '|' + fold(firstArtist(e.ar));
  const firstArtist = a => String(a || '').split(/,\s*|\s+&\s+|\s+feat\.?\s+|\s+ft\.?\s+|\s+x\s+/i)[0].trim();
  const nf = n => Math.round(n).toLocaleString(typeof I18N !== 'undefined' && I18N.lang === 'en' ? 'en' : 'es-ES');
  const DAY = 86400000;
  // sentences with numbers or names in them, in each language (the rest of
  // the words go through i18n.js like everywhere else)
  const LANG = typeof I18N !== 'undefined' ? I18N.lang : 'es';
  const tx = (es, en, ca) => LANG === 'en' ? en : LANG === 'ca' ? ca : es;
  const MESES = tx(['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
    ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    ['gener', 'febrer', 'març', 'abril', 'maig', 'juny', 'juliol', 'agost', 'setembre', 'octubre', 'novembre', 'desembre']);
  const vez = n => n === 1 ? tx('vez', 'time', 'vegada') : tx('veces', 'times', 'vegades');

  /* ---------------- periods ---------------- */
  // kind: day | week | month | quarter | year | all; off: 0 = the current one, -1 the one before…
  function period(kind, off = 0, now = new Date()) {
    const d = new Date(now); d.setHours(0, 0, 0, 0);
    let from, to, label;
    if (kind === 'day') {
      d.setDate(d.getDate() + off); from = d.getTime(); to = from + DAY;
      label = off === 0 ? tx('Hoy', 'Today', 'Avui') : off === -1 ? tx('Ayer', 'Yesterday', 'Ahir') : tx(`${d.getDate()} de ${MESES[d.getMonth()]}`, `${MESES[d.getMonth()]} ${d.getDate()}`, `${d.getDate()} de ${MESES[d.getMonth()]}`);
    } else if (kind === 'week') {
      const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd + off * 7); from = d.getTime();
      const e = new Date(d); e.setDate(e.getDate() + 7); to = e.getTime();
      const l = new Date(to - DAY);
      label = off === 0 ? tx('Esta semana', 'This week', 'Aquesta setmana') : off === -1 ? tx('La semana pasada', 'Last week', 'La setmana passada') : `${d.getDate()} ${MESES[d.getMonth()].slice(0, 3)} – ${l.getDate()} ${MESES[l.getMonth()].slice(0, 3)}`;
    } else if (kind === 'month') {
      d.setDate(1); d.setMonth(d.getMonth() + off); from = d.getTime();
      const e = new Date(d); e.setMonth(e.getMonth() + 1); to = e.getTime();
      label = `${MESES[d.getMonth()][0].toUpperCase()}${MESES[d.getMonth()].slice(1)} ${d.getFullYear()}`;
    } else if (kind === 'quarter') {
      d.setDate(1); d.setMonth(Math.floor(d.getMonth() / 3) * 3 + off * 3); from = d.getTime();
      const e = new Date(d); e.setMonth(e.getMonth() + 3); to = e.getTime();
      label = tx(`${Math.floor(d.getMonth() / 3) + 1}.º trimestre ${d.getFullYear()}`, `Q${Math.floor(d.getMonth() / 3) + 1} ${d.getFullYear()}`, `${Math.floor(d.getMonth() / 3) + 1}r trimestre ${d.getFullYear()}`);
    } else if (kind === 'year') {
      d.setMonth(0, 1); d.setFullYear(d.getFullYear() + off); from = d.getTime();
      const e = new Date(d); e.setFullYear(e.getFullYear() + 1); to = e.getTime();
      label = String(d.getFullYear());
    } else { from = 0; to = Date.now() + DAY; label = tx('Desde siempre', 'All time', 'Des de sempre'); }
    return { kind, off, from, to, label };
  }

  /* ---------------- adding it all up ---------------- */
  const local = new Map(); // song key -> a track of yours (cover, playing it)
  function indexLocal() {
    local.clear();
    for (const t of ZT.allTracks()) if (!t.tmp) { const k = fold(t.title) + '|' + fold(firstArtist(t.artist)); if (!local.has(k) || (!t.yt && local.get(k).yt)) local.set(k, t); }
  }
  // a listen written down with title and artist the other way round (before
  // MixUp corrected that song): counted as the song it is
  function fixSwapped(e) {
    if (!local.size || local.has(songKey(e))) return e;
    const t = local.get(fold(e.ar) + '|' + fold(firstArtist(e.ti)));
    return t ? { ...e, ti: t.title, ar: t.artist } : e;
  }
  function summarize(list) {
    if (!local.size) indexLocal();
    list = list.map(fixSwapped);
    const S = { n: list.length, ms: 0, songs: new Map(), artists: new Map(), albums: new Map(), genres: new Map(), hours: new Array(24).fill(0), wdays: new Array(7).fill(0), days: new Map(), skips: 0, dj: 0, sources: {} };
    for (const e of list) {
      const ms = e.ms || 0;
      S.ms += ms;
      const sk = songKey(e);
      const s = S.songs.get(sk) || { ti: e.ti, ar: e.ar, al: e.al, d: e.d, yt: e.yt, n: 0, ms: 0, first: e.t };
      s.n++; s.ms += ms; S.songs.set(sk, s);
      // (an unknown artist isn't anyone's favourite)
      const ak = /^(artista desconocido|unknown artist|<unknown>|unknown|desconocido)$/i.test(String(e.ar || '').trim()) ? '' : fold(firstArtist(e.ar));
      if (ak) { const a = S.artists.get(ak) || { name: firstArtist(e.ar), n: 0, ms: 0 }; a.n++; a.ms += ms; S.artists.set(ak, a); }
      if (e.al) { const k = fold(e.al) + '|' + ak; const a = S.albums.get(k) || { name: e.al, ar: firstArtist(e.ar), n: 0, ms: 0, key: sk }; a.n++; a.ms += ms; S.albums.set(k, a); }
      if (e.g) for (const g of String(e.g).split(/[;,/]/).map(x => x.trim()).filter(Boolean)) { const k = fold(g); const a = S.genres.get(k) || { name: g, ms: 0 }; a.ms += ms; S.genres.set(k, a); }
      const d = new Date(e.t);
      S.hours[d.getHours()] += ms;
      S.wdays[(d.getDay() + 6) % 7] += ms;
      const dk = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
      S.days.set(dk, (S.days.get(dk) || 0) + ms);
      if (e.sk) S.skips++;
      if (e.dj) S.dj++;
      S.sources[e.dv || '?'] = (S.sources[e.dv || '?'] || 0) + 1;
    }
    const by = (m, f) => [...m.values()].sort(f);
    S.topSongs = by(S.songs, (a, b) => b.n - a.n || b.ms - a.ms);
    S.topArtists = by(S.artists, (a, b) => b.ms - a.ms);
    S.topAlbums = by(S.albums, (a, b) => b.ms - a.ms);
    S.topGenres = by(S.genres, (a, b) => b.ms - a.ms);
    S.min = S.ms / 60000;
    // the longest run of days in a row with music
    const keys = [...S.days.keys()].map(k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).getTime(); }).sort((a, b) => a - b);
    let run = 0, best = 0, prev = -Infinity;
    for (const t of keys) { run = Math.round((t - prev) / DAY) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = t; }
    S.streak = best;
    let topDay = null; for (const [k, ms] of S.days) if (!topDay || ms > topDay.ms) topDay = { k, ms };
    S.topDay = topDay;
    // the sound of what you listened to (from the DJ's analyses, where there are)
    let bpmSum = 0, bpmW = 0, enSum = 0, enW = 0, minor = 0, keyW = 0, dance = null;
    for (const s of S.topSongs.slice(0, 300)) {
      const a = typeof Dj !== 'undefined' && Dj.get({ title: s.ti, artist: s.ar, duration: s.d });
      if (!a) continue;
      if (a.bpm) { bpmSum += a.bpm * s.n; bpmW += s.n; }
      if (a.en != null) { enSum += a.en * s.n; enW += s.n; }
      if (a.kn) { keyW += s.n; if (/m$/.test(a.kn)) minor += s.n; }
      const dv = (a.en || 0) * (a.bpm >= 95 && a.bpm <= 135 ? 1 : 0.6);
      if (a.bpm && (!dance || dv > dance.v)) dance = { v: dv, s };
    }
    S.bpm = bpmW ? bpmSum / bpmW : 0;
    S.energy = enW ? enSum / enW : null;
    S.minor = keyW ? minor / keyW : null;
    S.dance = dance && dance.s;
    return S;
  }
  // artists heard for the first time in [from, to): discoveries
  async function discoveries(from, to, S) {
    const before = new Set();
    for (const e of await History.range(0, from)) before.add(fold(firstArtist(e.ar)));
    return S.topArtists.filter(a => !before.has(fold(a.name)));
  }
  // your musical personality: from when, how and what you listen to
  function personality(S) {
    const night = S.hours.slice(0, 5).reduce((a, b) => a + b, 0) + S.hours[22] + S.hours[23];
    const morning = S.hours.slice(6, 11).reduce((a, b) => a + b, 0);
    const variety = S.artists.size / Math.max(1, S.n);
    const loyal = S.topArtists[0] ? S.topArtists[0].ms / Math.max(1, S.ms) : 0;
    const e = S.energy, mi = S.minor;
    const when = night > S.ms * 0.3 ? 'night' : morning > S.ms * 0.35 ? 'early' : '';
    let who, why;
    if (loyal > 0.25) { const n = Math.max(2, Math.round(1 / loyal)); who = tx('Fiel', 'Loyal', 'Fidel'); why = tx(`Un artista se lleva una de cada ${n} horas de tu música.`, `One artist gets one in every ${n} hours of your music.`, `Un artista s'emporta una de cada ${n} hores de la teva música.`); }
    else if (variety > 0.35) { who = tx('Explorador', 'Explorer', 'Explorador'); why = tx('Pocas veces repites artista: lo tuyo es descubrir.', 'You rarely repeat an artist: discovering is your thing.', 'Poques vegades repeteixes artista: el teu és descobrir.'); }
    else if (e != null && e > 0.62) { who = tx('Fiestero', 'Party animal', 'Festiu'); why = tx('Tu música va con energía casi siempre.', 'Your music almost always comes with energy.', 'La teva música va amb energia gairebé sempre.'); }
    else if (mi != null && mi > 0.6) { who = tx('Melancólico', 'Melancholic', 'Melancòlic'); why = tx('Te van las canciones en tono menor: las que tocan dentro.', 'You like songs in a minor key: the ones that hit home.', "T'agraden les cançons en to menor: les que toquen per dins."); }
    else if (e != null && e < 0.38) { who = tx('Tranquilo', 'Laid-back', 'Tranquil'); why = tx('Lo tuyo es la música con calma.', 'Calm music is your thing.', 'El teu és la música amb calma.'); }
    else { who = tx('Ecléctico', 'Eclectic', 'Eclèctic'); why = tx('Un poco de todo, según el momento.', 'A bit of everything, depending on the moment.', 'Una mica de tot, segons el moment.'); }
    const whenW = when === 'night' ? tx('nocturno', 'night owl', 'nocturn') : when === 'early' ? tx('madrugador', 'early bird', 'matiner') : '';
    return { name: LANG === 'en' && whenW ? `${who} ${whenW}` : who + (whenW ? ' ' + whenW : ''), why: why + (when === 'night' ? tx(' Y suena sobre todo de noche.', ' And it plays mostly at night.', ' I sona sobretot de nit.') : when === 'early' ? tx(' Y empiezas el día con música.', ' And you start the day with music.', ' I comences el dia amb música.') : '') };
  }
  const hourWord = S => {
    let best = 0; for (let h = 1; h < 24; h++) if (S.hours[h] > S.hours[best]) best = h;
    const w = best < 6 ? tx('de madrugada', 'in the small hours', 'de matinada') : best < 12 ? tx('por la mañana', 'in the morning', 'al matí') : best < 15 ? tx('a mediodía', 'at midday', 'al migdia') : best < 21 ? tx('por la tarde', 'in the afternoon', 'a la tarda') : tx('por la noche', 'at night', 'a la nit');
    return { h: best, w };
  };

  /* ---------------- the screen ---------------- */
  // Periods of this screen: the last 7 days, 30 days, 12 months, or all of it.
  // Each one is compared with the one just before it (same length).
  // (Calendar periods, a month or a quarter, live in the Wrapped.)
  const RANGES = [['7d', ['7 días', '7 days', '7 dies']], ['30d', ['30 días', '30 days', '30 dies']], ['year', ['Año', 'Year', 'Any']], ['all', ['Siempre', 'All time', 'Sempre']]];
  const PREV = { '7d': ['los 7 días anteriores', 'the previous 7 days', 'els 7 dies anteriors'], '30d': ['los 30 días anteriores', 'the previous 30 days', 'els 30 dies anteriors'], year: ['los 12 meses anteriores', 'the previous 12 months', 'els 12 mesos anteriors'] };
  const WRK = { '7d': 'week', '30d': 'month', year: 'year', all: 'all' };
  let kind = '30d', off = 0, body = null, seq = 0, sub = 'stats', cur = null;
  try {
    const s = JSON.parse(localStorage.getItem('zt.statsView') || 'null');
    if (s && s.kind) kind = { day: '7d', week: '7d', month: '30d', quarter: '30d' }[s.kind] || (WRK[s.kind] ? s.kind : kind);
  } catch {}
  const LOC = LANG === 'en' ? 'en' : LANG === 'ca' ? 'ca' : 'es';
  const fmtD = (t, o) => new Date(t).toLocaleDateString(LOC, o);
  const dkey = d => d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate();
  const mkey = d => d.getFullYear() * 12 + d.getMonth();
  const startOf = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d; };
  // a period: from/to in ms, the same length just before (pfrom), and its label
  function range(k, off = 0, now = new Date()) {
    const today = startOf(now);
    let from, end, pfrom = null;
    if (k === '7d' || k === '30d') {
      const n = k === '7d' ? 7 : 30;
      const e = new Date(today); e.setDate(e.getDate() + 1 + off * n); end = e.getTime();
      const f = new Date(e); f.setDate(f.getDate() - n); from = f.getTime();
      const p = new Date(f); p.setDate(p.getDate() - n); pfrom = p.getTime();
    } else if (k === 'year') {
      const e = new Date(today.getFullYear(), today.getMonth() + 1 + off * 12, 1); end = e.getTime();
      const f = new Date(e.getFullYear(), e.getMonth() - 12, 1); from = f.getTime();
      pfrom = new Date(f.getFullYear(), f.getMonth() - 12, 1).getTime();
    } else { from = 0; const e = new Date(today); e.setDate(e.getDate() + 1); end = e.getTime(); }
    const label = k === 'all' ? tx('Desde siempre', 'All time', 'Des de sempre')
      : k === 'year' ? `${fmtD(from, { month: 'short', year: 'numeric' })} – ${fmtD(end - 1, { month: 'short', year: 'numeric' })}`
      : `${fmtD(from, { day: 'numeric', month: 'short' })} – ${fmtD(end - 1, { day: 'numeric', month: 'short', ...(off ? { year: 'numeric' } : {}) })}`;
    return { kind: k, off, from, to: end, pfrom, label };
  }
  const fmtMs = ms => {
    const m = Math.round(ms / 60000);
    if (m < 60) return `${nf(m)} min`;
    const h = Math.floor(m / 60), r = m % 60;
    return h >= 100 || !r ? `${nf(h)} h` : `${nf(h)} h ${r} min`;
  };
  // how a number changed against the period before: arrow + percentage
  function delta(c, p, has) {
    if (!has) return '';
    if (!p && !c) return '';
    if (!p) return `<span class="stx-d up" data-noi18n>${tx('nuevo', 'new', 'nou')}</span>`;
    const pc = Math.round((c - p) / p * 100);
    if (pc === 0) return `<span class="stx-d same" data-noi18n>= ${tx('igual', 'same', 'igual')}</span>`;
    const up = pc > 0, a = Math.abs(pc);
    return `<span class="stx-d ${up ? 'up' : 'dn'}" data-noi18n aria-label="${a}% ${up ? tx('más', 'more', 'més') : tx('menos', 'less', 'menys')}"><svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="${up ? 'M5 1l4 6H1z' : 'M5 9L1 3h8z'}" fill="currentColor"/></svg>${a >= 1000 ? '+999' : a}%</span>`;
  }
  const IC = {
    song: '<circle cx="8" cy="18" r="3"/><path d="M11 18V5l9-2v12"/><circle cx="17" cy="15" r="3"/>',
    artist: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    album: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>',
  };
  const icn = (k, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`;
  // a cover (or its place-holder); t: one of your tracks
  const cov = (t, k = 'album') => `<span class="stx-cv ${k === 'artist' ? 'r' : ''}">${icn(k, 18)}${t && t.cover ? `<img loading="lazy" src="/cover/${t.id}" alt="" onerror="this.remove()">` : ''}</span>`;
  const thumb = (sk, cls = 'th') => {
    const t = local.get(sk);
    return `<span class="${cls}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/></svg>${t && t.cover ? `<img loading="lazy" src="/cover/${t.id}" alt="" onerror="this.remove()">` : ''}</span>`;
  };
  // your tracks by artist and album (covers, and the page to open)
  let byArtist = new Map(), byAlbum = new Map();
  function indexOwn() {
    byArtist = new Map(); byAlbum = new Map();
    for (const t of ZT.allTracks()) {
      if (t.tmp) continue;
      const ak = fold(firstArtist(t.artist));
      if (ak && (!byArtist.has(ak) || (t.cover && !byArtist.get(ak).cover))) byArtist.set(ak, t);
      if (t.album) { const k = fold(t.album) + '|' + ak; if (!byAlbum.has(k) || (t.cover && !byAlbum.get(k).cover)) byAlbum.set(k, t); }
    }
  }
  // bars: pure CSS, one button per bar (keyboard and screen readers get its value)
  function chart(vals, labels, titles, { cls = '', every = 1, defTxt = '' } = {}) {
    const max = Math.max(1, ...vals);
    let pk = 0; vals.forEach((v, i) => { if (v > vals[pk]) pk = i; });
    const any = vals.some(v => v > 0);
    return `<div class="stx-chart ${cls}" data-def="${esc(defTxt)}">
      <div class="stx-plot"><span class="stx-ymax" aria-hidden="true">${esc(fmtMs(max))}</span>
        <div class="stx-bars" role="group" aria-label="${esc(defTxt)}">${vals.map((v, i) => `<button type="button" class="stx-bar${any && i === pk ? ' pk' : ''}${v ? '' : ' z'}" style="--h:${v / max * 100}%" data-stx-bar="${i}" data-t="${esc(titles[i] + ' · ' + (v ? fmtMs(v) : '0 min'))}" aria-label="${esc(titles[i] + ': ' + (v ? fmtMs(v) : '0 min'))}"><i></i></button>`).join('')}</div></div>
      <div class="stx-xs" aria-hidden="true">${labels.map((l, i) => `<span>${i % every === 0 ? `<em>${esc(l)}</em>` : ''}</span>`).join('')}</div>
      <p class="stx-read" aria-live="polite">${esc(defTxt)}</p></div>`;
  }
  // the activity over time: days (7 and 30 days), months (a year) or years (all of it)
  function activity(list, p, S) {
    let mode = 'day', from = p.from;
    if (p.kind === 'all') {
      from = list.length ? list[0].t : Date.now();
      const span = (Date.now() - from) / DAY;
      mode = span <= 45 ? 'day' : span <= 36 * 31 ? 'month' : 'year';
    } else if (p.kind === 'year') mode = 'month';
    const bk = [], idx = new Map();
    const add = (k, label, title) => { idx.set(k, bk.length); bk.push({ label, title, v: 0 }); };
    const end = new Date(p.kind === 'all' ? Date.now() : p.to - 1);
    if (mode === 'day') {
      const d = startOf(p.kind === 'all' ? Math.min(from, Date.now() - 13 * DAY) : from);
      while (d <= end) {
        const wd = fmtD(d, { weekday: 'short' }), nm = d.getDate();
        add(dkey(d), p.kind === '7d' ? wd.replace('.', '') : String(nm), fmtD(d, { weekday: 'long', day: 'numeric', month: 'long' }));
        d.setDate(d.getDate() + 1);
      }
    } else if (mode === 'month') {
      const f0 = new Date(from), mi = p.kind === 'all' ? Math.min(mkey(f0), mkey(end) - 11) : mkey(f0), d = new Date(Math.floor(mi / 12), mi % 12, 1);
      while (d <= end) { add(mkey(d), fmtD(d, { month: 'short' }).replace('.', ''), fmtD(d, { month: 'long', year: 'numeric' })); d.setMonth(d.getMonth() + 1); }
    } else {
      for (let y = Math.min(new Date(from).getFullYear(), end.getFullYear() - 4); y <= end.getFullYear(); y++) add(y, String(y), String(y));
    }
    for (const e of list) {
      const d = new Date(e.t), k = mode === 'day' ? dkey(d) : mode === 'month' ? mkey(d) : d.getFullYear();
      const i = idx.get(k); if (i != null) bk[i].v += e.ms || 0;
    }
    const n = bk.length;
    const every = mode === 'day' && p.kind !== '7d' ? (n > 40 ? 10 : 5) : n > 14 ? 2 : 1;
    const act = bk.filter(b => b.v > 0).length;
    const pk = bk.reduce((a, b) => b.v > a.v ? b : a, bk[0] || { v: 0, title: '' });
    const def = pk.v ? `${tx('Lo más: ', 'Peak: ', 'El màxim: ')}${pk.title} · ${fmtMs(pk.v)}` : '';
    const unit = mode === 'day' ? tx('por día', 'per day', 'per dia') : mode === 'month' ? tx('por mes', 'per month', 'per mes') : tx('por año', 'per year', 'per any');
    return { html: chart(bk.map(b => b.v), bk.map(b => b.label), bk.map(b => b.title), { cls: 'act' + (n > 20 ? ' dense' : ''), every, defTxt: def }), unit, act, n, mode };
  }
  // streak of days in a row: the best, and the one going on now
  function streaks(S) {
    const keys = [...S.days.keys()].map(k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).getTime(); }).sort((a, b) => a - b);
    let run = 0, best = 0, prev = -Infinity;
    for (const t of keys) { run = Math.round((t - prev) / DAY) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = t; }
    const last = keys.length ? keys[keys.length - 1] : -Infinity, t0 = startOf(Date.now()).getTime();
    const on = keys.length && Math.round((t0 - last) / DAY) <= 1;
    return { best, now: on ? run : 0 };
  }
  // numbers only (the period before: no need for the lists)
  function quick(list) {
    const so = new Set(), ar = new Set(); let ms = 0;
    for (const e0 of list) { const e = fixSwapped(e0); ms += e.ms || 0; so.add(songKey(e)); const a = fold(firstArtist(e.ar)); if (a) ar.add(a); }
    return { ms, songs: so.size, artists: ar.size };
  }
  // everything the screen shows, calculated once per opening / change of period
  async function compute(k, o) {
    indexLocal(); indexOwn();
    const p = range(k, o);
    let all = await History.range(0, p.to + DAY);
    const lv = History.live(); if (lv && lv.t >= p.from && lv.t < p.to) all = [...all, lv];
    const list = [], prev = [], before = [];
    for (const e of all) {
      if (e.t >= p.from && e.t < p.to) list.push(e);
      else if (e.t < p.from) { before.push(e); if (p.pfrom != null && e.t >= p.pfrom) prev.push(e); }
    }
    const S = summarize(list);
    const D = { p, S, total: all.length, canPrev: p.pfrom != null && all.length > 0 && all[0].t < p.from, hasPrev: p.pfrom != null && prev.length > 0, P: prev.length ? quick(prev) : { ms: 0, songs: 0, artists: 0 } };
    D.streak = streaks(S);
    D.act = activity(list, p, S);
    // discoveries: heard for the first time inside the period
    if (p.kind !== 'all' && before.length) {
      const bs = new Set(), ba = new Set();
      for (const e0 of before) { const e = fixSwapped(e0); bs.add(songKey(e)); ba.add(fold(firstArtist(e.ar))); }
      D.newArtists = S.topArtists.filter(a => !ba.has(fold(a.name)));
      D.newSongs = S.topSongs.filter(s => !bs.has(songKey(s)));
    } else { D.newArtists = null; D.newSongs = null; }
    D.pers = S.n >= 8 ? personality(S) : null;
    return D;
  }
  // Estadísticas | Wrapped, the two halves of the screen
  const subBar = () => `<div class="seg st-sub" role="tablist"><button type="button" data-st-sub="stats" class="${sub === 'stats' ? 'sel' : ''}">Estadísticas</button><button type="button" data-st-sub="wrapped" class="${sub === 'wrapped' ? 'sel' : ''}">Wrapped</button></div>`;
  // ‹ › : the periods before (‹ off when there's nothing earlier, › off in the current one)
  const navBtn = (w, D) => {
    if (kind === 'all') return '';
    const dis = w === 'prev' ? !(D || cur) || !(D || cur).canPrev : off >= 0;
    return `<button type="button" class="ibtn" data-st="${w}" ${dis ? 'disabled' : ''} aria-label="${w === 'prev' ? tx('Periodo anterior', 'Previous period', 'Període anterior') : tx('Periodo siguiente', 'Next period', 'Període següent')}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${w === 'prev' ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'}"/></svg></button>`;
  };
  const headHTML = D => `<div class="st-head">${subBar()}
        <div class="chips stx-chips" role="tablist" data-noi18n>${RANGES.map(([k, l]) => `<button type="button" role="tab" aria-selected="${k === kind}" data-st-kind="${k}" class="${k === kind ? 'sel' : ''}">${l[LANG === 'en' ? 1 : LANG === 'ca' ? 2 : 0]}</button>`).join('')}</div>
        <div class="st-nav" data-noi18n>${navBtn('prev', D)}<b>${esc(D ? D.p.label : range(kind, off).label)}</b>${navBtn('next', D)}</div>
      </div>`;
  const importHTML = () => `<div class="st-imp"><b>¿Vienes de Spotify?</b><span>Trae tu historial y tus playlists: en Spotify, Ajustes de la cuenta → Privacidad → «Descargar tus datos». Cuando te llegue el ZIP, suéltalo aquí.</span><button class="pill" data-st="import">Importar de Spotify</button></div>`;
  async function render(el) {
    body = el;
    if (sub === 'wrapped') return renderWrapped(el);
    const my = ++seq;
    if (!body.querySelector('.st-head .chips')) body.innerHTML = `<div class="st items stx">${headHTML(null)}<div class="st-in"><div class="empty">Sumando…</div></div></div>`;
    else body.querySelector('.st-head').outerHTML = headHTML(null);
    const D = await compute(kind, off);
    if (my !== seq || !body.isConnected) return;
    cur = D; current = { S: D.S, p: { ...D.p, kind: WRK[D.p.kind] } };
    body.querySelector('.st-head').outerHTML = headHTML(D);
    body.querySelector('.st-in').innerHTML = paint(D);
  }
  // ----- the cards -----
  const kpi = (label, val, extra, tip) => `<div class="stx-card stx-k"><small>${esc(label)}</small><b>${val}</b>${extra || ''}</div>`;
  function rows(items, type) {
    const max = Math.max(1e-9, ...items.map(i => i.v));
    return items.map((it, i) => `<li class="stx-row${i >= 5 ? ' more' : ''}"><button type="button" ${it.attr} aria-label="${esc(it.name + (it.sub ? ' · ' + it.sub : '') + ' · ' + it.val)}">
        <span class="n">${i + 1}</span>${cov(it.t, type === 'artist' ? 'artist' : 'album')}
        <span class="tx"><b>${it.yt ? YT_BADGE : ''}${esc(it.name)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}<i class="stx-meter" aria-hidden="true"><u style="width:${Math.max(3, it.v / max * 100)}%"></u></i></span>
        <span class="v">${esc(it.val)}</span></button></li>`).join('');
  }
  function topCard(title, icon, items, type) {
    if (!items.length) return '';
    const shown = items.slice(0, 10);
    return `<section class="stx-card stx-top"><h3>${icn(icon, 16)}<span>${esc(title)}</span></h3><ol>${rows(shown, type)}</ol>${shown.length > 5 ? `<button type="button" class="stx-more" data-stx-more aria-expanded="false"><span data-a>${tx('Ver más', 'Show more', 'Veure més')}</span><span data-b>${tx('Ver menos', 'Show less', 'Veure menys')}</span></button>` : ''}</section>`;
  }
  function paint(D) {
    const { S, p } = D;
    // nothing at all yet: an empty state that explains how it works
    if (D.total < 3) {
      return `<div data-noi18n><div class="stx-empty"><svg width="96" height="64" viewBox="0 0 96 64" aria-hidden="true"><g fill="currentColor">${[14, 34, 22, 46, 30, 54, 18, 38, 26].map((h, i) => `<rect x="${i * 10 + 3}" y="${60 - h}" width="6" height="${h}" rx="3" opacity="${(.25 + i % 3 * .2).toFixed(2)}"/>`).join('')}</g></svg>
        <b>${tx('Aquí irá tu música, hecha números', 'Your music will show up here, as numbers', 'Aquí anirà la teva música, feta números')}</b>
        <p>${tx('Una canción cuenta como escucha a partir de 30 segundos sonando. Pon música un rato y verás tus minutos, tus favoritos, cuándo escuchas más y lo que vas descubriendo.', 'A song counts as a listen once it has played for 30 seconds. Play some music and you will see your minutes, your favourites, when you listen most and what you discover.', 'Una cançó compta com a escolta a partir de 30 segons sonant. Posa música una estona i veuràs els teus minuts, els teus favorits, quan escoltes més i què vas descobrint.')}</p></div></div>${importHTML()}`;
    }
    if (!S.n) {
      return `<div data-noi18n><div class="stx-empty"><svg width="96" height="64" viewBox="0 0 96 64" aria-hidden="true"><g fill="currentColor">${[8, 8, 8, 8, 8, 8, 8, 8, 8].map((h, i) => `<rect x="${i * 10 + 3}" y="${60 - h}" width="6" height="${h}" rx="3" opacity=".3"/>`).join('')}</g></svg>
        <b>${tx('Nada en este periodo', 'Nothing in this period', 'Res en aquest període')}</b>
        <p>${tx('No has escuchado música en estas fechas. Prueba con un periodo más largo.', 'You have not listened to anything in these dates. Try a longer period.', 'No has escoltat música en aquestes dates. Prova amb un període més llarg.')}</p>
        <button type="button" class="pill" data-st-kind="all">${tx('Ver desde siempre', 'See all time', 'Veure des de sempre')}</button></div></div>${importHTML()}`;
    }
    const cmp = D.hasPrev, pv = PREV[p.kind], pvt = pv ? pv[LANG === 'en' ? 1 : LANG === 'ca' ? 2 : 0] : '';
    const st = D.streak;
    let h = `<div class="stx-wrap" data-noi18n>`;
    if (S.n < 10) h += `<p class="stx-note">${tx('Aún hay pocas escuchas: los gráficos mejorarán con el tiempo.', 'There are few listens yet: the charts will get better with time.', 'Encara hi ha poques escoltes: els gràfics milloraran amb el temps.')}</p>`;
    // summary
    h += `<div class="stx-sum">
      ${kpi(tx('Minutos escuchados', 'Minutes listened', 'Minuts escoltats'), nf(S.min), delta(S.ms, D.P.ms, cmp))}
      ${kpi(tx('Canciones distintas', 'Different songs', 'Cançons diferents'), nf(S.songs.size), delta(S.songs.size, D.P.songs, cmp))}
      ${kpi(tx('Artistas', 'Artists', 'Artistes'), nf(S.artists.size), delta(S.artists.size, D.P.artists, cmp))}
      ${kpi(tx('Racha de días', 'Day streak', 'Ratxa de dies'), `${nf(st.best)}<em>${tx('días', 'days', 'dies')}</em>`, `<span class="stx-d same">${st.now ? tx(`en curso: ${st.now}`, `going on: ${st.now}`, `en curs: ${st.now}`) : tx('mejor del periodo', 'best in the period', 'millor del període')}</span>`)}
    </div>`;
    if (cmp) h += `<p class="stx-vs">${tx('Comparado con', 'Compared with', 'Comparat amb')} ${pvt}</p>`;
    if (D.pers) h += `<div class="stx-card stx-pers"><small>${tx('Tu perfil', 'Your profile', 'El teu perfil')}</small><b>${esc(D.pers.name)}</b><span>${esc(D.pers.why)}</span></div>`;
    // activity
    const a = D.act;
    h += `<section class="stx-card stx-wide"><h3><span>${tx('Actividad', 'Activity', 'Activitat')}</span><small>${tx('minutos', 'minutes', 'minuts')} ${a.unit}</small></h3>${a.html}
      <p class="stx-p">${tx(`Has escuchado música ${a.act} de ${a.n} ${a.mode === 'day' ? 'días' : a.mode === 'month' ? 'meses' : 'años'}.`, `You listened on ${a.act} of ${a.n} ${a.mode === 'day' ? 'days' : a.mode === 'month' ? 'months' : 'years'}.`, `Has escoltat música ${a.act} de ${a.n} ${a.mode === 'day' ? 'dies' : a.mode === 'month' ? 'mesos' : 'anys'}.`)}${a.act ? ' ' + tx(`Media: ${fmtMs(S.ms / a.act)} ${a.mode === 'day' ? 'por día activo' : a.mode === 'month' ? 'por mes activo' : 'por año activo'}.`, `Average: ${fmtMs(S.ms / a.act)} per active ${a.mode === 'day' ? 'day' : a.mode === 'month' ? 'month' : 'year'}.`, `Mitjana: ${fmtMs(S.ms / a.act)} per ${a.mode === 'day' ? 'dia actiu' : a.mode === 'month' ? 'mes actiu' : 'any actiu'}.`) : ''}</p></section>`;
    // tops
    const songs = S.topSongs.slice(0, 10).map(s => { const sk = songKey(s); const t = local.get(sk); return { name: s.ti, sub: firstArtist(s.ar), t, yt: t && t.yt, v: s.n, val: `${s.n}×`, attr: `data-st-song="${esc(sk)}"` }; });
    const arts = S.topArtists.slice(0, 10).map(x => { const ak = fold(x.name); const t = byArtist.get(ak); return { name: x.name, sub: `${x.n} ${vez(x.n)}`, t, v: x.ms, val: fmtMs(x.ms), attr: `data-stx-artist="${esc(ak)}"` }; });
    const albs = S.topAlbums.slice(0, 10).map(x => { const k = fold(x.name) + '|' + fold(x.ar); const t = byAlbum.get(k); return { name: x.name, sub: x.ar, t, v: x.ms, val: fmtMs(x.ms), attr: `data-stx-album="${esc(k)}"` }; });
    const cSongs = topCard(tx('Canciones más escuchadas', 'Top songs', 'Cançons més escoltades'), 'song', songs, 'song'), cArts = topCard(tx('Artistas', 'Artists', 'Artistes'), 'artist', arts, 'artist'), cAlbs = topCard(tx('Álbumes', 'Albums', 'Àlbums'), 'album', albs, 'album'), cDisc = discoveriesHTML(D);
    // when
    const hw = hourWord(S);
    const wd = [0, 1, 2, 3, 4, 5, 6].map(i => fmtD(new Date(2024, 0, 1 + i), { weekday: 'short' }).replace('.', ''));
    const wdl = [0, 1, 2, 3, 4, 5, 6].map(i => fmtD(new Date(2024, 0, 1 + i), { weekday: 'long' }));
    let bw = 0; S.wdays.forEach((v, i) => { if (v > S.wdays[bw]) bw = i; });
    const hl = S.hours.map((_, i) => String(i).padStart(2, '0') + ':00');
    const cHrs = `<section class="stx-card"><h3><span>${tx('Por hora del día', 'By time of day', 'Per hora del dia')}</span></h3>${chart(S.hours, S.hours.map((_, i) => String(i)), hl, { cls: 'hrs', every: 6, defTxt: tx(`Escuchas sobre todo ${hw.w} (a las ${hw.h}:00).`, `You listen mostly ${hw.w} (at ${hw.h}:00).`, `Escoltes sobretot ${hw.w} (a les ${hw.h}:00).`) })}</section>`;
    const cWk = `<section class="stx-card"><h3><span>${tx('Por día de la semana', 'By day of the week', 'Per dia de la setmana')}</span></h3>${chart(S.wdays, wd, wdl, { cls: 'wk', defTxt: tx(`Tu día fuerte: ${wdl[bw]}.`, `Your big day: ${wdl[bw]}.`, `El teu dia fort: ${wdl[bw]}.`) })}</section>`;
    // the rest
    const more = [];
    if (S.topDay) { const [y, m, d] = S.topDay.k.split('-').map(Number); more.push(`${tx('Tu mejor día', 'Your best day', 'El teu millor dia')}: <b>${fmtD(new Date(y, m - 1, d), { day: 'numeric', month: 'long', year: 'numeric' })}</b> · ${fmtMs(S.topDay.ms)}`); }
    if (S.dance) more.push(`${tx('Tu canción más bailable', 'Your most danceable song', 'La teva cançó més ballable')}: <b>${esc(S.dance.ti)}</b> · ${esc(firstArtist(S.dance.ar))}`);
    const ex = [];
    if (S.dj) ex.push(tx(`${nf(S.dj)} con el DJ`, `${nf(S.dj)} with the DJ`, `${nf(S.dj)} amb el DJ`));
    if (S.skips) ex.push(tx(`${nf(S.skips)} saltadas`, `${nf(S.skips)} skipped`, `${nf(S.skips)} saltades`));
    if (S.sources.s) ex.push(tx(`${nf(S.sources.s)} de Spotify`, `${nf(S.sources.s)} from Spotify`, `${nf(S.sources.s)} de Spotify`));
    ex.push(tx(`${nf(S.n)} escuchas`, `${nf(S.n)} listens`, `${nf(S.n)} escoltes`));
    const sound = [];
    if (S.bpm) sound.push([Math.round(S.bpm), tx('BPM de media', 'BPM on average', 'BPM de mitjana')]);
    if (S.energy != null) sound.push([Math.round(S.energy * 100) + '%', tx('de energía', 'energy', "d'energia")]);
    if (S.minor != null) sound.push([Math.round(S.minor * 100) + '%', tx('en tono menor', 'in a minor key', 'en to menor')]);
    let cGen = '', cDet = '';
    {
      if (S.topGenres.length) cGen = `<section class="stx-card"><h3><span>${tx('Géneros', 'Genres', 'Gèneres')}</span></h3><ul class="stx-gen">${S.topGenres.slice(0, 6).map(g => { const pc = Math.round(g.ms / S.ms * 100); return `<li><span>${esc(g.name)}</span><i class="stx-meter" aria-hidden="true"><u style="width:${Math.max(3, pc)}%"></u></i><em>${pc}%</em></li>`; }).join('')}</ul></section>`;
      if (sound.length || more.length) cDet = `<section class="stx-card"><h3><span>${tx('Detalles', 'Details', 'Detalls')}</span></h3>${sound.length ? `<div class="stx-snd">${sound.map(([v, l]) => `<div><b>${v}</b><small>${l}</small></div>`).join('')}</div>` : ''}${more.map(m => `<p class="stx-p">${m}</p>`).join('')}</section>`;
    }
    // two independent columns (no holes from cards of different height); on a phone they melt into one, in `order`
    // (each card goes to the shorter column, by its estimated height)
    const rowsH = n => 90 + Math.min(5, n) * 60;
    const cards = [[1, cSongs, rowsH(songs.length)], [2, cArts, rowsH(arts.length)], [3, cAlbs, rowsH(albs.length)], [4, cDisc, 90 + (D.newArtists && D.newArtists.length ? 90 : 0) + Math.min(4, (D.newSongs || []).length) * 50], [5, cHrs, 230], [6, cWk, 230], [7, cGen, 70 + Math.min(6, S.topGenres.length) * 30], [8, cDet, 140]].filter(c => c[1]);
    const colA = [], colB = []; let hA = 0, hB = 0;
    for (const c of cards) { if (hA <= hB) { colA.push(c); hA += c[2] + 14; } else { colB.push(c); hB += c[2] + 14; } }
    const col = arr => `<div class="stx-col">${arr.map(([o, c]) => c.replace('<section class="stx-card', `<section style="order:${o}" class="stx-card`)).join('')}</div>`;
    h += `<div class="stx-cols">${col(colA)}${col(colB)}</div>`;
    h += `<p class="stx-p dim">${ex.join(' · ')}</p>`;
    h += `<div class="st-acts"><button class="pill" data-st="wrap">Ver como Wrapped</button></div></div>${importHTML()}`;
    return h;
  }
  function discTxt(a, n) {
    const A = a ? tx(`${nf(a)} ${a === 1 ? 'artista nuevo' : 'artistas nuevos'}`, `${nf(a)} new ${a === 1 ? 'artist' : 'artists'}`, `${nf(a)} ${a === 1 ? 'artista nou' : 'artistes nous'}`) : '';
    const N = n ? tx(`${nf(n)} ${n === 1 ? 'canción nueva' : 'canciones nuevas'}`, `${nf(n)} new ${n === 1 ? 'song' : 'songs'}`, `${nf(n)} ${n === 1 ? 'cançó nova' : 'cançons noves'}`) : '';
    return A && N ? `${A} ${tx('y', 'and', 'i')} ${N}` : A || N;
  }
  function discoveriesHTML(D) {
    if (!D.newArtists) return '';
    const na = D.newArtists, ns = D.newSongs || [];
    if (!na.length && !ns.length) return `<section class="stx-card stx-disc"><h3><span>${tx('Descubrimientos', 'Discoveries', 'Descobriments')}</span></h3><p class="stx-p dim">${tx('Este periodo has vuelto sobre lo conocido: ningún artista nuevo.', 'This period you stayed with what you know: no new artists.', 'Aquest període has tornat al conegut: cap artista nou.')}</p></section>`;
    return `<section class="stx-card stx-disc"><h3><span>${tx('Descubrimientos', 'Discoveries', 'Descobriments')}</span><small>${discTxt(na.length, ns.length)}</small></h3>
      ${na.length ? `<div class="stx-chipsrow">${na.slice(0, 8).map(a => { const ak = fold(a.name); return `<button type="button" class="stx-nc" data-stx-artist="${esc(ak)}">${cov(byArtist.get(ak), 'artist')}<span>${esc(a.name)}</span></button>`; }).join('')}</div>` : ''}
      ${ns.length ? `<ol class="stx-newsongs">${ns.slice(0, 4).map(s => { const sk = songKey(s), t = local.get(sk); return `<li><button type="button" data-st-song="${esc(sk)}">${cov(t)}<span class="tx"><b>${esc(s.ti)}</b><small>${esc(firstArtist(s.ar))}</small></span><span class="v">${s.n}×</span></button></li>`; }).join('')}</ol>` : ''}</section>`;
  }
  let current = null;
  function openPage(kindOf, key) {
    // (closes this screen, then the page of that artist / album)
    try { if (typeof V25 === 'undefined' || !V25.go) return false; close(); V25.go(kindOf, { key }); return true; } catch { return false; }
  }
  function click(e) {
    const sb = e.target.closest('[data-st-sub]');
    if (sb) { sub = sb.dataset.stSub; try { localStorage.setItem('zt.statsSub', sub); } catch {} ZT.haptic('select'); render(body); return true; }
    const k = e.target.closest('[data-st-kind]');
    if (k) { kind = k.dataset.stKind; off = 0; try { localStorage.setItem('zt.statsView', JSON.stringify({ kind })); } catch {} ZT.haptic('select'); render(body); return true; }
    const bar = e.target.closest('[data-stx-bar]');
    if (bar) { const r = bar.closest('.stx-chart').querySelector('.stx-read'); r.textContent = bar.dataset.t; return true; }
    const mo = e.target.closest('[data-stx-more]');
    if (mo) { const c = mo.closest('.stx-card'), on = c.classList.toggle('open'); mo.setAttribute('aria-expanded', on); return true; }
    const ar = e.target.closest('[data-stx-artist]');
    if (ar) {
      const t = byArtist.get(ar.dataset.stxArtist);
      if (t && openPage('artist', String(t.artist || '').trim().toLowerCase())) return true;
      ZT.toast(tx('Ese artista no está en tu música.', 'That artist is not in your music.', "Aquest artista no és a la teva música."), 3000); return true;
    }
    const al = e.target.closest('[data-stx-album]');
    if (al) {
      const t = byAlbum.get(al.dataset.stxAlbum);
      if (t && openPage('album', String(t.album || '').trim().toLowerCase())) return true;
      ZT.toast(tx('Ese álbum no está en tu música.', 'That album is not in your music.', "Aquest àlbum no és a la teva música."), 3000); return true;
    }
    const a = e.target.closest('[data-st]');
    if (a) {
      const w = a.dataset.st;
      if (w === 'prev') { off--; render(body); }
      else if (w === 'next') { off = Math.min(0, off + 1); render(body); }
      else if (w === 'wrap' && current) Wrapped.open(current.p);
      else if (w === 'wr') Wrapped.open(period(a.dataset.kind, +a.dataset.off), true);
      else if (w === 'import') Import.pick();
      return true;
    }
    const s = e.target.closest('[data-st-song]');
    if (s) {
      const t = local.get(s.dataset.stSong);
      if (t) ZT.playContext({ type: 'all' }, t.id);
      else ZT.toast('Esa canción no está en tu música. Búscala en YouTube para escucharla.', 3500);
      return true;
    }
    return !!e.target.closest('.st');
  }
  // (hovering or focusing a bar also reads its value; leaving brings the peak back)
  function hover(e, on) {
    const bar = e.target.closest && e.target.closest('[data-stx-bar]');
    if (!bar) return;
    const c = bar.closest('.stx-chart'); if (!c) return;
    c.querySelector('.stx-read').textContent = on ? bar.dataset.t : c.dataset.def;
  }

  /* ---------------- the Wrapped half ---------------- */
  // each Wrapped: the last finished one (ready, too little music, or off)
  // and when the next one comes. The year's: December (and January)
  const WR = [
    ['year', null, () => tx('Tu año', 'Your year', 'El teu any')],
    ['quarter', 'wrQuarter', () => tx('Tu trimestre', 'Your quarter', 'El teu trimestre')],
    ['month', 'wrMonth', () => tx('Tu mes', 'Your month', 'El teu mes')],
    ['week', 'wrWeek', () => tx('Tu semana', 'Your week', 'La teva setmana')],
    ['day', 'wrDay', () => tx('Tu día', 'Your day', 'El teu dia')],
  ];
  function nextOf(k) {
    const n = period(k, 1);
    const d = new Date(n.from);
    if (k === 'day') return tx('mañana', 'tomorrow', 'demà');
    if (k === 'week') return tx('el lunes', 'on Monday', 'dilluns');
    if (k === 'month') return tx(`el 1 de ${MESES[d.getMonth()]}`, `on ${MESES[d.getMonth()]} 1`, `l'1 de ${MESES[d.getMonth()]}`);
    return tx(`el 1 de ${MESES[d.getMonth()]}`, `on ${MESES[d.getMonth()]} 1`, `l'1 de ${MESES[d.getMonth()]}`);
  }
  async function renderWrapped(el) {
    const my = ++seq;
    const st = Settings.get(), now = new Date();
    el.innerHTML = `<div class="st items"><div class="st-head">${subBar()}</div><div class="st-in"><div class="empty">Sumando…</div></div></div>`;
    const rows = [];
    for (const [k, key, name] of WR) {
      const on = !key || st[key] !== false;
      let p, state, note, ok = false;
      if (k === 'year') {
        const ready = now.getMonth() === 11 || now.getMonth() === 0;
        p = period('year', now.getMonth() === 0 ? -1 : 0);
        const n = ready ? (await History.range(p.from, p.to)).length : 0;
        ok = ready && n >= 3;
        state = ok ? tx('Listo', 'Ready', 'A punt') : ready ? tx('Poca música aún', 'Not much music yet', 'Poca música encara') : tx('Llega el 1 de diciembre', 'Comes on December 1', "Arriba l'1 de desembre");
        note = ok ? p.label : tx(`Faltan ${Math.ceil((new Date(now.getFullYear(), 11, 1) - now) / DAY)} días`, `${Math.ceil((new Date(now.getFullYear(), 11, 1) - now) / DAY)} days to go`, `Falten ${Math.ceil((new Date(now.getFullYear(), 11, 1) - now) / DAY)} dies`);
        if (ready && !ok) note = p.label;
      } else {
        p = period(k, -1);
        const n = on ? (await History.range(p.from, p.to)).length : 0;
        ok = on && n >= 3;
        state = !on ? tx('Desactivado', 'Off', 'Desactivat') : ok ? tx('Listo', 'Ready', 'A punt') : tx('Poca música en ese periodo', 'Not much music in that period', 'Poca música en aquest període');
        note = on ? `${p.label} · ${tx('siguiente:', 'next:', 'següent:')} ${nextOf(k)}` : tx('Actívalo en Ajustes → Estadísticas', 'Turn it on in Settings → Statistics', 'Activa-ho a Configuració → Estadístiques');
      }
      if (my !== seq) return;
      rows.push(`<button type="button" class="st-wrc${ok ? ' ok' : ''}${on ? '' : ' off'}${k === 'year' ? ' year' : ''}" ${ok ? `data-st="wr" data-kind="${k}" data-off="${p.off}"` : ''}><b>${esc(name())}</b><span class="st-wrs">${esc(state)}</span><small>${esc(note)}</small></button>`);
    }
    if (my !== seq || !el.isConnected) return;
    el.querySelector('.st-in').innerHTML = `<div class="st-wrl" data-noi18n>${rows.join('')}</div>
      <p class="st-p dim">${tx('Los Wrapped se hacen con lo que escuchas en MixUp (y lo que traigas de Spotify). Para cualquier otro periodo, en Estadísticas: «Ver como Wrapped».', 'Wrapped are made from what you listen to on MixUp (and what you bring from Spotify). For any other period, in Statistics: «See as Wrapped».', "Els Wrapped es fan amb el que escoltes a MixUp (i el que portis de Spotify). Per a qualsevol altre període, a Estadístiques: «Veure com a Wrapped».")}</p>`;
  }
  // the page (Ajustes → Estadísticas, and the Wrapped notices)
  const page = document.getElementById('statsPage'), pageBody = document.getElementById('statsBody');
  function show(which = 'stats') {
    sub = which;
    try { localStorage.setItem('zt.statsSub', sub); } catch {}
    page.hidden = false;
    requestAnimationFrame(() => page.classList.add('on'));
    render(pageBody);
  }
  function close() { page.classList.remove('on'); setTimeout(() => { if (!page.classList.contains('on')) page.hidden = true; }, 260); }
  const isOpen = () => !page.hidden && page.classList.contains('on');
  pageBody.addEventListener('click', e => click(e));
  pageBody.addEventListener('mouseover', e => hover(e, true));
  pageBody.addEventListener('mouseout', e => hover(e, false));
  pageBody.addEventListener('focusin', e => hover(e, true));
  pageBody.addEventListener('focusout', e => hover(e, false));
  document.getElementById('btnStatsClose').onclick = close;
  try { sub = localStorage.getItem('zt.statsSub') || 'stats'; } catch {}
  // Ajustes → Estadísticas
  const go = which => show(which);
  document.getElementById('btnMyStats')?.addEventListener('click', () => go('stats'));
  document.getElementById('btnMyWrapped')?.addEventListener('click', () => go('wrapped'));

  /* ---------------- the Wrapped's dates ---------------- */
  // the year's: December (and January, still the year before); the small
  // ones: the last finished week, month and quarter
  // a small Wrapped that's just finished: said once (and on the phone, a notification)
  async function announce() {
    const st = Settings.get(), seen = (() => { try { return JSON.parse(localStorage.getItem('zt.wrSeen') || '{}'); } catch { return {}; } })();
    const now = new Date();
    const cands = [];
    if (now.getMonth() === 11 && now.getDate() <= 7) cands.push(['year', 0, tx(`Tu ${now.getFullYear()} en MixUp ya está aquí`, `Your ${now.getFullYear()} on MixUp is here`, `El teu ${now.getFullYear()} a MixUp ja és aquí`)]);
    if (st.wrQuarter !== false) cands.push(['quarter', -1, 'Tu trimestre en MixUp está listo']);
    if (st.wrMonth !== false) cands.push(['month', -1, 'Tu mes en MixUp está listo']);
    if (st.wrWeek !== false) cands.push(['week', -1, 'Tu semana en MixUp está lista']);
    // (the day's: only said inside MixUp, no notification every day)
    if (st.wrDay !== false) cands.push(['day', -1, 'Tu día de ayer en MixUp está listo', true]);
    if (typeof Wrapped !== 'undefined' && Wrapped.isOpen()) return;
    for (const [k, o, text, quiet] of cands) {
      const p = period(k, o), id = k + p.from;
      if (seen[id]) continue;
      const n = (await History.range(p.from, p.to)).length;
      if (n < 10) continue;
      seen[id] = 1;
      try { localStorage.setItem('zt.wrSeen', JSON.stringify(seen)); } catch {}
      if (!quiet) try { MixUpAndroid.notice('MixUp', I18N.t(text) + '. ' + I18N.t('Ábrelo en Ajustes → Estadísticas.')); } catch {}
      ZT.toast(I18N.t(text) + ' · ' + I18N.t('Ajustes → Estadísticas'), 5000);
      return; // one at a time
    }
  }
  setTimeout(() => { announce(); setInterval(announce, 6 * 3600e3); }, 20000);
  History.onChange(() => { if (body && body.isConnected && body.querySelector('.st')) { clearTimeout(rt); rt = setTimeout(() => render(body), 1500); } });
  let rt = 0;

  return { tx, vez, LANG, render, click, show, close, isOpen, period, summarize, discoveries, personality, hourWord, songKey, firstArtist, fold, local, indexLocal, nf, thumb, MESES };
})();
