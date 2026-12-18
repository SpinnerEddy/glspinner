import { RendererContext } from '../../renderer/RendererContext';
import { SceneNode } from './SceneNode';

export class EmptyNode extends SceneNode {
    public update(isParentChanged: boolean = false): void {
        const isChanged = this.transform.updateMatrix(this.parent?.getTransform().getWorldMatrix(), isParentChanged);

        for (const child of this.children) {
            child.update(isChanged);
        }
    }

    public draw(gl: WebGL2RenderingContext, context: RendererContext): void {
        for (const child of this.children) {
            child.draw(gl, context);
        }
    }
}
