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
2. Entrada tiene un carril por tracker, cada uno con su marca, con los tickets abiertos. Los que ya tienen spec van al carril **Ya con spec**, cerrado por defecto; si hacés clic en uno, abre su spec. Si un tracker no se puede leer, el panel muestra el error del propio tracker con **Reintentar**.
3. Para leer un ticket sin arrancar nada, hacé clic en su fila. El panel lateral muestra la descripción, el plan que ya tenga el ticket, criterios y comentarios. Leer no crea nada.
4. Para arrancar desde la Entrada, usá los dos botones de la fila — el panel lateral termina con los mismos dos:
   - **Plan** crea el spec, carga sus documentos desde el ticket y para en cada aprobación.
   - **Plan rápido** redacta requirements y plan de corrido, sin paradas, y queda listo para correr.
5. O arrancá desde arriba de Home: elegí **Hacer un plan** y quedate en **Desde un ticket**. La lista trae los tickets abiertos que todavía no tienen spec, con un cuadro para filtrarlos. **Hacer el plan de KEY** carga y vincula el spec, redacta el primer documento y después el plan, y frena en la barra de aprobación del plan; **Abrir sin redactar** solo crea el spec desde el ticket.
6. ¿Todavía no hay ticket? **Crear un ticket**, el primer trabajo, lo escribe: contá el pedido, apretá **Redactar ticket**, editá el título, la descripción y el tipo que escribió Claude, desplegá la línea que está arriba del botón para ver la llamada exacta y apretá **Crear en …**. Cuando existe, **Hacer el plan de KEY** sigue desde ahí.
7. A medida que el spec avanza — plan aprobado, rama creada, PR abierto, tareas terminadas — el panel **Tracker**, en el costado del spec y en Ship, lista lo que se le debe al ticket. Desplegá uno para ver la llamada exacta con sus argumentos y apretá **Send to the tracker**. En Jira, un plan aprobado se propone como **sub-tarea** del ticket; el preset tracker lo escribe como el plan de la tarea.

## Por qué importa

No se escribe nada en un board que comparte tu equipo hasta que viste la llamada literal. Lo pendiente sale del estado del propio spec, así que cerrar la app no pierde nada y nada se manda dos veces.
