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
