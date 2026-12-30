const fs = require('fs');
const path = require('path');

const ALLOWED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.gif', '.tiff', '.tif']);
const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
  'image/tiff',
]);

const ALLOWED_PDF_EXTENSIONS = new Set(['.pdf']);
const ALLOWED_PDF_MIMES = new Set(['application/pdf']);

const ALLOWED_DOCX_EXTENSIONS = new Set(['.docx']);
const ALLOWED_DOCX_MIMES = new Set([
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/octet-stream', // some browsers send generic MIME for .docx
]);

const OUTPUT_IMAGE_FORMATS = new Set(['jpeg', 'jpg', 'png', 'webp', 'avif']);

function sanitizeExtension(filename) {
  return path.extname(String(filename || '')).toLowerCase();
}

function readHeaderBytes(filePath, length = 16) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buffer = Buffer.alloc(length);
    const bytesRead = fs.readSync(fd, buffer, 0, length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    fs.closeSync(fd);
  }
}

function detectImageType(buffer) {
  if (buffer.length < 4) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }
  // GIF: GIF87a or GIF89a
  if (
    buffer.length >= 6 &&
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38
  ) {
    return 'gif';
  }
  // WebP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  // TIFF: II*\0 or MM\0*
  if (
    (buffer[0] === 0x49 && buffer[1] === 0x49 && buffer[2] === 0x2a && buffer[3] === 0x00) ||
    (buffer[0] === 0x4d && buffer[1] === 0x4d && buffer[2] === 0x00 && buffer[3] === 0x2a)
  ) {
    return 'tiff';
  }
  // AVIF / HEIF: ....ftypavif or ....ftypavis
  if (buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buffer.subarray(8, 12).toString('ascii');
    if (brand === 'avif' || brand === 'avis' || brand === 'mif1') {
      return 'avif';
    }
  }
  return null;
}

function isValidImageFile(filePath, originalName, mimeType) {
  const ext = sanitizeExtension(originalName);
  if (!ALLOWED_IMAGE_EXTENSIONS.has(ext)) return false;
  if (!ALLOWED_IMAGE_MIMES.has(mimeType)) return false;
  const header = readHeaderBytes(filePath, 16);
  return Boolean(detectImageType(header));
}

function isValidPdfFile(filePath, originalName, mimeType) {
  const ext = sanitizeExtension(originalName);
  if (!ALLOWED_PDF_EXTENSIONS.has(ext)) return false;
  if (!ALLOWED_PDF_MIMES.has(mimeType)) return false;
  const header = readHeaderBytes(filePath, 5);
  return header.toString('ascii') === '%PDF-';
}

function isValidDocxFile(filePath, originalName, mimeType) {
  const ext = sanitizeExtension(originalName);
  if (!ALLOWED_DOCX_EXTENSIONS.has(ext)) return false;
  if (!ALLOWED_DOCX_MIMES.has(mimeType)) return false;
  // DOCX files are ZIP archives starting with PK\x03\x04
  const header = readHeaderBytes(filePath, 4);
  return (
    header.length === 4 &&
    header[0] === 0x50 &&
    header[1] === 0x4b &&
    (header[2] === 0x03 || header[2] === 0x05 || header[2] === 0x07) &&
    (header[3] === 0x04 || header[3] === 0x06 || header[3] === 0x08)
  );
}

function safeDownloadName(name, fallback = 'download') {
  const cleaned = String(name || fallback)
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 120);
  return cleaned || fallback;
}

function normalizeImageFormat(format) {
  const value = String(format || 'png').toLowerCase().trim();
  if (!OUTPUT_IMAGE_FORMATS.has(value)) return null;
  return value === 'jpg' ? 'jpeg' : value;
}

function parsePageSelection(spec, maxPage) {
  const raw = String(spec || '').trim();
  if (!raw) return [];
  const pages = [];
  const parts = raw.split(',');
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const rangeMatch = trimmed.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (start < 1 || end < 1 || start > maxPage || end > maxPage) {
        throw new Error(`Page range "${trimmed}" is out of bounds (1-${maxPage}).`);
      }
      const step = start <= end ? 1 : -1;
      for (let p = start; step > 0 ? p <= end : p >= end; p += step) {
        pages.push(p - 1); // 0-indexed
      }
    } else if (/^\d+$/.test(trimmed)) {
      const page = Number(trimmed);
      if (page < 1 || page > maxPage) {
        throw new Error(`Page number ${page} is out of bounds (1-${maxPage}).`);
      }
      pages.push(page - 1);
    } else {
      throw new Error(`Invalid page specification: "${trimmed}".`);
    }
  }
  return pages;
}

module.exports = {
  ALLOWED_IMAGE_EXTENSIONS,
  ALLOWED_IMAGE_MIMES,
  ALLOWED_PDF_EXTENSIONS,
  ALLOWED_PDF_MIMES,
  ALLOWED_DOCX_EXTENSIONS,
  ALLOWED_DOCX_MIMES,
  sanitizeExtension,
  detectImageType,
  isValidImageFile,
  isValidPdfFile,
  isValidDocxFile,
  safeDownloadName,
  normalizeImageFormat,
  parsePageSelection,
};
