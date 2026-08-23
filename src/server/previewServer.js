'use strict';

const { createReadStream } = require('node:fs');
const { readFile, readdir, stat } = require('node:fs/promises');
const { createServer } = require('node:http');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { URL } = require('node:url');
const {
  getContentDescriptor,
  isHtmlFile
} = require('../core/contentTypes');
const {
  escapeHtml,
  escapeHtmlAttribute
} = require('../core/html');
const {
  resolveRealPathInsideRoot,
  resolveRequestPath
} = require('../core/pathSecurity');
const { listenOnAvailablePort } = require('../core/portFinder');
const { parseByteRange } = require('../core/range');
const { LiveReloadHub } = require('./liveReloadHub');

const internalRoute = '/_html-live-preview-reload';
const clientRoute = `${internalRoute}/client.js`;
const eventsRoute = `${internalRoute}/events`;
const clientMarker = 'data-html-live-preview-reload-client';

class PreviewServer {
  #getUnsavedContent;
  #host;
  #liveReloadHub = new LiveReloadHub();
  #log;
  #port;
  #rootPath;
  #server;
  #startingPort;

  constructor(options) {
    this.#rootPath = path.resolve(options.rootPath);
    this.#startingPort = options.startingPort;
    this.#host = options.host ?? '127.0.0.1';
    this.#getUnsavedContent = options.getUnsavedContent;
    this.#log = options.log ?? (() => undefined);
  }

  get host() {
    return this.#host;
  }

  get isRunning() {
    return this.#server !== undefined && this.#port !== undefined;
  }

  get port() {
    if (this.#port === undefined) {
      throw new Error('The preview server has not been started.');
    }

    return this.#port;
  }

  get rootPath() {
    return this.#rootPath;
  }

  get localOrigin() {
    return `http://${this.host}:${this.port}`;
  }

  async start() {
    if (this.isRunning) {
      return;
    }

    const listeningServer = await listenOnAvailablePort(
      () => createServer((request, response) => {
        this.#handleRequest(request, response).catch((error) => {
          this.#log(`Request failed: ${formatError(error)}`);

          if (!response.headersSent) {
            this.#sendError(response, 500, 'Internal server error');
          } else if (!response.writableEnded) {
            response.end();
          }
        });
      }),
      {
        host: this.#host,
        startingPort: this.#startingPort
      }
    );

    this.#server = listeningServer.server;
    this.#port = listeningServer.port;
    this.#log(`Server started at ${this.localOrigin} (root: ${this.rootPath})`);
  }

  getLocalUrl(absolutePath) {
    const relativePath = path.relative(this.#rootPath, path.resolve(absolutePath));

    if (
      relativePath === '..' ||
      relativePath.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relativePath)
    ) {
      throw new Error('The requested file is outside the preview server root.');
    }

    const encodedPath = relativePath === ''
      ? '/'
      : `/${relativePath
          .split(path.sep)
          .map((segment) => encodeURIComponent(segment))
          .join('/')}`;

    return `${this.localOrigin}${encodedPath}`;
  }

  reload(reason, changedPath) {
    this.#liveReloadHub.broadcast({
      changedPath,
      reason,
      timestamp: Date.now()
    });
  }

  async stop() {
    this.#liveReloadHub.dispose();

    const server = this.#server;
    this.#server = undefined;
    this.#port = undefined;

    if (server === undefined) {
      return;
    }

    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error !== undefined) {
          reject(error);
          return;
        }

        resolve();
      });
      server.closeAllConnections();
    });

    this.#log(`Server stopped (root: ${this.rootPath})`);
  }

  async #handleRequest(request, response) {
    const method = request.method ?? 'GET';

    if (method !== 'GET' && method !== 'HEAD') {
      response.setHeader('Allow', 'GET, HEAD');
      this.#sendError(response, 405, 'Method not allowed');
      return;
    }

    const requestUrl = new URL(request.url ?? '/', this.localOrigin);
    this.#log(`${method} ${requestUrl.pathname}`);

    if (requestUrl.pathname === eventsRoute) {
      if (method === 'HEAD') {
        response.writeHead(200, {
          'Cache-Control': 'no-cache, no-transform',
          'Content-Type': 'text/event-stream; charset=utf-8'
        });
        response.end();
        return;
      }

      this.#liveReloadHub.addClient(request, response);
      return;
    }

    if (requestUrl.pathname === clientRoute) {
      this.#sendBuffer(
        request,
        response,
        Buffer.from(clientScript, 'utf8'),
        'text/javascript; charset=utf-8',
        method
      );
      return;
    }

    if (requestUrl.pathname.startsWith(`${internalRoute}/`)) {
      this.#sendError(response, 404, 'Not found');
      return;
    }

    const candidatePath = resolveRequestPath(
      this.#rootPath,
      requestUrl.pathname
    );

    if (candidatePath === undefined) {
      this.#sendError(response, 400, 'Invalid path');
      return;
    }

    let candidateStats;

    try {
      candidateStats = await stat(candidatePath);
    } catch (error) {
      if (isFileNotFoundError(error)) {
        this.#sendError(response, 404, 'File not found');
        return;
      }

      throw error;
    }

    const realCandidatePath = await resolveRealPathInsideRoot(
      this.#rootPath,
      candidatePath
    );

    if (realCandidatePath === undefined) {
      this.#sendError(response, 403, 'Access denied');
      return;
    }

    if (candidateStats.isDirectory()) {
      await this.#serveDirectory(
        request,
        response,
        realCandidatePath,
        requestUrl,
        method
      );
      return;
    }

    if (!candidateStats.isFile()) {
      this.#sendError(response, 415, 'Unsupported filesystem entry');
      return;
    }

    await this.#serveFile(
      request,
      response,
      realCandidatePath,
      candidateStats,
      method
    );
  }

  async #serveDirectory(request, response, directoryPath, requestUrl, method) {
    if (!requestUrl.pathname.endsWith('/')) {
      response.writeHead(308, {
        Location: `${requestUrl.pathname}/${requestUrl.search}`
      });
      response.end();
      return;
    }

    for (const indexName of ['index.html', 'index.htm']) {
      const indexPath = path.join(directoryPath, indexName);

      try {
        const indexStats = await stat(indexPath);

        if (indexStats.isFile()) {
          const realIndexPath = await resolveRealPathInsideRoot(
            this.#rootPath,
            indexPath
          );

          if (realIndexPath === undefined) {
            this.#sendError(response, 403, 'Access denied');
            return;
          }

          await this.#serveFile(
            request,
            response,
            realIndexPath,
            indexStats,
            method
          );
          return;
        }
      } catch (error) {
        if (!isFileNotFoundError(error)) {
          throw error;
        }
      }
    }

    const entries = await readdir(directoryPath, { withFileTypes: true });
    const listingHtml = this.#createDirectoryListing(
      directoryPath,
      requestUrl.pathname,
      entries
    );

    this.#sendBuffer(
      request,
      response,
      Buffer.from(injectClientScript(listingHtml), 'utf8'),
      'text/html; charset=utf-8',
      method
    );
  }

  async #serveFile(request, response, filePath, fileStats, method) {
    const descriptor = getContentDescriptor(filePath);
    let unsavedContent;

    if (this.#getUnsavedContent !== undefined) {
      try {
        unsavedContent = await this.#getUnsavedContent(filePath);
      } catch (error) {
        this.#log(`Could not read unsaved content: ${formatError(error)}`);
      }
    }

    if (unsavedContent !== undefined || isHtmlFile(filePath)) {
      const originalContent = unsavedContent === undefined
        ? await readFile(filePath)
        : Buffer.isBuffer(unsavedContent)
          ? unsavedContent
          : Buffer.from(unsavedContent, 'utf8');
      const responseContent = isHtmlFile(filePath)
        ? Buffer.from(injectClientScript(originalContent.toString('utf8')), 'utf8')
        : originalContent;

      this.#sendBuffer(
        request,
        response,
        responseContent,
        descriptor.mimeType,
        method,
        path.basename(filePath)
      );
      return;
    }

    const parsedRange = parseByteRange(request.headers.range, fileStats.size);

    if (parsedRange === 'invalid') {
      response.writeHead(416, {
        'Content-Range': `bytes */${fileStats.size}`
      });
      response.end();
      return;
    }

    const start = parsedRange?.start ?? 0;
    const end = parsedRange?.end ?? Math.max(fileStats.size - 1, 0);
    const contentLength = fileStats.size === 0 ? 0 : end - start + 1;
    const statusCode = parsedRange === undefined ? 200 : 206;

    response.writeHead(statusCode, {
      ...createCommonHeaders(descriptor.mimeType, path.basename(filePath)),
      'Accept-Ranges': 'bytes',
      'Content-Length': contentLength,
      ...(parsedRange === undefined
        ? {}
        : { 'Content-Range': `bytes ${start}-${end}/${fileStats.size}` })
    });

    if (method === 'HEAD' || fileStats.size === 0) {
      response.end();
      return;
    }

    await pipeline(createReadStream(filePath, { start, end }), response);
  }

  #sendBuffer(request, response, content, contentType, method, fileName) {
    const parsedRange = parseByteRange(request.headers.range, content.byteLength);

    if (parsedRange === 'invalid') {
      response.writeHead(416, {
        'Content-Range': `bytes */${content.byteLength}`
      });
      response.end();
      return;
    }

    const selectedContent = parsedRange === undefined
      ? content
      : content.subarray(parsedRange.start, parsedRange.end + 1);

    response.writeHead(parsedRange === undefined ? 200 : 206, {
      ...createCommonHeaders(contentType, fileName),
      'Accept-Ranges': 'bytes',
      'Content-Length': selectedContent.byteLength,
      ...(parsedRange === undefined
        ? {}
        : {
            'Content-Range':
              `bytes ${parsedRange.start}-${parsedRange.end}/${content.byteLength}`
          })
    });

    response.end(method === 'HEAD' ? undefined : selectedContent);
  }

  #sendError(response, statusCode, message) {
    const content = Buffer.from(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${statusCode} ${escapeHtml(message)}</title>
  <style>
    body { font: 16px system-ui, sans-serif; margin: 3rem; color: #24292f; }
    code { background: #f6f8fa; border-radius: 4px; padding: .2rem .4rem; }
  </style>
</head>
<body>
  <h1>${statusCode}</h1>
  <p>${escapeHtml(message)}</p>
</body>
</html>`, 'utf8');

    response.writeHead(statusCode, {
      ...createCommonHeaders('text/html; charset=utf-8'),
      'Content-Length': content.byteLength
    });
    response.end(content);
  }

  #createDirectoryListing(directoryPath, requestPathname, entries) {
    const sortedEntries = [...entries].sort((left, right) => {
      if (left.isDirectory() !== right.isDirectory()) {
        return left.isDirectory() ? -1 : 1;
      }

      return left.name.localeCompare(right.name, undefined, {
        numeric: true,
        sensitivity: 'base'
      });
    });

    const isRoot = path.resolve(directoryPath) === this.#rootPath;
    const parentRow = isRoot
      ? ''
      : '<li class="directory"><a href="../">../</a></li>';
    const rows = sortedEntries.map((entry) => {
      const suffix = entry.isDirectory() ? '/' : '';
      const cssClass = entry.isDirectory() ? 'directory' : 'file';
      const href = `${encodeURIComponent(entry.name)}${suffix}`;
      const label = `${entry.name}${suffix}`;

      return `<li class="${cssClass}"><a href="${escapeHtmlAttribute(href)}">${escapeHtml(label)}</a></li>`;
    }).join('\n');

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Index of ${escapeHtml(requestPathname)}</title>
  <style>
    :root { color-scheme: light dark; }
    body { font: 15px system-ui, sans-serif; margin: 2rem auto; max-width: 960px; padding: 0 1.25rem; }
    h1 { font-size: 1.4rem; overflow-wrap: anywhere; }
    ul { border-top: 1px solid color-mix(in srgb, currentColor 25%, transparent); list-style: none; padding: 0; }
    li { border-bottom: 1px solid color-mix(in srgb, currentColor 15%, transparent); }
    a { color: inherit; display: block; padding: .65rem .5rem; text-decoration: none; }
    a:hover { background: color-mix(in srgb, currentColor 8%, transparent); }
    .directory a { font-weight: 650; }
    footer { margin-top: 1.5rem; opacity: .7; }
  </style>
</head>
<body>
  <h1>Index of ${escapeHtml(requestPathname)}</h1>
  <ul>
    ${parentRow}
    ${rows}
  </ul>
  <footer>HTML Live Preview &amp; Reload</footer>
</body>
</html>`;
  }
}

function injectClientScript(html) {
  if (html.includes(clientMarker)) {
    return html;
  }

  const scriptTag = `<script src="${clientRoute}" ${clientMarker}></script>`;
  const closingBodyPattern = /<\/body\s*>/i;

  if (closingBodyPattern.test(html)) {
    return html.replace(closingBodyPattern, `${scriptTag}\n</body>`);
  }

  return `${html}\n${scriptTag}`;
}

function createCommonHeaders(contentType, fileName) {
  return {
    'Cache-Control': 'no-store, max-age=0',
    'Content-Type': contentType,
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    ...(fileName === undefined
      ? {}
      : {
          'Content-Disposition':
            `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`
        })
  };
}

function isFileNotFoundError(error) {
  return error instanceof Error && (
    error.code === 'ENOENT' ||
    error.code === 'ENOTDIR'
  );
}

function formatError(error) {
  return error instanceof Error ? error.message : String(error);
}

const clientScript = String.raw`(() => {
  'use strict';

  const sourceName = 'html-live-preview-reload:page';
  const controllerName = 'html-live-preview-reload:controller';
  const currentScript = document.currentScript;
  const scriptUrl = currentScript instanceof HTMLScriptElement
    ? new URL(currentScript.src)
    : new URL('${clientRoute}', window.location.href);
  const eventsUrl = new URL('events', scriptUrl);
  const eventSource = new EventSource(eventsUrl);

  const notifyParent = () => {
    if (window.parent === window) {
      return;
    }

    window.parent.postMessage({
      source: sourceName,
      type: 'navigation',
      href: window.location.href,
      title: document.title
    }, '*');
  };

  const saveScrollPosition = () => {
    try {
      sessionStorage.setItem(
        'html-live-preview-reload:scroll:' + window.location.href,
        JSON.stringify({ x: window.scrollX, y: window.scrollY })
      );
    } catch {
      // Storage can be unavailable in restrictive pages.
    }
  };

  const restoreScrollPosition = () => {
    try {
      const value = sessionStorage.getItem(
        'html-live-preview-reload:scroll:' + window.location.href
      );

      if (value !== null) {
        const position = JSON.parse(value);
        window.scrollTo(position.x ?? 0, position.y ?? 0);
      }
    } catch {
      // Ignore invalid or inaccessible stored values.
    }
  };

  eventSource.addEventListener('reload', () => {
    saveScrollPosition();
    window.location.reload();
  });

  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || event.data?.source !== controllerName) {
      return;
    }

    switch (event.data.action) {
      case 'back':
        window.history.back();
        break;
      case 'forward':
        window.history.forward();
        break;
      case 'reload':
        saveScrollPosition();
        window.location.reload();
        break;
      case 'navigate':
        if (typeof event.data.href === 'string') {
          window.location.assign(event.data.href);
        }
        break;
      default:
        break;
    }
  });

  for (const methodName of ['pushState', 'replaceState']) {
    const originalMethod = window.history[methodName];
    window.history[methodName] = function (...args) {
      const result = originalMethod.apply(this, args);
      queueMicrotask(notifyParent);
      return result;
    };
  }

  window.addEventListener('beforeunload', saveScrollPosition);
  window.addEventListener('hashchange', notifyParent);
  window.addEventListener('popstate', notifyParent);
  window.addEventListener('pageshow', () => {
    restoreScrollPosition();
    notifyParent();
  });
})();`;

module.exports = {
  PreviewServer,
  injectClientScript
};
