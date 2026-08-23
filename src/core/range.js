'use strict';

function parseByteRange(rangeHeader, fileSize) {
  if (rangeHeader === undefined) {
    return undefined;
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());

  if (match === null || fileSize <= 0) {
    return 'invalid';
  }

  const startText = match[1] ?? '';
  const endText = match[2] ?? '';

  if (startText === '' && endText === '') {
    return 'invalid';
  }

  if (startText === '') {
    const suffixLength = Number.parseInt(endText, 10);

    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) {
      return 'invalid';
    }

    return {
      start: Math.max(fileSize - suffixLength, 0),
      end: fileSize - 1
    };
  }

  const start = Number.parseInt(startText, 10);
  const requestedEnd = endText === ''
    ? fileSize - 1
    : Number.parseInt(endText, 10);

  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(requestedEnd) ||
    start < 0 ||
    start >= fileSize ||
    requestedEnd < start
  ) {
    return 'invalid';
  }

  return {
    start,
    end: Math.min(requestedEnd, fileSize - 1)
  };
}

module.exports = {
  parseByteRange
};
