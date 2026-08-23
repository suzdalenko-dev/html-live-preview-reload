<p align="center">
  <img src="../images/icon.png" width="144" height="144" alt="Icono de HTML Live Preview & Reload">
</p>

# HTML Live Preview & Reload

Previsualiza archivos locales junto a tu código o en el navegador del sistema, mediante una dirección HTTP local segura y con recarga automática.

[English](../README.md) · **Español**

## Funciones principales

- **HTML en paralelo con el editor** para programar y ver el resultado al mismo tiempo.
- **Apertura en el navegador real** con la misma URL local en Chrome, Edge, Firefox, Brave o el navegador predeterminado.
- **Recarga automática** al cambiar HTML, CSS, JavaScript, imágenes u otros archivos del proyecto.
- **Más que HTML**: intenta mostrar carpetas, texto, código fuente, imágenes, SVG, audio, vídeo y PDF.
- **Varios proyectos**: inicia un servidor independiente por raíz y busca automáticamente un puerto libre.
- **Rutas protegidas**: escucha en `127.0.0.1` e impide acceder fuera de la raíz publicada.
- **JavaScript puro**: tanto la extensión como el servidor local están escritos en JavaScript.

## Inicio rápido

1. Abre una carpeta de confianza en VS Code.
2. Selecciona un HTML —o cualquier otro archivo local— en el editor o Explorador.
3. Pulsa `Alt+L` y después `Alt+P` para verlo en paralelo, o `Alt+L` y después `Alt+B` para abrirlo en tu navegador.

También puedes hacer clic derecho dentro del editor o sobre un archivo/carpeta en el Explorador, abrir **HTML Live Preview & Reload** y elegir **Iniciar servidor HTML Live**, **Abrir vista previa en paralelo** o **Abrir vista previa en el navegador**.

## Teclas rápidas

La extensión reserva el prefijo poco habitual `Alt+L` (Live) para reducir conflictos con las teclas habituales de búsqueda, captura, compilación y navegación de VS Code.

| Acción | Windows / Linux | macOS |
|---|---|---|
| Abrir la vista previa junto al editor | `Alt+L` y después `Alt+P` | `⌥L` y después `⌥P` |
| Abrir en el navegador del sistema | `Alt+L` y después `Alt+B` | `⌥L` y después `⌥B` |
| Recargar la vista previa activa | `Alt+L` y después `Alt+R` | `⌥L` y después `⌥R` |

Si otra extensión utiliza alguna combinación, abre **Preferencias: Abrir métodos abreviados de teclado**, busca `HTML Live Preview` y asígnale las teclas que prefieras.

## Archivos compatibles

| Tipo | Comportamiento |
|---|---|
| HTML / HTM / XHTML | Se representa como web y se inyecta en memoria el cliente de recarga |
| Carpetas | Abre `index.html` / `index.htm` o muestra un listado navegable |
| CSS, JavaScript, JSON, XML, SQL, Markdown, logs y código | El navegador los presenta como texto |
| PNG, JPEG, GIF, WebP, AVIF, BMP, ICO y SVG | Se muestran con el visor de imágenes del navegador |
| PDF, audio y vídeo | Se transmiten con rangos de bytes para el visor multimedia del navegador |
| Office, archivos comprimidos y binarios desconocidos | Se publican con un MIME correcto o genérico; el navegador decide si puede mostrarlos o descargarlos |

Es un servidor de archivos estáticos: no ejecuta PHP, Python, Node.js, consultas SQL ni código de backend.

## Teclas y comandos disponibles

Abre la paleta (`Ctrl+Shift+P` / `⇧⌘P`) y busca **HTML Live Preview & Reload**.

| Comando | Función |
|---|---|
| Iniciar servidor HTML Live | Inicia el servidor local sin obligar a abrir una vista previa |
| Abrir vista previa en paralelo | Abre una pestaña con navegador integrado junto al editor |
| Abrir vista previa en el navegador | Abre el archivo seleccionado en el navegador predeterminado |
| Actualizar vista previa | Recarga la vista integrada activa |
| Copiar URL de la vista previa | Copia la dirección local actual |
| Mostrar servidores de vista previa activos | Permite abrir, copiar o detener un servidor |
| Detener el servidor de vista previa actual | Detiene el servidor asociado al archivo actual |
| Detener todos los servidores de vista previa | Detiene todos los servidores de la extensión |

## Ajustes

| Ajuste | Valor inicial | Descripción |
|---|---:|---|
| `htmlLivePreviewReload.startingPort` | `3001` | Primer puerto local; si está ocupado se prueba el siguiente |
| `htmlLivePreviewReload.reloadMode` | `onSave` | `onSave`, `onType` u `off` |
| `htmlLivePreviewReload.reloadDelay` | `150` | Espera en milisegundos antes de recargar |
| `htmlLivePreviewReload.serverRoot` | vacío | Carpeta opcional relativa a la raíz del proyecto |
| `htmlLivePreviewReload.excludeDirectories` | `.git`, `node_modules` | Directorios ignorados por la recarga automática |

Ejemplo:

```json
{
  "htmlLivePreviewReload.reloadMode": "onType",
  "htmlLivePreviewReload.reloadDelay": 250,
  "htmlLivePreviewReload.serverRoot": "public"
}
```

## Seguridad y privacidad

- Los servidores escuchan únicamente en `127.0.0.1`, nunca en las interfaces de red.
- La ruta real solicitada debe permanecer dentro de la raíz configurada, incluso mediante enlaces simbólicos.
- Se requiere la confianza del espacio de trabajo porque el HTML y JavaScript previsualizados se ejecutan en un navegador.
- La extensión no utiliza analítica, telemetría, cuentas ni servicios remotos.

Previsualiza únicamente código en el que confíes: una página local puede ejecutar JavaScript y realizar las conexiones que permita el navegador.

## Desarrollo y empaquetado

```bash
npm install
npm run check
npm run package:vsix
```

Pulsa `F5` para abrir el host de desarrollo. El empaquetado crea `html-live-preview-reload-0.1.0.vsix`, instalable desde **Extensiones: Instalar desde VSIX...**.

`F5` ejecuta una vez la tarea `npm: compile` y después inicia el host de desarrollo. Ya no espera al observador permanente de webpack. Para compilar continuamente mientras programas, ejecuta `npm run watch` en otro terminal.

Si VS Code todavía recuerda la antigua tarea previa `npm: watch` después de actualizar el repositorio, ejecuta **Tareas: Terminar tarea**, después **Desarrollador: Recargar ventana** y vuelve a pulsar `F5`.

## Licencia

[MIT](../LICENSE) © 2026 Alexey Suzdalenko.
