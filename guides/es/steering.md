---
id: steering
title: Contale a Claude qué es este proyecto
summary: Escribí el steering una vez y cada run — chat, borradores, tareas, hooks — arranca sabiendo tu stack y tus convenciones.
track: howto
order: 1
area: library
minutes: 6
goto: library:steering
check: steering
---

Los docs de steering son archivos markdown en `.octo/steering/` que se ponen al principio de cada run: el Assistant, la redacción del spec, las tareas y los hooks. Tu stack, tus comandos y tus convenciones se escriben ahí una vez, no en cada prompt.

1. Abrí **Library › Steering**. Si todavía no hay docs, apretá **Instalar o actualizar los defaults de Octo** en la franja de arriba de la Library: entre los otros defaults escribe `product.md`, `tech.md` y `structure.md`, los tres en **Siempre**, y reporta qué instaló.
2. Completalos. Los docs iniciales son títulos y viñetas `- **Label**:` vacías, y Quick Start solo cuenta un doc como hecho cuando dice algo más que eso.
3. Para cualquier otra cosa, apretá **Nuevo doc**, ponele un **Nombre**, una **Descripción** de una línea, y elegí **Cuándo lo recibe un run**:
   - **Siempre** — en todos los runs. Que sean cortos; cuestan tokens en cada llamada.
   - **Para archivos que coincidan** — necesita un **Patrón de ruta** como `src/**/*.tsx`. Solo aplica cuando a un run le pasan rutas que coinciden, que hoy son los hooks disparados por un guardado.
   - **Solo si se pide** — solo si está fijado, o nombrado con `#name` en el Assistant.
   - **Claude decide** — al prompt van solo el nombre y la descripción, como una línea de una lista. El cuerpo no.
4. Elegí **Este proyecto** o **Todos mis proyectos** en **Dónde vive**. El segundo tipo vive en `~/.octo/steering/`.
5. **Guardar cambios** se habilita solo cuando algo cambió. **Borrar** pregunta una vez, nombrando el archivo.
6. Para poner un doc que no está en **Siempre** en todos los runs por un rato, abrilo y apretá **Fijar a todos los runs**. Los pins se guardan por proyecto; **Desfijar** cuando termines.
7. Abrí la pestaña **Qué recibe un run** para ver el texto exacto que recibiría un run. Si tenés un doc **Para archivos que coincidan**, escribí una ruta en el campo para probar el patrón.

Tu `CLAUDE.md` y tu `AGENTS.md` de la raíz aparecen en la lista marcados **no se administra acá**: se incluyen siempre. Con el Claude CLI local, `CLAUDE.md` lo lee el propio CLI, así que Octo no lo agrega una segunda vez. Editalos con **Editar archivo**, que abre el archivo en una pestaña del editor.

## Por qué importa

Nada más llega a todos los runs. Un buen agent o skill solo aplica cuando lo eligen; el steering está ahí haya acertado o no la elección automática, así que es la forma más barata de que Claude deje de adivinar tu comando de tests.
