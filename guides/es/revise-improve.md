---
id: revise-improve
title: Revisá, mejorá o editá a mano un documento del spec
summary: Un solo menú reúne las formas en que Claude cambia un borrador — autocrítica, tu feedback, arreglar el formato — y Editar es para lo que escribís vos.
track: howto
order: 5
area: specs
minutes: 3
goto: spec:define
---

Cuando un documento ya tiene un borrador, todas las acciones de Claude sobre él están en un solo menú — **Mejorar con Claude ▾**, en la barra de herramientas de arriba del documento — y el selector de modo de al lado tiene la otra entrada: tu propio teclado.

## Con mi feedback…

1. Abrí **Mejorar con Claude ▾** y elegí **Con mi feedback…**. La barra de aprobación de abajo se convierte en un campo de texto.
2. Decí qué tiene que cambiar, puntualmente: "separá el flujo de exportación en su propia story", "sacá el modo offline".
3. Apretá `Enter` o **Revisar**. Claude aplica cambios puntuales y tiene la indicación de dejar intacto todo lo demás.

Usalo cuando sabés qué está mal.

## Auto-revisión

Elegí **Auto-revisión**. Claude lee el documento como un revisor crítico — criterios no verificables, stories sin criterios, contradicciones, casos borde que faltan; en el plan, ids `AC-n` sin citar, orden de las waves y rutas de archivo inventadas — y edita en el lugar. Lo que solo vos podés decidir va a `## Open Questions` en vez de adivinarse. Su respuesta en el Assistant lista lo que cambió, o dice que el documento ya está sólido.

Usalo cuando sospechás que algo no cierra pero no sabés nombrarlo. En Build la misma idea es **Más ▾ › Mejorar tareas con Claude**, que revisa `tasks.md`.

## Generar tareas

Aparece solo en un plan sin una sección `## Tasks` utilizable, típicamente uno escrito con otra herramienta. Agrega esa sección a partir de los pasos del propio plan y no cambia nada más. La misma acción es el botón lleno de la barra de aprobación; cuando termina, leé las tareas y aprobá.

## Arreglar formato (n)

Aparece solo cuando el chequeo de formato encontró algo mecánico. Le pasa a Claude exactamente esos hallazgos como una revisión puntual.

Ninguna de estas corridas se detiene a hacer preguntas; cada una vuelve con el documento cambiado o confirmado.

## Los skills que lleva una corrida

El pie del menú lista los skills que inyecta toda corrida lanzada desde ahí. En el plan también lista los skills **detectados** por el tema del spec; hacé clic en uno para dejarlo afuera de la próxima corrida, y de nuevo para volver a incluirlo.

## Editar a mano

Elegí **Editar** en el selector de modo, apretá `⌘E`, o hacé doble clic sobre el texto en **Vista previa**. `⌘E` otra vez te devuelve a **Review**. Los cambios se guardan solos mientras escribís.

Usalo para todo lo que arreglás más rápido de lo que tardás en describirlo: un número, un nombre, una oración. No cuesta ninguna corrida.
