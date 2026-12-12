---
id: task-agents
title: Elegí qué agent corre una tarea
summary: Fijá una tarea a un agent con @agent-name en su línea, entendé cómo elige el routing si no lo hacés, y verificá qué corrió.
track: howto
order: 1
area: build
minutes: 3
goto: spec:build
---

Cada tarea corre como su propio agent. Podés nombrarlo en la línea de la tarea, o dejar que el routing elija por el texto de la tarea — y en los dos casos, verificar después qué corrió de verdad.

1. Abrí el paso **Tasks** (entre Plan y Build en la fila de pasos) y pasá a **Editar**.
2. Poné el nombre del agent justo después del id de la tarea: `- [ ] T4 @frontend-expert: add the empty state to the export dialog`. Usá el `name` exacto de un agent de `.claude/agents/` (del workspace o de `~/.claude/agents/`).
3. Abrí el paso **Build** y tocá **Start task**, **Ejecutar wave** o **Run all**. Un `@agent` por tarea le gana a cualquier otra regla.

## Si no fijás ninguno

El routing va en este orden: `@agent` por tarea, después un `@agent` que elegiste en el chat, después un pin definido en **Library › Routing › Advanced**. Si no hay nada de eso, puntúa el nombre y la descripción de cada agent instalado contra el texto de la tarea. Gana una coincidencia fuerte de especialista; si no, corre el `spec-task-executor` incluido; si no, cualquier agent que haya coincidido en algo; si no, el primer agent local del proyecto. Claude genérico solo corre cuando no hay nada instalado. Para probar una oración antes de correrla, escribila en **Library › Routing**.

## Verificá qué corrió

Mientras una tarea corre, su bloque nombra al agent al lado del id de la tarea. Hacé doble clic en una tarea (o **Abrir la tarea** en el panel de la derecha) para abrir su inspector. La sección **Agent** muestra **Nombre**, **Alcance** (`root` para el `.claude/` del workspace, `global`, o `not installed`) y **Routing** (por qué se eligió). **Declarado**, dentro de **Tarea**, muestra el `@agent` que escribiste. Una advertencia arriba te avisa cuando el agent no está instalado, o cuando el routing cayó en Claude genérico.

## Tip

Un error de tipeo en `@agent-name` igual gana el routing; la corrida simplemente no recibe ninguna instrucción de ese agent. La advertencia del inspector es donde eso se detecta.
