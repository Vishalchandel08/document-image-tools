const { isValidDocxFile } = require('../utils/file-validation');
const {
  createTempSession,
  registerOutputFile,
  getOutputFile,
  deleteSession,
  scheduleFileDeletion,
} = require('../utils/session-manager');
const googleService = require('../services/google.service');

async function listDocs(req, res) {
  try {
    const docs = await googleService.listGoogleDocs(req.session.tokens);
    return res.json({ ok: true, files: docs });
  } catch (err) {
    console.error('[docs] List failed:', err.message);
    return res.status(502).json({ error: 'Could not list Google Docs. Check your Google permissions and try again.' });
  }
}

async function readDoc(req, res) {
  try {
    const doc = await googleService.getGoogleDoc(req.session.tokens, req.params.documentId);
    return res.json({ ok: true, doc });
  } catch (err) {
    console.error('[docs] Read failed:', err.message);
    return res.status(502).json({ error: 'Could not load the selected Google Doc.' });
  }
}

async function saveDoc(req, res) {
  try {
    const { text } = req.body;
    const updated = await googleService.updateGoogleDocText(
      req.session.tokens,
      req.params.documentId,
      text
    );
    return res.json({ ok: true, doc: updated });
  } catch (err) {
    console.error('[docs] Save failed:', err.message);
    return res.status(502).json({ error: 'Could not save changes to Google Docs.' });
  }
}

async function exportDoc(req, res) {
  const format = req.query.format === 'docx' ? 'docx' : 'pdf';
  const session = createTempSession();
  try {
    const output = await googleService.exportGoogleDoc(
      req.session.tokens,
      req.params.documentId,
      format,
      session.dir
    );
    const fileId = registerOutputFile({
      sessionId: session.sessionId,
      storedName: output.storedName,
      downloadName: output.downloadName,
      mimeType: output.mimeType,
    });
    return res.json({
      ok: true,
      fileId,
      downloadName: output.downloadName,
      downloadUrl: `/api/docs/download/${fileId}`,
      outputSize: output.outputSize,
    });
  } catch (err) {
    deleteSession(session.sessionId);
    console.error('[docs] Export failed:', err.message);
    return res.status(502).json({ error: `Failed to export document as ${format.toUpperCase()}.` });
  }
}

async function importDocx(req, res) {
  const session = req.tempSession;
  try {
    if (!req.file) {
      if (session) deleteSession(session.sessionId);
      return res.status(400).json({ error: 'Please upload a .docx file.' });
    }
    if (!isValidDocxFile(req.file.path, req.file.originalname, req.file.mimetype)) {
      deleteSession(session.sessionId);
      return res.status(400).json({ error: 'Invalid DOCX file.' });
    }
    const title = req.body.title || req.file.originalname.replace(/\.docx$/i, '');
    const imported = await googleService.importDocxToGoogleDoc(
      req.session.tokens,
      req.file.path,
      title
    );
    deleteSession(session.sessionId);
    return res.json({ ok: true, doc: imported });
  } catch (err) {
    if (session) deleteSession(session.sessionId);
    console.error('[docs] Import DOCX failed:', err.message);
    return res.status(502).json({ error: 'Failed to import DOCX into Google Docs.' });
  }
}

async function generateLocalDocx(req, res) {
  const session = createTempSession();
  try {
    const { title, text } = req.body;
    const output = await googleService.createDocxFromText({
      title: title || 'document',
      text: text || '',
      sessionDir: session.dir,
    });
    const fileId = registerOutputFile({
      sessionId: session.sessionId,
      storedName: output.storedName,
      downloadName: output.downloadName,
      mimeType: output.mimeType,
    });
    return res.json({
      ok: true,
      fileId,
      downloadName: output.downloadName,
      downloadUrl: `/api/docs/download/${fileId}`,
      outputSize: output.outputSize,
    });
  } catch (err) {
    deleteSession(session.sessionId);
    return res.status(400).json({ error: err.message || 'Failed to generate DOCX file.' });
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
  listDocs,
  readDoc,
  saveDoc,
  exportDoc,
  importDocx,
  generateLocalDocx,
  download,
};
