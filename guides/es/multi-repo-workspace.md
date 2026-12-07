---
id: multi-repo-workspace
title: Trabajar en varios repositorios con un solo spec
summary: Convertí una carpeta en un workspace formado por varios repositorios, para que un plan construya la feature en todos y Ship abra un pull request en cada uno.
track: howto
order: 4
area: setup
minutes: 7
goto: library:settings
check: workspace
---

Terminás con un workspace que contiene, por ejemplo, `api` y `web`, un único spec cuyas tareas corren cada una dentro del repositorio que le corresponde, y al final un branch y un pull request por repositorio.

Un workspace que es un solo repositorio no necesita nada de esto y sigue funcionando igual que antes.

1. Abrí la carpeta que **contiene** los repositorios (**Library › Ajustes › Repositorio › Abrir otra carpeta…**). Esa carpeta recibe su propio `.octo/`, donde viven los specs, hooks y steering de todo el workspace. No hace falta que sea un repositorio git.
2. En **Repositorios de este workspace**, Octo lista los repositorios git que encontró en la carpeta. Revisá el id al lado de cada uno y tocá **Agregar**. El id es el nombre que van a usar las tareas (`[api]`) y no se puede cambiar después. Un repositorio que está en otro lugar del disco se agrega con **Agregar un repositorio…**.
3. Completá la línea debajo de cada repositorio: qué es, en pocas palabras (`API REST (NestJS)`). Claude la lee para decidir dónde va cada parte del trabajo.
4. Escribí los requirements y redactá el plan como siempre. Ahora el plan nombra los archivos como `api/src/…` y cada tarea lleva su repositorio: `- [ ] T1 [api] @backend-expert: …`. Una tarea, un repositorio.
5. Si el format check dice que una tarea **no nombra un repositorio**, abrí la tarea en **Build** y elegí uno de los chips de su panel. Una tarea sin repositorio no corre, y **Run all** no arranca mientras falte alguno.
6. Tocá **Run all**. Cada tarea arranca dentro de su repositorio, con el `CLAUDE.md` de ese repositorio y sus propios agents y skills, y puede leer los demás. Las tareas de repositorios distintos en la misma wave corren a la vez.
7. En **Ship**, los pasos aparecen una vez por cada repositorio que el spec tocó: el mismo nombre de branch en cada uno, su propio commit, un code review opcional y su propio pull request. Cuando hay dos o más pull requests abiertos, tocá **Actualizar N descripciones en GitHub** en **Enlazar los pull requests**, y cada uno lista a los demás. El paso **Tracker** envía al ticket cada branch y cada pull request.

## Dónde se ve cada cosa

**Changes** en la barra lateral y la barra de estado siguen un repositorio a la vez; los chips arriba de Changes lo cambian, y cada chip muestra cuántos archivos sin commitear tiene ese repositorio. **Explorador** marca las carpetas que son repositorios, y **Buscar** busca en todos. **Activity › Reviews** lista los pull requests del repositorio elegido ahí.

## Por qué importa

Un repositorio anidado dentro de otro solo se acepta cuando el de afuera lo ignora (`.gitignore`) o lo tiene como submódulo; si no, un commit en el de afuera se lo tragaría, y Octo lo dice en vez de agregarlo. Un repositorio que solo tiene cambios sin commitear que el spec no hizo aparece al final de Ship y se entrega solo si tocás **incluir**. Quitar un repositorio de la lista nunca toca su carpeta.
