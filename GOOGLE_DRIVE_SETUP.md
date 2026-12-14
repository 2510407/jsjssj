# EMU HUB 2.1 — Private Google Drive
No R2 subscription or bucket is required. Keep the existing Cloudflare Pages project. Google Drive is preferred when all Drive settings are valid; R2 remains optional.

## 1. Google Cloud
- Create a dedicated project in https://console.cloud.google.com/.
- Enable Google Drive API: https://console.cloud.google.com/apis/library/drive.googleapis.com
- Create a dedicated service account in IAM & Admin > Service Accounts. Do not grant project Owner/Editor or other unnecessary IAM roles.
- Open the account > Keys > Add key > Create new key > JSON. Keep the file private. Do not upload to GitHub, send in chat, or place in the site build directory. If organizational policy prevents key creation or external sharing, use a permitted personal account or consult the administrator.
- Do not enable billing just for this integration. Review Drive API usage limits for your project.

## 2. Google Drive
Create a private game folder containing psp and nds subfolders. Share only these two subfolders with the service account client_email (Viewer). Keep general access Restricted. Put only authorized ROMs directly in the matching folders. Shortcuts and nested subfolders are ignored.
Copy the ID of each subfolder from its URL: https://drive.google.com/drive/folders/FOLDER_ID.

## 3. Cloudflare Pages
Settings > Variables and Secrets, Production:
- DRIVE_SERVICE_ACCOUNT_JSON: Secret, entire contents of the downloaded JSON key (not its filename).
- DRIVE_PSP_FOLDER: PSP folder ID (Text).
- DRIVE_NDS_FOLDER: NDS folder ID (Text).
- HUB_SECRET: Secret, randomly generated unique key at least 32 characters long. Keep it separate from the Google key.
No R2 binding needed.
Build command: mkdir -p public && cp index.html _headers _routes.json public/ && cp -R hub nds psp public/
Build output directory: public. Root directory: repository root.
Redeploy after saving settings.

## 4. Verify
Open /api/status. Expected: configured:true, provider:"drive" (configuration presence only). /api/library?platform=psp must return 401 while signed out.
Visit /hub/ and log in with HUB_SECRET. Choose PSP or NDS. Game list is retrieved using the Drive API; only a selected game is streamed to OPFS cache, then the emulator starts. The full ROM is fetched before first boot. Repeated launches reuse the versioned cache.
No public sharing links, client-side Google credentials, or file data in the repository.
If the list is empty, check folder IDs, direct child placement, file extension, service account Viewer sharing and download permissions. If a 502 or 500 occurs, check API activation, JSON key and Drive access or quotas. Never bypass provider or administrator restrictions.
Local caches remain after logout. On shared devices delete the cloud cache before logout. Export saves before changing domains. The personal login has no built-in rate limiting; use a high-entropy random HUB_SECRET. Revoke the service account key immediately if exposed.

Official docs:
https://developers.google.com/identity/protocols/oauth2/service-account
https://developers.google.com/workspace/drive/api/guides/manage-downloads
https://developers.google.com/workspace/drive/api/guides/search-files
