/**
 * hikkoshi.mjs — Zero-Oscillator Mass-Conserving White-Noise Japanese TTS
 *
 * Core Principles:
 *   1. Single White-Noise Origin: No sine/cosine/sawtooth oscillators or waveform LUTs
 *      in the glottal source. A single deterministic PRNG stream supplies all energy.
 *   2. Mass-Conserving "Hikkoshi" (Future-Slot Transport): Closed-phase air parcels are
 *      not multiplied by a gate or discarded; they are transported forward into future
 *      open-phase slots of a causal ring buffer (`glotPipe`), conserving 100% of inflow.
 *   3. Stratified Analog Dither (K-Fan): Splitting each parcel across K stratified golden-ratio
 *      sub-grains suppresses 2 kHz shot noise while preserving analog tape-like warmth.
 *   4. De-Bottled 4-Branch Waveguide + 5-Organ Coarticulation + Fujisaki F0:
 *      40-section vocal tract (with S-curve epilarynx taper & FIR visco-thermal mucosa),
 *      23-section nasal tract, 19-tap paranasal sinus, and 9-tap piriform fossa,
 *      interpolated tick-by-tick at 88.2 kHz to eliminate zipper artifacts.
 *
 * Zero external dependencies. Runs identically in Node.js, Deno, Bun, and Web Browsers.
 * License: MIT
 */

export const SR = 44100;
export const WG_SR = SR * 2;
const CTRL_STEP = 32; // 0.72 ms control frame with per-tick linear interpolation

export const PRESETS = {
  fullrange: {
    label: "Fullrange Human (v18 標準・生身フルレンジ)",
    baseF0: 242,
    kFan: 10,
    baseDepth: 0.935,
    uSpan: 0.45,
    gSpan: 0.115,
    fcGlot: 3100,
    glotStages: 3,
    radScale: 3500,
    cFir: 0.024,
    wgLoss: 0.9990,
    pReflCoef: 0.988,
    baseNasal: 0.0035,
    bodyGain: 0.85,
    wallGain: 0.105,
    fleshAmt: 0.115,
    viscAlpha: 0.96,
    wow: 0.15,
    moraDur: 0.138,
    endSigh: 0.26,
  },
  showa0: {
    label: "Showa Ennui Cassette (v11d-0 昭和アンニュイ・不快感ゼロ原器)",
    baseF0: 238,
    kFan: 10,
    baseDepth: 0.930,
    uSpan: 0.44,
    gSpan: 0.125,
    fcGlot: 2150,
    glotStages: 3,
    radScale: 4100,
    cFir: 0.018,
    wgLoss: 0.9994,
    pReflCoef: 0.990,
    baseNasal: 0.0080,
    bodyGain: 0.58,
    wallGain: 0.080,
    fleshAmt: 0.115,
    viscAlpha: 0.94,
    wow: 0.22,
    moraDur: 0.152,
    endSigh: 0.42,
  },
  openreel: {
    label: "80s Studio Open-Reel (v16/18 アナログ・クリア)",
    baseF0: 250,
    kFan: 10,
    baseDepth: 0.942,
    uSpan: 0.46,
    gSpan: 0.108,
    fcGlot: 2850,
    glotStages: 3,
    radScale: 3850,
    cFir: 0.022,
    wgLoss: 0.9991,
    pReflCoef: 0.988,
    baseNasal: 0.0055,
    bodyGain: 0.68,
    wallGain: 0.088,
    fleshAmt: 0.112,
    viscAlpha: 0.96,
    wow: 0.13,
    moraDur: 0.136,
    endSigh: 0.24,
  },
  futon: {
    label: "Midnight Futon ASMR (v11 深夜の布団かぶり配信)",
    baseF0: 232,
    kFan: 2,
    baseDepth: 0.860,
    uSpan: 0.34,
    gSpan: 0.260,
    fcGlot: 1120,
    glotStages: 4,
    radScale: 3600,
    cFir: 0.030,
    wgLoss: 0.9992,
    pReflCoef: 0.990,
    baseNasal: 0.016,
    bodyGain: 1.38,
    wallGain: 0.110,
    fleshAmt: 0.120,
    viscAlpha: 0.84,
    wow: 0.24,
    moraDur: 0.156,
    endSigh: 0.60,
  },
};

export function makeWhiteNoise(N, seed = 2024) {
  let a = (seed ^ 0x6d2b79f5) >>> 0;
  const x = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    x[i] = -1.0 + 2.0 * (((t ^ (t >>> 14)) >>> 0) * 2.3283064365386963e-10);
  }
  return x;
}

export function critDamp(arr, tauSec) {
  const out = new Float64Array(arr.length);
  if (arr.length === 0) return out;
  const w = 1.0 / Math.max(1e-4, tauSec * SR);
  let y = arr[0], dy = 0.0;
  for (let i = 0; i < arr.length; i++) {
    dy += w * w * (arr[i] - y) - 2.0 * w * dy;
    y += dy;
    out[i] = y;
  }
  return out;
}

function makeAllpassWg(fHz, q = 0.65) {
  const w0 = (2.0 * Math.PI * fHz) / WG_SR;
  const alpha = Math.sin(w0) / (2.0 * q);
  const a0 = 1.0 + alpha;
  const a1 = (-2.0 * Math.cos(w0)) / a0;
  const a2 = (1.0 - alpha) / a0;
  return { b0: a2, b1: a1, a1, a2, x1: 0, x2: 0, y1: 0, y2: 0 };
}

// =========================================================================
// 1. Japanese Kana Normalization & Phonological Mora Parser
// =========================================================================
const DIGRAPHS = {
  きゃ: ["k", "a", true], きゅ: ["k", "u", true], きょ: ["k", "o", true],
  しゃ: ["sh", "a", true], しゅ: ["sh", "u", true], しょ: ["sh", "o", true], しぇ: ["sh", "e", true],
  ちゃ: ["ch", "a", true], ちゅ: ["ch", "u", true], ちょ: ["ch", "o", true], ちぇ: ["ch", "e", true],
  にゃ: ["n", "a", true], にゅ: ["n", "u", true], にょ: ["n", "o", true],
  ひゃ: ["h", "a", true], ひゅ: ["h", "u", true], ひょ: ["h", "o", true],
  みゃ: ["m", "a", true], みゅ: ["m", "u", true], みょ: ["m", "o", true],
  りゃ: ["r", "a", true], りゅ: ["r", "u", true], りょ: ["r", "o", true],
  ぎゃ: ["g", "a", true], ぎゅ: ["g", "u", true], ぎょ: ["g", "o", true],
  じゃ: ["j", "a", true], じゅ: ["j", "u", true], じょ: ["j", "o", true], じぇ: ["j", "e", true],
  びゃ: ["b", "a", true], びゅ: ["b", "u", true], びょ: ["b", "o", true],
  ぴゃ: ["p", "a", true], ぴゅ: ["p", "u", true], ぴょ: ["p", "o", true],
  ふぁ: ["f", "a", false], ふぃ: ["f", "i", false], ふぇ: ["f", "e", false], ふぉ: ["f", "o", false],
  てぃ: ["t", "i", true], でぃ: ["d", "i", true], とぅ: ["t", "u", false], どぅ: ["d", "u", false],
  うぃ: ["w", "i", false], うぇ: ["w", "e", false], うぉ: ["w", "o", false],
  つぁ: ["ts", "a", false], つぃ: ["ts", "i", false], つぇ: ["ts", "e", false], つぉ: ["ts", "o", false],
  ゔぁ: ["b", "a", false], ゔぃ: ["b", "i", false], ゔぇ: ["b", "e", false], ゔぉ: ["b", "o", false],
};

const MONOGRAPHS = {
  あ: ["", "a"], い: ["", "i"], う: ["", "u"], え: ["", "e"], お: ["", "o"],
  ぁ: ["", "a"], ぃ: ["", "i"], ぅ: ["", "u"], ぇ: ["", "e"], ぉ: ["", "o"],
  か: ["k", "a"], き: ["k", "i"], く: ["k", "u"], け: ["k", "e"], こ: ["k", "o"],
  さ: ["s", "a"], し: ["sh", "i"], す: ["s", "u"], せ: ["s", "e"], そ: ["s", "o"],
  た: ["t", "a"], ち: ["ch", "i"], つ: ["ts", "u"], て: ["t", "e"], と: ["t", "o"],
  な: ["n", "a"], に: ["n", "i"], ぬ: ["n", "u"], ね: ["n", "e"], の: ["n", "o"],
  は: ["h", "a"], ひ: ["h", "i"], ふ: ["f", "u"], へ: ["h", "e"], ほ: ["h", "o"],
  ま: ["m", "a"], み: ["m", "i"], む: ["m", "u"], め: ["m", "e"], も: ["m", "o"],
  や: ["y", "a"], ゆ: ["y", "u"], よ: ["y", "o"],
  ゃ: ["y", "a"], ゅ: ["y", "u"], ょ: ["y", "o"],
  ら: ["r", "a"], り: ["r", "i"], る: ["r", "u"], れ: ["r", "e"], ろ: ["r", "o"],
  わ: ["w", "a"], ゐ: ["", "i"], ゑ: ["", "e"], を: ["", "o"],
  が: ["g", "a"], ぎ: ["g", "i"], ぐ: ["g", "u"], げ: ["g", "e"], ご: ["g", "o"],
  ざ: ["z", "a"], じ: ["j", "i"], ず: ["z", "u"], ぜ: ["z", "e"], ぞ: ["z", "o"],
  だ: ["d", "a"], ぢ: ["j", "i"], づ: ["z", "u"], で: ["d", "e"], ど: ["d", "o"],
  ば: ["b", "a"], び: ["b", "i"], ぶ: ["b", "u"], べ: ["b", "e"], ぼ: ["b", "o"], ゔ: ["b", "u"],
  ぱ: ["p", "a"], ぴ: ["p", "i"], ぷ: ["p", "u"], ぺ: ["p", "e"], ぽ: ["p", "o"],
};

const DIGIT_KANA = {
  "0": "ぜろ", "1": "いち", "2": "に", "3": "さん", "4": "よん",
  "5": "ご", "6": "ろく", "7": "なな", "8": "はち", "9": "きゅう",
};

const VOICELESS_SET = new Set(["k", "s", "sh", "t", "ch", "ts", "h", "f", "p"]);

export function normalizeKana(input) {
  if (typeof input !== "string") return "";
  let s = input.normalize("NFKC");
  // Convert Katakana (U+30A1..U+30F6) to Hiragana (U+3041..U+3096)
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 0x30a1 && code <= 0x30f6) {
      out += String.fromCharCode(code - 0x60);
    } else if (DIGIT_KANA[s[i]]) {
      out += DIGIT_KANA[s[i]];
    } else {
      out += s[i];
    }
  }
  // Particle "は" / "へ" right before punctuation or end of phrase (e.g. こんにちは、わたしは、)
  out = out.replace(/([ぁ-ん])は(?=[、。！？\s]|$)/g, "$1わ");
  out = out.replace(/([ぁ-ん])へ(?=[、。！？\s]|$)/g, "$1え");
  return out.trim();
}

export function parseKanaToMoras(rawText, baseMoraDur = 0.138) {
  const text = normalizeKana(rawText);
  const moras = [];
  let lastV = "a";

  for (let i = 0; i < text.length; i++) {
    const pair = text.slice(i, i + 2);
    if (DIGRAPHS[pair]) {
      const [c, v, pal] = DIGRAPHS[pair];
      moras.push({ c, v, pal, dur: baseMoraDur });
      lastV = v;
      i++;
      continue;
    }
    const ch = text[i];
    if (ch === "。" || ch === "！" || ch === "？" || ch === "." || ch === "!" || ch === "?" || ch === "\n") {
      if (moras.length > 0 && moras[moras.length - 1].v !== "pau") {
        moras.push({ c: "", v: "pau", dur: 0.26, qMark: ch === "？" || ch === "?" });
      }
    } else if (ch === "、" || ch === "," || ch === " " || ch === "　" || ch === "・") {
      if (moras.length > 0 && moras[moras.length - 1].v !== "pau") {
        moras.push({ c: "", v: "pau", dur: 0.16 });
      }
    } else if (ch === "ー" || ch === "〜" || ch === "~") {
      moras.push({ c: "", v: lastV, pal: false, dur: baseMoraDur * 0.92, long: true });
    } else if (ch === "っ") {
      moras.push({ c: "Q", v: lastV, pal: false, dur: baseMoraDur * 0.76 });
    } else if (ch === "ん") {
      moras.push({ c: "N", v: lastV, pal: false, dur: baseMoraDur * 0.90 });
    } else if (MONOGRAPHS[ch]) {
      const [c, v] = MONOGRAPHS[ch];
      moras.push({ c, v, pal: false, dur: baseMoraDur });
      lastV = v;
    }
  }

  // Strip trailing pause if present
  while (moras.length > 0 && moras[moras.length - 1].v === "pau") {
    const popped = moras.pop();
    if (popped.qMark && moras.length > 0) moras[moras.length - 1].qRise = true;
  }

  // Contextual coarticulation:
  // 1) Moraic nasal /N/ place assimilation (bilabial before p/b/m, alveolar before t/d/n/r/ts/ch/j/z, velar otherwise)
  // 2) High-vowel devoicing (i/u between voiceless consonants or utterance-final です/ます)
  for (let idx = 0; idx < moras.length; idx++) {
    const m = moras[idx];
    const nxt = idx + 1 < moras.length ? moras[idx + 1] : null;

    if (m.c === "N") {
      const nc = nxt ? nxt.c : "";
      if (nc === "p" || nc === "b" || nc === "m") m.nPlace = "lip";
      else if (nc === "t" || nc === "d" || nc === "n" || nc === "r" || nc === "ts" || nc === "ch" || nc === "j" || nc === "z") m.nPlace = "tip";
      else m.nPlace = "vel";
    }

    const isPhraseEnd = !nxt || nxt.v === "pau";
    if (isPhraseEnd && m.v !== "pau") {
      m.phraseEnd = true;
      m.dur *= 1.16;
      if (m.c === "s" && m.v === "u" && idx >= 1 && (moras[idx - 1].c === "d" || moras[idx - 1].c === "m")) {
        m.softDevoice = true; // natural light trailing "desu / masu"
      }
    } else if (
      (m.v === "i" || m.v === "u") &&
      VOICELESS_SET.has(m.c) &&
      nxt &&
      VOICELESS_SET.has(nxt.c) &&
      !(idx > 0 && moras[idx - 1].devoiced)
    ) {
      m.devoiced = true;
    }
  }

  return moras;
}

// =========================================================================
// 2. Vocal Tract Geometry & Precomputed Articulation Windows
// =========================================================================
const M = 40, MN = 23, PIR_J = 6, VEL_J = 17;
const NASAL_A = new Float64Array(MN), NASAL_K = new Float64Array(MN - 1);
for (let q = 0; q < MN; q++) {
  const u = q / (MN - 1);
  NASAL_A[q] = q < 5 ? (1.0 + 0.32 * q) : (2.4 * Math.sin(Math.PI * (0.18 + 0.72 * u)) + 0.48);
}
for (let q = 0; q < MN - 1; q++) NASAL_K[q] = (NASAL_A[q] - NASAL_A[q + 1]) / (NASAL_A[q] + NASAL_A[q + 1]);
const NASAL_SIN_INV = 2.0 / (NASAL_A[6] + NASAL_A[7] + 0.17);

function buildVowelLogTable() {
  const shapes = {
    a: [2.5, 1.9, 1.3, 1.05, 1.1, 1.45, 2.1, 3.1, 4.3, 5.5, 6.5, 7.2, 7.5, 7.4, 7.0, 6.4, 5.7, 5.0, 4.4, 4.0, 3.8, 3.7, 3.7, 3.8, 3.9, 4.1, 4.4],
    i: [4.4, 5.3, 6.1, 6.6, 6.7, 6.4, 5.6, 4.3, 3.0, 1.8, 1.05, 0.62, 0.45, 0.42, 0.45, 0.54, 0.74, 1.05, 1.45, 1.85, 2.20, 2.45, 2.60, 2.70, 2.80, 2.90, 3.05],
    u: [3.8, 4.4, 4.9, 5.0, 4.7, 4.1, 3.1, 2.1, 1.35, 1.02, 0.96, 1.12, 1.55, 2.15, 2.90, 3.55, 3.95, 4.00, 3.70, 3.10, 2.35, 1.65, 1.25, 1.12, 1.12, 1.16, 1.24],
    e: [3.6, 4.2, 4.7, 4.9, 4.8, 4.5, 3.9, 3.2, 2.6, 2.05, 1.75, 1.60, 1.55, 1.65, 1.90, 2.30, 2.75, 3.20, 3.55, 3.85, 4.00, 4.05, 4.05, 4.05, 4.05, 4.10, 4.20],
    o: [2.8, 2.3, 1.7, 1.3, 1.15, 1.3, 1.75, 2.5, 3.6, 4.8, 6.0, 6.8, 7.2, 7.2, 6.6, 5.8, 4.6, 3.4, 2.4, 1.75, 1.48, 1.38, 1.38, 1.42, 1.50, 1.58, 1.68],
  };
  const out = {};
  for (const v of ["a", "i", "u", "e", "o"]) {
    const s = shapes[v], arr = new Float64Array(M);
    for (let k = 0; k < M - 6; k++) {
      const pos = (k / (M - 7)) * 26.0, i0 = pos | 0, i1 = Math.min(26, i0 + 1), fr = pos - i0;
      const phar = k < 7 ? (1.0 + 0.23 * Math.cos((k / 7.0) * Math.PI * 0.5)) : 1.0;
      const lipW = k > M - 14 ? (1.0 + 0.24 * ((k - (M - 14)) / 7.0)) : 1.0;
      arr[6 + k] = (s[i0] * (1.0 - fr) + s[i1] * fr) * phar * lipW;
    }
    // Smooth S-curve epilarynx taper (eliminates Q=51 glass-bottle step reflection)
    const target7 = arr[7];
    for (let j = 0; j < 7; j++) {
      const u = j / 7.0, sc = u * u * (3.0 - 2.0 * u);
      arr[j] = 0.45 * (1.0 - sc) + target7 * sc;
    }
    const logArr = new Float64Array(M);
    for (let j = 0; j < M; j++) logArr[j] = Math.log(arr[j]);
    out[v] = logArr;
  }
  return out;
}

const LOG_VOWELS = buildVowelLogTable();

const G_VEL_WIN = new Float64Array(M);
const G_PAL_WIN = new Float64Array(M);
const G_TIP_WIN = new Float64Array(M);
const G_LIP_WIN = new Float64Array(M);
for (let j = 0; j < M; j++) {
  G_VEL_WIN[j] = Math.exp(-Math.pow((j - 22.5) / 2.1, 2));
  G_PAL_WIN[j] = Math.exp(-Math.pow((j - 29.5) / 2.3, 2));
  G_TIP_WIN[j] = Math.exp(-Math.pow((j - 35.0) / 1.4, 2));
  G_LIP_WIN[j] = j >= 36 ? Math.pow((j - 35) / 4.0, 0.75) : 0.0;
}

// =========================================================================
// 3. Fujisaki F0 & 5-Organ Coarticulation Score Builder
// =========================================================================
function buildScoreFromMoras(moras, cfg) {
  const pre = 0.14, post = 0.22;
  let tCur = pre;
  const timed = moras.map((m) => {
    const t0 = tCur;
    tCur += m.dur;
    return { ...m, t0, t1: tCur };
  });
  const N = Math.floor((tCur + post) * SR);

  // Group moras into accentual phrases separated by `pau`
  const phrases = [];
  let curPhrase = [];
  for (const m of timed) {
    if (m.v === "pau") {
      if (curPhrase.length > 0) { phrases.push(curPhrase); curPhrase = []; }
    } else {
      curPhrase.push(m);
    }
  }
  if (curPhrase.length > 0) phrases.push(curPhrase);

  // Fujisaki F0 contour (natural phrase arch + accent plateau)
  const phRaw = new Float64Array(N);
  const acBox = new Float64Array(N);
  phrases.forEach((ph, pIdx) => {
    const pStart = Math.max(0, ph[0].t0 - 0.04);
    const pEnd = pIdx + 1 < phrases.length ? phrases[pIdx + 1][0].t0 - 0.04 : N / SR;
    const i0 = Math.floor(pStart * SR), i1 = Math.min(N, Math.floor(pEnd * SR));
    const ampP = pIdx === 0 ? 0.10 : 0.085;
    for (let i = i0; i < i1; i++) {
      const dt = (i - i0) / SR;
      phRaw[i] += ampP * (2.8 * dt * Math.exp(1.0 - 2.8 * dt));
    }
    // Natural Japanese L-H-H-(L) accent contour per phrase
    if (ph.length >= 2) {
      const acStart = ph[1].t0;
      const acEndIdx = ph.length >= 4 ? Math.min(ph.length - 2, 3) : ph.length - 1;
      const acEnd = ph[acEndIdx].t1;
      for (let i = Math.floor(acStart * SR); i < Math.min(N, Math.floor(acEnd * SR)); i++) {
        acBox[i] += 0.11;
      }
    } else if (ph.length === 1) {
      for (let i = Math.floor(ph[0].t0 * SR); i < Math.min(N, Math.floor(ph[0].t1 * SR)); i++) {
        acBox[i] += 0.08;
      }
    }
    const lastM = ph[ph.length - 1];
    if (lastM.qRise) {
      const qi0 = Math.floor((lastM.t0 + 0.35 * lastM.dur) * SR);
      const qi1 = Math.min(N, Math.floor(lastM.t1 * SR));
      for (let i = qi0; i < qi1; i++) acBox[i] += 0.20 * ((i - qi0) / Math.max(1, qi1 - qi0));
    }
  });

  const phCurve = critDamp(phRaw, 0.030);
  const acCurve = critDamp(acBox, 0.034);
  const f0 = new Float64Array(N);
  for (let i = 0; i < N; i++) f0[i] = cfg.baseF0 * Math.exp(phCurve[i] + acCurve[i]);

  const wVRaw = { a: new Float64Array(N), i: new Float64Array(N), u: new Float64Array(N), e: new Float64Array(N), o: new Float64Array(N) };
  const firstVowel = phrases.length > 0 ? phrases[0][0].v : "a";
  wVRaw[firstVowel].fill(1.0);

  const tipRaw = new Float64Array(N), palRaw = new Float64Array(N);
  const velRaw = new Float64Array(N), lipRaw = new Float64Array(N);
  const nasRaw = new Float64Array(N).fill(cfg.baseNasal);
  const phrRaw = new Float64Array(N), voRaw = new Float64Array(N), sighRaw = new Float64Array(N);
  const fricAmp = new Float64Array(N), fricPos = new Int32Array(N).fill(36);
  const stopMuteRaw = new Float64Array(N); // Seals oral lip leakage during complete plosive holds

  // Pre-pressurize subglottal breath 35ms before each phrase so utterance-initial b/d/g/p/t/k burst crisply!
  for (const ph of phrases) {
    const lead0 = Math.max(0, Math.floor((ph[0].t0 - 0.035) * SR));
    const lead1 = Math.floor(ph[0].t0 * SR);
    for (let i = lead0; i < lead1; i++) phrRaw[i] = 0.85;
  }

  let curV = firstVowel;
  timed.forEach((m) => {
    const i0 = Math.floor(m.t0 * SR), i1 = Math.min(N, Math.floor(m.t1 * SR));
    const len = Math.max(1, i1 - i0);
    if (m.v === "pau") {
      for (let i = i0; i < i1; i++) {
        for (const v of ["a", "i", "u", "e", "o"]) wVRaw[v][i] = v === curV ? 1.0 : 0.0;
      }
      return;
    }

    curV = m.v;
    for (let i = i0; i < i1; i++) {
      const u = (i - i0) / len;
      const palGlide = m.pal && u < 0.36 ? (1.0 - u / 0.36) * 0.78 : 0.0;
      for (const v of ["a", "i", "u", "e", "o"]) {
        wVRaw[v][i] = v === curV ? (1.0 - palGlide) : (v === "i" ? palGlide : 0.0);
      }
      phrRaw[i] = 1.02 - 0.06 * u * u;
      voRaw[i] = m.devoiced ? 0.0 : 1.0;
      if (m.devoiced) {
        sighRaw[i] = 0.75;
        fricAmp[i] = Math.max(fricAmp[i], 0.30);
      } else if (m.softDevoice && u > 0.52) {
        voRaw[i] = Math.max(0.0, 1.0 - (u - 0.52) / 0.30);
        sighRaw[i] = 0.55 * ((u - 0.52) / 0.48);
      } else if (m.phraseEnd && u > 0.50) {
        sighRaw[i] = cfg.endSigh * Math.pow((u - 0.50) / 0.50, 1.2);
        if (u > 0.84) phrRaw[i] *= 1.0 - (u - 0.84) / 0.16;
      }
    }

    const c = m.c;
    if (c === "Q") {
      for (let i = i0; i < i1; i++) {
        voRaw[i] = 0.0; phrRaw[i] = 0.06; tipRaw[i] = 0.999; stopMuteRaw[i] = 1.0;
      }
    } else if (c === "N") {
      for (let i = i0; i < i1; i++) {
        if (m.nPlace === "lip") lipRaw[i] = 0.996;
        else if (m.nPlace === "tip") tipRaw[i] = 0.996;
        else velRaw[i] = 0.94;
        nasRaw[i] = 1.75;
      }
    } else if (c === "s" || c === "sh") {
      const ce = Math.min(i1, i0 + Math.floor(0.056 * SR));
      for (let i = i0; i < ce; i++) {
        voRaw[i] = 0.0; fricAmp[i] = 0.92;
        if (c === "sh") { palRaw[i] = 0.88; fricPos[i] = 32; } else { tipRaw[i] = 0.90; fricPos[i] = 36; }
      }
    } else if (c === "z" || c === "j") {
      const ce = Math.min(i1, i0 + Math.floor(0.045 * SR));
      for (let i = i0; i < ce; i++) {
        fricAmp[i] = 0.58; phrRaw[i] *= 0.85;
        if (c === "j") { palRaw[i] = 0.92; fricPos[i] = 32; } else { tipRaw[i] = 0.92; fricPos[i] = 36; }
      }
    } else if (c === "ch" || c === "ts") {
      const he = Math.min(i1, i0 + Math.floor(0.032 * SR));
      const fe = Math.min(i1, he + Math.floor(0.034 * SR));
      for (let i = i0; i < he; i++) {
        voRaw[i] = 0.0; tipRaw[i] = 0.999; phrRaw[i] = 0.25; stopMuteRaw[i] = 1.0;
      }
      for (let i = he; i < fe; i++) {
        voRaw[i] = 0.0; fricAmp[i] = 0.98;
        if (c === "ch") { palRaw[i] = 0.89; fricPos[i] = 32; } else { tipRaw[i] = 0.89; fricPos[i] = 36; }
      }
    } else if (c === "k" || c === "t" || c === "p") {
      const ce = Math.min(i1, i0 + Math.floor(0.038 * SR));
      const be = Math.min(i1, ce + Math.floor(0.015 * SR));
      for (let i = Math.max(0, i0 - 160); i < ce; i++) {
        voRaw[i] = 0.0; phrRaw[i] = 0.35; stopMuteRaw[i] = 1.0;
        if (c === "k") velRaw[i] = 0.999; else if (c === "t") tipRaw[i] = 0.999; else lipRaw[i] = 0.999;
      }
      for (let i = ce; i < be; i++) {
        voRaw[i] = 0.0; fricAmp[i] = 0.82;
        fricPos[i] = c === "k" ? 24 : (c === "t" ? 35 : 38);
      }
    } else if (c === "g" || c === "d" || c === "b") {
      // Crisp voiced plosive: true oral seal (voice bar radiates via wallLp2!) + sharp 11ms release burst
      const ce = Math.min(i1, i0 + Math.floor(0.035 * SR));
      const be = Math.min(i1, ce + Math.floor(0.011 * SR));
      for (let i = Math.max(0, i0 - 140); i < ce; i++) {
        phrRaw[i] = Math.max(phrRaw[i] * 0.72, 0.62);
        stopMuteRaw[i] = 0.94;
        if (c === "g") velRaw[i] = 0.999; else if (c === "d") tipRaw[i] = 0.999; else lipRaw[i] = 0.999;
      }
      for (let i = ce; i < be; i++) {
        fricAmp[i] = 0.56;
        fricPos[i] = c === "g" ? 24 : (c === "d" ? 35 : 38);
      }
    } else if (c === "h" || c === "f") {
      const ce = Math.min(i1, i0 + Math.floor(0.048 * SR));
      for (let i = i0; i < ce; i++) {
        voRaw[i] = 0.12; sighRaw[i] = 0.88;
        if (c === "f") { lipRaw[i] = 0.80; fricAmp[i] = 0.52; fricPos[i] = 38; }
        else { fricAmp[i] = 0.28; fricPos[i] = 18; }
      }
    } else if (c === "m" || c === "n") {
      const ce = Math.min(i1, i0 + Math.floor(0.048 * SR));
      for (let i = Math.max(0, i0 - 120); i < ce; i++) {
        if (c === "m") lipRaw[i] = 0.996; else tipRaw[i] = 0.996;
        nasRaw[i] = 1.75;
        stopMuteRaw[i] = 0.88; // Oral lips/tip sealed while nasal nostrils radiate cleanly
      }
    } else if (c === "r") {
      // Crisp 18ms alveolar flick (/ɾ/) with brief oral dip so it never blurs into /n/
      const rs = i0 + Math.floor(0.006 * SR), re = Math.min(i1, i0 + Math.floor(0.024 * SR));
      for (let i = rs; i < re; i++) {
        tipRaw[i] = 0.995; phrRaw[i] *= 0.76; stopMuteRaw[i] = 0.72;
      }
      const be = Math.min(i1, re + Math.floor(0.006 * SR));
      for (let i = re; i < be; i++) { fricAmp[i] = 0.22; fricPos[i] = 35; }
    } else if (c === "y") {
      const ce = Math.min(i1, i0 + Math.floor(0.042 * SR));
      for (let i = i0; i < ce; i++) { wVRaw.i[i] = 0.86; wVRaw[curV][i] = 0.14; }
    } else if (c === "w") {
      const ce = Math.min(i1, i0 + Math.floor(0.042 * SR));
      for (let i = i0; i < ce; i++) { wVRaw.u[i] = 0.86; wVRaw[curV][i] = 0.14; lipRaw[i] = 0.58; }
    }
  });

  return {
    N,
    f0,
    wV: {
      a: critDamp(wVRaw.a, 0.0105),
      i: critDamp(wVRaw.i, 0.0095),
      u: critDamp(wVRaw.u, 0.0105),
      e: critDamp(wVRaw.e, 0.0095),
      o: critDamp(wVRaw.o, 0.0110),
    },
    tip: critDamp(tipRaw, 0.0032),
    pal: critDamp(palRaw, 0.0055),
    vel: critDamp(velRaw, 0.0045),
    lip: critDamp(lipRaw, 0.0040),
    nas: critDamp(nasRaw, 0.0085),
    phr: critDamp(phrRaw, 0.018),
    vo: critDamp(voRaw, 0.0042),
    sigh: critDamp(sighRaw, 0.020),
    fricAmp: critDamp(fricAmp, 0.0030),
    stopMute: critDamp(stopMuteRaw, 0.0028),
    fricPos,
  };
}

// =========================================================================
// 4. Single-Causal-Loop Hikkoshi + 4-Branch Waveguide Engine
// =========================================================================
export function synthesize(text, options = {}) {
  const presetKey = options.preset && PRESETS[options.preset] ? options.preset : "fullrange";
  const cfg = { ...PRESETS[presetKey], ...options };
  if (options.pitchScale) cfg.baseF0 *= options.pitchScale;
  const speedScale = options.speed ? Math.max(0.4, Math.min(2.5, options.speed)) : 1.0;
  const moraDur = (cfg.moraDur ?? 0.138) / speedScale;

  const moras = parseKanaToMoras(text, moraDur);
  if (moras.length === 0) {
    throw new Error("No pronounceable Japanese kana found in input text.");
  }

  const sc = buildScoreFromMoras(moras, cfg);
  const { N, f0, wV, tip, pal, vel, lip, nas, phr, vo, sigh, fricAmp, stopMute, fricPos } = sc;
  const rawNoise = makeWhiteNoise(N * 2, cfg.seed ?? 2024);

  const PIPE_N = 4096;
  const glotPipe = new Float64Array(PIPE_N);
  let pipePtr = 0;
  let cycleRem = 0.0, curT0 = WG_SR / cfg.baseF0, invCurT0 = 1.0 / curT0, jitState = 0.0;

  const aGlotSm = 1.0 - Math.exp((-2.0 * Math.PI * cfg.fcGlot) / WG_SR);
  const nStages = cfg.glotStages ?? 3;
  let gSm1 = 0.0, gSm2 = 0.0, gSm3 = 0.0, gSm4 = 0.0;

  const SUB_M = 14;
  let subR = new Float64Array(SUB_M), subL = new Float64Array(SUB_M);
  let subRn = new Float64Array(SUB_M), subLn = new Float64Array(SUB_M);
  let R = new Float64Array(M), L = new Float64Array(M);
  let Rn = new Float64Array(M), Ln = new Float64Array(M);
  const prevR = new Float64Array(M - 1), prevL = new Float64Array(M - 1);
  let nR = new Float64Array(MN), nL = new Float64Array(MN);
  let nRn = new Float64Array(MN), nLn = new Float64Array(MN);
  const sinRing = new Float64Array(19), pirRing = new Float64Array(9);
  let sinIdx = 0, pirIdx = 0;

  const gz = [480, 1750, 3600].map((f) => makeAllpassWg(f, 0.65));
  const gzLen = gz.length;

  const tmpA = new Float64Array(M);
  const kCur = new Float64Array(M - 1), kNext = new Float64Array(M - 1), dkRef = new Float64Array(M - 1);
  const INV_TICKS = 1.0 / (CTRL_STEP * 2);

  const evalFrame = (idx, kOut) => {
    const wa = wV.a[idx], wi = wV.i[idx], wu = wV.u[idx], we = wV.e[idx], wo = wV.o[idx];
    const invW = 1.0 / Math.max(1e-6, wa + wi + wu + we + wo);
    const vc = Math.min(0.9995, Math.max(0, vel[idx]));
    const pc = Math.min(0.9995, Math.max(0, pal[idx]));
    const tc = Math.min(0.9995, Math.max(0, tip[idx]));
    const lc = Math.min(0.9995, Math.max(0, lip[idx]));
    const vPos = Math.max(cfg.baseNasal, nas[idx]);

    for (let j = 0; j < M; j++) {
      const la = (
        wa * LOG_VOWELS.a[j] + wi * LOG_VOWELS.i[j] + wu * LOG_VOWELS.u[j] +
        we * LOG_VOWELS.e[j] + wo * LOG_VOWELS.o[j]
      ) * invW;
      let aj = Math.exp(la);
      if (vc > 0.001) aj *= 1.0 - vc * G_VEL_WIN[j];
      if (pc > 0.001) aj *= 1.0 - pc * G_PAL_WIN[j];
      if (tc > 0.001) aj *= 1.0 - tc * G_TIP_WIN[j];
      if (lc > 0.001) aj *= 1.0 - lc * G_LIP_WIN[j];
      tmpA[j] = aj > 0.002 ? aj : 0.002;
    }
    // Velic flap conservation: dropping soft palate opens nose while narrowing oral pharynx entry
    const flap = Math.min(0.75, vPos * 0.35);
    tmpA[VEL_J + 1] = Math.max(0.14, tmpA[VEL_J + 1] * (1.0 - flap));
    tmpA[VEL_J + 2] = Math.max(0.18, tmpA[VEL_J + 2] * (1.0 - 0.5 * flap));

    for (let j = 0; j < M - 1; j++) kOut[j] = (tmpA[j] - tmpA[j + 1]) / (tmpA[j] + tmpA[j + 1]);
    const lipA = Math.max(0.004, tmpA[M - 1]);
    const mute = Math.min(0.96, Math.max(0.0, stopMute[idx]));
    const rLip = Math.max(0.38, Math.sqrt(lipA / Math.PI));
    return {
      lipGain: Math.sqrt(lipA / 3.0) * (1.0 - mute),
      aRad: Math.exp((-2.0 * Math.PI * Math.min(4600.0, cfg.radScale / rLip)) / WG_SR),
      velPos: vPos,
      velGate: Math.min(1.0, vPos / 0.22),
      apj: tmpA[PIR_J], apj1: tmpA[PIR_J + 1], avj: tmpA[VEL_J], avj1: tmpA[VEL_J + 1],
    };
  };

  let curP = evalFrame(0, kCur);
  let lipGain = curP.lipGain, aRad = curP.aRad, velPos = curP.velPos, velGate = curP.velGate;
  let aPj = curP.apj, aPj1 = curP.apj1, aVj = curP.avj, aVj1 = curP.avj1;
  let dLip = 0, dRad = 0, dVp = 0, dVg = 0, dAPj = 0, dAPj1 = 0, dAVj = 0, dAVj1 = 0;

  const out = new Float64Array(N);
  let nSm = 0.33, w1 = 0.0, w2 = 0.0, bLp1 = 0.0, bLp2 = 0.0, l0Sm = 0.0;
  let radLipState = 0.0, radNosState = 0.0, wallLp1 = 0.0, wallLp2 = 0.0, viscLp1 = 0.0, bodyLow = 0.0;
  let fleshPh = 0.0, fleshSubPh = 0.0, fleshOr = 0.0, fleshSubOr = 0.0;
  let thxY1 = 0.0, thxY2 = 0.0, thxDc = 0.0;
  const thxW0 = (2.0 * Math.PI * 138.0) / WG_SR, thxR = Math.exp(-thxW0 / 2.1);
  const thxA1 = 2.0 * thxR * Math.cos(thxW0), thxA2 = -thxR * thxR;
  const thxGain = (1.0 - thxR) * Math.sqrt(1.0 - 2.0 * thxR * Math.cos(2.0 * thxW0) + thxR * thxR);
  const bodyAlpha = 1.0 - Math.exp((-2.0 * Math.PI * 360.0) / WG_SR);
  const aNosRad = Math.exp((-2.0 * Math.PI * 5400.0) / WG_SR);
  let sibLp = 0.0, sibPrev = 0.0;

  const K_FAN = Math.max(1, Math.min(32, cfg.kFan | 0));
  const INV_KFAN = 1.0 / K_FAN;
  const cFir = cfg.cFir;
  const wgLoss = cfg.wgLoss;
  const pReflCoef = cfg.pReflCoef;
  const fleshAmt = cfg.fleshAmt;
  const viscAlpha = cfg.viscAlpha;

  let totalIn = 0.0, totalEmerged = 0.0;

  for (let i = 0; i < N; i++) {
    if ((i & (CTRL_STEP - 1)) === 0) {
      const nxtP = evalFrame(Math.min(N - 1, i + CTRL_STEP), kNext);
      for (let j = 0; j < M - 1; j++) dkRef[j] = (kNext[j] - kCur[j]) * INV_TICKS;
      dLip = (nxtP.lipGain - lipGain) * INV_TICKS;
      dRad = (nxtP.aRad - aRad) * INV_TICKS;
      dVp = (nxtP.velPos - velPos) * INV_TICKS;
      dVg = (nxtP.velGate - velGate) * INV_TICKS;
      dAPj = (nxtP.apj - aPj) * INV_TICKS;
      dAPj1 = (nxtP.apj1 - aPj1) * INV_TICKS;
      dAVj = (nxtP.avj - aVj) * INV_TICKS;
      dAVj1 = (nxtP.avj1 - aVj1) * INV_TICKS;
    }

    const v = vo[i] < 0 ? 0 : (vo[i] > 1 ? 1 : vo[i]);
    const phEnv = phr[i] > 0 ? phr[i] : 0;
    const sg = sigh[i] > 0 ? sigh[i] : 0;
    const depth = Math.max(0, cfg.baseDepth - 0.38 * sg) * Math.sqrt(v);
    const fSec = fricPos[i];
    const fAmp = fricAmp[i] * 0.23;

    let sampleAcc = 0.0;
    for (let sub = 0; sub < 2; sub++) {
      for (let j = 0; j < M - 1; j++) kCur[j] += dkRef[j];
      lipGain += dLip; aRad += dRad; velPos += dVp; velGate += dVg;
      aPj += dAPj; aPj1 += dAPj1; aVj += dAVj; aVj1 += dAVj1;
      const pirDenomInv = 2.0 / (aPj + aPj1 + 0.012);
      const velDenomInv = 2.0 / (aVj + aVj1 + velPos);

      const step = (i << 1) + sub;
      const wn = rawNoise[step];

      w1 += 0.00014 * (wn - w1);
      w2 += 0.00014 * (w1 - w2);
      nSm = 0.975 * nSm + 0.025 * (wn * wn);
      bLp1 = 0.84 * bLp1 + 0.16 * wn;
      bLp2 = 0.84 * bLp2 + 0.16 * bLp1;

      const airGrain = phEnv * v * (0.82 + 0.46 * nSm);
      totalIn += airGrain;

      subRn[0] = airGrain * 0.06 + 0.80 * subL[0];
      for (let s = 0; s < SUB_M - 1; s++) {
        const wSub = 0.04 * (subR[s] - subL[s + 1]);
        subRn[s + 1] = (subR[s] + wSub) * 0.996;
        subLn[s]     = (subL[s + 1] + wSub) * 0.996;
      }

      l0Sm = 0.92 * l0Sm + 0.08 * L[0];
      if (cycleRem <= 0.0) {
        jitState = 0.84 * jitState + 0.16 * wn;
        let acousticPull = (subR[SUB_M - 1] - 0.18 * l0Sm) * 0.003;
        if (acousticPull > 0.006) acousticPull = 0.006;
        else if (acousticPull < -0.006) acousticPull = -0.006;
        const f0Eff = f0[i] * (1.0 + cfg.wow * w2 + 0.0013 * jitState + acousticPull);
        curT0 = Math.max(80.0, Math.min(1800.0, WG_SR / f0Eff));
        invCurT0 = 1.0 / curT0;
        cycleRem += curT0;
      }

      let u = 1.0 - cycleRem * invCurT0;
      if (u < 0.0) u = 0.0; else if (u > 1.0) u = 1.0;
      cycleRem -= 1.0;

      const amtRaw = airGrain * (1.0 - depth);
      const amtHik = airGrain * depth;

      {
        const pos = pipePtr + curT0, i0 = pos | 0, fr = pos - i0;
        glotPipe[i0 & 4095]       += amtRaw * (1.0 - fr);
        glotPipe[(i0 + 1) & 4095] += amtRaw * fr;
      }

      const gBase = (step * 0.618033988749895) % 1.0;
      const uFast = u * (1.42 - 0.42 * u);
      const uPart = 0.05 + cfg.uSpan * Math.sqrt(u) * (0.87 + 0.13 * uFast);
      const subAmt = amtHik * INV_KFAN;

      for (let m = 0; m < K_FAN; m++) {
        const gm = K_FAN === 1 ? gBase : (m + gBase) * INV_KFAN;
        const gmPow = Math.sqrt(gm) * (0.86 + 0.14 * gm);
        const bellU = uPart + cfg.gSpan * gmPow;
        const pos = pipePtr + (1.0 + bellU - u) * curT0, i0 = pos | 0, fr = pos - i0;
        glotPipe[i0 & 4095]       += subAmt * (1.0 - fr);
        glotPipe[(i0 + 1) & 4095] += subAmt * fr;
      }

      const emerged = glotPipe[pipePtr];
      glotPipe[pipePtr] = 0.0;
      pipePtr = (pipePtr + 1) & 4095;
      totalEmerged += emerged;

      gSm1 += aGlotSm * (emerged - gSm1);
      gSm2 += aGlotSm * (gSm1 - gSm2);
      gSm3 += aGlotSm * (gSm2 - gSm3);
      gSm4 += aGlotSm * (gSm3 - gSm4);
      const uGlot = nStages === 4 ? gSm4 : (nStages === 2 ? gSm2 : gSm3);

      const whisper = bLp2 * (0.018 + 0.075 * sg) * (uGlot + 0.18 * phEnv * sg);
      let pLoad = L[0] * 0.07;
      if (pLoad > 0.45) pLoad = 0.45; else if (pLoad < -0.45) pLoad = -0.45;
      let srcFlow = (uGlot + whisper) * (1.0 - 0.07 * pLoad);

      bodyLow += bodyAlpha * (srcFlow - bodyLow);
      srcFlow += cfg.bodyGain * v * bodyLow;

      for (let gIdx = 0; gIdx < gzLen; gIdx++) {
        const s = gz[gIdx];
        const y = s.b0 * srcFlow + s.b1 * s.x1 + s.x2 - s.a1 * s.y1 - s.a2 * s.y2;
        s.x2 = s.x1; s.x1 = srcFlow; s.y2 = s.y1; s.y1 = y;
        srcFlow = y;
      }

      const openRatio = uGlot * 0.9 < 1.2 ? uGlot * 0.9 : 1.2;
      const rg = 0.935 - 0.14 * v * openRatio;
      const kGlot = 0.07 * v * openRatio;
      Rn[0]            = srcFlow * 0.86 + rg * L[0] + kGlot * subR[SUB_M - 1];
      subLn[SUB_M - 1] = -rg * subR[SUB_M - 1] + kGlot * L[0];

      for (let j = 0; j < M - 1; j++) {
        let rawRn, rawLn;
        if (j === PIR_J) {
          const pa = R[j], pb = L[j + 1], pc = pirRing[pirIdx];
          const PJ = (aPj * pa + aPj1 * pb + 0.012 * pc) * pirDenomInv;
          rawLn = (PJ - pa) * wgLoss; rawRn = (PJ - pb) * wgLoss;
          pirRing[pirIdx] = (PJ - pc) * 0.42;
          pirIdx = pirIdx === 8 ? 0 : pirIdx + 1;
        } else if (j === VEL_J) {
          const pa = R[j], pb = L[j + 1], pc = nL[0];
          const PJ = (aVj * pa + aVj1 * pb + velPos * pc) * velDenomInv;
          rawLn = (PJ - pa) * wgLoss; rawRn = (PJ - pb) * wgLoss;
          nRn[0] = velGate * (PJ - pc) * 0.982;
        } else {
          const wS = kCur[j] * (R[j] - L[j + 1]);
          rawRn = (R[j] + wS) * wgLoss;
          rawLn = (L[j + 1] + wS) * wgLoss;
        }
        Rn[j + 1] = (1.0 - cFir) * rawRn + cFir * prevR[j];
        Ln[j]     = (1.0 - cFir) * rawLn + cFir * prevL[j];
        prevR[j] = rawRn;
        prevL[j] = rawLn;
      }

      for (let q = 0; q < MN - 1; q++) {
        if (q === 6) {
          const pa = nR[6], pb = nL[7], pc = sinRing[sinIdx];
          const PJ = (NASAL_A[6] * pa + NASAL_A[7] * pb + 0.17 * pc) * NASAL_SIN_INV;
          nLn[6] = (PJ - pa) * 0.984; nRn[7] = (PJ - pb) * 0.984;
          sinRing[sinIdx] = (PJ - pc) * 0.74;
          sinIdx = sinIdx === 18 ? 0 : sinIdx + 1;
        } else {
          const wnN = NASAL_K[q] * (nR[q] - nL[q + 1]);
          nRn[q + 1] = (nR[q] + wnN) * 0.984;
          nLn[q]     = (nL[q + 1] + wnN) * 0.984;
        }
      }
      const nInc = nR[MN - 1];
      radNosState = (1.0 - aNosRad) * nInc + aNosRad * radNosState;
      const nRefl = -0.985 * radNosState;
      nLn[MN - 1] = nRefl;
      const pNos = (nInc + nRefl) * (0.38 + 0.42 * velGate);

      const dTurb = wn - sibPrev; sibPrev = wn;
      sibLp = 0.34 * dTurb + 0.66 * sibLp;
      const fDrive = fAmp * sibLp;
      Rn[fSec]     += fDrive;
      Ln[fSec - 1] -= fDrive;

      const pInc = R[M - 1];
      radLipState = (1.0 - aRad) * pInc + aRad * radLipState;
      const pRefl = -pReflCoef * radLipState;
      Ln[M - 1] = pRefl;
      const pLip = (pInc + pRefl) * lipGain;

      const pPh = 0.5 * (R[11] + L[11]), pOr = 0.5 * (R[24] + L[24]);
      fleshPh = 0.074 * pPh + 0.926 * fleshPh; fleshSubPh = 0.025 * pPh + 0.975 * fleshSubPh;
      fleshOr = 0.074 * pOr + 0.926 * fleshOr; fleshSubOr = 0.025 * pOr + 0.975 * fleshSubOr;
      Rn[11] -= fleshAmt * (fleshPh - fleshSubPh); Ln[11] -= fleshAmt * (fleshPh - fleshSubPh);
      Rn[24] -= fleshAmt * (fleshOr - fleshSubOr); Ln[24] -= fleshAmt * (fleshOr - fleshSubOr);

      const pPhar = 0.5 * (R[9] + L[9]);
      wallLp1 += 0.028 * (pPhar - wallLp1);
      wallLp2 += 0.028 * (wallLp1 - wallLp2);
      const u2 = uGlot * uGlot;
      thxDc += 0.008 * (u2 - thxDc);
      const thxY0 = thxGain * (v * v * (u2 - thxDc)) + thxA1 * thxY1 + thxA2 * thxY2;
      thxY2 = thxY1; thxY1 = thxY0;
      const pWall = cfg.wallGain * v * wallLp2 + 0.058 * thxY0;

      const tsR = subR, tsL = subL; subR = subRn; subRn = tsR; subL = subLn; subLn = tsL;
      const tR = R, tL = L; R = Rn; Rn = tR; L = Ln; Ln = tL;
      const tnR = nR, tnL = nL; nR = nRn; nRn = tnR; nL = nLn; nLn = tnL;

      const pTot = pLip + pNos + pWall;
      viscLp1 = viscAlpha * pTot + (1.0 - viscAlpha) * viscLp1;
      sampleAcc += 0.5 * viscLp1;
    }
    out[i] = sampleAcc;
  }

  let pipeLeft = 0.0;
  for (let k = 0; k < PIPE_N; k++) pipeLeft += glotPipe[k];

  let dc = 0.0;
  for (let i = 0; i < N; i++) dc += out[i];
  dc /= N;
  let pk = 1e-9;
  for (let i = 0; i < N; i++) {
    out[i] -= dc;
    const a = Math.abs(out[i]);
    if (a > pk) pk = a;
  }
  const samples = new Float32Array(N);
  const gain = 0.88 / pk;
  for (let i = 0; i < N; i++) samples[i] = out[i] * gain;

  return {
    samples,
    sampleRate: SR,
    moras,
    stats: {
      durationSec: N / SR,
      totalIn,
      totalOut: totalEmerged + pipeLeft,
      conservationErr: Math.abs(totalIn - (totalEmerged + pipeLeft)),
    },
  };
}

// =========================================================================
// 5. Universal RIFF/WAV Encoder (Pure DataView / Uint8Array — Browser + Node)
// =========================================================================
export function encodeWav(samples, sampleRate = SR) {
  const n = samples.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const dv = new DataView(buf);
  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) dv.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  dv.setUint32(4, 36 + n * 2, true);
  writeStr(8, "WAVEfmt ");
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  writeStr(36, "data");
  dv.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1.0, Math.min(1.0, samples[i]));
    dv.setInt16(44 + i * 2, Math.round(s * 32767), true);
  }
  return new Uint8Array(buf);
}
