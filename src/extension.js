'use strict';

const path = require('node:path');
const vscode = require('vscode');
const { PreviewManager } = require('./preview/previewManager');
const { ServerManager } = require('./server/serverManager');

let activeRuntime;

function activate(context) {
  const outputChannel = vscode.window.createOutputChannel(
    'HTML Live Preview & Reload',
    { log: true }
  );
  const log = (message) => outputChannel.info(message);
  const serverManager = new ServerManager(log);
  const previewManager = new PreviewManager(context.extensionUri, serverManager);
  const statusBarItem = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    90
  );
  statusBarItem.command = 'html-live-preview-reload.showServers';
  statusBarItem.name = 'HTML Live Preview & Reload';

  const updateServerStatus = (entries) => {
    void vscode.commands.executeCommand(
      'setContext',
      'htmlLivePreviewReload.hasRunningServer',
      entries.length > 0
    );

    if (entries.length === 0) {
      statusBarItem.hide();
      return;
    }

    statusBarItem.text = entries.length === 1
      ? `$(radio-tower) Preview :${entries[0].server.port}`
      : `$(radio-tower) ${entries.length} previews`;
    statusBarItem.tooltip = entries
      .map((entry) => `${entry.server.localOrigin} — ${entry.rootPath}`)
      .join('\n');
    statusBarItem.show();
  };

  const serverStatusSubscription = serverManager.onDidChangeServers(
    updateServerStatus
  );
  updateServerStatus(serverManager.entries);

  const commands = [
    registerCommand('startServer', async (resource) => {
      const target = resolveResource(resource);

      if (target === undefined) {
        showSelectFileWarning();
        return;
      }

      await runCommand('Could not start the HTML Live Server.', outputChannel, async () => {
        const entry = await serverManager.getOrCreate(target);
        log(`HTML Live Server ready: ${entry.server.localOrigin}`);

        const selection = await vscode.window.showInformationMessage(
          `HTML Live Server is running at ${entry.server.localOrigin}`,
          'Open Live Preview',
          'Open in Browser'
        );

        if (selection === 'Open Live Preview') {
          await previewManager.open(target);
        } else if (selection === 'Open in Browser') {
          await previewManager.openInBrowser(target);
        }
      });
    }),
    registerCommand('openPreview', async (resource) => {
      const target = resolveResource(resource);

      if (target === undefined) {
        showSelectFileWarning();
        return;
      }

      await runCommand('Could not open the live preview.', outputChannel, async () => {
        const panel = await previewManager.open(target);
        log(`Opened embedded preview: ${panel.currentUrl}`);
      });
    }),
    registerCommand('openInBrowser', async (resource) => {
      const target = resolveResource(resource);

      if (target === undefined) {
        showSelectFileWarning();
        return;
      }

      await runCommand('Could not open the preview in your browser.', outputChannel, async () => {
        const url = await previewManager.openInBrowser(target);
        log(`Opened system browser: ${url}`);
      });
    }),
    registerCommand('refreshPreview', async (resource) => {
      if (previewManager.reloadActive()) {
        return;
      }

      const target = resolveResource(resource);
      const entry = target === undefined
        ? undefined
        : serverManager.findForResource(target);

      if (entry === undefined) {
        void vscode.window.showInformationMessage(
          'No active preview is available to refresh.'
        );
        return;
      }

      serverManager.reload(entry, 'manual', target?.fsPath);
    }),
    registerCommand('copyPreviewUrl', async (resource) => {
      if (await previewManager.copyActiveUrl()) {
        void vscode.window.showInformationMessage('Preview URL copied.');
        return;
      }

      const target = resolveResource(resource);

      if (target === undefined) {
        showSelectFileWarning();
        return;
      }

      await runCommand('Could not copy the preview URL.', outputChannel, async () => {
        const { url } = await previewManager.getPreviewUrl(target);
        await vscode.env.clipboard.writeText(url);
        void vscode.window.showInformationMessage('Preview URL copied.');
      });
    }),
    registerCommand('showServers', async () => {
      await showRunningServers(serverManager, previewManager, outputChannel);
    }),
    registerCommand('stopServer', async (resource) => {
      const target = resolveResource(resource) ??
        (previewManager.activePanel === undefined
          ? undefined
          : vscode.Uri.file(previewManager.activePanel.rootPath));

      if (target === undefined) {
        void vscode.window.showInformationMessage(
          'No preview server is associated with the current file.'
        );
        return;
      }

      await runCommand('Could not stop the preview server.', outputChannel, async () => {
        const stopped = await serverManager.stopForResource(target);

        if (!stopped) {
          void vscode.window.showInformationMessage(
            'No preview server is associated with the current file.'
          );
        }
      });
    }),
    registerCommand('stopAllServers', async () => {
      await runCommand('Could not stop all preview servers.', outputChannel, async () => {
        await serverManager.stopAll();
      });
    })
  ];

  context.subscriptions.push(
    outputChannel,
    statusBarItem,
    serverStatusSubscription,
    ...commands
  );

  activeRuntime = {
    previewManager,
    serverManager
  };
  log(`Extension activated (version ${context.extension.packageJSON.version}).`);
}

async function deactivate() {
  const runtime = activeRuntime;
  activeRuntime = undefined;

  if (runtime === undefined) {
    return;
  }

  runtime.previewManager.dispose();
  await runtime.serverManager.dispose();
}

function registerCommand(commandName, handler) {
  return vscode.commands.registerCommand(
    `html-live-preview-reload.${commandName}`,
    handler
  );
}

function resolveResource(resource) {
  if (resource instanceof vscode.Uri && resource.scheme === 'file') {
    return resource;
  }

  const editorUri = vscode.window.activeTextEditor?.document.uri;
  return editorUri?.scheme === 'file' ? editorUri : undefined;
}

function showSelectFileWarning() {
  void vscode.window.showWarningMessage(
    'Select a local file or folder to preview.'
  );
}

async function runCommand(errorPrefix, outputChannel, action) {
  try {
    await action();
  } catch (error) {
    const message = formatError(error);
    outputChannel.error(`${errorPrefix} ${message}`);
    const selection = await vscode.window.showErrorMessage(
      `${errorPrefix} ${message}`,
      'Show Log'
    );

    if (selection === 'Show Log') {
      outputChannel.show(true);
    }
  }
}

async function showRunningServers(serverManager, previewManager, outputChannel) {
  const entries = serverManager.entries;

  if (entries.length === 0) {
    void vscode.window.showInformationMessage('No preview servers are running.');
    return;
  }

  const selectedServer = await vscode.window.showQuickPick(
    entries.map((entry) => ({
      description: entry.server.localOrigin,
      detail: entry.rootPath,
      entry,
      label: `$(radio-tower) ${path.basename(entry.rootPath) || entry.rootPath}`
    })),
    {
      matchOnDescription: true,
      matchOnDetail: true,
      placeHolder: 'Select a running preview server'
    }
  );

  if (selectedServer === undefined) {
    return;
  }

  const action = await vscode.window.showQuickPick([
    {
      action: 'open',
      description: 'Show its directory or index.html beside the editor',
      label: '$(open-preview) Open root preview'
    },
    {
      action: 'copy',
      description: selectedServer.entry.server.localOrigin,
      label: '$(copy) Copy local server URL'
    },
    {
      action: 'stop',
      description: 'Close this server and its preview tabs',
      label: '$(debug-stop) Stop server'
    }
  ], {
    placeHolder: selectedServer.entry.rootPath
  });

  if (action === undefined) {
    return;
  }

  await runCommand('Could not perform the server action.', outputChannel, async () => {
    switch (action.action) {
      case 'open':
        await previewManager.open(vscode.Uri.file(selectedServer.entry.rootPath));
        break;
      case 'copy':
        await vscode.env.clipboard.writeText(
          selectedServer.entry.server.localOrigin
        );
        void vscode.window.showInformationMessage('Local server URL copied.');
        break;
      case 'stop':
        await serverManager.stop(selectedServer.entry);
        break;
      default:
        break;
    }
  });
}

function formatError(error) {
  return error instanceof Error ? error.message : String(error);
}

module.exports = {
  activate,
  deactivate
};
