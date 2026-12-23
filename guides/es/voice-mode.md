---
id: voice-mode
title: Decile a Octo qué hacer por voz
summary: Mantené Espacio, decí el trabajo y confirmalo en pantalla antes de que corra nada. Tu voz se transcribe en tu propia computadora.
track: howto
order: 5
area: setup
minutes: 4
goto: library:settings
---

Dictás un comando en vez de hacer clic en Home: un plan, un fix, correr las tareas de un spec, frenar una corrida, abrir una pantalla. Octo responde en voz alta en inglés con una voz británica, sea cual sea el idioma de la interfaz.

## Configuralo una vez

Octo no trae ni un transcriptor ni un modelo, y no manda audio a ningún lado. Usa **whisper.cpp** en tu computadora.

1. Instalalo: `brew install whisper-cpp`.
2. Bajá un archivo de modelo del proyecto whisper.cpp. Usá `ggml-small.bin`: responde en menos de un segundo y entiende bien los comandos en español, cosa que `ggml-base.bin` no hace.
3. Abrí **Ajustes › Voz**. En **Escuchar**, apretá **Elegir…** y seleccioná el archivo de modelo. Un modelo puesto en `~/.octo/voice/` se encuentra solo.
4. En el mismo bloque, elegí el idioma en el que dictás. Con un idioma elegido Octo le dice al transcriptor qué palabras esperar (*plan*, *hotfix*, *T3*), así los comandos cortos salen bien. **Detectar** funciona sin esa ayuda y se equivoca más seguido.
5. La primera vez que hablás, tu sistema pregunta si Octo puede usar el micrófono. Permitilo. **Pedir ahora**, en el mismo bloque, adelanta esa pregunta.

Cada una de las tres líneas de **Escuchar** muestra un tilde cuando está lista. Hasta que estén las tres, el modo voz igual funciona con comandos escritos.

## Dar un comando

1. Apretá **Voz** en la barra de título, o ⌘⇧V.
2. Mantené **Espacio**, hablá y soltá. También podés hacer clic en el orbe: corta solo 1,5 segundos después de que dejás de hablar, y abandona si no decís nada en 5 segundos. Una frase puede durar hasta 45 segundos.
3. Leé lo que Octo entendió:
   - Un comando que solo lee o navega se hace al instante: *«¿Qué está corriendo?»*, *«Pará T3»*, *«Abrí el plan de facturas»*, *«Abrí ajustes»*, *«Buscá el próximo ticket»*, *«Preguntale al Assistant por qué falló el build»*.
   - Un comando que arranca trabajo te espera: *«Armá un plan para exportar las facturas a CSV»*, *«Hacé el plan»* (el plan del spec abierto), *«Ejecutá el plan»*, *«Continuá con la tarea»* (la siguiente tarea), *«Reintentá T3»*, *«Arreglá el login que se cuelga»*, *«Hotfix el login se cuelga»*. El aro alrededor del orbe se pone naranja y la tarjeta **Lo que voy a hacer** muestra el trabajo, la rama y dónde frena.
4. Corregí cualquier palabra mal entendida en el cuadro de texto de la tarjeta. Ese texto se guarda como brief del spec.
5. Confirmá con **Enter**, con el botón lleno o diciendo *«confirmar»*. Descartá con **Esc** o diciendo *«cancelar»*.

## Preguntar cómo está todo

Decí *«Buen día»*, *«Resumen»* o *«¿Cómo estamos?»*. Octo dice la cuenta en una línea y muestra el resumen en **Respuesta**: lo que te espera, lo que está en Build, lo que está corriendo, los tickets abiertos sin plan y lo que está sin commit. No gasta ninguna corrida de Claude. Si lista tickets, podés elegir uno ahí mismo.

## Elegir el próximo ticket

1. Decí *«Buscá el próximo ticket»* o *«¿Qué sigue?»*. Octo le pregunta a tu tracker y lista los tickets abiertos que todavía no tienen spec en **Tickets abiertos sin plan**, numerados. Solo dice cuántos hay; la lista la leés vos.
2. Elegí uno: decí *«el segundo»* o su clave (*«APS 14»*), apretá su número o hacele clic.
3. La tarjeta muestra el ticket y la rama. Confirmá, y Octo redacta los requirements y el plan a partir de ese ticket, y frena en la aprobación del plan.

## Trabajo nuevo: primero el ticket

Con un tracker conectado, un plan para trabajo nuevo pregunta si primero crea su ticket.

1. Decí *«Armá un plan para exportar las facturas a CSV»*.
2. Respondé *«sí»* o *«con ticket»*, o apretá **Redactar primero el ticket**. Para saltear el ticket, decí *«no»* o *«solo el plan»*, o apretá **Solo el plan, sin ticket**. *«Cancelar»* descarta el comando entero.
3. Claude redacta el ticket. La tarjeta muestra el título, la descripción y la llamada exacta a tu tracker.
4. Confirmá. Octo crea el ticket y después redacta los requirements y el plan, vinculados a él.

Si el ticket no se puede redactar o crear, Octo dice por qué y ofrece el plan sin ticket.

## Hablar con Claude

Una frase que no es un comando se le pregunta a Claude: *«¿Cómo maneja las monedas el export?»*, *«¿Qué dejamos a medias?»*. Esa corrida solo lee.

1. Preguntá. Octo dice lo esencial en pocas palabras y muestra la respuesta completa debajo del orbe, en **Respuesta**.
2. Leela ahí. Queda en pantalla mientras das otros comandos, hasta que la cerrás.
3. Trabajá a partir de ella: apretá **Hacer un plan con esto** o decí *«armá un plan con eso»*, y la pregunta y la respuesta pasan a ser el brief de un plan, que se muestra para que lo confirmes y se puede editar antes. **Copiar** deja la respuesta en el portapapeles.
4. Para volver a una respuesta anterior, apretá **Leer la respuesta** debajo de ella en **Últimos comandos**.

Cuando pedís que se haga algo, Claude propone el comando y Octo lo muestra para que lo confirmes como cualquier otro. Apretá **Esc** o empezá a hablar para cortar una respuesta que tarda demasiado.

Toda respuesta hablada son pocas palabras. El detalle siempre está en pantalla: la tarjeta, la lista de tickets o la respuesta.

## Lo que no hace

- Borrar, revertir, mergear y pushear no son comandos de voz. Octo lo dice y no hace nada; eso queda en las pantallas que lo confirman.
- *«Aprobar»* no aprueba. Abre el paso que te espera, y lo aprobás ahí.
- Un plan iniciado por voz usa la rama en la que estás, tal cual. No pide rama base ni hace pull antes, como la compuerta de inicio de Home. Cambiá de rama antes de hablar si eso importa.
- No escucha de fondo. El micrófono se abre cuando mantenés Espacio o hacés clic en el orbe. Con **Conversación** prendida (ver abajo) también se abre solo justo después de que Octo responde, mientras el modo voz está en pantalla.

## La respuesta

En el mismo bloque hay dos opciones más:

- **Conversación** hace que Octo vuelva a escuchar solo después de cada respuesta, así contestás sin tocar una tecla. Deja de escuchar cuando dejás de hablar, o a los 5 segundos de silencio. Está apagada hasta que la prendas.
- El campo de abajo es cómo te trata Octo cada tanto, por ejemplo *sir*. Vacío, no lo hace.

En **Hablar**, en los mismos ajustes, apagás **Leer las respuestas en voz alta** y elegís quién habla. **Probar** dice una frase con lo elegido.

- **Voz del sistema** usa una voz en inglés británico que trae tu computadora; podés elegir otra de las instaladas.
- **Voz local** se sintetiza en tu computadora con el modelo abierto Kokoro. Elegí cuál debajo: **Heart** es la predeterminada y es la voz con la que habla el proyecto OpenJarvis; la lista tiene también sus otras voces estadounidenses y británicas, **Jarvis** (un mayordomo británico más grave y pausado) y cinco voces japonesas. Las respuestas siguen en inglés con cualquiera. Todas son voces sintéticas, no copias de ninguna persona. Octo no las trae. Para instalarlas:
  1. Bajá el paquete *Jarvis LVM* (`broduer/Jarvis` en Hugging Face, unos 130 MB) a `~/.octo/voice/jarvis-lvm`.
  2. En esa carpeta, creá su entorno e instalá lo que necesita. Python 3.10 a 3.12:
     `python3 -m venv .venv && .venv/bin/pip install -r requirements.txt`
  3. Volvé a abrir **Ajustes › Voz**. La opción **Voz local** ya no dice *no instalada*.

  La primera respuesta después de abrir el modo voz puede tardar un par de segundos mientras carga la voz; después una respuesta arranca en más o menos un segundo. Si la voz local falta o falla, la respuesta la dice la voz del sistema.
