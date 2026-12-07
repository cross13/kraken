---
id: run-and-ship
title: Corré las tareas y hacé ship
summary: Corré las tareas del plan con Run all, o wave por wave, y después commiteá y abrí un PR desde el paso Ship.
track: start
order: 5
area: build
minutes: 10
goto: spec:build
---

Convertís `tasks.md` en código, y después lo commiteás y abrís un pull request sin salir del spec.

1. Abrí el paso **Build**. Las tareas están agrupadas en waves — una wave es un grupo de tareas que pueden correr en paralelo, y las waves corren en orden. El encabezado muestra cuántas tareas están hechas y en qué wave estás. El selector de su izquierda, **Tareas | Editar tasks.md**, muestra la misma lista como un archivo que podés editar a mano.
2. Tocá **Run all**, el único botón lleno. Corre todas las waves que faltan en orden y espera a los hooks bloqueantes entre waves; el hook de code review incluido es uno. **Unblock** cancela un hook que te está frenando, **Detener Run all** frena todo. El trabajo **Ejecutar un plan** de Home hace los dos pasos juntos: lista los specs cuyo plan ya aprobaste con sus tareas hechas/total y sus waves, te deja elegir **Agentes a la vez**, y **Ejecutar …** abre Build con Run all ya arrancado.
3. O andá paso a paso: **Start task** en una tarjeta corre esa tarea, **Ejecutar wave** en el encabezado de una wave corre sus tareas listas, y **Más ▾ › Ejecutar la próxima tarea** corre solo la primera que está lista. **Más ▾** también tiene **Mejorar tareas con Claude** y **Agents en paralelo** (de 1 a 8) — cuántas tareas de una wave corren a la vez, cada una como su propia corrida de Claude.
4. Mirá las tarjetas. Una tarjeta en curso muestra cuánto tiempo lleva y la herramienta que está usando en este momento (`Edit src/…`, `Bash npm test`), con **Detener** solo para esa tarea. Una tarjeta que falló se pone roja con el error y un botón **Reintentar**, y una línea debajo del encabezado dice qué tarea frenó la corrida. Hacé clic en cualquier tarjeta para ver el agent, los detalles de la corrida y — cuando termina — el transcript completo.
5. Cuando termina la última tarea, el spec avanza solo a `done` y se abre el paso **Ship**. La primera vez que llegás escribe un resumen del trabajo en `summary.md`.
6. Seguí los pasos de Ship en orden: creá una rama si estás en `main` o `master`, commiteá (y pusheá, si hay un remoto `origin`), y después abrí el pull request, cuyo título y cuerpo se redactan a partir de la rama. Octo llama a tu `gh` local, así que el PR se abre como quien haya iniciado sesión con `gh auth login`, y la app no guarda ningún token de GitHub.

## Tip

Mantené las tareas de una misma wave en archivos distintos. Corren a la vez, y dos agents editando el mismo archivo se pisan. Mové una a la wave siguiente antes de tocar **Run all**. Si más adelante el código se aleja del spec, **Reabrir Build** en el menú `⋯` devuelve el spec a Build.
