---
id: zen-reading
title: Leé un spec a pantalla completa
summary: Leer le da toda la ventana a un documento — una columna, un índice lateral, el atenuado de Foco, los ids al margen y Aprobar al final.
track: howto
order: 4
area: specs
minutes: 2
goto: spec:define
---

**Leer** es el modo de lectura del documento en pantalla (también se lo llama Zen). El encabezado, la barra de herramientas y la barra de aprobación desaparecen; queda el documento en una columna con ancho de lectura.

1. Abrí un documento del spec y tocá **Leer** en la barra de herramientas, `⌘⇧Z`, o **Leer en Zen** desde `⌘K`. El atajo no hace nada mientras estás en **Editar**, donde `⌘⇧Z` es rehacer, y el botón está deshabilitado mientras el documento está vacío.
2. Usá el índice **CONTENIDO** de la izquierda para saltar entre secciones. Sigue tu scroll, así que siempre muestra dónde estás y cuánto falta. En una ventana más angosta se pliega en un desplegable en la barra superior.
3. Alterná **Foco activado** / **Foco desactivado** en la barra superior. Con el foco activado, todas las secciones menos la que estás leyendo se atenúan. **ANCHO** cambia entre columna **Cómodo** y **Amplio**. Las dos elecciones se recuerdan.
4. Leé los ids en el margen izquierdo. `AC-3`, `T1`, la story que responde un criterio y el número de sección van al margen en vez de como chips dentro de la oración, así la prosa se lee como prosa. Pasá el mouse por uno para ver qué representa.
5. Al final aparece una línea como `Fin de plan.md` con la cuenta de secciones, criterios y tareas, y dos botones: **Volver al editor**, y el Aprobar del propio gate (**Aprobar requirements**, **Aprobar plan**). Aprobar ahí avanza el spec igual que la barra de aprobación y cierra el lector.
6. Apretá `Esc` para salir. El flujo de abajo vuelve como lo dejaste.

## Tip

El botón Aprobar solo aparece cuando el documento es el que está en el gate actual. Leer un documento anterior, ya aprobado, te da solo **Volver al editor**.
