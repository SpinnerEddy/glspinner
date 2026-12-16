import { GeometryOperation } from '../../webgl/gl/geometry/GeometryOperation';
import { MaterialOperation } from '../material/MaterialOperation';
import { RendererContext } from '../renderer/RendererContext';
import { Transform } from '../transform/Transform';
import { BaseMesh } from './BaseMesh';

export class UnlitMesh extends BaseMesh {
    private useDepthTest: boolean;

    constructor(geometry: GeometryOperation, material: MaterialOperation, useDepthTest: boolean = true) {
        super(geometry, material);
        this.useDepthTest = useDepthTest;
    }

    updateUniforms(gl: WebGL2RenderingContext, context: RendererContext, transform: Transform): void {
        this.material.setUniform(gl, context, transform);
    }

    draw(gl: WebGL2RenderingContext): void {
        if (this.useDepthTest) {
            gl.enable(gl.DEPTH_TEST);
            gl.depthFunc(gl.LEQUAL);
        } else {
            gl.disable(gl.DEPTH_TEST);
        }
        gl.disable(gl.CULL_FACE);

        this.geometry.bind();
        gl.drawElements(gl.TRIANGLES, this.geometry.getIndexCount(), gl.UNSIGNED_SHORT, 0);
        this.geometry.unbind();
        this.material.cleanup();
    }
}
