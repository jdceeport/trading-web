
/* ===================== Cambios para la web (sustituyen a las funciones de arriba) ===================== */
// Los prompts cuentan cuántas veces los usas (la página ya lo pedía, pero en la hoja faltaba la columna)
if (ESQUEMA.PromptsResumen.indexOf('usos') < 0) ESQUEMA.PromptsResumen.push('usos');
function ss_() { return LIBRO_; }
function hoja_(n) { return HOJAS_[n] || null; }
function asegurarHojas_() {}                   // las tablas ya existen en Supabase
function formatoTexto_() {}
function setup() { sembrar_(); return 'OK'; }

/* Cuántas veces has usado cada prompt (la página lo cuenta al copiarlo) */
function usarPrompt(id) {
  var p = leer_(hoja_('PromptsResumen')).find(function (x) { return String(x.id) === String(id); });
  if (p) guardar_(hoja_('PromptsResumen'), { id: p.id, usos: (Number(p.usos) || 0) + 1 }, false);
  return true;
}

/* ---------------- 🤝 El Ayudante (Apps Script): Gemini, leer páginas de otras webs y traer imágenes ---------------- */
function token_() { return SB.auth.getSession().then(function (r) { var s = r.data && r.data.session; if (!s) throw new Error('Tienes que volver a entrar'); return s.access_token; }); }
function ayudante_(accion, datos, ms) {
  if (!CONF.ayudante) return Promise.reject(new Error('Falta la dirección del Ayudante'));
  var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null, t = ctl ? setTimeout(function () { ctl.abort(); }, ms || 90000) : 0;
  return token_().then(function (tk) {
    return fetch(CONF.ayudante, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', signal: ctl ? ctl.signal : undefined,
      body: JSON.stringify({ token: tk, acciones: [Object.assign({ accion: accion }, datos || {})] }) });
  }).then(function (r) { return r.text(); }).then(function (txt) {
    clearTimeout(t);
    var j; try { j = JSON.parse(txt); } catch (e) { throw new Error('El Ayudante no responde bien'); }
    if (j.error) throw new Error(j.error);
    var x = (j.resultados || [])[0] || {};
    if (x.error) throw new Error(x.error);
    return x;
  }, function (e) { clearTimeout(t); throw (e && e.name === 'AbortError') ? new Error('El Ayudante tarda demasiado: prueba otra vez') : e; });
}
function ponConfig_(clave, valor) {
  CONFIG_[clave] = valor;
  return SB.from('trading_config').upsert({ clave: clave, valor: valor }, { onConflict: 'clave' }).then(function (r) { if (r.error) throw new Error(r.error.message); });
}
function guardarClaveGemini(clave) {
  clave = String(clave || '').trim();
  return ayudante_('trading_clave', { clave: clave }).then(function (x) {
    return ponConfig_('gemini', clave ? 'si' : '').then(function () { return x.modelo; });
  });
}
function datosEnlace(url, coleccion) {
  var temas = leer_(hoja_('Temas')).filter(function (t) { return t.ambito === 'general'; }).map(function (t) { return t.nombre; });
  return ayudante_('trading_enlace', { url: url, coleccion: coleccion, temas: temas, sinTema: true }, 90000).then(function (x) { return x.datos; });
}
/* El tema lo propone Gemini aparte, para que los datos del enlace salgan al momento */
function temaEnlace(titulo, canal, descripcion) {
  var temas = leer_(hoja_('Temas')).filter(function (t) { return t.ambito === 'general'; }).map(function (t) { return t.nombre; });
  // si Gemini no contesta a tiempo, sin tema y sin avisos (es solo una sugerencia)
  return ayudante_('trading_tema', { titulo: titulo, canal: canal, descripcion: String(descripcion || '').slice(0, 1500), temas: temas }, 200000)
    .catch(function () { return { tema: '', invitado: '' }; });
}
function resumirConIA(episodioId, prompt, transcripcion) {
  var e = leer_(hoja_('Episodios')).find(function (x) { return String(x.id) === String(episodioId); });
  if (!e) return Promise.reject(new Error('No encuentro el episodio'));
  return ayudante_('trading_resumen', { episodio: { url: e.url, descripcion: e.descripcion }, prompt: prompt, transcripcion: transcripcion || '' }, 330000)
    .then(function (x) { return { texto: x.texto, modelo: x.modelo }; });
}

/* ---------------- 🖼️ Imágenes y archivos: al cajón «trading» de Supabase Storage ---------------- */
var BUCKET_ = 'trading';
function bytes_(base64) {
  var bin = atob(String(base64 || '')), n = bin.length, u8 = new Uint8Array(n);
  for (var i = 0; i < n; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}
function nombreLimpio_(s) { return String(s || 'archivo').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.\-]+/g, '_').slice(-80); }
function subir_(carpeta, nombre, mime, base64) {
  var ruta = carpeta + '/' + Utilities.getUuid().slice(0, 12) + '-' + nombreLimpio_(nombre);
  return SB.storage.from(BUCKET_).upload(ruta, new Blob([bytes_(base64)], { type: mime || 'application/octet-stream' }), { contentType: mime || 'application/octet-stream', upsert: false })
    .then(function (r) { if (r.error) throw new Error('No he podido subir el archivo: ' + r.error.message); return SB.storage.from(BUCKET_).getPublicUrl(ruta).data.publicUrl; });
}
function subirImagen(nombre, mime, base64) { return subir_('img', nombre || ('imagen-' + Date.now() + '.jpg'), mime || 'image/jpeg', base64); }
function subirArchivo(nombre, mime, base64) { return subir_('archivos', nombre || ('archivo-' + Date.now()), mime, base64); }
function imagenDeUrl(u) {
  u = String(u || '').trim(); if (!/^https?:/i.test(u)) u = 'https://' + u;
  if (/googleusercontent\.com\/d\//.test(u) || /\/storage\/v1\/object\/public\//.test(u)) return u;
  var d = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?id=|thumbnail\?id=)([\w-]+)/);
  if (d) return 'https://lh3.googleusercontent.com/d/' + d[1] + '=w1200';
  var yt = idYoutube_(u); if (yt && esYoutube_(u)) return 'https://img.youtube.com/vi/' + yt + '/hqdefault.jpg';
  return ayudante_('trading_imagen', { url: u }).then(function (x) {
    var ext = ((x.mime || 'image/jpeg').split('/')[1] || 'jpg').replace('jpeg', 'jpg');
    return subirImagen('web-' + Date.now() + '.' + ext, x.mime, x.base64);
  });
}
function idYoutube_(u) { var m = String(u).match(/(?:v=|youtu\.be\/|shorts\/|live\/|embed\/)([\w-]{11})/); return m ? m[1] : ''; }
function esYoutube_(u) { return /(youtube\.com|youtu\.be)\//i.test(u); }

/* ---------------- Cargar de Supabase y guardar lo que cambia ---------------- */
function huellaFila_(cab, fila) { var o = {}; cab.forEach(function (c, i) { var x = fila[i]; o[c] = (x === '' || x === undefined || x === null) ? null : String(x); }); return o; }
function leerTabla_(nombre) {
  var todas = [];
  function pagina(desde) {
    return SB.from(TABLA_[nombre]).select('*').order('fila').range(desde, desde + 999).then(function (r) {
      if (r.error) throw new Error('No puedo leer ' + nombre + ': ' + r.error.message);
      todas = todas.concat(r.data || []);
      return (r.data || []).length === 1000 ? pagina(desde + 1000) : todas;
    });
  }
  return pagina(0);
}
var CARGADO_ = false, VIEJO_ = false;
function cargar_() {
  var nombres = Object.keys(TABLA_);
  return Promise.all(nombres.map(leerTabla_).concat([SB.from('trading_config').select('*')])).then(function (res) {
    var cfg = res.pop();
    CONFIG_ = {}; (cfg.data || []).forEach(function (x) { CONFIG_[x.clave] = x.valor; });
    nombres.forEach(function (n, k) {
      var cab = ESQUEMA[n].slice();
      var filas = res[k].map(function (o) { return cab.map(function (c) { return celda_(n, c, o[c]); }); });
      HOJAS_[n] = new Hoja(n, cab, filas);
      ORIG_[n] = {};
      filas.forEach(function (f) { ORIG_[n][f[0]] = JSON.stringify(huellaFila_(cab, f)); });
    });
    CARGADO_ = true; VIEJO_ = false;
    // La primera vez: temas y prompts de partida (lo que hacía «setup» en Apps Script)
    if (!HOJAS_.Temas.v[1] && !HOJAS_.PromptsResumen.v[1]) { sembrar_(); return enviar_(); }
  });
}
/* Lo que ha cambiado en memoria desde la última vez → Supabase (filas nuevas o cambiadas, y las borradas) */
function enviar_() {
  var tareas = [];
  Object.keys(HOJAS_).forEach(function (n) {
    var h = HOJAS_[n], cab = h.v[0], ahora = {}, cambios = [];
    for (var i = 1; i < h.v.length; i++) {
      var o = huellaFila_(cab, h.v[i]);
      if (!o.id || ahora[o.id]) continue;
      var ser = JSON.stringify(o); ahora[o.id] = ser;
      if (ORIG_[n][o.id] !== ser) cambios.push(o);
    }
    var fuera = Object.keys(ORIG_[n]).filter(function (id) { return ahora[id] === undefined; });
    if (cambios.length) tareas.push(SB.from(TABLA_[n]).upsert(cambios, { onConflict: 'id' }).then(function (r) { if (r.error) throw new Error('No he podido guardar en ' + n + ': ' + r.error.message); }));
    if (fuera.length) tareas.push(SB.from(TABLA_[n]).delete().in('id', fuera).then(function (r) { if (r.error) throw new Error('No he podido borrar en ' + n + ': ' + r.error.message); }));
    ORIG_[n] = ahora;
  });
  return Promise.all(tareas).catch(function (e) { VIEJO_ = true; throw e; });
}

/* ---------------- Lo que la página puede pedir ---------------- */
var DATOS_ = { getData: getData, guardar: guardar, guardarLote: guardarLote, borrar: borrar, importarOperaciones: importarOperaciones, importarApuntes: importarApuntes, usarPrompt: usarPrompt, setup: setup };
var FUERA_ = { datosEnlace: datosEnlace, temaEnlace: temaEnlace, resumirConIA: resumirConIA, guardarClaveGemini: guardarClaveGemini, imagenDeUrl: imagenDeUrl, subirImagen: subirImagen, subirArchivo: subirArchivo };
var COLA_ = Promise.resolve();
function listo_() { return (!CARGADO_ || VIEJO_) ? cargar_() : Promise.resolve(); }
function llamar(fn, args) {
  if (FUERA_[fn]) return listo_().then(function () { return FUERA_[fn].apply(null, args); });   // no tocan las tablas: no esperan a la cola
  if (!DATOS_[fn]) return Promise.reject(new Error('La web no sabe hacer «' + fn + '»'));
  var p = COLA_.then(function () {
    return listo_().then(function () {
      var r = DATOS_[fn].apply(null, args);
      return enviar_().then(function () { return r; });
    });
  });
  COLA_ = p.catch(function () {});
  return p;
}

return {
  iniciar: function (conf, cliente) { CONF.url = conf.url; CONF.key = conf.key; CONF.ayudante = conf.ayudante; SB = cliente; },
  llamar: llamar,
  viejo: function () { VIEJO_ = true; }
};
})();
