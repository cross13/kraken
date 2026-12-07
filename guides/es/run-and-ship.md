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

1. Abrí el paso **Build**. El plan está dibujado como un flow: una columna por wave — una wave es un grupo de tareas que pueden correr en paralelo, y las waves corren en orden —, un bloque por tarea, y una línea desde cada tarea hacia las que la esperan. El encabezado muestra cuántas tareas están hechas y en qué wave estás. El selector de su izquierda, **Tareas | Editar tasks.md**, muestra las mismas tareas como un archivo que podés editar a mano.
2. Tocá **Run all**, el único botón lleno. Corre todas las waves que faltan en orden y espera a los hooks bloqueantes entre waves; el hook de code review incluido es uno. **Unblock** cancela un hook que te está frenando, **Detener Run all** frena todo. También se detiene solo, y dice en qué tarea, cuando una corrida falla o termina sin marcar su casilla en `tasks.md` — leé lo que hizo y después arrancá la tarea de nuevo o marcala a mano. El trabajo **Ejecutar un plan** de Home hace los dos pasos juntos: lista los specs cuyo plan ya aprobaste con sus tareas hechas/total y sus waves, te deja elegir **Agentes a la vez**, y **Ejecutar …** abre Build con Run all ya arrancado.
3. O andá paso a paso: **Start task** en un bloque corre esa tarea, **Ejecutar wave** arriba de la columna de una wave corre sus tareas listas, y **Más ▾ › Ejecutar la próxima tarea** corre solo la primera que está lista. **Más ▾** también tiene **Mejorar tareas con Claude** y **Agents en paralelo** (de 1 a 8) — cuántas tareas de una wave corren a la vez, cada una como su propia corrida de Claude.
4. Mirá el flow. Un punto naranja aterriza en cada tarea que una corrida toma, y el bloque muestra cuánto tiempo lleva y las últimas líneas de lo que Claude está haciendo ahí (`Edit src/…`, `Bash npm test`, y lo que escribe), con **Detener** solo para esa tarea. Cuando una tarea termina recibe un tilde y sus líneas hacia las tareas que la esperaban se ponen verdes. Un bloque que falló muestra el error y un botón **Reintentar**, y una línea debajo del encabezado dice qué tarea frenó la corrida. El panel de la derecha sigue a la tarea en curso y muestra sus líneas completas; hacé clic en un bloque para dejar el panel en esa tarea, y usá **Abrir la tarea** (o doble clic en el bloque) para ver el agent, los detalles de la corrida y — cuando termina — el transcript completo. **Refinar** una tarea completada también está en ese panel. Para una tarea que no está hecha y no se puede construir como está escrita — o que resultó estar mal — el mismo panel tiene **Cambiar la tarea**: decí qué no se puede hacer o qué debería cambiar, y una corrida de Claude reescribe esa tarea en `tasks.md` y en el plan (conservando su id) y anota el porqué en las Critical Decisions del plan. No escribe código; corré la tarea después. Para descartar una tarea del todo, **Cancelar tarea** en el mismo panel la saca del flow después de una confirmación: ya nada la espera, su línea queda en `tasks.md` marcada `[-]`, y **Restaurar** en la lista *Canceladas* debajo del flow la trae de vuelta. Para agregar una, tocá **Nueva tarea** en la barra: escribí qué hay que hacer, elegí la wave (o una nueva después de la última), opcionalmente un agent y las tareas a las que espera, revisá la línea que va a escribir y tocá **Agregar tarea**. Se agrega a `tasks.md` y al plan, no se arranca.
5. Cuando termina la última tarea, el spec avanza solo a `done` y se abre el paso **Ship**. La primera vez que llegás escribe un resumen del trabajo en `summary.md`.
6. Seguí los pasos de Ship en orden: creá una rama si estás en `main` o `master`, commiteá (y pusheá, si hay un remoto `origin`), y después abrí el pull request, cuyo título y cuerpo se redactan a partir de la rama. Octo llama a tu `gh` local, así que el PR se abre como quien haya iniciado sesión con `gh auth login`, y la app no guarda ningún token de GitHub.

## Tip

Mantené las tareas de una misma wave en archivos distintos. Corren a la vez, y dos agents editando el mismo archivo se pisan. Mové una a la wave siguiente antes de tocar **Run all**. Si más adelante el código se aleja del spec, **Reabrir Build** en el menú `⋯` devuelve el spec a Build.
