import { ShaderPreprocessor } from '../../../src/webgl/gl/ShaderPreprocessor';

const chunks = new Map<string, string>([
    ['noise', 'float noise(){ return 0.0; }'],
    ['fbm', '#include "noise"\nfloat fbm(){ return noise(); }'],
    ['loopA', '#include "loopB"\nfloat a;'],
    ['loopB', '#include "loopA"\nfloat b;'],
]);

test('includeをチャンクの中身に置き換える', () => {
    const result = ShaderPreprocessor.process('#version 300 es\n#include "noise"\nvoid main(void){}', chunks);
    expect(result).toBe('#version 300 es\nfloat noise(){ return 0.0; }\nvoid main(void){}');
});

test('チャンクの中のincludeも展開する', () => {
    const result = ShaderPreprocessor.process('#include "fbm"', chunks);
    expect(result).toBe('float noise(){ return 0.0; }\nfloat fbm(){ return noise(); }');
});

test('同じチャンクは1回だけ展開する', () => {
    const result = ShaderPreprocessor.process('#include "noise"\n#include "fbm"', chunks);
    expect(result.match(/float noise\(\)/g)).toHaveLength(1);
});

test('循環includeでも止まる', () => {
    const result = ShaderPreprocessor.process('#include "loopA"', chunks);
    expect(result).toContain('float a;');
    expect(result).toContain('float b;');
});

test('コメントアウトされたincludeは展開しない', () => {
    const source = '// #include "noise"';
    expect(ShaderPreprocessor.process(source, chunks)).toBe(source);
});

test('存在しないチャンクは名前つきのエラーにする', () => {
    expect(() => ShaderPreprocessor.process('#include "unknown"', chunks)).toThrow('Shader chunk "unknown" not found');
});

test('defineを#versionの直後に差し込む', () => {
    const result = ShaderPreprocessor.process('#version 300 es\nprecision highp float;', chunks, { MAX_LIGHTS: 4, USE_FOG: true, USE_SHADOW: false });
    expect(result).toBe('#version 300 es\n#define MAX_LIGHTS 4\n#define USE_FOG\nprecision highp float;');
});

test('defineが無ければソースを変えない', () => {
    const source = '#version 300 es\nvoid main(void){}';
    expect(ShaderPreprocessor.process(source, chunks)).toBe(source);
});
