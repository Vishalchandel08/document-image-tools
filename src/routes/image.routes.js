const express = require('express');
const { uploadLimiter } = require('../middleware/rate-limit');
const { enforceGuestImageLimit } = require('../middleware/auth');
const { imageUpload, handleMulterError } = require('../middleware/upload');
const imageController = require('../controllers/image.controller');

const router = express.Router();

router.post(
  '/convert',
  uploadLimiter,
  enforceGuestImageLimit,
  imageUpload.array('images', Number(process.env.MAX_FILES_PER_BATCH || 10)),
  handleMulterError,
  imageController.convert
);

router.get('/download/:fileId', imageController.download);

module.exports = router;
