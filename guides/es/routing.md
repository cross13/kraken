---
id: routing
title: Mirá qué agente va a correr un paso, y por qué
summary: Library › Routing muestra la elección automática para cualquier paso o tarea, el puntaje de cada candidato, y es donde se fija un agent.
track: howto
order: 5
area: library
minutes: 4
goto: library:routing
---

Library › Routing está bajo **Avanzado** en la lista de la Library porque no hace falta para usar la app: los agents y skills se eligen solos. Es una vista previa de esa decisión — la misma lógica que usa un run de verdad, sin correr ni cambiar nada — para el día que quieras saber a quién le tocaría una tarea, o por qué siempre le toca al agent equivocado.

1. Abrí **Library › Routing**. En **Probá un paso**, elegí un **Paso**: **Requirements**, **Análisis de bug**, **Plan**, **Ejecutar una tarea**, **Ajustar una tarea**, **Pulido**, **Auditoría** o **Code review**, y un **Tipo de spec**.
2. Para **Ejecutar una tarea** y **Ajustar una tarea**, escribí una línea de tarea real en **Descripción de la tarea**. Los agents se comparan con ese texto.
3. Leé **Qué correría**: el agent, con una etiqueta que dice por qué (**Mejor coincidencia**, **Default de Octo**, **Fijado**, **Claude sin agent**, …), y los **skills sumados al prompt**: el que describe el flujo del spec, el que tiene el formato de ese documento, y uno más si encaja claramente con la tarea.
4. Leé **Qué puntaje sacó cada agent**: las palabras tomadas del paso, y después cada agent instalado que coincidió con alguna, con las palabras que acertó, su chip `proyecto` o `global`, y su puntaje. Los agents del proyecto llevan un bonus de 0.5. Si gana el agent equivocado, sus palabras acertadas te dicen qué palabra sacar de su descripción.
5. Si un paso sigue recibiendo el agent equivocado, abrí **Avanzado** y elegí un agent en **Pins de agents** en vez de **Automático**. Un pin le gana a todo salvo a un `@agent` escrito en la tarea y a un agent que elegiste con **Usar en el Assistant**. Es el único lugar donde se ponen pins; la página de cada agent muestra a qué está fijado y trae un link acá.
6. **Sumar skills a los runs automáticamente**, en la misma sección, enciende o apaga todos los skills automáticos. Los skills que apagaste de a uno aparecen listados debajo.

## Tip

**Restablecer ajustes de routing**, al final de **Avanzado**, vuelve todo a como arrancó — los pins, el interruptor de skills automáticos y la lista de skills que apagaste — y te lo dice antes de hacerlo.
