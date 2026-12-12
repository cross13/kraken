---
id: bugfix-spec
title: Arrancá un spec de bugfix en vez de una feature
summary: Describí un bug en Home y Octo abre un spec de bugfix — bugfix.md en lugar de requirements.md, con guardas de regresión incluidas.
track: howto
order: 1
area: specs
minutes: 3
goto: spec:define
---

Un spec de bugfix recorre las mismas tres etapas que una feature, pero su primer documento es `bugfix.md`: una reproducción y un defecto para acotar, no historias para relevar. La etapa se llama **Bug analysis** en vez de **Requirements**.

1. En **Home**, elegí **Hacer un plan**, después **Escribir un requerimiento**, y describí el bug en el cuadro. Octo decide el tipo por las palabras que usás: `bug`, `fix`, `crash`, `error`, `broken`, `regression`, `fail` (o `fails`, `failing`, `failed`), `doesn't work` y `not working` lo vuelven bugfix. Cualquier otra cosa es una feature.
2. Mirá el selector `feature` / `bugfix` debajo del cuadro antes de apretar nada. Si adivinó mal, hacé clic en la otra opción.
3. Apretá **Crear y redactar**, en las acciones de texto que están debajo del botón relleno. El spec se abre en **Bug analysis** con `bugfix.md` como primer documento, y arranca el borrador. **Crear spec** abre el mismo spec vacío; desde ahí, **Redactar con Claude** en el documento vacío arranca el borrador cuando quieras.
4. Dejá que termine el borrador. El run va al agente `bug-analyzer` si lo tenés instalado, lleva la skill `sdd-bugfix` (reproducir, causa raíz, fix mínimo) más `spec-bugfix-format`, y escribe cinco secciones: Reproduction, Current Behavior, Expected Behavior, Unchanged Behavior y Environment.
5. Leé con atención **Unchanged Behavior**. Esas líneas `WHEN … THEN … SHALL CONTINUE TO` son las guardas de regresión, y `sdd-bugfix` le pide al plan que las haga explícitas en `## Verification`.
6. Apretá **Approve bug analysis**. De ahí en más es el loop de siempre: Clarify, `plan.md`, Tasks, Build.

## El camino corto: Bugfix / Hotfix

Cuando el bug no puede esperar aprobaciones, usá el cuarto trabajo de Home. Elegí **Bugfix / Hotfix**, escribí qué se rompió y apretá **Arrancar bugfix** (o `⌘Enter`). Siempre es un spec de bugfix: Claude escribe el análisis del bug y después el plan del arreglo de corrido, sin paradas, y deja el spec en **Build** listo para correr. Ninguno de los dos documentos lo aprobó nadie, así que leé el plan antes de **Run all**.

En **Urgencia**, **Hotfix, en su propia rama** hace lo mismo y antes crea una rama `hotfix/<nombre-corto>` desde la rama base — elegí `main` en **Trabajar en**, arriba del formulario, o en la pregunta que Home hace antes de arrancar, donde **Hacer pull antes** también la pone al día; la línea debajo del botón te lo recuerda si estás en otra. Los cambios sin commitear te acompañan si aplican limpio; si no, git la rechaza — la línea debajo del botón muestra el nombre exacto antes de que aprietes **Arrancar hotfix**. Si git rechaza la rama, Home te dice por qué y la redacción sigue en la rama en la que estabas.

## Tip

Las palabras que detectan el bug son en inglés: "no anda el logout" sale como feature, "logout is broken" sale como bugfix — para eso está el clic en el chip. La vista Review y el format check también funcionan sobre `bugfix.md`; sin historias de usuario para agrupar, Review agrupa los criterios por sección y igual marca lo que no está en EARS o usa palabras que no se pueden testear.
