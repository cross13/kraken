---
id: first-spec
title: Tu primer spec
summary: Describí el trabajo en Home y obtené un spec con requirements para revisar antes de que se escriba una línea de código.
track: start
order: 3
area: specs
minutes: 4
goto: home
check: spec
---

Escribís una oración en Home y te queda una carpeta de spec en `.octo/specs/<id>/` con un primer documento para leer y aprobar antes de que nada toque tu código.

1. Andá a Home y elegí **Hacer un plan** en la fila de cuatro trabajos de arriba, revisá la rama en **Trabajar en**, arriba del formulario (elegí otra, o escribí un nombre nuevo para crearla), y después **Escribir un requerimiento** (aparece si hay un tracker conectado; sin tracker el cuadro ya está ahí). ⌘K → **New spec…** te lleva directo a ese cuadro. Describí ahí el trabajo. Sé concreto con el comportamiento que querés, no con los archivos. Cuando tocás un botón que arranca el trabajo, Home primero pregunta **¿Desde dónde arranca?**: confirmá la **Rama base** y elegí **Hacer pull antes** para ponerla al día, o **Arrancar como está**. Si el pull falla no arranca nada, y podés resolverlo o **Arrancar sin hacer pull**.
2. Apenas escribís algo, debajo del cuadro aparece un selector `feature` / `bugfix`, adivinado por tus palabras: "bug", "fix", "crash", "arreglar", "falla", "no funciona" y parecidas lo vuelven bugfix. Si adivinó mal, hacé clic en la otra opción. Una feature arranca con `requirements.md`; un bugfix arranca con `bugfix.md` y su primera etapa es **Bug analysis** en vez de **Requirements**. Si escribís `@` elegís el agent que lo redacta.
3. Elegí hasta dónde llegar. El botón relleno es el camino por defecto; los demás son las acciones de texto que tiene debajo:
   - **Hacer el plan** (o `⌘Enter`) crea el spec, redacta el primer documento y después el plan de corrido, y frena en la barra de aprobación del plan. Nada avanza hasta que apruebes el plan.
   - **Crear y redactar** crea el spec, lo abre en su primera etapa y arranca a Claude redactando solo el primer documento a partir de tu texto. Cuando termina el borrador te espera: nada avanza hasta que lo apruebes.
   - **Plan rápido** redacta los requirements y después el plan de corrido, sin paradas de aprobación, y te deja en Build con `tasks.md` ya derivado. Usalo cuando ya sabés las respuestas.
   - **Crear spec** crea el spec y lo abre vacío. No arranca ningún run de Claude. Tu texto queda guardado como brief del spec, y el documento vacío te ofrece **Redactar con Claude**, **Redactar con un prompt** o **Escribirlo a mano** cuando quieras.
4. Para preguntar en vez de crear un spec, apretá **Preguntar**. No se crea ningún spec; el texto va al Assistant (⌘J) como pregunta. El `Enter` solo agrega un renglón: el cuadro es un área de texto.
5. Mientras corre un borrador, una franja arriba del documento avisa que Claude lo está redactando. El documento se recarga desde disco cuando termina el run; el run en sí lo podés seguir en el Assistant.

## Tip

En tus primeros specs, preferí **Crear y redactar**. Frena después del primer documento y deja que la etapa de Plan frene y te haga preguntas, cosa que **Hacer el plan** y **Plan rápido** se saltean a propósito, y te muestra cada una de las aprobaciones alrededor de las que está armado el loop. En el board, debajo de los cuatro trabajos, un spec cuyo documento sigue vacío dice **sin redactar** en su tarjeta; su menú `⋯` lo abre, muestra sus runs o lo borra, con la confirmación ahí mismo.

**Siguiente:** Revisá los requirements y aclará el plan
