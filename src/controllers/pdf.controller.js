const { isValidPdfFile, isValidImageFile } = require('../utils/file-validation');
const {
  createTempSession,
  registerOutputFile,
  getOutputFile,
  touchSession,
  deleteSession,
  scheduleFileDeletion,
} = require('../utils/session-manager');
const pdfService = require('../services/pdf.service');

function respondWithOutput(res, sessionId, output, extra = {}) {
  const fileId = registerOutputFile({
    sessionId,
    storedName: output.storedName,
    downloadName: output.downloadName,
    mimeType: output.mimeType,
  });
  const isPdf = output.mimeType === 'application/pdf';
  return res.json({
    ok: true,
    fileId,
    mimeType: output.mimeType,
    downloadName: output.downloadName,
    downloadUrl: `/api/pdf/download/${fileId}`,
    previewUrl: isPdf ? `/api/pdf/preview/${fileId}` : null,
    outputSize: output.outputSize,
    pageCount: output.pageCount,
    ...extra,
  });
}

function validateSinglePdf(req, res) {
  const session = req.tempSession;
  const file = req.file || (req.files && req.files[0]);
  if (!file) {
    if (session) deleteSession(session.sessionId);
    res.status(400).json({ error: 'Please upload a PDF file.' });
    return null;
  }
  if (!isValidPdfFile(file.path, file.originalname, file.mimetype)) {
    deleteSession(session.sessionId);
    res.status(400).json({ error: `Invalid or corrupted PDF file: ${file.originalname}` });
    return null;
  }
  return file;
}

async function merge(req, res) {
  const session = req.tempSession;
  try {
    if (!req.files || req.files.length < 2) {
      if (session) deleteSession(session.sessionId);
      return res.status(400).json({ error: 'Upload at least 2 PDF files to merge.' });
    }
    for (const file of req.files) {
      if (!isValidPdfFile(file.path, file.originalname, file.mimetype)) {
        deleteSession(session.sessionId);
        return res.status(400).json({ error: `Invalid PDF file: ${file.originalname}` });
      }
    }
    const output = await pdfService.mergePdfs({ files: req.files, sessionDir: session.dir });
    return respondWithOutput(res, session.sessionId, output);
  } catch (err) {
    if (session) deleteSession(session.sessionId);
    return res.status(400).json({ error: err.message || 'Failed to merge PDFs.' });
  }
}

async function split(req, res) {
  const file = validateSinglePdf(req, res);
  if (!file) return;
  try {
    const output = await pdfService.splitPdf({
      file,
      sessionDir: req.tempSession.dir,
      pagesSpec: req.body.pages,
    });
    return respondWithOutput(res, req.tempSession.sessionId, output);
  } catch (err) {
    deleteSession(req.tempSession.sessionId);
    return res.status(400).json({ error: err.message || 'Failed to split PDF.' });
  }
}

async function extract(req, res) {
  const file = validateSinglePdf(req, res);
  if (!file) return;
  try {
    const output = await pdfService.extractPages({
      file,
      sessionDir: req.tempSession.dir,
      pagesSpec: req.body.pages,
    });
    return respondWithOutput(res, req.tempSession.sessionId, output);
  } catch (err) {
    deleteSession(req.tempSession.sessionId);
    return res.status(400).json({ error: err.message || 'Failed to extract pages.' });
  }
}

async function removePages(req, res) {
  const file = validateSinglePdf(req, res);
  if (!file) return;
  try {
    const output = await pdfService.deletePages({
      file,
      sessionDir: req.tempSession.dir,
      pagesSpec: req.body.pages,
    });
    return respondWithOutput(res, req.tempSession.sessionId, output);
  } catch (err) {
    deleteSession(req.tempSession.sessionId);
    return res.status(400).json({ error: err.message || 'Failed to delete pages.' });
  }
}

async function rotate(req, res) {
  const file = validateSinglePdf(req, res);
  if (!file) return;
  try {
    const output = await pdfService.rotatePages({
      file,
      sessionDir: req.tempSession.dir,
      angle: req.body.angle || 90,
      pagesSpec: req.body.pages,
    });
    return respondWithOutput(res, req.tempSession.sessionId, output);
  } catch (err) {
    deleteSession(req.tempSession.sessionId);
    return res.status(400).json({ error: err.message || 'Failed to rotate PDF.' });
  }
}

async function rearrange(req, res) {
  const file = validateSinglePdf(req, res);
  if (!file) return;
  try {
    const output = await pdfService.rearrangePages({
      file,
      sessionDir: req.tempSession.dir,
      orderSpec: req.body.order,
    });
    return respondWithOutput(res, req.tempSession.sessionId, output);
  } catch (err) {
    deleteSession(req.tempSession.sessionId);
    return res.status(400).json({ error: err.message || 'Failed to rearrange pages.' });
  }
}

async function addText(req, res) {
  const file = validateSinglePdf(req, res);
  if (!file) return;
  try {
    const output = await pdfService.addTextToPdf({
      file,
      sessionDir: req.tempSession.dir,
      text: req.body.text,
      pageNumber: req.body.pageNumber,
      x: req.body.x,
      y: req.body.y,
      fontSize: req.body.fontSize,
      color: req.body.color,
      coverBackground: req.body.coverBackground,
      bgColor: req.body.bgColor,
    });
    return respondWithOutput(res, req.tempSession.sessionId, output);
  } catch (err) {
    deleteSession(req.tempSession.sessionId);
    return res.status(400).json({ error: err.message || 'Failed to add text to PDF.' });
  }
}

async function addImage(req, res) {
  const session = req.tempSession;
  try {
    const pdfFile = req.files && req.files.pdf && req.files.pdf[0];
    const imageFile = req.files && req.files.image && req.files.image[0];
    if (!pdfFile || !imageFile) {
      if (session) deleteSession(session.sessionId);
      return res.status(400).json({ error: 'Upload both a PDF file and an image file.' });
    }
    if (!isValidPdfFile(pdfFile.path, pdfFile.originalname, pdfFile.mimetype)) {
      deleteSession(session.sessionId);
      return res.status(400).json({ error: 'Invalid PDF file.' });
    }
    if (!isValidImageFile(imageFile.path, imageFile.originalname, imageFile.mimetype)) {
      deleteSession(session.sessionId);
      return res.status(400).json({ error: 'Invalid image file.' });
    }
    const output = await pdfService.addImageToPdf({
      pdfFile,
      imageFile,
      sessionDir: session.dir,
      pageNumber: req.body.pageNumber,
      x: req.body.x,
      y: req.body.y,
      width: req.body.width,
    });
    return respondWithOutput(res, session.sessionId, output);
  } catch (err) {
    if (session) deleteSession(session.sessionId);
    return res.status(400).json({ error: err.message || 'Failed to add image to PDF.' });
  }
}

async function compress(req, res) {
  const file = validateSinglePdf(req, res);
  if (!file) return;
  try {
    const output = await pdfService.compressPdf({
      file,
      sessionDir: req.tempSession.dir,
    });
    return respondWithOutput(res, req.tempSession.sessionId, output, {
      originalSize: output.originalSize,
      savedBytes: output.savedBytes,
    });
  } catch (err) {
    deleteSession(req.tempSession.sessionId);
    return res.status(400).json({ error: err.message || 'Failed to compress PDF.' });
  }
}

function preview(req, res) {
  const file = getOutputFile(req.params.fileId);
  if (!file) {
    return res.status(404).json({ error: 'Preview file not found or has expired.' });
  }
  touchSession(file.sessionId);
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${file.downloadName}"`);
  return res.sendFile(file.fullPath);
}

function download(req, res) {
  const file = getOutputFile(req.params.fileId);
  if (!file) {
    return res.status(404).json({ error: 'File not found or has expired.' });
  }
  res.download(file.fullPath, file.downloadName, (err) => {
    if (!err) {
      scheduleFileDeletion(file.fileId);
    }
  });
}

async function fromText(req, res) {
  const session = createTempSession();
  try {
    const { title, text, fontSize } = req.body;
    const output = await pdfService.createPdfFromText({
      title: title || 'edited-document',
      text: text || '',
      fontSize,
      sessionDir: session.dir,
    });
    return respondWithOutput(res, session.sessionId, output);
  } catch (err) {
    deleteSession(session.sessionId);
    return res.status(400).json({ error: err.message || 'Failed to generate PDF from text.' });
  }
}

module.exports = {
  merge,
  split,
  extract,
  removePages,
  rotate,
  rearrange,
  addText,
  addImage,
  compress,
  fromText,
  preview,
  download,
};
