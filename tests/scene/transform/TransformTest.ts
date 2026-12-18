import { Vector3 } from '../../../src/math/vector/Vector3';
import { QuaternionCalculator } from '../../../src/math/QuaternionCalculator';
import { GroupNode } from '../../../src/scene/core/node/GroupNode';
import { MeshNode } from '../../../src/scene/core/node/MeshNode';
import { BaseMesh } from '../../../src/scene/mesh/BaseMesh';
import { Transform } from '../../../src/scene/transform/Transform';

function createParentAndChild(): { parent: GroupNode; child: GroupNode } {
    const parent = new GroupNode();
    const child = new GroupNode();
    parent.addChild(child);
    child.getTransform().setPosition(new Vector3(1, 0, 0));
    parent.update();
    return { parent, child };
}

function expectWorldPosition(node: GroupNode | MeshNode, x: number, y: number, z: number): void {
    const position = node.getTransform().getWorldPosition();
    expect(position.x).toBeCloseTo(x);
    expect(position.y).toBeCloseTo(y);
    expect(position.z).toBeCloseTo(z);
}

test('親だけ移動したとき子が追従する', () => {
    const { parent, child } = createParentAndChild();

    parent.getTransform().setPosition(new Vector3(5, 0, 0));
    parent.update();

    expectWorldPosition(child, 6, 0, 0);
});

test('親だけ回転したとき子が追従する', () => {
    const { parent, child } = createParentAndChild();

    parent.getTransform().setRotation(QuaternionCalculator.createFromAxisAndRadians(new Vector3(0, 0, 1), Math.PI / 2));
    parent.update();

    const position = child.getTransform().getWorldPosition();
    expect(position.x).toBeCloseTo(0);
    expect(Math.abs(position.y)).toBeCloseTo(1);
});

test('祖父だけ動いたとき孫まで伝わる', () => {
    const { parent, child } = createParentAndChild();
    const grandChild = new GroupNode();
    child.addChild(grandChild);
    parent.update();

    parent.getTransform().setPosition(new Vector3(0, 3, 0));
    parent.update();

    expectWorldPosition(grandChild, 1, 3, 0);
});

test('親を付け替えたとき新しい親に追従する', () => {
    const { parent, child } = createParentAndChild();
    const newParent = new GroupNode();
    newParent.getTransform().setPosition(new Vector3(10, 0, 0));
    newParent.update();

    newParent.addChild(child);
    newParent.update();
    expectWorldPosition(child, 11, 0, 0);

    newParent.removeChild(child);
    child.update();
    expectWorldPosition(child, 1, 0, 0);
    expect(parent.getChildren().length).toBe(0);
});

test('Meshノードの子にも伝わる', () => {
    const parent = new MeshNode({} as BaseMesh);
    const child = new MeshNode({} as BaseMesh);
    parent.addChild(child);
    child.getTransform().setPosition(new Vector3(1, 0, 0));
    parent.update();

    parent.getTransform().setPosition(new Vector3(0, 2, 0));
    parent.update();

    expectWorldPosition(child, 1, 2, 0);
});

test('ワールド行列を作り直したときだけtrueを返す', () => {
    const transform = new Transform();
    expect(transform.updateMatrix()).toBe(false);

    transform.setPosition(new Vector3(1, 0, 0));
    expect(transform.updateMatrix()).toBe(true);
    expect(transform.updateMatrix()).toBe(false);

    transform.markParentChanged();
    expect(transform.updateMatrix()).toBe(true);
    expect(transform.updateMatrix()).toBe(false);
});

test('何も変わらなければワールド行列を再計算しない', () => {
    const { parent, child } = createParentAndChild();
    const before = child.getTransform().getWorldMatrix();

    parent.update();

    expect(child.getTransform().getWorldMatrix()).toBe(before);
});
