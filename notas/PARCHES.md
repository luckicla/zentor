# Notas de los parches de MixUp

## Menús iguales en el PC y Ajustes más claros (diciembre 2026)

Todo esto es **solo en el PC** (Legacy, Compacto y 2.5). En el móvil no cambia nada.

### Menús de click derecho (y ⋮)
- **Mismas opciones en los tres diseños.** Cada menú tiene ahora todo lo que tenía cualquiera de los tres:
  - **Legacy y Compacto** ganan lo del 2.5: «Letra», «Ver el vídeo» (en una ventana encima de todo; con el plugin «Vídeo de la canción») y «Abrir en SoundCloud».
  - **2.5** gana lo de Legacy: «Mezclar en la sesión del DJ», «Abrir en YouTube», «Copiar enlace de YouTube», «Mostrar en la carpeta», «Copiar título y artista» y «Cambiar formato». Como ya está todo, en el PC sobra «Más…» y se quita (en el móvil sigue).
- **Compacto** abre el menú flotante junto al ratón, como Legacy y 2.5 (antes subía una hoja desde abajo, como en el móvil). El ⋯ de una playlist también abre el menú completo.
- **Playlists en Legacy y Compacto**: ganan «Añadir a una playlist», como en el 2.5.

### Compartir álbumes, artistas y playlists
- Con el plugin «Compartir», los menús de **álbum, artista y playlist** tienen «Compartir», igual que una canción.
- Manda un texto con el nombre, cuántas canciones son y un enlace por canción (y, para álbumes y artistas, un enlace para buscarlos en YouTube Music). Si Windows no puede compartirlo, se copia para pegarlo donde quieras.

### Ajustes
- **Aspecto → «Reproductor»** (antes «Portada»): cómo sale la portada, el color de la barra de abajo y el estilo de la barra de progreso, juntos.
- **Fondo → «Fondo de la app»** y, con el 2.5, «Fondo del reproductor» debajo. Las cuatro **opacidades** (barra, menú, biblioteca y columna de la portada), que estaban perdidas en «Colores», pasan a su propia sección: **«Transparencia»**.
- **Lo avanzado, en su sitio**: en Aspecto y Fondo, cada sección lleva sus opciones avanzadas debajo, con un «Avanzado» pequeño, en vez de todas juntas al final de la pestaña (lejos de lo suyo).
- Ningún ajuste cambia de valor: solo se mueven filas que ya existían.

### Archivos
- `web/library.js` (menús de Legacy/Compacto), `web/v25/menus.js` (menús del 2.5), `web/plugins/share.js` (`ztShareList`), `web/plugins.js` (`SettingsAdv`: modo `data-adv-inline`), `web/settings-pc.js` (nuevo: orden de Aspecto y Fondo en el PC), `web/style.css`, `web/index.html`, `web/v25/views/store.js` (novedades del plugin «Compartir»).
