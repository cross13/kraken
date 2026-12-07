---
id: review-view
title: Revisá un spec con la vista Review
summary: Review contesta la pregunta del gate en cada documento — si los criterios se pueden planear y si el plan los cubre a todos.
track: howto
order: 3
area: specs
minutes: 4
goto: spec:plan
---

Un documento del spec tiene dos modos, que se cambian en la barra de herramientas de arriba o con `⌘E`: **Editar** y **Review**. Un documento con contenido se abre en Review — también apenas Claude termina de redactarlo — y uno vacío se abre en Editar. Review le hace una pregunta distinta a cada archivo. (Mientras los requirements no tienen criterios de aceptación, el segundo modo se llama **Vista previa** y muestra el documento en tarjetas por sección.)

## En requirements.md

1. Abrí el paso **Requirements**. La línea de arriba dice **Listo para planificar**.
2. Primero están las user stories, cada una con la cuenta de sus criterios. Una story que dice **sin criterios** es una que nada va a probar, así que Build la va a dejar caer en silencio.
3. Hacé clic en una story para ver solo los criterios que la responden, o en un criterio para revisarlo. Cada uno se clasifica por su forma EARS (WHEN / THEN, WHILE / SHALL, IF / THEN, WHERE / SHALL) o se marca **no es EARS**, y palabras como "rápido", "intuitivo" o "robusto" se marcan como no verificables. Pasá el mouse por una insignia como `AC-3`, `US-2` o **EARS** para ver qué significa.
4. Tocá **Para revisar** para listar solo los marcados: no EARS, no verificables, o que no responden a ninguna story.

En un panel angosto las stories se apilan arriba de los criterios en vez de ir al lado, así nada se desplaza hacia los costados.

## En plan.md

1. Abrí el paso **Plan**. La línea **Cobertura** cuenta los criterios como confirmados, inferidos y sin cubrir.
2. Hacé clic en un criterio. Las secciones del plan que lo cumplen se iluminan, y la tarjeta lista sus secciones del **plan**, sus **tareas** y sus **archivos**. Hacé clic en un archivo para abrirlo.
3. Usá **Sin cubrir** para ver los criterios a los que no llega ninguna tarea, e **Inferidos** para ver las suposiciones.

## Por qué importa

La cobertura solo es *confirmada* cuando el plan escribe el id — `AC-3` en una sección o en la línea de una tarea. Sin eso, Review empareja por vocabulario compartido, que es una suposición y puede fallar. Si el plan no cita nada, **Mejorar con Claude ▾ › Auto-revisión** agrega las citas `AC-n` que faltan en las secciones y tareas que ya los cumplen.
