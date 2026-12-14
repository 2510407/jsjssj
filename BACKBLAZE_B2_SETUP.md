# EMU HUB 2.2 — Backblaze B2
R2 and Google Cloud are not required. Keep your existing Cloudflare Pages project and GitHub repository.

1. Create a B2 Cloud Storage account at https://www.backblaze.com/sign-up/cloud-storage. Confirm email/account verification. The advertised free tier starts without a card; actual account verification and limits apply. Keep total storage below 10 GB. Check Caps & Alerts and avoid paid usage.
2. In B2 Cloud Storage > Buckets, create a dedicated private bucket (choose a globally unique name). Copy its Bucket ID. Keep the bucket Private, not Public.
3. In Application Keys > Add a New Application Key, name it emu-hub-read, restrict to the new bucket only, choose Read Only, leave file name prefix blank so both platforms work. Do not use the master key or an all-bucket key. Save keyID and applicationKey privately; the latter may be shown only once.
4. In Browse Files, upload only files you own or have permission to store. Use prefixes psp/ for ISO, CSO or PBP, nds/ for NDS or ZIP. Files are auto-listed.
5. Cloudflare Pages > Settings > Variables and Secrets (Production):
   - B2_BUCKET_ID: Text, bucket ID, not name
   - B2_KEY_ID: Secret, keyID
   - B2_APPLICATION_KEY: Secret, applicationKey
   - HUB_SECRET: Secret, random unique value >=32 characters, retain existing if configured.
   Never commit credentials. No R2 binding, Google Cloud project or public B2 CORS setup needed. B2 takes precedence when all B2 variables are present; Drive and R2 remain optional.
6. Redeploy. Existing build command: mkdir -p public && cp index.html _headers _routes.json public/ && cp -R hub nds psp public/
   Output: public. Project root: repository root. Pages Functions remain in functions/.
7. /api/status should show configured:true and provider:"b2" (presence of settings, not a live test). /api/library?platform=psp should return 401 while signed out. Open /hub/, log in using HUB_SECRET, then open PSP or NDS.
8. Test with a small authorized game first. The selected ROM is streamed to local OPFS, checked for expected length, then launched. First launch needs the complete ROM. Later launches reuse the versioned cache. No cloud save sync. Export existing saves before switching site origins.

B2 API authorization stays server-side. No public game URLs or key material are sent to the browser. The personal login has no built-in rate limit; use a long random HUB_SECRET. Logout does not erase local ROM caches. Delete the cache before logout on shared devices. B2 storage/egress/transaction caps and Cloudflare quotas may interrupt requests; check dashboard limits. Older B2 file versions can consume space; configure lifecycle rules deliberately. Do not bypass access or provider restrictions.
