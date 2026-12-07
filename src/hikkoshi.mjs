/**
 * hikkoshi.mjs (v0.2.0 "Sanshin-Gattai / 三神合体")
 * Zero-Oscillator, Zero-Weight, Mass-Conserving Transposed-Attention Japanese TTS
 *
 * Three-God Unified Architecture:
 *   1. Yoko-Tate-Naname Hikkoshi (2D / Phoneme-Adaptive Diagonal Transport):
 *      - Yoko (horizontal phase): moves closed-phase air parcels forward into open phase.
 *      - Tate (vertical cycle, lambda): Markov re-transport (+1.000 * curT0) locks vowel harmonics
 *        and eliminates 2.4-4.2 kHz shot-noise fatigue without F0 detuning.
 *      - Naname (diagonal rotation): rotates transport continuously from 0 deg (crisp consonants)
 *        through 45 deg (smooth CV formant glides) to 90 deg (pure vowel harmonic lock).
 *   2. QKV Transposed Attention & Two-Head Aerodynamic Oral Reservoir (hikkoshi_attention.md):
 *      - Value = lung white-noise parcel v_n (never zeroed during voiceless consonants!).
 *      - Key = desired exit phase kappa_n; Query = predicted slot phase phi_m; Temperature = eps_n.
 *      - Column-normalized softmax (sum_m a_{n->m} = 1) guarantees exact mass conservation.
 *        At eps = Infinity (with legacy options), reduces bit-identically to v0.1.0 K-Fan.
 *      - Multi-head split: Glottal Head G (d_n) + Open-Glottis Head O (1 - d_n) feed the
 *        Oral Reservoir Qo (pressure Po = Qo/Co, Bernoulli outflow Uc, nasal flow Un).
 *        Plosive bursts, Reynolds sibilant turbulence, and b/d/g voice-bar decay emerge
 *        naturally from Qo back-pressure without pasted noise envelopes.
 *   3. Tsukinami Consonant Carving (poidowl/tsukinami "子音削り" & Kotoba Rules):
 *      - 6 of 10 consonant rows (n, m, y, r, w, and voiced stops g, d, b) inject ZERO auxiliary
 *        turbulence noise—carved purely by CDUR/VDUR timing, 25ms /r/ tap dip (-4 dB),
 *        2-branch front/back velar locus (ki/ke vs ka/ku/ko), and voiceless fric_hold.
 *      - Sibilants, voiceless stops, and /h, hi, fu/ carve the SAME single white-noise stream
 *        via time-domain difference chisels driven strictly by aerodynamic reservoir flow Uc.
 *
 * Zero external dependencies. Runs identically in Node.js, Deno, Bun, and Web Browsers.
 * License: MIT
 */

export const SR = 44100;
export const WG_SR = SR * 2;
const CTRL_STEP = 32; // 0.72 ms control frame with per-tick linear interpolation

export const PRESETS = {
  showa0: {
    label: "Showa Girl Sanshin (v0.2 三神合体・昭和ガール本命)",
    baseF0: 238,
    kFan: 10,
    eps: 0.095,
    tate: 0.78,
    tateRoof: 0.95,
    hikkoshiMode: "naname",
    aero: true,
    carve: true,
    baseDepth: 0.932,
    uSpan: 0.44,
    gSpan: 0.135,
    fcGlot: 2450,
    glotStages: 3,
    radScale: 4100,
    cFir: 0.018,
    wgLoss: 0.9994,
    pReflCoef: 0.990,
    baseNasal: 0.0080,
    bodyGain: 0.56,
    wallGain: 0.085,
    fleshAmt: 0.115,
    viscAlpha: 0.94,
    wow: 0.22,
    moraDur: 0.150,
    endSigh: 0.42,
  },
  fullrange: {
    label: "Fullrange Human (v0.2 三神合体・生身フルレンジ)",
    baseF0: 242,
    kFan: 10,
    eps: 0.055,
    tate: 0.68,
    tateRoof: 1.00,
    hikkoshiMode: "naname",
    aero: true,
    carve: true,
    baseDepth: 0.938,
    uSpan: 0.45,
    gSpan: 0.125,
    fcGlot: 3100,
    glotStages: 3,
    radScale: 3650,
    cFir: 0.023,
    wgLoss: 0.9991,
    pReflCoef: 0.988,
    baseNasal: 0.0038,
    bodyGain: 0.82,
    wallGain: 0.108,
    fleshAmt: 0.115,
    viscAlpha: 0.96,
    wow: 0.15,
    moraDur: 0.138,
    endSigh: 0.26,
  },
  openreel: {
    label: "80s Studio Open-Reel (v0.2 三神合体・アナログクリア)",
    baseF0: 250,
    kFan: 10,
    eps: 0.045,
    tate: 0.75,
    tateRoof: 0.95,
    hikkoshiMode: "naname",
    aero: true,
    carve: true,
    baseDepth: 0.944,
    uSpan: 0.46,
    gSpan: 0.118,
    fcGlot: 2880,
    glotStages: 3,
    radScale: 3900,
    cFir: 0.021,
    wgLoss: 0.9992,
    pReflCoef: 0.989,
    baseNasal: 0.0055,
    bodyGain: 0.66,
    wallGain: 0.090,
    fleshAmt: 0.112,
    viscAlpha: 0.96,
    wow: 0.13,
    moraDur: 0.136,
    endSigh: 0.24,
  },
  futon: {
    label: "Midnight Futon ASMR (v0.2 三神合体・深夜の布団配信)",
    baseF0: 232,
    kFan: 6,
    eps: 0.42,
    tate: 0.45,
    tateRoof: 1.15,
    hikkoshiMode: "naname",
    aero: true,
    carve: true,
    baseDepth: 0.860,
    uSpan: 0.34,
    gSpan: 0.260,
    fcGlot: 1180,
    glotStages: 4,
    radScale: 3600,
    cFir: 0.030,
    wgLoss: 0.9992,
    pReflCoef: 0.990,
    baseNasal: 0.016,
    bodyGain: 1.32,
    wallGain: 0.112,
    fleshAmt: 0.120,
    viscAlpha: 0.85,
    wow: 0.24,
    moraDur: 0.156,
    endSigh: 0.60,
  },
  legacy_v01: {
    label: "Legacy v0.1.0 Exact (後方互換・ヨコK-Fan原器)",
    baseF0: 242,
    kFan: 10,
    eps: Infinity,
    tate: 0.0,
    hikkoshiMode: "yoko",
    aero: false,
    carve: false,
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

export function critDamp(arr, tauSec, sr = SR) {
  const out = new Float64Array(arr.length);
  if (arr.length === 0) return out;
  const w = 1.0 / Math.max(1e-4, tauSec * sr);
  let y = arr[0], dy = 0.0;
  for (let i = 0; i < arr.length; i++) {
    dy += w * w * (arr[i] - y) - 2.0 * w * dy;
    y += dy;
    out[i] = y;
  }
  return out;
}

/**
 * Column-normalized Transposed Attention kernel over K sparse open-phase slots.
 *
 *   Query  q_k  = landing phase of candidate slot k, in units of the bell width gSpan:
 *                 p_k = sqrt(g_k) * (0.86 + 0.14 g_k)   (same map the engine uses for `bellU`)
 *                 -> actual landing phase  phi_k = uPart + gSpan * p_k
 *   Key    kappa = phase where this parcel wants to exit (same units):
 *                 -> actual desired phase  kappa_n = uPart + gSpan * kappa
 *   Score  s_k  = -(p_k - kappa)^2 / eps        (negative squared phase distance = hikkoshi cost)
 *   Weight a_k  = softmax_k(s_k)                (normalized over destinations => mass conserving)
 *
 * Small eps concentrates each parcel near its desired phase (sharper glottal pulse, brighter);
 * large eps spreads it uniformly. Guarantees |sum_k a_k - 1| < 1e-15.
 * At eps === Infinity, outWeights[k] = 1/K (exact v0.1.0 K-Fan, bit-identical).
 */
export function attnTransport(K, gBase, eps, outWeights, outGammas, kappa = 0.5) {
  const invK = 1.0 / K;
  if (!Number.isFinite(eps)) {
    for (let k = 0; k < K; k++) {
      outGammas[k] = K === 1 ? gBase : (k + gBase) * invK;
      outWeights[k] = invK;
    }
    return 0.0;
  }
  const invEps = 1.0 / (eps > 1e-5 ? eps : 1e-5);
  // Pass 1: scores (store in outWeights) and running max for a numerically stable softmax
  let sMax = -Infinity;
  for (let k = 0; k < K; k++) {
    const g = K === 1 ? gBase : (k + gBase) * invK;
    outGammas[k] = g;
    const q = Math.sqrt(g) * (0.86 + 0.14 * g); // Query: slot landing phase (bell units)
    const d = q - kappa;                         // phase distance to Key
    const s = -d * d * invEps;
    outWeights[k] = s;
    if (s > sMax) sMax = s;
  }
  // Pass 2: exp + normalize over destinations (column normalization)
  let z = 0.0;
  for (let k = 0; k < K; k++) {
    const w = Math.exp(outWeights[k] - sMax);
    outWeights[k] = w;
    z += w;
  }
  const invZ = 1.0 / z;
  let sumW = 0.0;
  for (let k = 0; k < K; k++) {
    outWeights[k] *= invZ;
    sumW += outWeights[k];
  }
  return Math.abs(sumW - 1.0);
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
// 1. Japanese Kana Normalization & Tsukinami Phonological Mora Parser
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

// Tsukinami lexical exceptions for phrase-final particle は -> わ
const HA_LEXICAL_END = new Set(["はは", "ちちはは", "このは", "そのは", "あのは", "どのは", "いろは", "あろは", "やまは", "なは"]);
const HA_LAUGH_RE = /^(?:[あわうがえお]|きゃ|ぎゃ|にゃ)?は{2,}$/;

// Tsukinami consonant inherent durations (ms) & vowel durations (ms)
const TSUKINAMI_CDUR = {
  "": 0, k: 62, g: 45, s: 88, z: 62, sh: 88, j: 62, t: 54, d: 38,
  ch: 74, ts: 74, n: 46, h: 60, f: 62, m: 46, y: 50, r: 24, w: 48, b: 38, p: 62,
};
const TSUKINAMI_VDUR = { a: 92, e: 90, i: 82, o: 92, u: 84 };

const VOICELESS_SET = new Set(["k", "s", "sh", "t", "ch", "ts", "h", "f", "p", "Q"]);
const VOICELESS_LEGACY = new Set(["k", "s", "sh", "t", "ch", "ts", "h", "f", "p"]);

// Aero-mode fricative channel closure. A sibilant channel is roughly an order of magnitude narrower than
// a close vowel; at 0.935-0.945 (v0.2.0) it was only ~2x narrower than /i/, so Po never built up and the
// jet stayed slow. Voiced fricatives stay a little wider (voicing needs a transglottal pressure drop).
const FRIC_SEAL = 0.985;
const FRIC_SEAL_VOICED = 0.975;

export function normalizeKana(input) {
  if (typeof input !== "string") return "";
  // Preserve full-width ！ and ？ across NFKC so punctuation style stays intact
  const fwMarks = [];
  let pre = input.replace(/[！？]/g, (m) => {
    fwMarks.push(m);
    return `\uE000${fwMarks.length - 1}\uE001`;
  });
  let s = pre.normalize("NFKC");
  s = s.replace(/\uE000(\d+)\uE001/g, (_, idx) => fwMarks[Number(idx)]);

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

  // Particle "は" / "へ" right before punctuation or end of phrase (with Tsukinami lexical exceptions)
  out = out.replace(/([ぁ-んー]+)は(?=[、。！？!?.,\s]|$)/g, (full, stem) => {
    const word = stem + "は";
    if (stem.endsWith("っ") || HA_LEXICAL_END.has(word) || HA_LAUGH_RE.test(word)) return full;
    return stem + "わ";
  });
  out = out.replace(/([ぁ-んー]+)へ(?=[、。！？!?.,\s]|$)/g, "$1え");
  return out.trim();
}

export function parseKanaToMoras(rawText, baseMoraDur = 0.138, options = {}) {
  const useCarve = options.carve !== false;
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
      // Tsukinami natural long-vowel assimilation: おう -> おー (except lexical roots), えい -> えー
      if (useCarve && c === "" && v === "u" && lastV === "o" && moras.length > 0 && moras[moras.length - 1].v === "o") {
        moras.push({ c: "", v: "o", pal: false, dur: baseMoraDur * 0.90, long: true });
      } else if (useCarve && c === "" && v === "i" && lastV === "e" && moras.length > 0 && moras[moras.length - 1].v === "e") {
        moras.push({ c: "", v: "e", pal: false, dur: baseMoraDur * 0.90, long: true });
      } else {
        moras.push({ c, v, pal: false, dur: baseMoraDur });
        lastV = v;
      }
    }
  }

  while (moras.length > 0 && moras[moras.length - 1].v === "pau") {
    const popped = moras.pop();
    if (popped.qMark && moras.length > 0) moras[moras.length - 1].qRise = true;
  }

  const vlSet = useCarve ? VOICELESS_SET : VOICELESS_LEGACY;
  const rateScale = baseMoraDur / 0.138;

  for (let idx = 0; idx < moras.length; idx++) {
    const m = moras[idx];
    const nxt = idx + 1 < moras.length ? moras[idx + 1] : null;

    if (m.c === "N" || m.c === "Q") {
      const nc = nxt ? nxt.c : "";
      const nv = nxt ? nxt.v : "a";
      const npal = nxt ? Boolean(nxt.pal) : false;
      if (nc === "p" || nc === "b" || nc === "m" || nc === "f") {
        m.place = "lip";
      } else if (nc === "k" || nc === "g") {
        m.place = useCarve && (nv === "i" || nv === "e" || npal) ? "velF" : "vel";
      } else if (useCarve && (nc === "sh" || nc === "ch" || nc === "j")) {
        m.place = "pal";
      } else {
        m.place = "tip";
      }
      m.nPlace = m.c === "N" ? (nc === "" || nc === "k" || nc === "g" || nc === "h" || nc === "y" || nc === "w" ? "vel" : (m.place === "pal" ? "tip" : m.place)) : m.place;
    }

    // Apply Tsukinami consonant-class duration shares when carve=true
    if (useCarve && m.v !== "pau" && m.c !== "Q" && m.c !== "N" && !m.long) {
      const cd = (TSUKINAMI_CDUR[m.c] ?? 0) * 0.001 * rateScale;
      const vd = (TSUKINAMI_VDUR[m.v] ?? 90) * 0.001 * rateScale;
      m.cDur = cd;
      m.dur = m.c === "" ? baseMoraDur * 0.92 : Math.max(baseMoraDur * 0.78, cd + vd);
    }

    const isPhraseEnd = !nxt || nxt.v === "pau";
    if (isPhraseEnd && m.v !== "pau") {
      m.phraseEnd = true;
      m.dur *= 1.16;
      if (m.c === "s" && m.v === "u" && idx >= 1 && (moras[idx - 1].c === "d" || moras[idx - 1].c === "m")) {
        m.softDevoice = true;
      }
    } else if (
      (m.v === "i" || m.v === "u") &&
      vlSet.has(m.c) &&
      nxt &&
      vlSet.has(nxt.c) &&
      !(idx > 0 && moras[idx - 1].devoiced)
    ) {
      m.devoiced = true;
      if (useCarve) m.dur = Math.min(m.dur, baseMoraDur * 0.82);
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
const G_VELF_WIN = new Float64Array(M); // Tsukinami front-velar locus (ki, ke, kya)
const G_PAL_WIN = new Float64Array(M);
const G_TIP_WIN = new Float64Array(M);
const G_LIP_WIN = new Float64Array(M);
for (let j = 0; j < M; j++) {
  G_VEL_WIN[j] = Math.exp(-Math.pow((j - 22.5) / 2.1, 2));
  G_VELF_WIN[j] = Math.exp(-Math.pow((j - 26.2) / 2.0, 2));
  G_PAL_WIN[j] = Math.exp(-Math.pow((j - 29.5) / 2.3, 2));
  G_TIP_WIN[j] = Math.exp(-Math.pow((j - 35.0) / 1.4, 2));
  G_LIP_WIN[j] = j >= 36 ? Math.pow((j - 35) / 4.0, 0.75) : 0.0;
}

// =========================================================================
// 3. Fujisaki F0 & Tsukinami-Carved 5-Organ Score Builder
// =========================================================================
function buildScoreFromMoras(moras, cfg, scoreShift) {
  const csr = SR >> scoreShift;
  const useCarve = cfg.carve !== false;
  const useAero = cfg.aero !== false;

  const pre = 0.14, post = 0.22;
  let tCur = pre;
  const timed = moras.map((m) => {
    const t0 = tCur;
    tCur += m.dur;
    return { ...m, t0, t1: tCur };
  });
  const NFull = Math.floor((tCur + post) * SR);
  const N = scoreShift === 0 ? NFull : (NFull >> scoreShift) + 2;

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

  const phRaw = new Float64Array(N);
  const acBox = new Float64Array(N);
  phrases.forEach((ph, pIdx) => {
    const pStart = Math.max(0, ph[0].t0 - 0.04);
    const pEnd = pIdx + 1 < phrases.length ? phrases[pIdx + 1][0].t0 - 0.04 : NFull / SR;
    const i0 = Math.floor(pStart * csr), i1 = Math.min(N, Math.floor(pEnd * csr));
    const ampP = pIdx === 0 ? 0.10 : 0.085;
    for (let i = i0; i < i1; i++) {
      const dt = (i - i0) / csr;
      phRaw[i] += ampP * (2.8 * dt * Math.exp(1.0 - 2.8 * dt));
    }
    if (ph.length >= 2) {
      const acStart = ph[1].t0;
      const acEndIdx = ph.length >= 4 ? Math.min(ph.length - 2, 3) : ph.length - 1;
      const acEnd = ph[acEndIdx].t1;
      for (let i = Math.floor(acStart * csr); i < Math.min(N, Math.floor(acEnd * csr)); i++) acBox[i] += 0.11;
    } else if (ph.length === 1) {
      for (let i = Math.floor(ph[0].t0 * csr); i < Math.min(N, Math.floor(ph[0].t1 * csr)); i++) acBox[i] += 0.08;
    }
    const lastM = ph[ph.length - 1];
    if (lastM.qRise) {
      const qi0 = Math.floor((lastM.t0 + 0.35 * lastM.dur) * csr);
      const qi1 = Math.min(N, Math.floor(lastM.t1 * csr));
      for (let i = qi0; i < qi1; i++) acBox[i] += 0.20 * ((i - qi0) / Math.max(1, qi1 - qi0));
    }
  });

  const phCurve = critDamp(phRaw, 0.030, csr);
  const acCurve = critDamp(acBox, 0.034, csr);
  const f0 = new Float64Array(N);
  for (let i = 0; i < N; i++) f0[i] = cfg.baseF0 * Math.exp(phCurve[i] + acCurve[i]);
  if (Array.isArray(cfg.notes) && cfg.notes.length > 0) {
    timed.forEach((m) => { m.devoiced = false; m.softDevoice = false; });
    const logF0Raw = new Float64Array(N);
    const vibGateRaw = new Float64Array(N);
    let nIdx = 0;
    let curHz = Number.isFinite(cfg.notes[0]) && cfg.notes[0] > 0 ? cfg.notes[0] : cfg.baseF0;
    logF0Raw.fill(Math.log(curHz));
    for (let k = 0; k < timed.length; k++) {
      const m = timed[k];
      const i0 = Math.floor(m.t0 * csr), i1 = Math.min(N, Math.floor(m.t1 * csr));
      if (m.v === "pau") {
        for (let i = i0; i < i1; i++) logF0Raw[i] = Math.log(curHz);
        continue;
      }
      const nv = cfg.notes[Math.min(nIdx, cfg.notes.length - 1)];
      if (Number.isFinite(nv) && nv > 0) curHz = nv;
      nIdx++;
      const lnHz = Math.log(curHz);
      for (let i = i0; i < i1; i++) {
        logF0Raw[i] = lnHz;
        if (m.long || m.dur > 0.30) {
          const u = (i - i0) / Math.max(1, i1 - i0);
          vibGateRaw[i] = m.long ? Math.min(1.0, 0.35 + 0.85 * u) : (u > 0.35 ? (u - 0.35) / 0.65 : 0.0);
        }
      }
    }
    const logF0Sm = critDamp(logF0Raw, cfg.portamento ?? 0.036, csr);
    const vibGate = critDamp(vibGateRaw, 0.045, csr);

    // Zero-oscillator vibrato carved purely from white noise (comb + 2-pass box filter, zero Math.sin!)
    const vibCents = cfg.vibCents ?? 26;
    if (vibCents > 0) {
      const vibHz = cfg.vibHz ?? 5.1;
      const halfPer = Math.max(3, Math.round(csr / (vibHz * 2.0)));
      const vNoise = makeWhiteNoise(N + halfPer * 24, (cfg.seed ?? 2024) + 77);
      for (let i = halfPer; i < vNoise.length; i++) vNoise[i] -= 0.91 * vNoise[i - halfPer];
      const wBox = Math.max(2, halfPer >> 1);
      let tmpV = vNoise;
      for (let p = 0; p < 2; p++) {
        const nxtV = new Float64Array(tmpV.length);
        let acc = 0.0;
        for (let i = 0; i < tmpV.length; i++) {
          acc += tmpV[i];
          if (i >= wBox) acc -= tmpV[i - wBox];
          nxtV[i] = acc / Math.min(i + 1, wBox);
        }
        tmpV = nxtV;
      }
      const vibSlice = tmpV.subarray(halfPer * 20, halfPer * 20 + N);
      let vRms = 0.0;
      for (let i = 0; i < N; i++) vRms += vibSlice[i] * vibSlice[i];
      vRms = Math.sqrt(vRms / Math.max(1, N)) || 1.0;
      const vibSemi = vibCents / 100.0;
      for (let i = 0; i < N; i++) {
        const vibSt = (vibSlice[i] / (vRms * 1.414)) * vibSemi * vibGate[i];
        f0[i] = Math.exp(logF0Sm[i]) * Math.pow(2.0, vibSt / 12.0);
      }
    } else {
      for (let i = 0; i < N; i++) f0[i] = Math.exp(logF0Sm[i]);
    }
  }

  const wVRaw = { a: new Float64Array(N), i: new Float64Array(N), u: new Float64Array(N), e: new Float64Array(N), o: new Float64Array(N) };
  const firstVowel = phrases.length > 0 ? phrases[0][0].v : "a";
  wVRaw[firstVowel].fill(1.0);

  const tipRaw = new Float64Array(N), palRaw = new Float64Array(N);
  const velRaw = new Float64Array(N), velFRaw = new Float64Array(N), lipRaw = new Float64Array(N);
  const nasRaw = new Float64Array(N).fill(cfg.baseNasal);
  const phrRaw = new Float64Array(N), voRaw = new Float64Array(N), sighRaw = new Float64Array(N);
  const fricAmp = new Float64Array(N), fricPos = new Int32Array(N).fill(36);
  const chiselD = new Int32Array(N).fill(10); // Tsukinami fwd(x, D) chisel delay at 88.2 kHz
  const envGainRaw = new Float64Array(N).fill(1.0); // Tsukinami rdl / tail dips
  const stopMuteRaw = new Float64Array(N);

  const lungScale = cfg.lungScale ?? 1.0;

  // Lung pre-charge 35ms before phrase onset (now truly effective in v0.2 because lung flow ignores v=0!)
  for (const ph of phrases) {
    const lead0 = Math.max(0, Math.floor((ph[0].t0 - 0.035) * csr));
    const lead1 = Math.floor(ph[0].t0 * csr);
    for (let i = lead0; i < lead1; i++) phrRaw[i] = 0.85 * lungScale;
  }

  const pre160 = scoreShift === 0 ? 160 : Math.max(1, 160 >> scoreShift);
  const pre140 = scoreShift === 0 ? 140 : Math.max(1, 140 >> scoreShift);
  const pre120 = scoreShift === 0 ? 120 : Math.max(1, 120 >> scoreShift);

  let curV = firstVowel;
  timed.forEach((m) => {
    const i0 = Math.floor(m.t0 * csr), i1 = Math.min(N, Math.floor(m.t1 * csr));
    const len = Math.max(1, i1 - i0);
    if (m.v === "pau") {
      for (let i = i0; i < i1; i++) {
        for (const v of ["a", "i", "u", "e", "o"]) wVRaw[v][i] = v === curV ? 1.0 : 0.0;
      }
      return;
    }

    curV = m.v;
    const c = m.c;
    const isFrontV = curV === "i" || curV === "e" || Boolean(m.pal);
    // Tsukinami fric_hold: during voiceless consonants, hold vowel cavity steady before voicing starts (no "swa" glide!)
    const cEndSample = useCarve && m.cDur ? Math.min(i1 - 1, i0 + Math.floor(m.cDur * csr)) : i0;

    for (let i = i0; i < i1; i++) {
      const u = (i - i0) / len;
      const uVoiced = useCarve && i < cEndSample ? 0.0 : (i - cEndSample) / Math.max(1, i1 - cEndSample);
      const palGlide = m.pal && uVoiced < 0.36 ? (1.0 - uVoiced / 0.36) * 0.78 : 0.0;
      for (const v of ["a", "i", "u", "e", "o"]) {
        wVRaw[v][i] = v === curV ? (1.0 - palGlide) : (v === "i" ? palGlide : 0.0);
      }
      phrRaw[i] = (1.02 - 0.06 * u * u) * lungScale;
      voRaw[i] = m.devoiced ? 0.0 : 1.0;
      if (m.devoiced) {
        sighRaw[i] = 0.75;
        if (!useAero) fricAmp[i] = Math.max(fricAmp[i], 0.30);
      } else if (m.softDevoice && u > 0.52) {
        voRaw[i] = Math.max(0.0, 1.0 - (u - 0.52) / 0.30);
        sighRaw[i] = 0.55 * ((u - 0.52) / 0.48);
      } else if (m.phraseEnd && u > 0.50) {
        sighRaw[i] = cfg.endSigh * Math.pow((u - 0.50) / 0.50, 1.2);
        if (u > 0.84) phrRaw[i] *= 1.0 - (u - 0.84) / 0.16;
      }
    }

    if (c === "Q") {
      for (let i = i0; i < i1; i++) {
        voRaw[i] = 0.0;
        // In v0.2 aero mode, subglottal pressure pushes air into closed Oral Reservoir Qo so Po builds up naturally (T4)!
        phrRaw[i] = useAero ? 0.78 * lungScale : 0.06;
        stopMuteRaw[i] = 1.0;
        if (useCarve) {
          if (m.place === "lip") lipRaw[i] = 0.999;
          else if (m.place === "velF") velFRaw[i] = 0.999;
          else if (m.place === "vel") velRaw[i] = 0.999;
          else if (m.place === "pal") palRaw[i] = 0.965;
          else tipRaw[i] = 0.999;
        } else {
          tipRaw[i] = 0.999;
        }
      }
    } else if (c === "N") {
      for (let i = i0; i < i1; i++) {
        if (m.nPlace === "lip") lipRaw[i] = 0.996;
        else if (m.nPlace === "tip") tipRaw[i] = 0.996;
        else velRaw[i] = 0.94;
        nasRaw[i] = 1.75;
        if (useCarve) envGainRaw[i] = 0.86;
      }
    } else if (c === "s" || c === "sh") {
      const ce = useCarve && m.cDur ? cEndSample : Math.min(i1, i0 + Math.floor(0.056 * csr));
      for (let i = i0; i < ce; i++) {
        voRaw[i] = 0.0;
        if (!useAero) fricAmp[i] = 0.92;
        if (c === "sh") {
          palRaw[i] = useAero ? FRIC_SEAL : 0.88;
          fricPos[i] = 32;
          chiselD[i] = 12; // ~3675 Hz palatal chisel
        } else {
          tipRaw[i] = useAero ? FRIC_SEAL : 0.90;
          fricPos[i] = 36;
          chiselD[i] = 7;  // ~6300 Hz alveolar dental obstacle chisel
        }
      }
    } else if (c === "z" || c === "j") {
      const ce = useCarve && m.cDur ? cEndSample : Math.min(i1, i0 + Math.floor(0.045 * csr));
      for (let i = i0; i < ce; i++) {
        if (!useAero) { fricAmp[i] = 0.58; phrRaw[i] *= 0.85; }
        if (c === "j") {
          palRaw[i] = useAero ? FRIC_SEAL_VOICED : 0.93; fricPos[i] = 32; chiselD[i] = 12;
        } else {
          tipRaw[i] = useAero ? FRIC_SEAL_VOICED : 0.935; fricPos[i] = 36; chiselD[i] = 7;
        }
      }
    } else if (c === "ch" || c === "ts") {
      const totC = useCarve && m.cDur ? (cEndSample - i0) : Math.floor(0.066 * csr);
      const he = Math.min(i1, i0 + Math.floor(totC * 0.48));
      const fe = Math.min(i1, i0 + totC);
      for (let i = i0; i < he; i++) {
        voRaw[i] = 0.0; tipRaw[i] = 0.999; stopMuteRaw[i] = 1.0;
        phrRaw[i] = useAero ? 0.88 * lungScale : 0.25;
      }
      for (let i = he; i < fe; i++) {
        voRaw[i] = 0.0;
        if (!useAero) fricAmp[i] = 0.98;
        if (c === "ch") {
          palRaw[i] = useAero ? FRIC_SEAL : 0.89; fricPos[i] = 32; chiselD[i] = 12;
        } else {
          tipRaw[i] = useAero ? FRIC_SEAL : 0.89; fricPos[i] = 36; chiselD[i] = 7;
        }
      }
    } else if (c === "k" || c === "t" || c === "p") {
      const ce = useCarve && m.cDur ? Math.max(i0 + 2, cEndSample - Math.max(1, Math.floor(0.012 * csr))) : Math.min(i1, i0 + Math.floor(0.038 * csr));
      const be = Math.min(i1, ce + Math.floor((useCarve ? 0.012 : 0.015) * csr));
      for (let i = Math.max(0, i0 - pre160); i < ce; i++) {
        voRaw[i] = 0.0;
        phrRaw[i] = useAero ? 0.86 * lungScale : 0.35;
        stopMuteRaw[i] = 1.0;
        if (c === "k") {
          if (useCarve && isFrontV) velFRaw[i] = 0.999; else velRaw[i] = 0.999;
        } else if (c === "t") tipRaw[i] = 0.999;
        else lipRaw[i] = 0.999;
      }
      for (let i = ce; i < be; i++) {
        voRaw[i] = 0.0;
        if (!useAero) fricAmp[i] = 0.82;
        if (c === "k") {
          fricPos[i] = useCarve && isFrontV ? 27 : 24;
          chiselD[i] = useCarve && isFrontV ? 14 : 23; // Tsukinami: ki/ke 3000Hz vs ka/ku/ko 1900Hz!
        } else if (c === "t") {
          fricPos[i] = 35; chiselD[i] = 10; // Tsukinami: ta/te/to 4500Hz!
        } else {
          fricPos[i] = 38; chiselD[i] = 36; // Tsukinami: pa/pi/pu/pe/po 1200Hz!
        }
      }
    } else if (c === "g" || c === "d" || c === "b") {
      // Tsukinami Rule: Voiced stops use ZERO pasted noise! Reservoir Po decays voice bar naturally (T7) & releases cleanly!
      const ce = useCarve && m.cDur ? cEndSample : Math.min(i1, i0 + Math.floor(0.035 * csr));
      const be = Math.min(i1, ce + Math.floor(0.011 * csr));
      for (let i = Math.max(0, i0 - pre140); i < ce; i++) {
        phrRaw[i] = useAero ? 0.82 * lungScale : Math.max(phrRaw[i] * 0.72, 0.62);
        stopMuteRaw[i] = useAero ? 0.985 : 0.94;
        if (c === "g") {
          if (useCarve && isFrontV) velFRaw[i] = 0.999; else velRaw[i] = 0.999;
        } else if (c === "d") tipRaw[i] = 0.999;
        else lipRaw[i] = 0.999;
      }
      for (let i = ce; i < be; i++) {
        if (!useAero && !useCarve) fricAmp[i] = 0.56;
        fricPos[i] = c === "g" ? (useCarve && isFrontV ? 27 : 24) : (c === "d" ? 35 : 38);
        chiselD[i] = c === "g" ? (isFrontV ? 14 : 23) : (c === "d" ? 10 : 36);
      }
    } else if (c === "h" || c === "f") {
      const ce = useCarve && m.cDur ? cEndSample : Math.min(i1, i0 + Math.floor(0.048 * csr));
      for (let i = i0; i < ce; i++) {
        voRaw[i] = useCarve ? 0.10 : 0.12; sighRaw[i] = useCarve ? 0.90 : 0.88;
        if (c === "f") {
          lipRaw[i] = useAero ? 0.88 : 0.80;
          if (!useAero) fricAmp[i] = 0.52;
          fricPos[i] = 38; chiselD[i] = 25; // Tsukinami: fu = 1750 Hz bilabial breath!
        } else if (useCarve && (curV === "i" || m.pal)) {
          palRaw[i] = 0.88;
          if (!useAero) fricAmp[i] = 0.50;
          fricPos[i] = 30; chiselD[i] = 13; // Tsukinami: hi/hya = 3400 Hz palatal breath!
        } else {
          // Tsukinami: ha/he/ho = pre-exhale breath right through the upcoming vowel's F2 cavity!
          if (!useAero) fricAmp[i] = 0.28;
          fricPos[i] = 18;
          chiselD[i] = curV === "e" ? 19 : (curV === "a" ? 30 : 38);
        }
      }
    } else if (c === "m" || c === "n") {
      // Tsukinami Rule: Zero noise (bpc=0)! Pure nasal murmur + F2 locus release
      const ce = useCarve && m.cDur ? cEndSample : Math.min(i1, i0 + Math.floor(0.048 * csr));
      for (let i = Math.max(0, i0 - pre120); i < ce; i++) {
        if (c === "m") lipRaw[i] = 0.996;
        else {
          tipRaw[i] = 0.996;
          if (useCarve && (curV === "i" || m.pal)) palRaw[i] = 0.55; // Tsukinami ni = 2200Hz palatalized locus!
        }
        nasRaw[i] = 1.75;
        stopMuteRaw[i] = 0.88;
        if (useCarve) envGainRaw[i] = 0.87;
      }
    } else if (c === "r") {
      // Tsukinami Rule: Zero noise (bpc=0)! Shortest 24ms tap + deep -4 dB envelope dip (rdl=-4) so it never blurs into /n/!
      const rs = i0 + Math.floor((useCarve ? 0.004 : 0.006) * csr);
      const re = Math.min(i1, i0 + Math.floor((useCarve ? 0.024 : 0.024) * csr));
      for (let i = rs; i < re; i++) {
        tipRaw[i] = 0.996;
        phrRaw[i] *= 0.76;
        stopMuteRaw[i] = useCarve ? 0.76 : 0.72;
        if (useCarve) envGainRaw[i] = 0.63; // -4.0 dB Tsukinami rdl dip!
      }
      if (!useCarve && !useAero) {
        const be = Math.min(i1, re + Math.floor(0.006 * csr));
        for (let i = re; i < be; i++) { fricAmp[i] = 0.22; fricPos[i] = 35; }
      }
    } else if (c === "y") {
      const ce = useCarve && m.cDur ? cEndSample : Math.min(i1, i0 + Math.floor(0.042 * csr));
      for (let i = i0; i < ce; i++) {
        wVRaw.i[i] = useCarve ? 0.88 : 0.86; wVRaw[curV][i] = useCarve ? 0.12 : 0.14;
        if (useCarve) envGainRaw[i] = 0.90;
      }
    } else if (c === "w") {
      const ce = useCarve && m.cDur ? cEndSample : Math.min(i1, i0 + Math.floor(0.042 * csr));
      for (let i = i0; i < ce; i++) {
        wVRaw.u[i] = useCarve ? 0.88 : 0.86; wVRaw[curV][i] = useCarve ? 0.12 : 0.14; lipRaw[i] = useCarve ? 0.62 : 0.58;
        if (useCarve) envGainRaw[i] = 0.90;
      }
    }
  });

  // Glottal abduction (open glottis) = 1 - voicing, but ONLY inside spoken moras.
  // Pauses and the 35 ms lung pre-charge lead stay adducted so aspiration never leaks a breath there.
  const abdRaw = new Float64Array(N);
  for (const m of timed) {
    if (m.v === "pau") continue;
    const a0 = Math.max(0, Math.floor(m.t0 * csr) - pre160), a1 = Math.min(N, Math.floor(m.t1 * csr));
    for (let i = a0; i < a1; i++) abdRaw[i] = 1.0 - Math.min(1.0, Math.max(0.0, voRaw[i]));
  }
  for (const ph of phrases) { // re-close the lead region before each phrase onset
    const l0 = Math.max(0, Math.floor((ph[0].t0 - 0.035) * csr)), l1 = Math.min(N, Math.floor(ph[0].t0 * csr));
    for (let i = l0; i < l1; i++) abdRaw[i] = 0.0;
  }

  return {
    N: NFull,
    Nc: N,
    abd: critDamp(abdRaw, 0.0042, csr),
    f0,
    wV: {
      a: critDamp(wVRaw.a, 0.0105, csr),
      i: critDamp(wVRaw.i, 0.0095, csr),
      u: critDamp(wVRaw.u, 0.0105, csr),
      e: critDamp(wVRaw.e, 0.0095, csr),
      o: critDamp(wVRaw.o, 0.0110, csr),
    },
    tip: critDamp(tipRaw, 0.0032, csr),
    pal: critDamp(palRaw, 0.0055, csr),
    vel: critDamp(velRaw, 0.0045, csr),
    velF: critDamp(velFRaw, 0.0042, csr),
    lip: critDamp(lipRaw, 0.0040, csr),
    nas: critDamp(nasRaw, 0.0085, csr),
    phr: critDamp(phrRaw, 0.018, csr),
    vo: critDamp(voRaw, 0.0042, csr),
    sigh: critDamp(sighRaw, 0.020, csr),
    fricAmp: critDamp(fricAmp, 0.0030, csr),
    stopMute: critDamp(stopMuteRaw, 0.0028, csr),
    envGain: critDamp(envGainRaw, 0.0045, csr),
    fricPos,
    chiselD,
  };
}

// =========================================================================
// 4. Unified Sanshin-Gattai Causal Synthesis Loop
// =========================================================================
export function synthesize(text, options = {}) {
  const presetKey = options.compat === "v0.1" ? "legacy_v01" : (options.preset && PRESETS[options.preset] ? options.preset : "fullrange");
  const cfg = { ...PRESETS[presetKey], ...options };
  if (options.compat === "v0.1") {
    cfg.eps = Infinity; cfg.tate = 0.0; cfg.hikkoshiMode = "yoko"; cfg.aero = false; cfg.carve = false;
  }
  if (options.pitchScale) cfg.baseF0 *= options.pitchScale;
  const speedScale = options.speed ? Math.max(0.4, Math.min(2.5, options.speed)) : 1.0;
  const moraDur = (cfg.moraDur ?? 0.138) / speedScale;

  const isExactLegacy = !Number.isFinite(cfg.eps) && !(cfg.tate > 0) && cfg.aero === false && cfg.carve === false;
  const scoreShift = isExactLegacy ? 0 : 3; // 8x control-rate acceleration in v0.2, full-rate in v0.1 bit-exact mode

  const moras = parseKanaToMoras(text, moraDur, { carve: cfg.carve !== false });
  if (moras.length === 0) {
    throw new Error("No pronounceable Japanese kana found in input text.");
  }

  if (Array.isArray(cfg.beats) && cfg.beats.length > 0) {
    const beatSec = cfg.beatSec ?? 0.33;
    let bIdx = 0;
    for (const m of moras) {
      if (m.v === "pau") { m.dur = beatSec * 0.85; continue; }
      const bv = cfg.beats[Math.min(bIdx, cfg.beats.length - 1)];
      if (Number.isFinite(bv) && bv > 0) m.dur = bv * beatSec;
      bIdx++;
    }
  }
  const sc = buildScoreFromMoras(moras, cfg, scoreShift);
  const { N, Nc, f0, wV, tip, pal, vel, velF, lip, nas, phr, vo, sigh, fricAmp, stopMute, envGain, fricPos, chiselD, abd } = sc;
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

  const gz0 = makeAllpassWg(480, 0.65), gz1 = makeAllpassWg(1750, 0.65), gz2 = makeAllpassWg(3600, 0.65);
  const g0b0 = gz0.b0, g0b1 = gz0.b1, g0a1 = gz0.a1, g0a2 = gz0.a2;
  const g1b0 = gz1.b0, g1b1 = gz1.b1, g1a1 = gz1.a1, g1a2 = gz1.a2;
  const g2b0 = gz2.b0, g2b1 = gz2.b1, g2a1 = gz2.a1, g2a2 = gz2.a2;
  let g0x1 = 0, g0x2 = 0, g0y1 = 0, g0y2 = 0;
  let g1x1 = 0, g1x2 = 0, g1y1 = 0, g1y2 = 0;
  let g2x1 = 0, g2x2 = 0, g2y1 = 0, g2y2 = 0;

  const tmpA = new Float64Array(M);
  const kCur = new Float64Array(M - 1), kNext = new Float64Array(M - 1), dkRef = new Float64Array(M - 1);
  const INV_TICKS = 1.0 / (CTRL_STEP * 2);
  const fpOut = new Float64Array(10);

  const evalFrame = (fullIdx, kOut) => {
    const idx = scoreShift === 0 ? fullIdx : Math.min(Nc - 1, fullIdx >> scoreShift);
    const wa = wV.a[idx], wi = wV.i[idx], wu = wV.u[idx], we = wV.e[idx], wo = wV.o[idx];
    const invW = 1.0 / Math.max(1e-6, wa + wi + wu + we + wo);
    const vc = Math.min(0.9995, Math.max(0, vel[idx]));
    const vfc = Math.min(0.9995, Math.max(0, velF[idx]));
    const pc = Math.min(0.9995, Math.max(0, pal[idx]));
    const tc = Math.min(0.9995, Math.max(0, tip[idx]));
    const lc = Math.min(0.9995, Math.max(0, lip[idx]));
    const vPos = Math.max(cfg.baseNasal, nas[idx]);

    let minOralA = 99.0;
    for (let j = 0; j < M; j++) {
      const la = (
        wa * LOG_VOWELS.a[j] + wi * LOG_VOWELS.i[j] + wu * LOG_VOWELS.u[j] +
        we * LOG_VOWELS.e[j] + wo * LOG_VOWELS.o[j]
      ) * invW;
      let aj = Math.exp(la);
      if (vc > 0.001) aj *= 1.0 - vc * G_VEL_WIN[j];
      if (vfc > 0.001) aj *= 1.0 - vfc * G_VELF_WIN[j];
      if (pc > 0.001) aj *= 1.0 - pc * G_PAL_WIN[j];
      if (tc > 0.001) aj *= 1.0 - tc * G_TIP_WIN[j];
      if (lc > 0.001) aj *= 1.0 - lc * G_LIP_WIN[j];
      const clamped = aj > 0.002 ? aj : 0.002;
      tmpA[j] = clamped;
      if (j >= 18 && clamped < minOralA) minOralA = clamped;
    }
    const flap = Math.min(0.75, vPos * 0.35);
    tmpA[VEL_J + 1] = Math.max(0.14, tmpA[VEL_J + 1] * (1.0 - flap));
    tmpA[VEL_J + 2] = Math.max(0.18, tmpA[VEL_J + 2] * (1.0 - 0.5 * flap));

    for (let j = 0; j < M - 1; j++) kOut[j] = (tmpA[j] - tmpA[j + 1]) / (tmpA[j] + tmpA[j + 1]);
    const lipA = Math.max(0.004, tmpA[M - 1]);
    const mute = Math.min(0.992, Math.max(0.0, stopMute[idx]));
    const rLip = Math.max(0.38, Math.sqrt(lipA / Math.PI));

    // Aerodynamic minimum oral constriction area Ac (0 during full stop seal, ~0.04..0.18 during sibilants, >0.42 in vowels)
    const acNorm = Math.max(0.0, Math.min(1.0, ((minOralA - 0.002) / 1.4) * (1.0 - mute)));

    fpOut[0] = Math.sqrt(lipA / 3.0) * (1.0 - Math.min(0.96, mute));
    fpOut[1] = Math.exp((-2.0 * Math.PI * Math.min(4600.0, cfg.radScale / rLip)) / WG_SR);
    fpOut[2] = vPos;
    fpOut[3] = Math.min(1.0, vPos / 0.22);
    fpOut[4] = tmpA[PIR_J]; fpOut[5] = tmpA[PIR_J + 1]; fpOut[6] = tmpA[VEL_J]; fpOut[7] = tmpA[VEL_J + 1];
    fpOut[8] = Math.max(vc, vfc, pc, tc, lc, mute);
    fpOut[9] = acNorm;
    return fpOut;
  };

  evalFrame(0, kCur);
  let lipGain = fpOut[0], aRad = fpOut[1], velPos = fpOut[2], velGate = fpOut[3];
  let aPj = fpOut[4], aPj1 = fpOut[5], aVj = fpOut[6], aVj1 = fpOut[7], consDeg = fpOut[8], acArea = fpOut[9];
  let dLip = 0, dRad = 0, dVp = 0, dVg = 0, dAPj = 0, dAPj1 = 0, dAVj = 0, dAVj1 = 0, dCons = 0, dAc = 0;
  let tractVelTarget = 0.0, tractVel = 0.0;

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
  let sibLp = 0.0, sibPrev = 0.0, chiselMa1 = 0.0, chiselMa2 = 0.0;

  const K_FAN = Math.max(1, Math.min(32, cfg.kFan | 0));
  const attnW = new Float64Array(K_FAN);
  const attnG = new Float64Array(K_FAN);
  const epsBase = cfg.eps ?? Infinity;
  const attnKappa = cfg.kappa ?? 0.5; // Key: desired exit phase inside the bell (0 = bell start, 1 = bell end)
  const epsCouple = cfg.epsCouple !== false;
  const useAero = cfg.aero !== false;
  const useCarve = cfg.carve !== false;
  const hMode = cfg.hikkoshiMode || "naname";
  const hStrength = cfg.tate ?? 0.0;
  const hRoofBase = cfg.tateRoof ?? 1.00;

  const cFir = cfg.cFir, omFir = 1.0 - cFir;
  const wgLoss = cfg.wgLoss;
  const pReflCoef = cfg.pReflCoef;
  const fleshAmt = cfg.fleshAmt;
  const viscAlpha = cfg.viscAlpha;

  // Two-Head Aerodynamic Oral Reservoir State (Phase 2 of hikkoshi_attention.md)
  let openPool = 0.0; // Open-Glottis Head O (~0.8 ms exponential kernel)
  const aOpenHead = 1.0 - Math.exp(-1.0 / (0.0008 * WG_SR));
  let Qo = 0.0; // Oral reservoir air mass
  const Co = 2200.0; // Anatomical oral+pharyngeal compliance (~25 ms aerodynamic charge time)
  // Orifice (Bernoulli) discharge: jet velocity vj = sqrt(Po) (area-independent), flow U = area * vj.
  // kOral is chosen so an open vowel settles near the v0.2.0 equilibrium (Po ~ 0.015).
  const kOral = cfg.kOral ?? 8.0;
  const kNasal = cfg.kNasal ?? 6.8;
  const kTurb = cfg.kTurb ?? 2.4;  // turbulence source gain:  p_T = kTurb * sqrt(Ac) * vj^3  (= U^3 / Ac^2.5, Stevens)
  const kAsp = cfg.kAsp ?? 1.6;    // glottal aspiration gain: p_asp = kAsp * abduction * U_open * noise
  const turbKnee = cfg.turbKnee ?? 1.0;  // soft saturation of the turbulence source
  // Active cavity expansion while voicing (Ohala): pharynx/cheeks enlarge during voiced obstruents,
  // so the same air mass Qo gives LOWER Po  =>  weaker /b d g/ bursts than /p t k/.
  // Changes only the charge rate; steady-state vowel Po (inflow = outflow) is unaffected. Mass untouched.
  const kExpand = cfg.kExpand ?? 2.0;
  let coEff = Co;
  // Full-range (0 -> 1 normalized area) opening time of the oral constriction
  const acRiseMax = 1.0 / (Math.max(1e-4, cfg.acOpenSec ?? 0.025) * WG_SR);

  let emEnv = 0.0, carrySm = 0.0;
  let totalIn = 0.0, totalEmerged = 0.0, totalRadiatedDC = 0.0;
  let tateMovedTotal = 0.0, nanameMovedTotal = 0.0, maxColSumErr = 0.0;

  const wantTrace = Boolean(options.trace);
  const traceStep = Math.floor(0.005 * SR); // 5ms trace frames
  const traces = wantTrace ? { Po: [], Uc: [], Ac: [], Turb: [], Asp: [] } : null;
  let turbAcc = 0.0, aspAcc = 0.0, turbCnt = 0; // RMS of the actual turbulence / aspiration drive per trace frame

  for (let i = 0; i < N; i++) {
    if ((i & (CTRL_STEP - 1)) === 0) {
      evalFrame(Math.min(N - 1, i + CTRL_STEP), kNext);
      let tvSum = 0.0;
      for (let j = 0; j < M - 1; j++) {
        const diff = kNext[j] - kCur[j];
        tvSum += diff < 0 ? -diff : diff;
        dkRef[j] = diff * INV_TICKS;
      }
      tractVelTarget = Math.min(1.0, tvSum * 0.28);
      dLip = (fpOut[0] - lipGain) * INV_TICKS;
      dRad = (fpOut[1] - aRad) * INV_TICKS;
      dVp = (fpOut[2] - velPos) * INV_TICKS;
      dVg = (fpOut[3] - velGate) * INV_TICKS;
      dAPj = (fpOut[4] - aPj) * INV_TICKS;
      dAPj1 = (fpOut[5] - aPj1) * INV_TICKS;
      dAVj = (fpOut[6] - aVj) * INV_TICKS;
      dAVj1 = (fpOut[7] - aVj1) * INV_TICKS;
      dCons = (fpOut[8] - consDeg) * INV_TICKS;
      dAc = (fpOut[9] - acArea) * INV_TICKS;
      // Articulators open at a finite speed (closing is limited by collision, not slew):
      // the stored Po escapes through a still-narrow slit for a few ms => a real burst.
      if (dAc > acRiseMax) dAc = acRiseMax;
    }

    let v, phEnv, sg, f0I, fAmpI, eGainI, fSec, cDel, abdI = 0.0;
    if (scoreShift === 0) {
      v = vo[i] < 0 ? 0 : (vo[i] > 1 ? 1 : vo[i]);
      phEnv = phr[i] > 0 ? phr[i] : 0;
      sg = sigh[i] > 0 ? sigh[i] : 0;
      f0I = f0[i];
      fAmpI = fricAmp[i];
      eGainI = 1.0;
      fSec = fricPos[i];
      cDel = chiselD[i];
      if (useAero) abdI = abd[i] > 0 ? abd[i] : 0;
    } else {
      const ci = i >> scoreShift, ci1 = ci + 1 < Nc ? ci + 1 : ci;
      const cfr = (i & 7) * 0.125;
      const vRaw = vo[ci] + (vo[ci1] - vo[ci]) * cfr;
      v = vRaw < 0 ? 0 : (vRaw > 1 ? 1 : vRaw);
      const phRawI = phr[ci] + (phr[ci1] - phr[ci]) * cfr;
      phEnv = phRawI > 0 ? phRawI : 0;
      const sgRawI = sigh[ci] + (sigh[ci1] - sigh[ci]) * cfr;
      sg = sgRawI > 0 ? sgRawI : 0;
      f0I = f0[ci] + (f0[ci1] - f0[ci]) * cfr;
      fAmpI = fricAmp[ci] + (fricAmp[ci1] - fricAmp[ci]) * cfr;
      eGainI = useCarve ? (envGain[ci] + (envGain[ci1] - envGain[ci]) * cfr) : 1.0;
      fSec = fricPos[ci];
      cDel = chiselD[ci];
      if (useAero) { const ab = abd[ci] + (abd[ci1] - abd[ci]) * cfr; abdI = ab > 0 ? ab : 0; }
    }

    const epsNow = Number.isFinite(epsBase) ? epsBase * (1.0 + 2.2 * sg) : Infinity;
    // epsCouple=false: eps acts ONLY through the QK attention kernel (no side-channel breath/depth hacks)
    const epsSide = epsCouple && Number.isFinite(epsNow);
    const tempRelax = epsSide ? (1.0 / (1.0 + 0.75 * epsNow)) : 1.0;
    const depth = Math.max(0, cfg.baseDepth * tempRelax - 0.38 * sg) * Math.sqrt(v);
    const uSpanNow = cfg.uSpan;
    const spanNow = cfg.gSpan;
    const hStrNow = epsSide && !isExactLegacy ? Math.min(0.92, hStrength / (1.0 + 1.5 * epsNow) + 0.22 / (1.0 + 40.0 * epsNow)) : hStrength;

    let sampleAcc = 0.0;
    for (let sub = 0; sub < 2; sub++) {
      for (let j = 0; j < M - 1; j++) kCur[j] += dkRef[j];
      lipGain += dLip; aRad += dRad; velPos += dVp; velGate += dVg;
      aPj += dAPj; aPj1 += dAPj1; aVj += dAVj; aVj1 += dAVj1;
      consDeg += dCons; acArea += dAc;
      tractVel += 0.004 * (tractVelTarget - tractVel);

      const pirDenomInv = 2.0 / (aPj + aPj1 + 0.012);
      const velDenomInv = 2.0 / (aVj + aVj1 + velPos);

      const step = (i << 1) + sub;
      const wn = rawNoise[step];

      w1 += 0.00014 * (wn - w1);
      w2 += 0.00014 * (w1 - w2);
      nSm = 0.975 * nSm + 0.025 * (wn * wn);
      bLp1 = 0.84 * bLp1 + 0.16 * wn;
      bLp2 = 0.84 * bLp2 + 0.16 * bLp1;

      // Oral back-pressure Po = Qo / Co regulates effective transglottal pressure Peff = P_L - Po!
      const Po = Qo / coEff;
      const pEff = useAero ? Math.max(0.0, phEnv - 0.92 * Po) : (phEnv * v);

      // Value v_n: in v0.2 aero mode, lung air does NOT multiply by voicing `v` (§3.3)!
      const airGrain = pEff * (0.82 + 0.46 * nSm);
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
        const f0Eff = f0I * (1.0 + cfg.wow * w2 + 0.0013 * jitState + acousticPull);
        curT0 = Math.max(80.0, Math.min(1800.0, WG_SR / f0Eff));
        invCurT0 = 1.0 / curT0;
        cycleRem += curT0;
      }

      let u = 1.0 - cycleRem * invCurT0;
      if (u < 0.0) u = 0.0; else if (u > 1.0) u = 1.0;
      cycleRem -= 1.0;

      // Two-Head Allocation: Glottal Head G (depth) + Open-Glottis Head O (1 - depth) === 1.0
      const amtOpen = airGrain * (1.0 - depth);
      const amtGlot = airGrain * depth;

      let openFlow = 0.0;
      if (useAero) {
        // Head O: immediate short-kernel open-glottis DC airflow feeding Qo
        openPool += amtOpen;
        openFlow = openPool * aOpenHead;
        openPool -= openFlow;
      } else {
        const pos = pipePtr + curT0, i0 = pos | 0, fr = pos - i0;
        glotPipe[i0 & 4095]       += amtOpen * (1.0 - fr);
        glotPipe[(i0 + 1) & 4095] += amtOpen * fr;
      }

      // Head G: QKV Transposed Attention over K sparse open-phase slots
      const gBase = isExactLegacy ? ((step * 0.618033988749895) % 1.0) : ((step * 0.618033988749895) - Math.floor(step * 0.618033988749895));
      const colErr = attnTransport(K_FAN, gBase, epsNow, attnW, attnG, attnKappa);
      if (colErr > maxColSumErr) maxColSumErr = colErr;

      const uFast = u * (1.42 - 0.42 * u);
      const uPart = 0.05 + uSpanNow * Math.sqrt(u) * (0.87 + 0.13 * uFast);

      for (let m = 0; m < K_FAN; m++) {
        const gm = attnG[m];
        const gmPow = Math.sqrt(gm) * (0.86 + 0.14 * gm);
        const bellU = uPart + spanNow * gmPow;
        const pos = pipePtr + (1.0 + bellU - u) * curT0, i0 = pos | 0, fr = pos - i0;
        const subAmt = amtGlot * attnW[m];
        glotPipe[i0 & 4095]       += subAmt * (1.0 - fr);
        glotPipe[(i0 + 1) & 4095] += subAmt * fr;
      }

      // Emerge from glotPipe + Yoko/Tate/Naname Markov Re-Transport
      let emerged = glotPipe[pipePtr];
      glotPipe[pipePtr] = 0.0;
      emEnv = 0.96 * emEnv + 0.04 * emerged;

      if (hStrNow > 0.0 && emerged > 0.0) {
        const consNow = Math.min(1.0, Math.max(consDeg * 0.9, tractVel, sg * 0.55));
        const sinT = hMode === "naname" ? (1.0 - consNow) : 1.0;
        const cosT = hMode === "naname" ? consNow : 0.0;
        const dynRoof = emEnv * (0.85 + 0.55 * hRoofBase) + 0.08;
        const spike = emerged > dynRoof ? (emerged - dynRoof) * (0.75 * hStrNow) : 0.0;
        const targetCarry = (hMode === "naname" ? (0.12 + 0.40 * sinT) : 0.48) * hStrNow * (0.25 + 0.75 * v);
        carrySm += 0.003 * (targetCarry - carrySm);
        const moveUp = Math.min(emerged * 0.72, spike + (emerged - spike) * carrySm);
        if (moveUp > 0.0) {
          emerged -= moveUp;
          if (hMode === "naname" && cosT > 0.05) {
            const mVert = moveUp * sinT;
            const mDiag = moveUp - mVert;
            const vPos = pipePtr + curT0, vi0 = vPos | 0, vfr = vPos - vi0;
            glotPipe[vi0 & 4095]       += mVert * (1.0 - vfr);
            glotPipe[(vi0 + 1) & 4095] += mVert * vfr;
            const dPos = pipePtr + curT0 * (0.28 + 0.22 * sinT), di0 = dPos | 0, dfr = dPos - di0;
            glotPipe[di0 & 4095]       += mDiag * (1.0 - dfr);
            glotPipe[(di0 + 1) & 4095] += mDiag * dfr;
            tateMovedTotal += mVert;
            nanameMovedTotal += mDiag;
          } else {
            const vPos = pipePtr + curT0, vi0 = vPos | 0, vfr = vPos - vi0;
            glotPipe[vi0 & 4095]       += moveUp * (1.0 - vfr);
            glotPipe[(vi0 + 1) & 4095] += moveUp * vfr;
            tateMovedTotal += moveUp;
          }
        }
      }

      pipePtr = (pipePtr + 1) & 4095;
      totalEmerged += emerged;

      // Aerodynamic Oral Reservoir Qo (§3.4) & Natural Bernoulli/Reynolds Consonants (§3.5 + Tsukinami Chisel)
      let Uc = 0.0, Un = 0.0, aeroTurbDrive = 0.0;
      if (useAero) {
        const glotFlowIn = emerged + openFlow;
        Qo += glotFlowIn;
        coEff = Co * (1.0 + kExpand * v);
        const PoNow = Qo / coEff;
        // Bernoulli: jet velocity depends on pressure only — NOT on constriction area.
        const vj = Math.sqrt(PoNow > 0.0 ? PoNow : 0.0);
        const acClamped = acArea > 0.0 ? acArea : 0.0;
        const anClamped = velGate > 0.15 ? velGate * 0.45 : (velGate * 0.42 * acClamped); // Velopharyngeal seal during oral stops!
        // Orifice discharge: flow = area * velocity (capped so Qo stays non-negative => 100% conserved)
        Uc = Math.min(0.48 * Qo, kOral * acClamped * vj);
        Un = Math.min(0.36 * Qo, kNasal * anClamped * vj);
        Qo -= (Uc + Un);
        totalRadiatedDC += (Uc + Un);

        // Turbulence (Stevens-type dipole source): p_T ∝ U^3 / Ac^2.5 = sqrt(Ac) * vj^3.
        //  - narrow gate: only a real constriction makes a jet (wide vowels stay silent)
        //  - Reynolds gate: Re ∝ vj * sqrt(Ac) (velocity × hydraulic diameter)
        // Plosive bursts emerge on their own: stored Po (high vj) escaping through a still-narrow opening.
        const narrow = 1.0 / (1.0 + Math.exp((acClamped - 0.22) / 0.035));
        if (narrow > 0.01) {
          const sqA = Math.sqrt(acClamped);
          const Re = vj * sqA;
          const reGate = 1.0 / (1.0 + Math.exp(-(Re - 0.08) / 0.025));
          // Tsukinami single-stream time-domain chisel: fwd(wn, D) = wn[step] - wn[step - D] + 2-tap arakezuri!
          const prevIdx = step >= cDel ? step - cDel : 0;
          const carved = wn - rawNoise[prevIdx];
          chiselMa1 = 0.46 * carved + 0.54 * chiselMa1;
          chiselMa2 = 0.46 * chiselMa1 + 0.54 * chiselMa2;
          const rawTurb = kTurb * sqA * vj * vj * vj * narrow * reGate;
          const turbAmp = rawTurb / (1.0 + rawTurb / turbKnee);
          aeroTurbDrive = turbAmp * chiselMa2;
        }
        if (wantTrace) { turbAcc += aeroTurbDrive * aeroTurbDrive; turbCnt++; }
      }

      gSm1 += aGlotSm * (emerged - gSm1);
      gSm2 += aGlotSm * (gSm1 - gSm2);
      gSm3 += aGlotSm * (gSm2 - gSm3);
      gSm4 += aGlotSm * (gSm3 - gSm4);
      const uGlot = nStages === 4 ? gSm4 : (nStages === 2 ? gSm2 : gSm3);

      const whisperScale = epsSide && !isExactLegacy ? (0.4 + Math.min(3.2, epsNow * 4.5)) : 1.0;
      const epsBreath = epsSide && !isExactLegacy ? Math.min(0.65, epsNow * 0.75) : 0.0;
      const whisper = bLp2 * ((0.018 + 0.075 * sg) * whisperScale + epsBreath) * (uGlot + 0.18 * phEnv * (sg + epsBreath) + (useAero ? openFlow * 0.22 * sg : 0.0));
      // Glottal aspiration: turbulence at an abducted glottis, driven by the REAL open-glottis flow.
      // During a stop closure Po ~ P_L so openFlow ~ 0 (silent); right after release Po collapses,
      // openFlow surges and aspiration fills the voiceless gap until voicing resumes (natural VOT).
      const asp = useAero ? kAsp * abdI * openFlow * bLp2 : 0.0;
      if (wantTrace) { aspAcc += asp * asp; }
      let pLoad = L[0] * 0.07;
      if (pLoad > 0.45) pLoad = 0.45; else if (pLoad < -0.45) pLoad = -0.45;
      let srcFlow = (uGlot + whisper + asp) * (1.0 - 0.07 * pLoad);

      bodyLow += bodyAlpha * (srcFlow - bodyLow);
      srcFlow += cfg.bodyGain * v * bodyLow;

      {
        const y0 = g0b0 * srcFlow + g0b1 * g0x1 + g0x2 - g0a1 * g0y1 - g0a2 * g0y2;
        g0x2 = g0x1; g0x1 = srcFlow; g0y2 = g0y1; g0y1 = y0;
        const y1 = g1b0 * y0 + g1b1 * g1x1 + g1x2 - g1a1 * g1y1 - g1a2 * g1y2;
        g1x2 = g1x1; g1x1 = y0; g1y2 = g1y1; g1y1 = y1;
        const y2 = g2b0 * y1 + g2b1 * g2x1 + g2x2 - g2a1 * g2y1 - g2a2 * g2y2;
        g2x2 = g2x1; g2x1 = y1; g2y2 = g2y1; g2y1 = y2;
        srcFlow = y2;
      }

      const openRatio = uGlot * 0.9 < 1.2 ? uGlot * 0.9 : 1.2;
      const rg = 0.935 - 0.14 * v * openRatio;
      const kGlot = 0.07 * v * openRatio;
      Rn[0]            = srcFlow * 0.86 + rg * L[0] + kGlot * subR[SUB_M - 1];
      subLn[SUB_M - 1] = -rg * subR[SUB_M - 1] + kGlot * L[0];

      for (let j = 0; j < PIR_J; j++) {
        const wS = kCur[j] * (R[j] - L[j + 1]);
        const rR = (R[j] + wS) * wgLoss, rL = (L[j + 1] + wS) * wgLoss;
        Rn[j + 1] = omFir * rR + cFir * prevR[j]; Ln[j] = omFir * rL + cFir * prevL[j];
        prevR[j] = rR; prevL[j] = rL;
      }
      {
        const pa = R[PIR_J], pb = L[PIR_J + 1], pc = pirRing[pirIdx];
        const PJ = (aPj * pa + aPj1 * pb + 0.012 * pc) * pirDenomInv;
        const rL = (PJ - pa) * wgLoss, rR = (PJ - pb) * wgLoss;
        pirRing[pirIdx] = (PJ - pc) * 0.42;
        pirIdx = pirIdx === 8 ? 0 : pirIdx + 1;
        Rn[PIR_J + 1] = omFir * rR + cFir * prevR[PIR_J]; Ln[PIR_J] = omFir * rL + cFir * prevL[PIR_J];
        prevR[PIR_J] = rR; prevL[PIR_J] = rL;
      }
      for (let j = PIR_J + 1; j < VEL_J; j++) {
        const wS = kCur[j] * (R[j] - L[j + 1]);
        const rR = (R[j] + wS) * wgLoss, rL = (L[j + 1] + wS) * wgLoss;
        Rn[j + 1] = omFir * rR + cFir * prevR[j]; Ln[j] = omFir * rL + cFir * prevL[j];
        prevR[j] = rR; prevL[j] = rL;
      }
      {
        const pa = R[VEL_J], pb = L[VEL_J + 1], pc = nL[0];
        const PJ = (aVj * pa + aVj1 * pb + velPos * pc) * velDenomInv;
        const rL = (PJ - pa) * wgLoss, rR = (PJ - pb) * wgLoss;
        nRn[0] = velGate * (PJ - pc) * 0.982;
        Rn[VEL_J + 1] = omFir * rR + cFir * prevR[VEL_J]; Ln[VEL_J] = omFir * rL + cFir * prevL[VEL_J];
        prevR[VEL_J] = rR; prevL[VEL_J] = rL;
      }
      for (let j = VEL_J + 1; j < M - 1; j++) {
        const wS = kCur[j] * (R[j] - L[j + 1]);
        const rR = (R[j] + wS) * wgLoss, rL = (L[j + 1] + wS) * wgLoss;
        Rn[j + 1] = omFir * rR + cFir * prevR[j]; Ln[j] = omFir * rL + cFir * prevL[j];
        prevR[j] = rR; prevL[j] = rL;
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
      const fDrive = useAero ? aeroTurbDrive : (fAmpI * 0.23 * sibLp);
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

      const pTot = (pLip + pNos + pWall) * eGainI;
      viscLp1 = viscAlpha * pTot + (1.0 - viscAlpha) * viscLp1;
      sampleAcc += 0.5 * viscLp1;

      if (wantTrace && sub === 1 && (i % traceStep) === 0) {
        traces.Po.push(Qo / coEff);
        traces.Uc.push(Uc);
        traces.Ac.push(acArea);
        traces.Turb.push(Math.sqrt(turbAcc / Math.max(1, turbCnt)));
        traces.Asp.push(Math.sqrt(aspAcc / Math.max(1, turbCnt)));
        turbAcc = 0.0; aspAcc = 0.0; turbCnt = 0;
      }
    }
    out[i] = sampleAcc;
  }

  let pipeLeft = 0.0;
  for (let k = 0; k < PIPE_N; k++) pipeLeft += glotPipe[k];

  const totalAccounted = useAero
    ? (totalRadiatedDC + pipeLeft + openPool + Qo)
    : (totalEmerged + pipeLeft);
  const conservationErr = Math.abs(totalIn - totalAccounted);
  const ledgerRelErr = conservationErr / Math.max(1e-12, totalIn);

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
    traces,
    stats: {
      durationSec: N / SR,
      totalIn,
      totalOut: totalAccounted,
      totalRadiatedDC,
      pipeLeft,
      openPoolLeft: openPool,
      oralReservoirEnd: Qo,
      conservationErr,
      ledgerRelErr,
      maxColSumErr,
      tateMoved: tateMovedTotal,
      nanameMoved: nanameMovedTotal,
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
