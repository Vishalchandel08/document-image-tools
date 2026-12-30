const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { google } = require('googleapis');
const mammoth = require('mammoth');
const { Document, Packer, Paragraph, TextRun } = require('docx');
const { createAuthenticatedClient } = require('../config/google');
const { safeDownloadName } = require('../utils/file-validation');

function extractPlainText(docData) {
  const body = docData && docData.body && Array.isArray(docData.body.content)
    ? docData.body.content
    : [];

  const lines = [];
  for (const element of body) {
    if (element.paragraph && Array.isArray(element.paragraph.elements)) {
      let line = '';
      for (const pe of element.paragraph.elements) {
        if (pe.textRun && typeof pe.textRun.content === 'string') {
          line += pe.textRun.content;
        }
      }
      lines.push(line.replace(/\n$/, ''));
    }
  }
  return lines.join('\n');
}

function getDocumentEndIndex(docData) {
  const content = docData && docData.body && Array.isArray(docData.body.content)
    ? docData.body.content
    : [];
  if (content.length === 0) return 1;
  const last = content[content.length - 1];
  return typeof last.endIndex === 'number' ? last.endIndex : 1;
}

async function listGoogleDocs(tokens) {
  const auth = createAuthenticatedClient(tokens);
  const drive = google.drive({ version: 'v3', auth });

  const response = await drive.files.list({
    q: "mimeType='application/vnd.google-apps.document' and trashed=false",
    pageSize: 30,
    fields: 'files(id, name, modifiedTime, webViewLink)',
    orderBy: 'modifiedTime desc',
  });

  return response.data.files || [];
}

async function getGoogleDoc(tokens, documentId) {
  const auth = createAuthenticatedClient(tokens);
  const docs = google.docs({ version: 'v1', auth });
  const response = await docs.documents.get({ documentId });
  const docData = response.data;
  return {
    documentId: docData.documentId,
    title: docData.title,
    revisionId: docData.revisionId,
    text: extractPlainText(docData),
  };
}

async function updateGoogleDocText(tokens, documentId, newText) {
  const auth = createAuthenticatedClient(tokens);
  const docs = google.docs({ version: 'v1', auth });

  const current = await docs.documents.get({ documentId });
  const endIndex = getDocumentEndIndex(current.data);
  const requests = [];

  // Google Docs API forbids deleting the final trailing newline (endIndex - 1)
  if (endIndex > 2) {
    requests.push({
      deleteContentRange: {
        range: {
          startIndex: 1,
          endIndex: endIndex - 1,
        },
      },
    });
  }

  const textToInsert = String(newText || '');
  if (textToInsert.length > 0) {
    requests.push({
      insertText: {
        location: { index: 1 },
        text: textToInsert,
      },
    });
  }

  if (requests.length > 0) {
    await docs.documents.batchUpdate({
      documentId,
      requestBody: { requests },
    });
  }

  return getGoogleDoc(tokens, documentId);
}

async function exportGoogleDoc(tokens, documentId, format, sessionDir) {
  const auth = createAuthenticatedClient(tokens);
  const drive = google.drive({ version: 'v3', auth });

  const meta = await drive.files.get({ fileId: documentId, fields: 'name' });
  const docTitle = meta.data.name || 'google-doc';

  const exportConfig =
    format === 'docx'
      ? {
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          ext: '.docx',
        }
      : {
          mimeType: 'application/pdf',
          ext: '.pdf',
        };

  const response = await drive.files.export(
    { fileId: documentId, mimeType: exportConfig.mimeType },
    { responseType: 'arraybuffer' }
  );

  const buffer = Buffer.from(response.data);
  const storedName = `${crypto.randomUUID()}${exportConfig.ext}`;
  const outPath = path.join(sessionDir, storedName);
  fs.writeFileSync(outPath, buffer);

  return {
    storedName,
    outPath,
    downloadName: safeDownloadName(`${docTitle}${exportConfig.ext}`, `document${exportConfig.ext}`),
    mimeType: exportConfig.mimeType,
    outputSize: buffer.length,
  };
}

async function parseDocxToText(filePath) {
  const result = await mammoth.extractRawText({ path: filePath });
  return {
    text: result.value || '',
    messages: result.messages || [],
  };
}

async function createDocxFromText({ title, text, sessionDir }) {
  const lines = String(text || '').split(/\r?\n/);
  const paragraphs = lines.map(
    (line) =>
      new Paragraph({
        children: [new TextRun(line)],
      })
  );

  const doc = new Document({
    sections: [{ children: paragraphs.length > 0 ? paragraphs : [new Paragraph('')] }],
  });

  const buffer = await Packer.toBuffer(doc);
  const storedName = `${crypto.randomUUID()}.docx`;
  const outPath = path.join(sessionDir, storedName);
  fs.writeFileSync(outPath, buffer);

  return {
    storedName,
    outPath,
    downloadName: safeDownloadName(`${title || 'document'}.docx`, 'document.docx'),
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    outputSize: buffer.length,
  };
}

async function importDocxToGoogleDoc(tokens, filePath, title) {
  const auth = createAuthenticatedClient(tokens);
  const drive = google.drive({ version: 'v3', auth });
  const { text } = await parseDocxToText(filePath);

  const mediaBody = Readable.from(Buffer.from(text, 'utf8'));
  const file = await drive.files.create({
    requestBody: {
      name: title || 'Imported Document',
      mimeType: 'application/vnd.google-apps.document',
    },
    media: {
      mimeType: 'text/plain',
      body: mediaBody,
    },
    fields: 'id, name',
  });

  return {
    documentId: file.data.id,
    title: file.data.name,
    text,
  };
}

module.exports = {
  listGoogleDocs,
  getGoogleDoc,
  updateGoogleDocText,
  exportGoogleDoc,
  parseDocxToText,
  createDocxFromText,
  importDocxToGoogleDoc,
};
