# Uso: MixUp (Go) en 127.0.0.1:47811 con canciones «Prueba 1..6» y una «Grande» larga;
# python3 mediaproxy.py 47999 & ; MP=47999 HOG=1 python3 websim.py 60 75 '{"enh": true}'
# (MP=0 HOG=1: sin puerto propio, la siguiente canción se queda en 0:00 como en el móvil)
# Simulates MixUp on the phone with the screen off, in headless Chrome:
# page hidden and timers frozen (they only run in a batch once every FREEZE s),
# while the <audio> elements and their events keep going. Watches whether the
# songs go on from one to the next and whether the one playing is heard.
import sys, time, json
from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:47811/"
FREEZE = float(sys.argv[1]) if len(sys.argv) > 1 else 60  # s between timer batches
WAIT = int(sys.argv[2]) if len(sys.argv) > 2 else 120
SET = json.loads(sys.argv[3]) if len(sys.argv) > 3 else {}

INIT = """
window.__MP = %s;
window.MixUpAndroid = new Proxy({}, { get: (_, k) => k === 'systemVolume' ? () => 1 : k === 'mediaPort' ? () => +(window.__MP || 0) : k === 'serverState' ? () => 'test' : k === 'diag' ? m => console.log('DIAG ' + Math.round(performance.now()/1000) + ' ' + m) : () => '' });
(() => {
  // timers: while frozen, a callback that comes due waits for the next batch
  const st = window.setTimeout.bind(window), si = window.setInterval.bind(window), ct = window.clearTimeout.bind(window), ci = window.clearInterval.bind(window);
  window.__frozen = false; const pend = new Map(); let seq = 0;
  const wrap = (fn, id) => (...a) => { if (window.__frozen) { pend.set(id, () => fn(...a)); return; } fn(...a); };
  window.setTimeout = (fn, ms, ...a) => { if (typeof fn !== 'function') return st(fn, ms); const id = 'T' + (++seq); const real = st(wrap(fn, id), ms, ...a); map.set(real, id); return real; };
  window.setInterval = (fn, ms, ...a) => { if (typeof fn !== 'function') return si(fn, ms); const id = 'I' + (++seq); const real = si(wrap(fn, id), ms, ...a); map.set(real, id); return real; };
  const map = new Map();
  window.clearTimeout = r => { pend.delete(map.get(r)); ct(r); };
  window.clearInterval = r => { pend.delete(map.get(r)); ci(r); };
  window.__flush = () => { const fs = [...pend.values()]; pend.clear(); window.__frozen = false; for (const f of fs) try { f(); } catch (e) { console.error(e); } window.__frozen = true; };
  // hidden page
  window.__hidden = false;
  Object.defineProperty(Document.prototype, 'hidden', { get: () => window.__hidden, configurable: true });
  Object.defineProperty(Document.prototype, 'visibilityState', { get: () => window.__hidden ? 'hidden' : 'visible', configurable: true });
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = f => window.__hidden ? 0 : raf(f);
})();
"""

with sync_playwright() as p:
    b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context(viewport={"width": 400, "height": 860}, user_agent="Mozilla/5.0 (Linux; Android 14) MixUpAndroid", locale="es-ES")
    import os
    ctx.add_init_script(INIT % os.environ.get('MP', '0'))
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: print('   ', m.text, flush=True) if m.text.startswith('DIAG') else (m.type in ("error", "warning") and errs.append(m.type + ": " + m.text)))
    pg.goto(URL)
    pg.wait_for_function("window.ZT && ZT.tracks().length >= 6", timeout=60000)
    pg.wait_for_timeout(3000)
    if SET:
        pg.evaluate("Settings.set(" + json.dumps(SET) + ")")
    pg.evaluate("() => { const ts = ZT.tracks(); ZT.playContext({ type: 'ids', ids: ts.filter(t => /^Prueba/.test(t.title)).sort((a,b)=>a.title.localeCompare(b.title)).map(t=>t.id) }, ts.find(t => t.title === 'Prueba 1').id); }")
    pg.wait_for_timeout(3000)
    st = pg.evaluate("() => ({ playing: [...document.querySelectorAll('audio')].map(a => [a.id, a.paused, a.currentTime.toFixed(1), a.volume.toFixed(3)]), s: Settings.get().crossfade, dj: Settings.get().dj })")
    print("start", st, flush=True)
    # near the end, then the screen off
    pg.evaluate("() => { const a = [...document.querySelectorAll('audio')].find(a => !a.paused); a.currentTime = a.duration - 12; }")
    pg.evaluate("() => { window.__hidden = true; document.dispatchEvent(new Event('visibilitychange')); window.__frozen = true; }")
    if os.environ.get('HOG'):
        print('hog:', pg.evaluate("(() => { const g = ZT.tracks().find(t => t.title === 'Grande'); window.__hog = []; for (let i = 0; i < 6; i++) fetch('/audio/' + g.id + '?h=' + i).then(r => window.__hog.push(r)); return g.id; })()"))
    t0 = time.time(); last = 0; seen = []
    while time.time() - t0 < WAIT:
        pg.wait_for_timeout(1000)
        el = time.time() - t0
        if el - last >= FREEZE:
            last = el; pg.evaluate("() => window.__flush()")
        s = pg.evaluate("""(() => { let lv = 0; const as = [...document.querySelectorAll('audio')];
          return { lv, base: (ZT.deck().getAttribute('src')||'').slice(0,22), t: document.title.split(' — ')[0], decks: as.map(a => (a.paused ? 'p' : '▶') + ' ' + (a.getAttribute('src') || '-').slice(-12) + ' ' + a.currentTime.toFixed(1) + ' v' + a.volume.toFixed(3) + ' L' + (a.level ?? '?')) }; })()""")
        if not seen or seen[-1] != s['t']: seen.append(s['t'])
        print(f"{el:5.0f}s", s['t'], 'lv=%.3f' % s['lv'], s['base'], '|', ' | '.join(s['decks']), flush=True)
    print("SONGS SEEN:", seen)
    print("ERRORS:", errs[:20])
    b.close()
