'use strict';

const { stat } = require('node:fs/promises');
const path = require('node:path');
const vscode = require('vscode');
const {
  configurationSection,
  getPreviewConfiguration
} = require('../configuration');
const { isPathInside } = require('../core/pathSecurity');
const { PreviewServer } = require('./previewServer');

class ServerManager {
  #changeServerEmitter = new vscode.EventEmitter();
  #disposables = [];
  #entries = new Map();
  #log;
  #pendingEntries = new Map();
  #reloadEmitter = new vscode.EventEmitter();

  constructor(log) {
    this.#log = log;
    this.onDidChangeServers = this.#changeServerEmitter.event;
    this.onDidReload = this.#reloadEmitter.event;

    this.#disposables.push(
      vscode.workspace.onDidChangeTextDocument((event) => {
        this.#handleTextDocumentChange(event);
      }),
      vscode.workspace.onDidSaveTextDocument((document) => {
        this.#handleSavedDocument(document);
      }),
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (
          event.affectsConfiguration(`${configurationSection}.startingPort`) ||
          event.affectsConfiguration(`${configurationSection}.serverRoot`) ||
          event.affectsConfiguration(`${configurationSection}.excludeDirectories`)
        ) {
          void this.stopAll().catch((error) => {
            this.#log(`Could not restart preview servers: ${formatError(error)}`);
          });
        }
      })
    );
  }

  get entries() {
    return [...this.#entries.values()].sort((left, right) =>
      left.rootPath.localeCompare(right.rootPath)
    );
  }

  async getOrCreate(resource) {
    const rootPath = await this.#resolveRootPath(resource);
    const rootKey = normalizePath(rootPath);
    const existingEntry = this.#entries.get(rootKey);

    if (existingEntry !== undefined) {
      return existingEntry;
    }

    const pendingEntry = this.#pendingEntries.get(rootKey);

    if (pendingEntry !== undefined) {
      return pendingEntry;
    }

    const entryPromise = this.#startEntry(rootPath, resource);
    this.#pendingEntries.set(rootKey, entryPromise);

    try {
      return await entryPromise;
    } finally {
      this.#pendingEntries.delete(rootKey);
    }
  }

  findForResource(resource) {
    if (resource?.scheme !== 'file') {
      return undefined;
    }

    const matchingEntries = this.entries.filter((entry) =>
      isPathInside(entry.rootPath, path.resolve(resource.fsPath))
    );

    return matchingEntries.sort(
      (left, right) => right.rootPath.length - left.rootPath.length
    )[0];
  }

  reload(entry, reason = 'manual', changedPath) {
    if (entry === undefined || !entry.server.isRunning) {
      return;
    }

    clearTimeout(entry.reloadTimer);
    entry.reloadTimer = undefined;
    entry.server.reload(reason, changedPath);
    this.#reloadEmitter.fire({ changedPath, entry, reason });
    this.#log(
      `Reload requested (${reason}${changedPath === undefined ? '' : `: ${changedPath}`})`
    );
  }

  async stopForResource(resource) {
    const entry = this.findForResource(resource);

    if (entry === undefined) {
      return false;
    }

    await this.stop(entry);
    return true;
  }

  async stop(entry) {
    const rootKey = normalizePath(entry.rootPath);

    if (this.#entries.get(rootKey) !== entry) {
      return;
    }

    this.#entries.delete(rootKey);
    clearTimeout(entry.reloadTimer);
    entry.watcher.dispose();
    await entry.server.stop();
    this.#changeServerEmitter.fire(this.entries);
  }

  async stopAll() {
    const entries = this.entries;
    this.#entries.clear();

    await Promise.all(entries.map(async (entry) => {
      clearTimeout(entry.reloadTimer);
      entry.watcher.dispose();

      try {
        await entry.server.stop();
      } catch (error) {
        this.#log(`Could not stop ${entry.rootPath}: ${formatError(error)}`);
      }
    }));

    if (entries.length > 0) {
      this.#changeServerEmitter.fire(this.entries);
    }
  }

  async dispose() {
    for (const disposable of this.#disposables) {
      disposable.dispose();
    }

    this.#disposables = [];
    await this.stopAll();
    this.#changeServerEmitter.dispose();
    this.#reloadEmitter.dispose();
  }

  async #startEntry(rootPath, resource) {
    const configuration = getPreviewConfiguration(resource);
    const server = new PreviewServer({
      getUnsavedContent: async (filePath) => this.#getUnsavedContent(filePath),
      log: (message) => this.#log(message),
      rootPath,
      startingPort: configuration.startingPort
    });

    await server.start();

    const watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(vscode.Uri.file(rootPath), '**/*')
    );
    const entry = {
      reloadTimer: undefined,
      rootPath,
      server,
      watcher
    };

    watcher.onDidChange((uri) => this.#handleFileSystemChange(entry, uri));
    watcher.onDidCreate((uri) => this.#handleFileSystemChange(entry, uri));
    watcher.onDidDelete((uri) => this.#handleFileSystemChange(entry, uri));

    this.#entries.set(normalizePath(rootPath), entry);
    this.#changeServerEmitter.fire(this.entries);
    return entry;
  }

  async #resolveRootPath(resource) {
    if (resource?.scheme !== 'file') {
      throw new Error('Select a file or folder from a filesystem workspace.');
    }

    const resourcePath = path.resolve(resource.fsPath);
    const resourceStats = await stat(resourcePath);
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(resource);

    if (workspaceFolder === undefined) {
      return resourceStats.isDirectory()
        ? resourcePath
        : path.dirname(resourcePath);
    }

    const workspaceRoot = path.resolve(workspaceFolder.uri.fsPath);
    const configuration = getPreviewConfiguration(resource);

    if (configuration.serverRoot === '') {
      return workspaceRoot;
    }

    const configuredRoot = path.resolve(
      workspaceRoot,
      configuration.serverRoot
    );

    if (!isPathInside(workspaceRoot, configuredRoot)) {
      this.#log(
        `Ignored serverRoot outside the workspace: ${configuration.serverRoot}`
      );
      return workspaceRoot;
    }

    try {
      const configuredRootStats = await stat(configuredRoot);

      if (
        configuredRootStats.isDirectory() &&
        isPathInside(configuredRoot, resourcePath)
      ) {
        return configuredRoot;
      }
    } catch (error) {
      this.#log(`Could not use serverRoot: ${formatError(error)}`);
    }

    this.#log(
      `Ignored serverRoot because it is not a directory containing the selected resource: ${configuration.serverRoot}`
    );
    return workspaceRoot;
  }

  #handleFileSystemChange(entry, uri) {
    const configuration = getPreviewConfiguration(uri);

    if (
      configuration.reloadMode === 'off' ||
      this.#isExcluded(entry.rootPath, uri.fsPath, configuration.excludeDirectories)
    ) {
      return;
    }

    this.#scheduleReload(
      entry,
      'filesystem',
      uri.fsPath,
      configuration.reloadDelay
    );
  }

  #handleSavedDocument(document) {
    if (document.uri.scheme !== 'file') {
      return;
    }

    const entry = this.findForResource(document.uri);

    if (entry === undefined) {
      return;
    }

    const configuration = getPreviewConfiguration(document.uri);

    if (configuration.reloadMode === 'off') {
      return;
    }

    this.#scheduleReload(
      entry,
      'save',
      document.uri.fsPath,
      configuration.reloadDelay
    );
  }

  #handleTextDocumentChange(event) {
    if (
      event.document.uri.scheme !== 'file' ||
      event.contentChanges.length === 0
    ) {
      return;
    }

    const entry = this.findForResource(event.document.uri);

    if (entry === undefined) {
      return;
    }

    const configuration = getPreviewConfiguration(event.document.uri);

    if (configuration.reloadMode !== 'onType') {
      return;
    }

    this.#scheduleReload(
      entry,
      'typing',
      event.document.uri.fsPath,
      configuration.reloadDelay
    );
  }

  #scheduleReload(entry, reason, changedPath, delay) {
    clearTimeout(entry.reloadTimer);
    entry.reloadTimer = setTimeout(() => {
      this.reload(entry, reason, changedPath);
    }, delay);
  }

  #getUnsavedContent(filePath) {
    const document = vscode.workspace.textDocuments.find((candidate) =>
      candidate.uri.scheme === 'file' &&
      normalizePath(candidate.uri.fsPath) === normalizePath(filePath)
    );

    if (document === undefined) {
      return undefined;
    }

    const configuration = getPreviewConfiguration(document.uri);
    return configuration.reloadMode === 'onType'
      ? Buffer.from(document.getText(), 'utf8')
      : undefined;
  }

  #isExcluded(rootPath, changedPath, excludedDirectories) {
    const relativePath = path.relative(rootPath, changedPath);
    const pathSegments = relativePath.split(path.sep).map((segment) =>
      process.platform === 'win32' ? segment.toLowerCase() : segment
    );
    const exclusions = new Set(excludedDirectories.map((directory) =>
      process.platform === 'win32' ? directory.toLowerCase() : directory
    ));

    return pathSegments.some((segment) => exclusions.has(segment));
  }
}

function normalizePath(filePath) {
  const normalizedPath = path.resolve(filePath);
  return process.platform === 'win32'
    ? normalizedPath.toLowerCase()
    : normalizedPath;
}

function formatError(error) {
  return error instanceof Error ? error.message : String(error);
}

module.exports = {
  ServerManager
};
