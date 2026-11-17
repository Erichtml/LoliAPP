#include <ft2build.h>
#include FT_FREETYPE_H
#include <vector>
#include <fstream>
#include <algorithm>
int main(int argc,char**argv){FT_Library lib;FT_Face face;FT_Init_FreeType(&lib);FT_New_Face(lib,argv[1],0,&face);const int W=1080,H=620;std::vector<unsigned char> rgb(W*H*3,20);std::u32string text=U"中文清晰度 永国器 Aa 0123";
for(int mode=0;mode<3;mode++)for(int row=0;row<4;row++){int size=14+row*6,k=mode==2?2:1,x=24+mode*360,baseline=80+row*145;FT_Set_Pixel_Sizes(face,0,size*k);
for(auto cp:text){FT_Load_Char(face,cp,mode==0?(FT_LOAD_FORCE_AUTOHINT|FT_LOAD_TARGET_NORMAL):mode==1?FT_LOAD_TARGET_LIGHT:FT_LOAD_NO_HINTING);FT_Render_Glyph(face->glyph,FT_RENDER_MODE_NORMAL);auto g=face->glyph;int left=g->bitmap_left,top=g->bitmap_top;
for(int py=0;py<size*2;py++)for(int px=-size;px<size*2;px++){float a=0;for(int sy=0;sy<k;sy++)for(int sx=0;sx<k;sx++){int bx=px*k+sx-left,by=(py-size)*k+sy+top;if(bx>=0&&by>=0&&bx<int(g->bitmap.width)&&by<int(g->bitmap.rows))a+=g->bitmap.buffer[by*g->bitmap.pitch+bx]/255.f/(k*k);}int xx=x+px,yy=baseline+py-size;if(a>0&&xx>=mode*360&&xx<(mode+1)*360&&yy>=0&&yy<H)for(int c=0;c<3;c++)rgb[(yy*W+xx)*3+c]=20+(235-20)*a;}
x+=int(g->advance.x/64.0/k+.5);if(x>(mode+1)*360-35)break;}}
std::ofstream f(argv[2],std::ios::binary);f<<"P6\n"<<W<<" "<<H<<"\n255\n";f.write((char*)rgb.data(),rgb.size());FT_Done_Face(face);FT_Done_FreeType(lib);}
