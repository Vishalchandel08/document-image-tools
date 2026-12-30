const { isValidImageFile } = require('../utils/file-validation');
const {
  registerOutputFile,
  getOutputFile,
  deleteSession,
  scheduleFileDeletion,
} = require('../utils/session-manager');
const { convertImages } = require('../services/image.service');
const { recordGuestConversion } = require('../middleware/auth');

async function convert(req, res) {
  const session = req.tempSession;
  try {
    if (!req.files || req.files.length === 0) {
      if (session) deleteSession(session.sessionId);
      return res.status(400).json({ error: 'Please upload at least one image file.' });
    }

    for (const file of req.files) {
      if (!isValidImageFile(file.path, file.originalname, file.mimetype)) {
        deleteSession(session.sessionId);
        return res.status(400).json({
          error: `Invalid or corrupted image file: ${file.originalname}`,
        });
      }
    }

    const { format, quality, width, height, fit } = req.body;
    const { outputs, bundle } = await convertImages({
      files: req.files,
      sessionDir: session.dir,
      format,
      quality,
      width,
      height,
      fit,
    });

    const files = outputs.map((item) => {
      const fileId = registerOutputFile({
        sessionId: session.sessionId,
        storedName: item.storedName,
        downloadName: item.downloadName,
        mimeType: item.mimeType,
      });
      return {
        fileId,
        downloadName: item.downloadName,
        downloadUrl: `/api/images/download/${fileId}`,
        originalSize: item.originalSize,
        outputSize: item.outputSize,
        width: item.width,
        height: item.height,
        format: item.format,
      };
    });

    let zip = null;
    if (bundle) {
      const zipId = registerOutputFile({
        sessionId: session.sessionId,
        storedName: bundle.storedName,
        downloadName: bundle.downloadName,
        mimeType: bundle.mimeType,
      });
      zip = {
        fileId: zipId,
        downloadName: bundle.downloadName,
        downloadUrl: `/api/images/download/${zipId}`,
        outputSize: bundle.outputSize,
      };
    }

    const guestUsage = recordGuestConversion(req);

    return res.json({
      ok: true,
      files,
      zip,
      guestUsage,
    });
  } catch (err) {
    if (session) deleteSession(session.sessionId);
    console.error('[image] Conversion error:', err.message);
    return res.status(400).json({ error: err.message || 'Image conversion failed.' });
  }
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

module.exports = {
  convert,
  download,
};
