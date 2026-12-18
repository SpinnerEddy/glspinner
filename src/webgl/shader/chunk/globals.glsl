layout(std140) uniform GlobalUniforms {
    mat4 viewMatrix;
    mat4 projectionMatrix;
    float time;
    vec2 resolution;
};
