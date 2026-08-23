const assert = require('node:assert');
const vscode = require('vscode');

suite('Extension Test Suite', () => {
  test('extension activates', async () => {
    const extension = vscode.extensions.getExtension('html-live-preview-reload');
    await extension?.activate();
    assert.ok(extension);
  });
});