#version 300 es
precision highp float;
uniform sampler2D original;
uniform sampler2D animated;
uniform sampler2D area;
uniform vec3 tracking;
out vec4 result;
void main(){
  ivec2 pixel=ivec2(gl_FragCoord.xy);
  vec2 uv=gl_FragCoord.xy/vec2(textureSize(original,0));
  vec2 pick=vec2(uv.x,1.-uv.y)-tracking.xy;
  bool inside=all(greaterThanEqual(pick,vec2(0))) && all(lessThanEqual(pick,vec2(1)));
  float amount=inside?texture(area,pick).r*tracking.z:0.;
  result=mix(texelFetch(original,pixel,0),texelFetch(animated,pixel,0),amount);
}
