---
id: waves-concurrency
title: Corré waves en paralelo sin que se pisen
summary: Las tareas de una wave corren a la vez como agents separados — mantenelas disjuntas, definí cuántas van juntas y sabé qué frena una falla.
track: howto
order: 2
area: build
minutes: 4
goto: activity:runs
---

Una wave es un grupo de tareas bajo un mismo encabezado `## Wave n` o `### Wave n`. Sus tareas corren a la vez, hasta el límite de paralelismo de más abajo, cada una como su propia corrida de Claude, y una wave solo se puede correr cuando todas las tareas de las waves anteriores están hechas.

1. Antes de correr nada, leé las waves en el tablero de tareas del paso **Build**. Dos tareas de la misma wave que tocan el mismo archivo se van a pisar. Mové una a la wave siguiente, o unilas en una sola tarea. Una tarea también puede esperar a otra con `(depends on T2)` en su línea.
2. Definí cuántas tareas corren a la vez: **Más ▾ › Agents en paralelo** (− / +) en el encabezado de Build, o **Max parallel agents** en la pestaña **Runs** del panel de abajo del editor. Son el mismo ajuste, de 1 a 8, y se guarda. Solo cuentan las corridas de tareas; el chat y la redacción del spec no ocupan lugar.
3. Tocá **Ejecutar wave** en el encabezado de una wave, o **Run all** para correr todas las waves que faltan en orden.
4. Mirá los bloques: cada uno en curso muestra el tiempo que lleva y las últimas líneas de lo que hace su corrida. Una tarea lista mientras todos los lugares están ocupados dice **En cola**. La pestaña **Runs** del panel muestra las mismas corridas de todos los specs, con cancelar por corrida y **Stop all**.

## Cuando una tarea falla

El resto de su wave sigue corriendo. Pero la wave siguiente queda bloqueada, porque la tarea que falló no está tildada, y los hooks `wave-complete` de la wave no se disparan. **Run all** se detiene después de la tanda que falló y dice qué tarea fue. Arreglala y volvé a correr; las tareas tildadas se saltean.

## Hooks bloqueantes

Entre waves, **Run all** dispara los hooks `wave-complete`. Si uno está marcado **Blocking (autopilot waits for it)** en su editor de hook — el `code-validate-improve` incluido lo está — la wave siguiente lo espera. Un cartel lo avisa, con **Unblock** para cancelar el hook y seguir, y **Detener Run all** para frenar.
