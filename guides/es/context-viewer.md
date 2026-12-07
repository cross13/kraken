---
id: context-viewer
title: Mirá qué lleva cada run, y recortalo
summary: Activity › Context mide todo lo que entra en la ventana de Claude antes de tu prompt, lo compara con lo que los runs usaron de verdad y dice dónde recortar.
track: howto
order: 4
area: activity
minutes: 5
goto: activity:context
---

Cada run arranca con texto que no escribiste: lo que el Claude CLI lee por su cuenta (`CLAUDE.md`, sus archivos de memoria, sus tools) y lo que inyecta Octo (steering, el agent, las skills). **Activity › Context** lo mide todo, así que «por qué este run pesa tanto» tiene una respuesta sobre la que podés actuar.

1. Abrí **Activity › Context**. Nada de acá arranca un run: los tamaños salen de los archivos en disco, como estimados (caracteres ÷ 3,5), marcados con `≈`.
2. Leé **La ventana**. La barra de arriba es la ventana entera del modelo, a escala; la barra ancha de abajo es la parte cargada, abierta. Cada segmento está nombrado debajo con su tamaño y quién lo carga: **CLI** u **Octo**. La línea punteada es el 75% de la ventana, donde un run queda cerca de compactar.
3. Elegí un paso — **Chat · Requirements · Plan · Task · Review** — para ver qué suma ese paso: el agent que elegiría el router y las skills que se inyectan con él.
4. Leé **Por paso**. La barra es lo que se carga; la marca es el pico medido de los runs de ese paso; el tramo rayado entre las dos es lo que el run leyó con sus tools. Un tramo rayado largo quiere decir que el costo está en la lectura, no en lo que cargás.
5. Leé **Dónde recortar**. Cada línea con punto naranja es algo que podés cambiar, de mayor a menor ahorro, con un link al archivo o a la sección de Library. Las líneas grises son información.
6. **Fuentes** lista cada archivo con quién lo carga y cuándo. Hacé clic en un nombre para abrir el archivo. Un archivo marcado **cargado dos veces** llega al prompt por dos caminos.
7. **Runs más pesados** aparece cuando ya hay runs medidos. Abrí uno para ver de qué estaba hecho su prompt — steering, skills, agent, tu prompt — y cuánto del pico fue todo lo demás.

## Por qué importa

Lo que se carga en cada run se paga en cada run, y es el mismo texto lo necesite la tarea o no. Un `CLAUDE.md` que creció hasta ser un manual de referencia cuesta más que el CLI entero; pasado a docs de steering en **Claude decides**, el mismo conocimiento cuesta una línea por doc hasta que un run lo pide.
