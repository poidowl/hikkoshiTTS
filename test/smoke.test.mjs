import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  synthesize,
  encodeWav,
  normalizeKana,
  parseKanaToMoras,
  attnTransport,
  PRESETS,
  SR,
} from "../src/hikkoshi.mjs";

console.log("Running hikkoshi v0.2.0 (三神合体) physics, attention & carving test suite...");

// 0. Kana normalization, Tsukinami lexical exceptions & geminate/long-vowel phonology
assert.equal(normalizeKana("コンニチハ、ワタシハ！"), "こんにちわ、わたしわ！");
assert.equal(normalizeKana("ハハ、コノハ！"), "はは、このは！"); // Tsukinami lexical exception
const moras = parseKanaToMoras("しょうわ、ひっこし、ちょっとしゃべれます。");
assert.equal(moras[1].long, true, "おう -> おー assimilation");
const qMora = moras.find((m) => m.c === "Q");
assert.ok(qMora && qMora.place === "vel", "Geminate っ in ひっこし should assimilate to velar k");
const hiMora = moras.find((m) => m.c === "h" && m.v === "i");
assert.equal(hiMora.devoiced, true, "ひ before っこ should devoice cleanly");
console.log("  [PASS] Phase 0: NFKC particle fix, Tsukinami lexical rules & geminate assimilation");

// T1. Column-sum normalization across temperatures eps
{
  const K = 10, w = new Float64Array(K), g = new Float64Array(K);
  for (const eps of [0.001, 0.01, 0.095, 0.5, 5.0, Infinity]) {
    for (let step = 0; step < 50; step++) {
      const err = attnTransport(K, (step * 0.618033988749895) % 1.0, eps, w, g);
      assert.ok(err < 1e-12, `T1 column sum error ${err} exceeded 1e-12 at eps=${eps}`);
    }
  }
  console.log("  [PASS] T1: Transposed Attention column sum |sum(a) - 1| < 1e-12");
}

// T2. Backward compatibility (eps = Infinity, compat: 'v0.1' matches legacy_v01 sample-identically)
{
  const rCompat = synthesize("さくらも、あおいそらも、きれいだね。", { preset: "fullrange", compat: "v0.1", seed: 42 });
  const rLegacy = synthesize("さくらも、あおいそらも、きれいだね。", { preset: "legacy_v01", seed: 42 });
  assert.equal(rCompat.samples.length, rLegacy.samples.length);
  let maxDiff = 0;
  for (let i = 0; i < rCompat.samples.length; i++) {
    const d = Math.abs(rCompat.samples[i] - rLegacy.samples[i]);
    if (d > maxDiff) maxDiff = d;
  }
  assert.equal(maxDiff, 0, `T2 compat mismatch: maxDiff=${maxDiff}`);
  console.log("  [PASS] T2: Backward compatibility at eps=Infinity (exact 0.0 sample diff)");
}

// T3 & T9. Full Lung-to-Lip/Nose Mass Conservation Ledger & Realtime Speed across all presets
for (const preset of Object.keys(PRESETS)) {
  const t0 = performance.now();
  const res = synthesize("わたし、にほんご、ちょっとしゃべれます。", { preset, seed: 2024 });
  const ms = performance.now() - t0;
  const rtf = res.stats.durationSec / (ms / 1000);

  assert.equal(res.sampleRate, SR);
  assert.ok(res.stats.ledgerRelErr < 1e-8, `T3 ledger violated in ${preset}: ${res.stats.ledgerRelErr}`);
  assert.ok(res.stats.maxColSumErr < 1e-12, `T1 colSum violated in ${preset}: ${res.stats.maxColSumErr}`);
  assert.ok(rtf >= 1.5, `T9 realtime speed too slow in ${preset}: ${rtf.toFixed(2)}x`);

  let maxAbs = 0;
  for (let i = 0; i < res.samples.length; i++) {
    const v = res.samples[i];
    assert.ok(Number.isFinite(v), `Non-finite sample at ${i}`);
    if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
  }
  assert.ok(maxAbs > 0.5 && maxAbs <= 0.90, `Peak normalization out of range: ${maxAbs}`);

  const wav = encodeWav(res.samples, res.sampleRate);
  assert.equal(String.fromCharCode(wav[0], wav[1], wav[2], wav[3]), "RIFF");
  console.log(`  [PASS] T3/T9 preset=${preset.padEnd(11)} | ${res.stats.durationSec.toFixed(2)}s in ${ms.toFixed(1)}ms (${rtf.toFixed(1)}x RT) | relErr=${res.stats.ledgerRelErr.toExponential(2)}`);
}

// T4 & T5. Oral Reservoir Po rises monotonically during 'あった' geminate っ & Uc bursts on release
{
  const r = synthesize("あった", { preset: "showa0", trace: true, seed: 2024 });
  const pre = 0.14;
  const tQ0 = pre + r.moras[0].dur;
  const tQ1 = tQ0 + r.moras[1].dur;
  const fStart = Math.ceil((tQ0 + 0.015) / 0.005);
  const fEnd = Math.floor((tQ1 - 0.008) / 0.005);
  assert.ok(fEnd > fStart + 2, "Enough trace frames inside geminate っ");
  for (let f = fStart + 1; f <= fEnd; f++) {
    // Po must never fall during the closure; it may plateau once it equalizes with lung pressure.
    assert.ok(r.traces.Po[f] > r.traces.Po[f - 1] - 1e-3, `T4 Po did not increase monotonically at frame ${f}: ${r.traces.Po[f - 1]} -> ${r.traces.Po[f]}`);
  }
  assert.ok(r.traces.Po[fEnd] > r.traces.Po[fStart] + 0.1, "T4 Po did not build up during geminate closure");
  // T5: Uc surges when closure releases into /ta/ vowel
  const tTaVowel = tQ1 + (r.moras[2].cDur ?? 0.05);
  const fRel0 = Math.floor((tQ1 - 0.005) / 0.005);
  const fRel1 = Math.ceil((tTaVowel + 0.015) / 0.005);
  let closedUc = r.traces.Uc[fEnd];
  let peakUc = 0;
  for (let f = fRel0; f <= Math.min(r.traces.Uc.length - 1, fRel1); f++) {
    if (r.traces.Uc[f] > peakUc) peakUc = r.traces.Uc[f];
  }
  assert.ok(peakUc > closedUc * 5.0, `T5 natural release burst Uc surge missing: closed=${closedUc}, peak=${peakUc}`);
  console.log(`  [PASS] T4/T5: Oral pressure Po rose monotonically (${r.traces.Po[fStart].toFixed(3)} -> ${r.traces.Po[fEnd].toFixed(3)}) & Uc burst ${(peakUc / Math.max(1e-6, closedUc)).toFixed(1)}x`);
}

// T6. Fricative high-frequency energy scales monotonically with lung pressure (lungScale)
{
  function hfEnergy(lungScale) {
    const r = synthesize("さー", { preset: "fullrange", lungScale, seed: 2024 });
    // Avoid global peak normalization masking absolute drive: compare sibilant-to-vowel HF ratio!
    const iS0 = Math.floor(0.145 * SR), iS1 = Math.floor(0.215 * SR);
    const iV0 = Math.floor(0.26 * SR), iV1 = Math.floor(0.36 * SR);
    let eS = 0, eV = 0;
    for (let i = iS0 + 1; i < iS1; i++) { const d = r.samples[i] - r.samples[i - 1]; eS += d * d; }
    for (let i = iV0 + 1; i < iV1; i++) { const d = r.samples[i] - r.samples[i - 1]; eV += d * d; }
    return eS / Math.max(1e-9, eV);
  }
  const eLow = hfEnergy(0.65);
  const eMid = hfEnergy(1.00);
  const eHigh = hfEnergy(1.40);
  assert.ok(eLow < eMid && eMid < eHigh, `T6 sibilant energy not monotonic with lung flow: ${eLow} -> ${eMid} -> ${eHigh}`);
  console.log(`  [PASS] T6: Sibilant Reynolds turbulence scales monotonically with flow (${eLow.toFixed(2)} < ${eMid.toFixed(2)} < ${eHigh.toFixed(2)})`);
}

// T7. Voiced stop /b/ voice-bar decays naturally during closure in 'あば' due to Po back-pressure
{
  const r = synthesize("あば", { preset: "fullrange", seed: 2024 });
  const tB0 = 0.14 + r.moras[0].dur;
  const cDur = r.moras[1].cDur ?? 0.038;
  const iHalf0 = Math.floor((tB0 + 0.004) * SR);
  const iMid = Math.floor((tB0 + cDur * 0.5) * SR);
  const iHalf1 = Math.floor((tB0 + cDur - 0.003) * SR);
  // Low-pass (<350Hz) moving average for voice-bar energy
  const lp = new Float64Array(r.samples.length);
  let st = 0;
  const a = 1 - Math.exp((-2 * Math.PI * 320) / SR);
  for (let i = 0; i < r.samples.length; i++) { st += a * (r.samples[i] - st); lp[i] = st; }
  let e1 = 0, e2 = 0;
  for (let i = iHalf0; i < iMid; i++) e1 += lp[i] * lp[i];
  for (let i = iMid; i < iHalf1; i++) e2 += lp[i] * lp[i];
  e1 /= Math.max(1, iMid - iHalf0);
  e2 /= Math.max(1, iHalf1 - iMid);
  assert.ok(e2 < e1, `T7 voice bar did not decay during /b/ closure: firstHalf=${e1}, secondHalf=${e2}`);
  console.log(`  [PASS] T7: Natural /b/ voice-bar decay via back-pressure Po (${(10 * Math.log10(e2 / e1)).toFixed(2)} dB)`);
}

// T8. Temperature eps. Two separate claims, measured separately:
//  T8a (attention only, epsCouple:false): the real Query/Key kernel. Small eps concentrates the
//       K sub-grains on the slot nearest kappa => fewer, bigger grains => MORE shot noise (lower HNR).
//       Large eps spreads them => smoother pulse => higher HNR. (Opposite of the "eps->0 = buzzer" guess.)
//  T8b (coupled breath, default): side-couplings add breath at large eps => HNR drops at eps 1.5.
{
  function hnrHigh(eps, extra = {}) {
    const r = synthesize("あーーーー", { preset: "fullrange", eps, seed: 2024, ...extra });
    // Bandpass 2.0 - 5.2 kHz (speech upper-harmonic / breathiness band)
    const hp = new Float64Array(r.samples.length);
    let lp2k = 0, lp5k = 0;
    const a2k = 1 - Math.exp((-2 * Math.PI * 2000) / SR);
    const a5k = 1 - Math.exp((-2 * Math.PI * 5200) / SR);
    for (let i = 0; i < r.samples.length; i++) {
      lp2k += a2k * (r.samples[i] - lp2k);
      const hi = r.samples[i] - lp2k;
      lp5k += a5k * (hi - lp5k);
      hp[i] = lp5k;
    }
    const s0 = Math.floor(0.28 * SR), L = 6144;
    let r0 = 0, rMax = 0;
    for (let i = 0; i < L; i++) r0 += hp[s0 + i] * hp[s0 + i];
    for (let lag = 140; lag <= 240; lag++) {
      let c = 0;
      for (let i = 0; i < L; i++) c += hp[s0 + i] * hp[s0 + i + lag];
      if (c > rMax) rMax = c;
    }
    const nr = rMax / r0;
    return 10 * Math.log10(nr / (1 - nr));
  }
  const a1 = hnrHigh(0.02, { epsCouple: false });
  const a2 = hnrHigh(0.08, { epsCouple: false });
  const a3 = hnrHigh(0.30, { epsCouple: false });
  assert.ok(a1 < a2 && a2 < a3, `T8a QK-attention HNR not monotonic with eps: ${a1} -> ${a2} -> ${a3}`);
  console.log(`  [PASS] T8a: QK attention alone: concentration => shot noise (${a1.toFixed(1)} < ${a2.toFixed(1)} < ${a3.toFixed(1)} dB HNR)`);
  const b1 = hnrHigh(0.30), b2 = hnrHigh(1.5);
  assert.ok(b2 < b1 - 1.0, `T8b coupled breath did not lower HNR at large eps: ${b1} -> ${b2}`);
  console.log(`  [PASS] T8b: Coupled breath dial lowers HNR at large eps (${b1.toFixed(1)} -> ${b2.toFixed(1)} dB)`);
}

// T11. Consonant strength ordering, measured on the OUTPUT (what the ear gets), not on internal traces.
{
  const hpA = 1 - Math.exp(-2 * Math.PI * 2500 / SR);
  function hp(s) { const o = new Float64Array(s.length); let lp = 0; for (let i = 0; i < s.length; i++) { lp += hpA * (s[i] - lp); o[i] = s[i] - lp; } return o; }
  function meanE(h, a, b) { let e = 0; for (let i = a; i < b; i++) e += h[i] * h[i]; return e / Math.max(1, b - a); }
  // Returns { avg, peak }: HF (>2.5 kHz) energy of the consonant re the following vowel, in dB.
  function cons(text) {
    const r = synthesize(text, { preset: "fullrange", seed: 1 });
    const h = hp(r.samples);
    const t1 = 0.14 + r.moras[0].dur, m = r.moras[1], cd = m.cDur ?? 0.05;
    const c0 = Math.floor(t1 * SR), c1 = Math.floor((t1 + cd + 0.01) * SR), c2 = Math.floor((t1 + cd + 0.03) * SR);
    const eV = meanE(h, Math.floor((t1 + m.dur * 0.6) * SR), Math.floor((t1 + m.dur * 0.9) * SR));
    const W = Math.floor(0.003 * SR);
    let pk = 0; for (let i = c0; i < c2 - W; i += 16) pk = Math.max(pk, meanE(h, i, i + W));
    return { avg: 10 * Math.log10(meanE(h, c0, c1) / eV), peak: 10 * Math.log10(pk / eV) };
  }
  const C = {};
  for (const t of ["あさあ", "あしあ", "あはあ", "あまあ", "あなあ", "あらあ", "あばあ", "あだあ", "あがあ", "あぱあ", "あたあ", "あかあ"]) C[t] = cons(t);
  // Sibilants: sustained turbulence clearly above sonorants and voiced stops
  for (const s of ["あさあ", "あしあ"]) for (const w of ["あまあ", "あなあ", "あらあ", "あばあ"]) {
    assert.ok(C[s].avg > C[w].avg + 6, `T11 ${s} (${C[s].avg.toFixed(1)}dB) not >= 6dB above ${w} (${C[w].avg.toFixed(1)}dB)`);
  }
  assert.ok(C["あはあ"].avg > C["あまあ"].avg + 3, `T11 は not above ま`);
  // Bursts: voiceless > voiced at each place of articulation (stored Po is higher without cavity expansion)
  for (const [vl, vd] of [["あぱあ", "あばあ"], ["あたあ", "あだあ"], ["あかあ", "あがあ"]]) {
    assert.ok(C[vl].peak > C[vd].peak + 2, `T11 burst ${vl} (${C[vl].peak.toFixed(1)}dB) not > ${vd} (${C[vd].peak.toFixed(1)}dB)`);
  }
  // Tap /r/ must not out-burst a real stop
  assert.ok(C["あらあ"].peak < C["あだあ"].peak, `T11 tap ら burst (${C["あらあ"].peak.toFixed(1)}) >= だ (${C["あだあ"].peak.toFixed(1)})`);
  const f = (k, key) => `${k.slice(1, 2)}${C[k][key].toFixed(1)}`;
  console.log(`  [PASS] T11: frication avg dB  ${["あさあ", "あしあ", "あはあ", "あらあ", "あまあ", "あばあ"].map((k) => f(k, "avg")).join(" ")}`);
  console.log(`  [PASS] T11: burst peak dB     ${["あぱあ", "あばあ", "あたあ", "あだあ", "あかあ", "あがあ", "あらあ"].map((k) => f(k, "peak")).join(" ")}`);
}


// T10. Zero-oscillator singing mode (notes + beats + white-noise vibrato) pitch tracking & mass ledger
{
  const r = synthesize("あー、あー", {
    preset: "showa0",
    notes: [220.0, 220.0, 330.0, 330.0],
    beats: [1.0, 1.5, 1.0, 1.5],
    beatSec: 0.28,
    wow: 0.02,
    vibCents: 20,
    seed: 2024,
  });
  assert.ok(r.stats.ledgerRelErr < 1e-8, `T10 singing ledger error: ${r.stats.ledgerRelErr}`);
  function estF0(tSec) {
    const i0 = Math.floor(tSec * SR);
    let bestLag = 100, bestC = -1;
    for (let lag = 105; lag <= 250; lag++) {
      let c = 0;
      for (let k = 0; k < 1600; k++) c += r.samples[i0 + k] * r.samples[i0 + k + lag];
      if (c > bestC) { bestC = c; bestLag = lag; }
    }
    return SR / bestLag;
  }
  const fLow = estF0(0.42);
  const fHigh = estF0(1.38);
  assert.ok(Math.abs(fLow - 220) < 15 && Math.abs(fHigh - 330) < 20, `T10 singing pitch off: ${fLow}Hz -> ${fHigh}Hz`);
  console.log(`  [PASS] T10: Zero-oscillator singing mode pitch (${fLow.toFixed(1)}Hz -> ${fHigh.toFixed(1)}Hz) & ledger=${r.stats.ledgerRelErr.toExponential(2)}`);
}

// Clean error on non-kana input
assert.throws(() => synthesize("   ???   "), /No pronounceable/);

console.log("\nAll tests (Phase 0 + T1..T11) passed!");
