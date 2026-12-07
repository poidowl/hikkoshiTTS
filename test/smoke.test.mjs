import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { synthesize, encodeWav, normalizeKana, parseKanaToMoras, PRESETS, SR } from "../src/hikkoshi.mjs";

console.log("Running hikkoshi smoke & physics conservation tests...");

// 1. Kana normalization & particle rules
assert.equal(normalizeKana("コンニチハ、ワタシハ！"), "こんにちわ、わたしわ！");
const moras = parseKanaToMoras("じゅうまんごく、よっぱらいです。");
assert.ok(moras.length >= 10, "Should parse digraphs, geminates, and nasals");

// 2. Presets, finite samples, and exact mass conservation in glotPipe
for (const preset of Object.keys(PRESETS)) {
  const t0 = performance.now();
  const res = synthesize("さくらも、あおいそらも、きれいだね。", { preset, seed: 42 });
  const ms = performance.now() - t0;

  assert.equal(res.sampleRate, SR);
  assert.ok(res.samples.length > SR * 1.5, "Output length sanity");
  assert.ok(res.stats.conservationErr < 1e-8, `Mass conservation violated in ${preset}: ${res.stats.conservationErr}`);

  let maxAbs = 0;
  for (let i = 0; i < res.samples.length; i++) {
    const v = res.samples[i];
    assert.ok(Number.isFinite(v), `Non-finite sample at ${i}`);
    if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
  }
  assert.ok(maxAbs > 0.5 && maxAbs <= 0.90, `Peak normalization out of range: ${maxAbs}`);

  const wav = encodeWav(res.samples, res.sampleRate);
  assert.equal(String.fromCharCode(wav[0], wav[1], wav[2], wav[3]), "RIFF");
  assert.equal(wav.byteLength, 44 + res.samples.length * 2);

  const rtf = res.stats.durationSec / (ms / 1000);
  console.log(`  [PASS] preset=${preset.padEnd(10)} | ${res.stats.durationSec.toFixed(2)}s in ${ms.toFixed(1)}ms (${rtf.toFixed(1)}x RT) | err=${res.stats.conservationErr.toExponential(2)}`);
}

// 3. Reject empty / non-kana input cleanly
assert.throws(() => synthesize("   ???   "), /No pronounceable/);

console.log("All tests passed!");
