const {
  cleanupExpiredSessions,
  purgeAllTempFiles,
} = require('../utils/session-manager');

let cleanupIntervalHandle = null;

function startCleanupScheduler() {
  // Remove leftover files on startup
  try {
    purgeAllTempFiles();
    console.log('[cleanup] Purged leftover temporary files on startup.');
  } catch (err) {
    console.error('[cleanup] Failed to purge temp directory on startup:', err.message);
  }

  const intervalMinutes = Number(process.env.CLEANUP_INTERVAL_MINUTES || 5);
  const ttlMinutes = Number(process.env.TEMP_SESSION_TTL_MINUTES || 30);
  const intervalMs = Math.max(1, intervalMinutes) * 60 * 1000;
  const ttlMs = Math.max(1, ttlMinutes) * 60 * 1000;

  if (cleanupIntervalHandle) {
    clearInterval(cleanupIntervalHandle);
  }

  cleanupIntervalHandle = setInterval(() => {
    try {
      const removed = cleanupExpiredSessions(ttlMs);
      if (removed > 0) {
        console.log(`[cleanup] Removed ${removed} expired temp session(s).`);
      }
    } catch (err) {
      console.error('[cleanup] Scheduled cleanup error:', err.message);
    }
  }, intervalMs);

  if (cleanupIntervalHandle.unref) {
    cleanupIntervalHandle.unref();
  }
}

function stopCleanupScheduler() {
  if (cleanupIntervalHandle) {
    clearInterval(cleanupIntervalHandle);
    cleanupIntervalHandle = null;
  }
}

module.exports = {
  startCleanupScheduler,
  stopCleanupScheduler,
};
