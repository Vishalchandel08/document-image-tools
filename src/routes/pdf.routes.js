const express = require('express');
const { uploadLimiter } = require('../middleware/rate-limit');
const { pdfUpload, pdfAndImageUpload, handleMulterError } = require('../middleware/upload');
const pdfController = require('../controllers/pdf.controller');

const router = express.Router();

router.post(
  '/merge',
  uploadLimiter,
  pdfUpload.array('files', Number(process.env.MAX_FILES_PER_BATCH || 10)),
  handleMulterError,
  pdfController.merge
);
router.post('/split', uploadLimiter, pdfUpload.single('file'), handleMulterError, pdfController.split);
router.post('/extract', uploadLimiter, pdfUpload.single('file'), handleMulterError, pdfController.extract);
router.post('/delete-pages', uploadLimiter, pdfUpload.single('file'), handleMulterError, pdfController.removePages);
router.post('/rotate', uploadLimiter, pdfUpload.single('file'), handleMulterError, pdfController.rotate);
router.post('/rearrange', uploadLimiter, pdfUpload.single('file'), handleMulterError, pdfController.rearrange);
router.post('/add-text', uploadLimiter, pdfUpload.single('file'), handleMulterError, pdfController.addText);
router.post(
  '/add-image',
  uploadLimiter,
  pdfAndImageUpload.fields([
    { name: 'pdf', maxCount: 1 },
    { name: 'image', maxCount: 1 },
  ]),
  handleMulterError,
  pdfController.addImage
);
router.post('/compress', uploadLimiter, pdfUpload.single('file'), handleMulterError, pdfController.compress);
router.post('/from-text', pdfController.fromText);

router.get('/preview/:fileId', pdfController.preview);
router.get('/download/:fileId', pdfController.download);

module.exports = router;
