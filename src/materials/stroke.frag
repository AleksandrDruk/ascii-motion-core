#version 300 es
precision highp float;
uniform vec2 size;
uniform sampler2D region;
uniform sampler2D wetRegion;
uniform sampler2D substrate;
uniform sampler2D source;
in vec2 local;
flat in vec4 paint;
flat in vec2 shape;
flat in float kind;
flat in float bow;
flat in float variant;
flat in float rootWarmth;
flat in vec2 heading;
// @glyphs
out vec4 result;

float grassInk(float t){
  float count=shape.y;
  float slot=min(count-1.,floor(t*count));
  float mid=(slot+.5)/count;
  float height=shape.x/count;
  // Secants meet at the slot boundaries, including the stationary root.
  float center=4.*bow*mid*(1.-mid)-bow/(count*count);
  float shear=4.*bow*(1.-2.*mid)/shape.x;
  vec2 uv=vec2((local.x-center-shear*(local.y-mid*shape.x))/(height*.68)+.5,1.-(t*count-slot));
  float lean=-bow/shape.x;
  float letter=CH_BAR;
  if(slot==0. && count>1.){
    letter=variant<.25?CH_SMALL_V:variant<.5?CH_SMALL_W:variant<.75?CH_FORK:CH_VEE;
  }else if(slot==count-1.){
    letter=variant<.35?CH_BANG:CH_ELL;
    if(count>2.&&variant<.25)letter=variant<.08?CH_TICK:variant<.16?CH_QUOTE:CH_COMMA;
  }
  float ink=glyphInk(letter,uv,height);
  if(slot==count-1.){
    float swept=lean>0.?CH_SLASH:CH_BACK;
    if(variant>.56)swept=lean>0.?CH_LEFT:CH_RIGHT;
    if(variant>.84)swept=lean>0.?CH_OPEN:CH_CLOSE;
    ink=mix(ink,glyphInk(swept,uv,height),smoothstep(.028,.115,abs(lean)));
  }
  return ink*(.47+.53*smoothstep(.0,.68,t));
}

float weatherInk(float t){
  float scale=max(.6,min(size.x,size.y)/900.);
  float len=shape.x;
  if(kind==1.){
    float slots=clamp(floor(len/(10.*scale)+.5),1.,6.);
    float height=len/slots;
    float index=min(slots-1.,floor(slots*t));
    vec2 uv=vec2(.5-local.x/(height*.63),t*slots-index);
    float code=index==slots-1.?CH_BANG:(index==0.?CH_COLON:CH_BAR);
    return glyphInk(code,uv,height)*(.22+.78*t);
  }

  // Keep the impact symbols upright; place their centres along the simulated arc.
  vec2 offset=heading*(local.y-.5*len)+vec2(-heading.y,heading.x)*local.x;
  if(kind==2.){
    bool contact=abs(heading.y)<.05;
    float height=(contact?10.:8.)*scale;
    float code=contact?(variant>.5?CH_STAR:CH_PLUS):(heading.x>0.?CH_QUOTE:CH_TICK);
    return glyphInk(code,.5+offset/vec2(.72*height,height),height);
  }
  bool side=abs(heading.y)>.68;
  float height=clamp(len*1.6,4.5*scale,10.*scale);
  float code=side?(heading.y>0.?CH_RIGHT:CH_LEFT):(variant>.55?CH_WAVE:CH_DASH);
  return glyphInk(code,.5+offset/vec2(.8*height,height),height)
         *smoothstep(.15,1.9,len/scale);
}

void main(){
  vec2 uv=gl_FragCoord.xy/size;
  uv.y=1.-uv.y;
  float weight=texture(region,uv).r;
  if(kind==0.){
    // Colour comes from the root, but a tip can cross the moving petal edge.
    // Keep warm ink only where the current surface also supports that hue.
    vec3 base=texture(substrate,uv).rgb;
    float warmth=base.r-max(base.g,base.b);
    weight*=1.-.97*smoothstep(.08,.38,warmth);
    if(rootWarmth>0.){
      // Compare in source space, before contrast, gamma or monochrome conversion.
      vec3 here=textureLod(source,uv,1.).rgb;
      float support=smoothstep(0.,.5*rootWarmth,here.r-max(here.g,here.b));
      weight*=mix(1.,support,smoothstep(0.,.05,paint.r-max(paint.g,paint.b)));
    }
  }
  if(kind==3.)weight*=texture(wetRegion,uv).r;
  float t=clamp(local.y/shape.x,0.,1.);
  float coverage=kind==0.?grassInk(t):weatherInk(t);
  result=vec4(paint.rgb,paint.a*weight*coverage);
}
