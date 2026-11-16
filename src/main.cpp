#include "style.hpp"
#include "canvas_scene.hpp"
#include "pen_display.hpp"
#include "screenshot.hpp"
#include <csignal>
#include <chrono>
#include <SDL.h>
#include <ft2build.h>
#include FT_FREETYPE_H
#include <lunasvg.h>
#include <algorithm>
#include <cmath>
#include <filesystem>
#include <iostream>
#include <memory>
#include <stdexcept>
#include <vector>
#include <unistd.h>
#include <cerrno>
#include <cstdint>

static volatile sig_atomic_t interrupted=0;
static void onSignal(int){interrupted=1;}
struct Node {
 std::string id,cls,text;
 YGNodeRef layout=YGNodeNew();
 SDL_FRect rect{};
 std::vector<std::unique_ptr<Node>> children;
 Node(std::string i,std::string c,std::string t=""):id(std::move(i)),cls(std::move(c)),text(std::move(t)){}
 ~Node(){YGNodeFree(layout);}
 Node& add(std::string i,std::string c,std::string t=""){auto n=std::make_unique<Node>(i,c,t);YGNodeInsertChild(layout,n->layout,children.size());children.push_back(std::move(n));return *children.back();}
};
class Lab {
 std::unique_ptr<PenDisplay> pen;
 std::unique_ptr<CanvasScene> scene;
 std::string resourceRoot;
 Styles styles;
 Node root{"root","screen"};
 FT_Library ft{}; FT_Face font{};
 std::unique_ptr<lunasvg::Document> svg;
 SDL_Surface* canvas=nullptr;SDL_Renderer* painter=nullptr;
 SDL_Window* window=nullptr;SDL_Renderer* display=nullptr;SDL_Texture* frame=nullptr;
 std::vector<std::pair<std::string,SDL_Texture*>> svgCache;
 bool quit=false;
 bool light=false,playing=false,large=false;int track=0,width,height;float progress=.28f;
 void color(Color c){SDL_SetRenderDrawColor(painter,c.r,c.g,c.b,c.a);}
 Node* find(Node&n,const std::string&id){if(n.id==id)return &n;for(auto&ch:n.children)if(auto p=find(*ch,id))return p;return nullptr;}
 Properties props(Node&n){return styles.get(n.cls);}
 void apply(Node&n){styles.layout(n.layout,props(n));for(auto&c:n.children)apply(*c);}
 void place(Node&n,float x=0,float y=0){n.rect={x+YGNodeLayoutGetLeft(n.layout),y+YGNodeLayoutGetTop(n.layout),YGNodeLayoutGetWidth(n.layout),YGNodeLayoutGetHeight(n.layout)};for(auto&c:n.children)place(*c,n.rect.x,n.rect.y);}
 void roundRect(SDL_FRect r,float radius,Color top,Color bottom){
  if(r.w<=0||r.h<=0)return;
  radius=std::clamp(radius,0.f,std::min(r.w,r.h)/2);
  // Integrate four vertical samples at the two boundary pixels only.
  // Solid spans remain fast, and curved edges no longer stair-step.
  const int y0=int(std::floor(r.y)),y1=int(std::ceil(r.y+r.h));
  for(int y=y0;y<y1;y++){
   float left[4],right[4],minLeft=r.x+r.w,maxRight=r.x;int samples=0;
   for(int k=0;k<4;k++){
    float sy=y+(k+.5f)/4;
    if(sy<r.y||sy>=r.y+r.h){left[k]=right[k]=r.x;continue;}
    float cy=std::clamp(sy,r.y+radius,r.y+r.h-radius),dy=sy-cy;
    float inset=radius>0?radius-std::sqrt(std::max(0.f,radius*radius-dy*dy)):0;
    left[k]=r.x+inset;right[k]=r.x+r.w-inset;
    minLeft=std::min(minLeft,left[k]);maxRight=std::max(maxRight,right[k]);samples++;
   }
   if(!samples)continue;
   float t=std::clamp((y+.5f-r.y)/r.h,0.f,1.f);
   Color shade{Uint8(top.r+(bottom.r-top.r)*t),Uint8(top.g+(bottom.g-top.g)*t),Uint8(top.b+(bottom.b-top.b)*t),Uint8(top.a+(bottom.a-top.a)*t)};
   const auto baseAlpha=shade.a;
   // All samples' shared interior can be rendered in one opaque span.
   float innerLeft=minLeft,innerRight=maxRight;
   for(int k=0;k<4;k++){innerLeft=std::max(innerLeft,left[k]);innerRight=std::min(innerRight,right[k]);}
   int solidLeft=int(std::ceil(innerLeft)),solidRight=int(std::floor(innerRight));
   if(samples==4&&solidRight>solidLeft){color(shade);if(solidRight-solidLeft==1)SDL_RenderDrawPoint(painter,solidLeft,y);else SDL_RenderDrawLine(painter,solidLeft,y,solidRight-1,y);}
   auto edge=[&](int x){float coverage=0;for(int k=0;k<4;k++)coverage+=std::clamp(std::min(float(x+1),right[k])-std::max(float(x),left[k]),0.f,1.f);shade.a=Uint8(std::lround(coverage*baseAlpha/4));if(shade.a){color(shade);SDL_RenderDrawPoint(painter,x,y);}};
   int first=int(std::floor(minLeft)),last=int(std::ceil(maxRight));
   if(samples==4&&solidRight>solidLeft){
    for(int x=first;x<solidLeft;x++)edge(x);
    for(int x=solidRight;x<last;x++)edge(x);
   }else for(int x=first;x<last;x++)edge(x);
  }
 }
 void text(const std::string&s,SDL_FRect box,int size,Color c,bool centered=false){
  FT_Set_Pixel_Sizes(font,0,size);int total=0;for(unsigned char ch:s){if(FT_Load_Char(font,ch,FT_LOAD_TARGET_LIGHT)==0)total+=font->glyph->advance.x>>6;}
  int x=int(box.x)+(centered?std::max(0,(int(box.w)-total)/2):0);int baseline=int(box.y+(box.h-size)/2)+size-2;
  SDL_Rect clip{int(box.x),int(box.y),std::max(0,int(box.w)),std::max(0,int(box.h))};SDL_RenderSetClipRect(painter,&clip);
  for(unsigned char ch:s){if(FT_Load_Char(font,ch,FT_LOAD_RENDER|FT_LOAD_TARGET_LIGHT))continue;auto g=font->glyph;auto&b=g->bitmap;for(unsigned row=0;row<b.rows;row++)for(unsigned col=0;col<b.width;col++){Uint8 a=b.buffer[row*b.pitch+col];if(a){SDL_SetRenderDrawColor(painter,c.r,c.g,c.b,a);SDL_RenderDrawPoint(painter,x+g->bitmap_left+col,baseline-g->bitmap_top+row);}}x+=g->advance.x>>6;}
  SDL_RenderSetClipRect(painter,nullptr);
 }
 void vector(SDL_FRect box){
  int side=std::max(1,int(std::min(box.w,box.h)*(large?1.f:.72f)));std::string key=std::to_string(side);SDL_Texture*t=nullptr;
  for(auto&v:svgCache)if(v.first==key)t=v.second;
  if(!t){auto bmp=svg->renderToBitmap(side,side);bmp.convertToRGBA();auto*s=SDL_CreateRGBSurfaceWithFormatFrom(bmp.data(),side,side,32,bmp.stride(),SDL_PIXELFORMAT_RGBA32);if(!s)throw std::runtime_error(SDL_GetError());t=SDL_CreateTextureFromSurface(painter,s);SDL_FreeSurface(s);if(!t)throw std::runtime_error(SDL_GetError());SDL_SetTextureBlendMode(t,SDL_BLENDMODE_BLEND);svgCache.push_back({key,t});}
  SDL_FRect dst{box.x+(box.w-side)/2,box.y+(box.h-side)/2,float(side),float(side)};SDL_RenderCopyF(painter,t,nullptr,&dst);
 }
 void drawNode(Node&n){auto p=props(n);auto bg=p.find("background");if(bg!=p.end()){
   Color a,b;auto v=bg->second;if(v.starts_with("linear-gradient(")){auto comma=v.find(',');a=Styles::color(v.substr(16,7));b=Styles::color(v.substr(v.find('#',comma),7));}else a=b=Styles::color(v);
   roundRect(n.rect,p.count("border-radius")?std::stof(p["border-radius"]):0,a,b);
  }
  if(n.id=="art"||n.id=="vector")vector(n.rect);
  if(n.id=="progress"){auto r=n.rect;r.w*=progress;auto accent=styles.get("eyebrow")["color"];roundRect(r,2,Styles::color(accent),Styles::color(accent));}
  if(!n.text.empty())text(n.text,n.rect,p.count("font-size")?std::stoi(p["font-size"]):14,Styles::color(p.count("color")?p["color"]:"#ffffff"),n.cls=="button"||n.cls=="play");
  for(auto&c:n.children)drawNode(*c);
 }
public:
 Lab(std::string assets,int w,int h,bool headless,int ownerPid=0,bool direct=false):pen(ownerPid?new PenDisplay(ownerPid,!direct,w,h):nullptr),resourceRoot(assets),styles(assets+"/theme.css"),width(w),height(h){
  if(SDL_Init(SDL_INIT_VIDEO|SDL_INIT_TIMER)!=0)throw std::runtime_error(SDL_GetError());
  // The scene is opaque. Keep no destination alpha to avoid 254/255 blend rounding
  // being interpreted as transparency again by the host Canvas.
  canvas=SDL_CreateRGBSurfaceWithFormat(0,w,h,32,direct?SDL_PIXELFORMAT_ARGB8888:SDL_PIXELFORMAT_RGB888);if(!canvas)throw std::runtime_error(SDL_GetError());
  painter=SDL_CreateSoftwareRenderer(canvas);if(!painter)throw std::runtime_error(SDL_GetError());SDL_SetRenderDrawBlendMode(painter,SDL_BLENDMODE_BLEND);
  if(!headless){window=SDL_CreateWindow("LoliFrameLab - independent native experiment",SDL_WINDOWPOS_CENTERED,SDL_WINDOWPOS_CENTERED,w,h,0);if(!window)throw std::runtime_error(SDL_GetError());display=SDL_CreateRenderer(window,-1,SDL_RENDERER_SOFTWARE);if(!display)throw std::runtime_error(SDL_GetError());frame=SDL_CreateTexture(display,SDL_PIXELFORMAT_ARGB8888,SDL_TEXTUREACCESS_STREAMING,w,h);if(!frame)throw std::runtime_error(SDL_GetError());}
  if(FT_Init_FreeType(&ft)||FT_New_Face(ft,(assets+"/DejaVuSans.ttf").c_str(),0,&font))throw std::runtime_error("Cannot initialize bundled font");
  svg=lunasvg::Document::loadFromFile(assets+"/orbit.svg");if(!svg)throw std::runtime_error("Cannot load SVG");
  auto&head=root.add("header","header");head.add("brand","brand","LoliFrame Lab");head.add("status","status","");head.add("scale","button","SVG: 72%");head.add("theme","button","Light theme");head.add("exit","button","Exit");
  auto&body=root.add("body","body");auto&player=body.add("player","player");player.add("art","art");auto&detail=player.add("details","details");detail.add("eyebrow","eyebrow","");detail.add("title","title","Orbital Echoes");detail.add("subtitle","subtitle","Native Canvas");auto&controls=detail.add("controls","controls");controls.add("play","play","Play");controls.add("next","button","Next track");detail.add("progress","progress");
  auto&demo=body.add("demo","demo");demo.add("demo-title","demo-title","Vector preview");auto&preview=demo.add("preview","preview");preview.add("vector","vector");preview.add("caption","caption","Scalable SVG");demo.add("footer","footer","");
  scene=std::make_unique<CanvasScene>(painter,assets,[this](SDL_FRect r,float radius,Color a,Color b){roundRect(r,radius,a,b);});
  layout();if((direct&&pen)||getenv("LOLI_GPU_TEST"))scene->prepareGpu();
 }
 ~Lab(){scene.reset();for(auto&v:svgCache)SDL_DestroyTexture(v.second);if(font)FT_Done_Face(font);if(ft)FT_Done_FreeType(ft);if(frame)SDL_DestroyTexture(frame);if(display)SDL_DestroyRenderer(display);if(window)SDL_DestroyWindow(window);if(painter)SDL_DestroyRenderer(painter);if(canvas)SDL_FreeSurface(canvas);SDL_Quit();}
 void layout(){apply(root);YGNodeStyleSetWidth(root.layout,width);YGNodeStyleSetHeight(root.layout,height);YGNodeCalculateLayout(root.layout,width,height,YGDirectionLTR);place(root);}
 void draw(){if(scene&&scene->active())scene->draw();else{color({16,20,31});SDL_RenderClear(painter);drawNode(root);SDL_RenderPresent(painter);}if(pen)pen->present(canvas);if(display){SDL_UpdateTexture(frame,nullptr,canvas->pixels,canvas->pitch);SDL_RenderCopy(display,frame,nullptr,nullptr);SDL_RenderPresent(display);}}
 void action(const std::string&id){if(id=="exit"){quit=true;}else if(id=="theme"){light=!light;styles.light(light);find(root,id)->text=light?"Dark theme":"Light theme";}else if(id=="scale"){large=!large;find(root,id)->text=large?"SVG: 100%":"SVG: 72%";}else if(id=="play"){playing=!playing;find(root,id)->text=playing?"Pause":"Play";}else if(id=="next"){track=(track+1)%3;find(root,"title")->text=std::vector<std::string>{"Orbital Echoes","Soft Horizons","Morning Light"}[track];progress=0;}}
 void click(float x,float y){for(auto id:{"exit","theme","scale","play","next"}){auto r=find(root,id)->rect;if(x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h){action(id);return;}}}
 void snapshot(const std::string&path){draw();if(SDL_SaveBMP(canvas,path.c_str())!=0)throw std::runtime_error(SDL_GetError());}
 void check(){
  auto require=[](bool ok,const char*msg){if(!ok)throw std::runtime_error(msg);};
  auto a=find(root,"player")->rect,b=find(root,"demo")->rect;
  require(a.w>0&&a.h>0&&b.w>0&&b.h>0,"invalid layout");require(a.x+a.w<=b.x&&b.x+b.w<=width,"panels overlap or overflow");require(b.y+b.h<=height,"vertical overflow");
  draw();auto initialCacheSize=svgCache.size();
  for(auto id:{"theme","scale","play","next"}){auto r=find(root,id)->rect;click(r.x+r.w/2,r.y+r.h/2);}
  require(light&&large&&playing&&track==1,"input state transition failed");draw();require(svgCache.size()>initialCacheSize,"SVG scaling did not render new resolutions");
  auto sample=[&](int x,int y){return *((Uint32*)((Uint8*)canvas->pixels+y*canvas->pitch)+x);};require(sample(0,0)!=sample(int(a.x+3),int(a.y+a.h/2)),"theme/panel render failed");
  std::cout<<"PASS native layout, hit-testing, CSS theme, SVG raster at "<<width<<"x"<<height<<"\n";
 }
 // Canvas transport: commands and packed frames only; no DRM or evdev access.
 void serveCanvas(bool direct=false){
  auto transfer=[](int fd,void*data,size_t size,bool output){auto*p=static_cast<unsigned char*>(data);while(size){ssize_t n=output ? ::write(fd,p,size) : ::read(fd,p,size);if(n<0&&errno==EINTR)continue;if(n<=0)return false;p+=n;size-=n;}return true;};
  const int physicalWidth=width,physicalHeight=height;
  bool portrait=false;
  std::vector<unsigned char> pixels(direct?0:size_t(width)*height*4);
  std::vector<unsigned char> rotated;
  auto orient=[&](bool next){
   if(next==portrait)return;
   const int w=next?physicalHeight:physicalWidth,h=next?physicalWidth:physicalHeight;
   SDL_Surface* replacement=SDL_CreateRGBSurfaceWithFormat(0,w,h,32,direct?SDL_PIXELFORMAT_ARGB8888:SDL_PIXELFORMAT_RGB888);
   if(!replacement)throw std::runtime_error(SDL_GetError());
   SDL_Renderer* renderer=SDL_CreateSoftwareRenderer(replacement);
   if(!renderer){SDL_FreeSurface(replacement);throw std::runtime_error(SDL_GetError());}
   SDL_SetRenderDrawBlendMode(renderer,SDL_BLENDMODE_BLEND);
   std::unique_ptr<CanvasScene> replacementScene;
   try{replacementScene=std::make_unique<CanvasScene>(renderer,resourceRoot,[this](SDL_FRect r,float radius,Color a,Color b){roundRect(r,radius,a,b);});}
   catch(...){SDL_DestroyRenderer(renderer);SDL_FreeSurface(replacement);throw;}
   scene.reset();for(auto&v:svgCache)SDL_DestroyTexture(v.second);svgCache.clear();
   SDL_DestroyRenderer(painter);SDL_FreeSurface(canvas);
   canvas=replacement;painter=renderer;scene=std::move(replacementScene);width=w;height=h;portrait=next;
   if(portrait)rotated.resize(pixels.size());else rotated.clear();
   if((direct&&pen)||getenv("LOLI_GPU_TEST"))scene->prepareGpu();
  };
  std::cerr<<(direct?"DIRECT ready ":"CANVAS ready ")<<width<<"x"<<height<<"\n";
  struct Command{int32_t x,y,dt,bgra,sceneBytes;};Command cmd{};
  while(!quit&&!interrupted&&transfer(0,&cmd,sizeof(cmd),false)){
   if(cmd.sceneBytes<0||cmd.sceneBytes>1048576)throw std::runtime_error("Canvas scene too large");
   std::string data(cmd.sceneBytes,'\0');if(cmd.sceneBytes&&!transfer(0,data.data(),data.size(),false))break;
   if(cmd.x==-5){
    const auto result=scene->metrics(data);uint32_t bytes=uint32_t(result.size());
    if(!transfer(1,&bytes,sizeof(bytes),true)||!transfer(1,const_cast<char*>(result.data()),bytes,true))break;
    continue;
   }
   if(cmd.x==-6){
    uint32_t status=0;try{saveScreenshot(canvas,data);}catch(const std::exception&e){std::cerr<<"Screenshot: "<<e.what()<<"\n";status=1;}
    if(!transfer(1,&status,sizeof(status),true))break;continue;
   }
   if(cmd.x==-3||cmd.x==-4){
    if(cmd.x==-3)scene->capture(data);else scene->forget(data);uint32_t state=0;
    if(!transfer(1,&state,sizeof(state),true)||(!direct&&cmd.dt!=-1&&!transfer(1,portrait?rotated.data():pixels.data(),pixels.size(),true)))break;
    continue;
   }
   orient(cmd.x==-2);
   if(cmd.sceneBytes)scene->update(data);
   if(cmd.x>=0&&cmd.y>=0&&!scene->active())click(cmd.x,cmd.y);
   if(playing)progress=std::fmod(progress+std::clamp(cmd.dt,0,250)/90000.f,1.f);
   draw();
   if(direct){uint32_t state=quit?1:0;if(!transfer(1,&state,sizeof(state),true))break;continue;}
   if(SDL_ConvertPixels(width,height,canvas->format->format,canvas->pixels,canvas->pitch,cmd.bgra?SDL_PIXELFORMAT_BGRA32:SDL_PIXELFORMAT_RGBA32,pixels.data(),width*4))throw std::runtime_error(SDL_GetError());
   if(portrait){
    // Counterclockwise pixel permutation: no interpolation and no change to cfg-sized transport.
    for(int y=0;y<height;y++)for(int x=0;x<width;x++){
     const size_t source=(size_t(y)*width+x)*4,target=(size_t(physicalHeight-1-x)*physicalWidth+y)*4;
     std::copy_n(pixels.data()+source,4,rotated.data()+target);
    }
   }
   uint32_t state=quit?1:0;
   if(!transfer(1,&state,sizeof(state),true)||!transfer(1,portrait?rotated.data():pixels.data(),pixels.size(),true))break;
  }
  std::cerr<<(direct?"DIRECT stopped\n":"CANVAS stopped\n");
 }
 void run(int seconds=0){bool running=true;Uint64 last=SDL_GetTicks64(),start=last;while(running&&!quit&&!interrupted&&(!seconds||SDL_GetTicks64()-start<(Uint64)seconds*1000)){if(pen)for(auto pt:pen->touches())click(pt.first,pt.second);SDL_Event e;while(SDL_PollEvent(&e)){if(e.type==SDL_QUIT)running=false;if(e.type==SDL_KEYDOWN&&e.key.keysym.sym==SDLK_ESCAPE)running=false;if(e.type==SDL_MOUSEBUTTONDOWN)click(e.button.x,e.button.y);if(e.type==SDL_FINGERDOWN)click(e.tfinger.x*width,e.tfinger.y*height);}auto now=SDL_GetTicks64();if(playing)progress=std::fmod(progress+(now-last)/90000.f,1.f);last=now;draw();SDL_Delay(33);}}
};
int main(int argc,char**argv){try{
 std::string assets=(std::filesystem::absolute(argv[0]).parent_path()/"assets").string(),snapshot;int w=960,h=280,ownerPid=0,seconds=0;bool test=false,windowSmoke=false,canvasMode=false,directMode=false;
 for(int i=1;i<argc;i++){std::string a=argv[i];auto value=[&](){if(i+1>=argc)throw std::runtime_error("Missing option value");return std::string(argv[++i]);};if(a=="--direct"){directMode=true;canvasMode=true;}else if(a=="--canvas")canvasMode=true;else if(a=="--assets")assets=value();else if(a=="--width")w=std::stoi(value());else if(a=="--height")h=std::stoi(value());else if(a=="--snapshot")snapshot=value();else if(a=="--pen-owner")ownerPid=std::stoi(value());else if(a=="--seconds")seconds=std::stoi(value());else if(a=="--self-test")test=true;else if(a=="--window-smoke")windowSmoke=true;else throw std::runtime_error("Unknown option: "+a);}
 if(w<640||w>4096||h<240||h>2160)throw std::runtime_error("Supported experiment size: 640..4096 x 240..2160");
 if(canvasMode||ownerPid||test||!snapshot.empty())SDL_setenv("SDL_VIDEODRIVER","dummy",0);
 std::signal(SIGPIPE,SIG_IGN);std::signal(SIGTERM,onSignal);std::signal(SIGINT,onSignal);
 Lab app(assets,w,h,canvasMode||ownerPid||test||!snapshot.empty(),ownerPid,directMode);if(test)app.check();if(!snapshot.empty())app.snapshot(snapshot);if(windowSmoke){app.draw();std::cout<<"PASS native window and frame presentation\n";}if(canvasMode)app.serveCanvas(directMode);else if(!test&&snapshot.empty()&&!windowSmoke)app.run(ownerPid?(seconds>0?seconds:60):seconds);return 0;
 }catch(const std::exception&e){std::cerr<<e.what()<<"\n";return 1;}}
