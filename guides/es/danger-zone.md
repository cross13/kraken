---
id: danger-zone
title: Empezá de cero con la Zona de peligro
summary: Borrá de una todos los specs en disco y el historial de runs, sin tocar tus ajustes, tus claves ni tu librería.
track: howto
order: 2
area: setup
minutes: 2
goto: library:settings
---

Barrés lo que produjo el flujo de specs hasta ahora y te quedás con tu setup. Nada de esto se puede deshacer. Para borrar un solo spec, usá el menú `⋯` de su tarjeta en Home.

1. Abrí **Ajustes** (tiene su propio botón en la barra de actividad) con el proyecto abierto y elegí **Zona de peligro**, la última sección del índice de la izquierda. Solo hay algo para borrar cuando hay un proyecto abierto.
2. Elegí qué se va. Los dos interruptores arrancan encendidos, y cada uno muestra los números reales de este proyecto:
   - **Archivos de specs** — todas las carpetas de spec en `.octo/specs/`, borradas del disco. Las que quedaron en un `.kraken/specs/` viejo se incluyen y se cuentan aparte.
   - **Historial de runs** — runs, cambios de fase, runs de hooks, registros de archivos escritos, y errores. Elegí **Este proyecto** o **Todos los proyectos**; el segundo borra el historial de todos los proyectos, no solo de este.
3. Primero frená lo que esté corriendo. Mientras hay un run en curso el bloque lo dice y te manda a la pestaña **Runs** del panel, y la app igual rechaza el borrado.
4. Escribí `RESET` en el campo y apretá **Borrar para siempre**. Una línea confirma cuántas carpetas de spec y registros del historial se borraron.

## Lo que nunca toca

Tus ajustes, tu API key, agents, skills, hooks y steering quedan exactamente donde están, porque perder eso es perder tu setup, no tu desorden. Tu código tampoco se toca: solo se borran las carpetas de spec, así que lo que una tarea ya cambió en el repositorio queda, commiteado o no.
