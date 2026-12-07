---
id: code-review-branch
title: Revisá la rama de tu spec
summary: Que el code reviewer lea el diff del branch antes del PR, lo contraste con los criterios del spec y arregles hallazgo por hallazgo.
track: howto
order: 1
area: ship
minutes: 4
goto: spec:build
---

Una revisión de solo lectura de todo lo commiteado en el branch del spec, contrastada con sus requirements y su plan, antes de que nadie más vea el pull request.

1. Abrí **Ship** en el spec. **Code review** es el tercer paso, marcado *opcional*: queda entre **Commit** y **Pull request** y nunca bloquea a ninguno de los dos.
2. Commiteá primero. El review lee el diff commiteado del branch contra su base — el mismo rango que va a mostrar el PR —, así que lo que no commiteaste no entra. Hasta que haya un commit el paso dice que lo está esperando; si no hay nada commiteado, te dice "Todavía no hay nada commiteado en este branch".
3. En el paso **Code review**, apretá **Revisar cambios**. El run va al agente `code-reviewer` y aparece en Activity como cualquier otro. Con **Revisando… detener** lo cancelás.
4. Leé el resumen y los hallazgos, ordenados **Blocker**, **Major**, **Minor**, **Nit**. Cada uno dice archivo y línea.
5. Usá **Abrir archivo** para leer el código, o **Arreglar con Claude** para mandarle ese hallazgo, y solo ese, al Assistant. El prompt le pide a Claude que lea el código primero y que avise si el hallazgo está mal.
6. Cuando el review termina, el paso se pliega a una línea con el conteo — por ejemplo `2 minor · ver`. Hacé clic para volver a leer los hallazgos.
7. Si volvés a commitear, el paso marca el review como **desactualizado — hay commits nuevos** y se vuelve a abrir. Apretá **Revisar de nuevo** para uno nuevo.

El resultado queda en `.octo/specs/<id>/review.md`, así que sobrevive a un reinicio y viaja con el spec.

## Tip

El review es orientativo. Nunca bloquea **Crear pull request**: el paso Pull request solo te avisa **Todavía sin review** o cuántos blockers encontró el último. El reviewer corre con herramientas de solo lectura (Read, Glob, Grep), así que arreglar algo siempre es un paso aparte y explícito.
