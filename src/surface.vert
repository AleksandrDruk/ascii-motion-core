#version 300 es
layout(location=0) in vec2 point;
layout(location=1) in vec3 position;
layout(location=2) in float maskValue;
out float maskWeight;
uniform bool fixedFrame;
out vec2 travel;
out vec2 restTravel;
out vec3 world;
void main(){
  // Project the wind-driven sheet. The fragment pass uses the interpolated
  // distance from rest, leaving the glyph raster aligned to the viewport.
  vec2 projected=.5+(position.xy-.5)/(1.-position.z*.48);
  travel=projected-point;
  // Match the exact projection of the still grid outside a painted footprint.
  restTravel=.5+(point-.5)/(1.-position.z*.48)-point;
  maskWeight=maskValue;
  world=position;
  gl_Position=vec4(2.*(fixedFrame?point:projected)-1.,-position.z,1.);
}
