#version 300 es
precision highp float;
layout(location=0) in vec4 endpoints;
layout(location=1) in vec4 style;
uniform vec2 size;
uniform sampler2D source;
out vec2 local;
flat out vec4 paint;
flat out vec2 shape;
flat out float kind;
flat out float bow;
flat out float variant;
flat out float rootWarmth;
flat out vec2 heading;

// A small warm accent inside a meadow is a poor colour source for a
// whole blade. Check the surrounding field at a scale of several tufts.
float warmField(vec2 p,float lod){
  vec3 c=textureLod(source,p,lod).rgb;
  return smoothstep(0.,.5*rootWarmth,c.r-max(c.g,c.b));
}

float rootCoverage(vec2 root,vec3 ink){
  float warm=ink.r-max(ink.g,ink.b);
  if(rootWarmth<=0.)return 1.;
  vec2 resolution=vec2(textureSize(source,0));
  float span=min(resolution.x,resolution.y)*.11;
  vec2 stepUV=span/resolution;
  float lod=log2(max(1.,span*.5));
  float support=warmField(root+vec2(stepUV.x,0.),lod)+warmField(root-vec2(stepUV.x,0.),lod)
               +warmField(root+vec2(0.,stepUV.y),lod)+warmField(root-vec2(0.,stepUV.y),lod);
  return mix(1.,smoothstep(2.,3.5,support),smoothstep(.0,.05,warm));
}

void main(){
  vec2 root=endpoints.xy;
  vec2 delta=(endpoints.zw-root)*size;
  float len=max(length(delta),.001);
  vec2 tangent=delta/len;
  vec2 corner=vec2(gl_VertexID&1,(gl_VertexID>>1)&1);

  kind=style.w;
  bow=kind==0.?style.z*len:0.;
  heading=tangent;
  variant=kind==0.?fract(dot(root,vec2(193.71,347.93))):style.z;
  float unit=max(.6,min(size.x,size.y)/900.);
  float slots=len>18.*unit?3.:len>11.*unit?2.:1.;
  shape=vec2(len,slots);
  float margin=kind==0.?max(style.x*5.,.34*len/slots+1.):8.*unit;
  float pad=kind<2.?1.:margin;
  local=vec2(mix(min(0.,bow)-margin,max(0.,bow)+margin,corner.x),mix(-pad,len+pad,corner.y));
  vec2 pixel=root*size+tangent*local.y+vec2(-tangent.y,tangent.x)*local.x;
  gl_Position=vec4(pixel/size*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
  rootWarmth=0.;
  if(kind==0.){
    vec3 rgb=mix(textureLod(source,root,1.).rgb,textureLod(source,root,3.).rgb,.58);
    rootWarmth=rgb.r-max(rgb.g,rgb.b);
    float peak=max(rgb.r,max(rgb.g,rgb.b));
    vec3 hue=mix(vec3(1.),rgb/max(peak,.012),.82);
    vec3 ink=hue*min(1.,.04+1.03*sqrt(peak));
    paint=vec4(ink,style.y*rootCoverage(root,ink));
  }else{
    vec3 ice=mix(vec3(.39,.73,.85),vec3(.95,.99,1.),style.z);
    paint=vec4(ice,style.y);
  }
}
