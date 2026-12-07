---
id: write-agent
title: Sumá un agente que el router elija
summary: Escribí un agente en .claude/agents cuya descripción gane las tareas de su dominio, y solo esas.
track: howto
order: 2
area: library
minutes: 5
goto: library:agents
---

Un agent es un archivo markdown en `.claude/agents/`, en el formato propio de Claude Code: front matter y después un cuerpo que pasa a ser las instrucciones con las que corre Claude. Para decidir quién corre una tarea, la elección automática lee exactamente dos campos: `name` y `description`.

1. Abrí **Library › Agents** y apretá **Nuevo agent**. Completá **Nombre** y **Descripción — cuándo usarlo**, y después **Crear y editar**. Escribe `.claude/agents/<name>.md` y lo abre en una pestaña del editor:

   ```markdown
   ---
   name: api-expert
   description: Owns the backend API — REST endpoints, route handlers, middleware and auth.
   tools: Read, Write, Edit, Bash, Grep, Glob
   ---

   # api-expert
   ```

2. Escribí el cuerpo en esa pestaña: de qué se ocupa el agent, qué archivos, qué convenciones. Eso es lo que se le dice; no influye en que lo elijan. Para volver más adelante, elegí el agent y apretá **Editar archivo**.
3. Escribí la descripción con las palabras que busca la elección. Las palabras clave de una tarea salen de una lista fija de dominios — frontend, backend, database, test, devops, docs, security, data — y de las palabras que los señalan (`api`, `endpoint`, `schema`, `tailwind`, …). Una palabra fuera de esa lista, como "Stripe", nunca suma. Cada palabra clave encontrada en `name + description` como subcadena es un punto.
4. Dejá afuera las palabras genéricas. A las palabras clave de toda tarea se les suma un conjunto de palabras de implementación (`build`, `code`, `feature`, `app`, `implement`, …). Con dos de esas en tu descripción el agent saca puntaje suficiente en todas las tareas para ganarle directamente a `spec-task-executor`. `app` también coincide dentro de "approved" y "apply".
5. Los agents del proyecto ganan. Un agent del proyecto reemplaza a uno de `~/.claude/agents/` con el mismo nombre, y lleva un pequeño bonus de puntaje sobre los globales.
6. Revisá el resultado. La página del agent muestra **Se elige para**: los pasos para los que se elige solo, y debajo a qué está fijado, con un link a Routing, donde se ponen los pins. Después abrí **Library › Routing**, elegí **Ejecutar una tarea**, y escribí una tarea de tu dominio y una de afuera. Tu agent tiene que ganar la primera y no quedar arriba en la segunda.
7. Para sacar un agent, elegilo y apretá **Borrar**. Pregunta una vez, nombrando el archivo, y sirve para los agents del proyecto y para los de `~/.claude/agents/`.

## Tip

Si sabés qué agent necesita una tarea, salteate el puntaje: escribí `- [ ] T4 @api-expert: …` en la línea de la tarea. Un `@agent` escrito en la tarea le gana a todo lo demás.
