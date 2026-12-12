---
id: audit-drift
title: Revisá un spec contra el código
summary: Revisar el spec contra el código pone a un agent a comparar requirements, plan, tareas y el código real, y te dice qué dejó de coincidir.
track: howto
order: 4
area: build
minutes: 3
goto: spec:build
---

Los specs y el código se separan: una tarea hace un poco más de lo que decía, un criterio nunca tuvo tarea, el plan dice una cosa y `main.ts` hace otra. **Revisar el spec contra el código** le pide a un agent que encuentre esos huecos y te diga qué paso reabrir.

1. Abrí el spec, en cualquier paso.
2. Abrí el menú **Más acciones** (`⋯`, en el extremo derecho del encabezado del spec) y elegí **Revisar el spec contra el código**. Es de solo lectura.
3. Se abre el Assistant (`⌘J`) y el informe se transmite ahí. La corrida también aparece en la pestaña **Runs** del panel de abajo del editor como `Revisar` más el nombre del spec.
4. Leé el informe. Cubre:
   - criterios de aceptación sin tarea ni implementación que les corresponda;
   - tareas o código sin un requirement que los respalde — scope creep;
   - lugares donde el código contradice al spec, citando `file:line`;
   - una recomendación de qué paso reabrir, si hace falta, y qué cambiar.

   Con el agent `spec-doctor` incluido también compara `plan.md` contra `tasks.md`, verifica las `## Critical Decisions` del plan contra las secciones de arriba, y lista las afirmaciones de Unchanged Behavior sin test de regresión. Los bloqueantes y los detalles vienen por separado.
5. Actuá en consecuencia. Corregí un documento a mano o con el cuadro de prompt de su panel de Claude (**Optimizar con este prompt**); si el código necesita más trabajo, agregá las tareas en **Editar** del paso **Tasks**, o con **Nueva tarea** en Build — y si el spec ya está terminado, usá **Reabrir Build** desde el mismo menú `⋯`.

## Para saber

La revisión no cambia nada. El prompt le indica no editar, y el `spec-doctor` incluido solo tiene `Read`, `Grep` y `Glob`. Si elegiste un agent en el chat con `@`, ese override también vale acá; sin uno, el routing prefiere `spec-doctor`, y después `code-reviewer`. Instalá los defaults desde **Library › Agents** si no está ninguno de los dos.
