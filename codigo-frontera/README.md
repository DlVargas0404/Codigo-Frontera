# Código Frontera · prueba de concepto

Videojuego web con tutoría inteligente para el aprendizaje de programación en estudiantes de básica secundaria y media de Cúcuta.
Proyecto Integrador AR (167410) · Ingeniería de Sistemas · Universidad de Pamplona.

> Esta versión (v0.1) es la **prueba de concepto** de la sección 5.5.7 del anteproyecto. Sirve para validar la mecánica, el intérprete y el tutor antes de construir la versión final con Phaser, Blockly y Pyodide.

## Qué incluye

| Componente | Estado en v0.1 |
|---|---|
| Prueba de ubicación (3 preguntas) y dos rutas: exploradora (bloques) y directa (código) | Hecho |
| Nivel 0 · 5 retos con bloques; cada programa muestra su equivalente en Python | Hecho |
| Nivel 1 · 4 retos en Python: `for`, `while`, `if/else`, funciones con `def` | Hecho |
| Retos que se prueban en dos mapas a la vez (obligan a usar sensores en vez de contar casillas) | Hecho |
| Tres estrellas por reto: principal, eficiencia y experto | Hecho |
| Intérprete de un subconjunto de Python con ejecución segura (límite de pasos, sin red ni disco) | Hecho |
| Errores traducidos a español claro con sugerencias («¿Quisiste decir avanzar()?») | Hecho |
| Tutor en modo guiado: 3 pistas graduales por reto y diagnóstico automático del error | Hecho |
| Tutor en modo conversación con IA (solo 13 años o más) mediante `server.js` | Hecho, requiere clave de API |
| Adaptación: el tutor ofrece ayuda tras 3 intentos fallidos | Básica |
| Panel docente: avance por estudiante y reto, autonomía, pistas, exportación CSV | Hecho (datos en el servidor) |
| Inicio de sesión del docente con roles (docente / admin), sesiones seguras y límite de intentos | Hecho |
| Niveles 2 a 4 (listas, objetos, recursión, algoritmos) | Pendiente (sprints 5 y 6) |
| Base de datos en servidor, Blockly y Pyodide | Pendiente |

## Cómo ejecutarlo

**Opción 1, sin instalar nada:** abrir `index.html` con doble clic (Chrome, Edge o Firefox). Funciona sin internet, con las pistas del modo guiado.

**Opción 2, con el panel docente (Windows):** requiere [Node.js 18 o superior](https://nodejs.org). Doble clic en `iniciar.bat`. La primera vez pide crear la cuenta del docente; luego abre el navegador en http://localhost:8080. Deja abierta la ventana negra mientras uses el juego. En macOS o Linux: `./iniciar.sh`.

> Importante: abre el juego desde `http://localhost:8080` con `server.js`. Si lo abres con Live Server de VS Code, `http-server` u otro servidor, el juego funciona pero el panel docente no, porque esos servidores no tienen el inicio de sesión.

**Opción 3, con el tutor de IA:** requiere [Node.js 18 o superior](https://nodejs.org).

```bash
# Windows (PowerShell)
$env:ANTHROPIC_API_KEY="tu_clave"; node server.js
# macOS / Linux
ANTHROPIC_API_KEY=tu_clave node server.js
```

Luego abrir http://localhost:8080. Sin clave, `node server.js` también funciona y el juego queda en modo guiado. El modelo se cambia con la variable `CF_MODELO`.

## Cuentas del panel docente

El panel docente solo se abre con el servidor y con una cuenta creada desde la consola. No existen cuentas por defecto.

```bash
node server.js crear-docente profe.tec "Nombre del docente"            # rol docente: ve el avance
node server.js crear-docente admin "Nombre del administrador" admin    # rol admin: además puede borrar datos
node server.js listar-docentes
node server.js eliminar-docente profe.tec
```

La consola pide la contraseña (mínimo 10 caracteres) sin mostrarla. Las cuentas quedan en `datos/docentes.json`, que no se sube al repositorio.

Medidas de seguridad:
- contraseñas guardadas con scrypt y sal; nunca en texto plano;
- sesión en una cookie `HttpOnly` y `SameSite=Strict` que vence a las 2 horas;
- máximo 5 intentos de inicio de sesión cada 15 minutos por dirección;
- el mismo mensaje de error para un usuario inexistente que para una contraseña incorrecta;
- todas las rutas del panel se verifican en el servidor, no en el navegador; sin sesión responden 401 y sin permiso 403;
- solo el rol `admin` puede borrar datos;
- la carpeta `datos/` y `server.js` no se sirven por la web.

## Despliegue

El proyecto tiene dos partes y cada una se publica distinto:

| Qué quieres publicar | Dónde | Qué funciona |
|---|---|---|
| Solo el juego, para que cualquiera lo pruebe | GitHub Pages | El juego completo y las pistas sin conexión. El panel docente **no**, porque GitHub Pages no ejecuta servidores |
| Juego + panel docente + tutor con IA | Render (u otro servicio de Node) | Todo |

### Opción A · GitHub Pages (solo el juego)

1. Sube el repositorio con los archivos en la **raíz** (que `index.html` no quede dentro de otra carpeta).
2. En GitHub: **Settings → Pages → Source: GitHub Actions**.
3. Cada vez que subas cambios a `main`, el flujo `.github/workflows/pages.yml` publica el juego en `https://<tu-usuario>.github.io/<repositorio>/`.

En el plan gratuito de GitHub, Pages solo funciona con repositorios **públicos**.

### Opción B · Render (juego + panel docente)

1. Crea una cuenta en [render.com](https://render.com) con tu GitHub.
2. **New → Blueprint** y elige este repositorio. Render lee `render.yaml`.
3. Cuando lo pida, escribe la contraseña del administrador en `CF_ADMIN_CLAVE` (mínimo 10 caracteres). Opcional: `ANTHROPIC_API_KEY` para activar el tutor con IA.
4. Al terminar, entra a la dirección que te da Render, abre **Panel docente** e inicia sesión con el usuario `admin` y esa contraseña.

Si prefieres crearlo a mano (**New → Web Service**): *Build command* `npm install`, *Start command* `npm start`, y las mismas variables de entorno.

Nota: en el plan gratuito de Render el servicio se duerme tras unos minutos sin uso (la primera visita tarda unos segundos) y los datos guardados en `datos/` se borran cuando se reinicia. Para la demostración es suficiente; para el piloto se usará la base de datos PostgreSQL.

### Integración continua

`.github/workflows/pruebas.yml` ejecuta `npm test` en cada envío a GitHub. La pestaña **Actions** del repositorio muestra si las 33 pruebas pasan: sirve como evidencia de ejecución.

## Pruebas

```bash
npm test
```

`test_retos.js` comprueba que cada reto tiene una solución válida en todos sus mapas, que la tercera pista de los retos de código funciona y que los mensajes de error en español aparecen como se espera. `test_servidor.js` comprueba el control de acceso al panel: sin sesión, contraseña incorrecta, cookie inventada, cierre de sesión, permisos por rol, límite de intentos y archivos protegidos.

## Estructura

```
index.html          pantallas del juego
css/styles.css      estilos (estética sobria, sin elementos infantiles)
js/levels.js        banco de retos y pistas
js/interpreter.js   intérprete de Python con ejecución segura y errores en español
js/blocks.js        editor de bloques y traducción a Python
js/game.js          dibujo del mapa y animación del dron
js/tutor.js         diagnóstico de errores y conexión con el tutor de IA
js/app.js           flujo, progreso, adaptación y panel docente
iniciar.bat         inicio con doble clic en Windows (crea la primera cuenta si no existe)
crear_docente.bat   crear más cuentas docentes en Windows
package.json        datos del proyecto y comandos (npm start, npm test)
render.yaml         despliegue en Render
.github/workflows/  pruebas automáticas en GitHub y publicación en GitHub Pages
server.js           servidor y servicio intermedio del tutor (filtros y límite de consultas)
tests/              pruebas automáticas (retos y control de acceso)
datos/              cuentas y progreso (se crea al usar el servidor; no va al repositorio)
```

## Protección de datos de menores

- Los estudiantes usan **seudónimos**; el juego no pide nombre, correo ni documento.
- Menores de 13 años: tutor en **modo guiado**, sin chat libre.
- El modo conversación pasa por `server.js`, que quita correos y teléfonos, limita el tema al reto, limita a 20 consultas cada 10 minutos y bloquea respuestas con soluciones completas.
- El progreso se guarda en el navegador y, si el juego se abre desde el servidor, también en `datos/progreso.json`, solo con seudónimo, ruta, banda de edad y retos.
- Solo un docente con sesión iniciada puede ver ese progreso.

## Tecnologías

HTML, CSS y JavaScript sin dependencias; servidor en Node.js 18 o superior. Versión final: Phaser 3, Blockly, Pyodide, PostgreSQL.

## Equipo

- Danny Lizka Vargas Rico · Product Owner y desarrollo
- Integrante 2 · Scrum Master y calidad
- Integrante 3 · Desarrollo y documentación
