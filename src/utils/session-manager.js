const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const TEMP_ROOT = path.resolve(__dirname, '..', '..', 'temp');
const ID_PATTERN = /^[a-f0-9-]{36}$/i;

// In-memory registry mapping fileId -> { sessionId, storedName, downloadName, mimeType, createdAt, deleteTimer }
const fileRegistry = new Map();
// In-memory registry mapping sessionId -> { dir, createdAt, lastActiveAt }
const sessionRegistry = new Map();

function ensureTempRoot() {
  if (!fs.existsSync(TEMP_ROOT)) {
    fs.mkdirSync(TEMP_ROOT, { recursive: true });
  }
}

function assertValidId(id, label = 'identifier') {
  if (!ID_PATTERN.test(String(id || ''))) {
    throw new Error(`Invalid ${label}.`);
  }
}

function createTempSession() {
  ensureTempRoot();
  const sessionId = crypto.randomUUID();
  const dir = path.resolve(TEMP_ROOT, sessionId);
  if (!dir.startsWith(TEMP_ROOT + path.sep)) {
    throw new Error('Invalid session directory.');
  }
  fs.mkdirSync(dir, { recursive: true });
  const now = Date.now();
  sessionRegistry.set(sessionId, { dir, createdAt: now, lastActiveAt: now });
  return { sessionId, dir };
}

function getSessionDir(sessionId) {
  assertValidId(sessionId, 'session ID');
  const dir = path.resolve(TEMP_ROOT, sessionId);
  if (!dir.startsWith(TEMP_ROOT + path.sep)) {
    throw new Error('Directory traversal detected.');
  }
  return dir;
}

function touchSession(sessionId) {
  const entry = sessionRegistry.get(sessionId);
  if (entry) {
    entry.lastActiveAt = Date.now();
  }
}

function registerOutputFile({ sessionId, storedName, downloadName, mimeType }) {
  assertValidId(sessionId, 'session ID');
  const fileId = crypto.randomUUID();
  const sessionDir = getSessionDir(sessionId);
  const safeName = path.basename(storedName);
  const fullPath = path.resolve(sessionDir, safeName);
  if (!fullPath.startsWith(sessionDir + path.sep)) {
    throw new Error('Invalid file path.');
  }

  fileRegistry.set(fileId, {
    fileId,
    sessionId,
    storedName: safeName,
    downloadName,
    mimeType,
    createdAt: Date.now(),
    deleteTimer: null,
  });
  touchSession(sessionId);
  return fileId;
}

function getOutputFile(fileId) {
  if (!ID_PATTERN.test(String(fileId || ''))) return null;
  const meta = fileRegistry.get(fileId);
  if (!meta) return null;
  const sessionDir = getSessionDir(meta.sessionId);
  const fullPath = path.resolve(sessionDir, meta.storedName);
  if (!fullPath.startsWith(sessionDir + path.sep) || !fs.existsSync(fullPath)) {
    fileRegistry.delete(fileId);
    return null;
  }
  return { ...meta, fullPath };
}

function deleteSession(sessionId) {
  if (!ID_PATTERN.test(String(sessionId || ''))) return;
  // Clear all registered files belonging to this session
  for (const [fileId, meta] of fileRegistry.entries()) {
    if (meta.sessionId === sessionId) {
      if (meta.deleteTimer) clearTimeout(meta.deleteTimer);
      fileRegistry.delete(fileId);
    }
  }
  sessionRegistry.delete(sessionId);
  const dir = path.resolve(TEMP_ROOT, sessionId);
  if (dir.startsWith(TEMP_ROOT + path.sep) && fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function scheduleFileDeletion(fileId, graceMs) {
  const meta = fileRegistry.get(fileId);
  if (!meta) return;
  if (meta.deleteTimer) clearTimeout(meta.deleteTimer);
  const delay = Number.isFinite(graceMs) ? graceMs : Number(process.env.DOWNLOAD_GRACE_PERIOD_MS || 30000);
  meta.deleteTimer = setTimeout(() => {
    deleteSession(meta.sessionId);
  }, delay);
  if (meta.deleteTimer.unref) {
    meta.deleteTimer.unref();
  }
}

function cleanupExpiredSessions(ttlMs) {
  ensureTempRoot();
  const now = Date.now();
  let removed = 0;

  // Clean tracked sessions
  for (const [sessionId, meta] of sessionRegistry.entries()) {
    if (now - meta.lastActiveAt > ttlMs) {
      deleteSession(sessionId);
      removed += 1;
    }
  }

  // Clean any untracked leftover directories inside temp/
  const entries = fs.readdirSync(TEMP_ROOT, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === '.gitkeep') continue;
    const entryPath = path.resolve(TEMP_ROOT, entry.name);
    if (!entryPath.startsWith(TEMP_ROOT + path.sep)) continue;
    if (sessionRegistry.has(entry.name)) continue;
    try {
      const stat = fs.statSync(entryPath);
      if (now - stat.mtimeMs > ttlMs) {
        fs.rmSync(entryPath, { recursive: true, force: true });
        removed += 1;
      }
    } catch {
      // Ignore concurrent deletion
    }
  }

  return removed;
}

function purgeAllTempFiles() {
  ensureTempRoot();
  for (const meta of fileRegistry.values()) {
    if (meta.deleteTimer) clearTimeout(meta.deleteTimer);
  }
  fileRegistry.clear();
  sessionRegistry.clear();

  const entries = fs.readdirSync(TEMP_ROOT, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === '.gitkeep') continue;
    const entryPath = path.resolve(TEMP_ROOT, entry.name);
    if (!entryPath.startsWith(TEMP_ROOT + path.sep)) continue;
    fs.rmSync(entryPath, { recursive: true, force: true });
  }
}

module.exports = {
  TEMP_ROOT,
  createTempSession,
  getSessionDir,
  touchSession,
  registerOutputFile,
  getOutputFile,
  deleteSession,
  scheduleFileDeletion,
  cleanupExpiredSessions,
  purgeAllTempFiles,
};
