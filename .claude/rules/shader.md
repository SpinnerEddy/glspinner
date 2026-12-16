# GLSLシェーダー規約（`src/webgl/shader/`）

`src/webgl/shader/*.vert`/`*.frag`配下、24ファイル。他のファミリー（`~Material`, `~Device`等）と違い`XxxOperation`+`BaseXxx`というTypeScriptのクラス構造は存在しない（GLSLソースファイルの集合のため）。ユーザーの指示により独立したファミリーファイルとして扱う。共通する構成・命名パターンと、コピペで増えた結果生じた「揺れ」の両方を正直に記録する。

## 対象範囲

`ShaderLoader.loadCommonShaders()`（`src/webgl/gl/ShaderLoader.ts`）が`import.meta.glob('@webgl/shader/*.vert', ...)`/`import.meta.glob('@webgl/shader/*.frag', ...)`で自動ロードする、ライブラリ本体のシェーダー群のみが対象:

```
default / unlit / texture / framebuffer / text
gouraudLighting / phongLighting
grayScale / mosaic / rgbShift / glitch / blur / bright / compose
```

各名前に`.vert`/`.frag`のペアがある（14組28ファイル中、`default`/`unlit`は`.frag`が同一内容）。

**`examples/shader/`配下（`audio`/`sessions`/`spinner`/`ubotest`の4ペア）は対象外**。これは単なる恣意的な線引きではなく、コード上の実際の境界と一致する——`examples/shader/`のシェーダーは上記の自動ロードには載らず、`examples/sample.ts`側で`shaderLoader.loadShaderFromSource(key, vertSource, fragSource)`により個別に読み込まれる別カテゴリ（開発用サンドボックスの実験的な書き方が許容されている）。新規にライブラリ本体のシェーダーを追加する場合は`src/webgl/shader/`に置き、`examples/`配下の書き方を手本にしない。

## 共通テンプレート（24ファイル中22ファイルがほぼ準拠）

`layout(std140) uniform GlobalUniforms`ブロックは14本の`.vert`全てが使っている（2026-07の「Material/Mesh Uniform受け渡し方式の統一リファクタ」で`gouraudLighting.vert`/`phongLighting.vert`もこのブロックを使う形に書き換えられ、以前あった「使わない構造的な例外」は解消済み。下記「揺れ・例外」参照）。このうち12本（`gouraudLighting`/`phongLighting`を除く全て）は、以下がバイト単位で完全一致している（`unlit.vert`が典型例）:

```glsl
#version 300 es

layout(std140) uniform GlobalUniforms { // binding = 0 を削除
    mat4 viewMatrix;
    mat4 projectionMatrix;
    float time;
    vec2 resolution;
};

in vec3 aPosition;
in vec4 aColor;
in vec2 aUv;

out vec4 vColor;
out vec2 vUv;

uniform mat4 modelMatrix;

void main(void){
    vColor = aColor;
    vUv = aUv;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(aPosition, 1.0);
}
```

`// binding = 0 を削除`というコメントは全12ファイルにそのままコピーされている、過去の実装（明示的に`binding = 0`を書いていた頃）の名残とみられる注記。意味は無くなっているが削除されずに引き継がれている（`general.md`「無効化したコードは削除せずコメントアウトで残す」運用と同種の扱いと考えられる）。

`.frag`側の典型例（`texture.frag`）:

```glsl
#version 300 es
precision highp float;

in vec4 vColor;
in vec2 vUv;

uniform sampler2D tex;

out vec4 outputColor;

void main(void){
    vec4 texColor = texture(tex, vUv);
    outputColor = vColor * texColor;
}
```

共通する骨格:

- 1行目`#version 300 es`。fragmentのみ2行目に`precision highp float;`（vertexには書かない）
- `in`（attribute/varying）→ 必要なら`layout(std140) uniform GlobalUniforms`ブロック → 個別`uniform` → `out` → （必要ならヘルパー関数）→ `main()`、という宣言順
- インデントは4スペース
- `void main(void){`（`(void)`を明記し、`)`と`{`の間に空白を入れない）
- brace styleはK&R（開き括弧は同じ行）

## 共通チャンクと前処理（`#include` / `#define`）

2026-12に`ShaderPreprocessor`（`src/webgl/gl/ShaderPreprocessor.ts`）を導入し、`GlobalUniforms`ブロックの定義は`src/webgl/shader/chunk/globals.glsl`の1箇所になった。各シェーダーは`#include "globals"`と書く（本ファイル内で「ブロックの完全一致コピー」と書いている箇所・コード例は、この1行に置き換わっている）。

- `src/webgl/shader/chunk/*.glsl`は`ShaderLoader`が自動で登録する。ファイル名（拡張子抜き）がチャンク名になる
- 利用者側のチャンクは`shaderLoader.registerShaderChunk(name, source)`で足せる
- 同じチャンクは1シェーダーにつき1回だけ展開される（チャンク同士が同じチャンクをincludeしてもよい）
- `#define`は`loadShaderFromSource`/`loadShaderFromPath`の末尾の引数`defines`で渡し、`#version`の直後に入る
- `import x from './foo.frag'`は`vite-plugin-glsl`が先に`#include`を**ファイルパスとして**解決しようとするため、チャンクを使うシェーダーは`'./foo.frag?raw'`でimportする

### ポストエフェクト用の頂点シェーダー

ポストエフェクト用の`.vert` 8本（`blur`/`bright`/`compose`/`framebuffer`/`glitch`/`grayScale`/`mosaic`/`rgbShift`）は、本体が`#include "fullscreenVertex"`の1行だけ。頂点座標をそのままNDCとして出力し、`viewMatrix`/`projectionMatrix`/`modelMatrix`を使わないので、シーンのカメラに影響されない。対応する`~Material`も`modelMatrix`を送らない（第3引数は`_transform`）。新規ポストエフェクトもこの形に合わせる。

## 命名規則

- **attribute**: `aXxx`接頭辞（`aPosition`, `aColor`, `aUv`, `aNormal`）
- **varying**（vert→fragで受け渡す`in`/`out`）: `vXxx`接頭辞（`vColor`, `vUv`, `vPosition`, `vNormal`）
- **uniform**: 接頭辞なしのcamelCase（`modelMatrix`, `shiftOffset`, `brightThreshold`, `glitchCoef`, `mosaicSize`, `fontColor`, `smoothness`, `bloomStrength`, `lightDirection`, `eyeDirection`, `ambientColor`等）
- **fragmentの最終出力**: 変数名は必ず`outputColor`（`out vec4 outputColor;`）で統一されている

## ヘルパー関数の配置パターン

`uniform`宣言（またはGlobalUniformsブロック）と`main()`の間に、その`.frag`固有の計算を切り出したヘルパー関数を置くのが定型。新規にポストエフェクトを追加する際もこの位置に置く:

```glsl
// mosaic.frag
vec2 boxelUv(vec2 uv, float size){
    uv *= size;
    vec2 iPos = floor(uv);
    iPos /= size;
    return iPos;
}

void main(void){
    ...
}
```

同種の例: `text.frag`の`median()`、`compose.frag`の`toLinear()`/`toGamma()`、`glitch.frag`の`rand()`/`offset()`、`phongLighting.frag`の`calculateInvLight()`。

## このファミリー固有の揺れ・例外

24ファイルはコピー＆ペーストで増えてきた形跡が強く、以下の揺れが実際に残っている。修正するかどうかは別途判断するとして、まず存在を隠さず記録する。

1. **タブ混入**: `blur.frag`・`glitch.frag`にタブ文字が混入している。`glitch.frag`は同一ファイル内でタブとスペースが混在している（TS側の`UnlitMesh.ts`のタブ混入1箇所と同種の事例）。
2. **`main()`シグネチャの例外**: `blur.frag`だけ`void main() {`（`void`引数を省略し、`{`の前に空白がある）という書き方。他23ファイルは`void main(void){`。
3. **brace styleの例外**: `blur.frag`の`if`/`else`ブロックだけAllman style（開き括弧が次の行）。他のファイルはK&R styleで統一されている。
4. **ヘルパー関数のブレース前空白が不統一**: `functionName(){`（空白なし、例: `boxelUv()`, `rand()`）と`functionName() {`（空白あり、例: `median()`, `toLinear()`, `toGamma()`, `offset()`）が混在している。
5. **`const`と`out`の宣言順序が不統一**: `bright.frag`は`const vec3 brightCoef`を`out vec4 outputColor`より先に書いているが、ほぼ同種の輝度計算をする`grayScale.frag`は逆順（`out`が先）。
6. **末尾空白**: `glitch.frag`・`phongLighting.frag`に行末の余分な空白が残っている。
7. **バイト単位での完全重複**: `.vert`は14ファイル中12ファイル（`blur`/`bright`/`compose`/`default`/`framebuffer`/`glitch`/`grayScale`/`mosaic`/`rgbShift`/`text`/`texture`/`unlit`）が完全に同一内容。`.frag`も14ファイル中3ファイル（`default`/`gouraudLighting`/`unlit`）が完全に同一内容。スタイルの揺れではなくDRYの観点の指摘だが、`ShaderLoader`がファイル単位でしかロードしない設計（後述）と表裏一体の状態なので記録しておく。`gouraudLighting.vert`/`phongLighting.vert`は2026-07に`GlobalUniforms`ブロックを採用したことでこの12ファイルと構造的には近づいたが、`aNormal`を使う専用の`in`宣言・独自の`main()`本体を持つためバイト単位の完全一致グループには含まれない（下記「コード側の要件」参照）。

これらのうち1〜6はPrettier/lint相当のツールが無いことに起因する典型的な「機械整形すれば消える揺れ」、7は設計判断が絡む（軽々に一括修正すべきでない）事項。

**過去の例外について**: 以前はここに「`gouraudLighting.vert`/`phongLighting.vert`が`GlobalUniforms`ブロックを使わず`mvpMatrix`/`modelMatrix`を個別uniformとして受け取る構造的な例外」という項目があったが、2026-07の「Material/Mesh Uniform受け渡し方式の統一リファクタ」でこの2ファイルも他12本の`.vert`と同じ`GlobalUniforms`ブロックを使う形に書き換えられ、`mvpMatrix`という個別uniform自体が削除されたため、この例外は解消された（下記「コード側の要件」参照）。

## コード側の要件（規約ではなく実装上の制約）

以下はスタイルの好みではなく、崩すと実際に動かなくなる/意図通り配線されなくなる制約:

- **ファイル名がシェーダーキーになる**: `ShaderLoader.loadCommonShaders()`はファイル名（拡張子抜き）をそのままシェーダーキーとして使う（`blur.vert`+`blur.frag` → キー`"blur"`）。vert/fragはファイル名を一致させる必要があり、このキーは`MaterialFactory`側の生成メソッドが参照するキー名とも一致していなければならない。新規シェーダーを追加する場合、`ShaderLoader`側のコード変更は不要な代わりに、ファイル名の対応関係を崩さないよう注意する（`material.md`「Factoryとの関係」参照）。
- **`GlobalUniforms`はマジックストリング**: `src/webgl/gl/ShaderProgram.ts`の`createProgram()`が`gl.getUniformBlockIndex(program, 'GlobalUniforms')`という文字列リテラルで直接検索し、見つかった場合のみ`UniformBindingPoint.GLOBAL`へバインドする（`buffer.md`「UBO専用の`ShaderUniformBuffer`」節参照）。UBO経由でview/projection行列・time・resolutionを自動的に受け取りたい場合は、ブロック名を寸分違わず`GlobalUniforms`にする必要がある。2026-07までは`gouraudLighting`/`phongLighting`だけがこのブロックを持たず個別uniformで代替していたが、リファクタ後は14本の`.vert`全てがこの自動配線を利用する。

## 他ファミリーとの関係

- **`material.md`**: 各`.vert`/`.frag`ペアは対応する`~Material`（`UnlitMaterial`, `TexturedMaterial`, `GrayScaleMaterial`等）から`MaterialFactory`経由で生成・使用される。シェーダー側の`uniform`名は、対応する`~Material.setUniform()`が`transform`や自身のフィールド・固有ロジックから計算して設定する値の名前と一致していなければならない。
- **`buffer.md`**: `GlobalUniforms`ブロックの中身（`viewMatrix`/`projectionMatrix`/`time`/`resolution`の4つ）は`ShaderUniformBuffer`が毎フレーム転送するデータそのもの。シェーダー側でブロックのメンバー構成を変える場合は`RendererContext`側の`ShaderUniformBuffer`構成も合わせて変更する必要がある。
- **`pipeline.md`**: `RendererContext.bindGlobalUniforms()`が`UniformBindingPoint.GLOBAL`（binding=0）へバッファをバインドする側。シェーダー側の`GlobalUniforms`マジックストリングとペアで初めてグローバルUniformの自動配線が成立する。

## 変更履歴

- 2026-07-25: 「Material/Mesh Uniform受け渡し方式の統一リファクタ」（Notionタスク②）を反映。`gouraudLighting.vert`/`phongLighting.vert`が`GlobalUniforms`ブロックを採用し`mvpMatrix`個別uniformが削除されたことで、「揺れ・例外」節にあった「`GlobalUniforms`を使わない構造的な例外」を解消済みとして整理し、関連箇所（「共通テンプレート」節、「コード側の要件」節、「他ファミリーとの関係」節）を更新した。
- 2026-12-17: `ShaderPreprocessor`の導入（`#include`/`#define`）に伴い「共通チャンクと前処理」節を追加した。
- 2026-12-17: ポストエフェクト用の頂点シェーダーをNDC直描き（`fullscreenVertex`チャンク）に変更し、説明を追加した。
