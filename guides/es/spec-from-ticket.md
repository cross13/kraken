---
id: spec-from-ticket
title: Arrancá un spec desde un ticket
summary: Elegí trabajo abierto en la Entrada de Home, leelo sin crear nada y arrancá un spec con Plan o Plan rápido.
track: howto
order: 2
area: tickets
minutes: 3
goto: home
---

Un spec cuyo brief es el ticket que alguien ya escribió, vinculado a ese ticket desde el momento en que existe.

1. Primero conectá un tracker y activá su sincronización. Home muestra el panel **Entrada** solo si hay al menos un tracker habilitado; un board vacío te ofrece **Conectar un tracker** como atajo a **Library › Tickets**.
2. Entrada tiene un carril por tracker, cada uno con su marca, con los tickets abiertos. Los que ya tienen spec van al carril **Ya con spec**, cerrado por defecto; si hacés clic en uno, abre su spec. Si un tracker no se puede leer, el panel muestra el error del propio tracker con **Reintentar**. El cuadro **Buscar un ticket**, arriba de los carriles, busca en los propios trackers por clave o por palabras — encuentra un ticket que no está en la lista, también los cerrados — y Esc lo limpia.
3. Para leer un ticket sin arrancar nada, hacé clic en su fila. El panel lateral muestra la descripción, el plan que ya tenga el ticket, criterios y comentarios. Leer no crea nada.
4. Para arrancar desde la Entrada, usá los dos botones de la fila — el panel lateral termina con los mismos dos. Los dos preguntan antes la **Rama base** y si **Hacer pull antes**; si el pull falla, no se crea nada:
   - **Plan** crea el spec, carga sus documentos desde el ticket y para en cada aprobación.
   - **Plan rápido** redacta requirements y plan de corrido, sin paradas, y queda listo para correr.
5. O arrancá desde arriba de Home: elegí **Hacer un plan** y quedate en **Desde un ticket**. La lista trae los tickets abiertos que todavía no tienen spec, con un cuadro que los filtra y además busca en los trackers uno que no esté en la lista. **Hacer el plan de KEY** carga y vincula el spec, redacta el primer documento y después el plan, y frena en la barra de aprobación del plan; **Abrir sin redactar** solo crea el spec desde el ticket.
6. Cuando el plan ya está escrito en el ticket, ejecutalo en vez de redactarlo de nuevo: elegí **Ejecutar un plan** y pasá a **Desde un ticket**. Cada ticket abierto sin spec dice qué trae — sus tareas y waves, **plan sin aprobar** o **sin plan** — leído del plan de la tarea del tracker o, en Jira, del sub-task *Plan* del ticket o del comentario donde se publicó el plan. **Leer el plan** abre el ticket. **Ejecutar KEY** crea el spec desde el ticket, copia el plan y arranca Build; a un plan sin lista de tareas primero le corre una sola pasada que agrega las waves y no cambia nada más. Un plan que el tracker no aprobó abre en su barra de aprobación, y un ticket sin plan ofrece **Hacer el plan de KEY**.
7. ¿Todavía no hay ticket? **Crear un ticket**, el primer trabajo, lo escribe: contá el pedido, apretá **Redactar ticket**, editá el título, la descripción y el tipo que escribió Claude, desplegá la línea que está arriba del botón para ver la llamada exacta y apretá **Crear en …**. Cuando existe, **Hacer el plan de KEY** sigue desde ahí.
8. A medida que el spec avanza — plan aprobado, rama creada, PR abierto, tareas terminadas — el panel **Tracker**, en el costado del spec y en Ship, lista lo que se le debe al ticket. Desplegá uno para ver la llamada exacta con sus argumentos y apretá **Send to the tracker**. En Jira, un plan aprobado se propone como **sub-tarea** del ticket; el preset tracker lo escribe como el plan de la tarea.

## Por qué importa

No se escribe nada en un board que comparte tu equipo hasta que viste la llamada literal. Lo pendiente sale del estado del propio spec, así que cerrar la app no pierde nada y nada se manda dos veces.
