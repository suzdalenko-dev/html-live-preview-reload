const vscode = require('vscode');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const FIRST_PORT = 3001;
const RELOAD_ENDPOINT = '/__html_live_preview_reload';
const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.gif': 'image/gif',
  '.htm': 'text/html; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8'
};

class PreviewServer {
  constructor() {
    this.server = undefined;
    this.watcher = undefined;
    this.clients = new Set();
    this.root = '';
    this.filePath = '';
  }

  async open(filePath) {
    this.filePath = filePath;
    this.root = getServingRoot(filePath);
    this.watcher?.close();
    this.watcher = fs.watch(filePath, () => this.reload());

    if (!this.server) {
      for (let port = FIRST_PORT; ; port += 1) {
        try {
          await this.listen(port);
          return port;
        } catch (error) {
          if (error.code !== 'EADDRINUSE') {
            throw error;
          }
        }
      }
    }
    return this.server.address().port;
  }

  getUrl() {
    const relativePath = path.relative(this.root, this.filePath)
      .split(path.sep).map(segment => encodeURIComponent(segment)).join('/');
    return `http://localhost:${this.server.address().port}/${relativePath}`;
  }

  dispose() {
    this.watcher?.close();
    for (const client of this.clients) {
      client.end();
    }
    this.clients.clear();
    this.server?.close();
    this.server = undefined;
  }

  listen(port) {
    return new Promise((resolve, reject) => {
      const server = http.createServer((request, response) => this.handleRequest(request, response));
      const onError = error => {
        server.removeListener('listening', onListening);
        reject(error);
      };
      const onListening = () => {
        server.removeListener('error', onError);
        this.server = server;
        resolve();
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, '127.0.0.1');
    });
  }

  handleRequest(request, response) {
    const requestUrl = new URL(request.url ?? '/', 'http://localhost');
    if (requestUrl.pathname === RELOAD_ENDPOINT) {
      response.writeHead(200, {
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Content-Type': 'text/event-stream'
      });
      response.write(': connected\n\n');
      this.clients.add(response);
      request.on('close', () => this.clients.delete(response));
      return;
    }

    let requestedPath;
    try {
      requestedPath = path.resolve(this.root, `.${decodeURIComponent(requestUrl.pathname)}`);
    } catch {
      response.writeHead(400).end('Invalid path');
      return;
    }
    if (!isWithin(requestedPath, this.root)) {
      response.writeHead(403).end('Forbidden');
      return;
    }

    fs.readFile(requestedPath, (error, content) => {
      if (error) {
        response.writeHead(error.code === 'ENOENT' ? 404 : 500).end(error.message);
        return;
      }
      const extension = path.extname(requestedPath).toLowerCase();
      const body = extension === '.html' || extension === '.htm'
        ? injectReloadScript(content.toString('utf8')) : content;
      response.writeHead(200, { 'Content-Type': mimeTypes[extension] ?? 'application/octet-stream' });
      response.end(body);
    });
  }

  reload() {
    for (const client of this.clients) {
      client.write('data: reload\n\n');
    }
  }
}

function getServingRoot(filePath) {
  return vscode.workspace.getWorkspaceFolder(vscode.Uri.file(filePath))?.uri.fsPath ?? path.dirname(filePath);
}

function isWithin(candidate, root) {
  const relative = path.relative(root, candidate);
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

function injectReloadScript(html) {
  const script = `<script>(function(){var source=new EventSource('${RELOAD_ENDPOINT}');source.onmessage=function(){location.reload();};})();</script>`;
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${script}</body>`) : `${script}${html}`;
}

const previewServer = new PreviewServer();

function activate(context) {
  const disposable = vscode.commands.registerCommand('html-live-preview-reload.openPreview', async resource => {
    const fileUri = resource ?? vscode.window.activeTextEditor?.document.uri;
    if (!fileUri || fileUri.scheme !== 'file') {
      vscode.window.showWarningMessage('Selecciona un archivo local para abrir la vista previa.');
      return;
    }
    try {
      const port = await previewServer.open(fileUri.fsPath);
      await vscode.env.openExternal(vscode.Uri.parse(previewServer.getUrl()));
      vscode.window.showInformationMessage(`HTML Live Preview Reload activo en http://localhost:${port}`);
    } catch (error) {
      vscode.window.showErrorMessage(`No se pudo iniciar la vista previa: ${error.message}`);
    }
  });
  context.subscriptions.push(disposable);
}

function deactivate() {
  previewServer.dispose();
}

module.exports = { activate, deactivate };