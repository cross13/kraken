---
id: approve-and-clarify
title: Revisá los requirements y aclará el plan
summary: Leé los requirements, corregí lo que marca el chequeo de formato, aprobá, contestá las preguntas abiertas en Clarify, y después aprobá el plan y sus tareas.
track: start
order: 4
area: specs
minutes: 8
goto: spec:plan
check: spec
---

Pasás de un `requirements.md` redactado a un `plan.md` aprobado y un `tasks.md` aprobado, decidiendo vos lo abierto en vez de dejar que Claude adivine. Aprobar solo aprueba: ninguna aprobación arranca una corrida de Claude.

El encabezado del spec tiene una sola fila de pasos — **Requirements · Clarify · Plan · Tasks · Build · Ship**. Un paso terminado muestra un tilde y se puede volver a abrir; uno al que todavía no llegaste se ve atenuado y su tooltip dice qué lo habilita; igual se abre, sobre una pantalla que ofrece mover el spec ahí a mano. Al lado de cada documento está el panel de Claude, con el nombre del paso en su título (**Claude en Plan**, por ejemplo): cada acción de Claude es su propia fila con su propio botón, y cada una es una corrida que no aprueba nada ni arranca otra.

1. Leé los requirements. Un documento redactado se abre en **Review**, que agrupa cada criterio bajo la user story que responde y marca los que no están en forma EARS (la oración `WHEN … THE SYSTEM SHALL …`) o no se pueden verificar. **Editar** es el markdown en sí; `⌘E` alterna entre los dos, y **Leer** abre el documento a pantalla completa.
2. Mirá la izquierda de la barra de aprobación, abajo. Si dice **N problemas de formato**, tocá **mostrar**. Lo marcado `arreglable` tiene una sola respuesta correcta, y **Arreglar formato (n)** en el panel de Claude se lo pasa como revisión; lo marcado `criterio` lo decidís vos.
3. Para cambiar el borrador, usá el panel de Claude: **Auto-revisión** hace que Claude critique y mejore el documento en el lugar; el cuadro de prompt debajo de las acciones toma una oración, y **Optimizar con este prompt** aplica solo eso.
4. Tocá **Aprobar requirements**, el único botón lleno de la barra de aprobación (o `⌘Enter` — aprieta el botón lleno que muestre la barra, y nunca redacta). Si los requirements tienen preguntas abiertas el botón dice **→ Clarify** y caés ahí; si no hay ninguna dice **→ Plan** y caés en el paso Plan. Una franja arriba dice *Requirements aprobado · No se inició ninguna corrida*, con **Deshacer aprobación**, que devuelve el spec exactamente un gate atrás.
5. En **Clarify**, cada pregunta es una tarjeta con opciones: hacé clic en una, apretá `1`–`9` para contestar la primera pregunta sin respuesta, usá **Otra…** para escribir la tuya, o **Preguntarle a Claude** para que te recomiende. Después tocá **Aplicar N decisiones → Plan**. Las respuestas se escriben en los requirements como `## Resolved Decisions` y se abre el paso Plan; no se redacta nada. Sin preguntas, el botón es **Continuar → Plan**. El panel de Claude de Clarify tiene **Buscar decisiones abiertas de nuevo**, y **Preguntar con un prompt** agrega preguntas sobre lo que escribas ahí.
6. Un **Plan** vacío muestra una tarjeta con tres opciones: **Redactar con Claude**, **Redactar con un prompt** (lleva el foco al cuadro de prompt del panel) y **Escribirlo a mano** (lleva el foco al editor). Nada arranca solo. En requirements y plan, el panel de Claude también tiene **Buscar decisiones abiertas**: le pregunta a Claude qué conviene cerrar antes de planificar y te lleva a Clarify para responderlo.
7. Revisá `plan.md` en **Review**: cada criterio de aceptación aparece al lado de las partes del plan que lo cumplen. Después tocá **Aprobar plan → Tasks**. **← Requirements**, a su izquierda, te lleva un paso atrás.
8. En **Tasks**, leé `tasks.md` (Editar | Vista previa, como los otros documentos) y cambiá a mano cualquier línea en **Editar**. Después tocá **Aprobar tasks → Build**. El paso Build es el tablero de tareas; no corre nada hasta que toques **Run all** o arranques una tarea.

## Por qué importa

Aprobar el plan escribe `tasks.md` a partir de su sección `## Tasks`. Un plan sin esa sección no se puede aprobar, y la barra de aprobación lo dice ahí mismo; **Generar tareas con Claude** ocupa ahí el lugar de Aprobar (la misma acción es **Generar tareas** en el panel de Claude). Agrega la sección a partir de lo que dice el plan y deja el resto como está: es lo que necesitás para un plan escrito con otra herramienta y pegado acá. Una corrida del plan que se topa con una decisión sin cerrar escribe sus preguntas y se detiene en vez de adivinar: te lleva a **Clarify**, y una franja ahí dice *Claude se detuvo antes de planificar para hacer N preguntas*. Si una corrida termina sin escribir el plan y sin ninguna pregunta, la pantalla lo dice, y **Redactar** en el panel de Claude redacta entonces sin frenar.

Si cambiás los requirements después de escrito el plan, Plan muestra un punto naranja en la fila de pasos y una franja que ofrece **Regenerar**, **Actualizar solo lo afectado** o **Mantener como está** — mirá *Revisá, mejorá o editá a mano un documento del spec*.

**Siguiente:** Corré las tareas y hacé ship
