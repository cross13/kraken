---
id: runs-history
title: Mirá, frená y revisá los runs
summary: El panel de abajo del editor muestra cada run en curso con su botón para cancelar, el único control de concurrencia y el historial de todo lo que corrió.
track: howto
order: 1
area: activity
minutes: 3
goto: activity:runs
---

Un solo lugar para "qué está haciendo Claude ahora" y "qué hizo": el **panel** de abajo del editor. Todo run cae ahí — chat, redacción de specs, tareas, reviews, auditorías y hooks — y se abre al lado de lo que estabas leyendo.

1. Apretá ⌘⇧J, o **Runs** al pie de la barra izquierda, o la píldora **N corriendo** de la barra de título cuando hay algo corriendo. El panel se abre en su pestaña **Runs**. La franja de arriba dice **En reposo** o cuántos agents están corriendo, y cuántos slots están en uso.
2. Cada tarjeta bajo **Corriendo** muestra el tipo (**Task**, **Spec**, **Review**…), el id de la tarea, el agent, el spec y el tiempo transcurrido. La **×** de una tarjeta cancela ese run; **Frenar todos** los cancela todos, después de preguntarte una vez.
3. **Máximo de agents en paralelo** (de 1 a 8) limita cuántas tareas de una wave corren a la vez. El chat y la redacción de specs no cuentan. Es el mismo control que está en el board de tareas.
4. **Actividad reciente** lista los runs que terminaron en esta sesión, con estado y duración. Hacé clic en una fila para abrir ese run; el ícono de la papelera limpia la lista.
5. La pestaña **Historial** del panel es el registro permanente de la base de historial: totales, errores, cancelados y duración promedio, con filtro **todos**, **terminados**, **con error** o **cancelados**. Hacé clic en una fila para abrir el run con su prompt y su respuesta completos.
6. **Activity › Analíticas** son los mismos datos por spec: runs, tasa de error y tiempo invertido, un pipeline de dónde está cada spec y, para cada uno, sus runs recientes y la línea de tiempo de avances de fase.

## Tip

Si una wave parece trabada, mirá Runs antes que nada. Una tarea esperando slot no es una tarea fallada, y subir **Máximo de agents en paralelo** lo resuelve en un clic cuando el trabajo de verdad es independiente.
