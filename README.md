# Google OAuth in Figma Plugin

This project implements Google OAuth inside a Figma plugin using a small Node/Express backend. 
The plugin opens the OAuth flow in a new tab, the backend completes the Google exchange, 
and the plugin polls the backend to detect authentication. Tokens are stored in Figma `clientStorage`.

## Folder Structure
OAUTH/
├─ server/             # Node backend
│  ├─ .env.example
│  ├─ package.json
│  └─ server.js
├─ code.js             # Figma plugin main (polling + clientStorage)
├─ ui.html             # Plugin UI (Login/Logout + spinner + profile)
└─ manifest.json       # Figma plugin manifest (networkAccess with devAllowedDomains)

## Setup

### 1) Google Cloud
- Create OAuth client (Web application).
- Authorized redirect URI (dev): `http://localhost:3000/auth/google/callback`

### 2) Backend
cd server
cp .env.example .env # fill GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, REDIRECT_URI
npm install
npm run dev # or npm start


### 3) Figma Plugin
- Use **Figma Desktop** → `Plugins → Development → Import plugin from manifest…` (choose the folder with `manifest.json`).
- Run the plugin → click **Login with Google** → complete consent.
- You should see a toast “Logged in successfully” and your name/email/avatar.

## Manifest (Figma)
Uses networkAccess with devAllowedDomains for localhost:
```json
"networkAccess": {
  "allowedDomains": [
    "https://accounts.google.com",
    "https://oauth2.googleapis.com",
    "https://www.googleapis.com"
  ],
  "devAllowedDomains": [
    "http://localhost:3000"
  ],
  "reasoning": "Needed for Google OAuth and user profile APIs. Localhost only for development."
}
