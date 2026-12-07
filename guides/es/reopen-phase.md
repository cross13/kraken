---
id: reopen-phase
title: Reabrí un spec terminado, y mirá quién corre cada paso
summary: Reabrir Build devuelve a Build un spec terminado cuando el código cambió; el panel lateral muestra qué agent y qué skills usa cada paso.
track: howto
order: 7
area: specs
minutes: 3
goto: spec:build
---

Un spec que llegó a **done** no queda congelado. Cuando el código se aleja de él, o aparece un pendiente, podés devolverlo a Build y correr más tareas contra los mismos documentos.

## Reabrir Build

1. Abrí el spec. Los pasos anteriores se pueden abrir desde la fila de pasos en cualquier momento; su barra de aprobación muestra **Continuar** en vez de Aprobar, porque ese gate ya se pasó, y las ediciones se guardan como siempre.
2. Decidí qué tiene que hacer Build. Agregá líneas de tareas, o destildá las que hay que rehacer, en **Editar tasks.md** dentro del paso Build. Podés hacerlo antes o después de reabrir: un spec reabierto con todas las tareas todavía tildadas se queda en Build y ofrece **Todo completo — abrir Ship** en vez de avanzar solo.
3. Abrí el menú **Más acciones** (`⋯`, en el extremo derecho del encabezado del spec) y, en **Mover este spec a**, elegí **Build**. El spec vuelve a Build y caés en el tablero de tareas. **Reabrir Build** en Ship hace lo mismo.
4. Corré las tareas. Cuando termina la última, el spec avanza a done otra vez y abre **Ship**. El `summary.md` anterior se conserva; regeneralo ahí para cubrir el trabajo nuevo.

## Mové un spec a cualquier etapa

**Mover este spec a** lista las cuatro etapas — **Requirements**, **Plan**, **Build** y **Entregado** — y en cuál está el spec. Elegí cualquiera, hacia atrás o hacia adelante:

- **Hacia atrás** reabre esa etapa: su barra de aprobación vuelve a mostrar **Aprobar**. Los documentos posteriores se conservan como están.
- **Hacia adelante** saltea los gates intermedios. No se aprueba nada por vos: los documentos quedan como están escritos, y una etapa alcanzada así recibe el archivo que su gate habría creado (`tasks.md` se deriva del `## Tasks` del plan, o arranca con una lista de ejemplo cuando el plan no tiene).
- **Entregado** marca el spec como terminado y abre Ship, digan lo que digan las casillas de las tareas.

Un movimiento hecho a mano no reescribe ningún documento, no arranca ninguna corrida de Claude y no dispara ningún hook. La fila de pasos da el mismo control: un paso al que el spec no llegó se ve atenuado pero se abre, sobre una pantalla con **Mover el spec a … ahora**. **Ship** se puede abrir apenas el spec está en Build, para commitear o abrir un pull request con lo que hay hasta el momento.

## Mirá quién corre este paso

En Requirements o Plan, tocá el ícono de panel a la derecha de la barra de herramientas (**Mostrar quién escribe esto**). El panel lateral muestra:

- **Quién escribe esto** — el agent que el router va a elegir para este paso, y por qué: **Bundled default**, **Pinned**, **Chat override** o **Best specialist**. Hacé clic para abrir el archivo del agent.
- **Instrucciones que lleva** — los skills que se inyectan en la corrida, etiquetados **Etapas y gates**, **Forma del documento** o **Coincidencia de dominio**.
- **Cómo funciona** — qué hace realmente la corrida, paso a paso.

Es la misma decisión que explica **Library › Routing**, mostrada donde aterriza. El panel necesita una ventana de al menos 1180px de ancho.
