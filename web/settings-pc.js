'use strict';
// Ajustes en el PC (Legacy, Compacto y 2.5): Aspecto y Fondo más claros.
// - Aspecto → «Reproductor» (antes «Portada»): cómo sale la portada, el color de
//   la barra de abajo y el estilo del progreso, juntos.
// - Fondo → «Fondo de la app» y, aparte, «Transparencia»: cuánto se ve el fondo a
//   través de cada parte (antes eran cuatro deslizadores perdidos en «Colores»).
// - En estas dos pestañas, lo avanzado se queda dentro de su propia sección, debajo,
//   con un «Avanzado» pequeño (SettingsAdv, data-adv-inline), en vez de todo junto
//   al final de la pestaña, lejos de lo suyo.
// Solo mueve filas que ya existen (mismos ids y data-set): ningún ajuste cambia.
// El móvil (Android) no se toca: allí todo sigue exactamente igual.
(() => {
  if (/MixUpAndroid/.test(navigator.userAgent)) return;
  const tab = id => document.querySelector(`#settings .stab[data-tab="${id}"]`);
  const look = tab('look'), bg = tab('bg');
  if (!look || !bg) return;
  const h3 = (sec, text) => [...sec.querySelectorAll(':scope > h3')].find(h => h.textContent.trim() === text);
  const row = sel => document.querySelector(sel)?.closest('.row');
  const hint = text => { const p = document.createElement('p'); p.className = 'set-hint'; p.textContent = text; return p; };
  try {
    /* ---- Aspecto ---- */
    const portada = h3(look, 'Portada'), efectos = h3(look, 'Efectos');
    if (portada && efectos) {
      portada.textContent = 'Reproductor';
      portada.after(hint('La portada, la barra de abajo y la barra de progreso: lo que ves mientras suena'));
      // the bar's colour (it was under «Colores») and the progress style (it was under «Efectos»)
      const bar = row('#barColor'), wave = row('[data-set="wave"]');
      [bar, wave].forEach(r => { if (r) efectos.before(r); });
    }
    /* ---- Fondo ---- */
    const fondo = h3(bg, 'Fondo');
    if (fondo) fondo.textContent = 'Fondo de la app';
    // (an empty anchor: «Fondo del reproductor» of the 2.5, v25/playerbg.js, goes in right before it,
    // so it stays next to the app's background and above «Transparencia»; with no rows it doesn't show)
    const anchor = document.createElement('div');
    anchor.className = 'adv-box';
    // («Avanzado» of «Fondo de la app» made now, so it stays above «Fondo del reproductor» too)
    const sub = document.createElement('div');
    sub.className = 'adv-sub';
    sub.innerHTML = '<p class="adv-sub-h">Avanzado</p>';
    bg.append(sub, anchor);
    // the opacities (PC Legacy) and the 2.5 phone ones: «Transparencia», after the backgrounds
    const glass = [look.querySelector(':scope > .desktop-only'), ...look.querySelectorAll(':scope > .row.p25-only')].filter(Boolean);
    if (glass.length) {
      const h = document.createElement('h3');
      h.textContent = 'Transparencia';
      bg.append(h, hint('Cuánto se ve el fondo a través de la barra de abajo, el menú, la biblioteca y la columna de la portada'), ...glass);
    }
    look.setAttribute('data-adv-inline', '');
    bg.setAttribute('data-adv-inline', '');
  } catch (e) { console.error(e); }

  I18N.add({
    'Reproductor': ['Player', 'Reproductor'],
    'La portada, la barra de abajo y la barra de progreso: lo que ves mientras suena': ['The cover, the bottom bar and the progress bar: what you see while it plays', 'La portada, la barra de baix i la barra de progrés: el que veus mentre sona'],
    'Fondo de la app': ['App background', 'Fons de l\'app'],
    'Transparencia': ['Transparency', 'Transparència'],
    'Cuánto se ve el fondo a través de la barra de abajo, el menú, la biblioteca y la columna de la portada': ['How much of the background shows through the bottom bar, the menu, the library and the cover column', 'Quant es veu el fons a través de la barra de baix, el menú, la biblioteca i la columna de la portada'],
  });
})();
