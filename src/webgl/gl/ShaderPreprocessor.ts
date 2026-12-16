export type ShaderDefines = Record<string, string | number | boolean>;

export class ShaderPreprocessor {
    static process(source: string, chunks: Map<string, string>, defines: ShaderDefines = {}): string {
        const expandedSource = this.expandIncludes(source, chunks, new Set());
        return this.injectDefines(expandedSource, defines);
    }

    private static expandIncludes(source: string, chunks: Map<string, string>, includedChunks: Set<string>): string {
        return source.replace(/^[ \t]*#include[ \t]+"([^"]+)"[ \t]*;?[ \t]*$/gm, (_line, name: string) => {
            // 同じチャンクは1シェーダーにつき1回だけ展開する（二重定義と循環includeの防止）
            if (includedChunks.has(name)) return '';

            const chunk = chunks.get(name);
            if (chunk === undefined) {
                throw new Error(`Shader chunk "${name}" not found`);
            }

            includedChunks.add(name);
            return this.expandIncludes(chunk, chunks, includedChunks);
        });
    }

    private static injectDefines(source: string, defines: ShaderDefines): string {
        const defineLines = Object.entries(defines)
            .filter(([, value]) => value !== false)
            .map(([name, value]) => (value === true ? `#define ${name}` : `#define ${name} ${value}`));
        if (defineLines.length === 0) return source;

        // #versionはシェーダーの先頭行でなければならないため、その直後に差し込む
        const version = source.match(/^\s*#version[^\n]*\n/);
        const header = version ? version[0] : '';
        return `${header}${defineLines.join('\n')}\n${source.slice(header.length)}`;
    }
}
