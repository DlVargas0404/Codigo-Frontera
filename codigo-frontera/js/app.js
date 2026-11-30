/* Lógica principal: pantallas, progreso, ejecución, tutor y panel docente. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const LEVELS = window.CF_LEVELS;
  const KEY = 'cf_datos_v1';

  // ---------------- almacenamiento (bitácora con seudónimos) ----------------
  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || { estudiantes: {}, actual: null }; } catch (e) { return { estudiantes: {}, actual: null }; } }
  let save = function () { try { localStorage.setItem(KEY, JSON.stringify(DB)); } catch (e) { /* sin almacenamiento: el juego sigue */ } };
  let DB = load();
  const me = () => DB.estudiantes[DB.actual];
  function rec(id) {
    const s = me(); s.retos[id] = s.retos[id] || { intentos: 0, pistas: 0, completado: false, estrellas: [false, false, false], sinPistas: null, ms: 0 };
    return s.retos[id];
  }

  // ---------------- pantallas ----------------
  const screens = ['scrHome', 'scrPlace', 'scrMap', 'scrPlay', 'scrPanel'];
  function show(id) {
    screens.forEach(s => $(s).classList.toggle('hidden', s !== id));
    if (renderer) renderer.stop();
    $('toast').classList.add('hidden');
    if (id === 'scrMap') renderMap();
    if (id === 'scrPanel') renderPanel();
    window.scrollTo(0, 0);
    updateWho();
  }
  function updateWho() {
    const s = me();
    $('who').textContent = s ? (s.ruta ? `${DB.actual} · ruta ${s.ruta}` : DB.actual) : '';
  }
  function toast(t, ms) { const el = $('toast'); el.innerHTML = t; el.classList.remove('hidden'); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.add('hidden'), ms || 3200); }

  $('goHome').onclick = () => show('scrHome');
  $('navMap').onclick = () => { if (me()) show('scrMap'); else toast('Primero escribe tu seudónimo en el inicio.'); };
  $('navPanel').onclick = () => show('scrPanel');

  // ---------------- inicio ----------------
  $('startForm').onsubmit = (e) => {
    e.preventDefault();
    const nick = $('inNick').value.trim().replace(/\s+/g, '_');
    if (!nick) return;
    DB.actual = nick;
    if (!DB.estudiantes[nick]) DB.estudiantes[nick] = { ruta: null, edad: $('inAge').value, retos: {}, creado: Date.now() };
    DB.estudiantes[nick].edad = $('inAge').value;
    save();
    if (DB.estudiantes[nick].ruta) show('scrMap'); else show('scrPlace');
  };
  if (DB.actual && DB.estudiantes[DB.actual]) $('inNick').value = DB.actual;

  // ---------------- prueba de ubicación ----------------
  $('placeForm').onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const score = ['q1', 'q2', 'q3'].reduce((a, q) => a + Number(f.get(q)), 0);
    const ruta = score >= 2 ? 'directa' : 'exploradora';
    me().ruta = ruta; me().ubicacion = score; save();
    const r = $('placeResult');
    r.classList.remove('hidden');
    r.innerHTML = ruta === 'directa'
      ? `<div class="route"><b>Ruta directa · código escrito</b><p class="muted">Acertaste ${score} de 3. Empiezas en el nivel 1, escribiendo Python. Puedes volver a los bloques cuando quieras.</p></div>`
      : `<div class="route"><b>Ruta exploradora · bloques</b><p class="muted">Acertaste ${score} de 3. Empiezas con bloques; cada bloque muestra su equivalente en Python para que pases al código cuando estés listo.</p></div>`;
    r.innerHTML += '<button class="primary" id="goMap">Ir a los retos →</button>';
    $('goMap').onclick = () => show('scrMap');
    e.target.classList.add('hidden');
  };

  // ---------------- mapa de retos ----------------
  function renderMap() {
    const s = me(); if (!s) return;
    $('routeLabel').textContent = s.ruta === 'directa' ? 'Ruta directa · empiezas en el nivel 1' : 'Ruta exploradora · empiezas en el nivel 0';
    const g = $('levelGrid'); g.innerHTML = '';
    const names = { 0: 'Nivel 0 · Pensamiento algorítmico con bloques', 1: 'Nivel 1 · Primeros pasos en código escrito' };
    const firstOpen = LEVELS.find(l => !(s.retos[l.id] && s.retos[l.id].completado) && (s.ruta !== 'directa' || l.nivel >= 1));
    [0, 1].forEach(n => {
      const row = document.createElement('div'); row.className = 'lvlrow';
      row.innerHTML = `<h3>${names[n]}</h3>`;
      const cards = document.createElement('div'); cards.className = 'lvlcards';
      LEVELS.filter(l => l.nivel === n).forEach(l => {
        const r = s.retos[l.id];
        const st = r ? r.estrellas : [false, false, false];
        const b = document.createElement('button');
        b.className = 'lvcard' + (firstOpen && firstOpen.id === l.id ? ' suggest' : '');
        b.innerHTML = `<span class="id">${l.id} · ${l.concepto}</span><b>${l.titulo}</b><span class="place">${l.lugar}</span>
          <span>${st.map(x => `<span class="star ${x ? 'on' : ''}">★</span>`).join('')} ${r && r.intentos ? `<span class="tag">${r.intentos} intento(s)</span>` : ''} ${firstOpen && firstOpen.id === l.id ? '<span class="tag">sugerido</span>' : ''}</span>`;
        b.onclick = () => openLevel(l);
        cards.appendChild(b);
      });
      row.appendChild(cards); g.appendChild(row);
    });
    const row = document.createElement('div'); row.className = 'lvlrow';
    row.innerHTML = '<h3>Próximos niveles (en desarrollo)</h3>';
    const cards = document.createElement('div'); cards.className = 'lvlcards';
    window.CF_LOCKED.forEach(l => {
      const b = document.createElement('div'); b.className = 'lvcard locked';
      b.innerHTML = `<span class="id">Nivel ${l.nivel} · 🔒</span><b>${l.titulo}</b><span class="place">${l.lugar}</span><span class="muted small">${l.texto}</span>`;
      cards.appendChild(b);
    });
    row.appendChild(cards); g.appendChild(row);
  }

  // ---------------- reto ----------------
  let renderer = null, editor = null, cur = null, mapIdx = 0, hintLevel = 0, running = false, startedAt = 0, lastError = null, iaOn = false;
  renderer = new CFRenderer($('cv'));
  window.addEventListener('resize', () => renderer.resize());
  editor = new CFBlocks.BlockEditor($('palette'), $('program'), onBlocksChange);
  CFTutor.available().then(v => { iaOn = v; });

  function onBlocksChange() {
    if (!cur || cur.modo !== 'bloques') return;
    const { code } = editor.python();
    $('pyPreview').textContent = code;
    const c = editor.count();
    $('edCount').textContent = `${c} bloque(s) · meta de eficiencia: ${cur.eficiencia.max}`;
    me().borradores = me().borradores || {}; me().borradores[cur.id] = editor.program; save();
  }

  function openLevel(l) {
    cur = l; mapIdx = 0; hintLevel = 0; lastError = null; startedAt = Date.now();
    show('scrPlay');
    $('lvMeta').textContent = `Reto ${l.id} · ${l.concepto} · ${l.lugar}`;
    $('lvTitle').textContent = l.titulo;
    $('lvStory').textContent = l.historia;
    $('lvGoal').textContent = l.objetivo + (l.maps.length > 1 ? ' Se prueba en ' + l.maps.length + ' mapas.' : '');
    renderStars();
    // pestañas de mapa
    const tabs = $('mapTabs'); tabs.innerHTML = '';
    if (l.maps.length > 1) l.maps.forEach((m, i) => { const b = document.createElement('button'); b.textContent = 'Mapa ' + (i + 1); b.onclick = () => selectMap(i); tabs.appendChild(b); });
    selectMap(0);
    // editor
    const isBlocks = l.modo === 'bloques';
    $('blockMode').classList.toggle('hidden', !isBlocks);
    $('codeMode').classList.toggle('hidden', isBlocks);
    $('edTitle').textContent = isBlocks ? 'Programa con bloques' : 'Programa en Python';
    const drafts = me().borradores || {};
    if (isBlocks) { editor.setAllowed(l.bloques); editor.load(drafts[l.id] || []); }
    else { $('codeArea').value = drafts[l.id] || l.starter || ''; updateGutter(); updateCodeCount(); }
    // tutor
    $('tutorFeed').innerHTML = '';
    const guided = me().edad === 'menor';
    $('tutorMode').textContent = guided ? 'modo guiado' : (iaOn ? 'modo conversación' : 'modo guiado · sin conexión');
    $('askForm').classList.toggle('hidden', guided || !iaOn);
    say(isBlocks
      ? 'Arma el programa con los bloques de arriba. Haz clic en un bloque para agregarlo o arrástralo. Para meter bloques dentro de «repetir», haz clic primero en su espacio.'
      : 'Escribe una instrucción por línea. Las líneas dentro de un for, while, if o def llevan 4 espacios de sangría (la tecla Tab los pone).', 'info');
    updateHintBtn();
    $('console').classList.add('hidden');
  }

  function selectMap(i) {
    mapIdx = i;
    [...$('mapTabs').children].forEach((b, k) => b.classList.toggle('on', k === i));
    renderer.setMap(cur.maps[i]);
  }

  function renderStars(st) {
    const r = me().retos[cur.id];
    st = st || (r ? r.estrellas : [false, false, false]);
    const items = [['Llegar a la meta', st[0]], [cur.eficiencia.texto, st[1]], [cur.experto.texto + ' (opcional)', st[2]]];
    $('lvStars').innerHTML = items.map(([t, on]) => `<li class="${on ? 'on' : ''}"><span class="star ${on ? 'on' : ''}">★</span> ${t}</li>`).join('');
  }

  // ---------------- editor de código ----------------
  const ca = $('codeArea');
  function updateGutter(mark) {
    const n = Math.max(ca.value.split('\n').length, 1);
    let h = '';
    for (let i = 1; i <= n; i++) {
      const cls = mark && mark.line === i ? mark.cls : '';
      h += cls ? `<span class="${cls}">${i}</span>\n` : i + '\n';
    }
    $('gutter').innerHTML = h;
    $('gutter').scrollTop = ca.scrollTop;
  }
  function updateCodeCount() {
    if (!cur || cur.modo !== 'codigo') return;
    $('edCount').textContent = `${CFInterpreter.countLines(ca.value.replace(/^\s*#.*$/gm, ''))} línea(s) · meta de eficiencia: ${cur.eficiencia.max}`;
  }
  ca.addEventListener('input', () => { updateGutter(); updateCodeCount(); me().borradores = me().borradores || {}; me().borradores[cur.id] = ca.value; save(); });
  ca.addEventListener('scroll', () => { $('gutter').scrollTop = ca.scrollTop; });
  ca.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const s = ca.selectionStart;
      ca.setRangeText('    ', s, ca.selectionEnd, 'end');
      ca.dispatchEvent(new Event('input'));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const s = ca.selectionStart;
      const lineStart = ca.value.lastIndexOf('\n', s - 1) + 1;
      const line = ca.value.slice(lineStart, s);
      let ind = line.match(/^ */)[0];
      if (/:\s*$/.test(line)) ind += '    ';
      ca.setRangeText('\n' + ind, s, ca.selectionEnd, 'end');
      ca.dispatchEvent(new Event('input'));
    }
  });

  // ---------------- tutor ----------------
  function say(text, cls, pre) {
    const el = document.createElement('div');
    el.className = 'msg ' + (cls || '');
    el.textContent = text;
    if (pre) { const p = document.createElement('pre'); p.textContent = pre; el.appendChild(p); }
    $('tutorFeed').appendChild(el);
    $('tutorFeed').scrollTop = $('tutorFeed').scrollHeight;
  }
  function updateHintBtn() { $('hintLvl').textContent = hintLevel < 3 ? `(${hintLevel + 1} de 3)` : '(ya viste las 3)'; }
  $('btnHint').onclick = () => {
    if (!cur) return;
    if (hintLevel >= 3) { say('Ya viste todas las pistas de este reto. Compara la última con tu programa línea por línea.', 'hint'); return; }
    const p = cur.pistas[hintLevel];
    const labels = ['Pista 1 · idea', 'Pista 2 · más concreta', 'Pista 3 · casi la solución'];
    if (p.includes('\n')) say(labels[hintLevel] + ':', 'hint', p); else say(`${labels[hintLevel]}: ${p}`, 'hint');
    hintLevel++; updateHintBtn();
    const r = rec(cur.id); r.pistas++; save();
  };
  $('askForm').onsubmit = async (e) => {
    e.preventDefault();
    const q = $('askIn').value.trim(); if (!q) return;
    $('askIn').value = '';
    say(q, 'me');
    try {
      const code = cur.modo === 'bloques' ? editor.python().code : ca.value;
      const ans = await CFTutor.ask(q, { level: cur, code, lastError, ruta: me().ruta });
      say(ans, 'hint');
      const r = rec(cur.id); r.pistas++; save();
    } catch (err) { say('El tutor de IA no respondió. Usa el botón de pistas.', 'err'); }
  };

  // ---------------- ejecución ----------------
  $('btnReset').onclick = () => { renderer.stop(); selectMap(mapIdx); updateGutter(); if (editor) editor.render(); };
  $('btnRun').onclick = async () => {
    if (running) { renderer.stop(); return; }
    const isBlocks = cur.modo === 'bloques';
    let code, lineMap = {};
    if (isBlocks) { const py = editor.python(); code = py.code; lineMap = py.map; if (editor.count() === 0) { say('Todavía no hay bloques en el programa.', 'err'); return; } }
    else code = ca.value;
    let results;
    try {
      results = cur.maps.map(m => CFInterpreter.run(code, m));
    } catch (err) {
      if (err instanceof CFInterpreter.CFError) {
        lastError = err.message;
        say((err.line ? `Línea ${err.line}: ` : '') + err.message, 'err');
        if (err.kind === 'indentacion') say('En Python, las líneas que están dentro de un for, while, if o def llevan 4 espacios al inicio.', 'info');
        updateGutter({ line: err.line, cls: 'err' });
        const r = rec(cur.id); r.intentos++; save();
        adapt(r);
        return;
      }
      throw err;
    }
    running = true; $('btnRun').textContent = '■ Detener';
    const speed = Number($('speed').value);
    for (let i = 0; i < results.length; i++) {
      selectMap(i);
      await renderer.play(results[i].frames, speed, (f) => {
        if (isBlocks) editor.render(lineMap[f.line]);
        else updateGutter({ line: f.line, cls: 'run' });
      });
      if (renderer.stopped) break;
      if (!results[i].success) break;
      if (i < results.length - 1) await new Promise(r => setTimeout(r, 350));
    }
    running = false; $('btnRun').textContent = '▶ Ejecutar';
    if (isBlocks) editor.render(); else updateGutter();
    const out = results.flatMap(r => r.output);
    $('console').classList.toggle('hidden', out.length === 0);
    $('console').textContent = out.length ? 'Salida de print():\n' + out.slice(0, 50).join('\n') : '';
    evaluate(results, code);
  };

  function evaluate(results, code) {
    const r = rec(cur.id); r.intentos++;
    const ok = results.every(x => x.success);
    const size = cur.modo === 'bloques' ? editor.count() : CFInterpreter.countLines(code);
    if (!ok) {
      const d = CFTutor.diagnose(cur, results, { ruta: me().ruta });
      lastError = d.msgs.join(' ');
      d.msgs.forEach((m, i) => say(m, i === 0 ? 'err' : 'info'));
      if (d.line && cur.modo === 'codigo') updateGutter({ line: d.line, cls: 'err' });
      save(); adapt(r);
      return;
    }
    const st = [true, size <= cur.eficiencia.max, !!cur.experto.check(code)];
    const firstTime = !r.completado;
    r.completado = true;
    r.estrellas = r.estrellas.map((v, i) => v || st[i]);
    if (r.sinPistas === null) r.sinPistas = r.pistas === 0;
    r.ms = r.ms || (Date.now() - startedAt);
    save(); renderStars(r.estrellas);
    lastError = null;
    let msg = '¡Reto superado!';
    if (!st[1]) msg += ` Funciona. ¿Puedes lograrlo con ${cur.eficiencia.max} ${cur.modo === 'bloques' ? 'bloques' : 'líneas'} o menos? Ahora usas ${size}.`;
    else if (!st[2]) msg += ` Eficiente. Reto experto opcional: ${cur.experto.texto.toLowerCase()}.`;
    else msg += ' Tres estrellas.';
    say(msg, 'ok');
    const idx = LEVELS.indexOf(cur);
    const next = LEVELS[idx + 1];
    if (firstTime && next) toast(`Reto ${cur.id} superado · <button class="primary" id="nextBtn">Siguiente: ${next.titulo} →</button>`, 6000);
    const nb = document.getElementById('nextBtn'); if (nb) nb.onclick = () => { $('toast').classList.add('hidden'); openLevel(next); };
  }

  // Adaptación: tras 3 intentos fallidos sin pistas, el tutor ofrece ayuda
  function adapt(r) {
    if (r.intentos >= 3 && hintLevel === 0 && !r.completado) {
      say(`Llevas ${r.intentos} intentos. Está bien equivocarse: así se depura. ¿Quieres una pista? Usa el botón «Pedir pista».`, 'hint');
    }
    if (r.intentos >= 6 && !r.completado && cur.nivel === 1 && me().ruta === 'directa') {
      say('Si este reto se siente muy difícil, puedes repasar el mismo concepto con bloques en el nivel 0 y volver.', 'info');
    }
  }

  // ---------------- servidor: sincronización y sesión ----------------
  const ONLINE = location.protocol !== 'file:';
  async function apiCall(path, opts) {
    opts = opts || {};
    const res = await fetch(new URL(path.replace(/^\//, ''), new URL('./', location.href)).href, {
      method: opts.method || 'GET', credentials: 'same-origin',
      headers: Object.assign({ 'Content-Type': 'application/json', 'X-CF': '1' }, opts.headers || {}),
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });
    let data = {}; try { data = await res.json(); } catch (e) { /* vacío */ }
    if (!res.ok) { const err = new Error(data.error || ('Error ' + res.status)); err.status = res.status; throw err; }
    return data;
  }
  // El progreso del estudiante se envía al servidor (solo seudónimo, ruta, banda de edad y retos)
  let syncTimer = null;
  function syncProgress() {
    if (!ONLINE || !me()) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      const s = me();
      apiCall('/api/progreso', { method: 'POST', body: { seudonimo: DB.actual, ruta: s.ruta, edad: s.edad, retos: s.retos } }).catch(() => { /* sin conexión: queda en el navegador */ });
    }, 800);
  }
  const _save = save;
  save = function () { _save(); syncProgress(); };

  // ---------------- panel docente (requiere sesión) ----------------
  let PANEL = { estudiantes: {} }, SESSION = null;
  function panelView(which) {
    ['panelOffline', 'panelLogin', 'panelBody'].forEach(id => $(id).classList.toggle('hidden', id !== which));
  }
  function offline(title, html) {
    $('offTitle').textContent = title; $('offMsg').innerHTML = html; panelView('panelOffline');
  }
  const HOWTO = 'Cierra esa ventana o servidor y, en la carpeta del proyecto, haz doble clic en <code>iniciar.bat</code> (Windows) o ejecuta <code>node server.js</code>. Luego abre <code>http://localhost:8080</code>.';
  async function renderPanel() {
    if (!ONLINE) { offline('Acceso restringido', 'Abriste el juego con doble clic sobre <code>index.html</code>. El panel docente necesita el servidor del proyecto, porque es el que verifica la cuenta del docente y guarda el avance. ' + HOWTO); return; }
    let estado = null;
    try { estado = await apiCall('/api/estado'); } catch (e) { estado = null; }
    if (estado && !estado.servidor && 'ia' in estado) {
      offline('Servidor desactualizado', 'Está corriendo la versión anterior de <code>server.js</code>, que no tiene el inicio de sesión del panel. Cierra la consola donde está corriendo (o presiona Ctrl + C en ella) e inicia la versión nueva. ' + HOWTO);
      return;
    }
    if (!estado && /\.github\.io$|\.netlify\.app$|\.pages\.dev$|\.vercel\.app$/.test(location.hostname)) {
      offline('El panel no está disponible en esta publicación', `Esta versión está publicada como página estática en <code>${esc(location.hostname)}</code>. Así se puede jugar, pero el panel docente necesita el servidor del proyecto, porque es el que verifica la cuenta del docente y guarda el avance. Para tener el panel en internet, despliega el proyecto como servicio web de Node (por ejemplo en Render) siguiendo la sección «Despliegue» del README.`);
      return;
    }
    if (!estado || !estado.servidor) {
      offline('Este no es el servidor del proyecto', `La página la está sirviendo otro programa (por ejemplo Live Server de VS Code, http-server o Python) en <code>${esc(location.host)}</code>, que no tiene el inicio de sesión del panel. ` + HOWTO);
      return;
    }
    try {
      const st = await apiCall('/api/sesion');
      if (!st.usuario) { SESSION = null; panelView('panelLogin'); setTimeout(() => $('lgUser').focus(), 50); return; }
      SESSION = st;
      PANEL = await apiCall('/api/panel');
      $('pnUser').textContent = `${SESSION.nombre} (${SESSION.rol})`;
      $('btnWipe').classList.toggle('hidden', SESSION.rol !== 'admin');
      panelView('panelBody');
      drawPanel();
    } catch (e) {
      if (e.status === 401 || e.status === 403) { SESSION = null; panelView('panelLogin'); }
      else if (e.status === 404) offline('Servidor desactualizado', 'Está corriendo una versión anterior de <code>server.js</code> que no tiene el panel con inicio de sesión. Cierra la consola donde está corriendo (Ctrl + C) e inicia de nuevo la versión nueva. ' + HOWTO);
      else offline('No se pudo cargar el panel', 'Error: ' + esc(e.message) + '. ' + HOWTO);
    }
  }
  $('loginForm').onsubmit = async (e) => {
    e.preventDefault();
    $('lgErr').classList.add('hidden');
    try {
      await apiCall('/api/login', { method: 'POST', body: { usuario: $('lgUser').value, clave: $('lgPass').value } });
      $('lgPass').value = '';
      renderPanel();
    } catch (err) {
      $('lgErr').textContent = err.message; $('lgErr').classList.remove('hidden');
    }
  };
  $('btnLogout').onclick = async () => { try { await apiCall('/api/logout', { method: 'POST' }); } catch (e) { /* nada */ } SESSION = null; PANEL = { estudiantes: {} }; renderPanel(); };
  $('btnRefresh').onclick = () => renderPanel();

  function drawPanel() {
    const est = Object.entries(PANEL.estudiantes || {});
    const ids = LEVELS.map(l => l.id);
    let total = 0, hints = 0, noHint = 0, done = 0;
    est.forEach(([, s]) => ids.forEach(id => { const r = s.retos[id]; if (r) { total += r.intentos; hints += r.pistas; if (r.completado) { done++; if (r.sinPistas) noHint++; } } }));
    $('kpis').innerHTML = [
      [est.length, 'estudiantes'],
      [done, 'retos superados'],
      [done ? Math.round(noHint / done * 100) + ' %' : '—', 'superados sin pistas (autonomía)'],
      [hints, 'pistas pedidas'],
      [total, 'ejecuciones']
    ].map(([v, t]) => `<div class="kpi"><b>${v}</b><span>${t}</span></div>`).join('');
    if (!est.length) { $('panelTable').innerHTML = '<p class="muted">Aún no hay estudiantes registrados en el servidor.</p>'; $('hintChart').innerHTML = ''; return; }
    let h = '<table><thead><tr><th>Seudónimo</th><th>Ruta</th>' + ids.map(i => `<th>${i}</th>`).join('') + '<th>Pistas</th></tr></thead><tbody>';
    est.forEach(([nick, s]) => {
      let p = 0;
      h += `<tr><td>${esc(nick)}${s.simulado ? '<span class="sim">simulado</span>' : ''}</td><td>${esc(s.ruta || '—')}</td>`;
      ids.forEach(id => {
        const r = s.retos[id];
        if (!r) h += '<td class="muted">·</td>';
        else { p += r.pistas; h += r.completado ? `<td class="done">${'★'.repeat(r.estrellas.filter(Boolean).length)}</td>` : `<td class="try">${r.intentos} int.</td>`; }
      });
      h += `<td>${p}</td></tr>`;
    });
    $('panelTable').innerHTML = h + '</tbody></table>';
    const per = ids.map(id => [id, est.reduce((a, [, s]) => a + ((s.retos[id] || {}).pistas || 0), 0)]).sort((a, b) => b[1] - a[1]);
    const max = Math.max(1, ...per.map(x => x[1]));
    $('hintChart').innerHTML = per.map(([id, v]) => {
      const l = LEVELS.find(x => x.id === id);
      return `<div class="bar"><span>${id} · ${l.titulo}</span><div style="width:${Math.max(2, v / max * 100)}%"></div><span>${v}</span></div>`;
    }).join('');
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  $('btnDemo').onclick = async () => {
    const names = ['condor_3', 'pixel_77', 'nube_azul', 'rayo_9', 'tigre_11', 'luna_06'];
    const estudiantes = {};
    names.forEach((n, k) => {
      const retos = {};
      LEVELS.forEach((l, i) => {
        if (i > 2 + k) return;
        const ok = Math.random() > 0.2;
        const p = Math.floor(Math.random() * 3);
        retos[l.id] = { intentos: 1 + Math.floor(Math.random() * 5), pistas: p, completado: ok, estrellas: [ok, ok && Math.random() > .4, ok && Math.random() > .7], sinPistas: ok ? p === 0 : null };
      });
      estudiantes[n] = { ruta: k % 2 ? 'directa' : 'exploradora', edad: 'mayor', retos };
    });
    try { await apiCall('/api/panel/demo', { method: 'POST', body: { estudiantes } }); renderPanel(); } catch (e) { toast(e.message); }
  };
  $('btnWipe').onclick = async () => {
    try { await apiCall('/api/panel/borrar', { method: 'POST' }); toast('Datos del servidor borrados.'); renderPanel(); } catch (e) { toast(e.message); }
  };
  $('btnCsv').onclick = () => {
    const ids = LEVELS.map(l => l.id);
    const rows = [['seudonimo', 'ruta', 'simulado', 'reto', 'intentos', 'pistas', 'completado', 'estrellas', 'sin_pistas']];
    Object.entries(PANEL.estudiantes || {}).forEach(([n, s]) => ids.forEach(id => {
      const r = s.retos[id]; if (!r) return;
      rows.push([n, s.ruta, s.simulado ? 1 : 0, id, r.intentos, r.pistas, r.completado ? 1 : 0, r.estrellas.filter(Boolean).length, r.sinPistas ? 1 : 0]);
    }));
    const blob = new Blob(['﻿' + rows.map(r => r.join(';')).join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'bitacora_codigo_frontera.csv'; a.click();
  };

  // ---------------- canvas decorativo del inicio ----------------
  (function hero() {
    const cv = $('heroCanvas'); const g = cv.getContext('2d');
    const N = 9; let t = 0;
    const grid = ['~~~~~~~~~', '#.......#', '#.##.##.#', '#.#...#.#', '#...#...#', '#.#.#.#.#', '#.......#', '##.###.##', '#########'];
    const path = [[1, 1], [2, 1], [3, 1], [4, 1], [4, 2], [4, 3], [5, 3], [6, 3], [7, 3], [7, 4], [7, 5], [7, 6], [6, 6], [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [1, 5], [1, 4], [1, 3], [1, 2]];
    function frame() {
      const s = cv.getBoundingClientRect().width; const dpr = devicePixelRatio || 1;
      if (cv.width !== Math.round(s * dpr)) { cv.width = cv.height = Math.round(s * dpr); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const T = s / N; t += 0.012;
      g.fillStyle = '#0E151C'; g.fillRect(0, 0, s, s);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const c = grid[y][x];
        g.fillStyle = c === '#' ? '#2A3744' : c === '~' ? '#14506B' : '#18242F';
        g.fillRect(x * T + 1, y * T + 1, T - 2, T - 2);
        if (c === '#' && (x * 7 + y * 3) % 4 === 0) { g.fillStyle = 'rgba(242,183,5,' + (0.15 + 0.15 * Math.sin(t * 3 + x + y)) + ')'; g.fillRect(x * T + T * .3, y * T + T * .4, T * .16, T * .16); }
      }
      const k = (t * 2) % path.length, i = Math.floor(k), f = k - i;
      const a = path[i], b = path[(i + 1) % path.length];
      const px = (a[0] + (b[0] - a[0]) * f) * T + T / 2, py = (a[1] + (b[1] - a[1]) * f) * T + T / 2;
      g.strokeStyle = 'rgba(242,183,5,.35)'; g.lineWidth = 4; g.beginPath();
      for (let j = 0; j <= i; j++) { const p = path[j]; j ? g.lineTo(p[0] * T + T / 2, p[1] * T + T / 2) : g.moveTo(p[0] * T + T / 2, p[1] * T + T / 2); }
      g.lineTo(px, py); g.stroke();
      g.fillStyle = '#E8EEF2'; g.beginPath(); g.arc(px, py, T * .16, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#F2B705'; g.beginPath(); g.arc(px, py, T * .06, 0, Math.PI * 2); g.fill();
      g.font = `${Math.round(T * .28)}px ui-monospace, monospace`; g.fillStyle = 'rgba(185,227,220,.75)';
      const lines = ['while not en_meta():', '    if camino_libre():', '        avanzar()', '    else:', '        girar_derecha()'];
      lines.forEach((l, j) => g.fillText(l, T * .4, s - T * (1.9 - j * .34)));
      requestAnimationFrame(frame);
    }
    frame();
  })();

  if (DB.actual && me() && me().ruta) updateWho();
})();
