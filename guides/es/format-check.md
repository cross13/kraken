---
id: format-check
title: Leé el chequeo de formato antes de aprobar
summary: Una línea en la barra de aprobación cuenta lo que Octo no puede parsear del documento, la lista lo separa en arreglable y criterio, y no cuesta nada.
track: howto
order: 6
area: specs
minutes: 2
goto: spec:define
---

Octo parsea los documentos del spec, no solo los muestra. Un id de tarea en negrita es una tarea que el runner nunca ve; un criterio sin `SHALL` nunca llega a la vista Review. El chequeo de formato detecta eso mientras trabajás.

1. Abrí un documento del spec. Si algo está mal, el lado izquierdo de la barra de aprobación, abajo, dice **N problemas de formato** con un enlace **mostrar**. Si no hay nada ahí, no hay nada que informar.
2. Tocá **mostrar** para abrir la lista arriba de la barra. Cada hallazgo lleva una etiqueta (pasá el mouse para ver qué significa):
   - **arreglable** — hay exactamente una respuesta correcta. Un criterio sin id `AC-n`, una story sin `US-n`, una línea de tarea como `- [ ] **T1**: …`, un plan sin `## Tasks` o sin el encabezado `## Critical Decisions`, una ruta de archivo en una tabla fuera de backticks, un plan que no cita ningún `AC-n`.
   - **criterio** — lo tenés que decidir vos. Un criterio que no está en forma EARS, palabras no verificables como "rápido" o "intuitivo", una story que nada prueba, un criterio que no responde a ninguna story, una tarea que depende de un id que ninguna tarea define.
3. Tocá **Arreglar formato (n)** en el panel de Claude, a la derecha del documento, para pasarle la lista a Claude como una revisión puntual. Lo arreglable va como instrucciones para aplicar en el lugar; lo de criterio también va, marcado como que necesita juicio. Cuando ningún hallazgo es arreglable el botón queda deshabilitado y dice por qué.
4. O arreglalo vos en **Editar** (`⌘E`). La cuenta se actualiza mientras escribís.

Los mensajes de cada hallazgo están en inglés en los dos idiomas: son el mismo texto que se le pasa a Claude.

## Por qué importa

No cuesta nada. Cada hallazgo sale de los mismos parsers con los que el resto de la app lee tus documentos, calculado en la ventana — sin corrida, sin tokens, y no puede inventar una infracción. Un hallazgo bloquea el gate: un plan sin una sección `## Tasks` utilizable, porque aprobarlo dejaría Build vacío. La barra de aprobación muestra ese motivo en lugar de la línea de estado y ofrece **Generar tareas con Claude** en vez de Aprobar.
