# glspinner 設計思想（なぜこう作るか）

> 他の`.claude/rules/`ファイルが「既存コードがどう書かれているか（規約）」を記録するのに対し、このファイルは「なぜそう作るのか／これから何を基準に設計判断するか」を記録する。`glspinner-design`/`glspinner-review`/`glspinner-ideation`は、ファミリー別ファイルより先にこのファイルで方向性を確認すること。
> 初版: 2026-12-07。src/全体の読み直しと、Notion「glspinner改良タスク」「🔧 技術課題」DBの棚卸しを元に作成。
> 2026-12-12: `main`の`f33d629`（`LitMaterial`統一・`SpotLightNode`追加まで）の`src/`に追随。

## 1. 目指すライブラリ像

| # | ゴール | 設計上の含意 |
|---|---|---|
| G1 | **BlenderのGeometry Nodes的な表現をコードで再現**（コードで生成したジオメトリ・シェーダーの組み合わせでシーン/エフェクトを作る） | ジオメトリは「固定形状クラス」ではなく**任意の名前付き頂点属性を持つデータ**として扱えること。生成→変形→インスタンス化→合成を連鎖できること。シェーダー断片（ノイズ等）を部品として再利用できること |
| G2 | **p5.js / Processing / openFrameworks並みに簡単に書ける** | `setup()`/`draw()`だけで絵が出ること。フレームワークが毎フレームの定型（ノード更新、ライト収集、UBO転送、リサイズ追従）を自動で行うこと |
| G3 | **デモシーン（64KBイントロ）に使える** | 使わない機能がバンドルに入らない（tree-shakeできる）こと。外部アセットに依存せずメモリ上で生成できること。音（シェーダーオーディオ）と映像が同一タイムラインで同期すること |
| G4 | **ライティング、シャドウマップ、ディファード、パーティクル、流体などが書ける** | 1フレーム内で「別カメラ・別シェーダー・別出力先」のパスを複数宣言できること。浮動小数点RT・MRT・深度テクスチャ・GPGPU（ping-pong/Transform Feedback）が一級市民であること |
| G5 | （横断）**作者自身が理解しながら育てる練習用ツール** | 抽象化は「理解できる薄さ」を保つ。ブラックボックスな自動化より、明示的に組み立てられる低レベルAPIを先に作り、その上に糖衣を被せる |

**表現上の必須技法**（2026-12-08にユーザーが明言）: **Object Space Raymarching・パストレーシング・ボリューメトリック**。ロードマップの優先度はこの3つを基準にする。3つに共通する前提は「深度テクスチャ（メッシュとの前後合成）」「浮動小数点RT（サンプル・光の蓄積）」「ping-pong蓄積（GPGPU）」で、Object Space Raymarchingはさらにバウンディング形状の`modelMatrix`逆行列・カメラ位置をマテリアルへ渡す経路を要する（`LitMaterial.setUniform()`が`invMatrix`/`eyeDirection`を自己計算しているのと同じ流れで書ける）。

## 2. 現在コードに宿っている設計原則（暗黙→明文化）

既存コードから読み取れる原則。新規設計はまずこれらに沿うかを確認し、外れる場合は理由を`design/`に残す。

### P1. 契約 → 共通実装 → 差分（`XxxOperation` + `BaseXxx`）
差し替え可能なサブシステムは「インターフェースで契約、抽象基底で共通化、具象は差分のみ」。ただし規模の小さいファミリーではBaseを省く柔軟さも認める（詳細`operation-base.md`）。**このパターンは“拡張点がどこか”を示すためのもの**であり、目的は継承階層を作ることではない。

### P2. 疎結合はキー経由（Tag / Slot / ShaderKey）
パス同士・ノードとパス・マテリアルとシェーダーは直接参照せず、`RenderTag`・`RenderTargetSlot`・シェーダーファイル名キーで間接的につながる。部品の追加が既存部品の改修を要求しないための仕組み。

### P3. 組み立てはアプリ側で明示的に（固定チェーンを持たない）
パイプライン・ポストエフェクト連鎖・RTはアプリの`setup()`で組み立てる。ライブラリは「決め打ちの描画フロー」を持たない。→ 表現の自由度（G1/G4）を優先した判断。代償として定型コードが増える（G2と衝突、§4参照）。

### P4. フレーム状態は`RendererContext`に集約し、オブジェクト固有値は引数で渡す
2026-07のリファクタで確立。共有可変辞書（旧`globalUniforms`）が1フレーム遅延バグを生んだ反省から、**「全員が読む値＝Context（UBO）」「その描画だけの値＝関数引数」**を分ける。新しいデータの置き場所を決めるときの第一原則。

### P5. WebGLは薄く包む（1クラス1GLオブジェクト）
`ShaderProgram`/`GeometryBuffer`/`RenderTarget`/`VertexArray`などは1つのGLオブジェクトのライフサイクルを包むだけで、隠れた状態管理をしない。ステート管理を行う層はその上（Mesh/Pass/Pipeline）に置く。

### P6. GLSLはファイル単位、ファイル名がキー
`src/webgl/shader/*.vert|frag`は自動ロードされ、ファイル名がキーになる。TS側のコード変更なしにシェーダーを足せる反面、共通部分（`GlobalUniforms`等）はコピーで増えている（`shader.md`）。

### P7. コアと開発ツールの分離
`index.ts`（コア）と`tools.ts`（lil-gui/jszip依存）を分け、開発用依存を本番バンドルに入れない（`application.md`）。G3（サイズ制約）へ向けた最初の一歩。

### P8. 未完成を隠さない
無効化コードはコメントアウトで残し、未実装メソッドは`throw`で明示する。規約の揺れは統一せず記録する（`general.md`）。「どこが未完成か」がコード上で読めることを重視している。

## 3. ゴールに照らした構造的ギャップ（2026-12時点）

詳細な一覧と優先度は会話でまとめたレビュー（Claude Artifact「glspinner 設計レビュー」）を参照。ここには**設計判断に効く構造的なもの**のみ記録する。

1. **ジオメトリが固定レイアウト**（G1）: `GeometryBuffer`はposition/color/normal/uvの固定順インターリーブ、各具象クラスが`setUpBuffers()`をコピペし、属性ロケーションを**マテリアルから受け取って**VAOに焼き込む。→ 任意属性・インスタンス属性・動的更新ができず、同じジオメトリを別シェーダーで描くとロケーション不一致が起き得る。インデックスが`Int16Array`（符号付き）で**32,767頂点が上限**。
2. **1マテリアル = 1シェーダープログラム固定**（G4）: シャドウ（深度のみ）、ディファード（G-buffer書き込み）、ID描画など「同じメッシュをパスごとに別シェーダーで描く」概念が無い。カメラも`RendererContext`に1つだけで、ライト視点パスが書けない。現状`PhongMaterial`/`GouraudMaterial`はどちらも中身が空のクラスで、共通の中間抽象クラス`LitMaterial`を継承し、違いは`MaterialFactory`で渡すシェーダーキー（`phongLighting`/`gouraudLighting`）だけになっている——つまり「シェーダーのバリアント」をクラスの違いで表している状態で、バリアント機構（§4-4）が入ればこの2クラスは1つのマテリアル＋バリアント指定にまとめられる。
3. **描画パスの記述場所が無い**（G4）: `design/render-graph.md`で提案済み。ping-pongハードコード、手動RT確保、未配線の`RenderTag`はすべてこの症状。
4. **GLステートが各`Mesh.draw()`に散在**（G4）: 深度/ブレンド/カリングをメッシュが毎回直接`gl.enable`する。透明物ソートやパス単位のステート指定ができない。
5. **シェーダーの部品化手段が無い**（G1/G3）: `#include`相当が無く、`GlobalUniforms`は14ファイルにコピー。ノイズ関数ライブラリ・ライトUBO・関数合成をやるには前提になる。
6. **フレームワークが定型を肩代わりしていない**（G2）: ノード`update()`の走査、ライト収集、`updateGlobalUniformValues`/`bindGlobalUniforms`、リサイズ追従をアプリの`update()`/`draw()`が毎回書いている（`examples/sample.ts`）。
7. **全部入りの起動**（G3）: `BaseApplication`のコンストラクタが`AudioContext`/`InputHub`/全Loaderを無条件生成し、`loadCommonShaders()`が全シェーダーをバンドル・コンパイルする。canvas idも`'webgl-canvas'`固定。静的シングルトン（`MaterialFactory`等）もtree-shakeと複数インスタンスを阻む。
8. **GPGPU向けリソースが未整備**（G4）: 浮動小数点テクスチャのアップロード経路（DataTexture）が無く、`CustomRenderTarget`は`EXT_color_buffer_float`の確認なしに`RGBA16F`を使い、`NORMAL`アタッチメントはWebGL2で描画不可な`RGB16F`を使っている。
9. **ライトの受け渡しが描画ごと・名前ごと**（G4/§4-5）: `LitMaterial.setUniform()`がメッシュを1つ描くたびに、ライト種別ごとの`filter`配列生成、`directionalLights[i].direction`のような**uniform名の文字列生成→`Map`検索**、`new ShaderUniformValue`・`toVector4()`を行う。コストが「メッシュ数×ライト数」に比例する。ライト上限もTS側（`LightConstants.ts`の`MAX_DIRECTIONAL_LIGHTS`/`MAX_POINT_LIGHTS`=8、Spot用の定数は無い）とGLSL側（`phongLighting.frag`/`gouraudLighting.vert`の`#define MAX_*_LIGHTS`）に二重定義されている。また種別ごとのライトが0個のときは早期returnで`*LightCounts`を更新しないため、前フレームまでの値がプログラムに残る（ライトを動的に削除すると残像が出得る）。→ ライトのUBO化（フレーム1回の転送）で、コスト・二重定義・状態残りをまとめて解消する方向。

## 4. これからの設計判断の基準

新機能・リファクタを設計するときは以下で判断する。原則同士が衝突したら上にあるものを優先する。

1. **二層API**: まず「明示的に組み立てられる低レベルAPI」（P3/P5の延長）を作り、p5風の簡易API（G2）はその上の**薄い糖衣**として別レイヤーに置く。簡易APIのために低レベル層へ暗黙の状態を持ち込まない。
2. **データはデータとして持つ**: 頂点・パーティクル・インスタンスは`TypedArray`＋属性記述子（名前・成分数・型・divisor）で表し、クラス継承で形を表現しない。Geometry Nodes的な合成（G1）は「属性を持つデータを変換する関数」の連鎖として設計する。
3. **シェーダーとの接点は名前と固定ロケーションで決める**: 属性は`layout(location = N)`の規約ロケーション、uniformブロックは名前付きUBO。ジオメトリがマテリアルに依存しない向きにする。
4. **パスは「何を読み・何に書き・どのビューで・どのシェーダーバリアントで描くか」を宣言する**: Render Graph（`design/render-graph.md`）を拡張し、パスごとにカメラ（ビュー）とマテリアルバリアント（depth-only / G-buffer / forward）を指定できる形にする。シャドウ・ディファードはこの上に乗せる。
5. **フレーム中にアロケーションしない**: `update()`/`draw()`の経路で`new`（`ShaderUniformValue`、行列、文字列連結、`filter`配列）をしない。値はキャッシュ済みのバッファへ書き込む（`out?`引数の流儀、`vector-matrix.md`）。
6. **opt-inで足す**: オーディオ・入力・GUI・共通シェーダー群は、使うときだけimport/生成される形にする。新機能は「使わない作品のバンドルサイズを増やさない」ことを確認する（G3）。
7. **GPUに置けるものはGPUに置く**: パーティクル・流体・大量インスタンスは状態をGPU（RT / Transform Feedback）に持ち、CPUは記述と起動のみ。
8. **時間の源は1つ**: 映像・音・録画は同じ`TimeSource`から時刻を得る（Notion「音シェーダー環境」①③と整合）。

## 5. 参考にする既存設計（レンダリングライブラリの設計思想とglspinnerの位置）

設計判断の際に「既存のどの思想に寄せるか」を名前で参照できるよう整理したもの。

### 5-1. glspinnerの現在の形を名前で言うと

**レイヤードアーキテクチャ上の、シーングラフ型（retained mode）フォワードレンダラ**。構造はThree.js系統に近い。ポストエフェクト連鎖は**Pipes and Filters**、アプリのライフサイクルは**フレームワーク型（制御の反転）**。クリーンアーキテクチャ／ヘキサゴナルではない（WebGL自体がドメインの中心であり、GLを「外側の詳細」として抽象化していない。GLの抽象化に意味が出るのはWebGL/WebGPUのマルチバックエンドを目指す場合のみ）。

コード中に現れる名前付きパターン:

| パターン | 該当箇所 |
|---|---|
| Skeletal Implementation（Effective Java） | `XxxOperation`+`BaseXxx`（P1） |
| Template Method | `BaseApplication.start()`、`BaseShaderPass` |
| Composite | `SceneNode`ツリー、`BloomShaderPass` |
| Strategy | `Scene`の`ClockOperation`、`AudioOutput.setInput()`、`Mesh`が持つ`Material` |
| Bridge（に近い） | `Mesh` = `Geometry` × `Material` |
| Simple Factory | `MaterialFactory`、`LightFactory` |
| Facade／Adapter | `InputHub`・`GuiUtility`／`webgl/gl`層、`ShaderUniformValue` |
| Null Object | `SceneRendererPipeline.finalBlitFlow`の初期値 |
| Monostate | `*GuiController`、`MaterialFactory` |
| Context Object | `RendererContext`（P4） |
| Game Loop／Update Method（Game Programming Patterns） | `Scene.run()`、`SceneNode.update()` |
| Double Buffer | ping-pong RT、`BaseDevice`の`prevInput`/`currentInput` |
| Dirty Flag | `Transform.isRequiredRecalculation` |
| Object Pool／Registry | `RenderTargetRegistry` |
| F-bounded polymorphism（CRTP） | `Vector<T extends Vector<T>>`、`Matrix<T>` |

### 5-2. 設計思想の軸ごとの比較

| 軸 | 主な選択肢（代表例） | glspinnerの現状 | 寄せる方向 |
|---|---|---|---|
| 描画モデル | Immediate mode（p5.js, Processing, raylib）／Retained mode（Three.js, Babylon.js, OSG） | Retained | Retainedを維持し、その上にImmediate風のsketch APIを糖衣として被せる（G2、§4-1） |
| GPU APIの包み方 | 薄いヘルパー（twgl.js）／ステートレスな描画コマンド・PSO（regl, sokol_gfx）／コマンドバッファ＋ソートキー（bgfx）／RHI（Unreal, wgpu） | 薄いヘルパー寄り。GLステートは各`Mesh.draw()`に散在 | regl/sokol風に「ステートを描画コマンド・パイプライン宣言に含める」。WebGPUの思想（パイプライン＋バインドグループ）への橋渡しにもなる（§3-4） |
| フレームの記述 | 固定パス（Three.js WebGLRenderer＋EffectComposer）／Render Graph・Frame Graph（Frostbite GDC2017, Unreal RDG, Unity SRP, Bevy） | 「シーン→ポストエフェクト連鎖→ブリット」固定 | Render Graph（`design/render-graph.md`）。Forward/Deferred等のライティング方式もその上で差し替える（G4、§4-4） |
| シーンと処理の組織化 | OOP＋シーングラフ（Three.js, OSG）／ECS・データ指向（Bevy, Unity DOTS, flecs）／Extract方式（Bevyのextract→prepare→queue→render） | OOP＋シーングラフ | ECSまでは振り切らない。ライト収集・描画リスト作成をExtract的な1ステップとしてライブラリ側に集約する（§3-6） |
| シェーダーの組み立て | 手書きのみ（ShaderToy系）／`#include`チャンク（Three.js ShaderChunk, glslify）／Uber shader＋バリアント（Unity keywords, Unreal permutation）／ノードマテリアル（Three.js TSL, Unreal Material Editor, Blender Shader Nodes） | 手書きのみ（ファイル単位） | `#include` → バリアント（depth-only/G-buffer） → 関数合成・ノード化、の順に段階を踏む（G1、§3-5） |
| サイズ制約（デモシーン） | 抽象化最小・全手続き生成・Shader Minifier/Crinklerで削る | 全部入りの起動 | コア層を小さく保ち、機能をopt-inで積む（G3、§4-6） |

### 5-3. 目標とするレイヤー構成

上の比較を§4-1（二層API）に当てはめた、目標とするレイヤー構成。現状は「シーングラフ」と「webgl/gl」が厚く、その間（コマンド層・Render Graph）と上（sketch API）が欠けている。設計レビュー対応タスク（Notion）のP0〜P2はおおむね「間の層を作る」、P3は「上の層を作る」タスクに対応する。

```
[sketch API]       p5風のImmediate風API（G2）               ← 薄い糖衣
[シーングラフ]     Retained mode、Extract的な定型の自動化   ← 現在の中心
[Render Graph]     パス・RT・ビュー・バリアントを宣言（G4）
[コマンド層]       regl/sokol風のステートレスな描画コマンド＋BufferGeometry（G1/G4）
[webgl/gl]         1クラス1GLオブジェクトのラッパー（現状維持、P5）
```

## 6. 関連ドキュメント

- `operation-base.md` — P1の詳細と例外
- `pipeline.md` / `flow.md` / `pass.md` / `render-target.md` — P2〜P4の現状
- `geometry.md` / `buffer.md` — §3-1の現状
- `shader.md` — P6と§3-5の現状
- `design/render-graph.md` — §4-4の土台となる提案
- `design/canvas-size-single-source.md` — G2（`createCanvas()`相当API）の提案

## 7. 既知のルール文書の陳腐化（2026-12-12時点で確認、未修正）

次回`glspinner-conventions`で反映すること。

- `geometry.md`: 「`Box`は未実装」→ `Box.ts`は実装済み（uv込み、`examples/sample.ts`で使用中）。
- `material.md`:
  - 構成一覧に中間抽象クラス`LitMaterial`が無い。現在は`BaseMaterial`→`LitMaterial`（abstract）→`PhongMaterial`/`GouraudMaterial`（いずれも中身が空）の3段構成（`application.md`の`BaseApplication`→`RecordingApplication`と同種の中間抽象層）。
  - 「`PhongMaterial`の自己完結化」節は`context.getLights().at(0)`の単一ライト前提で書かれているが、現在は`LitMaterial`がDirectional/Point/Spot各最大8灯＋Ambient合算を構造体配列uniformで送る。`shininess`をコンストラクタ引数＋`setShininess()`で持つ。
  - 「`GouraudMaterial`はライトをコンストラクタ引数＋setterで保持する（意図的な保留）」→ 解消済み。`GouraudMaterial`も`LitMaterial`経由で`context.getLights()`を使い、`MaterialFactory.gouraudMaterial(shininess)`のシグネチャに変わった。
  - 「`LightFactory`は空ファイル」→ `LightFactory.light()`実装済み（`general.md`・`.claude/CLAUDE.md`「気づきにくい挙動」にも同じ古い記述がある）。
- `node.md`: 構成一覧に`AmbientLightNode`/`SpotLightNode`が無い。`SpotLightNode`は`Transform.getForwardVector()`（基準前方向`(0,0,-1)`を回転）で向きを、`innerConeAngle`/`outerConeAngle`でコーンを表す。`LightNode`は`update()`/`draw()`で子ノードへ中継する実装を持つ。
- `node.md`（`Transform`節）: `getRotation()`/`getForwardVector()`が追加され、`Transform`のメソッドから`public`修飾子が外れた（`general.md`「未解決・揺れがある事項」2番の`public`明示/省略の揺れに関係）。
- `shader.md`: `phongLighting.frag`/`gouraudLighting.vert`が`PointLight`/`DirectionalLight`/`SpotLight`構造体と`#define MAX_*_LIGHTS 8`による複数ライト対応になったことが未反映。
- `pipeline.md`: 「`setLights()`の呼び出し元が存在しない」→ `examples/sample.ts`の`update()`から呼ばれている（ライブラリ側からは依然無い）。

## 変更履歴

- 2026-12-07: 初版作成。
- 2026-12-08: 「5. 参考にする既存設計」を追加（現在の形を名前付きアーキテクチャ・パターンで整理、レンダリングライブラリの設計思想を軸ごとに比較、目標レイヤー構成）。以降の節番号を繰り下げ。
- 2026-12-12: 最新`main`（`LitMaterial`統一・複数ライト対応・`SpotLightNode`追加）に追随。§1に表現上の必須技法、§3-2に`LitMaterial`によるバリアントのクラス表現、§3-9（ライトの受け渡しが描画ごと・名前ごと）を追加し、§7の陳腐化リストを更新。
