# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## プロジェクト概要

`glspinner`（SpinnerEddy氏によるWebGL practicing用ツール）は、シーングラフ・ポストエフェクトチェーン付きの多段レンダリングパイプライン・マテリアル/メッシュ・入力デバイス（キーボード/マウス/MIDI）・オーディオ入力・フレームキャプチャ録画・lil-guiデバッグツールを備えた、自作のWebGL2フレームワーク。ライブラリとして`dist/spinnergl-lib.*.js`をビルドし、公開APIは2つのエントリポイントに分かれる: `src/index.ts`（コアAPI、`dist/spinnergl-lib.{es,cjs,umd}.js`）と`src/tools.ts`（`lil-gui`/`jszip`に依存するGUIコントローラー群・`Recorder`、`dist/spinnergl-lib.tools.{es,cjs}.js`）。`lil-gui`/`jszip`はコア側のビルドからexternal化されており、`tools`側を使わない限りバンドルに含まれない。`examples/`は開発用サンドボックスで、公開ライブラリには含まれない。

## コマンド

- `npm run dev` — `examples/`を対象にVite開発サーバーを起動する（`vite.config.ts`で`root: 'examples'`、ポート2222）。
- `npm run build` — `tsc`（型チェックのみ、`noEmit: true`）→`vite build`（コアライブラリビルド、エントリ`src/index.ts`、フォーマットes/cjs/umd、`vite.config.ts`）→`vite build --config vite.tools.config.ts`（toolsライブラリビルド、エントリ`src/tools.ts`、フォーマットes/cjsのみ）。両ビルドとも`lil-gui`/`jszip`はexternal化。
- `npm run build:types` — `rollup -c rollup.dts.config.js`。`rollup-plugin-dts`が`src/index.ts`/`src/tools.ts`を直接読み込んで型を抽出・バンドルし、`dist/spinnergl-lib.d.ts`/`dist/spinnergl-lib.tools.d.ts`を生成する（`tsc`による個別`.d.ts`出力や`dist/types`という中間ディレクトリは経由しない）。
- `npm test` — Jestの全テストを実行（`ts-jest`、`testEnvironment: 'node'`）。
- `npm run test:watch` — Jestをwatchモードで実行。
- 単一テストファイルの実行: `npx jest tests/math/MathUtilityTest.ts`（`tests/`配下の任意のパスを指定可能）。
- `npm run lint` / `npm run lint:fix` — ESLint（`eslint.config.mjs`）でチェック/自動修正する。
- `npm run format` / `npm run format:check` — Prettier（`.prettierrc.json`/`.prettierignore`）で整形/整形チェックする。
- `package.json`には`npm run dev:lib`もあるが、参照先の`src/libs/vite.config.ts`がこのリポジトリに存在しない。現状壊れているスクリプトとして扱うこと。

ESLint/Prettierは`glspinner-linter`スキルにより導入済み（`eslint.config.mjs`/`.prettierrc.json`/`.prettierignore`）。何を機械的にカバーしていて何をカバーしていないかの詳細は`.claude/rules/general.md`「この文書について」節を参照（要点: 命名規則の一部のみを機械強制しており、規約の大半は依然`.claude/rules/`が一次情報源）。

## アーキテクチャ

### レイヤー構成

```
src/app/            BaseApplicationのライフサイクル（preload → setup → Sceneループ）
src/scene/core/      Scene（rAFループ）、SceneGraph、SceneNode階層
src/scene/transform/ Transform（位置・回転・スケール、遅延ワールド行列再計算）
src/scene/camera/    Camera（透視/正投影）
src/scene/material/  BaseMaterial + 具象マテリアル群
src/scene/mesh/      BaseMesh + 具象メッシュ群
src/scene/light/     ライトのデータオブジェクト
src/scene/audio/     AudioOutput + 差し替え可能なAudioInputOperationソース群
src/scene/renderer/  RendererContext, flow/, pipeline/, postEffect/, context/（詳細は後述）
src/scene/factory/   MaterialFactory（Geometry/MeshはFactory化されておらず直接インスタンス化する）
src/input/           InputHub配下のKeyboard/Mouse/Midiデバイス
src/webgl/gl/        WebGL2の薄いラッパー層（Shader, Buffer, FBO, Geometry, Texture, Font, Uniform, Attribute）
src/math/, src/color/  Vector/Matrix/Quaternion と Color の値型・計算ユーティリティ
src/tools/           Recorder（フレームキャプチャ）と lil-gui コントローラー群
```

アプリケーションは`BaseApplication`を継承し`setup`/`update`/`draw`を実装する（`examples/sample.ts`参照）。`BaseApplication.start()`が`preload()` → `setup()` → `Scene.start()`の順に実行し、以後`Scene`が`requestAnimationFrame`で全体を駆動する。

### レンダリングパイプライン（このコードベースの中核）

3つの層があり、それぞれ下位層への直接参照ではなくスロット/タグを介して意図的に疎結合になっている:

```
SceneRendererPipeline  （1フレームを統括: 不透明パス → ポストエフェクト → 最終ブリット → オーバーレイパス）
 └─ RendererFlowOperation[]   （StandardSceneRendererFlow / PostEffectRendererFlow / FinalBlitRendererFlow）
      └─ ShaderPassOperation  （BaseShaderPass派生の各ポストエフェクトパス）
           └─ RenderTargetOperation （RenderTarget / CustomRenderTarget / ScreenRenderTarget / PingPongRenderTarget）
```

- `RenderTag`（`BACKGROUND/OPAQUE/EMISSIVE/TRANSPARENT/DISTORTION/OVERLAY/ALL`）が各パスの描画対象ノードを決める。現状配線されているのは`OPAQUE`と`OVERLAY`のみ。`RendererContext.setActivateRenderTag()`と`SceneNode.shouldDraw()`がこのフィルタを実現している。
- `RenderTargetRegistry`は`RenderTargetSlot`（`CURRENT_FRAME`, `TEMP_FRAME_BUFFER`, `PREV_FRAME`, `HALF_RES_BUFFER`, `BRIGHT_PASS_BUFFER`, `BLOOM_RENDER_TARGET`, `PINGPONG_TEMP_BUFFER`）をキーにした`RenderTargetOperation`の`Map`プール。各パスは互いへの参照を持たず、このプールからスロット指定で取り出す。
- `SceneRendererPipeline.render()`は2枚のRT（`readRT`/`writeRT`、各段の後にswap）を有効なポストエフェクトチェーンに通すping-pong方式。無効化された`PostEffectRendererFlow`は`gl.blitFramebuffer`でシェーダパスをバイパスするので、エフェクトのON/OFF切り替えがread/write連鎖の整合性を崩さない。
- `RendererContext`はフレーム単位のハブ: カメラ・ライト・`GlobalUniforms`のUBO（view/projection/time/resolution/mouseを`ShaderUniformBuffer`でパック）・現在のシェーダプログラム（無駄な再バインド防止用）・RTレジストリを持つ。
- パイプライン自体はアプリ側が`setup()`内で`addSceneRendererFlow`/`addPostEffectFlow`/`addFinalBlitFlow`を使って組み立てる。固定のデフォルトチェーンは無い（`examples/sample.ts`はBloom→Bright→横Blur→縦Blur→GrayScale→Mosaic→RGBShift→Glitchという例）。

### `XxxOperation` + `BaseXxx` パターン

多くのサブシステムが「インターフェースで契約を定義 → 抽象`BaseXxx`が共通実装を提供 → 具象クラスが差分のみ実装」という構成を取る（Application, Mesh, Material, Geometry, Buffer, RenderTarget, RendererFlow, ShaderPass, Deviceなど）。**このパターンは全ファミリーに一律に適用されているわけではない**——ファミリーごとに異なる形で標準形から外れている例が複数ある。触る前に「このパターンだろう」と決め打ちせず、`.claude/rules/`配下の該当ファイルを先に読むこと（横断的な命名・フォーマットは`general.md`、パターンそのものと例外一覧は`operation-base.md`、それぞれのクラスファミリー固有の規約は`material.md`/`device.md`/`node.md`/`mesh.md`/`pipeline.md`/`pass.md`/`flow.md`/`buffer.md`/`geometry.md`/`render-target.md`/`vector-matrix.md`）。

### 気づきにくい挙動

- `LightFactory.ts`は存在するが中身が空。`MidiDevice`はMIDIメッセージを受信するが`isDown`/`isPressed`/`isReleased`は`false`固定のスタブ。
- 一見バグに見えるが実は意図的な規約であるもの（等価比較演算子`==`/`===`の混在、JSDocが一切無い、無効化したコードは削除せずコメントアウトで残す、`Geometry`/`Mesh`が`Material`と違いFactory化されていない、等）が複数ある。詳細は`.claude/rules/general.md`と`.claude/rules/operation-base.md`にカタログ化してあるので、「矛盾している」ように見えるコードを直す前に必ず確認すること。

## 編集範囲と作業分担（2026-12改訂）

glspinnerのライブラリ本体に関わるコード——シェーダー（`src/webgl/shader/`配下の`.vert`/`.frag`）、`src/`配下のTypeScript全般（`src/app/`, `src/scene/`, `src/webgl/gl/`, `src/input/`, `src/math/`, `src/color/`, `src/tools/`）、および`examples/`配下——は、**ユーザー自身がその内容を理解している状態を保つ**ことを目的に、Claude Codeが編集してよい範囲を下記の3区分で管理する。コードの巧拙とは無関係の運用ルールである。

理解の手段は「自分で全部タイプする」ことに限らず、**小さな単位に分けた変更をユーザーがレビューして説明できる状態になる**ことも含む。手作業での書き写しは時間効率が悪く、一方で全部を丸投げすると理解が失われるため、その中間として「作業の性質で書き手を分ける＋PR/コミットを細かくしてレビューで理解する」運用を取る。

### 原則: 設計判断はユーザー、Claudeは「決まったものを書く」

- 区分に関わらず、新しいアルゴリズム・データ構造・アーキテクチャ上の判断は**ユーザーが持つ**（`glspinner-design`で詰め、必要なら`design/`配下へ残す）。Claudeが実装の途中で未決定の判断に行き当たった場合は、その場で決めずに手を止めてユーザーに確認する。
- `src/`/`examples/`を編集する前に、Claudeはそのタスクが下記のどの区分かを提示し、**ユーザーの明示の同意**（「この区分で進めてOK」に類するもの）を得る。会話の流れからの暗黙の推測では発動しない。同意はタスク（PR）単位で、別タスクには持ち越さない。
- 区分の判断に迷う場合は、ユーザーが書く側（C寄り）に倒す。

### 3区分

| 区分 | 対象 | 典型例 | 書き手 | レビューの仕方 |
|---|---|---|---|---|
| **A. 機械的作業** | 挙動・設計を変えない、または変更内容が一意に決まる作業 | リネーム、型のリファクタリング、インデックスのInt32化、disposeの連鎖、毎フレームの`new`削減、既存パターンの単純適用（例: `Plane.ts`の`setUpBuffers()`を新規ジオメトリへ）、レビューで合意済みの数行の修正 | Claude | 軽く確認（差分が意図通りか） |
| **B. 設計が確定した実装** | 設計（構造・責務・主要なデータ構造）は会話や`design/`で合意済みで、それを実装に落とす作業 | 合意済みの描画リスト（Extract→Sort→Submit）の骨組み、BufferGeometry化、Render Graphの合意済みAPIの実装 | Claude | **深く読む**。PR説明の「読みどころ」に沿って読み、読んだ後にユーザーが自分の言葉で説明し直し、Claudeが理解の穴を指摘する |
| **C. 学びの核心** | WebGL/CGの概念そのものを理解するための実装 | シャドウマップ、レイマーチング（Object Space Raymarching）の数式、パストレーサーのサンプリング、ボリューメトリックの積分 | ユーザー | Claudeはレビュー・ヒント・参考資料の提示に回る。骨組みだけをClaudeが用意し核心部分を`// TODO(自分)`として残す「穴埋め」形式も、ユーザーが望めば可 |

Claude Codeが区分に関係なく常時編集してよいのは以下（同意の手続き不要）:
- テストコード（`tests/`配下）
- Vite設定関連ファイル（`vite.config.ts`, `vite.tools.config.ts`等）
- JSON設定ファイル（`package.json`等）
- Markdownファイル（`README.md`, `.claude/CLAUDE.md`, `.claude/rules/`配下、`design/`配下等）

コードを直接編集しない形の支援——設計相談、コードレビュー、実装方針の提案、Notion等外部ドキュメントへの記録、`glspinner-design`/`glspinner-review`/`glspinner-task-discovery`のような分析系スキルの実行——はこの制限の対象外。

### PRとコミットの単位

- `src/`/`examples/`の変更は**ブランチを切ってPRにする**（`main`へ直接コミットしない）。コミット・push・PR作成はユーザーの指示があったときに行う。
- **1PR＝1つの関心事**。差分は**200〜400行程度**を目安とし、超えそうなら分割する（依存関係があるならPRを積み重ねるstacked PRにする）。
- **挙動を変えない変更と挙動を変える変更を同じPRに混ぜない**（前者は「壊していないか」、後者は「何がどう変わったか」と読み方が違うため）。区分Aの準備リファクタリングは、区分B/Cの本体PRより先に独立したPRで出すのが基本。
- 機能単位でPRが大きくなる場合は、コミットを次の順で細かく分け、PRを「読める物語」にする:
  1. 型・インターフェース追加（中身なし）
  2. 準備のリファクタリング（挙動変化なし）
  3. 核心ロジック
  4. 既存コードへの配線
  5. `examples/`・テスト
- **各コミットは`npm run build`の型チェックが通り、`npm run dev`で動く状態**にする（コミット単位で動作確認でき、`git bisect`も使えるように）。
- 細かく分けると全体像がばらけるため、一連のPR列は`design/`配下の設計ドキュメントまたはNotionのタスクを「地図」とし、各PRがその地図のどの部分かを示す。

### PR説明テンプレート

WebGL依存部分はユニットテストが無いため、レビューの補助としてClaudeが作るPRには毎回以下を書く:

```markdown
## 目的
（対応する design/*.md や Notionタスク）

## 区分
A / B / C

## 読む順番
1. path/to/file.ts:行 — 何を見るか
2. ...

## 読みどころ（区分Bでは必須）
- 設計のどこが実装のどこに対応するか、注意して読むべき箇所

## 挙動変化
なし / あり（何がどう変わるか）

## 確認方法
`npm run dev` で何が見えれば正しいか（可能ならスクリーンショット）
```

### 変更履歴

- 2026-08: 当初は`src/`配下の直接編集を全面禁止していたが、「設計判断は会話で固まっているのに、確定した内容をユーザーが手で書き写すだけの往復」でテンポが悪化したため、「新規の設計判断を伴わない機械的反映」かつ「ユーザーの明示の同意」がある場合に限り直接編集を許可した（`examples/`も同条件）。
- 2026-12: 手作業での修正は時間効率が悪い一方、丸投げは理解を損なうため、作業をA（機械的）/B（設計確定済みの実装）/C（学びの核心）の3区分に分け、Claudeが書く範囲をBまで広げた。その代わり、PR/コミットを細かくしてユーザーがレビューで理解する運用（PR粒度・コミット順・PR説明テンプレート）を明文化した。2026-08の例外条件は区分Aにほぼそのまま引き継がれている。

## プロジェクト固有のClaude Codeスキル

`.claude/skills/`・`.claude/commands/`配下に、このプロジェクトの定型作業向けカスタムスキル/コマンドがある: `glspinner-context`（共通の下準備、設計・規約コンテキストの収集）、`glspinner-design`、`glspinner-implement`、`glspinner-test`、`glspinner-review`、`glspinner-tidy`（意味を変えない機械的整形のみ）、`glspinner-document`、`glspinner-reading`、`glspinner-task-discovery`（既知ギャップの棚卸し）、`glspinner-ideation`（アイディア発想。発想ロジック本体はcommand `glspinner-ideas` に切り出されており`glspinner-notion-tasks`と共有）、`glspinner-notion-tasks`（発想したアイディアをユーザーが選んだ分だけNotionの「✔️ タスク管理」DBにタスク登録する）、`glspinner-retro`（技術的な壁打ち・振り返りを見出し+箇条書きに整理してNotionの「📝 振り返り」DBへ記録する）、`glspinner-conventions`（`.claude/rules/`を管理）。該当する作業ではその場しのぎではなくこれらのスキルを優先して使うこと。

思考フェーズを担当する`glspinner-design`/`glspinner-review`/`glspinner-ideation`/`glspinner-task-discovery`/`glspinner-conventions`は、frontmatterで`model: opus`を指定し、本文の手順0で`EnterPlanMode`を呼んでプランモードに入る（`glspinner-conventions`のみ、規約ドキュメントの構造判断を伴う場合に限る条件付き）。

## テストに関する注意

- テストは`tests/`配下に`src/`のディレクトリ構造をミラーして置かれ、`XxxTest.ts`という命名（`Xxx.test.ts`ではない）で、相対パスでimportする（`jest.config.ts`の`@/`エイリアスは定義されているが既存テストでは使われていない）。
- 現状テストがあるのは純粋なロジックのみ（`tests/math/`, `tests/color/`, `tests/scene/`の1ファイル）。WebGLコンテキストに依存するコード（`webgl/gl/`, `scene/renderer/`）はユニットテストが無く、`testEnvironment: 'node'`下では意味のあるテストが書きづらい。そちらはアプリを実際に動かして検証すること。

## 既知の未解決事項（READMEより）

- マテリアルとジオメトリの関係性を精査する必要がある。立方体など描けるジオメトリの種類を増やしたい。ライティングは作業中。
- その後の予定: インスタンシング。
- 未解決の課題: 現状のUBOのまとめ方が適切か。MIDIコントローラーの設計（チャンネル定義、操作への処理紐づけ、LED制御）が固まっていない。
