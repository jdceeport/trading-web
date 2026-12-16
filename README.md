# Mi Trading (web)

> ⚠️ **Esta web es la app que se usa: https://jdceeport.github.io/trading-web/**
> La **aplicación web de Apps Script de Mi Trading ya no se usa** (hay que archivar su implementación).
> La carpeta `../trading` (el código de Apps Script) sigue siendo **la fuente**: la web se genera desde ella con `node build.js`.
> Por eso **no hay que pegar esos archivos en Apps Script**: después de cambiar algo, hay que regenerar y publicar esta web.
> **No borrar el «Mis Tareas Ayudante»**: esta web lo usa para Gemini, leer enlaces y traer imágenes (archivo Trading.gs).

Diario de trading de Juan Diego: entra con Google y habla directamente con Supabase (tablas `trading_*`).
Gemini, leer enlaces y traer imágenes los hace el «Mis Tareas Ayudante» (Apps Script, archivo Trading.gs).

Para regenerar la web después de cambiar el código de `../trading` o de `web/`:

    node build.js
