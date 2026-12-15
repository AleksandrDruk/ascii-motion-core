uniform highp sampler2DArray glyphBank;
float glyphInk(float code,vec2 uv,float height) {
  if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return 0.;
  float lod=log2(float(textureSize(glyphBank,0).x)/max(1.,height));
  return textureLod(glyphBank,vec3(uv,code),max(0.,lod)).r;
}
