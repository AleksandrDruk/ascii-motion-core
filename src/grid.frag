#version 300 es
precision highp float;
precision highp int;
uniform bool fixedFrame;
uniform bool directMask;
uniform bool windMask;
uniform sampler2D localArea;
in vec2 travel;
in vec2 restTravel;
in vec3 world;
in float maskWeight;
uniform vec3 flicker;
uniform sampler2D source;
uniform sampler2D ramp;
uniform vec2 grid;
uniform vec4 strokes;
uniform float roundStroke;
uniform float edge;
uniform vec3 tone;
uniform bool grayscale;
layout(location=0) out vec4 paint;
layout(location=1) out vec4 mark;
uniform sampler2D waterArea;
uniform vec2 flow;
uniform bool glints;

// Short crests ride a longer swell. Integral harmonics meet at the loop seam.
vec2 waterOffset(vec2 uv, float weight){
  vec2 axis=vec2(cos(flow.y),sin(flow.y));
  vec2 size=vec2(textureSize(source,0));
  vec2 p=uv*size/min(size.x,size.y);
  float t=flicker.x, along=dot(p,axis);
  float swell=sin(15.*along+24.*p.y-t+.7*sin(11.*p.x+t));
  float a=33.*along+95.*p.y-2.*t+1.6*swell;
  float b=-21.*along+161.*p.y+3.*t+1.2*sin(28.*p.x-t);
  float c=54.*along+214.*p.y-4.*t+sin(a);
  vec2 slope=vec2(.65*swell+.32*cos(a)-.17*cos(b),
                  .56*cos(a)+.31*cos(b)+.19*cos(c));
  vec2 shift=weight*(.65+.8*uv.y)*slope*vec2(.012,.009)*min(size.x,size.y)/size;
  vec2 q=uv+shift;
  if(any(lessThan(q,vec2(0)))||any(greaterThan(q,vec2(1))))return vec2(0);
  return shift*textureLod(waterArea,q,0.).r;
}

// The pond has a separate cutout layer. Bounds limit lookups, but only
// silhouette pixels can cover the stationary image.
uniform sampler2D underlay;
uniform int flowerCount;
uniform vec4 bounds[16];
uniform vec2 shifts[16];

vec4 flowerSample(vec2 rest,vec2 warped,float lod,int candidates){
  vec4 plate=textureLod(underlay,rest,0.);
  float weight=textureLod(localArea,rest,0.).r;
  vec4 c=textureLod(source,plate.a>0.?rest:warped,lod);
  if(plate.a>0.){
    if(weight==0.)return c;
    c.rgb=plate.rgb;
  }
  for(int k=0;k<flowerCount;k++){
    if((candidates & (1<<k))==0)continue;
    vec2 q=rest-shifts[k];
    if(int(round(textureLod(underlay,q,0.).a*255.))!=k+1)continue;
    if(textureLod(localArea,q,0.).r>0.)return textureLod(source,q,lod);
  }
  return c;
}

// @structure
void main(){
  vec4 samples[16];
  detail=uvec4(0u);
  vec2 cell=floor(gl_FragCoord.xy);
  float influence=directMask?texture(localArea,(cell+.5)/grid).r:1.;
  if(flowerCount>0&&textureLod(underlay,(cell+.5)/grid,0.).a>0.)influence=0.;
  vec2 center=(cell+.5)/grid;
  int candidates=0;
  for(int k=0;k<flowerCount;k++){
    vec4 box=bounds[k];
    if(all(greaterThanEqual(center,box.xy-.5/grid))&&all(lessThanEqual(center,box.zw+.5/grid)))
      candidates|=1<<k;
  }
  float water=flow.x>0.?flow.x*textureLod(waterArea,center,0.).r:0.;
  vec2 drift=water>0.?waterOffset(center,water):vec2(0.);
  // Each sample integrates one quarter-cell. Derivatives of cell alone would
  // select a whole-cell mip and leak neighbouring pixels into empty cells.
  vec2 footprint=vec2(textureSize(source,0))/(4.*grid);
  float lod=max(0.,log2(min(footprint.x,footprint.y)));
  vec4 sum=vec4(0.);
  vec2 slope=vec2(0.);
  float diagonal=0.;
  float peak=0.;
  vec3 radial=vec3(0.);
  for(int j=0;j<4;j++)for(int i=0;i<4;i++){
    vec2 rest=(cell+(vec2(i,j)+.5)/4.)/grid;
    vec2 uv=rest-travel*influence;
    if(flowerCount>0){
      uv-=restTravel*(1.-influence);
      rest-=restTravel;
    }
    if(fixedFrame&&(any(lessThan(uv,vec2(0)))||any(greaterThan(uv,vec2(1)))))
      uv=1.-abs(1.-abs(uv));
    vec4 c=candidates!=0?flowerSample(rest,uv,lod,candidates):textureLod(source,uv,lod);
    if(any(lessThan(uv,vec2(0)))||any(greaterThan(uv,vec2(1))))c=vec4(0.);
    // Move reflected colour only. Keep the silhouette of the current source frame.
    if(water>0. && c.a>0.){
      vec2 q=uv+drift;
      if(all(greaterThanEqual(q,vec2(0))) && all(lessThanEqual(q,vec2(1))) &&
         textureLod(waterArea,q,0.).r>0.){
        vec4 reflection=textureLod(source,q,lod);
        c.rgb=mix(c.rgb,reflection.rgb,reflection.a);
      }
    }
    vec4 premul=vec4(c.rgb*c.a,c.a);
    sum+=premul;
    if(adaptive)samples[j*4+i]=premul;
    float v=max(max(c.r,c.g),c.b)*c.a;
    vec2 d=(vec2(i,j)-1.5)/1.5;
    float rsq=dot(d,d);
    if(rsq<.5)radial.x+=v*.25;
    else if(rsq<1.5)radial.y+=v*.125;
    else radial.z+=v*.25;
    slope+=v*d;
    diagonal+=v*d.x*d.y;
    peak=max(peak,v);
  }
  vec3 rgb=sum.rgb/max(sum.a,.00001);
  vec3 unlit=rgb;
  vec3 normal=normalize(cross(dFdx(world),dFdy(world)));
  rgb*=clamp(1.+influence*dot(normal.xy,vec2(-.37,.57)),.72,1.26);
  if(glints && water>0.){
    // Use the slope that refracts this very cell. The source supplies the light.
    float crest=smoothstep(.001,.007,drift.y);
    float radiance=dot(rgb,vec3(.2126,.7152,.0722));
    float specular=water*crest*(.016+.92*smoothstep(.055,.36,radiance));
    rgb+=(1.-rgb)*specular*mix(vec3(1.),rgb/max(.001,max(rgb.r,max(rgb.g,rgb.b))),.3);
  }
  vec3 base=adaptive?unlit:rgb;
  float rawLevel=max(max(base.r,base.g),base.b);
  rgb=pow(clamp((rgb-.5)*tone.y+.5+tone.z,0.,1.),vec3(1./tone.x));
  if(grayscale) rgb=vec3(dot(rgb,vec3(.2126,.7152,.0722)));
  float level=max(max(rgb.r,rgb.g),rgb.b);
  float shapeLevel=level;
  if(adaptive){
    vec3 toneBase=pow(clamp((unlit-.5)*tone.y+.5+tone.z,0.,1.),vec3(1./tone.x));
    shapeLevel=grayscale?dot(toneBase,vec3(.2126,.7152,.0722)):max(max(toneBase.r,toneBase.g),toneBase.b);
  }
  vec2 choice=texelFetch(ramp,ivec2(int(shapeLevel*255.+.5),0),0).rg;
  // A narrow bright line has a mixed moment, a step edge has a first moment.
  float axis=abs(slope.x)>abs(slope.y)?strokes.z:strokes.w;
  float orientation=abs(diagonal)>.45*length(slope)?diagonal:-slope.x*slope.y;
  bool oblique=abs(diagonal)>.45*length(slope) ||
      min(abs(slope.x),abs(slope.y))>.45*max(abs(slope.x),abs(slope.y));
  float stroke=oblique?(orientation<0.?strokes.x:strokes.y):axis;
  float strength=clamp(edge*max(abs(diagonal),length(slope)*.3),0.,1.);
  bool ring=radial.y>max(radial.x,radial.z)+.12 && abs(diagonal)<.45 && length(slope)<.9;
  if(ring && edge>.25 && roundStroke>=0.){
    stroke=roundStroke;
    strength=1.;
  }
  // An opaque highlight carries more energy than a thin stroke can reproduce.
  // Keep the density-selected glyph on its ridge, direct strokes at its flanks.
  bool ridge=sum.a>15.9 && shapeLevel>.39;
  if(stroke>=0. && strength>.22 && !ridge){
    choice.r=stroke/255.;
    choice.g=mix(choice.g,.38,strength);
    rgb=mix(rgb,rgb*max(peak,level)/max(.01,level),strength*.65);
  }
  if(adaptive && !ring)analyze(samples,center-travel*influence,ridge,choice);
  // Limit compensation so that density and color can both describe tone.
  vec3 ink=clamp(rgb/max(.08,choice.g),0.,1.);
  // Phase varies by cell but never depends on the frame count.
  float pulse=sin(flicker.x*3.+dot(cell,vec2(1.37,2.1))+flicker.y)
      +.65*sin(flicker.x*5.-dot(cell,vec2(.55,.32)));
  // A wind brush controls travel only. Overall coverage still clips all effects.
  float decoration=windMask?1.:maskWeight*influence;
  ink*=1.+.17*pulse*flicker.z*decoration;
  paint=vec4(ink,shapeLevel<.004?0.:sum.a/16.*mix(smoothstep(.002,.016,rawLevel),1.,step(.001,tone.z)));
  float energy=water*smoothstep(.24,.86,level)*paint.a;
  mark=vec4(choice.r,decoration,energy,water);
}
