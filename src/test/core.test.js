'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { describe, it } = require('node:test');
const {
  getContentDescriptor,
  isHtmlFile
} = require('../core/contentTypes');
const { escapeHtml, escapeHtmlAttribute } = require('../core/html');
const {
  isPathInside,
  resolveRequestPath
} = require('../core/pathSecurity');
const { parseByteRange } = require('../core/range');
const { injectClientScript } = require('../server/previewServer');

describe('content types', () => {
  it('recognizes web, text, PDF, and unknown files', () => {
    assert.equal(getContentDescriptor('index.HTML').kind, 'html');
    assert.equal(getContentDescriptor('schema.sql').mimeType, 'text/plain; charset=utf-8');
    assert.equal(getContentDescriptor('manual.pdf').mimeType, 'application/pdf');
    assert.equal(getContentDescriptor('archive.unknown').mimeType, 'application/octet-stream');
    assert.equal(isHtmlFile('page.htm'), true);
    assert.equal(isHtmlFile('page.js'), false);
  });
});

describe('HTML helpers', () => {
  it('escapes markup and attribute delimiters', () => {
    assert.equal(escapeHtml('<a title="x">&</a>'), '&lt;a title=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
    assert.equal(escapeHtmlAttribute('`value`'), '&#96;value&#96;');
  });

  it('injects one live-reload client before the closing body', () => {
    const original = '<!doctype html><html><body>Hello</body></html>';
    const injected = injectClientScript(original);
    const reinjected = injectClientScript(injected);

    assert.match(injected, /_html-live-preview-reload\/client\.js/);
    assert.match(injected, /client\.js[^]*<\/body>/);
    assert.equal(reinjected, injected);
  });
});

describe('path security', () => {
  it('accepts descendants and rejects paths outside the root', () => {
    const rootPath = process.platform === 'win32'
      ? 'C:\\workspace\\site'
      : '/workspace/site';
    const childPath = process.platform === 'win32'
      ? 'C:\\workspace\\site\\assets\\app.js'
      : '/workspace/site/assets/app.js';
    const outsidePath = process.platform === 'win32'
      ? 'C:\\workspace\\secret.txt'
      : '/workspace/secret.txt';

    assert.equal(isPathInside(rootPath, childPath), true);
    assert.equal(isPathInside(rootPath, outsidePath), false);
  });

  it('rejects encoded traversal and malformed URLs', () => {
    const rootPath = process.platform === 'win32'
      ? 'C:\\workspace\\site'
      : '/workspace/site';

    assert.equal(
      resolveRequestPath(rootPath, '/assets/app.js'),
      path.join(rootPath, 'assets', 'app.js')
    );
    assert.equal(resolveRequestPath(rootPath, '/..%5Csecret.txt'), undefined);
    assert.equal(resolveRequestPath(rootPath, '/%E0%A4%A'), undefined);
    assert.equal(resolveRequestPath(rootPath, '/file%00.txt'), undefined);
  });
});

describe('byte ranges', () => {
  it('parses regular, open-ended, and suffix ranges', () => {
    assert.deepEqual(parseByteRange('bytes=10-19', 100), { start: 10, end: 19 });
    assert.deepEqual(parseByteRange('bytes=95-', 100), { start: 95, end: 99 });
    assert.deepEqual(parseByteRange('bytes=-5', 100), { start: 95, end: 99 });
    assert.equal(parseByteRange('bytes=100-110', 100), 'invalid');
    assert.equal(parseByteRange('items=0-2', 100), 'invalid');
  });
});
