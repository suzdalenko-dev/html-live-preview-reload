'use strict';

const path = require('node:path');

const types = {
  '.aac': { mimeType: 'audio/aac', kind: 'audio' },
  '.avif': { mimeType: 'image/avif', kind: 'image' },
  '.avi': { mimeType: 'video/x-msvideo', kind: 'video' },
  '.bmp': { mimeType: 'image/bmp', kind: 'image' },
  '.c': { mimeType: 'text/plain; charset=utf-8', kind: 'text' },
  '.cjs': { mimeType: 'text/javascript; charset=utf-8', kind: 'text' },
  '.cpp': { mimeType: 'text/plain; charset=utf-8', kind: 'text' },
  '.cs': { mimeType: 'text/plain; charset=utf-8', kind: 'text' },
  '.css': { mimeType: 'text/css; charset=utf-8', kind: 'text' },
  '.csv': { mimeType: 'text/csv; charset=utf-8', kind: 'text' },
  '.doc': { mimeType: 'application/msword', kind: 'binary' },
  '.docx': {
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    kind: 'binary'
  },
  '.eot': { mimeType: 'application/vnd.ms-fontobject', kind: 'font' },
  '.flac': { mimeType: 'audio/flac', kind: 'audio' },
  '.gif': { mimeType: 'image/gif', kind: 'image' },
  '.gz': { mimeType: 'application/gzip', kind: 'binary' },
  '.h': { mimeType: 'text/plain; charset=utf-8', kind: 'text' },
  '.htm': { mimeType: 'text/html; charset=utf-8', kind: 'html' },
  '.html': { mimeType: 'text/html; charset=utf-8', kind: 'html' },
  '.ico': { mimeType: 'image/x-icon', kind: 'image' },
  '.java': { mimeType: 'text/plain; charset=utf-8', kind: 'text' },
  '.jfif': { mimeType: 'image/jpeg', kind: 'image' },
  '.jpeg': { mimeType: 'image/jpeg', kind: 'image' },
  '.jpg': { mimeType: 'image/jpeg', kind: 'image' },
  '.js': { mimeType: 'text/javascript; charset=utf-8', kind: 'text' },
  '.json': { mimeType: 'application/json; charset=utf-8', kind: 'text' },
  '.jsx': { mimeType: 'text/plain; charset=utf-8', kind: 'text' },
  '.log': { mimeType: 'text/plain; charset=utf-8', kind: 'text' },
  '.m4a': { mimeType: 'audio/mp4', kind: 'audio' },
  '.m4v': { mimeType: 'video/mp4', kind: 'video' },
  '.map': { mimeType: 'application/json; charset=utf-8', kind: 'text' },
  '.md': { mimeType: 'text/markdown; charset=utf-8', kind: 'text' },
  '.mjs': { mimeType: 'text/javascript; charset=utf-8', kind: 'text' },
  '.mov': { mimeType: 'video/quicktime', kind: 'video' },
  '.mp3': { mimeType: 'audio/mpeg', kind: 'audio' },
  '.mp4': { mimeType: 'video/mp4', kind: 'video' },
  '.mpeg': { mimeType: 'video/mpeg', kind: 'video' },
  '.oga': { mimeType: 'audio/ogg', kind: 'audio' },
  '.ogg': { mimeType: 'audio/ogg', kind: 'audio' },
  '.ogv': { mimeType: 'video/ogg', kind: 'video' },
  '.otf': { mimeType: 'font/otf', kind: 'font' },
  '.pdf': { mimeType: 'application/pdf', kind: 'pdf' },
  '.php': { mimeType: 'text/plain; charset=utf-8', kind: 'text' },
  '.png': { mimeType: 'image/png', kind: 'image' },
  '.ppt': { mimeType: 'application/vnd.ms-powerpoint', kind: 'binary' },
  '.pptx': {
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    kind: 'binary'
  },
  '.py': { mimeType: 'text/plain; charset=utf-8', kind: 'text' },
  '.rb': { mimeType: 'text/plain; charset=utf-8', kind: 'text' },
  '.rss': { mimeType: 'application/rss+xml; charset=utf-8', kind: 'text' },
  '.scss': { mimeType: 'text/plain; charset=utf-8', kind: 'text' },
  '.sh': { mimeType: 'text/plain; charset=utf-8', kind: 'text' },
  '.sql': { mimeType: 'text/plain; charset=utf-8', kind: 'text' },
  '.svg': { mimeType: 'image/svg+xml; charset=utf-8', kind: 'image' },
  '.tar': { mimeType: 'application/x-tar', kind: 'binary' },
  '.text': { mimeType: 'text/plain; charset=utf-8', kind: 'text' },
  '.tif': { mimeType: 'image/tiff', kind: 'image' },
  '.tiff': { mimeType: 'image/tiff', kind: 'image' },
  '.toml': { mimeType: 'text/plain; charset=utf-8', kind: 'text' },
  '.ts': { mimeType: 'text/plain; charset=utf-8', kind: 'text' },
  '.tsx': { mimeType: 'text/plain; charset=utf-8', kind: 'text' },
  '.ttf': { mimeType: 'font/ttf', kind: 'font' },
  '.txt': { mimeType: 'text/plain; charset=utf-8', kind: 'text' },
  '.wasm': { mimeType: 'application/wasm', kind: 'binary' },
  '.wav': { mimeType: 'audio/wav', kind: 'audio' },
  '.webm': { mimeType: 'video/webm', kind: 'video' },
  '.webp': { mimeType: 'image/webp', kind: 'image' },
  '.woff': { mimeType: 'font/woff', kind: 'font' },
  '.woff2': { mimeType: 'font/woff2', kind: 'font' },
  '.xhtml': { mimeType: 'application/xhtml+xml; charset=utf-8', kind: 'html' },
  '.xls': { mimeType: 'application/vnd.ms-excel', kind: 'binary' },
  '.xlsx': {
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    kind: 'binary'
  },
  '.xml': { mimeType: 'application/xml; charset=utf-8', kind: 'text' },
  '.yaml': { mimeType: 'text/yaml; charset=utf-8', kind: 'text' },
  '.yml': { mimeType: 'text/yaml; charset=utf-8', kind: 'text' },
  '.zip': { mimeType: 'application/zip', kind: 'binary' }
};

const defaultDescriptor = {
  mimeType: 'application/octet-stream',
  kind: 'binary'
};

function getContentDescriptor(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  return types[extension] ?? defaultDescriptor;
}

function isHtmlFile(filePath) {
  return getContentDescriptor(filePath).kind === 'html';
}

module.exports = {
  getContentDescriptor,
  isHtmlFile
};
