#include "canvas_scene.hpp"
#include "gpu_compositor.hpp"
#include "scene_json.hpp"
#include <lunasvg.h>
#include <ft2build.h>
#include FT_FREETYPE_H
#include FT_OUTLINE_H
#include FT_MULTIPLE_MASTERS_H
#define STBI_ONLY_JPEG
#define STBI_ONLY_PNG
#define STBI_MAX_DIMENSIONS 4096
#define STB_IMAGE_IMPLEMENTATION
#include "stb/stb_image.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <map>
#include <stdexcept>
#include <vector>
using J=loliqq_core_json::Json;
namespace {
Color parseColor(const J&j,const char*k,const char*def="#ffffff"){
 auto s=j.getString(k,def);if(s.size()!=7&&s.size()!=9)return Styles::color(def);
 auto c=Styles::color(s.substr(0,7));if(s.size()==9)c.a=static_cast<uint8_t>(std::stoul(s.substr(7),nullptr,16));return c;
}
std::vector<uint32_t> codepoints(const std::string&s){
 std::vector<uint32_t> out;
 for(size_t i=0;i<s.size();){uint32_t c=(unsigned char)s[i++];int n=0;if(c>=0xc2&&c<=0xdf){c&=31;n=1;}else if(c>=0xe0&&c<=0xef){c&=15;n=2;}else if(c>=0xf0&&c<=0xf4){c&=7;n=3;}else if(c>=128){out.push_back(0xfffd);continue;}
 bool valid=true;for(int k=0;k<n;k++){if(i>=s.size()||((unsigned char)s[i]&0xc0)!=0x80){valid=false;break;}c=(c<<6)|((unsigned char)s[i++]&63);}out.push_back(valid&&c<=0x10ffff&&!(c>=0xd800&&c<=0xdfff)?c:0xfffd);
 }return out;
}
bool isCjk(uint32_t cp){return (cp>=0x2e80&&cp<=0x9fff)||(cp>=0xf900&&cp<=0xfaff)||(cp>=0x20000&&cp<=0x323af)||(cp>=0xff01&&cp<=0xff60);}
constexpr float smallCjkLimit = 14.f;
FT_Pos smallCjkStrokeGain(float size, int weight) {
 // At ten physical pixels a thin stroke can cover only part of a pixel.
 // Reinforce regular outlines by at most 1/8 px and taper to zero at 14 px.
 const auto sizeFactor = std::clamp((smallCjkLimit - size) / 4.f, 0.f, 1.f);
 const auto weightFactor = std::clamp((500 - weight) / 100.f, 0.f, 1.f);
 return std::lround(8.f * sizeFactor * weightFactor);
}
using CoverageTable = std::array<uint8_t, 256>;

const CoverageTable& smallTextCoverage(Color ink) {
 // Use a proxy for the backdrop because text textures also paint on moving
 // and translucent surfaces. Match a fraction of the linear-light result
 // in the renderer's usual sRGB blend, with more contrast for darker ink.
 constexpr size_t buckets = 17;
 static const auto tables = [] {
  std::array<CoverageTable, buckets> result{};
  const auto linearize = [](double value) {
   return value <= 0.04045 ? value / 12.92 : std::pow((value + 0.055) / 1.055, 2.4);
  };
  const auto encode = [](double value) {
   return value <= 0.0031308 ? 12.92 * value : 1.055 * std::pow(value, 1.0 / 2.4) - 0.055;
  };
  for (size_t bucket = 0; bucket < result.size(); ++bucket) {
   const double foreground = double(bucket) / (buckets - 1);
   const double backdrop = 1.0 - foreground;
   const double linearForeground = linearize(foreground);
   const double linearBackdrop = linearize(backdrop);
   for (size_t alpha = 1; alpha < 255; ++alpha) {
    const double coverage = double(alpha) / 255.0;
    const double contrast = 0.38 * linearBackdrop;
    const double adjusted = coverage + contrast * coverage * (1.0 - coverage);
    double corrected = adjusted;
    if (bucket != (buckets - 1) / 2) {
     const double blended = encode(linearBackdrop + adjusted * (linearForeground - linearBackdrop));
     const double target = (blended - backdrop) / (foreground - backdrop);
     corrected += 0.10 * (target - adjusted);
    }
    result[bucket][alpha] = uint8_t(std::lround(255.0 * std::clamp(corrected, 0.0, 1.0)));
   }
   result[bucket][255] = 255;
  }
  return result;
 }();
 const unsigned luminance = 2126u * ink.r + 7152u * ink.g + 722u * ink.b;
 const size_t index = (luminance * (buckets - 1) + 1275000u) / 2550000u;
 return tables[index];
}
struct Glyph{int left=0,top=0,w=0,h=0;float advance=0;std::vector<uint8_t> mask;};
struct TaskShot{int w=0,h=0;uint64_t used=0;std::vector<uint8_t> pixels;};
std::map<std::string,TaskShot> taskShots;
uint64_t shotClock=0;
struct Image{SDL_Texture* texture=nullptr;int w=0,h=0;size_t bytes=0;uint64_t used=0;};
void drawRoundedTexture(SDL_Renderer*renderer,SDL_Texture*texture,const SDL_FRect&box,float radius,Uint8 opacity){
 radius=std::clamp(radius,0.f,std::min(box.w,box.h)*.5f);if(radius<.5f){SDL_RenderCopyF(renderer,texture,nullptr,&box);return;}
 constexpr int steps=8;std::vector<SDL_Vertex> vertices;vertices.reserve(1+4*(steps+1));
 SDL_Vertex center{{box.x+box.w*.5f,box.y+box.h*.5f},{255,255,255,opacity},{.5f,.5f}};vertices.push_back(center);
 const float cx[]={box.x+radius,box.x+box.w-radius,box.x+box.w-radius,box.x+radius};
 const float cy[]={box.y+radius,box.y+radius,box.y+box.h-radius,box.y+box.h-radius};
 const float start[]={float(M_PI),float(-M_PI_2),0.f,float(M_PI_2)};
 for(int corner=0;corner<4;corner++)for(int i=0;i<=steps;i++){
  const float angle=start[corner]+float(M_PI_2)*i/steps,x=cx[corner]+std::cos(angle)*radius,y=cy[corner]+std::sin(angle)*radius;
  vertices.push_back({{x,y},{255,255,255,opacity},{(x-box.x)/box.w,(y-box.y)/box.h}});
 }
 std::vector<int> indices;indices.reserve((vertices.size()-1)*3);for(int i=1;i<int(vertices.size());i++){indices.push_back(0);indices.push_back(i);indices.push_back(i+1<int(vertices.size())?i+1:1);}
 SDL_RenderGeometry(renderer,texture,vertices.data(),int(vertices.size()),indices.data(),int(indices.size()));
}
}
struct CanvasScene::State{
 std::string assetRoot;SDL_Renderer* painter;Rounded rounded;FT_Library ft{};FT_Face latin{},cjk{},unified{};std::vector<FT_Fixed> coordinates;FT_UInt weightAxis=0;FT_Fixed minWeight=400*65536,maxWeight=500*65536;int currentWeight=-1;J commands;bool enabled=false;
 GpuCompositor gpu;
 std::map<uint64_t,Glyph> glyphs;std::map<std::string,Image> texts;size_t textBytes=0;std::map<std::string,Image> images;std::map<std::string,Image> vectors;size_t vectorBytes=0;size_t imageBytes=0;uint64_t clock=0;
 State(SDL_Renderer*p,const std::string&a,Rounded r):assetRoot(a+"/"),painter(p),rounded(std::move(r)){
  if(FT_Init_FreeType(&ft)||FT_New_Face(ft,(a+"/DejaVuSans.ttf").c_str(),0,&latin)||FT_New_Face(ft,(a+"/CJK.ttf").c_str(),0,&cjk))throw std::runtime_error("Cannot load UI fonts");
  const std::string cachedFont="/userdisk/loli-frame-lab/fonts/NotoSansSC-UI-a3041811.ttf";
  FT_Error fontError=FT_New_Face(ft,cachedFont.c_str(),0,&unified);
  if(fontError)fontError=FT_New_Face(ft,(a+"/NotoSansSC-UI.ttf").c_str(),0,&unified);
  if(!fontError){
   FT_MM_Var* variation=nullptr;
   if(!FT_Get_MM_Var(unified,&variation)){
    for(FT_UInt i=0;i<variation->num_axis;i++){coordinates.push_back(variation->axis[i].def);if(variation->axis[i].tag==FT_MAKE_TAG('w','g','h','t')){weightAxis=i;minWeight=variation->axis[i].minimum;maxWeight=variation->axis[i].maximum;}}
    FT_Done_MM_Var(ft,variation);
   }
  }
 }
 ~State(){for(auto&[k,v]:texts)gpu.destroyTexture(v.texture);for(auto&[k,t]:vectors)gpu.destroyTexture(t.texture);for(auto&[k,v]:images)gpu.destroyTexture(v.texture);if(unified)FT_Done_Face(unified);if(cjk)FT_Done_Face(cjk);if(latin)FT_Done_Face(latin);if(ft)FT_Done_FreeType(ft);}
 const Glyph&glyph(uint32_t cp,float size,int weight=400,bool modern=true,unsigned phase=0){const auto size64=unsigned(std::round(size*64));uint64_t key=(modern?(uint64_t(1)<<63):0)|(uint64_t(weight)<<48)|(uint64_t(phase)<<45)|(uint64_t(size64)<<32)|cp;auto it=glyphs.find(key);if(it!=glyphs.end())return it->second;
  if(glyphs.size()>4096)glyphs.clear();FT_Face face=modern&&unified&&FT_Get_Char_Index(unified,cp)?unified:(FT_Get_Char_Index(latin,cp)?latin:cjk);
  if(face==unified&&!coordinates.empty()&&currentWeight!=weight){coordinates[weightAxis]=std::clamp(FT_Fixed(weight*65536),minWeight,maxWeight);FT_Set_Var_Design_Coordinates(face,FT_UInt(coordinates.size()),coordinates.data());currentWeight=weight;}
  FT_Set_Char_Size(face,0,FT_F26Dot6(size64),72,72);Glyph g;
  FT_Vector delta{FT_Pos(phase)*16,0};FT_Set_Transform(face,nullptr,phase?&delta:nullptr);
  // Tiny CJK strokes need fitting on both axes. Light hinting plus fractional
  // origins spreads equal stems over different pixel columns at these sizes.
  const bool fittedCjk=isCjk(cp)&&(!modern||size<=smallCjkLimit);
  const auto hint=FT_LOAD_NO_BITMAP|(fittedCjk?(FT_LOAD_FORCE_AUTOHINT|FT_LOAD_TARGET_NORMAL):(modern?FT_LOAD_TARGET_LIGHT:FT_LOAD_TARGET_NORMAL));
  if(!FT_Load_Char(face,cp,hint)){
   auto* slot = face->glyph;
   g.advance = modern ? float(slot->linearHoriAdvance) / 65536.f : float(slot->advance.x) / 64.f;
   bool loaded = true;
   if (modern && fittedCjk && size64 % 64 != 0) {
    // Fit the outline at an integer pixel size, keeping the exact layout advance.
    const auto pixelSize = FT_F26Dot6((size64 + 32) / 64 * 64);
    loaded = !FT_Set_Char_Size(face, 0, pixelSize, 72, 72) && !FT_Load_Char(face, cp, hint);
   }
   if (loaded && slot->format == FT_GLYPH_FORMAT_OUTLINE) {
    const FT_Pos syntheticWeight = face != unified ? (weight - 400) * 64 / 400 : 0;
    const FT_Pos opticalGain = modern && fittedCjk ? smallCjkStrokeGain(size64 / 64.f, weight) : 0;
    const FT_Pos grade = syntheticWeight + opticalGain;
    if (grade) FT_Outline_EmboldenXY(&slot->outline, grade, grade);
   }
   auto* s = slot;
   if(loaded&&!FT_Render_Glyph(s,FT_RENDER_MODE_NORMAL)){
    g.left=s->bitmap_left;
    g.top=s->bitmap_top;
    g.w=s->bitmap.width;
    g.h=s->bitmap.rows;
    if(g.w>0&&g.h>0){
     g.mask.resize(g.w*g.h);
     for(int y=0;y<g.h;y++)std::copy_n(s->bitmap.buffer+y*s->bitmap.pitch,g.w,g.mask.data()+y*g.w);
    }
   }
  }
  return glyphs.emplace(key,std::move(g)).first->second;
 }
 // Layout and painting share this exact glyph cache, font fallback and hinting.
 std::string metrics(const std::string&input){
  J request;if(!J::parse(input,request)||!request.isObj())return "[]";
  const float size=std::clamp(float(request.getNumber("size",16)),8.f,64.f);const int weight=std::clamp(int(request.getNumber("weight",400)),400,600);
  const bool modern=request.getString("font","modern")!="classic";
  std::string out="[";bool first=true;
  for(auto cp:codepoints(request.getString("text").substr(0,16384))){
   if(!first)out+=",";first=false;const auto&g=glyph(cp,size,weight,modern);
   out+="["+std::to_string(cp)+","+std::to_string(g.advance)+"]";
  }
  return out+"]";
 }
 void copyF(SDL_Texture*t,const SDL_Rect*,const SDL_FRect*box){if(gpu.frameActive()){Uint8 a=255;SDL_GetTextureAlphaMod(t,&a);gpu.texture(t,*box,0,a/255.f);}else SDL_RenderCopyF(painter,t,nullptr,box);}
 void copy(SDL_Texture*t,const SDL_Rect*,const SDL_Rect*box){SDL_FRect dst{float(box->x),float(box->y),float(box->w),float(box->h)};copyF(t,nullptr,&dst);}
 void text(const J&j,SDL_FRect box){
  const Uint8 opacity=Uint8(255*std::clamp(j.getNumber("opacity",1),0.0,1.0));
  const bool modern=j.getString("font","modern")!="classic";
  const int origin=int(std::floor(box.x));
  const float offset=modern?std::round((box.x-origin)*4)/4.f:0.f;
  const int tw=std::max(1,int(std::ceil(box.w+offset))),th=std::max(1,int(std::ceil(box.h)));
  const SDL_Rect target{int(std::floor(box.x)),int(std::floor(box.y)),tw,th};
  if(size_t(tw)*th>1048576)return;
  const int weight=std::clamp(int(j.getNumber("weight",400)),400,600);
  const float available=tw-offset;
  const bool fixedBaseline=j.getBool("fixedBaseline");
  auto key=std::string(modern?"modern|":"classic|")+std::to_string(weight)+"|"+j.getString("text")+"|"+std::to_string(tw)+","+std::to_string(th)+","+std::to_string(offset)+","+std::to_string(j.getNumber("size",16))+","+std::to_string(j.getNumber("lineHeight",0))+j.getString("color")+j.getString("align")+j.getString("valign")+(j.getBool("wrap")?"w":"s")+(fixedBaseline?"|baseline":"");
  auto cached=texts.find(key);if(cached!=texts.end()){cached->second.used=++clock;SDL_SetTextureAlphaMod(cached->second.texture,opacity);copy(cached->second.texture,nullptr,&target);return;}
  auto chars=codepoints(j.getString("text").substr(0,16384));
  const float size=std::clamp(float(j.getNumber("size",16)),8.f,64.f);
  const float requestedLineH=float(j.getNumber("lineHeight",size+5));
  const float lineH=modern?std::max(size,requestedLineH):std::max(std::ceil(size),std::floor(requestedLineH));bool wrap=j.getBool("wrap",false);Color c=parseColor(j,"color");
  int lines=std::max(1,int(box.h/lineH));std::vector<std::vector<uint32_t>> rows(1);float used=0;
  for(auto cp:chars){if(cp=='\r')continue;float advance=glyph(cp,size,weight,modern).advance;if(cp=='\n'||used+advance>available){if(!wrap||int(rows.size())>=lines){auto&row=rows.back();while(!row.empty()&&used+glyph(0x2026,size,weight,modern).advance>available){used-=glyph(row.back(),size,weight,modern).advance;row.pop_back();}row.push_back(0x2026);break;}rows.emplace_back();used=0;if(cp=='\n')continue;}rows.back().push_back(cp);used+=advance;}
  SDL_Surface*surface=SDL_CreateRGBSurfaceWithFormat(0,tw,th,32,SDL_PIXELFORMAT_RGBA32);if(!surface)return;SDL_FillRect(surface,nullptr,0);
  int ascent=0,descent=0;
  const auto measureInk = [&](uint32_t cp) {
   const auto& g = glyph(cp, size, weight, modern);
   ascent = std::max(ascent, g.top);
   descent = std::max(descent, g.h - g.top);
  };
  if (fixedBaseline) {
   for (const auto cp : {0x56fdu, 0x48u, 0x67u, 0xc9u}) measureInk(cp); // 国, H, g, É
  } else {
   for (const auto& row : rows) for (const auto cp : row) measureInk(cp);
  }
  // Center the visible ink, not an assumed baseline=size. Keep one baseline grid
  // for the entire multiline block so mixed Chinese/Latin rows stay aligned.
  const int inkHeight=ascent+descent;const float leading=std::max(0.f,(lineH-inkHeight)/2);
  float y=leading;if(j.getString("valign")=="center")y=std::max(0.f,(th-(int(rows.size())-1)*lineH-inkHeight)/2);
  const auto& smallCoverage = smallTextCoverage(c);
  for(auto&row:rows){float rowWidth=0;for(auto cp:row)rowWidth+=glyph(cp,size,weight,modern).advance;float x=offset;if(j.getString("align")=="center")x+=std::max(0.f,(available-rowWidth)/2);else if(j.getString("align")=="right")x+=std::max(0.f,available-rowWidth);
   int baseline=(modern?int(std::round(y)):int(y))+ascent;
   // Fractional mask variants move ink, not advances. The pen stays exact.
   for (auto cp : row) {
    const bool smallCjk = modern && size <= smallCjkLimit && isCjk(cp);
    const int q = modern && !smallCjk ? int(std::round(x * 4)) : int(std::round(x)) * 4;
    const auto& g = glyph(cp, size, weight, modern, unsigned(q % 4));
    for (int dy = 0; dy < g.h; ++dy) {
     const int py = baseline - g.top + dy;
     if (py < 0 || py >= th) continue;
     auto* rowPixels = static_cast<uint8_t*>(surface->pixels) + py * surface->pitch;
     for (int dx = 0; dx < g.w; ++dx) {
      const int px = q / 4 + g.left + dx;
      if (px < 0 || px >= tw) continue;
      const auto coverage = g.mask[dy * g.w + dx];
      const unsigned alpha = (smallCjk ? smallCoverage[coverage] : coverage) * unsigned(c.a) / 255;
      if (!alpha) continue;
      auto* dst = rowPixels + px * 4;
      dst[0] = c.r;
      dst[1] = c.g;
      dst[2] = c.b;
      dst[3] = uint8_t(alpha + unsigned(dst[3]) * (255 - alpha) / 255);
     }
    }
    x += g.advance;
   }
   y += lineH;
  }
  auto*texture=gpu.createTexture(painter,surface);SDL_FreeSurface(surface);if(!texture)return;SDL_SetTextureBlendMode(texture,SDL_BLENDMODE_BLEND);size_t bytes=size_t(tw)*th*4;
  while(!texts.empty()&&(textBytes+bytes>6*1024*1024||texts.size()>=256)){auto oldest=std::min_element(texts.begin(),texts.end(),[](auto&a,auto&b){return a.second.used<b.second.used;});textBytes-=oldest->second.bytes;gpu.destroyTexture(oldest->second.texture);texts.erase(oldest);}
  textBytes+=bytes;texts.emplace(key,Image{texture,tw,th,bytes,++clock});SDL_SetTextureAlphaMod(texture,opacity);copy(texture,nullptr,&target);
 }
 Image*image(const std::string&input,int targetW,int targetH,float radius){
  std::string path=input;
  if(path.rfind("task://",0)==0){
   const auto id=path.substr(7,path.find('?')==std::string::npos?std::string::npos:path.find('?')-7);
   auto shot=taskShots.find(id);if(shot==taskShots.end())return nullptr;
   auto cached=images.find(path);if(cached!=images.end()){cached->second.used=++clock;return &cached->second;}
   auto&v=shot->second;const size_t bytes=v.pixels.size();
   // One texture per snapshot, independent of animated card dimensions.
   while(!images.empty()&&(imageBytes+bytes>8*1024*1024||images.size()>=128)){auto old=std::min_element(images.begin(),images.end(),[](auto&a,auto&b){return a.second.used<b.second.used;});imageBytes-=old->second.bytes;gpu.destroyTexture(old->second.texture);images.erase(old);}
   auto*surface=SDL_CreateRGBSurfaceWithFormatFrom(v.pixels.data(),v.w,v.h,32,v.w*4,SDL_PIXELFORMAT_RGBA32);
   auto*texture=surface?gpu.createTexture(painter,surface):nullptr;if(surface)SDL_FreeSurface(surface);if(!texture)return nullptr;
   SDL_SetTextureScaleMode(texture,SDL_ScaleModeLinear);imageBytes+=bytes;return &images.emplace(path,Image{texture,v.w,v.h,bytes,++clock}).first->second;
  }
  if(path.rfind("asset://",0)==0){const auto relative=path.substr(8);if(relative.empty()||relative.front()=='/'||relative.find("..")!=std::string::npos)return nullptr;path=assetRoot+relative;}
  else if(path.empty()||path.rfind("/userdisk/",0)!=0)return nullptr;
  targetW=std::clamp(targetW,1,1024);targetH=std::clamp(targetH,1,1024);
  const auto key=path+":"+std::to_string(targetW)+":"+std::to_string(targetH)+":"+std::to_string(radius);
  auto it=images.find(key);if(it!=images.end()){it->second.used=++clock;return &it->second;}
  int w=0,h=0,ch=0;if(!stbi_info(path.c_str(),&w,&h,&ch)||w<1||h<1||w>2048||h>2048||size_t(w)*h>2097152)return nullptr;
  auto*source=stbi_load(path.c_str(),&w,&h,&ch,4);if(!source)return nullptr;
  float scale=radius>0?std::max(float(targetW)/w,float(targetH)/h):std::min(float(targetW)/w,float(targetH)/h);
  int tw=radius>0?targetW:std::max(1,int(w*scale)),th=radius>0?targetH:std::max(1,int(h*scale));
  const float left=(w-tw/scale)/2,top=(h-th/scale)/2;
  std::vector<uint8_t> small(size_t(tw)*th*4);radius=std::clamp(radius,0.f,std::min(tw,th)/2.f);
  for(int y=0;y<th;y++)for(int x=0;x<tw;x++){
   int x0=std::clamp(int(left+x/scale),0,w-1),x1=std::clamp(int(std::ceil(left+(x+1)/scale)),x0+1,w);
   int y0=std::clamp(int(top+y/scale),0,h-1),y1=std::clamp(int(std::ceil(top+(y+1)/scale)),y0+1,h);
   uint64_t sum[4]={};int count=0;
   for(int sy=y0;sy<y1;sy++)for(int sx=x0;sx<x1;sx++){auto*p=source+(size_t(sy)*w+sx)*4;for(int c=0;c<4;c++)sum[c]+=p[c];count++;}
   auto*out=small.data()+(size_t(y)*tw+x)*4;for(int c=0;c<4;c++)out[c]=uint8_t(sum[c]/count);
   if(radius>0){float dx=std::max(std::max(radius-x-.5f,x+.5f-(tw-radius)),0.f),dy=std::max(std::max(radius-y-.5f,y+.5f-(th-radius)),0.f);if(dx||dy)out[3]=uint8_t(out[3]*std::clamp(radius+.5f-std::sqrt(dx*dx+dy*dy),0.f,1.f));}
  }
  stbi_image_free(source);size_t bytes=size_t(tw)*th*4;
  while(!images.empty()&&(imageBytes+bytes>8*1024*1024||images.size()>=128)){auto oldest=std::min_element(images.begin(),images.end(),[](auto&a,auto&b){return a.second.used<b.second.used;});imageBytes-=oldest->second.bytes;gpu.destroyTexture(oldest->second.texture);images.erase(oldest);}
  auto*surface=SDL_CreateRGBSurfaceWithFormatFrom(small.data(),tw,th,32,tw*4,SDL_PIXELFORMAT_RGBA32);auto*t=surface?gpu.createTexture(painter,surface):nullptr;if(surface)SDL_FreeSurface(surface);if(!t)return nullptr;
  SDL_SetTextureBlendMode(t,SDL_BLENDMODE_BLEND);imageBytes+=bytes;return &images.emplace(key,Image{t,tw,th,bytes,++clock}).first->second;
 }
 void glass(const J&j,SDL_FRect box,bool fullBlur=false){
  const float strength=std::clamp(float(j.getNumber("strength",0)),0.f,16.f);
  const double opacity=std::clamp(j.getNumber("opacity",1),0.0,1.0);
  if(fullBlur&&(strength<=0||opacity<=0))return;
  if(fullBlur&&gpu.frameActive()){
   gpu.shape(box,0,0,0,0,0,lflgpu::Blur,strength,float(opacity));
   return;
  }
  if(gpu.frameActive()){auto c=parseColor(j,"color","#202020dd");gpu.shape(box,float(j.getNumber("radius",14)),c.r/255.f,c.g/255.f,c.b/255.f,c.a/255.f,lflgpu::Glass,float(j.getNumber("refraction",0)),float(j.getNumber("opacity",1)));return;}

  int outputW=0,outputH=0;SDL_GetRendererOutputSize(painter,&outputW,&outputH);
  SDL_Rect area{std::max(0,int(box.x)),std::max(0,int(box.y)),int(box.w),int(box.h)};
  area.w=std::min(area.w,outputW-area.x);area.h=std::min(area.h,outputH-area.y);if(area.w<=0||area.h<=0)return;
  const int w=area.w,h=area.h,dw=(w+3)/4,dh=(h+3)/4;
  std::vector<uint32_t> pixels(size_t(w)*h);if(SDL_RenderReadPixels(painter,&area,SDL_PIXELFORMAT_ARGB8888,pixels.data(),w*4))return;
  std::vector<std::array<int,3>> low(size_t(dw)*dh),tmp(low.size()),blur(low.size());
  for(int y=0;y<dh;y++)for(int x=0;x<dw;x++){int n=0;auto&v=low[y*dw+x];for(int yy=y*4;yy<std::min(h,y*4+4);yy++)for(int xx=x*4;xx<std::min(w,x*4+4);xx++){auto p=pixels[yy*w+xx];v[0]+=(p>>16)&255;v[1]+=(p>>8)&255;v[2]+=p&255;n++;}for(auto&c:v)c/=n;}
  const float spacing=fullBlur?strength/8.f:1.f;
  // Interpolate taps between low-resolution pixels to avoid jumps as blur increases.
  auto pass=[&](const auto& input,auto& result,bool horizontal){
   const int stride=horizontal?1:dw, limit=horizontal?dw:dh;
   for(int k=-2;k<=2;k++){
    const float delta=k*spacing;
    const int whole=int(std::floor(delta));
    const float fraction=delta-whole;
    for(int y=0;y<dh;y++)for(int x=0;x<dw;x++){
     const int pos=horizontal?x:y;
     const int base=horizontal?y*dw:x;
     const auto& lo=input[base+std::clamp(pos+whole,0,limit-1)*stride];
     const auto& hi=input[base+std::clamp(pos+whole+1,0,limit-1)*stride];
     auto& dst=result[y*dw+x];
     for(int c=0;c<3;c++)dst[c]+=int((lo[c]+(hi[c]-lo[c])*fraction)*256.f);
    }
   }
   for(auto& pixel:result)for(int& channel:pixel)channel/=1280;
  };
  pass(low,tmp,true);pass(tmp,blur,false);
  Color tint=fullBlur?Color{0,0,0,0}:parseColor(j,"color","#202020dd");
  const float radius=fullBlur?0.f:std::clamp(float(j.getNumber("radius",14)),0.f,std::min(w,h)/2.f);
  const float lens=fullBlur?0.f:std::clamp(float(j.getNumber("refraction",0)),0.f,8.f);
  for(int y=0;y<h;y++)for(int x=0;x<w;x++){
   const float edge=float(std::min({x,y,w-1-x,h-1-y}));
   const float influence=std::max(0.f,1.f-edge/12.f),bend=lens*influence*influence;
   float fx=std::clamp(x+(x-w*.5f)/std::max(1.f,w*.5f)*bend,0.f,float(w-1))/4.f;
   float fy=std::clamp(y+(y-h*.5f)/std::max(1.f,h*.5f)*bend,0.f,float(h-1))/4.f;int ix=int(fx),iy=int(fy);float dx=fx-ix,dy=fy-iy;int out[3];
   for(int c=0;c<3;c++){float top=blur[iy*dw+ix][c]*(1-dx)+blur[iy*dw+std::min(ix+1,dw-1)][c]*dx;float bottom=blur[std::min(iy+1,dh-1)*dw+ix][c]*(1-dx)+blur[std::min(iy+1,dh-1)*dw+std::min(ix+1,dw-1)][c]*dx;int base=int(top*(1-dy)+bottom*dy);int tc=c==0?tint.r:c==1?tint.g:tint.b;out[c]=(base*(255-tint.a)+tc*tint.a)/255;}
   float qx=std::max(std::max(radius-x-.5f,x+.5f-(w-radius)),0.f),qy=std::max(std::max(radius-y-.5f,y+.5f-(h-radius)),0.f);
   float distance=(qx>0||qy>0)?std::sqrt(qx*qx+qy*qy)-radius:std::max(std::max(-x-.5f,x+.5f-w),std::max(-y-.5f,y+.5f-h));
   int alpha=int(255*std::clamp(.5f-distance,0.f,1.f)*opacity);if(!fullBlur&&distance> -1.3f)for(auto&c:out)c=std::min(255,c+9);
   pixels[y*w+x]=(uint32_t(alpha)<<24)|(out[0]<<16)|(out[1]<<8)|out[2];
  }
  auto*surface=SDL_CreateRGBSurfaceWithFormatFrom(pixels.data(),w,h,32,w*4,SDL_PIXELFORMAT_ARGB8888);auto*t=surface?gpu.createTexture(painter,surface):nullptr;if(surface)SDL_FreeSurface(surface);if(!t)return;
  SDL_SetTextureBlendMode(t,SDL_BLENDMODE_BLEND);SDL_Rect destination{area.x,area.y,w,h};copy(t,nullptr,&destination);gpu.destroyTexture(t);
 }
 void vector(const J&j,SDL_FRect box){
  auto data=j.getString("data");if(data.size()>16384)return;
  int w=std::clamp(int(box.w),1,256),h=std::clamp(int(box.h),1,256);
  auto key=std::to_string(w)+":"+std::to_string(h)+":"+data;auto it=vectors.find(key);SDL_Texture*t=nullptr;
  if(it!=vectors.end()){it->second.used=++clock;t=it->second.texture;}else{
   auto doc=lunasvg::Document::loadFromData(data);if(!doc)return;auto bitmap=doc->renderToBitmap(w,h);bitmap.convertToRGBA();
   auto*s=SDL_CreateRGBSurfaceWithFormatFrom(bitmap.data(),w,h,32,bitmap.stride(),SDL_PIXELFORMAT_RGBA32);if(!s)return;t=gpu.createTexture(painter,s);SDL_FreeSurface(s);if(!t)return;SDL_SetTextureBlendMode(t,SDL_BLENDMODE_BLEND);
   const size_t bytes=size_t(w)*h*4;
   while(!vectors.empty()&&(vectors.size()>=128||vectorBytes+bytes>8*1024*1024)){
    auto oldest=std::min_element(vectors.begin(),vectors.end(),[](auto&a,auto&b){return a.second.used<b.second.used;});
    vectorBytes-=oldest->second.bytes;gpu.destroyTexture(oldest->second.texture);vectors.erase(oldest);
   }
   vectorBytes+=bytes;vectors.emplace(key,Image{t,w,h,bytes,++clock});
  }SDL_SetTextureAlphaMod(t,Uint8(255*std::clamp(j.getNumber("opacity",1),0.0,1.0)));copyF(t,nullptr,&box);
 }
 void draw(){const bool accelerated=gpu.begin(painter);drawCommands();if(accelerated&&!gpu.finish(painter))drawCommands();SDL_RenderPresent(painter);}
 void drawCommands(){SDL_RenderSetClipRect(painter,nullptr);SDL_SetRenderDrawColor(painter,21,23,27,255);SDL_RenderClear(painter);
  for(const auto&j:commands.arr){if(!j.isObj())continue;SDL_FRect box{float(j.getNumber("x")),float(j.getNumber("y")),float(j.getNumber("w")),float(j.getNumber("h"))};if(box.w<=0||box.h<=0||box.w>4096||box.h>4096)continue;
   auto*cl=j.get("clip");SDL_Rect clip{int(box.x),int(box.y),int(std::ceil(box.w)),int(std::ceil(box.h))};if(cl&&cl->isArr()&&cl->arr.size()==4){SDL_Rect outer{int(cl->arr[0].numVal),int(cl->arr[1].numVal),int(cl->arr[2].numVal),int(cl->arr[3].numVal)};if(!SDL_IntersectRect(&clip,&outer,&clip))continue;}SDL_RenderSetClipRect(painter,&clip);if(gpu.frameActive())gpu.clip(clip);
   auto kind=j.getString("kind");if(kind=="rect"){auto c=parseColor(j,"color");c.a=Uint8(c.a*std::clamp(j.getNumber("opacity",1),0.0,1.0));if(gpu.frameActive())gpu.shape(box,float(j.getNumber("radius")),c.r/255.f,c.g/255.f,c.b/255.f,c.a/255.f);else rounded(box,float(j.getNumber("radius")),c,c);}
   else if(kind=="videoHole"){if(gpu.frameActive()){gpu.shape(box,0,0,0,0,0,lflgpu::Hole);continue;}SDL_SetRenderDrawBlendMode(painter,SDL_BLENDMODE_NONE);SDL_SetRenderDrawColor(painter,0,0,0,0);SDL_RenderFillRectF(painter,&box);SDL_SetRenderDrawBlendMode(painter,SDL_BLENDMODE_BLEND);}
   else if(kind=="text")text(j,box);
   else if(kind=="svg")vector(j,box);
   else if(kind=="glass"||kind=="blur")glass(j,box,kind=="blur");
   else if(kind=="image"){
    const auto path=j.getString("path");
    if(!gpu.frameActive()&&path.rfind("task://navigation?",0)==0){auto shot=taskShots.find("navigation");if(shot!=taskShots.end()&&gpu.draw(painter,shot->second.pixels,shot->second.w,shot->second.h,shot->second.used,box,float(j.getNumber("radius")),float(j.getNumber("opacity",1))))continue;}
    auto*p=image(path,int(box.w),int(box.h),float(j.getNumber("radius")));if(p){float ratio=std::min(box.w/p->w,box.h/p->h);SDL_FRect dst{box.x+(box.w-p->w*ratio)/2,box.y+(box.h-p->h*ratio)/2,p->w*ratio,p->h*ratio};SDL_SetTextureAlphaMod(p->texture,Uint8(255*std::clamp(j.getNumber("opacity",1),0.0,1.0)));if(j.getString("path").rfind("task://",0)==0){if(gpu.frameActive())gpu.texture(p->texture,dst,float(j.getNumber("radius")),float(j.getNumber("opacity",1)));else drawRoundedTexture(painter,p->texture,dst,float(j.getNumber("radius")),Uint8(255*std::clamp(j.getNumber("opacity",1),0.0,1.0)));}else copyF(p->texture,nullptr,&dst);}}
  }SDL_RenderSetClipRect(painter,nullptr);
 }
};
CanvasScene::CanvasScene(SDL_Renderer*p,const std::string&a,Rounded r):state(new State(p,a,std::move(r))){}
CanvasScene::~CanvasScene()=default;
void CanvasScene::update(const std::string&s){J j;if(s.size()>1048576||!J::parse(s,j)||!j.isArr()||j.arr.size()>2048)throw std::runtime_error("Invalid display list");state->commands=std::move(j);state->enabled=true;}
bool CanvasScene::active()const{return state->enabled;}
std::string CanvasScene::metrics(const std::string&s){return state->metrics(s);}
void CanvasScene::draw(){state->draw();}
void CanvasScene::prepareGpu(){state->gpu.prepare();}

void CanvasScene::capture(const std::string&id){
 if(id.empty()||id.size()>64||id.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-")!=std::string::npos)throw std::runtime_error("Invalid task snapshot id");
 int w=0,h=0;SDL_GetRendererOutputSize(state->painter,&w,&h);
 if(w<=0||h<=0||size_t(w)*h>1048576)throw std::runtime_error("Invalid snapshot size");
 std::vector<uint8_t> pixels(size_t(w)*h*4);
 if(SDL_RenderReadPixels(state->painter,nullptr,SDL_PIXELFORMAT_RGBA32,pixels.data(),w*4))throw std::runtime_error(SDL_GetError());
 const double scale=id=="navigation"?1.0:std::min(1.0,(id=="control"?64.0:640.0)/std::max(w,h));TaskShot shot;shot.w=std::max(1,int(w*scale));shot.h=std::max(1,int(h*scale));shot.used=++shotClock;shot.pixels.resize(size_t(shot.w)*shot.h*4);
 for(int y=0;y<shot.h;y++)for(int x=0;x<shot.w;x++){
  const int x0=x*w/shot.w,x1=(x+1)*w/shot.w,y0=y*h/shot.h,y1=(y+1)*h/shot.h;
  unsigned sum[4]={};unsigned n=0;
  for(int sy=y0;sy<y1;sy++)for(int sx=x0;sx<x1;sx++){auto*p=pixels.data()+(size_t(sy)*w+sx)*4;for(int c=0;c<4;c++)sum[c]+=p[c];n++;}
  auto*out=shot.pixels.data()+(size_t(y)*shot.w+x)*4;for(int c=0;c<4;c++)out[c]=uint8_t(sum[c]/n);
 }
 taskShots[id]=std::move(shot);
 while(taskShots.size()>(taskShots.count("control")?11u:10u)){auto old=taskShots.end();for(auto it=taskShots.begin();it!=taskShots.end();++it)if(it->first!="control"&&(old==taskShots.end()||it->second.used<old->second.used))old=it;if(old==taskShots.end())break;taskShots.erase(old);}
 // Drop previous revisions of this task's texture immediately.
 const auto prefix="task://"+id+"?";
 for(auto it=state->images.begin();it!=state->images.end();){if(it->first.rfind(prefix,0)==0){state->imageBytes-=it->second.bytes;state->gpu.destroyTexture(it->second.texture);it=state->images.erase(it);}else ++it;}
}

void CanvasScene::forget(const std::string&id){
 if(id=="*")taskShots.clear();else taskShots.erase(id);
 const auto prefix="task://"+id+"?";
 for(auto it=state->images.begin();it!=state->images.end();){if((id=="*"&&it->first.rfind("task://",0)==0)||it->first.rfind(prefix,0)==0){state->imageBytes-=it->second.bytes;state->gpu.destroyTexture(it->second.texture);it=state->images.erase(it);}else ++it;}
}
