#!/usr/bin/env node
import fs from "node:fs";
import { performance } from "node:perf_hooks";
import { synthesize, encodeWav, PRESETS } from "./src/hikkoshi.mjs";

function printHelp() {
  console.log(`
hikkoshi v0.2.0 — Mass-Conserving Transposed-Attention Japanese TTS (三神合体)

Usage:
  node cli.mjs "<japanese-kana-text>" [options]

Options:
  -o, --out <file>       Output WAV path (default: out.wav)
  -p, --preset <name>    Voice preset: ${Object.keys(PRESETS).join(" | ")} (default: showa0)
      --eps <float>      Attention temperature ε: 0.005 (bright) .. 0.50 (breathy)
      --tate <float>     Vertical/diagonal cycle transport strength 0.0..0.92
      --pakupaku <float> Jaw opening/closing articulation crispness 0.0..1.2 (default: preset)
      --fscale <float>   Physical vocal-tract scale 0.88..1.25 (1.12 -> 36-sec 14.3cm cute tract)
      --smile <float>    Smile lip-corner flare & pharyngeal slimming 0.0..1.2
      --cute <float>     Kawaii prosody bounce & mora-rhythm kankyu 0.0..1.3
      --mode <name>      Transport geometry: naname | tate | yoko (default: naname)
      --pitch <scale>    Pitch multiplier, e.g. 1.05 (default: 1.0)
      --speed <scale>    Speaking rate multiplier, e.g. 1.15 (default: 1.0)
      --notes <hz,...>   Singing mode: comma-separated note Hz per mora
      --beats <b,...>    Singing mode: comma-separated beat lengths per mora
      --beat-sec <sec>   Singing mode: seconds per beat (default: 0.33)
      --vib-cents <c>    Singing mode: white-noise vibrato depth in cents (default: 26)
      --seed <int>       Deterministic white-noise PRNG seed (default: 2024)
      --compat-v01       Run exact v0.1.0 K-Fan compatibility mode
      --list-presets     Show available voice presets
  -h, --help             Show this help message

Examples:
  node cli.mjs "わたし、にほんご、ちょっとしゃべれます。" -p showa0 -o showa.wav
  node cli.mjs "しょうわのよる、しずかなへやです。" -p openreel --eps 0.05 -o reel.wav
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
let preset = "showa0";
let pitchScale = 1.0;
let speed = 1.0;
let seed = 2024;
let eps;
let tate;
let pakupaku;
let fscale;
let smile;
let cute;
let hikkoshiMode;
let compat;
let notes;
let beats;
let beatSec;
let vibCents;

for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if ((a === "-o" || a === "--out") && args[i + 1]) {
    outPath = args[++i];
  } else if ((a === "-p" || a === "--preset") && args[i + 1]) {
    preset = args[++i];
  } else if (a === "--eps" && args[i + 1]) {
    eps = Number(args[++i]);
  } else if (a === "--pakupaku" && args[i + 1]) {
    pakupaku = Number(args[++i]);
  } else if (a === "--fscale" && args[i + 1]) {
    fscale = Number(args[++i]);
  } else if (a === "--smile" && args[i + 1]) {
    smile = Number(args[++i]);
  } else if (a === "--cute" && args[i + 1]) {
    cute = Number(args[++i]);
  } else if (a === "--tate" && args[i + 1]) {
    tate = Number(args[++i]);
  } else if (a === "--mode" && args[i + 1]) {
    hikkoshiMode = args[++i];
  } else if (a === "--pitch" && args[i + 1]) {
    pitchScale = Number(args[++i]);
  } else if (a === "--speed" && args[i + 1]) {
    speed = Number(args[++i]);
  } else if (a === "--seed" && args[i + 1]) {
    seed = Number(args[++i]) | 0;
  } else if (a === "--notes" && args[i + 1]) {
    notes = args[++i].split(",").map((v) => (v === "-" ? null : Number(v)));
  } else if (a === "--beats" && args[i + 1]) {
    beats = args[++i].split(",").map(Number);
  } else if (a === "--beat-sec" && args[i + 1]) {
    beatSec = Number(args[++i]);
  } else if (a === "--vib-cents" && args[i + 1]) {
    vibCents = Number(args[++i]);
  } else if (a === "--compat-v01") {
    compat = "v0.1";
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

const opts = { preset, pitchScale, speed, seed };
if (eps !== undefined) opts.eps = eps;
if (tate !== undefined) opts.tate = tate;
if (pakupaku !== undefined) opts.pakupaku = pakupaku;
if (fscale !== undefined) opts.fscale = fscale;
if (smile !== undefined) opts.smile = smile;
if (cute !== undefined) opts.cute = cute;
if (hikkoshiMode !== undefined) opts.hikkoshiMode = hikkoshiMode;
if (compat !== undefined) opts.compat = compat;
if (notes !== undefined) { opts.notes = notes; if (opts.wow === undefined) opts.wow = 0.08; }
if (beats !== undefined) opts.beats = beats;
if (beatSec !== undefined) opts.beatSec = beatSec;
if (vibCents !== undefined) opts.vibCents = vibCents;

try {
  const t0 = performance.now();
  const res = synthesize(text, opts);
  const elapsedMs = performance.now() - t0;
  const wavBytes = encodeWav(res.samples, res.sampleRate);
  fs.writeFileSync(outPath, wavBytes);

  const rtf = res.stats.durationSec / (elapsedMs / 1000.0);
  console.log(`Saved: ${outPath}`);
  console.log(`  Preset       : ${compat ? "compat:v0.1" : preset} (${PRESETS[preset].label})`);
  console.log(`  Duration     : ${res.stats.durationSec.toFixed(2)}s (${elapsedMs.toFixed(1)}ms, ${rtf.toFixed(1)}x realtime)`);
  console.log(`  Ledger (T3)  : in=${res.stats.totalIn.toFixed(2)} / out=${res.stats.totalOut.toFixed(2)} (relErr=${res.stats.ledgerRelErr.toExponential(2)})`);
  console.log(`  Attn ColSum  : maxErr=${res.stats.maxColSumErr.toExponential(2)}`);
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exit(1);
}
