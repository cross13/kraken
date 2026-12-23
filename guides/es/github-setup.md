---
id: github-setup
title: Conectá GitHub y abrí un PR
summary: GitHub pasa por tu CLI local gh, sin token guardado; Ship te lleva en orden por Branch, Commit, Code review y Pull request.
track: howto
order: 3
area: ship
minutes: 4
goto: spec:build
---

Todo lo que toca GitHub — pull requests, reviews, encontrar el repo — corre como `gh api …` a través de tu GitHub CLI local. Octo no guarda ningún token de GitHub y actúa con la cuenta que tenga sesión en `gh`.

1. Instalá `gh` desde cli.github.com y corré `gh auth login` en una terminal.
2. Abrí **Ajustes › Repositorio** y buscá el recuadro **GitHub**. Tendría que decir **Connected through gh** con tu usuario. Si no, arreglá `gh` y apretá **Check again**.
3. El repo necesita un remote `origin` de github.com. Sin eso podés commitear local, pero no hay PR para abrir — el paso **Pull request** te lo dice.
4. Terminá un spec y abrí **Ship**. Es una lista de pasos numerados en el orden en que actuás: **Branch**, **Commit**, **Code review** (opcional), **Pull request**, y **Tracker** cuando hay un tracker conectado. Solo un paso por vez tiene el botón lleno; los que siguen dicen qué están esperando, y un paso terminado se pliega a una línea con su resultado. Hacé clic en cualquier paso para volver a abrirlo.
5. **Branch**: si estás en `main` o `master`, apretá **Crear branch feat/…**. Para entregar igual desde el branch por defecto, elegí **Entregar desde main**.
6. **Commit**: el mensaje viene precargado desde el resumen que está al lado de los pasos. La línea de abajo dice qué va a entrar — los archivos en stage, o todos los archivos cambiados cuando no hay nada en stage. Dejá tildado **Hacer push después del commit** para pushear también; el botón pasa a decir **Commit y push**. ⌘⏎ commitea.
7. **Pull request**: elegí el branch base si el sugerido no es el correcto, y tildá **Crear como borrador** si querés un draft. **Escribir resumen** hace que Claude redacte los primeros párrafos a partir de los commits y el diff del branch. Editá el cuerpo si querés y apretá **Crear pull request**: pushea el branch y abre el PR.
8. El paso se pliega a **PR #…** con **Abrir en GitHub** y **Mergear…**. El merge pregunta una vez, ahí mismo, antes de hacer squash y merge.

El branch, el último commit y el link del PR quedan escritos en el spec, así el board y la sincronización con el tracker saben en qué está.

## Tip

Para lo que queda fuera de un spec — pull, push y fetch, cambiar de branch, los PRs de otros — abrí **Repository**: hacé clic en el nombre del branch en la command bar o elegí **Repository** desde ⌘K. Su **PR nuevo** es el mismo formulario que el de Ship, y su caja de commit es la misma que la de Changes y la de Ship.
