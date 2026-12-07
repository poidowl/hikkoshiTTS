// examples/akubi_uta.mjs
// あくび昭和ガール 無発振器・乱数削り出しビブラート歌唱デモ
// 実行: npm run uta  (または node examples/akubi_uta.mjs)
import fs from "node:fs";
import { performance } from "node:perf_hooks";
import { SR, synthesize, encodeWav } from "../src/hikkoshi.mjs";

const lyrics = "よるのー、まどべでー、あくびしてー、しょうわのゆめよー";
const notes = [
  246.94, 293.66, 329.63, 329.63,
  369.99, 329.63, 293.66, 246.94, 246.94,
  220.00, 246.94, 293.66, 329.63, 293.66, 293.66,
  329.63, 329.63, 293.66, 246.94, 220.00, 261.63, 246.94, 246.94,
];
const beats = [
  1.0, 1.0, 1.2, 1.8,
  1.0, 1.0, 1.0, 1.1, 1.7,
  0.9, 0.9, 1.0, 1.0, 1.1, 1.8,
  1.1, 1.1, 1.0, 1.0, 1.0, 1.2, 1.3, 2.4,
];

const t0 = performance.now();
const res = synthesize(lyrics, {
  preset: "showa0",
  notes,
  beats,
  beatSec: 0.33,
  portamento: 0.038,
  vibHz: 5.1,
  vibCents: 28,
  wow: 0.08,
  endSigh: 0.34,
  fcGlot: 2580,
  tate: 0.82,
  seed: 2024,
});
const ms = performance.now() - t0;
const outFile = "akubi_showa_uta.wav";
fs.writeFileSync(outFile, encodeWav(res.samples, SR));
console.log(`Saved: ${outFile} (${res.stats.durationSec.toFixed(2)}s in ${ms.toFixed(0)}ms, ledgerRelErr=${res.stats.ledgerRelErr.toExponential(2)})`);
