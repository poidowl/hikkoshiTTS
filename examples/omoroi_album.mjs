// examples/omoroi_album.mjs
// 珍獣・黒歴史オールスターズ 全14世代オムニバスWAV生成スクリプト
// 実行: npm run album  (または node examples/omoroi_album.mjs)
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { SR, synthesize, encodeWav } from "../src/hikkoshi.mjs";

const TRACKS = [
  { id: "01_v1_jumangoku_kaze",     line: "じゅうまんごくまんじゅうの、かぜです",       opts: { baseF0: 230, baseDepth: 0.24, fcGlot: 2400, glotStages: 2, bodyGain: 0.20, speed: 0.92 } },
  { id: "02_v5_buzzer_gaki",        line: "ぶざーがきです",                             opts: { baseF0: 295, baseDepth: 0.99, uSpan: 0.48, gSpan: 0.003, fcGlot: 8200, glotStages: 2, bodyGain: 0.05 } },
  { id: "03_v7_kudo_shizuka_inaka", line: "くどうしずかりすぺくとの、いなかむすめです", opts: { preset: "showa0", baseF0: 226, baseNasal: 0.022, endSigh: 0.72, fcGlot: 1680, wow: 0.25, speed: 0.90 } },
  { id: "04_v8_bad_boy_husky",      line: "しんなーとたばこの、わるいおとこです",       opts: { baseF0: 150, kFan: 1, baseDepth: 0.80, gSpan: 0.28, fcGlot: 2900, glotStages: 2, bodyGain: 1.05, wow: 0.48 } },
  { id: "05_v9_mori_shinichi",      line: "おふくろさん、もりしんいちです",             opts: { baseF0: 118, kFan: 2, baseDepth: 0.74, endSigh: 0.70, fcGlot: 1580, glotStages: 3, bodyGain: 1.20, wow: 0.36, speed: 0.84 } },
  { id: "06_v10_denei_shojo",       line: "でんえいしょうじょです",                     opts: { baseF0: 262, kFan: 16, uSpan: 0.24, gSpan: 0.025, fcGlot: 5200, glotStages: 2, bodyGain: 0.15, wow: 0.0 } },
  { id: "07_v11_futon_zyoshi",      line: "ふとんかぶってる、おんなです",               opts: { preset: "futon" } },
  { id: "08_v12_otoosan_yonaka2ji", line: "おとうさんにもおこられた、よなかのにじです", opts: { baseF0: 248, kFan: 1, baseDepth: 0.82, uSpan: 0.44, gSpan: 0.24, fcGlot: 2750, glotStages: 2, bodyGain: 0.45 } },
  { id: "09_v11d_showa_ennui",      line: "しょうわあんにゅいがーるです",               opts: { preset: "showa0" } },
  { id: "10_v11d_denshi_kousaku",   line: "でんしこうさくがーるです",                   opts: { baseF0: 272, kFan: 16, uSpan: 0.48, gSpan: 0.075, fcGlot: 3900, glotStages: 2, radScale: 7800, wgLoss: 0.9996, bodyGain: 0.0, wallGain: 0.0, viscAlpha: 1.0 } },
  { id: "11_v14_koori_yopparai",    line: "こおりほおばり、よっぱらいです",             opts: { baseF0: 234, kFan: 6, fcGlot: 2500, wow: 0.52, speed: 0.88, baseNasal: 0.025 } },
  { id: "12_v16_akibin_kyoumei",    line: "あきびんきょうめいです",                     opts: { baseF0: 254, kFan: 10, fcGlot: 2850, wgLoss: 0.9996, pReflCoef: 0.994, cFir: 0.0, fleshAmt: 0.02 } },
  { id: "13_v17_radio_star",        line: "らじおすたーの、ひげきです",                 opts: { baseF0: 256, kFan: 10, fcGlot: 2650, cFir: 0.145, bodyGain: 0.0, wallGain: 0.0, pReflCoef: 0.960, radScale: 4600 } },
  { id: "14_v18_fullrange_human",   line: "やっとひとになれた、ふるれんじです",         opts: { preset: "fullrange" } },
];

const outDir = "album_omoroi";
fs.mkdirSync(outDir, { recursive: true });

const t0 = performance.now();
const gap = new Float32Array(Math.floor(0.55 * SR));
const chunks = [];

TRACKS.forEach((tr, idx) => {
  const { samples } = synthesize(tr.line, { ...tr.opts, seed: 2024 + idx * 37 });
  fs.writeFileSync(path.join(outDir, `${tr.id}.wav`), encodeWav(samples, SR));
  chunks.push(samples, gap);
  console.log(`[${String(idx + 1).padStart(2, "0")}/14] ${tr.id}.wav  <-- 「${tr.line}」`);
});

const totalLen = chunks.reduce((s, a) => s + a.length, 0);
const omnibus = new Float32Array(totalLen);
let off = 0;
for (const c of chunks) { omnibus.set(c, off); off += c.length; }
const omniFile = path.join(outDir, "00_ALL_STARS_OMNIBUS.wav");
fs.writeFileSync(omniFile, encodeWav(omnibus, SR));
console.log(`\nPressed 14 tracks + ${omniFile} (${(totalLen / SR).toFixed(1)}s) in ${(performance.now() - t0).toFixed(0)}ms`);
