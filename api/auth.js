// api/auth.js — step 1 of the CMS login: redirect the editor to GitHub.
// Required env vars: GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET (see docs/CMS-GUIDE.md).
import { siteOrigin } from '../lib/http.js';
import { newState, stateCookie } from '../lib/oauth.js';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  const clientId = process.env.GITHUB_CLIENT_ID;
  if (!clientId) {
    return res.status(500).send('CMS login is not configured (GITHUB_CLIENT_ID missing).');
  }

  const state = newState();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${siteOrigin(req)}/api/callback`,
    // "repo" is required for private repositories. Set GITHUB_OAUTH_SCOPE=public_repo
    // if the repository is public, to request fewer permissions.
    scope: process.env.GITHUB_OAUTH_SCOPE || 'repo',
    state,
    allow_signup: 'false',
  });

  res.setHeader('Set-Cookie', stateCookie(state));
  res.writeHead(302, { Location: `https://github.com/login/oauth/authorize?${params}` });
  return res.end();
}
