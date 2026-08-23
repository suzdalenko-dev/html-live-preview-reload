'use strict';

const { realpath } = require('node:fs/promises');
const path = require('node:path');

function isPathInside(rootPath, candidatePath) {
  const relativePath = path.relative(rootPath, candidatePath);

  return relativePath === '' || (
    !relativePath.startsWith(`..${path.sep}`) &&
    relativePath !== '..' &&
    !path.isAbsolute(relativePath)
  );
}

function resolveRequestPath(rootPath, encodedPathname) {
  let decodedPathname;

  try {
    decodedPathname = decodeURIComponent(encodedPathname);
  } catch {
    return undefined;
  }

  if (decodedPathname.includes('\0')) {
    return undefined;
  }

  const normalizedUrlPath = decodedPathname.replaceAll('\\', '/');
  const relativeUrlPath = normalizedUrlPath.replace(/^\/+/, '');
  const candidatePath = path.resolve(rootPath, relativeUrlPath || '.');

  return isPathInside(rootPath, candidatePath) ? candidatePath : undefined;
}

async function resolveRealPathInsideRoot(rootPath, candidatePath) {
  const [realRootPath, realCandidatePath] = await Promise.all([
    realpath(rootPath),
    realpath(candidatePath)
  ]);

  return isPathInside(realRootPath, realCandidatePath)
    ? realCandidatePath
    : undefined;
}

module.exports = {
  isPathInside,
  resolveRealPathInsideRoot,
  resolveRequestPath
};
