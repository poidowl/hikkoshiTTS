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
    assert.ok(r.traces.Po[f] > r.traces.Po[f - 1], `T4 Po did not increase monotonically at frame ${f}: ${r.traces.Po[f - 1]} -> ${r.traces.Po[f]}`);
  }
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

// T8. Temperature eps monotonically controls >=2kHz HNR
{
  function hnrHigh(eps) {
    const r = synthesize("あーーーー", { preset: "fullrange", eps, seed: 2024 });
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
  const hSmall = hnrHigh(0.004);
  const hMid = hnrHigh(0.08);
  const hLarge = hnrHigh(0.55);
  assert.ok(hSmall > hMid && hMid > hLarge, `T8 >2kHz HNR not monotonic with eps: ${hSmall} -> ${hMid} -> ${hLarge}`);
  console.log(`  [PASS] T8: Temperature eps dial monotonically tunes >=2kHz HNR (${hSmall.toFixed(1)}dB > ${hMid.toFixed(1)}dB > ${hLarge.toFixed(1)}dB)`);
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


// T11. Pakupaku jaw dynamics increases consonant nozzle crispness vs yawning fixed jaw (pakupaku=0)
{
  function consCrisp(pakupaku) {
    const r = synthesize("さー", { preset: "showa0", pakupaku, seed: 2024 });
    assert.ok(r.stats.ledgerRelErr < 1e-8);
    const iS0 = Math.floor(0.145 * SR), iS1 = Math.floor(0.215 * SR);
    const iV0 = Math.floor(0.26 * SR), iV1 = Math.floor(0.36 * SR);
    let eS = 0, eV = 0;
    for (let i = iS0 + 1; i < iS1; i++) { const d = r.samples[i] - r.samples[i - 1]; eS += d * d; }
    for (let i = iV0 + 1; i < iV1; i++) { const d = r.samples[i] - r.samples[i - 1]; eV += d * d; }
    return eS / Math.max(1e-9, eV);
  }
  const cYawn = consCrisp(0.0);
  const cAwake = consCrisp(0.95);
  assert.ok(cAwake > cYawn * 1.8, `T11 pakupaku did not sharpen consonant nozzle: yawn=${cYawn}, awake=${cAwake}`);
  console.log(`  [PASS] T11: Pakupaku jaw closure sharpens consonant nozzle ${(cAwake / cYawn).toFixed(2)}x (${cYawn.toFixed(3)} -> ${cAwake.toFixed(3)})`);
}

// T12. Kawaii physical vocal-tract shortening (Meff < 40), smile formant lift & lively >=7.5st prosody bounce
{
  const phrase = "わたし、にほんご、ちょっとしゃべれます。えへへ、きょうもげんきだよ。";
  const rShowa = synthesize(phrase, { preset: "showa0", seed: 2024 });
  const rKawaii = synthesize(phrase, { preset: "kawaii", seed: 2024 });
  const rAmae = synthesize(phrase, { preset: "amae", seed: 2024 });

  assert.ok(rKawaii.stats.ledgerRelErr < 1e-8 && rAmae.stats.ledgerRelErr < 1e-8, "T12 kawaii/amae mass ledger");
  assert.ok(rKawaii.stats.tractSections < rShowa.stats.tractSections, `T12 tract not shortened: ${rKawaii.stats.tractSections} vs ${rShowa.stats.tractSections}`);

  function pitchSpanSt(samples) {
    const f0s = [];
    for (let s = 0; s + 1600 < samples.length; s += 512) {
      let r0 = 0;
      for (let i = 0; i < 1024; i++) r0 += samples[s + i] * samples[s + i];
      if (Math.sqrt(r0 / 1024) < 0.06) continue;
      let bestL = 0, bestC = 0;
      for (let lag = Math.floor(SR / 435); lag <= Math.ceil(SR / 205); lag++) {
        let c = 0;
        for (let i = 0; i < 1024; i++) c += samples[s + i] * samples[s + i + lag];
        if (c > bestC) { bestC = c; bestL = lag; }
      }
      if (bestC / r0 > 0.70) f0s.push(SR / bestL);
    }
    f0s.sort((a, b) => a - b);
    const lo = f0s[Math.floor(f0s.length * 0.04)];
    const hi = f0s[Math.floor(f0s.length * 0.96)];
    return 12 * Math.log2(hi / lo);
  }

  function vowelHfRatio(preset) {
    const rv = synthesize("あーーーー", { preset, seed: 2024 });
    const s0 = Math.floor(0.22 * SR), s1 = Math.floor(0.45 * SR);
    let eTot = 0, eDiff = 0;
    for (let i = s0 + 1; i < s1; i++) {
      eTot += rv.samples[i] * rv.samples[i];
      const d = rv.samples[i] - rv.samples[i - 1];
      eDiff += d * d;
    }
    return Math.sqrt(eDiff / Math.max(1e-9, eTot));
  }

  const stShowa = pitchSpanSt(rShowa.samples);
  const stKawaii = pitchSpanSt(rKawaii.samples);
  const hfShowa = vowelHfRatio("showa0");
  const hfKawaii = vowelHfRatio("kawaii");

  assert.ok(stKawaii >= 7.5 && stKawaii > stShowa + 3.5, `T12 kawaii prosody span too narrow: ${stKawaii.toFixed(1)}st vs showa0 ${stShowa.toFixed(1)}st`);
  assert.ok(hfKawaii > hfShowa * 1.15, `T12 shortened tract + smile did not raise vowel formant brightness: ${hfKawaii} vs ${hfShowa}`);
  console.log(`  [PASS] T12: Kawaii short tract (${rKawaii.stats.tractSections}sec=${rKawaii.stats.tractCm}cm) + prosody bounce (${stShowa.toFixed(1)}st -> ${stKawaii.toFixed(1)}st)`);
}

// Clean error on non-kana input
assert.throws(() => synthesize("   ???   "), /No pronounceable/);

console.log("\nAll v0.2.0 Sanshin-Gattai tests (Phase 0 + T1..T12) passed!");
