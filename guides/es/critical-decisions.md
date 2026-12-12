---
id: critical-decisions
title: Leé las Critical Decisions que el build deja en el plan
summary: Cuando una tarea se tiene que desviar del plan, anota la decisión en plan.md — dónde encontrar esas entradas y qué hacer con ellas.
track: howto
order: 3
area: build
minutes: 3
goto: spec:plan
---

El plan se escribe antes que el código, y el código siempre aprende algo que el plan no sabía. En vez de dejar que los dos se separen en silencio, cada corrida de tarea tiene la indicación: si te desviaste de `plan.md`, o tomaste una decisión que el plan no cubre, anotala ahí.

## Qué escribe una tarea

Al final de `plan.md`, bajo `## Critical Decisions`, agrega una entrada como:

```
### Critical Decision — T3: Store the ledger per workspace
- **What**: keyed the version by workspace root, not globally.
- **Why**: a global key upgrades one workspace and silently skips the rest.
- **Affects**: the Affected files row for electron/main.ts.
```

Qué decidió, por qué, y qué archivos o tareas posteriores toca. Una tarea que coincidió con el plan no agrega nada, y ninguna tarea reescribe la sección `## Tasks` del plan. Refinar una tarea terminada con feedback sigue la misma regla.

## Cómo leerlas

1. Abrí el paso **Plan** del spec, pasá a **Editar** (`⌘E`) y bajá hasta el final — o tocá **Leer** y usá el índice **CONTENIDO** para saltar a **Critical Decisions**.
2. Para cada entrada, leé la sección del plan que contradice. Si el plan quedó mal, corregí esa sección — a mano en **Editar**, o con el cuadro de prompt del panel de Claude (**Optimizar con este prompt**) — para que el próximo lector no tenga que reconciliar las dos.
3. Mirá **Affects**. Una decisión que cambia una tarea posterior es la que conviene detectar antes de que esa tarea corra.
4. Corré **Revisar el spec contra el código** desde el menú **Más acciones** (`⋯`): marca las entradas que contradicen el plan de arriba, y los desvíos que ve en el código y nunca se anotaron.

## Tip

Dejá el encabezado `## Critical Decisions` al final del plan aunque esté vacío. El chequeo de formato marca un plan que no lo tiene, y arreglar eso es una de las cosas que hace **Arreglar formato** en el panel de Claude.
