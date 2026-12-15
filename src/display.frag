#version 300 es
precision highp float;
precision highp int;
uniform sampler2D colors;
uniform sampler2D symbols;
uniform highp usampler2D detailMap;
uniform sampler2D density;
uniform sampler2D atlas;
uniform vec2 size;
uniform float count;
uniform vec4 background;
uniform float glow;
uniform bool bloom;
out vec4 result;

// Spread highlights along the waterline without softening the shape of the type.
float energy(ivec2 cell){
  return texelFetch(symbols,clamp(cell,ivec2(0),textureSize(symbols,0)-1),0).b;
}
void main(){
  vec2 coord=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y)/size*vec2(textureSize(colors,0));
  ivec2 cell=ivec2(coord);
  vec4 paint=texelFetch(colors,cell,0);
  vec4 mark=texelFetch(symbols,cell,0);
  float id=floor(mark.r*255.+.5);
  vec2 uv=fract(coord);
  vec2 stepSize=vec2(dFdx(coord.x)/count,dFdy(coord.y));
  uvec4 parts=texelFetch(detailMap,cell,0);
  if(any(notEqual(parts,uvec4(0u)))){
    ivec2 sub=ivec2(uv*2.);
    highp uint packedValue=parts[sub.y*2+sub.x];
    vec3 local=vec3(uvec3(packedValue,packedValue>>8,packedValue>>16)&255u)/255.;
    vec4 alpha=vec4((parts>>24)&127u);
    float sum=dot(alpha,vec4(1.));
    paint.a*=4.*alpha[sub.y*2+sub.x]/max(1.,sum);
    vec3 mean=vec3(dot(vec4(parts&255u),alpha),dot(vec4((parts>>8)&255u),alpha),
                   dot(vec4((parts>>16)&255u),alpha))/max(1.,sum*255.);
    // The parent carries lighting and tone. Redistribute it by channel.
    vec3 ratio=local/max(mean,vec3(.004));
    // Keep uniform channels and specular light intact.
    ratio=mix(ratio,vec3(1.),lessThan(mean,vec3(.004)));
    ratio=mix(ratio,vec3(1.),.55*mark.b);
    paint.rgb=clamp(paint.rgb*ratio,0.,1.);
    if((packedValue&0x80000000u)!=0u){
      float value=max(local.x,max(local.y,local.z));
      id=floor(texelFetch(density,ivec2(int(value*255.+.5),0),0).r*255.+.5);
      uv=fract(uv*2.);
      stepSize*=2.;
    }
  }
  uv.x=(id+uv.x)/count;
  float coverage=textureGrad(atlas,uv,vec2(stepSize.x,0),vec2(0,stepSize.y)).a;
  if(glow>0.){
    float halo=textureLod(atlas,uv,3.8).a;
    float brightness=max(max(paint.r,paint.g),paint.b);
    coverage=clamp(coverage+glow*brightness*(.48*halo+.075)*(1.-coverage),0.,1.);
  }
  if(bloom && mark.a>0. && paint.a*coverage*max(paint.r,max(paint.g,paint.b))>.004){
    const ivec2 x=ivec2(1,0), y=ivec2(0,1);
    float light=.25*mark.b+.20*(energy(cell-x)+energy(cell+x))
               +.10*(energy(cell-2*x)+energy(cell+2*x))
               +.075*(energy(cell-y)+energy(cell+y));
    paint.rgb+=(1.-paint.rgb)*(.65*light*mark.a);
    // On bright crests, compensate for keeping the unlit character.
    float boost=any(notEqual(parts,uvec4(0u)))?.85+.8*mark.b:.85;
    coverage=min(1.,coverage+coverage*(1.-coverage)*(boost*light*mark.a));
  }
  float a=paint.a*coverage;
  result=vec4(mix(paint.rgb,mix(background.rgb,paint.rgb,a),background.a),mix(a,1.,background.a));
}
