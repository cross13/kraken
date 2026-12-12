---
id: revise-improve
title: Revisá, mejorá o editá a mano un documento del spec
summary: El panel de Claude al lado de cada documento reúne todas las formas en que Claude lo cambia, un botón cada una, y Editar es para lo que escribís vos.
track: howto
order: 5
area: specs
minutes: 3
goto: spec:define
---

Todas las acciones de Claude sobre un documento están en el panel de Claude — **Claude en Plan**, **Claude en Requirements**, etc. — la columna a la derecha del documento, siempre visible. Cada acción es su propia fila con su propio botón, y cada una es una sola corrida: ninguna aprueba el documento ni arranca otra corrida. El selector de modo de arriba del documento tiene la otra entrada: tu propio teclado.

## Redactar o Regenerar

En un documento vacío la fila es **Redactar**: una corrida lo escribe a partir del paso anterior. El documento vacío también muestra una tarjeta con **Redactar con Claude**, **Redactar con un prompt** y **Escribirlo a mano**; nada arranca solo. Cuando el documento ya tiene contenido la fila pasa a ser **Regenerar**, que lo reescribe desde cero a partir del paso anterior. La versión actual queda guardada en **Versiones**.

## Actualizar desde …

Cambia solo lo que cambió en el paso anterior y deja el resto del documento como está. Usalo después de editar los requirements cuando el plan está casi bien.

## Tu propio prompt

1. Escribí en el cuadro de prompt debajo de las acciones. Decí qué tiene que cambiar, puntualmente: "separá el flujo de exportación en su propia story", "sacá el modo offline".
2. Tocá **Optimizar con este prompt** (o `⌘Enter` en el cuadro). Claude cambia solo lo que pedís y tiene la indicación de dejar intacto todo lo demás. En un documento vacío el botón es **Redactar con este prompt**.

Usalo cuando sabés qué está mal.

## Auto-revisión

Tocá **Auto-revisión**. Claude lee el documento como un revisor crítico — criterios no verificables, stories sin criterios, contradicciones, casos borde que faltan; en el plan, ids `AC-n` sin citar, orden de las waves y rutas de archivo inventadas — y edita en el lugar. Lo que solo vos podés decidir va a `## Open Questions` en vez de adivinarse. Su respuesta en el Assistant lista lo que cambió, o dice que el documento ya está sólido.

Usalo cuando sospechás que algo no cierra pero no sabés nombrarlo. En Build la misma idea es **Más ▾ › Mejorar tareas con Claude**, que revisa `tasks.md`.

## Generar tareas

Solo en `plan.md`. Agrega una sección `## Tasks` a partir de los pasos del propio plan y no cambia nada más — lo que necesitás para un plan escrito con otra herramienta. Cuando el plan no tiene un `## Tasks` utilizable, la misma acción es el botón lleno de la barra de aprobación; cuando termina, leé las tareas y aprobá.

## Buscar decisiones abiertas

En requirements y plan. Claude lista lo que conviene cerrar antes de planificar y te lleva a Clarify para responderlo.

## Arreglar formato (n)

Le pasa a Claude exactamente los hallazgos del chequeo de formato como una revisión puntual. Cuando no hay nada arreglable el botón queda deshabilitado y dice por qué.

Salvo Buscar decisiones abiertas, ninguna de estas corridas se detiene a hacer preguntas; cada una vuelve con el documento cambiado o confirmado.

## Si cambia este paso, y Versiones

**Si cambia este paso** dice qué les hace a los pasos siguientes editar este documento. Cuando los requirements cambian después de escrito el plan (o el `## Tasks` del plan después de `tasks.md`), el paso siguiente muestra un punto naranja quieto en la fila de pasos y una franja arriba del documento con tres opciones iguales: **Regenerar**, **Actualizar solo lo afectado** y **Mantener como está**. Nada se reescribe solo.

**Versiones** lista el documento como estaba antes de cada corrida de Claude. **Restaurar** vuelve a poner una; el texto actual se guarda antes como versión, así que no se pierde nada.

## Los skills que lleva una corrida

El pie del panel lista los skills que inyecta toda corrida lanzada desde ahí. En el plan también lista los skills **detectados** por el tema del spec; hacé clic en uno para dejarlo afuera de la próxima corrida, y de nuevo para volver a incluirlo.

## Editar a mano

Elegí **Editar** en el selector de modo, apretá `⌘E`, o hacé doble clic sobre el texto en **Vista previa**. `⌘E` otra vez te devuelve a **Review**. Los cambios se guardan solos mientras escribís.

Usalo para todo lo que arreglás más rápido de lo que tardás en describirlo: un número, un nombre, una oración. No cuesta ninguna corrida.
