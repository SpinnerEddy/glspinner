import { BaseMesh } from '../../mesh/BaseMesh';
import { RenderTagConstants } from '../../renderer/definition/RenderTag';
import { RendererContext } from '../../renderer/RendererContext';
import { SceneNode } from './SceneNode';

export class MeshNode extends SceneNode {
    private mesh: BaseMesh;

    constructor(mesh: BaseMesh, id: string = '') {
        super(id);
        this.mesh = mesh;
        this.renderTag = RenderTagConstants.OPAQUE;
    }

    public update(isParentChanged: boolean = false): void {
        const isChanged = this.transform.updateMatrix(this.parent?.getTransform().getWorldMatrix(), isParentChanged);

        for (const child of this.children) {
            child.update(isChanged);
        }
    }

    public draw(gl: WebGL2RenderingContext, context: RendererContext): void {
        this.mesh.useMaterial(gl, context);
        this.mesh.updateUniforms(gl, context, this.transform);
        this.mesh.draw(gl);
    }
}
