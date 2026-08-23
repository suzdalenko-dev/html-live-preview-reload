'use strict';

const assert = require('node:assert/strict');
const { mkdir, mkdtemp, rm, symlink, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { after, before, describe, it } = require('node:test');
const { PreviewServer } = require('../server/previewServer');

describe('PreviewServer', () => {
  let outsideRootPath;
  let rootPath;
  let server;

  before(async () => {
    rootPath = await mkdtemp(path.join(tmpdir(), 'html-live-preview-reload-'));
    await mkdir(path.join(rootPath, 'assets'));
    await mkdir(path.join(rootPath, 'files'));
    await writeFile(
      path.join(rootPath, 'index.html'),
      '<!doctype html><html><body><h1>Preview</h1></body></html>'
    );
    await writeFile(path.join(rootPath, 'assets', 'site.css'), 'body { color: blue; }');
    await writeFile(path.join(rootPath, 'query.sql'), 'select * from previews;');
    await writeFile(path.join(rootPath, 'manual.pdf'), Buffer.from('%PDF-1.7\npreview-test'));
    await writeFile(path.join(rootPath, 'files', 'readme.txt'), 'directory entry');

    if (process.platform !== 'win32') {
      outsideRootPath = await mkdtemp(path.join(tmpdir(), 'html-live-preview-outside-'));
      await writeFile(path.join(outsideRootPath, 'index.html'), '<h1>Secret</h1>');
      await mkdir(path.join(rootPath, 'linked-folder'));
      await symlink(
        path.join(outsideRootPath, 'index.html'),
        path.join(rootPath, 'linked-folder', 'index.html')
      );
    }

    server = new PreviewServer({
      rootPath,
      startingPort: 0
    });
    await server.start();
  });

  after(async () => {
    await server.stop();
    await rm(rootPath, { force: true, recursive: true });

    if (outsideRootPath !== undefined) {
      await rm(outsideRootPath, { force: true, recursive: true });
    }
  });

  it('serves HTML with the live-reload client', async () => {
    const response = await fetch(`${server.localOrigin}/index.html`);
    const body = await response.text();

    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^text\/html/);
    assert.match(body, /_html-live-preview-reload\/client\.js/);
    assert.match(body, /<h1>Preview<\/h1>/);
  });

  it('serves referenced assets and text-like source files inline', async () => {
    const cssResponse = await fetch(`${server.localOrigin}/assets/site.css`);
    const sqlResponse = await fetch(`${server.localOrigin}/query.sql`);

    assert.equal(cssResponse.headers.get('content-type'), 'text/css; charset=utf-8');
    assert.equal(await cssResponse.text(), 'body { color: blue; }');
    assert.equal(sqlResponse.headers.get('content-type'), 'text/plain; charset=utf-8');
    assert.equal(await sqlResponse.text(), 'select * from previews;');
  });

  it('supports byte ranges for PDF and media viewers', async () => {
    const response = await fetch(`${server.localOrigin}/manual.pdf`, {
      headers: { Range: 'bytes=0-7' }
    });

    assert.equal(response.status, 206);
    assert.equal(response.headers.get('accept-ranges'), 'bytes');
    assert.match(response.headers.get('content-range'), /^bytes 0-7\//);
    assert.equal(Buffer.from(await response.arrayBuffer()).toString(), '%PDF-1.7');
  });

  it('returns a navigable directory listing when no index exists', async () => {
    const response = await fetch(`${server.localOrigin}/files/`);
    const body = await response.text();

    assert.equal(response.status, 200);
    assert.match(body, /readme\.txt/);
    assert.match(body, /HTML Live Preview/);
  });

  it('rejects traversal and unsupported methods', async () => {
    const traversalResponse = await fetch(
      `${server.localOrigin}/..%5Coutside.txt`
    );
    const postResponse = await fetch(`${server.localOrigin}/index.html`, {
      method: 'POST'
    });

    assert.equal(traversalResponse.status, 400);
    assert.equal(postResponse.status, 405);
    assert.equal(postResponse.headers.get('allow'), 'GET, HEAD');
  });

  it('blocks an automatic index symlink that escapes the root', {
    skip: process.platform === 'win32'
  }, async () => {
    const response = await fetch(`${server.localOrigin}/linked-folder/`);

    assert.equal(response.status, 403);
    assert.doesNotMatch(await response.text(), /Secret/);
  });

  it('supports HEAD requests without returning a body', async () => {
    const response = await fetch(`${server.localOrigin}/index.html`, {
      method: 'HEAD'
    });

    assert.equal(response.status, 200);
    assert.equal(await response.text(), '');
    assert.ok(Number(response.headers.get('content-length')) > 0);
  });
});
