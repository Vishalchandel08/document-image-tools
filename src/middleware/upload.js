const crypto = require('crypto');
const multer = require('multer');
const { createTempSession, deleteSession } = require('../utils/session-manager');
const {
  ALLOWED_IMAGE_EXTENSIONS,
  ALLOWED_IMAGE_MIMES,
  ALLOWED_PDF_EXTENSIONS,
  ALLOWED_PDF_MIMES,
  ALLOWED_DOCX_EXTENSIONS,
  ALLOWED_DOCX_MIMES,
  sanitizeExtension,
} = require('../utils/file-validation');

const MAX_FILES = Number(process.env.MAX_FILES_PER_BATCH || 10);
const MAX_IMAGE_BYTES = Number(process.env.MAX_IMAGE_SIZE_MB || 10) * 1024 * 1024;
const MAX_PDF_BYTES = Number(process.env.MAX_PDF_SIZE_MB || 25) * 1024 * 1024;
const MAX_DOCX_BYTES = Number(process.env.MAX_DOCX_SIZE_MB || 15) * 1024 * 1024;

function ensureUploadSession(req) {
  if (!req.tempSession) {
    req.tempSession = createTempSession();
  }
  return req.tempSession;
}

function createDiskStorage(allowedExtensions) {
  return multer.diskStorage({
    destination(req, _file, cb) {
      try {
        const session = ensureUploadSession(req);
        cb(null, session.dir);
      } catch (err) {
        cb(err);
      }
    },
    filename(_req, file, cb) {
      const ext = sanitizeExtension(file.originalname);
      const safeExt = allowedExtensions.has(ext) ? ext : '';
      cb(null, `${crypto.randomUUID()}${safeExt}`);
    },
  });
}

function createFileFilter(allowedExtensions, allowedMimes, label) {
  return (_req, file, cb) => {
    const ext = sanitizeExtension(file.originalname);
    if (!allowedExtensions.has(ext) || !allowedMimes.has(file.mimetype)) {
      return cb(new Error(`Unsupported ${label} file type: ${file.originalname}`));
    }
    return cb(null, true);
  };
}

const imageUpload = multer({
  storage: createDiskStorage(ALLOWED_IMAGE_EXTENSIONS),
  limits: { fileSize: MAX_IMAGE_BYTES, files: MAX_FILES },
  fileFilter: createFileFilter(ALLOWED_IMAGE_EXTENSIONS, ALLOWED_IMAGE_MIMES, 'image'),
});

const pdfUpload = multer({
  storage: createDiskStorage(ALLOWED_PDF_EXTENSIONS),
  limits: { fileSize: MAX_PDF_BYTES, files: MAX_FILES },
  fileFilter: createFileFilter(ALLOWED_PDF_EXTENSIONS, ALLOWED_PDF_MIMES, 'PDF'),
});

const pdfAndImageUpload = multer({
  storage: createDiskStorage(new Set([...ALLOWED_PDF_EXTENSIONS, ...ALLOWED_IMAGE_EXTENSIONS])),
  limits: { fileSize: MAX_PDF_BYTES, files: 2 },
  fileFilter(_req, file, cb) {
    const ext = sanitizeExtension(file.originalname);
    const isPdf = ALLOWED_PDF_EXTENSIONS.has(ext) && ALLOWED_PDF_MIMES.has(file.mimetype);
    const isImg = ALLOWED_IMAGE_EXTENSIONS.has(ext) && ALLOWED_IMAGE_MIMES.has(file.mimetype);
    if (!isPdf && !isImg) {
      return cb(new Error(`Unsupported file type: ${file.originalname}. Upload a PDF and an image.`));
    }
    return cb(null, true);
  },
});

const docxUpload = multer({
  storage: createDiskStorage(ALLOWED_DOCX_EXTENSIONS),
  limits: { fileSize: MAX_DOCX_BYTES, files: 1 },
  fileFilter: createFileFilter(ALLOWED_DOCX_EXTENSIONS, ALLOWED_DOCX_MIMES, 'DOCX'),
});

function handleMulterError(err, req, res, next) {
  if (!err) return next();
  if (req.tempSession && req.tempSession.sessionId) {
    deleteSession(req.tempSession.sessionId);
  }
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'Uploaded file exceeds the maximum allowed size.' });
    }
    if (err.code === 'LIMIT_FILE_COUNT') {
      return res.status(400).json({ error: `You can upload at most ${MAX_FILES} files at once.` });
    }
    return res.status(400).json({ error: err.message });
  }
  return res.status(400).json({ error: err.message || 'File upload failed.' });
}

module.exports = {
  imageUpload,
  pdfUpload,
  pdfAndImageUpload,
  docxUpload,
  handleMulterError,
};
