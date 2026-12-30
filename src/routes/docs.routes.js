const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { uploadLimiter } = require('../middleware/rate-limit');
const { docxUpload, handleMulterError } = require('../middleware/upload');
const docsController = require('../controllers/docs.controller');

const router = express.Router();

// Local DOCX generation (works even without Google login)
router.post('/generate-docx', docsController.generateLocalDocx);
router.get('/download/:fileId', docsController.download);

// Google Docs & Drive endpoints (require OAuth sign-in)
router.get('/', requireAuth, docsController.listDocs);
router.get('/:documentId', requireAuth, docsController.readDoc);
router.put('/:documentId', requireAuth, docsController.saveDoc);
router.post('/:documentId/export', requireAuth, docsController.exportDoc);
router.post(
  '/import-docx',
  requireAuth,
  uploadLimiter,
  docxUpload.single('file'),
  handleMulterError,
  docsController.importDocx
);

module.exports = router;
