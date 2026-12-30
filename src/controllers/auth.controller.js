const { google } = require('googleapis');
const { SCOPES, isGoogleConfigured, createOAuthClient } = require('../config/google');
const { GUEST_FREE_LIMIT, isAuthenticated } = require('../middleware/auth');

function getSessionStatus(req, res) {
  const authed = isAuthenticated(req);
  const used = Number((req.session && req.session.guestConversions) || 0);
  res.json({
    authenticated: authed,
    googleConfigured: isGoogleConfigured(),
    user: authed ? req.session.user : null,
    guestUsage: {
      used,
      limit: GUEST_FREE_LIMIT,
      remaining: Math.max(0, GUEST_FREE_LIMIT - used),
    },
  });
}

function startGoogleAuth(req, res) {
  if (!isGoogleConfigured()) {
    return res.status(503).json({
      error: 'Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI to your .env file.',
    });
  }

  const oauth2Client = createOAuthClient();
  const url = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: SCOPES,
  });

  return res.redirect(url);
}

async function handleGoogleCallback(req, res) {
  if (!isGoogleConfigured()) {
    return res.redirect('/?auth=not_configured');
  }

  const { code, error } = req.query;
  if (error || !code) {
    return res.redirect('/?auth=cancelled');
  }

  try {
    const oauth2Client = createOAuthClient();
    const { tokens } = await oauth2Client.getToken(String(code));
    oauth2Client.setCredentials(tokens);

    const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
    const profile = await oauth2.userinfo.get();

    req.session.tokens = tokens;
    req.session.user = {
      id: profile.data.id,
      name: profile.data.name,
      email: profile.data.email,
      picture: profile.data.picture,
    };

    return res.redirect('/?auth=success');
  } catch (err) {
    console.error('[auth] Google callback failed:', err.message);
    return res.redirect('/?auth=error');
  }
}

function logout(req, res) {
  if (!req.session) {
    return res.json({ ok: true });
  }
  req.session.destroy(() => {
    res.clearCookie('doc_tools_sid');
    res.json({ ok: true });
  });
}

module.exports = {
  getSessionStatus,
  startGoogleAuth,
  handleGoogleCallback,
  logout,
};
