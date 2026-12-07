# 引越 (Hikkoshi TTS)

**外部依存ゼロ・学習重みゼロ・録音データゼロ・音源オシレータ／LUTゼロ。**  
たった1本のホワイトノイズ流から「未来スロットへの質量保存移送（引越）」だけで人間の声を立ち上げる、純物理・単一因果ループ日本語音声合成エンジンです。

---

## 特徴 (Core Architecture)

1. **無発振器・単一ホワイトノイズ起源 (`makeWhiteNoise`)**
   声帯音源に `Math.sin` / `Math.cos` の位相発振器や波形テーブル（LUT）を一切持ちません。肺から送り込まれる1本の決定論ホワイトノイズ粒子だけが全エネルギーの源です。
2. **質量保存「引越」アルゴリズム (`glotPipe` Future-Slot Transport)**
   声門閉鎖期の空気粒子をゲート乗算で捨てるのではなく、未来の開大期スロットへ因果リングバッファ上で「引越（移送）」させます。流入した空気量と流出＋残存量の保存誤差は浮動小数点精度（`~1e-12`）で一致します。
3. **層化お裾分けディザ (`K-Fan = 10`) と多段シルク粘膜減衰**
   黄金比サブ粒子による層化移送が 2kHz 帯のショットノイズを抑えつつ、磁気テープの微細なバイアス揺らぎのような「聴き疲れしないアナログ肌理」を生みます。
4. **脱・空き瓶 4分岐声道ウェーブガイド ＋ 5器官協調調音 ＋ 藤崎F0**
   - 主声道40段（S字喉頭テーパー＋FIR熱粘性境界層つき Kelly-Lochbaum 散乱）＋ 鼻道23段 ＋ 副鼻腔19段 ＋ 梨状窩9段＋気管14段
   - 毎チック（88.2kHz）線形補間によりジッパー雑音（氷カランコロン音）を根絶しつつ、実時間の数十倍速で合成します。

---

## クイックスタート (Quick Start)

Node.js (v18+) があれば、`npm install` すら不要でそのまま動きます。

```bash
# 標準フルレンジ音声でWAV書き出し
node cli.mjs "こんにちは、あおいそら、あさです。" -o hello.wav

# 昭和アンニュイ・カセットテープ原器 (showa0) で合成
node cli.mjs "しょうわのよる、しずかなへやです。" -p showa0 -o showa.wav

# 深夜の布団かぶり配信ASMRモード (futon)
node cli.mjs "おかあさんにおこられながら、ふとんかぶって、はいしんしています。" -p futon -o futon.wav

# 物理保存則＆スモークテスト実行
npm test

# 開発過程で誕生した全14珍獣のオムニバスアルバム一括生成
npm run album
```

### ブラウザ / GitHub Pages デモ
リポジトリ直下の `index.html` はビルド不要の純粋な ES Module スタジオになっています。GitHub Pages を有効化するだけで、ブラウザ上でリアルタイム調整・波形表示・WAV保存が動きます。

---

## ES Module API

Node.js / Deno / Bun / ブラウザ共通（`node:fs` 非依存）：

```javascript
import { synthesize, encodeWav } from "./src/hikkoshi.mjs";

const { samples, sampleRate, stats } = synthesize("やっとひとになれた、ふるれんじです", {
  preset: "fullrange", // "fullrange" | "showa0" | "openreel" | "futon"
  pitchScale: 1.0,
  speed: 1.0,
  seed: 2024,
});

const wavUint8 = encodeWav(samples, sampleRate);
```

---

## Prior Art vs. Original Contributions

| 領域 | 先行研究 (Prior Art) | 本エンジンの独自実装 (Original Contributions) |
| :--- | :--- | :--- |
| **声道伝搬** | Kelly & Lochbaum (1962) 1次元散乱格子、Story (1996) 声道断面積・梨状窩分岐 | 喉頭〜咽頭S字連続テーパーと2タップFIR熱粘性境界層によるガラス瓶モード（高Qリンギング）抑制、88.2kHz毎チック線形補間 |
| **韻律・調音** | 藤崎博也 (Fujisaki Model) 句・アクセント指令、2次臨界減衰調音平滑化 | 発声35ms先行の肺圧プリチャージと口唇閉鎖ミュート連動による語頭有声破裂音（`b/d/g`）・弾音（`r`）の明瞭化 |
| **声帯音源** | LFモデル等の決定論パルス／位相発振器＋加算雑音 | **無発振器「引越」音源**：単一ホワイトノイズ流のみを入力とし、未来リングバッファ（`glotPipe`）への層化移送（`K-Fan`）のみで周期発振と天然アナログディザを同時創発 |

---

## 開発珍獣録 (`omoroi`)
開発中に召喚された「十万石まんじゅうの風」「森進一」「氷頬張り酔っ払い」「ラジオ・スターの悲劇事件」の全記録は [`docs/omoroi.md`](./docs/omoroi.md) をどうぞ。

## License
MIT License
