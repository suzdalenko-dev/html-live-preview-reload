'use strict';

const { stat } = require('node:fs/promises');
const path = require('node:path');
const vscode = require('vscode');
const { PreviewPanel } = require('./previewPanel');

class PreviewManager {
  #disposables = [];
  #extensionUri;
  #lastActivePanel;
  #panels = new Map();
  #serverManager;

  constructor(extensionUri, serverManager) {
    this.#extensionUri = extensionUri;
    this.#serverManager = serverManager;
    this.#disposables.push(
      serverManager.onDidReload(({ entry }) => {
        for (const panel of this.#panels.values()) {
          if (panel.rootPath === entry.rootPath && !panel.hasReloadClient) {
            panel.reload();
          }
        }
      }),
      serverManager.onDidChangeServers((entries) => {
        const runningRoots = new Set(entries.map((entry) => entry.rootPath));

        for (const panel of this.#panels.values()) {
          if (!runningRoots.has(panel.rootPath)) {
            panel.dispose();
          }
        }
      })
    );
  }

  get activePanel() {
    if (this.#lastActivePanel?.isActive) {
      return this.#lastActivePanel;
    }

    return [...this.#panels.values()].find((panel) => panel.isActive) ??
      this.#lastActivePanel;
  }

  async open(resource) {
    const { entry, url } = await this.getPreviewUrl(resource);
    const resourceKey = normalizePath(resource.fsPath);
    const existingPanel = this.#panels.get(resourceKey);

    if (existingPanel !== undefined) {
      existingPanel.navigate(url);
      existingPanel.reveal();
      return existingPanel;
    }

    const panel = new PreviewPanel({
      extensionUri: this.#extensionUri,
      onActivate: (activePanel) => {
        this.#lastActivePanel = activePanel;
        void vscode.commands.executeCommand(
          'setContext',
          'htmlLivePreviewReload.previewActive',
          true
        );
      },
      onDispose: (disposedPanel) => {
        this.#panels.delete(resourceKey);

        if (this.#lastActivePanel === disposedPanel) {
          this.#lastActivePanel = undefined;
        }

        void vscode.commands.executeCommand(
          'setContext',
          'htmlLivePreviewReload.previewActive',
          this.#panels.size > 0
        );
      },
      resourcePath: resource.fsPath,
      rootPath: entry.rootPath,
      url
    });

    this.#panels.set(resourceKey, panel);
    return panel;
  }

  async openInBrowser(resource) {
    const { url } = await this.getPreviewUrl(resource);
    const opened = await vscode.env.openExternal(vscode.Uri.parse(url));

    if (!opened) {
      throw new Error('VS Code could not open the system browser.');
    }

    return url;
  }

  async getPreviewUrl(resource) {
    const entry = await this.#serverManager.getOrCreate(resource);
    const resourceStats = await stat(resource.fsPath);
    let localUrl = entry.server.getLocalUrl(resource.fsPath);

    if (resourceStats.isDirectory() && !localUrl.endsWith('/')) {
      localUrl += '/';
    }

    const externalUri = await vscode.env.asExternalUri(vscode.Uri.parse(localUrl));
    return {
      entry,
      url: externalUri.toString(true)
    };
  }

  reloadActive() {
    const panel = this.activePanel;

    if (panel === undefined) {
      return false;
    }

    panel.reload();
    return true;
  }

  async copyActiveUrl() {
    const panel = this.activePanel;

    if (panel === undefined) {
      return false;
    }

    await vscode.env.clipboard.writeText(panel.currentUrl);
    return true;
  }

  dispose() {
    for (const disposable of this.#disposables) {
      disposable.dispose();
    }

    for (const panel of this.#panels.values()) {
      panel.dispose();
    }

    this.#disposables = [];
    this.#panels.clear();
    this.#lastActivePanel = undefined;
  }
}

function normalizePath(filePath) {
  const normalizedPath = path.resolve(filePath);
  return process.platform === 'win32'
    ? normalizedPath.toLowerCase()
    : normalizedPath;
}

module.exports = {
  PreviewManager
};
