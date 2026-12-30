const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const archiverPkg = require('archiver');
const createZipArchiver = () => {
  if (typeof archiverPkg === 'function') {
    return archiverPkg('zip', { zlib: { level: 9 } });
  }
  if (archiverPkg && typeof archiverPkg.ZipArchive === 'function') {
    return new archiverPkg.ZipArchive({ zlib: { level: 9 } });
  }
  throw new Error('ZIP archiver module is unavailable.');
};
const { safeDownloadName, normalizeImageFormat } = require('../utils/file-validation');

const FORMAT_MIME = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
};

const FORMAT_EXT = {
  jpeg: '.jpg',
  png: '.png',
  webp: '.webp',
  avif: '.avif',
};

async function convertImages({ files, sessionDir, format, quality, width, height, fit }) {
  const targetFormat = normalizeImageFormat(format);
  if (!targetFormat) {
    throw new Error('Unsupported output format. Choose JPG, PNG, WebP, or AVIF.');
  }

  const q = Math.min(100, Math.max(1, Number(quality) || 85));
  const w = width ? Math.min(10000, Math.max(1, Math.round(Number(width)))) : null;
  const h = height ? Math.min(10000, Math.max(1, Math.round(Number(height)))) : null;
  const allowedFits = new Set(['cover', 'contain', 'fill', 'inside', 'outside']);
  const fitMode = allowedFits.has(fit) ? fit : 'inside';

  const outputs = [];

  for (const file of files) {
    let pipeline = sharp(file.path, { failOn: 'error' }).rotate();

    if (w || h) {
      pipeline = pipeline.resize({
        width: w || undefined,
        height: h || undefined,
        fit: fitMode,
        withoutEnlargement: true,
      });
    }

    if (targetFormat === 'jpeg') {
      pipeline = pipeline.flatten({ background: '#ffffff' }).jpeg({ quality: q, mozjpeg: true });
    } else if (targetFormat === 'png') {
      pipeline = pipeline.png({
        quality: q,
        compressionLevel: 9,
      });
    } else if (targetFormat === 'webp') {
      pipeline = pipeline.webp({ quality: q });
    } else if (targetFormat === 'avif') {
      pipeline = pipeline.avif({ quality: q });
    }

    const storedName = `${crypto.randomUUID()}${FORMAT_EXT[targetFormat]}`;
    const outPath = path.join(sessionDir, storedName);

    try {
      const info = await pipeline.toFile(outPath);
      const baseName = path.basename(file.originalname, path.extname(file.originalname));
      const downloadName = safeDownloadName(`${baseName}${FORMAT_EXT[targetFormat]}`, `converted${FORMAT_EXT[targetFormat]}`);
      outputs.push({
        storedName,
        outPath,
        downloadName,
        mimeType: FORMAT_MIME[targetFormat],
        originalSize: file.size,
        outputSize: info.size,
        width: info.width,
        height: info.height,
        format: targetFormat === 'jpeg' ? 'jpg' : targetFormat,
      });
    } catch (err) {
      if (targetFormat === 'avif') {
        throw new Error('AVIF conversion is not supported on this server environment.');
      }
      throw new Error(`Failed to convert "${file.originalname}": ${err.message}`);
    }
  }

  // If multiple files, bundle them into a ZIP archive for a single clean download
  let bundle = null;
  if (outputs.length > 1) {
    const zipStoredName = `${crypto.randomUUID()}.zip`;
    const zipPath = path.join(sessionDir, zipStoredName);
    await createZipArchive(
      outputs.map((item) => ({ path: item.outPath, name: item.downloadName })),
      zipPath
    );
    bundle = {
      storedName: zipStoredName,
      downloadName: `converted-images-${Date.now()}.zip`,
      mimeType: 'application/zip',
      outputSize: fs.statSync(zipPath).size,
    };
  }

  return { outputs, bundle };
}

function createZipArchive(items, zipPath) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const output = fs.createWriteStream(zipPath);
    let archive;
    try {
      archive = createZipArchiver();
    } catch (err) {
      output.destroy();
      return fail(err);
    }

    output.on('error', fail);
    output.on('close', () => {
      if (!settled) {
        settled = true;
        resolve(zipPath);
      }
    });
    archive.on('error', fail);

    archive.pipe(output);

    const usedNames = new Set();
    for (const item of items) {
      let entryName = item.name;
      if (usedNames.has(entryName)) {
        const ext = path.extname(entryName);
        const base = path.basename(entryName, ext);
        let counter = 2;
        while (usedNames.has(`${base}_${counter}${ext}`)) {
          counter += 1;
        }
        entryName = `${base}_${counter}${ext}`;
      }
      usedNames.add(entryName);
      archive.file(item.path, { name: entryName });
    }

    archive.finalize();
  });
}

module.exports = {
  convertImages,
  createZipArchive,
};
