---
id: hooks
title: Hacé que Claude corra solo con eventos de la app
summary: Los hooks son reglas JSON en .octo/hooks/ que arrancan un run de Claude o un comando cuando cambia una spec, una tarea o un wave.
track: howto
order: 4
area: library
minutes: 5
goto: library:hooks
---

Un hook es un archivo JSON en `.octo/hooks/` (o en `~/.octo/hooks/` para todos los proyectos; con el mismo id gana el del proyecto). Cuando pasa su evento, le pide algo a Claude o corre un comando de shell. Los runs de Claude aparecen en History como cualquier otro.

1. Abrí **Library › Hooks**. Para tener los hooks de Octo, apretá **Instalar o actualizar los defaults de Octo** en la franja de arriba de la Library — instala juntos los agents, skills, hooks y docs de steering por defecto y dice cuántos instaló, actualizó o dejó como los editaste. Te quedan tres hooks:
   - **Validate & improve code** — cuando termina una wave; la wave siguiente lo espera. Corre `code-reviewer` para hacer typecheck y aplicar arreglos seguros.
   - **Update CHANGELOG & docs** — cuando se termina un spec.
   - **Audit document format on advance** — cuando un spec pasa a la fase siguiente; viene apagado.
2. La lista está a la izquierda; hacé clic en un hook y su formulario se abre a la derecha. El interruptor de cada fila enciende o apaga el hook.
3. Apretá **Nuevo hook**. O lo describís en **Generar con Claude** y apretás **Generar** — Claude escribe el archivo y se abre en el formulario cuando termina — o completás el formulario vos: **Título** (obligatorio), **Cuándo corre**, **Qué hace** (**Pedirle a Claude** o **Correr un comando de shell**), un **Agent** opcional y **Qué pedirle a Claude**, y después **Crear hook**. El archivo queda así:

   ```json
   {
     "id": "run-tests",
     "title": "Run the tests",
     "trigger": "wave-complete",
     "enabled": true,
     "blocking": true,
     "actionType": "run-command",
     "command": "npm test"
   }
   ```

4. **Cuándo corre** es una de: un spec pasa a la fase siguiente (`spec-advance`), un spec se termina (`spec-done`), una tarea termina (`task-complete`), una wave termina (`wave-complete`), se guarda un archivo del spec en la app (`file-save-in-app`, con un patrón de ruta opcional), o solo cuando apretás **Correr ahora** (`manual`). La misma lista, con los ids, está debajo del formulario.
5. Tildá **Esperarlo antes de que empiece la wave siguiente** cuando **Run all** no tiene que arrancar la wave siguiente hasta que el hook termine. Sin eso el hook corre en segundo plano.
6. **Correr ahora** corre una vez el hook elegido y te dice, ahí mismo, que está corriendo y después si terminó o falló. **Guardar cambios** se habilita solo cuando algo cambió; **Borrar** pregunta una vez, nombrando el archivo.

## Loops

Un hook no puede alimentarse a sí mismo. `file-save-in-app` se dispara con los guardados del editor de la app, que guarda solo mientras escribís, y los runs de hooks escriben a través del comando `claude`, así que lo que edita un hook nunca lo vuelve a disparar. Además, cada hook tiene una pausa de cuatro segundos antes de poder volver a correr.
