#!/bin/sh
cd "$(dirname "$0")"
if node server.js listar-docentes | grep -q "No hay cuentas"; then
  echo "Todavía no hay cuentas para el panel docente. Vamos a crear la primera."
  printf "Usuario: "; read u; printf "Nombre completo: "; read n
  node server.js crear-docente "$u" "$n" docente
fi
node server.js
