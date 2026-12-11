---
id: approve-and-clarify
title: Revisá los requirements y aclará el plan
summary: Leé los requirements, corregí lo que marca el chequeo de formato, aprobá, contestá las preguntas abiertas en Clarify y aprobá el plan.
track: start
order: 4
area: specs
minutes: 8
goto: spec:plan
check: spec
---

Pasás de un `requirements.md` redactado a un `plan.md` aprobado y un `tasks.md` derivado de él, decidiendo vos lo abierto en vez de dejar que Claude adivine.

El encabezado del spec tiene una sola fila de pasos — **Requirements · Clarify · Plan · Build · Ship**. Un paso terminado muestra un tilde y se puede volver a abrir; uno al que todavía no llegaste se ve atenuado y su tooltip dice qué lo habilita; igual se abre, sobre una pantalla que ofrece mover el spec ahí a mano.

1. Leé los requirements. Un documento redactado se abre en **Review**, que agrupa cada criterio bajo la user story que responde y marca los que no están en forma EARS (la oración `WHEN … THE SYSTEM SHALL …`) o no se pueden verificar. **Editar** es el markdown en sí; `⌘E` alterna entre los dos, y **Leer** abre el documento a pantalla completa.
2. Mirá la izquierda de la barra de aprobación, abajo. Si dice **N problemas de formato**, tocá **mostrar**. Lo marcado `arreglable` tiene una sola respuesta correcta, y **Mejorar con Claude ▾ › Arreglar formato** se lo pasa a Claude como revisión; lo marcado `criterio` lo decidís vos.
3. Para cambiar el borrador, abrí **Mejorar con Claude ▾** en la barra de herramientas: **Auto-revisión** hace que Claude critique y mejore el documento en el lugar, **Con mi feedback…** toma una oración y aplica solo eso.
4. Tocá **Aprobar requirements**, el único botón lleno de la barra de aprobación. Si los requirements tienen preguntas abiertas el botón dice **→ Clarify** y caés ahí; si no hay ninguna dice **→ redactar el plan**: vas directo al paso Plan y una corrida de Claude empieza a escribir `plan.md`.
5. En **Clarify**, cada pregunta es una tarjeta con opciones: hacé clic en una, apretá `1`–`9` para contestar la primera pregunta sin respuesta, usá **Otra…** para escribir la tuya, o **Preguntarle a Claude** para que te recomiende. Después tocá **Aplicar N decisiones y redactar el plan**. Las respuestas se escriben en los requirements como `## Resolved Decisions`, y una corrida de Claude redacta `plan.md`.
6. En un paso **Plan** vacío la barra de aprobación ofrece **Redactar plan con Claude** y, al lado, **Buscar decisiones abiertas primero**: esa le pregunta a Claude qué conviene cerrar antes de planificar y te lleva a Clarify para responderlo. Clarify se puede abrir desde la fila de pasos en cualquier momento; si ahí no hay nada que responder, su único botón lleno es **Redactar el plan**.
7. Revisá `plan.md` en **Review**: cada criterio de aceptación aparece al lado de las partes del plan que lo cumplen. Después tocá **Aprobar plan → Build**.

## Por qué importa

Aprobar el plan escribe `tasks.md` a partir de su sección `## Tasks`. Un plan sin esa sección no se puede aprobar, y la barra de aprobación lo dice ahí mismo; **Generar tareas con Claude** ocupa ahí el lugar de Aprobar. Agrega la sección a partir de lo que dice el plan y deja el resto como está: es lo que necesitás para un plan escrito con otra herramienta y pegado acá. Una corrida del plan que se topa con una decisión sin cerrar escribe sus preguntas y se detiene en vez de adivinar: te lleva a **Clarify**, y una franja ahí dice *Claude se detuvo antes de planificar para hacer N preguntas*. Si una corrida termina sin escribir el plan y sin ninguna pregunta, la barra de aprobación lo dice, y **Redactar plan con Claude** redacta entonces sin frenar.

**Siguiente:** Corré las tareas y hacé ship
