import { TextureOperation } from './TextureOperation';

export class DataTexture implements TextureOperation {
    private gl: WebGL2RenderingContext;
    private texture: WebGLTexture | null;
    private width: number;
    private height: number;

    constructor(gl: WebGL2RenderingContext, width: number, height: number, data: Float32Array) {
        this.gl = gl;
        this.width = width;
        this.height = height;
        this.validateDataLength(data);

        this.texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, data);
        // RGBA32Fの線形補間は別の拡張が要るため、値をそのまま読むNEARESTにする
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindTexture(gl.TEXTURE_2D, null);
    }

    bind(index: number): void {
        this.gl.activeTexture(this.gl.TEXTURE0 + index);
        this.gl.bindTexture(this.gl.TEXTURE_2D, this.texture);
    }

    unbind(): void {
        this.gl.bindTexture(this.gl.TEXTURE_2D, null);
    }

    update(data: Float32Array): void {
        this.validateDataLength(data);

        const gl = this.gl;
        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.width, this.height, gl.RGBA, gl.FLOAT, data);
        gl.bindTexture(gl.TEXTURE_2D, null);
    }

    getTextureSize(): { width: number; height: number } {
        return { width: this.width, height: this.height };
    }

    dispose(): void {
        if (this.texture) {
            this.gl.deleteTexture(this.texture);
            this.texture = null;
        }
    }

    private validateDataLength(data: Float32Array): void {
        const expected = this.width * this.height * 4;
        if (data.length !== expected) {
            throw new Error(`DataTexture requires ${expected} floats (RGBA), but got ${data.length}`);
        }
    }
}
