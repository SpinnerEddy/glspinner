import { ShaderUniform } from '../../../../src/webgl/gl/uniform/ShaderUniform';
import { UniformType } from '../../../../src/webgl/gl/uniform/ShaderUniformConstants';

function createUniform() {
    const location = {};
    const gl = {
        getUniformLocation: () => location,
        uniform2fv: jest.fn(),
        uniform3fv: jest.fn(),
        uniform4fv: jest.fn(),
        uniform2iv: jest.fn(),
        uniform3iv: jest.fn(),
        uniform4iv: jest.fn(),
    };
    const uniform = new ShaderUniform(gl as unknown as WebGL2RenderingContext, {} as WebGLProgram, 'value');
    return { gl, location, uniform };
}

test.each([
    ['2f', 'uniform2fv', [1.5, 2.5]],
    ['3f', 'uniform3fv', [1.5, 2.5, 3.5]],
    ['4f', 'uniform4fv', [1.5, 2.5, 3.5, 4.5]],
    ['2i', 'uniform2iv', [1, 2]],
    ['3i', 'uniform3iv', [1, 2, 3]],
    ['4i', 'uniform4iv', [1, 2, 3, 4]],
] as const)('%sは全成分をそのまま渡す', (type, method, value) => {
    const { gl, location, uniform } = createUniform();

    uniform.setUniform([...value], type as UniformType);
    expect(gl[method]).toHaveBeenCalledWith(location, value);

    uniform.setUniform([...value], `${type}v` as UniformType);
    expect(gl[method]).toHaveBeenCalledTimes(2);
});
