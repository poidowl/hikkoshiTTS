# 引越 (Hikkoshi TTS) v0.2.0 — 三神合体

**外部依存ゼロ・学習重みゼロ・録音データゼロ・出力波形テーブル（LUT）／正弦波オシレータゼロ。**  
たった1本の決定論ホワイトノイズ流から、**① 縦横斜め引越 × ② QKV転置アテンション（口腔リザーバ空力層つき）× ③ `tsukinami` 子音削り** の三神合体だけで日本語の声を立ち上げる純物理・単一因果ループ音声合成エンジンです。

---

## 三神合体アーキテクチャ (v0.2.0 Core Pillars)

1. **第一神：縦・横・斜め（Yoko-Tate-Naname）質量保存引越**
   - **ヨコ（位相方向）**: 声門閉鎖期の空気粒子を捨てずに開大期スロット（`glotPipe`）へ移送。
   - **タテ（周期跨ぎマルコフ再引越）**: 局所屋根を超えた粒子ショットノイズのダマを削り捨てず、真上の階（`+1.000 * curT0`）へ再引越させて倍音純度（2〜4kHz HNR）を引き上げつつ F0 変動デチューンをゼロに保ちます。
   - **ナナメ（音素連動ベクトル回転）**: 子音狭窄・声道運動速度に応じて `0°（子音：キレ維持）→ 45°（CVわたり：滑らか接続）→ 90°（母音核：倍音ロック）` へ連続回転し、境界スパイク（ダム決壊）なしに子音と母音をつなぎます。
2. **第二神：QKV 転置アテンション ＆ 二層空力リザーバ（[`docs/hikkoshi_attention.md`](./docs/hikkoshi_attention.md)）**
   - 空気粒を **Value $v_n$**、出たい開大位相を **Key $\kappa_n$**、未来スロットの予測位相を **Query $\hat\varphi_m$** とする **列正規化（転置）スパース・アテンション**（全チックで $\lvert\sum_m a_{n\to m} - 1\rvert < 10^{-15}$）。$\varepsilon \to \infty$ で `v0.1.0` の K-Fan とサンプル単位で完全一致します。
   - 無声音でも肺流 $v_n$ を止めず、**声門ヘッド $G$ ($d_n$)** と **開声門ヘッド $O$ ($1-d_n$)** から **口腔リザーバ $Q_o$** へ流入。閉鎖中の蓄圧 $P_o$ から、**天然の破裂バースト・レイノルズ数比例の歯擦乱流・有声閉鎖（`b/d/g`）のボイスバー自然減衰** が場合分けなしで創発します。
   - 肺流入量と「口鼻放射DC流＋パイプ残量＋リザーバ残量」の全体保存台帳誤差は相対 `< 1e-13` です。
3. **第三神：`tsukinami`（月並み／草薙）の子音削り＆ことば規則**
   - **10行中6行（な・ま・や・ら・わ＋有声破裂 が・だ・ば）は補助乱流ノイズゼロ**：子音別固有長 `CDUR`、ラ行最短24ms弾き＋`-4 dB` 音量くぼみ（`rdl`）、前母音／後母音2分岐軟口蓋ローカス（`き・け` 3000Hz vs `か・く・こ` 1900Hz）、および無声子音中の母音先行固定（`fric_hold`）だけで彫り出します。
   - 歯擦音・無声破裂音・ハ行（`は/へ/ほ` 母音F2先出し息、`ひ` 3400Hz、`ふ` 1750Hz）も、リザーバ通過流 $U_c$ が **同じ1本のホワイトノイズ流** を時間領域差分ノミ（`wn[t] - wn[t - D]`）で削り出して励起します。

---

## クイックスタート (Quick Start)

Node.js (v18+) があれば、`npm install` 不要でそのまま動きます。

```bash
# 澄みかわいいプリセット (kawaii: 36セクション短声道×口角スマイル×跳ねる節回し) で合成
node cli.mjs "えへへ、きょうもげんきだよ！よろしくね！" -p kawaii -o kawaii.wav

# 昭和ガール三神合体プリセット (showa0) で合成
node cli.mjs "わたし、にほんご、ちょっとしゃべれます。" -p showa0 -o showa.wav

# アテンション温度 ε と引越モードを指定して合成
node cli.mjs "しょうわのよる、しずかなへやです。" -p openreel --eps 0.05 --tate 0.75 -o reel.wav

# 物理保存台帳・転置アテンション・空力テストスイート (Phase 0 + T1..T12) 実行
npm test

# あくび昭和ガール 無発振器・乱数削り出しビブラート歌唱デモ生成
npm run uta

# 全14珍獣オムニバスアルバム一括生成
npm run album
```

---

## ES Module API

Node.js / Deno / Bun / ブラウザ共通（`node:fs` 非依存）：

```javascript
import { synthesize, encodeWav } from "./src/hikkoshi.mjs";

const { samples, sampleRate, stats } = synthesize("わたし、にほんご、ちょっとしゃべれます。", {
  preset: "kawaii",       // "kawaii" | "amae" | "showa0" | "fullrange" | "openreel" | "futon" | "legacy_v01"
  hikkoshiMode: "naname", // "naname" | "tate" | "yoko"
  eps: 0.095,             // 転置アテンション温度 ε (Infinity で v0.1 K-Fan 互換)
  tate: 0.78,             // 周期跨ぎマルコフ再引越率
  pakupaku: 1.00,         // 顎パクパク開閉ダイナミクス (0=あくび喉固定 .. 1=明瞭滑舌)
  fscale: 1.12,           // 物理声道スケール (1.00=40段15.9cm .. 1.12=36段14.3cm短声道)
  smile: 0.76,            // 口角キュッ笑顔フレア＆咽頭スリム化
  cute: 1.00,             // かわいさ節回し（出だし+5.6半音ジャンプ・約8〜9半音抑揚・拍の緩急・語尾のび）
  pitchScale: 1.0,
  speed: 1.0,
  seed: 2024,
  // notes: [246.9, 293.7, 329.6, ...], // 歌モード: モーラごとの音高(Hz)配列
  // beats: [1.0, 1.0, 1.8, ...],       // 歌モード: モーラごとの拍長配列
});

const wavUint8 = encodeWav(samples, sampleRate);
```

---

## ドキュメント
- 転置アテンション＆空力リザーバ設計仕様: [`docs/hikkoshi_attention.md`](./docs/hikkoshi_attention.md)
- 開発珍獣録 (`omoroi`): [`docs/omoroi.md`](./docs/omoroi.md)

## License
MIT License
