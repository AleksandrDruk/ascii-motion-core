#version 300 es
precision highp float;
uniform vec2 size;
uniform sampler2D symbols;
uniform sampler2D colors;
in vec4 tint;
in vec2 spin;
in float front;
in float spriteSize;
in float variant;
// @glyphs
out vec4 result;
void main(){
  vec2 uv=gl_FragCoord.xy/size;
  uv.y=1.-uv.y;
  vec4 paint=texture(colors,uv);
  float mask=texture(symbols,uv).g;
  // Distant motes are occluded. Foreground sparks respect fixed regions too.
  float visibility=mix(1.-paint.a,mask,front);
  // Anchors also cover negative space between strokes.
  visibility*=smoothstep(0.,.16,mask);
  if(visibility<=0.)discard;
  vec2 p=gl_PointCoord*2.-1.;
  vec2 q=vec2(dot(p,spin),dot(p,vec2(-spin.y,spin.x)));
  float code=variant<.34?CH_DOT:variant<.56?CH_PLUS:variant<.81?CH_STAR:CH_COLON;
  float ink=glyphInk(code,.5+q*vec2(.85,.6),spriteSize*.83);
  result=vec4(tint.rgb,tint.a*visibility*ink);
}
