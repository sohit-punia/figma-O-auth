// server/server.js
require('dotenv').config();
const express = require('express');
const axios = require('axios');
const cors = require('cors');
const jwt = require('jsonwebtoken');

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// CORS - for dev we accept any origin. In production, restrict to your plugin/backend origins.
app.use(cors({
  origin: true,
  credentials: true
}));

const PORT = process.env.PORT || 3000;
const CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const REDIRECT_URI = process.env.REDIRECT_URI;
const JWT_SECRET = process.env.JWT_SECRET || 'change_this';

// In-memory sessions for demo (use DB/Redis in production)
const sessions = {}; // { sessionId: { authenticated: bool, profile, jwt, googleTokens, createdAt } }

function setSession(sessionId, obj) {
  sessions[sessionId] = Object.assign(sessions[sessionId] || {}, obj);
  sessions[sessionId].createdAt = sessions[sessionId].createdAt || Date.now();
}

// Cleanup old sessions
setInterval(() => {
  const TTL = 10 * 60 * 1000; // 10 minutes
  const now = Date.now();
  Object.keys(sessions).forEach(k => {
    if (now - sessions[k].createdAt > TTL) delete sessions[k];
  });
}, 60 * 1000);

// 1) Start OAuth (redirect to Google consent screen)
app.get('/auth/google', (req, res) => {
  const sessionId = req.query.session;
  if (!sessionId) return res.status(400).send('Missing session parameter');

  setSession(sessionId, { authenticated: false });

  const state = encodeURIComponent(sessionId);
  const scope = encodeURIComponent('openid profile email');
  const url = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${CLIENT_ID}&response_type=code&scope=${scope}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&state=${state}&access_type=offline&prompt=consent`;
  res.redirect(url);
});

// 2) OAuth callback
app.get('/auth/google/callback', async (req, res) => {
  const code = req.query.code;
  const state = req.query.state; // sessionId
  const sessionId = state || '';

  if (!code || !sessionId) {
    return res.status(400).send('Missing code or state');
  }

  try {
    // Exchange code for tokens
    const tokenResp = await axios.post('https://oauth2.googleapis.com/token',
      new URLSearchParams({
        code,
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        redirect_uri: REDIRECT_URI,
        grant_type: 'authorization_code'
      }).toString(),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    );

    const tokens = tokenResp.data; // access_token, refresh_token, id_token, expires_in

    // Fetch profile using access_token
    const userInfoResp = await axios.get('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` }
    });

    const profile = userInfoResp.data;

    // Mark session authenticated and store minimal info server-side
    setSession(sessionId, { authenticated: true, profile, googleTokens: tokens });

    // Create short-lived server JWT to send to plugin (plugin stores this in figma.clientStorage)
    const payload = { sub: profile.sub, email: profile.email, name: profile.name };
    const signed = jwt.sign(payload, JWT_SECRET, { expiresIn: '15m' });

    setSession(sessionId, { jwt: signed });

    // Return a simple success page
    res.send(`
      <html>
        <body style="font-family:sans-serif">
          <h2>Authentication successful</h2>
          <p>You can now close this tab and return to the Figma plugin. The plugin will detect the login automatically.</p>
        </body>
      </html>
    `);
  } catch (err) {
    console.error('OAuth callback error:', err.response ? err.response.data : err.message);
    res.status(500).send('Authentication failed - check server logs.');
  }
});

// 3) Session status endpoint — polled by the plugin/UI
app.get('/session-status', (req, res) => {
  const sessionId = req.query.session || '';
  const s = sessions[sessionId];
  if (!s) return res.json({ authenticated: false });
  return res.json({
    authenticated: !!s.authenticated,
    jwt: s.jwt || null,
    profile: s.profile ? { name: s.profile.name, email: s.profile.email, picture: s.profile.picture } : null
  });
});

// 4) Example protected endpoint: plugin can call with server JWT
app.get('/me', (req, res) => {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return res.status(401).json({ error: 'Missing token' });
  const token = auth.slice('Bearer '.length);
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    res.json({ ok: true, user: payload });
  } catch (e) {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
});

app.get('/', (req, res) => {
  res.send('OAuth backend running. Try /auth/google?session=anysessionid or /session-status?session=anysessionid');
});

app.listen(PORT, () => console.log(`OAuth backend listening on http://localhost:${PORT}`));
