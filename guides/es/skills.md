---
id: skills
title: Usá skills, y que valgan lo que cuestan
summary: Las skills se pegan enteras en el system prompt. Sabé cuándo entra cada una y cómo sacar las que no ayudan.
track: howto
order: 3
area: library
minutes: 5
goto: library:skills
---

Un skill es un `SKILL.md` en `.claude/skills/<name>/` (o en `~/.claude/skills/`, para todos los proyectos). Cuando se usa, su cuerpo entero se suma a las instrucciones con las que corre Claude. No es una etiqueta: es parte de lo que Claude lee.

1. Abrí **Library › Skills**. Los skills de Octo salen de **Instalar o actualizar los defaults de Octo**, en la franja de arriba de la Library, que también instala los agents, hooks y docs de steering por defecto y reporta lo que hizo. Para los tuyos, apretá **Nuevo skill**, completá **Nombre** y **Descripción — cuándo aplica**, y apretá **Crear y editar**: el archivo se abre en una pestaña del editor, donde escribís el cuerpo.
2. Cambiá un skill más adelante con **Editar archivo** en su página. **Borrar** elimina la carpeta entera del skill después de preguntar una vez, nombrando la ruta. Los dos sirven para los skills del proyecto y para los de `~/.claude/skills/`.
3. Sabé cómo entra cada uno:
   - **Skill del flujo** — `sdd-feature` o `sdd-bugfix`, según el tipo de spec. Se suma a cada run que redacta un documento o corre una tarea de ese tipo.
   - **Skills de formato** — `spec-requirements-format`, `spec-plan-format`, `spec-tasks-format`, `spec-bugfix-format`. Llevan la forma exacta del documento que la app lee, y van cada vez que ese documento se escribe. Los runs de tareas reciben el de tasks.
   - **Una coincidencia clara** — en un run de tarea, el skill cuyo nombre y descripción mejor encajan con el texto de la tarea, pero solo si coincide en al menos dos palabras. Al redactar un plan, los skills que coinciden aparecen como chips al lado del botón de redactar; hacé clic en uno para dejarlo fuera de ese borrador.
   - **Assistant** — en el Assistant (`⌘J`), empezá un mensaje con `/skill-name` y el cuerpo de ese skill se suma para ese mensaje.
4. Tratá el cuerpo como un costo. Se manda en cada run con el que coincide. Sacá lo que Claude ya sabe y dejá lo que es propio de este proyecto.
5. Para dejar un skill fuera del uso automático, abrilo y hacé clic en **Uso automático: encendido** para que diga **Uso automático: apagado**. Desde ahí se saltea salvo que lo nombres.
6. Para apagar todos los skills automáticos, andá a **Library › Routing › Avanzado** y apagá **Sumar skills a los runs automáticamente**. Dejalo encendido salvo que sepas por qué: sin los skills de formato, los borradores se alejan de la forma que la app sabe leer.

## Tip

Abrí **Quick start guide** desde `⌘K` y bajá hasta **Sharpen your own skills**. Cada skill tuyo (no los incluidos `sdd-` y `spec-`) tiene un botón **Review & improve**: Claude lo revisa contra este repositorio y lo reescribe en su lugar, y te avisa si cree que conviene borrarlo.
