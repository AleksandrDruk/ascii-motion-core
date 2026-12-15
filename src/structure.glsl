// The colour structure tensor distinguishes an edge from a corner and works
// even when opposite sides have equal brightness or the line is inverted.
uniform bool adaptive;
uniform bool hasRegions;
uniform bool checkReference;
uniform sampler2D regions;
layout(location=2) out highp uvec4 detail;
void analyze(in vec4 samples[16],vec2 uv,bool bright,inout vec2 choice){
  vec3 tensor=vec3(0.);
  vec4 parts[4]=vec4[4](vec4(0.),vec4(0.),vec4(0.),vec4(0.));
  for(int j=0;j<4;j++)for(int i=0;i<4;i++){
    int k=j*4+i;
    vec4 a=samples[k];
    parts[(j/2)*2+i/2]+=.25*a;
    if(i==3||j==3)continue;
    vec4 b=samples[k+1], c=samples[k+4], d=samples[k+5];
    vec4 dx=(b-a)+(d-c), dy=(c-a)+(d-b);
    tensor+=vec3(dot(dx,dx),dot(dy,dy),dot(dx,dy));
  }
  float energy=tensor.x+tensor.y;
  vec2 axis=vec2(tensor.x-tensor.y,2.*tensor.z);
  float coherence=length(axis)/max(.001,energy);
  float contrast=sqrt(energy/108.)*edge;
  // The label only modulates evidence from the source. It never invents lines.
  if(hasRegions){
    vec4 region=textureLod(regions,uv,0.);
    int packedLabel=int(round(region.a*255.));
    int id=packedLabel/32;
    float weight=smoothstep(.42,.85,float(packedLabel%32)/31.);
    if(checkReference){
      float change=distance(region.rgb,textureLod(source,uv,0.).rgb);
      weight*=1.-smoothstep(.09,.24,change);
    }
    float gain=id==4?.55:(id==1||id==7?1.55:(id==2||id==6?1.35:1.15));
    if(id!=0)contrast*=mix(1.,gain,weight);
    if(id==3 && axis.x<0.)axis.x*=1.+.65*weight;
  }
  // A consistent normal means a stroke running perpendicular to it.
  // Thin glyphs lose the energy of a bright ridge. Preserve the density
  // glyph there unless the source contains an unmistakable hard contour.
  bool strong=!bright||contrast>.25;
  if(strong && contrast>.075 && coherence>.54){
    float stroke=abs(axis.y)>abs(axis.x)?(axis.y>0.?strokes.x:strokes.y)
                                        :(axis.x>0.?strokes.z:strokes.w);
    if(stroke>=0.)choice=vec2(stroke/255.,.38);
  }
  // Keep the four local colours and coverage values, even along a single edge.
  // Reserve bit 31 for subdivision of mixed, high-contrast detail.
  bool split=strong && contrast>.09 && coherence<.5;
  uvec4 packedParts;
  for(int k=0;k<4;k++){
    vec4 part=parts[k];
    vec3 rgb=part.rgb/max(.0001,part.a);
    if(grayscale)rgb=vec3(dot(rgb,vec3(.2126,.7152,.0722)));
    uvec4 q=uvec4(round(clamp(vec4(rgb,part.a),0.,1.)*vec4(255.,255.,255.,127.)));
    packedParts[k]=q.x|(q.y<<8)|(q.z<<16)|(q.w<<24)|(split?0x80000000u:0u);
  }
  detail=packedParts;
}
