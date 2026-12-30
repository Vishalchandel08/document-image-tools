const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { PDFDocument, StandardFonts, rgb, degrees } = require('pdf-lib');
const sharp = require('sharp');
const { parsePageSelection, safeDownloadName } = require('../utils/file-validation');
const { createZipArchive } = require('./image.service');

async function loadPdf(filePath) {
  const bytes = fs.readFileSync(filePath);
  return PDFDocument.load(bytes, { ignoreEncryption: false });
}

async function savePdf(pdfDoc, sessionDir, downloadBaseName, options = {}) {
  const bytes = await pdfDoc.save({
    useObjectStreams: options.useObjectStreams !== false,
    addDefaultPage: false,
  });
  const storedName = `${crypto.randomUUID()}.pdf`;
  const outPath = path.join(sessionDir, storedName);
  fs.writeFileSync(outPath, bytes);
  return {
    storedName,
    outPath,
    downloadName: safeDownloadName(`${downloadBaseName}.pdf`, 'edited.pdf'),
    mimeType: 'application/pdf',
    outputSize: bytes.length,
    pageCount: pdfDoc.getPageCount(),
  };
}

async function mergePdfs({ files, sessionDir }) {
  if (!files || files.length < 2) {
    throw new Error('Upload at least 2 PDF files to merge.');
  }
  const merged = await PDFDocument.create();
  for (const file of files) {
    const src = await loadPdf(file.path);
    const copied = await merged.copyPages(src, src.getPageIndices());
    copied.forEach((page) => merged.addPage(page));
  }
  return savePdf(merged, sessionDir, 'merged-document');
}

async function splitPdf({ file, sessionDir, pagesSpec }) {
  const src = await loadPdf(file.path);
  const totalPages = src.getPageCount();
  const baseName = path.basename(file.originalname, path.extname(file.originalname));

  // Split into individual single-page PDFs (or only selected pages if specified)
  const targetIndices = pagesSpec
    ? Array.from(new Set(parsePageSelection(pagesSpec, totalPages)))
    : src.getPageIndices();

  if (targetIndices.length === 0) {
    throw new Error('No pages selected to split.');
  }

  const createdFiles = [];
  for (const idx of targetIndices) {
    const single = await PDFDocument.create();
    const [copied] = await single.copyPages(src, [idx]);
    single.addPage(copied);
    const saved = await savePdf(single, sessionDir, `${baseName}-page-${idx + 1}`);
    createdFiles.push(saved);
  }

  if (createdFiles.length === 1) {
    return createdFiles[0];
  }

  const zipStoredName = `${crypto.randomUUID()}.zip`;
  const zipPath = path.join(sessionDir, zipStoredName);
  await createZipArchive(
    createdFiles.map((f) => ({ path: f.outPath, name: f.downloadName })),
    zipPath
  );
  return {
    storedName: zipStoredName,
    outPath: zipPath,
    downloadName: safeDownloadName(`${baseName}-split-pages.zip`, 'split-pages.zip'),
    mimeType: 'application/zip',
    outputSize: fs.statSync(zipPath).size,
    pageCount: createdFiles.length,
  };
}

async function extractPages({ file, sessionDir, pagesSpec }) {
  const src = await loadPdf(file.path);
  const indices = parsePageSelection(pagesSpec, src.getPageCount());
  if (indices.length === 0) {
    throw new Error('Specify pages to extract (e.g., 1,3-5).');
  }
  const dest = await PDFDocument.create();
  const copied = await dest.copyPages(src, indices);
  copied.forEach((p) => dest.addPage(p));
  const baseName = path.basename(file.originalname, path.extname(file.originalname));
  return savePdf(dest, sessionDir, `${baseName}-extracted`);
}

async function deletePages({ file, sessionDir, pagesSpec }) {
  const src = await loadPdf(file.path);
  const totalPages = src.getPageCount();
  const toDelete = new Set(parsePageSelection(pagesSpec, totalPages));
  if (toDelete.size === 0) {
    throw new Error('Specify pages to delete (e.g., 2,4).');
  }
  const keepIndices = [];
  for (let i = 0; i < totalPages; i += 1) {
    if (!toDelete.has(i)) keepIndices.push(i);
  }
  if (keepIndices.length === 0) {
    throw new Error('Cannot delete all pages from a PDF.');
  }
  const dest = await PDFDocument.create();
  const copied = await dest.copyPages(src, keepIndices);
  copied.forEach((p) => dest.addPage(p));
  const baseName = path.basename(file.originalname, path.extname(file.originalname));
  return savePdf(dest, sessionDir, `${baseName}-pages-deleted`);
}

async function rotatePages({ file, sessionDir, angle, pagesSpec }) {
  const rot = Number(angle);
  if (![90, 180, 270, -90].includes(rot)) {
    throw new Error('Rotation angle must be 90, 180, 270, or -90 degrees.');
  }
  const pdfDoc = await loadPdf(file.path);
  const totalPages = pdfDoc.getPageCount();
  const indices = pagesSpec
    ? Array.from(new Set(parsePageSelection(pagesSpec, totalPages)))
    : pdfDoc.getPageIndices();

  for (const idx of indices) {
    const page = pdfDoc.getPage(idx);
    const current = page.getRotation().angle;
    page.setRotation(degrees((current + rot + 360) % 360));
  }
  const baseName = path.basename(file.originalname, path.extname(file.originalname));
  return savePdf(pdfDoc, sessionDir, `${baseName}-rotated`);
}

async function rearrangePages({ file, sessionDir, orderSpec }) {
  const src = await loadPdf(file.path);
  const indices = parsePageSelection(orderSpec, src.getPageCount());
  if (indices.length === 0) {
    throw new Error('Specify the new page order (e.g., 3,1,2).');
  }
  const dest = await PDFDocument.create();
  const copied = await dest.copyPages(src, indices);
  copied.forEach((p) => dest.addPage(p));
  const baseName = path.basename(file.originalname, path.extname(file.originalname));
  return savePdf(dest, sessionDir, `${baseName}-rearranged`);
}

function parseHexColor(hex) {
  const cleaned = String(hex || '#111827').replace('#', '').trim();
  if (!/^[a-f0-9]{6}$/i.test(cleaned)) {
    return rgb(0.07, 0.09, 0.15);
  }
  const r = parseInt(cleaned.slice(0, 2), 16) / 255;
  const g = parseInt(cleaned.slice(2, 4), 16) / 255;
  const b = parseInt(cleaned.slice(4, 6), 16) / 255;
  return rgb(r, g, b);
}

async function addTextToPdf({
  file,
  sessionDir,
  text,
  pageNumber,
  x,
  y,
  fontSize,
  color,
  coverBackground,
  bgColor,
}) {
  const content = String(text || '').trim();
  if (!content) {
    throw new Error('Text content is required.');
  }
  const pdfDoc = await loadPdf(file.path);
  const totalPages = pdfDoc.getPageCount();
  const targetIdx = pageNumber ? Number(pageNumber) - 1 : 0;
  if (!Number.isInteger(targetIdx) || targetIdx < 0 || targetIdx >= totalPages) {
    throw new Error(`Page number must be between 1 and ${totalPages}.`);
  }

  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const page = pdfDoc.getPage(targetIdx);
  const size = Math.min(120, Math.max(6, Number(fontSize) || 18));
  const posX = Number.isFinite(Number(x)) ? Number(x) : 48;
  const posY = Number.isFinite(Number(y)) ? Number(y) : page.getHeight() - 72;

  const lines = content.split(/\r?\n/);
  const lineHeight = size * 1.25;

  if (coverBackground === true || coverBackground === 'true' || coverBackground === 'on') {
    const padX = 4;
    const padY = 4;
    const maxLineWidth = Math.max(...lines.map((line) => font.widthOfTextAtSize(line, size)), 20);
    const totalHeight = lines.length * lineHeight;
    page.drawRectangle({
      x: posX - padX,
      y: posY - (lines.length - 1) * lineHeight - size * 0.25 - padY,
      width: maxLineWidth + padX * 2,
      height: totalHeight + padY * 2,
      color: parseHexColor(bgColor || '#ffffff'),
    });
  }

  lines.forEach((line, i) => {
    page.drawText(line, {
      x: posX,
      y: posY - i * lineHeight,
      size,
      font,
      color: parseHexColor(color),
    });
  });

  const baseName = path.basename(file.originalname, path.extname(file.originalname));
  return savePdf(pdfDoc, sessionDir, `${baseName}-text-added`);
}

async function addImageToPdf({ pdfFile, imageFile, sessionDir, pageNumber, x, y, width }) {
  const pdfDoc = await loadPdf(pdfFile.path);
  const totalPages = pdfDoc.getPageCount();
  const targetIdx = pageNumber ? Number(pageNumber) - 1 : 0;
  if (!Number.isInteger(targetIdx) || targetIdx < 0 || targetIdx >= totalPages) {
    throw new Error(`Page number must be between 1 and ${totalPages}.`);
  }

  // Convert any supported image cleanly to PNG buffer via Sharp for reliable embedding
  const pngBuffer = await sharp(imageFile.path).rotate().png().toBuffer();
  const embedded = await pdfDoc.embedPng(pngBuffer);

  const page = pdfDoc.getPage(targetIdx);
  const maxWidth = page.getWidth() - 40;
  const desiredWidth = width ? Math.min(maxWidth, Math.max(20, Number(width))) : Math.min(200, embedded.width);
  const scale = desiredWidth / embedded.width;
  const desiredHeight = embedded.height * scale;

  const posX = Number.isFinite(Number(x)) ? Number(x) : 48;
  const posY = Number.isFinite(Number(y)) ? Number(y) : Math.max(20, page.getHeight() - desiredHeight - 48);

  page.drawImage(embedded, {
    x: posX,
    y: posY,
    width: desiredWidth,
    height: desiredHeight,
  });

  const baseName = path.basename(pdfFile.originalname, path.extname(pdfFile.originalname));
  return savePdf(pdfDoc, sessionDir, `${baseName}-image-added`);
}

async function compressPdf({ file, sessionDir }) {
  const src = await loadPdf(file.path);
  const originalSize = fs.statSync(file.path).size;

  // Rebuild clean document to strip unused objects & redundant metadata
  const optimized = await PDFDocument.create();
  const copied = await optimized.copyPages(src, src.getPageIndices());
  copied.forEach((p) => optimized.addPage(p));
  optimized.setProducer('Document & Image Tools');
  optimized.setCreator('Document & Image Tools');

  const baseName = path.basename(file.originalname, path.extname(file.originalname));
  const result = await savePdf(optimized, sessionDir, `${baseName}-compressed`, {
    useObjectStreams: true,
  });

  return {
    ...result,
    originalSize,
    savedBytes: Math.max(0, originalSize - result.outputSize),
  };
}

function wrapTextLine(line, font, fontSize, maxWidth) {
  if (!line.trim()) return [''];
  const words = line.split(/\s+/);
  const result = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) result.push(current);
      // Handle single very long word by splitting characters
      if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          const next = chunk + ch;
          if (font.widthOfTextAtSize(next, fontSize) <= maxWidth) {
            chunk = next;
          } else {
            if (chunk) result.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }
  if (current) result.push(current);
  return result;
}

async function createPdfFromText({ title, text, sessionDir, fontSize = 11 }) {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 612; // Letter width in pt
  const pageHeight = 792; // Letter height in pt
  const margin = 54;
  const usableWidth = pageWidth - margin * 2;
  const size = Math.min(24, Math.max(8, Number(fontSize) || 11));
  const lineHeight = size * 1.45;

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let cursorY = pageHeight - margin;

  const cleanTitle = String(title || '').trim();
  if (cleanTitle) {
    const titleLines = wrapTextLine(cleanTitle, boldFont, 16, usableWidth);
    for (const tLine of titleLines) {
      if (cursorY < margin + 20) {
        page = pdfDoc.addPage([pageWidth, pageHeight]);
        cursorY = pageHeight - margin;
      }
      page.drawText(tLine, {
        x: margin,
        y: cursorY,
        size: 16,
        font: boldFont,
        color: rgb(0.06, 0.09, 0.16),
      });
      cursorY -= 22;
    }
    cursorY -= 8;
  }

  // Replace unsupported control/non-WinAnsi characters safely for StandardFonts
  const safeText = String(text || '').replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, ' ');
  const paragraphs = safeText.split(/\r?\n/);

  for (const para of paragraphs) {
    const lines = wrapTextLine(para, font, size, usableWidth);
    for (const line of lines) {
      if (cursorY < margin + lineHeight) {
        page = pdfDoc.addPage([pageWidth, pageHeight]);
        cursorY = pageHeight - margin;
      }
      if (line) {
        page.drawText(line, {
          x: margin,
          y: cursorY,
          size,
          font,
          color: rgb(0.1, 0.13, 0.19),
        });
      }
      cursorY -= lineHeight;
    }
  }

  return savePdf(pdfDoc, sessionDir, cleanTitle || 'edited-document');
}

module.exports = {
  mergePdfs,
  splitPdf,
  extractPages,
  deletePages,
  rotatePages,
  rearrangePages,
  addTextToPdf,
  addImageToPdf,
  compressPdf,
  createPdfFromText,
};
