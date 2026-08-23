'use strict';

const assert = require('node:assert/strict');
const vscode = require('vscode');

suite('HTML Live Preview & Reload extension', () => {
  test('registers its public commands', async () => {
    const extension = vscode.extensions.getExtension(
      'suzdalenko-dev.html-live-preview-reload'
    );

    assert.ok(extension, 'The extension should be installed in the test host.');
    await extension.activate();

    const commands = await vscode.commands.getCommands(true);
    assert.ok(commands.includes('html-live-preview-reload.startServer'));
    assert.ok(commands.includes('html-live-preview-reload.openPreview'));
    assert.ok(commands.includes('html-live-preview-reload.openInBrowser'));
    assert.ok(commands.includes('html-live-preview-reload.refreshPreview'));
  });
});
