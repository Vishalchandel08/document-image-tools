# Document & Image Tools

Free and open-source Node.js web application for converting images, editing PDFs, and working with Google Docs — with automatic temporary file cleanup and no permanent storage.

## Features

- **Image Format Converter (`Sharp`)**: Convert JPG, PNG, WebP, and AVIF; compress quality; resize with aspect ratio control; batch uploads with ZIP download.
- **PDF Editor (`pdf-lib` + `PDF.js`)**: Merge, split, extract pages, delete pages, rotate, rearrange, add text, add images, compress, and preview PDFs in-browser.
- **Google Docs & DOCX (`googleapis`, `mammoth`, `docx`)**: Sign in with Google, list/open/edit Docs, save changes, import/export DOCX, export PDF, plus a local DOCX generator that works without login.
- **Temporary File Management**: Unique UUID session folders under `temp/`, grace-period deletion after download, 30-minute abandonment TTL, cleanup every 5 minutes, and purge on server startup.
- **Security**: Helmet CSP, Express Rate Limit, magic-byte file validation, strict MIME/extension allowlists, random filenames, directory traversal protection, HttpOnly sessions.

## Getting Started

1. **Install Node.js (LTS)** if not already installed:
   ```powershell
   winget install OpenJS.NodeJS.LTS
   ```
2. **Install dependencies**:
   ```bash
   npm install
   ```
3. **Configure environment variables**:
   Copy `.env.example` to `.env` and fill in your values:
   ```bash
   cp .env.example .env
   ```
   To enable Google login & Google Docs:
   - Create a project in [Google Cloud Console](https://console.cloud.google.com/).
   - Enable **Google Docs API** and **Google Drive API**.
   - Create an **OAuth 2.0 Client ID (Web application)** with redirect URI `http://localhost:3000/api/auth/google/callback`.
   - Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` in `.env`.
4. **Run the server**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.

## Deploying on Render (Free Tier)

1. Push this repository to GitHub (never commit `.env`).
2. Create a new **Web Service** on Render connected to your GitHub repo.
3. Build command: `npm install`
4. Start command: `npm start`
5. Add environment variables in Render (`NODE_ENV=production`, `SESSION_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI=https://<your-service>.onrender.com/api/auth/google/callback`).
6. Add that same redirect URI to your Google Cloud OAuth client.
