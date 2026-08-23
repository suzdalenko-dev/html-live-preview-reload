'use strict';

const { randomBytes } = require('node:crypto');
const path = require('node:path');
const vscode = require('vscode');
const { escapeHtmlAttribute } = require('../core/html');

class PreviewPanel {
  #currentUrl;
  #externalOrigin;
  #hasReloadClient = false;
  #onActivate;
  #onDispose;
  #panel;

  constructor(options) {
    this.resourcePath = options.resourcePath;
    this.rootPath = options.rootPath;
    this.#currentUrl = options.url;
    this.#externalOrigin = new URL(options.url).origin;
    this.#onActivate = options.onActivate;
    this.#onDispose = options.onDispose;

    this.#panel = vscode.window.createWebviewPanel(
      'htmlLivePreviewReload.preview',
      createPanelTitle(options.resourcePath),
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        localResourceRoots: [
          vscode.Uri.joinPath(options.extensionUri, 'media'),
          vscode.Uri.joinPath(options.extensionUri, 'images')
        ],
        retainContextWhenHidden: true
      }
    );
    this.#panel.iconPath = vscode.Uri.joinPath(
      options.extensionUri,
      'images',
      'icon.png'
    );
    this.#panel.webview.html = createWebviewHtml(
      this.#panel.webview,
      options.extensionUri,
      this.#currentUrl,
      this.#externalOrigin
    );

    this.#panel.onDidDispose(() => {
      this.#onDispose(this);
    });
    this.#panel.onDidChangeViewState((event) => {
      if (event.webviewPanel.active) {
        this.#onActivate(this);
      }
    });
    this.#panel.webview.onDidReceiveMessage((message) => {
      void this.#handleMessage(message);
    });
    this.#onActivate(this);
  }

  get currentUrl() {
    return this.#currentUrl;
  }

  get hasReloadClient() {
    return this.#hasReloadClient;
  }

  get isActive() {
    return this.#panel.active;
  }

  reveal() {
    this.#panel.reveal(vscode.ViewColumn.Beside, true);
    this.#onActivate(this);
  }

  navigate(url) {
    const normalizedUrl = this.#normalizeUrl(url);

    if (normalizedUrl === undefined) {
      throw new Error('The preview can only navigate within its local server.');
    }

    this.#currentUrl = normalizedUrl;
    this.#hasReloadClient = false;
    void this.#panel.webview.postMessage({
      type: 'navigate',
      url: normalizedUrl
    });
  }

  reload() {
    void this.#panel.webview.postMessage({ type: 'reload' });
  }

  dispose() {
    this.#panel.dispose();
  }

  async #handleMessage(message) {
    if (message === null || typeof message !== 'object') {
      return;
    }

    switch (message.type) {
      case 'ready':
        await this.#panel.webview.postMessage({
          type: 'setLocation',
          url: this.#currentUrl
        });
        break;
      case 'navigate': {
        const normalizedUrl = this.#normalizeUrl(message.url);

        if (normalizedUrl === undefined) {
          void vscode.window.showWarningMessage(
            'Navigation outside the local preview server is blocked. Use Open in Browser for external links.'
          );
          return;
        }

        this.#currentUrl = normalizedUrl;
        this.#hasReloadClient = false;
        await this.#panel.webview.postMessage({
          type: 'navigate',
          url: normalizedUrl
        });
        break;
      }
      case 'pageNavigation': {
        const normalizedUrl = this.#normalizeUrl(message.url);

        if (normalizedUrl === undefined) {
          return;
        }

        this.#currentUrl = normalizedUrl;
        this.#hasReloadClient = true;

        if (typeof message.title === 'string' && message.title.trim() !== '') {
          this.#panel.title = `Preview: ${message.title.trim().slice(0, 80)}`;
        }

        await this.#panel.webview.postMessage({
          type: 'setLocation',
          url: normalizedUrl
        });
        break;
      }
      case 'pageClientStatus':
        this.#hasReloadClient = message.active === true;
        break;
      case 'openExternal':
        await vscode.env.openExternal(vscode.Uri.parse(this.#currentUrl));
        break;
      case 'copy':
        await vscode.env.clipboard.writeText(this.#currentUrl);
        void vscode.window.showInformationMessage('Preview URL copied.');
        break;
      default:
        break;
    }
  }

  #normalizeUrl(value) {
    if (typeof value !== 'string' || value.trim() === '') {
      return undefined;
    }

    try {
      const candidateUrl = new URL(value.trim(), this.#currentUrl);
      return candidateUrl.origin === this.#externalOrigin &&
        ['http:', 'https:'].includes(candidateUrl.protocol)
        ? candidateUrl.toString()
        : undefined;
    } catch {
      return undefined;
    }
  }
}

function createPanelTitle(resourcePath) {
  const name = path.basename(resourcePath) || path.basename(path.dirname(resourcePath));
  return `Preview: ${name}`;
}

function createWebviewHtml(webview, extensionUri, initialUrl, externalOrigin) {
  const styleUri = webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, 'media', 'preview.css')
  );
  const scriptUri = webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, 'media', 'preview.js')
  );
  const nonce = randomBytes(16).toString('base64');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} data:; style-src ${webview.cspSource}; script-src 'nonce-${nonce}'; frame-src ${escapeHtmlAttribute(externalOrigin)};">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="stylesheet" href="${styleUri}">
  <title>HTML Live Preview &amp; Reload</title>
</head>
<body>
  <main class="preview-shell">
    <nav class="toolbar" aria-label="Preview navigation">
      <div class="navigation-buttons">
        <button type="button" data-action="back" title="Back" aria-label="Back">&#8592;</button>
        <button type="button" data-action="forward" title="Forward" aria-label="Forward">&#8594;</button>
        <button type="button" data-action="reload" title="Reload" aria-label="Reload">&#8635;</button>
      </div>
      <form id="location-form" class="location-form">
        <label class="visually-hidden" for="location">Preview address</label>
        <input id="location" type="url" value="${escapeHtmlAttribute(initialUrl)}" spellcheck="false" autocomplete="off" aria-label="Preview address">
      </form>
      <div class="utility-buttons">
        <button type="button" data-action="copy" title="Copy preview URL" aria-label="Copy preview URL">&#10697;</button>
        <button type="button" data-action="external" title="Open in browser" aria-label="Open in browser">&#8599;</button>
      </div>
    </nav>
    <div class="frame-container">
      <div id="loading" class="loading" role="status">Loading preview...</div>
      <iframe
        id="preview-frame"
        src="${escapeHtmlAttribute(initialUrl)}"
        title="Live file preview"
        sandbox="allow-downloads allow-forms allow-modals allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts"
      ></iframe>
    </div>
  </main>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}

module.exports = {
  PreviewPanel
};
