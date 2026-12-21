// Exact release asset allowlist. No user-supplied upstream URLs or credentials.
export const REVISION="f12a2ac0056aae4aee8498474c479d9c3b8872d8";
const base="https://raw.githubusercontent.com/dougchansan/wasm-dolphin/"+REVISION+"/";
const paths=new Set([
  "cores/dolphin/dolphin-core-upstream.build.json",
  "cores/dolphin/dolphin-core-upstream.js",
  "cores/dolphin/dolphin-core-upstream.wasm",
  "src/app.js",
  "src/audio-pcm-producer.js",
  "src/audio-pcm-ring.js",
  "src/audio-worklet-processor.js",
  "src/audio.js",
  "src/bootstrap.js",
  "src/causal-telemetry.js",
  "src/core-host.js",
  "src/diagnostic-log-filter.js",
  "src/dol.js",
  "src/dolphin-adapter.js",
  "src/frame-reuse-telemetry.js",
  "src/game-profiles.js",
  "src/gpu-completion-telemetry.js",
  "src/incremental-sha256.js",
  "src/input-latency-telemetry.js",
  "src/input-transport.js",
  "src/input-visual-marker.js",
  "src/input.js",
  "src/jit-cache-identity.js",
  "src/main-profiler.js",
  "src/prebuilt-jit-cache-format.js",
  "src/presentation-pacing.js",
  "src/settings.js",
  "src/steady-timer-worker.js",
  "src/styles.css",
  "src/upstream-discio-worker.js",
  "src/upstream-main-thread-adapter.js",
  "src/upstream-worker-adapter.js",
  "src/upstream-worker-protocol.js",
  "src/wasm/demo-core.js",
  "src/wgpu-consumer-reset-attestation.js",
  "src/wgpu-device-lifecycle.js",
  "src/wgpu-dirty-range-projection.js",
  "src/wgpu-geometry-packet.js",
  "src/wgpu-leaf-replay-executor.js",
  "src/wgpu-legacy-semantic-decoder.js",
  "src/wgpu-mapped-drain-coalescer.js",
  "src/wgpu-mapped-staging-pool.js",
  "src/wgpu-ownership-command-correlator.js",
  "src/wgpu-ownership-trace.js",
  "src/wgpu-pass-package-projection.js",
  "src/wgpu-pass-state-cache.js",
  "src/wgpu-present-hold.js",
  "src/wgpu-renderer-runtime.js",
  "src/wgpu-renderer-worker-control.js",
  "src/wgpu-renderer-worker-probe.js",
  "src/wgpu-replay-diagnostics.js",
  "src/wgpu-replay-quiescence.js",
  "src/wgpu-resource-generation-tracker.js",
  "src/wgpu-ring-backpressure.js",
  "src/wgpu-sampler-state.js",
  "src/wgpu-semantic-digest.js",
  "src/wgpu-semantic-parity-sink.js",
  "src/wgpu-semantic-runtime.js",
  "src/wgpu-semantic-v2-decoder.js",
  "src/wgpu-sparse-ubo-copy-forward.js",
  "src/wgpu-synthetic-diagnostics.js",
  "src/wgpu-ubo-compute-codec.js",
  "src/wgpu-ubo-compute-projection.js",
  "src/wgpu-ubo-compute-reconstruction.js",
  "src/wgpu-ubo-packet.js",
  "src/wgpu-upload-attribution.js",
  "src/wgpu-upload-probe-executor.js",
  "src/wgpu-upload-run-projection.js",
  "src/wgpu-upload-watermark.js",
  "src/wgpu-visual-cadence.js"
]);
const types={js:"text/javascript; charset=utf-8",css:"text/css; charset=utf-8",wasm:"application/wasm",json:"application/json; charset=utf-8"};
const security={"Cross-Origin-Opener-Policy":"same-origin","Cross-Origin-Embedder-Policy":"require-corp","Cross-Origin-Resource-Policy":"same-origin","X-Content-Type-Options":"nosniff"};
const error=(message,status)=>new Response(message,{status,headers:{...security,"Cache-Control":"no-store","Content-Type":"text/plain; charset=utf-8"}});
export async function onRequest({request}){
 const prefix="/dolphin/engine-v1/", pathname=new URL(request.url).pathname;
 if(!pathname.startsWith(prefix))return error("Engine asset not found",404);
 const path=pathname.slice(prefix.length);
 if(!["GET","HEAD"].includes(request.method))return error("Method not allowed",405);
 if(!paths.has(path))return error("Engine asset not found",404);
 try {
  const upstream=await fetch(base+path,{method:request.method,redirect:"manual",cf:{cacheEverything:true,cacheTtl:86400}});
  if(!upstream.ok){await upstream.body?.cancel();return error("Dolphin engine source unavailable: "+upstream.status,502);}
  const headers={...security,"Content-Type":types[path.split(".").pop()],"Cache-Control":"public, max-age=31536000, immutable"};
  return new Response(request.method==="HEAD"?null:upstream.body,{headers});
 } catch(e){return error("Dolphin engine source connection failed",502);}
}
