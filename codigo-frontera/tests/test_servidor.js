// Pruebas del control de acceso al panel docente. Uso: node tests/test_servidor.js
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.CF_DATOS = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-datos-'));
const { start, createUser } = require('../server.js');

let fail = 0;
function check(name, cond, extra) { if (!cond) fail++; console.log((cond ? 'ok   ' : 'FALLA') + ' ' + name + (cond ? '' : '  → ' + (extra || ''))); }

(async () => {
  const server = await start(0);
  const base = `http://localhost:${server.address().port}`;
  const req = async (p, o = {}) => {
    const r = await fetch(base + p, { method: o.method || 'GET', headers: Object.assign({ 'Content-Type': 'application/json' }, o.cf === false ? {} : { 'X-CF': '1' }, o.cookie ? { Cookie: o.cookie } : {}), body: o.body ? JSON.stringify(o.body) : undefined });
    let j = {}; try { j = await r.json(); } catch (e) { /* no json */ }
    return { status: r.status, json: j, raw: r.headers.get('set-cookie') || '', cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
  };
  createUser('profe.tec', 'Docente de Tecnología', 'clave-segura-123', 'docente');
  createUser('admin', 'Administrador', 'clave-admin-456', 'admin');

  check('Panel sin sesión → 401', (await req('/api/panel')).status === 401);
  check('Contraseña corta rechazada al crear cuenta', (() => { try { createUser('x1x', 'X', 'corta', 'docente'); return false; } catch (e) { return true; } })());
  check('Login con contraseña incorrecta → 401', (await req('/api/login', { method: 'POST', body: { usuario: 'profe.tec', clave: 'mala-clave-000' } })).status === 401);
  check('Login de usuario inexistente → 401 con el mismo mensaje', (await req('/api/login', { method: 'POST', body: { usuario: 'nadie', clave: 'x' } })).json.error === 'Usuario o contraseña incorrectos.');
  check('Petición POST sin cabecera del juego → 403', (await req('/api/login', { method: 'POST', cf: false, body: { usuario: 'profe.tec', clave: 'clave-segura-123' } })).status === 403);

  const lg = await req('/api/login', { method: 'POST', body: { usuario: 'profe.tec', clave: 'clave-segura-123' } });
  check('Login docente correcto → 200 y cookie de sesión', lg.status === 200 && /^cf_sesion=[a-f0-9]{64}$/.test(lg.cookie), JSON.stringify(lg));
  check('Cookie HttpOnly y SameSite=Strict', /HttpOnly/.test(lg.raw) && /SameSite=Strict/.test(lg.raw), lg.raw);

  await req('/api/progreso', { method: 'POST', body: { seudonimo: 'halcon_7', ruta: 'directa', edad: 'mayor', retos: { '1-1': { intentos: 2, pistas: 1, completado: true, estrellas: [true, true, false], sinPistas: false } } } });
  check('Seudónimo con caracteres no válidos → 400', (await req('/api/progreso', { method: 'POST', body: { seudonimo: '<script>', retos: {} } })).status === 400);
  const pn = await req('/api/panel', { cookie: lg.cookie });
  check('Panel con sesión docente → 200 y datos del estudiante', pn.status === 200 && pn.json.estudiantes.halcon_7 && pn.json.estudiantes.halcon_7.retos['1-1'].completado === true, JSON.stringify(pn));
  check('Docente no puede borrar datos → 403', (await req('/api/panel/borrar', { method: 'POST', cookie: lg.cookie })).status === 403);
  check('Cookie inventada → 401', (await req('/api/panel', { cookie: 'cf_sesion=' + 'a'.repeat(64) })).status === 401);

  await req('/api/logout', { method: 'POST', cookie: lg.cookie });
  check('Después de cerrar sesión la cookie ya no sirve → 401', (await req('/api/panel', { cookie: lg.cookie })).status === 401);

  // límite de intentos: van 3 intentos de login desde esta IP (los rechazados por origen no cuentan)
  const ad = await req('/api/login', { method: 'POST', body: { usuario: 'admin', clave: 'clave-admin-456' } });
  check('Administrador sí puede borrar datos → 200', (await req('/api/panel/borrar', { method: 'POST', cookie: ad.cookie })).status === 200);
  await req('/api/login', { method: 'POST', body: { usuario: 'admin', clave: 'mala-clave-000' } }); // 5.º intento
  const blocked = await req('/api/login', { method: 'POST', body: { usuario: 'admin', clave: 'clave-admin-456' } });
  check('Sexto intento de login en 15 min → 429 aunque la clave sea correcta', blocked.status === 429, JSON.stringify(blocked.json));

  check('Archivo de datos no se sirve por la web → 403', (await fetch(base + '/datos/docentes.json')).status === 403);
  check('server.js no se sirve por la web → 403', (await fetch(base + '/server.js')).status === 403);
  const users = JSON.parse(fs.readFileSync(path.join(process.env.CF_DATOS, 'docentes.json'), 'utf8'));
  check('Contraseñas guardadas como hash con sal, no en texto plano', !JSON.stringify(users).includes('clave-segura-123') && users['profe.tec'].hash.length === 128);

  server.close();
  console.log(fail ? `\n${fail} prueba(s) fallaron` : '\nTodas las pruebas del servidor pasaron');
  process.exit(fail ? 1 : 0);
})();
