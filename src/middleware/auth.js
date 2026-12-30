const GUEST_FREE_LIMIT = Number(process.env.GUEST_FREE_CONVERSIONS || 3);

function isAuthenticated(req) {
  return Boolean(req.session && req.session.user && req.session.tokens);
}

function requireAuth(req, res, next) {
  if (!isAuthenticated(req)) {
    return res.status(401).json({
      error: 'Authentication required. Please sign in with Google to continue.',
      code: 'AUTH_REQUIRED',
    });
  }
  return next();
}

function enforceGuestImageLimit(req, res, next) {
  if (isAuthenticated(req)) {
    return next();
  }
  const used = Number((req.session && req.session.guestConversions) || 0);
  if (used >= GUEST_FREE_LIMIT) {
    return res.status(403).json({
      error: `Free guest limit reached (${GUEST_FREE_LIMIT} conversions). Please sign in with Google to continue.`,
      code: 'GUEST_LIMIT_REACHED',
      limit: GUEST_FREE_LIMIT,
      used,
    });
  }
  return next();
}

function recordGuestConversion(req) {
  if (isAuthenticated(req) || !req.session) return null;
  const nextCount = Number(req.session.guestConversions || 0) + 1;
  req.session.guestConversions = nextCount;
  return {
    used: nextCount,
    remaining: Math.max(0, GUEST_FREE_LIMIT - nextCount),
    limit: GUEST_FREE_LIMIT,
  };
}

module.exports = {
  GUEST_FREE_LIMIT,
  isAuthenticated,
  requireAuth,
  enforceGuestImageLimit,
  recordGuestConversion,
};
