#version 300 es
precision highp float;
uniform vec2 size;
uniform vec2 clockSeed;
uniform float angle;
out vec4 tint;
out vec2 spin;
out float front;
out float spriteSize;
out float variant;
float random(float x){
  uint n=uint(gl_VertexID)*2891336453u+uint(clockSeed.y)+uint(x)*747796405u;
  n=((n>>((n>>28u)+4u))^n)*277803737u;
  return float((n>>22u)^n)/4294967296.;
}
void main(){
  float age=fract(clockSeed.x+random(1.));
  float d=random(2.);
  float a=age*6.2831853;
  float drift=a+random(3.)*6.2831853;
  vec2 axis=vec2(cos(angle),sin(angle));
  vec2 start=vec2(random(4.),random(5.));
  vec2 flow=axis*(age-.5)*(.21+.55*d)+vec2(-axis.y,axis.x)*(.046*sin(drift)+.027*cos(2.*drift));
  vec2 pt=start+flow+vec2(0.,-.18*age*age);
  gl_Position=vec4(2.*pt.x-1.,1.-2.*pt.y,0.,1.);
  spriteSize=clamp(min(size.x,size.y)*(.007+.012*d*d),5.,32.);
  gl_PointSize=spriteSize;
  variant=random(7.);
  float alpha=smoothstep(0.,.16,age)*(1.-smoothstep(.72,1.,age));
  float tilt=drift+1.25*sin(a*2.);
  spin=vec2(cos(tilt),sin(tilt));
  front=step(.73,d);
  tint=vec4(mix(vec3(1.,.14,.074),vec3(1.,.84,.56),pow(random(6.),3.)),alpha*(.5+.45*d));
}
