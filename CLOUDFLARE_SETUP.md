# EMU HUB — Cloudflare Pages + private R2

The existing GitHub Pages URLs and local OPFS libraries still work. The unified landing page is /hub/. The root remains the NDS player; /psp/ remains the PSP player.

## Deploy

1. In Cloudflare Workers & Pages, create a **Pages** project using Git integration, selecting 2510407/jsjssj, main.
2. Framework preset: None. Build command: empty. Build output directory: . (repository root). Root directory: repository root.
3. Create a Standard R2 bucket (suggested name: emu-games). Leave public r2.dev access and public custom domains disabled.
4. In the Pages project settings, Bindings, add R2 bucket binding with variable name GAMES and select the bucket.
5. In Variables and Secrets, add an encrypted secret named HUB_SECRET (a randomly generated unique string of at least 32 characters). Do not commit it or reuse a password. Configure Production; configure Preview only if needed. Redeploy after updating bindings.
6. Upload game files you own or have permission to store to the bucket under psp/ (ISO, CSO, PBP) or nds/ (NDS, ZIP). Example psp/My Game.cso. The API automatically lists files. No manifest edit or public URL needed.
7. Open your deployed Pages domain followed by /hub/. Enter the HUB_SECRET there once to start a 24-hour session.

## Security and behavior

- No public ROM routes, R2 API credentials or passwords in the repository. API access fails closed without a binding and valid secret; login uses an HttpOnly, Secure, SameSite=Strict cookie. Use a high-entropy random key; this simple personal login has no built-in brute-force rate limit. For multi-user deployments, use managed identity/access controls.
- File listings contain metadata only. Selecting a cloud game streams the entire file to local OPFS cache, then starts the existing emulator. Versioned caches are reused. No Range-based instant play yet.
- Keep the bucket private. File access is same-origin; no bucket CORS or public endpoint is required. Cloud caches remain on the device after logout; delete them from the game card before logout on shared devices.
- GitHub Pages and Cloudflare Pages are different origins, so existing local ROMs, saves and cache are not transferred automatically. Export emulator saves on the old domain and import on the new domain.
- R2 and Pages/Workers usage limits apply. Check the billing dashboard; R2 can incur charges beyond free usage.
- No games are supplied. The private catalog is generated from your own bucket.
- To verify: /api/status should report configured:true; /api/library?platform=psp should return 401 when signed out. Once signed in, verify catalog, download, game boot, cache reuse and save export/import.
