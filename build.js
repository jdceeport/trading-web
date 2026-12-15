// Construye la web de Mi Trading (nivel 2) a partir del código de Apps Script (carpeta ../trading)
//   node build.js [carpeta de Mi Trading]
// Genera index.html, servidor.js y arranque.js. Si algo del original ha cambiado y no encaja, para con un aviso.
'use strict';
// Las librerías (supabase.js) se sirven desde este repo, no desde cdn.jsdelivr.net (en casa jsDelivr está bloqueado).
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const B = __dirname;
const SRC = path.resolve(process.argv[2] || path.join(B, '..', 'trading'));
const lee = (...p) => fs.readFileSync(path.join(...p), 'utf8').replace(/\r\n/g, '\n');
const escribe = (f, s) => fs.writeFileSync(path.join(B, f), s, 'utf8');
function rep(s, a, b, n = 1) {
  const c = s.split(a).length - 1;
  if (c !== n) { console.error('No encuentro (' + c + ' veces, esperaba ' + n + '): ' + JSON.stringify(a.slice(0, 90))); process.exit(1); }
  return s.split(a).join(b);
}

// 1) El «servidor»: Código.gs tal cual hasta la parte de Gemini (eso lo hace el Ayudante)
const codigo = lee(SRC, 'Código.js');
const corte = codigo.indexOf('/* =====================================================================\n   ✨ IA (Gemini)');
if (corte < 0) { console.error('No encuentro dónde empieza la parte de Gemini en Código.js'); process.exit(1); }
const servidor = lee(B, 'web', 'servidor_ini.js') + '\n' + codigo.slice(0, corte) + '\n' + lee(B, 'web', 'servidor_fin.js');
const arranque = lee(B, 'web', 'arranque.js');
escribe('servidor.js', servidor);
escribe('arranque.js', arranque);
const v = crypto.createHash('md5').update(servidor + arranque).digest('hex').slice(0, 8);
const BUILD = String(Math.floor(Date.now() / 1000));

// 2) La página: Index.html con la entrada con Google y los scripts de la web
let h = lee(SRC, 'Index.html');
if (/<\?/.test(h)) { console.error('Queda una etiqueta <? ?> de Apps Script sin resolver'); process.exit(1); }
h = rep(h, '<base target="_top">\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">', `<meta charset="utf-8">
<title>Mi Trading</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, maximum-scale=1">
<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes">
<meta name="theme-color" content="#6d4aff">
<link rel="icon" href="icon.svg"><link rel="apple-touch-icon" href="icon.svg"><link rel="manifest" href="manifest.json">
<style>
.entrada{position:fixed;inset:0;z-index:300;background:#f6f5f2;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
.entrada h1{margin:0;font-size:24px;color:#1c1c1e}.entrada p{margin:0;color:#6b6b70;max-width:340px;line-height:1.5}
.entrada .google{display:flex;align-items:center;gap:10px;background:#fff;border:1px solid #e7e5df;border-radius:12px;padding:12px 20px;font-weight:600;font-size:15px;box-shadow:0 2px 8px #0001;cursor:pointer;color:#1c1c1e}
.entrada .sec{background:none;border:1px solid #e7e5df;border-radius:10px;padding:8px 14px;cursor:pointer}
</style>
<script src="supabase.js" integrity="sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV"></script>
<script src="servidor.js?v=${v}"></script>
<script src="arranque.js?v=${v}"></script>`);
h = rep(h, '</head>\n<body>', '</head>\n<body>\n<div class="entrada" id="entrada"><div style="font-size:54px">📈</div><h1>Mi Trading</h1><p>Cargando…</p></div>');
h = rep(h, 'Abrir el archivo en Drive ↗', 'Abrir el archivo ↗');
// El trader o canal de un vídeo es opcional: si no se pone, va a «Sin canal»
h = rep(h, "{ k: 'padre', l: 'Trader o canal', req: 1,", "{ k: 'padre', l: 'Trader o canal (opcional)',");
h = rep(h, "const nom = o.padre.trim(); delete o.padre;", "const nom = String(o.padre || '').trim() || 'Sin canal'; delete o.padre;");
// Los datos del enlace salen al momento; el tema que propone Gemini llega después (sin bloquear)
h = rep(h, "\\u23f3 Leyendo el enlace${D.tieneClave ? ' y pidiendo el tema a Gemini' : ''}\\u2026", "\\u23f3 Leyendo el enlace\\u2026");
h = rep(h, "pon('nombre', nombre); pon('tema', d.tema); pon('notas', d.descripcion);", "pon('nombre', nombre); pon('tema', d.tema); pon('notas', d.descripcion); temaDespues(d, u, false);");
h = rep(h, "\nfunction diagHTML(d) {", `
function temaDespues(d, u, conInvitado) {
  if (!D.tieneClave || !d.titulo) return;
  const p = $('#prevEnlace'); if (!p) return;
  const caja = document.createElement('div'); caja.className = 'mut'; caja.id = 'temaIA'; caja.style.marginTop = '4px';
  caja.textContent = '\\u23f3 Gemini est\\u00e1 proponiendo el tema\\u2026'; p.appendChild(caja);
  api('temaEnlace', d.titulo, d.canal || '', d.descripcion || '').then(t => {
    if (!$('#f_url') || $('#f_url').value.trim() !== u) { if (t.tema) temaTarde(u, t, conInvitado, 0); return; }   // ya guardado: se pone en la ficha
    const el = $('#f_tema'); if (el && t.tema && !el.value.trim()) el.value = t.tema;
    const iv = $('#f_invitado'); if (conInvitado && iv && t.invitado && !iv.value.trim()) iv.value = t.invitado;
    const c = $('#temaIA'); if (c) c.innerHTML = t.tema ? 'Tema propuesto: <b>' + esc(t.tema) + '</b>' : '\\u26a0\\ufe0f Gemini no ha propuesto tema ahora: ponlo t\\u00fa si quieres.';
  }).catch(() => { const c = $('#temaIA'); if (c) c.textContent = '\\u26a0\\ufe0f Gemini no ha propuesto tema ahora: ponlo t\\u00fa si quieres.'; });
}
/* El tema llegó cuando el formulario ya estaba guardado: se pone en la ficha con ese enlace (si sigue sin tema) */
function temaTarde(u, t, conInvitado, intento) {
  let hoja = null, x = null;
  for (const h of Object.keys(D)) {
    if (!Array.isArray(D[h])) continue;
    const y = D[h].find(r => r && String(r.url || '').trim() === u && 'tema' in r);
    if (y) { hoja = h; x = y; break; }
  }
  if (!x) { if (intento < 4) setTimeout(() => temaTarde(u, t, conInvitado, intento + 1), 4000); return; }   // aún guardándose
  if (String(x.tema || '').trim()) return;                    // ya tiene tema: no se toca
  const o = { id: x.id, tema: t.tema };
  if (conInvitado && t.invitado && 'invitado' in x && !String(x.invitado || '').trim()) o.invitado = t.invitado;
  const nuevo = temas('general').indexOf(t.tema) < 0;
  (nuevo ? api('guardar', 'Temas', { ambito: 'general', nombre: t.tema, orden: temas('general').length + 1 }) : Promise.resolve())
    .then(() => guardar(hoja, o, '\\ud83c\\udff7\\ufe0f Tema puesto por Gemini: ' + t.tema)).catch(() => {});
}
function diagHTML(d) {`);
h = rep(h, "${d.avisoIA ? '<br>\\u26a0\\ufe0f ' + esc(d.avisoIA) : ''}</div></div>`;\n}\nfunction temaDespues", "${d.avisoIA ? '<br>\\u26a0\\ufe0f ' + esc(d.avisoIA) : ''}</div></div>`;\n  temaDespues(d, u, true);\n}\nfunction temaDespues");
// GitHub guarda la página en caché unos minutos: si hay una versión más nueva, se recarga sola (una vez)
h = h.replace('<head>', '<head>\n<script>/*build:' + BUILD + '*/(function(){try{var B="' + BUILD + '";' +
  'fetch(location.pathname,{cache:"no-cache"}).then(function(r){return r.text()}).then(function(t){' +
  'var m=t.match(/\\/\\*build:(\\d+)\\*\\//);if(m&&m[1]!==B&&sessionStorage.getItem("tr_rec")!==m[1]){sessionStorage.setItem("tr_rec",m[1]);location.reload()}' +
  '}).catch(function(){})}catch(e){}})();</script>');
escribe('index.html', h);
console.log('OK index.html ' + Math.round(h.length / 1024) + ' KB · servidor.js ' + Math.round(servidor.length / 1024) + ' KB');
