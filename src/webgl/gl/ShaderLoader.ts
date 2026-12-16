import { ShaderDefines, ShaderPreprocessor } from './ShaderPreprocessor';
import { ShaderProgram } from './ShaderProgram';

export class ShaderLoader {
    private gl: WebGL2RenderingContext;
    private shaderProgramCache: Map<string, ShaderProgram> = new Map();
    private shaderProgramKey: Set<string> = new Set();
    private shaderChunks: Map<string, string> = new Map();

    constructor(gl: WebGL2RenderingContext) {
        this.gl = gl;
        this.loadCommonChunks();
    }

    public registerShaderChunk(name: string, source: string): void {
        this.shaderChunks.set(name, source);
    }

    public getShaderProgram(key: string): ShaderProgram {
        if (!this.shaderProgramKey.has(key)) {
            throw new Error(`Common program with key ${key} not found`);
        }

        return this.shaderProgramCache.get(key)!;
    }

    public async loadShaderFromPath(vertShaderPath: string, fragShaderPath: string, varyings: string[] = [], defines: ShaderDefines = {}): Promise<void> {
        const vertShaderSource = await this.loadShader(vertShaderPath);
        const fragShaderSource = await this.loadShader(fragShaderPath);
        const shaderKey = fragShaderPath.split('/').pop()?.split('.').shift() as string;

        const program = this.createShaderProgram(vertShaderSource, fragShaderSource, varyings, defines);
        this.shaderProgramCache.set(shaderKey, program);
        this.shaderProgramKey.add(shaderKey);
    }

    public async loadShaderFromSource(shaderKey: string, vertShaderSource: string, fragShaderSource: string, varyings: string[] = [], defines: ShaderDefines = {}): Promise<void> {
        const program = this.createShaderProgram(vertShaderSource, fragShaderSource, varyings, defines);
        this.shaderProgramCache.set(shaderKey, program);
        this.shaderProgramKey.add(shaderKey);
    }

    public async loadCommonShaders(): Promise<void> {
        const vertShaderFiles = import.meta.glob('@webgl/shader/*.vert', { query: '?raw', eager: true });
        const fragShaderFiles = import.meta.glob('@webgl/shader/*.frag', { query: '?raw', eager: true });

        const vertexShaderCache: Map<string, string> = new Map();
        const fragmentShaderCache: Map<string, string> = new Map();

        Object.entries(vertShaderFiles).forEach(([filePath, module]) => {
            const content = (module as { default: string }).default;
            const shaderKey = this.extractShaderKey(filePath);
            vertexShaderCache.set(shaderKey, content as string);
            this.shaderProgramKey.add(shaderKey);
        });

        Object.entries(fragShaderFiles).forEach(([filePath, module]) => {
            const content = (module as { default: string }).default;
            const shaderKey = this.extractShaderKey(filePath);
            fragmentShaderCache.set(shaderKey, content as string);
            this.shaderProgramKey.add(shaderKey);
        });

        for (const key of this.shaderProgramKey) {
            const vertexShaderSource = vertexShaderCache.get(key) as string;
            const fragmentShaderSource = fragmentShaderCache.get(key) as string;
            if (!vertexShaderSource || !fragmentShaderSource) {
                continue;
            }
            const program = this.createShaderProgram(vertexShaderSource, fragmentShaderSource);
            this.shaderProgramCache.set(key, program);
        }
    }

    async loadShader(path: string): Promise<string> {
        try {
            const response = await fetch(path);
            const shaderSource = await response.text();
            return shaderSource as string;
        } catch (error) {
            console.error(error);
            throw new Error('Cannot load shader!!');
        }
    }

    private createShaderProgram(vertShaderSource: string, fragShaderSource: string, varyings: string[] = [], defines: ShaderDefines = {}): ShaderProgram {
        const vert = ShaderPreprocessor.process(vertShaderSource, this.shaderChunks, defines);
        const frag = ShaderPreprocessor.process(fragShaderSource, this.shaderChunks, defines);
        return new ShaderProgram(this.gl, vert, frag, varyings);
    }

    private loadCommonChunks(): void {
        const chunkFiles = import.meta.glob('@webgl/shader/chunk/*.glsl', { query: '?raw', eager: true });

        Object.entries(chunkFiles).forEach(([filePath, module]) => {
            const content = (module as { default: string }).default;
            this.registerShaderChunk(this.extractShaderKey(filePath), content);
        });
    }

    private extractShaderKey(filePath: string): string {
        const key = filePath.split('/').pop()?.split('.').shift();
        if (!key) {
            throw new Error(`Cannot extract shader key from path: ${filePath}`);
        }
        return key;
    }
}
