---
id: models
title: Elegí tus modelos
summary: Elegí el modelo de cada run, un modelo de planning opcional para redactar, y entendé de dónde salió cada modelo de la lista.
track: howto
order: 1
area: setup
minutes: 3
goto: library:settings
---

Definís qué modelo de Claude corre tu trabajo y, si querés, un segundo para los pasos que son sobre todo pensar.

1. Abrí **Ajustes** y elegí la sección **Modelos**; los pasos de arriba dicen para qué sirve cada opción. La lista de **Modelo** se descubre, no está fija en el código. Apretá el ícono de refrescar al lado del título para volver a buscar; también se vuelve a buscar cuando cambiás de proyecto o guardás o borrás una API key.
2. Leé el chip de cada fila, que dice cómo sabe Octo de ese modelo:
   - **tu cuenta** — Anthropic lo lista para tu clave guardada.
   - **tu Claude Code** — nombrado en tus ajustes de Claude Code (`~/.claude/settings.json`, el `.claude/settings.json` del proyecto o `settings.local.json`) o en `$ANTHROPIC_MODEL`. Así aparecen los alias que el catálogo no conoce.
   - **sin verificar** — un modelo que Octo conoce. Probablemente existe; nadie verificó que tu cuenta pueda usarlo.
3. Elegí uno. Con **Claude en esta computadora** se le pasa al comando `claude` como `--model`, así que los alias que entiende, como `opus` y `sonnet`, también funcionan.
4. En **Modelo para planificar**, dejá **El mismo que el modelo** o elegí un segundo. Se usa para escribir Requirements, el Plan y sus tareas, y para las auditorías. Correr tareas y el Assistant usan siempre el primer modelo.
5. En **Modelo para runs cortos**, dejá **Haiku (por defecto)** o elegí otro. Lo usan solo los runs que escriben una cosa corta y terminan: el resumen de cierre, la descripción de un pull request, el borrador de un ticket y la lista de preguntas abiertas. **El mismo que el modelo** lo desactiva.

## Verificar una API key

El campo de la API key está en el grupo **Conexión** y solo aparece cuando elegís **Anthropic API**. Apretá **Guardar y verificar**: Octo le pregunta a Anthropic qué modelos alcanza la clave y dice **Clave aceptada**, o muestra ahí mismo el error de Anthropic — una clave mala ya no espera a que falle tu primer run.

## Por qué no hay un botón "probar este modelo"

El comando `claude` solo puede verificar un modelo arrancando un run real. Un id equivocado falla rápido y no cuesta nada, pero uno correcto es un pedido en vivo y pago. Probar cada modelo conocido gastaría tus créditos solo para llenar una lista, así que sin API key ves tus ajustes de Claude Code más los modelos que Octo conoce, marcados con honestidad como **sin verificar**.
