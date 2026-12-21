# Dolphin experimental support

GameCube: `/dolphin/?platform=gc` (ISO, GCM, RVZ).
Wii: `/dolphin/?platform=wii` (ISO, RVZ, WBFS).
These are accepted file extensions, not a guarantee of game compatibility.
The existing NDS and PSP applications remain unchanged. B2 uses separate
`gc/` and `wii/` prefixes with the existing credentials and upload protocol.
Cloud games are streamed to the browser's OPFS cache before launch; the
core receives a File, not a full ROM-sized JavaScript ArrayBuffer. The
local one-time option doesn't upload the chosen file.

## Engine and license

Based on [wasm-dolphin](https://github.com/dougchansan/wasm-dolphin/tree/f12a2ac0056aae4aee8498474c479d9c3b8872d8)
at commit `f12a2ac0056aae4aee8498474c479d9c3b8872d8`, GPLv2 or later.
The upstream frontend is copied under `dolphin/engine-v1/` with a new
host bridge; the exact release JS/WASM assets are served from a fixed
allowlist through a same-origin Pages Function. The upstream repository
contains the corresponding source, submodule references, patches and
build instructions for the distributed WASM. The upstream license is
included as `dolphin/engine-v1/LICENSE.txt`. No games or BIOS are bundled.
The proxy does not forward user-supplied credentials or arbitrary URLs.
Versioned assets may be browser-cached for a year; change the engine path
if upgrading the pinned release.

## Limitations

Cloudflare Pages is required for the engine proxy and COOP/COEP headers.
Desktop Chromium, WebAssembly, WebGPU, SharedArrayBuffer and OPFS are
required by this integration. Tablet/Chromebook performance is not
guaranteed. Wii Remote/motion input is absent upstream, so Wii games
requiring it may not be playable. GameCube-style keyboard/gamepad/touch
input is provided by upstream. Use the actual engine's DL State/UL State
features to export/import save states; shared B2 saves are not implemented.
A boot approval means the real core accepted the disc, not that the game
is rendering correctly or fast. The integration must be tested on a
deployed browser with the user's legally obtained disc image.

## Verification

`node tests/dolphin-proxy.test.mjs` and `node tests/b2-upload.test.mjs`.
Check `/api/status` for revision `b2-multipart-upload-v4-dolphin`.
No new B2 environment variables are required.
