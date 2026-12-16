in vec3 aPosition;
in vec4 aColor;
in vec2 aUv;

out vec4 vColor;
out vec2 vUv;

void main(void){
    vColor = aColor;
    vUv = aUv;
    gl_Position = vec4(aPosition.xy, 0.0, 1.0);
}
