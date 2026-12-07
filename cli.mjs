#!/usr/bin/env node
import fs from "node:fs";
import { performance } from "node:perf_hooks";
import { synthesize, encodeWav, PRESETS } from "./src/hikkoshi.mjs";

function printHelp() {
  console.log(`
hikkoshi — Zero-Oscillator Mass-Conserving White-Noise Japanese TTS

Usage:
  node cli.mjs "<japanese-kana-text>" [options]

Options:
  -o, --out <file>       Output WAV path (default: out.wav)
  -p, --preset <name>    Voice preset: ${Object.keys(PRESETS).join(" | ")} (default: fullrange)
      --pitch <scale>    Pitch multiplier, e.g. 1.05 (default: 1.0)
      --speed <scale>    Speaking rate multiplier, e.g. 1.15 (default: 1.0)
      --seed <int>       Deterministic white-noise PRNG seed (default: 2024)
      --list-presets     Show available voice presets
  -h, --help             Show this help message

Examples:
  node cli.mjs "こんにちは、あおいそら、あさです。" -o hello.wav
  node cli.mjs "しょうわのよる、しずかなへやです" -p showa0 -o showa.wav
`);
}

const args = process.argv.slice(2);
if (args.length === 0 || args.includes("-h") || args.includes("--help")) {
  printHelp();
  process.exit(0);
}

if (args.includes("--list-presets")) {
  for (const [k, v] of Object.entries(PRESETS)) {
    console.log(`  ${k.padEnd(12)} : ${v.label}`);
  }
  process.exit(0);
}

let text = "";
let outPath = "out.wav";
let preset = "fullrange";
let pitchScale = 1.0;
let speed = 1.0;
let seed = 2024;

for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if ((a === "-o" || a === "--out") && args[i + 1]) {
    outPath = args[++i];
  } else if ((a === "-p" || a === "--preset") && args[i + 1]) {
    preset = args[++i];
  } else if (a === "--pitch" && args[i + 1]) {
    pitchScale = Number(args[++i]);
  } else if (a === "--speed" && args[i + 1]) {
    speed = Number(args[++i]);
  } else if (a === "--seed" && args[i + 1]) {
    seed = Number(args[++i]) | 0;
  } else if (!a.startsWith("-")) {
    text = text ? `${text} ${a}` : a;
  } else {
    console.error(`Unknown option: ${a}`);
    process.exit(1);
  }
}

if (!PRESETS[preset]) {
  console.error(`Unknown preset "${preset}". Available: ${Object.keys(PRESETS).join(", ")}`);
  process.exit(1);
}
if (!Number.isFinite(pitchScale) || pitchScale <= 0.2 || pitchScale > 4.0) {
  console.error("Invalid --pitch (must be between 0.2 and 4.0).");
  process.exit(1);
}
if (!Number.isFinite(speed) || speed <= 0.2 || speed > 4.0) {
  console.error("Invalid --speed (must be between 0.2 and 4.0).");
  process.exit(1);
}

try {
  const t0 = performance.now();
  const res = synthesize(text, { preset, pitchScale, speed, seed });
  const elapsedMs = performance.now() - t0;
  const wavBytes = encodeWav(res.samples, res.sampleRate);
  fs.writeFileSync(outPath, wavBytes);

  const rtf = res.stats.durationSec / (elapsedMs / 1000.0);
  console.log(`Saved: ${outPath}`);
  console.log(`  Preset       : ${preset} (${PRESETS[preset].label})`);
  console.log(`  Duration     : ${res.stats.durationSec.toFixed(2)}s (${elapsedMs.toFixed(1)}ms, ${rtf.toFixed(1)}x realtime)`);
  console.log(`  Conservation : in=${res.stats.totalIn.toFixed(4)} / out=${res.stats.totalOut.toFixed(4)} (err=${res.stats.conservationErr.toExponential(2)})`);
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exit(1);
}
