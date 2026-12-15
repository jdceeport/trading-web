/* =====================================================================
 *  📈 Mi Trading · Nivel 2 — «el servidor dentro de la página»
 *
 *  Aquí corre en el navegador el MISMO código que la app de Apps Script (Código.gs: leer, guardar, borrar,
 *  importar de MT5…), pero las «pestañas» son copias en memoria de las tablas trading_* de Supabase.
 *  Al terminar cada operación se guarda en Supabase solo lo que ha cambiado.
 *  Lo que necesita a Google (Gemini, leer otras webs, traer imágenes) lo hace el Ayudante de Apps Script.
 *  Solo entra Juan Diego (lo decide Supabase con mt_soy_yo()).
 *  Este archivo lo genera build.js: no lo edites a mano.
 * ===================================================================== */
var SERVIDOR = (function () {

var CONF = { url: '', key: '', ayudante: '' };
var SB = null;                 // cliente de supabase-js (sesión y archivos)
var CONFIG_ = {};              // tabla trading_config (p. ej. gemini = si)

/* ---------------- Lo justo de Apps Script para que el código funcione aquí ---------------- */
var FMT_ = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
var Utilities = {
  formatDate: function (d, tz, fmt) {
    var p = {}; FMT_.formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
    return fmt.replace(/'T'/g, 'T').replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace('ss', p.second);
  },
  getUuid: function () { return (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function () { return Math.floor(Math.random() * 16).toString(16); }); },
  sleep: function () {}
};
var LockService = { getScriptLock: function () { return { waitLock: function () {}, tryLock: function () { return true; }, releaseLock: function () {}, hasLock: function () { return true; } }; } };
var PropertiesService = { getScriptProperties: function () { return {
  getProperty: function (k) { return k === 'GEMINI_KEY' ? (CONFIG_.gemini === 'si' ? 'si' : null) : null; }, setProperty: function () {}, deleteProperty: function () {} }; } };
var Session = { getScriptTimeZone: function () { return 'Europe/Madrid'; } };
var SpreadsheetApp = { getActive: function () { return LIBRO_; }, flush: function () {} };
var UrlFetchApp = { fetch: function () { throw new Error('En la web esto lo hace el Ayudante'); } };
var HtmlService = {}, DriveApp = {};

/* ---------------- Las «pestañas»: tablas de Supabase copiadas en memoria, con lo justo de una hoja de Google ---------------- */
var TABLA_ = { Operaciones: 'trading_operaciones', Dias: 'trading_dias', Cuentas: 'trading_cuentas', Movimientos: 'trading_movimientos',
  Sistemas: 'trading_sistemas', Robots: 'trading_robots', Pruebas: 'trading_pruebas', Traders: 'trading_traders', Cursos: 'trading_cursos',
  Conceptos: 'trading_conceptos', Ideas: 'trading_ideas', Notas: 'trading_notas', Episodios: 'trading_episodios', Secciones: 'trading_secciones',
  Fichas: 'trading_fichas', Apuntes: 'trading_apuntes', Temas: 'trading_temas', PromptsResumen: 'trading_prompts' };
var HOJAS_ = {};               // nombre → Hoja
var ORIG_ = {};                // nombre → { id: huella de la fila tal como está en Supabase }

// Como Google Sheets: un texto que es un número se guarda como número (salvo en las columnas de texto: fechas, horas, ticket…)
function celda_(n, col, x) {
  if (x === undefined || x === null) return '';
  if (typeof x === 'boolean') return x;
  if (typeof x === 'number') return isFinite(x) ? x : '';
  var s = String(x);
  var texto = (typeof COLS_TEXTO !== 'undefined' && COLS_TEXTO[n] && COLS_TEXTO[n].indexOf(col) >= 0) || col === 'id' || /_id$/.test(col);
  if (!texto && /^-?\d+(\.\d+)?$/.test(s.trim()) && s.trim().length < 16) return Number(s.trim());
  return s;
}
function Hoja(nombre, cab, filas) { this.n = nombre; this.v = [cab.slice()].concat(filas); }
Hoja.prototype.getName = function () { return this.n; };
Hoja.prototype.getLastRow = function () { return this.v.length; };
Hoja.prototype.getLastColumn = function () { return this.v[0].length; };
Hoja.prototype.getMaxRows = function () { return this.v.length + 1000; };
Hoja.prototype.appendRow = function (a) { var h = this; this.v.push(this.v[0].map(function (c, i) { return celda_(h.n, c, a[i]); })); return this; };
Hoja.prototype.deleteRow = function (r) { if (r >= 2) this.v.splice(r - 1, 1); return this; };
Hoja.prototype.setFrozenRows = function () { return this; };
Hoja.prototype.getRange = function (r, c, nr, nc) { return new Rango(this, r, c, nr || 1, nc || 1); };
function Rango(h, r, c, nr, nc) { this.h = h; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
Rango.prototype.getValues = function () {
  var out = [];
  for (var i = 0; i < this.nr; i++) { var f = this.h.v[this.r - 1 + i] || [], o = []; for (var j = 0; j < this.nc; j++) { var x = f[this.c - 1 + j]; o.push(x === undefined ? '' : x); } out.push(o); }
  return out;
};
Rango.prototype.getValue = function () { return this.getValues()[0][0]; };
Rango.prototype.setValues = function (vals) {
  var h = this.h, cab = h.v[0];
  for (var i = 0; i < vals.length; i++) {
    var ri = this.r - 1 + i;
    if (ri === 0) { vals[i].forEach(function (x, j) { cab[this.c - 1 + j] = x; }, this); continue; }   // la cabecera no se cambia en la web
    while (h.v.length <= ri) h.v.push(cab.map(function () { return ''; }));
    for (var j = 0; j < vals[i].length; j++) h.v[ri][this.c - 1 + j] = celda_(h.n, cab[this.c - 1 + j], vals[i][j]);
  }
  return this;
};
Rango.prototype.setValue = function (x) { return this.setValues([[x]]); };
Rango.prototype.setNumberFormat = function () { return this; };
Rango.prototype.setFontWeight = function () { return this; };
var LIBRO_ = {
  getSheetByName: function (n) { return HOJAS_[n] || null; },
  insertSheet: function () { throw new Error('En la web no se crean pestañas'); },
  getSheets: function () { return Object.keys(HOJAS_).map(function (k) { return HOJAS_[k]; }); },
  deleteSheet: function () {}
};

/* ===================== Código.gs de Mi Trading (tal cual, hasta la parte de Gemini) ===================== */

/**
 * 📈 MI TRADING — App de Juan Diego
 * Diario de operaciones · Estadísticas · Sistemas y métodos · Robots (EA) con backtests y walk-forward ·
 * Cuentas (real, demo y fondeo) · Traders y canales · Formación · Conceptos · Ideas · Secciones propias
 * Hoja de Google "Mi Trading" + Apps Script.
 *
 * Instalación: ejecuta "setup" una vez desde el editor.
 */

const ESQUEMA = {
  Operaciones: ['id','cuenta_id','ticket','fecha','hora','fecha_cierre','hora_cierre','activo','direccion','lotes','entrada','sl','tp','salida',
                'resultado','comision','swap','riesgo','r','estado','modo','sistema_id','robot_id','marco','setup','cumplio','emocion','errores','leccion',
                'notas','img_antes','img_despues','etiquetas','favorito','origen','creado'],
  Dias:        ['id','fecha','plan','animo','revision','nota','creado'],
  Cuentas:     ['id','nombre','broker','tipo','numero','plataforma','moneda','capital','riesgo','estado','prop_firm','fase','objetivo_pct','dd_diario_pct','dd_total_pct',
                'fecha_inicio','fecha_fin','url','notas','favorito','creado'],
  Movimientos: ['id','cuenta_id','fecha','tipo','importe','notas'],
  Sistemas:    ['id','nombre','tipo','estilo','marco','activos','estado','tema','descripcion','entrada','salida','gestion','checklist','url','favorito','notas','creado'],
  Robots:      ['id','nombre','version','sistema_id','simbolo','marco','estado','magic','cuenta_id','descripcion','parametros','archivo','url','favorito','notas','creado'],
  Pruebas:     ['id','robot_id','tipo','fecha','desde','hasta','simbolo','marco','modelado','deposito','beneficio','pf','dd_pct','operaciones','win_pct','sharpe','recovery',
                'parametros','conclusion','img','creado'],
  Traders:     ['id','nombre','tipo','url','estilo','mercados','estado','tema','valoracion','favorito','notas','creado'],
  Cursos:      ['id','nombre','plataforma','profesor','url','tema','estado','progreso','fecha_inicio','fecha_fin','precio','certificado','valoracion','favorito','notas','creado'],
  Conceptos:   ['id','titulo','categoria','tipo','contenido','url','etiquetas','favorito','creado'],
  Ideas:       ['id','titulo','descripcion','tema','estado','prioridad','favorito','creado'],
  Notas:       ['id','coleccion','padre_id','titulo','contenido','url','ref','fecha','favorito'],
  Episodios:   ['id','coleccion','padre_id','titulo','numero','fecha','url','duracion','invitado','estado','valoracion','favorito','creado','tema','descripcion','miniatura'],
  Secciones:   ['id','nombre','icono','descripcion','orden'],
  Fichas:      ['id','seccion_id','titulo','tema','fuente','url','descripcion','etiquetas','favorito','creado'],
  Apuntes:     ['id','padre_tipo','padre_id','tipo','titulo','texto','ref','orden','fecha','por'],
  Temas:       ['id','ambito','nombre','orden'],
  PromptsResumen: ['id','nombre','version','texto','notas','fecha']
};

/* ---------- Web app ---------- */
function doGet() {
  asegurarHojas_();
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Mi Trading')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Ejecútalo UNA vez desde el editor: crea las pestañas, los temas y los prompts. */
function setup() {
  asegurarHojas_();
  Object.keys(COLS_TEXTO).forEach(n => formatoTexto_(hoja_(n), n));
  sembrar_();
  carpetaImg_();   // pide el permiso de Drive (imágenes y archivos de robots)
  return 'OK';
}

/* ---------- Lectura ---------- */
function getData() {
  asegurarHojas_();
  const o = {};
  Object.keys(ESQUEMA).forEach(n => o[n] = leer_(hoja_(n)));
  o.hoy = hoy_();
  o.tieneClave = !!PropertiesService.getScriptProperties().getProperty('GEMINI_KEY');
  return o;
}

function leer_(sh) {
  if (!sh) return [];
  const lr = sh.getLastRow(), lc = sh.getLastColumn();
  if (lr < 2) return [];
  const v = sh.getRange(1, 1, lr, lc).getValues();
  const h = v.shift();
  const tz = Session.getScriptTimeZone();
  return v.filter(r => r.some(x => x !== '')).map(r => {
    const o = {};
    h.forEach((k, i) => {
      if (!k) return;
      let x = r[i];
      if (x instanceof Date) x = /^(hora|hora_cierre)$/.test(k) ? Utilities.formatDate(x, tz, 'HH:mm') : Utilities.formatDate(x, tz, 'yyyy-MM-dd');
      o[k] = x;
    });
    return o;
  });
}

/* ---------- Escritura ---------- */
function guardar(n, obj) { return conLock_(() => guardar_(hoja_(n), obj, false)); }
function guardarLote(n, lista) { return conLock_(() => lista.map(o => guardar_(hoja_(n), o, false))); }
function borrar(n, id) {
  return conLock_(() => {
    const sh = hoja_(n);
    const f = buscarFila_(sh, id);
    if (f) sh.deleteRow(f);
    if (n === 'Traders') {
      leer_(hoja_('Episodios')).filter(e => String(e.padre_id) === String(id)).forEach(e => borrarDonde_('Apuntes', 'padre_id', e.id));
      borrarDonde_('Episodios', 'padre_id', id);
    }
    if (n === 'Robots') borrarDonde_('Pruebas', 'robot_id', id);
    if (n === 'Cuentas') borrarDonde_('Movimientos', 'cuenta_id', id);   // las operaciones se quedan (sin cuenta)
    if (n === 'Episodios' || n === 'Fichas') borrarDonde_('Apuntes', 'padre_id', id);
    if (n !== 'Notas' && n !== 'Apuntes') borrarDonde_('Notas', 'padre_id', id);
    return true;
  });
}

/** Importa operaciones del informe de MT5. No duplica: una operación con el mismo nº de posición en la misma cuenta se actualiza. */
function importarOperaciones(cuentaId, lista) {
  return conLock_(() => {
    const sh = hoja_('Operaciones');
    const existentes = {};
    leer_(sh).forEach(o => { if (o.ticket !== '' && o.ticket != null) existentes[String(o.cuenta_id) + '|' + String(o.ticket)] = o; });
    let nuevas = 0, actualizadas = 0;
    const filas = [];
    (lista || []).forEach(op => {
      const k = String(cuentaId) + '|' + String(op.ticket);
      const prev = existentes[k];
      if (prev) {
        // solo se actualizan los datos que vienen de MT5; tus notas, capturas y sistema se respetan
        const upd = { id: prev.id };
        ['fecha','hora','fecha_cierre','hora_cierre','activo','direccion','lotes','entrada','sl','tp','salida','resultado','comision','swap','estado'].forEach(c => { if (op[c] !== undefined && op[c] !== '') upd[c] = op[c]; });
        guardar_(sh, upd, false); actualizadas++;
      } else {
        filas.push(Object.assign({ cuenta_id: cuentaId, origen: 'mt5', modo: op.magic && Number(op.magic) ? 'Robot' : 'Manual', creado: hoy_() }, op));
        nuevas++;
      }
    });
    if (filas.length) anadir_('Operaciones', filas.map(f => { const o = Object.assign({}, f); delete o.magic; return o; }));
    return { nuevas: nuevas, actualizadas: actualizadas };
  });
}

/** Resúmenes por apartados (sustituye los mismos apartados si se pide). */
function importarApuntes(pt, pid, lista, reemplazar) {
  return conLock_(() => {
    if (reemplazar) {
      const tipos = {}; lista.forEach(a => tipos[a.tipo] = 1);
      const sh = hoja_('Apuntes'), lr = sh.getLastRow();
      if (lr > 1) {
        const hd = cabecera_(sh), v = sh.getRange(2, 1, lr - 1, hd.length).getValues();
        const ip = hd.indexOf('padre_id'), it = hd.indexOf('tipo');
        for (let i = v.length - 1; i >= 0; i--) if (String(v[i][ip]) === String(pid) && tipos[v[i][it]] && v[i][it] !== 'nota') sh.deleteRow(i + 2);
      }
    }
    const hoy = hoy_();
    anadir_('Apuntes', lista.map((a, i) => Object.assign({ padre_tipo: pt, padre_id: pid, orden: i + 1, fecha: hoy }, a)));
    return lista.length;
  });
}

/** Sube un archivo (robot .mq5/.ex5/.set, informe…) a la carpeta de la app y devuelve su enlace. */
function subirArchivo(nombre, mime, base64) {
  const f = carpetaImg_().createFile(Utilities.newBlob(Utilities.base64Decode(base64), mime || 'application/octet-stream', nombre || ('archivo-' + Date.now())));
  return f.getUrl();
}

function sembrarPrompts_() {
  if (leer_(hoja_('PromptsResumen')).length) return;
  const comun = (que, fuente, minutos) =>
    'REGLA DE ORO: si no tienes acceso al contenido completo, dilo. Nunca inventes citas textuales, ' + (minutos ? 'minutos, ' : '') + 'nombres ni recursos. Si no estás seguro de algo, escribe "(no verificado)".\n\n' +
    'Entrégame esto, en este orden:\n\n' +
    '1. FICHA RÁPIDA\n   - Quién habla, tema, a quién va dirigido y nivel.\n   - La idea central en una sola frase.\n   - Resumen de 3 líneas.\n\n' +
    '2. RESUMEN POR PARTES\n   - Tabla: ' + (minutos ? 'Minuto | ' : '') + 'Parte | Idea principal (2-3 frases y el ejemplo que use).\n\n' +
    '3. LAS ENSEÑANZAS CLAVE (de 5 a 10)\n   - Cada una con: qué dice, por qué importa y cómo aplicarla esta semana (acción concreta).\n\n' +
    '4. FRASES DESTACADAS\n   - Hasta 10 citas textuales' + (minutos ? ' con su minuto' : '') + '. Solo citas reales; si no tienes el contenido literal, dilo y marca las paráfrasis.\n\n' +
    '5. RECURSOS Y RECOMENDACIONES\n   - Tabla: Referencia | Tipo (libro, herramienta, web, canal, curso…) | En qué contexto lo menciona | ¿Merece la pena? (por qué).\n   - Solo lo que se menciona de verdad.\n\n' +
    '6. CONCEPTOS Y MODELOS MENTALES\n   - Términos, frameworks o métodos explicados en 1-2 líneas.\n\n' +
    '7. CRÍTICA HONESTA\n   - Puntos débiles, ideas discutibles, lo que falta o lo que otros expertos contradicen.\n\n' +
    '8. PLAN DE ACCIÓN DE 7 DÍAS\n   - Un hábito o ejercicio por día basado en ' + que + '.\n\n' +
    '9. MAPA MENTAL\n   - En Markdown: # título, ## ramas principales, ### subramas, - hojas. En un bloque de código para pegar en XMind.\n\n' +
    '10. AUTOEVALUACIÓN\n    - 5 preguntas para comprobar que lo he entendido (respuestas al final).\n\n' +
    '11. FLASHCARDS\n    - 15 tarjetas con los conceptos y enseñanzas clave.\n    - Formato: "Pregunta;Respuesta", una por línea, listo para importar en Anki o Quizlet.\n\n' +
    '12. GUION DE CÓMIC-RESUMEN\n    - 6 viñetas: escena, personaje, texto del bocadillo (máx. 12 palabras) y enseñanza de cada una.\n    - La viñeta 1 presenta el problema y la 6 cierra con la lección principal.\n    - Debajo, el prompt listo para generar la imagen del cómic.\n\n' +
    '13. HISTORIAS Y EJEMPLOS\n    - Anécdotas, casos reales u operaciones que se cuentan. De cada uno: título, la historia en 3-5 líneas y su enseñanza.\n\n' +
    '14. REGLAS OPERATIVAS\n    - Si se explica un sistema, setup o robot: mercado y activos, marco temporal, condiciones de entrada, stop loss, objetivo, gestión de la posición, gestión del riesgo y filtros (horario, noticias…), escrito como checklist "- [ ] …" listo para operar.\n    - Si no se explica ningún sistema concreto, escribe solo: "No se explica un sistema concreto."\n\n' +
    'FORMATO (para importarlo en Conocimientos):\n' +
    '- Cada apartado con su título numerado tal cual: "## 1. 📇 Ficha rápida", "## 2. 🧭 Resumen por partes", "## 3. 💡 Enseñanzas", "## 4. 💬 Frases destacadas", "## 5. 📚 Recursos y recomendaciones", "## 6. 🧩 Conceptos y modelos mentales", "## 7. ⚖️ Crítica honesta", "## 8. 📅 Plan de acción", "## 9. 🗺️ Mapa mental", "## 10. ❓ Autoevaluación", "## 11. 🃏 Flashcards", "## 12. 🎨 Cómic-resumen", "## 13. 📖 Historias y ejemplos", "## 14. ⚙️ Reglas operativas".\n' +
    '- En la ficha rápida, una línea que empiece por "Idea central en una frase:".\n' +
    '- Usa tablas Markdown para: resumen por partes, enseñanzas (# | Enseñanza | Por qué importa | Acción concreta), recursos y plan de 7 días (Día | Ejercicio).\n' +
    '- Conceptos en lista con el formato "- **Concepto:** explicación".\n' +
    '- Dentro de cada apartado no uses títulos "##" (usa "###" si lo necesitas).\n\n' +
    'Tono: claro, directo, en español de España, sin relleno ni frases motivacionales vacías.';
  const hoy = hoy_();
  anadir_('PromptsResumen', [
    { nombre: 'Resumen de vídeo', version: 1, fecha: hoy, notas: 'Adaptado a trading (14 apartados, con reglas operativas)',
      texto: 'Actúa como un trader profesional con experiencia en trading manual y algorítmico, y como editor de resúmenes. Tu objetivo es que yo entienda y APLIQUE las ideas de este vídeo sin tener que verlo entero.\n\nVÍDEO: [título]\nCANAL: [canal]\nENLACE: [enlace]\nDURACIÓN: [duración]\nFUENTE: [te pego la transcripción / mira el vídeo del enlace]\n\n' + comun('el vídeo', 1, true) },
    { nombre: 'Resumen de podcast', version: 1, fecha: hoy, notas: 'Adaptado a trading (14 apartados, con reglas operativas)',
      texto: 'Actúa como un trader profesional con experiencia en trading manual y algorítmico, y como editor de resúmenes. Tu objetivo es que yo entienda y APLIQUE las ideas de este episodio sin tener que escucharlo entero.\n\nEPISODIO: [título]\nPODCAST: [canal]\nINVITADO: [invitado]\nENLACE: [enlace]\nDURACIÓN: [duración]\nFUENTE: [te pego la transcripción / usa la descripción del episodio]\n\n' + comun('el episodio', 1, true) },
    { nombre: 'Resumen de contenido', version: 1, fecha: hoy, notas: 'Para cursos, artículos, webinars y fichas de tus secciones',
      texto: 'Actúa como un trader profesional con experiencia en trading manual y algorítmico, y como editor de resúmenes. Tu objetivo es que yo entienda y APLIQUE las ideas de este contenido.\n\nCONTENIDO: [título]\nFUENTE: [fuente]\nENLACE: [enlace]\n(te pego el texto / usa el enlace / usa tu conocimiento)\n\n' + comun('el contenido', 1, false) }
  ]);
}

function sembrar_() {
  sembrarPrompts_();
  const T = leer_(hoja_('Temas'));
  const add = (ambito, lista) => {
    if (T.some(t => t.ambito === ambito)) return;
    anadir_('Temas', lista.map((n, i) => ({ ambito: ambito, nombre: n, orden: i + 1 })));
  };
  add('general', ['Price action', 'Estructura de mercado (SMC / ICT)', 'Indicadores', 'Scalping', 'Intradía', 'Swing', 'Trading algorítmico', 'Gestión del riesgo', 'Psicología', 'Macro y noticias']);
  add('conceptos', ['Velas y patrones', 'Indicadores', 'Estructura de mercado', 'Gestión monetaria', 'Psicología', 'Órdenes y ejecución', 'MQL5 / programación', 'Backtesting y estadística', 'Brokers y costes', 'Fondeo (prop firms)']);
  add('activos', ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD', 'US30', 'NAS100', 'US500', 'GER40', 'BTCUSD']);
}
/* ---------- Internos ---------- */
function ss_() { return SpreadsheetApp.getActive(); }
function hoja_(n) { return ss_().getSheetByName(n); }
function hoy_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'); }
function nuevoId_() { return 'x' + Utilities.getUuid().replace(/-/g, '').slice(0, 9); }
function limpiar_(v) { return (v === undefined || v === null) ? '' : v; }
function cabecera_(sh) { return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; }

function conLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function buscarFila_(sh, id) {
  const lr = sh.getLastRow();
  if (lr < 2) return 0;
  const ids = sh.getRange(2, 1, lr - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return 0;
}

function guardar_(sh, obj, idNumerico) {
  const h = cabecera_(sh);
  if (!obj.id) {
    if (idNumerico) {
      const lr = sh.getLastRow();
      const ids = lr > 1 ? sh.getRange(2, 1, lr - 1, 1).getValues().map(r => Number(r[0]) || 0) : [0];
      obj.id = Math.max.apply(null, ids.concat([0])) + 1;
    } else obj.id = nuevoId_();
  }
  const fila = buscarFila_(sh, obj.id);
  if (fila) {
    const actual = sh.getRange(fila, 1, 1, h.length).getValues()[0];
    const row = h.map((k, i) => obj.hasOwnProperty(k) ? limpiar_(obj[k]) : actual[i]);
    sh.getRange(fila, 1, 1, h.length).setValues([row]);
  } else {
    sh.appendRow(h.map(k => obj.hasOwnProperty(k) ? limpiar_(obj[k]) : ''));
  }
  return obj;
}

function borrarDonde_(n, campo, valor) {
  const sh = hoja_(n);
  const lr = sh.getLastRow();
  if (lr < 2) return;
  const c = cabecera_(sh).indexOf(campo) + 1;
  const vals = sh.getRange(2, c, lr - 1, 1).getValues();
  for (let i = vals.length - 1; i >= 0; i--) if (String(vals[i][0]) === String(valor)) sh.deleteRow(i + 2);
}

function anadir_(n, objs) {
  if (!objs.length) return;
  const sh = hoja_(n), h = cabecera_(sh);
  const rows = objs.map(o => { if (!o.id) o.id = nuevoId_(); return h.map(k => limpiar_(o[k])); });
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, h.length).setValues(rows);
}

/* Fechas, horas y nº de ticket como texto, para que Sheets no los convierta (y no se descuadren las horas) */
const COLS_TEXTO = { Operaciones: ['ticket','fecha','hora','fecha_cierre','hora_cierre','activo','marco'], Dias: ['fecha'], Movimientos: ['fecha'], Pruebas: ['fecha','desde','hasta'],
  Cuentas: ['numero','fecha_inicio','fecha_fin'], Robots: ['version','magic'] };
function formatoTexto_(sh, n) {
  const cab = cabecera_(sh);
  (COLS_TEXTO[n] || []).forEach(c => { const i = cab.indexOf(c); if (i >= 0) sh.getRange(1, i + 1, sh.getMaxRows(), 1).setNumberFormat('@'); });
}
function asegurarHojas_() {
  const ss = ss_();
  Object.keys(ESQUEMA).forEach(n => {
    let sh = ss.getSheetByName(n);
    if (!sh) {
      sh = ss.insertSheet(n);
      sh.getRange(1, 1, 1, ESQUEMA[n].length).setValues([ESQUEMA[n]]).setFontWeight('bold');
      sh.setFrozenRows(1);
      formatoTexto_(sh, n);
    } else {
      const head = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0];
      ESQUEMA[n].forEach(c => { if (head.indexOf(c) < 0) sh.getRange(1, sh.getLastColumn() + 1).setValue(c).setFontWeight('bold'); });
    }
  });
  ['Hoja 1', 'Sheet1', 'Hoja1'].forEach(nm => {
    const h = ss.getSheetByName(nm);
    if (h && h.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(h);
  });
}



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
