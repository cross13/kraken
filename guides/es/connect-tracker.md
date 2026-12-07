---
id: connect-tracker
title: Conectá un tracker de tickets
summary: Sumá el servidor de tu tracker a Claude Code, iniciá sesión, elegí el proyecto y revisá qué herramienta llama cada paso.
track: howto
order: 1
area: tickets
minutes: 6
goto: library:tickets
check: tracker
---

Un tracker vinculado a este proyecto, para que Home liste sus tickets abiertos y cada spec mantenga su ticket al día. Octo le habla a un tracker a través de un servidor que sumás a Claude Code (un servidor MCP): los lee de `.mcp.json` y de `~/.claude.json`, incluidas las entradas por proyecto que escribe `claude mcp add`.

1. Abrí **Library › Tickets**. Si todavía no hay ningún servidor configurado, la página muestra el comando exacto para Jira y para cualquier otro tracker, cada uno con **Copiar**. Apretá **Abrir una terminal**, corré el comando en este proyecto, y después apretá **Volver a revisar**.
2. Cada servidor aparece como una pestaña con un **+**; hacé clic en uno para sumarlo como tracker.
3. La línea de arriba siempre dice cuál es el paso siguiente, con su botón. Primero es **Iniciar sesión**: se abre tu navegador y vuelve solo, y la sesión se renueva sola. Si tu admin te dio un token en su lugar, pegalo en **Token, si tenés uno en su lugar** y apretá **Guardar token** — `Bearer …`, `Basic …` o el token solo, guardado cifrado en el llavero de tu sistema.
4. Después la línea de arriba ofrece **Conectar y leer herramientas**. Octo le pregunta al tracker qué sabe hacer y empareja cada cosa que necesita con una herramienta del tracker. Si falla, **Copiar reporte** te da el intercambio completo para pegarlo donde sirva.
5. En **Conectar**, **Qué tipo de tracker** es **Jira** (el servidor propio de Atlassian, cuyas herramientas Octo ya conoce), **Tracker** (tareas con un plan y una lista de criterios) u **Otro** (Octo empareja lo que ofrece el servidor lo mejor que puede). La **Dirección del servidor** sale de tu configuración de Claude Code; cambiarla acá la cambia solo para Octo.
6. En **Elegir dónde**, apretá **Leer la lista** y elegí el **Sitio de Atlassian** o el **Cliente / proyecto**. Sin eso no se puede listar nada. Jira también pide una **Clave del proyecto** — el código corto antes del número de un ticket — que solo hace falta para crear tickets.
7. En **Escribir de vuelta**, tildá **Mantener los tickets al día con los specs**. Cada cambio se muestra tal cual se enviaría, y no se envía nada hasta que lo confirmás.
8. **Avanzado: qué herramienta hace qué** viene cerrado porque se completa solo. Abrilo para ver cada cosa que hace Octo — **Crear ticket**, **Escribir el plan**, **Vincular PR**, **Buscar** y el resto — y la herramienta que llama; cambiá las que estén mal, o poné **— ninguna —**. **Volver a leer las herramientas** también está ahí.

## Tip

Leer las herramientas solo completa los blancos: un emparejamiento que corregiste queda corregido la próxima vez que conectás. La línea de arriba dice **Listo** cuando todo está en su lugar.
