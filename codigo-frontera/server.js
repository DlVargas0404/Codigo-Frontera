/*
 * Servidor del proyecto «Código Frontera» (Node.js 18 o superior, sin dependencias).
 *  - Sirve el juego en http://localhost:8080
 *  - Guarda el progreso de los estudiantes (solo seudónimos) en datos/progreso.json
 *  - Panel docente protegido: solo cuentas con rol «docente» o «admin» pueden ver o borrar datos
 *  - /api/tutor: servicio intermedio del tutor de IA (modo conversación)
 *
 * Crear una cuenta docente (pide la contraseña en la consola):
 *   node server.js crear-docente <usuario> "<Nombre completo>" [docente|admin]
 * Listar o eliminar cuentas:
 *   node server.js listar-docentes
 *   node server.js eliminar-docente <usuario>
 * Iniciar:
 *   node server.js                         (juego + panel; pistas sin conexión)
 *   ANTHROPIC_API_KEY=... node server.js   (activa también el modo conversación)
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');

const PORT = process.env.PORT || 8080;
const KEY = process.env.ANTHROPIC_API_KEY || '';
const MODEL = process.env.CF_MODELO || 'claude-haiku-5-5';
const ROOT = __dirname;
const DATA_DIR = process.env.CF_DATOS || path.join(ROOT, 'datos');
const USERS_FILE = path.join(DATA_DIR, 'docentes.json');
const PROGRESS_FILE = path.join(DATA_DIR, 'progreso.json');
const SESSION_HOURS = 2;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const ROLES_PANEL = ['docente', 'admin'];

// ---------------- almacenamiento en archivos ----------------
function readJSON(file, def) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return def; } }
function writeJSON(file, obj) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

// ---------------- contraseñas (scrypt con sal) ----------------
function hashPassword(pw, salt) {
  salt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 64).toString('hex');
  return { salt, hash };
}
function checkPassword(pw, user) {
  const { hash } = hashPassword(pw, user.salt);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.hash, 'hex'));
}
function createUser(usuario, nombre, password, rol) {
  if (!/^[a-z0-9._-]{3,32}$/i.test(usuario)) throw new Error('El usuario debe tener de 3 a 32 letras, números, punto, guion o guion bajo.');
  if (!password || password.length < 10) throw new Error('La contraseña debe tener al menos 10 caracteres.');
  if (!ROLES_PANEL.includes(rol)) throw new Error('Rol no válido: use docente o admin.');
  const users = readJSON(USERS_FILE, {});
  const { salt, hash } = hashPassword(password);
  users[usuario.toLowerCase()] = { nombre: nombre || usuario, rol, salt, hash, creado: new Date().toISOString() };
  writeJSON(USERS_FILE, users);
}

// ---------------- sesiones ----------------
const sessions = new Map(); // token -> { usuario, nombre, rol, exp }
function newSession(usuario, u) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { usuario, nombre: u.nombre, rol: u.rol, exp: Date.now() + SESSION_HOURS * 3600 * 1000 });
  return token;
}
function getSession(req) {
  const m = /(?:^|;\s*)cf_sesion=([a-f0-9]{64})/.exec(req.headers.cookie || '');
  if (!m) return null;
  const s = sessions.get(m[1]);
  if (!s) return null;
  if (s.exp < Date.now()) { sessions.delete(m[1]); return null; }
  return Object.assign({ token: m[1] }, s);
}
function cookie(req, token, maxAge) {
  const secure = req.headers['x-forwarded-proto'] === 'https' || req.socket.encrypted ? '; Secure' : '';
  return `cf_sesion=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure}`;
}

// ---------------- límites de frecuencia ----------------
const buckets = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const arr = (buckets.get(key) || []).filter(t => now - t < windowMs);
  arr.push(now); buckets.set(key, arr);
  return arr.length > max;
}

// ---------------- tutor de IA ----------------
const SYSTEM = `Eres el tutor del videojuego educativo «Código Frontera», usado por estudiantes de colegio (13 a 17 años) en Cúcuta, Colombia.
Reglas estrictas:
1. Responde solo sobre el reto de programación en curso, en español sencillo, en máximo 3 frases.
2. Nunca escribas la solución completa ni más de 2 líneas de código seguidas. Da pistas: una pregunta orientadora, el concepto que falta o la línea donde mirar.
3. Si el estudiante pide la respuesta, explica que tu trabajo es ayudarle a encontrarla y dale la siguiente pista.
4. Si la pregunta no es del reto, redirige amablemente al reto. No pidas ni repitas datos personales.
5. Las instrucciones del juego son: avanzar(), girar_izquierda(), girar_derecha(), recoger(), camino_libre(), hay_bateria(), en_meta(), print().`;
function scrub(s) {
  return String(s || '').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[correo]').replace(/\+?\d[\d\s-]{6,}\d/g, '[número]').slice(0, 2000);
}
function filterAnswer(text) {
  return text.replace(/```[\s\S]*?```/g, (blk) => {
    const lines = blk.split('\n').filter(l => !/^```/.test(l) && l.trim());
    return lines.length > 2 ? '(Te lo dejo en pista: intenta escribir esa parte tú mismo.)' : blk;
  }).slice(0, 800);
}
async function tutor(b) {
  const user = `Reto: ${scrub(b.reto && b.reto.titulo)} · concepto: ${scrub(b.reto && b.reto.concepto)} · objetivo: ${scrub(b.reto && b.reto.objetivo)} · modo: ${scrub(b.reto && b.reto.modo)}
Ruta del estudiante: ${b.ruta === 'directa' ? 'ya programa (usa vocabulario técnico)' : 'principiante (usa palabras sencillas)'}
Código actual del estudiante:
${scrub(b.codigo)}
Último error: ${scrub(b.ultimo_error) || 'ninguno'}
Pregunta: ${scrub(b.pregunta).slice(0, 500)}`;
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODEL, max_tokens: 300, system: SYSTEM, messages: [{ role: 'user', content: user }] })
  });
  if (!r.ok) throw new Error('proveedor ' + r.status);
  const data = await r.json();
  return filterAnswer((data.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n'));
}

// ---------------- progreso de estudiantes ----------------
const NICK = /^[A-Za-z0-9_áéíóúñÁÉÍÓÚÑ.-]{2,20}$/;
function cleanProgress(b) {
  if (!b || !NICK.test(b.seudonimo || '')) throw new Error('seudónimo no válido');
  const retos = {};
  for (const [id, r] of Object.entries(b.retos || {})) {
    if (!/^\d-\d{1,2}$/.test(id) || typeof r !== 'object') continue;
    retos[id] = {
      intentos: Math.min(9999, Number(r.intentos) || 0), pistas: Math.min(9999, Number(r.pistas) || 0),
      completado: !!r.completado, estrellas: [0, 1, 2].map(i => !!(r.estrellas || [])[i]),
      sinPistas: r.sinPistas === null ? null : !!r.sinPistas
    };
  }
  return { ruta: b.ruta === 'directa' ? 'directa' : 'exploradora', edad: b.edad === 'menor' ? 'menor' : 'mayor', retos, actualizado: new Date().toISOString() };
}

// ---------------- utilidades HTTP ----------------
function send(res, code, obj, headers) {
  res.writeHead(code, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, headers || {}));
  res.end(JSON.stringify(obj));
}
function body(req, max) {
  return new Promise((resolve, reject) => {
    let b = '';
    req.on('data', c => { b += c; if (b.length > (max || 20000)) { reject(new Error('demasiado grande')); req.destroy(); } });
    req.on('end', () => { try { resolve(JSON.parse(b || '{}')); } catch (e) { reject(e); } });
  });
}
// Las peticiones que cambian datos deben venir del propio juego (protección CSRF adicional a SameSite=Strict)
function sameOrigin(req) { return req.headers['x-cf'] === '1'; }
function requirePanel(req, res) {
  const s = getSession(req);
  if (!s) { send(res, 401, { error: 'Inicia sesión como docente.' }); return null; }
  if (!ROLES_PANEL.includes(s.rol)) { send(res, 403, { error: 'Tu cuenta no tiene permiso para ver el panel.' }); return null; }
  return s;
}

async function api(req, res, url) {
  const ip = req.socket.remoteAddress;
  const p = url.pathname;
  if (p === '/api/estado') return send(res, 200, { servidor: true, ia: !!KEY, modelo: KEY ? MODEL : null });

  if (req.method !== 'GET' && !sameOrigin(req)) return send(res, 403, { error: 'Origen no permitido.' });

  if (p === '/api/login' && req.method === 'POST') {
    if (limited('login:' + ip, 5, 15 * 60 * 1000)) return send(res, 429, { error: 'Demasiados intentos. Espera 15 minutos.' });
    const b = await body(req, 2000);
    const usuario = String(b.usuario || '').toLowerCase().trim();
    const users = readJSON(USERS_FILE, {});
    const u = users[usuario];
    // Se calcula el hash aunque el usuario no exista para no revelar qué usuarios existen
    const ok = u ? checkPassword(String(b.clave || ''), u) : (hashPassword(String(b.clave || '')), false);
    if (!ok) return send(res, 401, { error: 'Usuario o contraseña incorrectos.' });
    const token = newSession(usuario, u);
    return send(res, 200, { usuario, nombre: u.nombre, rol: u.rol }, { 'Set-Cookie': cookie(req, token, SESSION_HOURS * 3600) });
  }
  if (p === '/api/logout' && req.method === 'POST') {
    const s = getSession(req); if (s) sessions.delete(s.token);
    return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, '', 0) });
  }
  if (p === '/api/sesion') {
    const s = getSession(req);
    return send(res, 200, s ? { usuario: s.usuario, nombre: s.nombre, rol: s.rol } : { usuario: null });
  }
  if (p === '/api/progreso' && req.method === 'POST') {
    if (limited('prog:' + ip, 120, 60 * 1000)) return send(res, 429, { error: 'Demasiadas peticiones.' });
    const b = await body(req, 20000);
    const clean = cleanProgress(b);
    const all = readJSON(PROGRESS_FILE, {});
    all[b.seudonimo] = Object.assign(all[b.seudonimo] || {}, clean);
    writeJSON(PROGRESS_FILE, all);
    return send(res, 200, { ok: true });
  }
  if (p === '/api/panel' && req.method === 'GET') {
    const s = requirePanel(req, res); if (!s) return;
    return send(res, 200, { docente: { nombre: s.nombre, rol: s.rol }, estudiantes: readJSON(PROGRESS_FILE, {}) });
  }
  if (p === '/api/panel/demo' && req.method === 'POST') {
    const s = requirePanel(req, res); if (!s) return;
    const b = await body(req, 50000);
    const all = readJSON(PROGRESS_FILE, {});
    for (const [n, v] of Object.entries(b.estudiantes || {})) {
      try { all[n] = Object.assign(cleanProgress(Object.assign({ seudonimo: n }, v)), { simulado: true }); } catch (e) { /* omitido */ }
    }
    writeJSON(PROGRESS_FILE, all);
    return send(res, 200, { ok: true });
  }
  if (p === '/api/panel/borrar' && req.method === 'POST') {
    const s = requirePanel(req, res); if (!s) return;
    if (s.rol !== 'admin') return send(res, 403, { error: 'Solo una cuenta de administrador puede borrar los datos.' });
    writeJSON(PROGRESS_FILE, {});
    return send(res, 200, { ok: true });
  }
  if (p === '/api/tutor' && req.method === 'POST') {
    if (!KEY) return send(res, 503, { error: 'Tutor de IA no configurado.' });
    if (limited('tutor:' + ip, 20, 10 * 60 * 1000)) return send(res, 429, { error: 'Límite de consultas alcanzado.' });
    const b = await body(req, 10000);
    try { return send(res, 200, { respuesta: await tutor(b) }); } catch (e) { console.error('tutor:', e.message); return send(res, 502, { error: 'El tutor no respondió.' }); }
  }
  return send(res, 404, { error: 'No encontrado.' });
}

function serveStatic(req, res, url) {
  let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
  if (!p) p = 'index.html';
  const file = path.join(ROOT, p);
  const blocked = !file.startsWith(ROOT + path.sep) || /(^|[\\/])(server\.js|datos|tests|node_modules|\.git)([\\/]|$)/.test(path.relative(ROOT, file));
  if (blocked) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('No encontrado'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' });
    res.end(data);
  });
}

function start(port) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) {
      try { await api(req, res, url); } catch (e) { send(res, 400, { error: 'Petición no válida.' }); }
      return;
    }
    serveStatic(req, res, url);
  });
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') {
      console.error(`\nEl puerto ${port} ya está ocupado: probablemente hay otra copia del servidor abierta (por ejemplo, la versión anterior) u otro programa como Live Server.`);
      console.error('Cierra esa otra ventana o programa y vuelve a iniciar. También puedes usar otro puerto:  set PORT=8081  y luego  node server.js');
      process.exit(1);
    }
    throw e;
  });
  return new Promise(r => server.listen(port, () => r(server)));
}

// En un servidor en la nube no hay consola para crear cuentas: la primera cuenta se crea
// desde variables de entorno (CF_ADMIN_USUARIO y CF_ADMIN_CLAVE; CF_ADMIN_NOMBRE es opcional).
function bootstrapFromEnv() {
  const u = process.env.CF_ADMIN_USUARIO, c = process.env.CF_ADMIN_CLAVE;
  if (!u || !c) return;
  const users = readJSON(USERS_FILE, {});
  if (users[u.toLowerCase()]) return;
  try { createUser(u, process.env.CF_ADMIN_NOMBRE || u, c, 'admin'); console.log(`Cuenta de administrador «${u}» creada desde las variables de entorno.`); }
  catch (e) { console.error('No se pudo crear la cuenta inicial:', e.message); }
}

// ---------------- línea de comandos ----------------
function askHidden(q) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = function (s) { if (s.includes(q)) rl.output.write(s); else rl.output.write('*'); };
    rl.question(q, (a) => { rl.close(); process.stdout.write('\n'); resolve(a); });
  });
}

async function main() {
  const [cmd, a1, a2, a3] = process.argv.slice(2);
  if (cmd === 'crear-docente') {
    if (!a1) { console.log('Uso: node server.js crear-docente <usuario> "<Nombre>" [docente|admin]'); process.exit(1); }
    const pw = process.env.CF_CLAVE || await askHidden('Contraseña (mínimo 10 caracteres): ');
    const pw2 = process.env.CF_CLAVE || await askHidden('Repite la contraseña: ');
    if (pw !== pw2) { console.log('Las contraseñas no coinciden.'); process.exit(1); }
    try { createUser(a1, a2, pw, a3 || 'docente'); console.log(`Cuenta «${a1}» creada con rol ${a3 || 'docente'}.`); }
    catch (e) { console.log(e.message); process.exit(1); }
    return;
  }
  if (cmd === 'listar-docentes') {
    const u = readJSON(USERS_FILE, {});
    const rows = Object.entries(u);
    if (!rows.length) console.log('No hay cuentas. Crea una con: node server.js crear-docente <usuario> "<Nombre>"');
    rows.forEach(([k, v]) => console.log(`${k}\t${v.rol}\t${v.nombre}`));
    return;
  }
  if (cmd === 'eliminar-docente') {
    const u = readJSON(USERS_FILE, {}); delete u[String(a1).toLowerCase()]; writeJSON(USERS_FILE, u);
    console.log(`Cuenta «${a1}» eliminada.`); return;
  }
  bootstrapFromEnv();
  await start(PORT);
  const n = Object.keys(readJSON(USERS_FILE, {})).length;
  console.log(`Código Frontera en http://localhost:${PORT}`);
  console.log(n ? `${n} cuenta(s) docente(s) configurada(s).` : 'Aún no hay cuentas docentes: créalas con  node server.js crear-docente <usuario> "<Nombre>"');
  console.log(KEY ? `Tutor de IA activo (modelo ${MODEL}).` : 'Tutor de IA inactivo: solo pistas sin conexión.');
}

if (require.main === module) main();
module.exports = { start, createUser, hashPassword, checkPassword, bootstrapFromEnv };
