#pragma once
#include <SDL.h>
#include <cstdint>
#include <vector>
#include <string>
#include <fstream>
#include <filesystem>
#include <stdexcept>
// Small lossless PNG encoder. Screenshots are explicit requests, never frame transport.
inline void saveScreenshot(SDL_Surface* surface,const std::string&path){
 if(path.rfind("/userdisk/Pictures/Screenshots/Loli-",0)!=0||path.find("..")!=std::string::npos||path.find('\0')!=std::string::npos||path.size()>200||path.size()<4||path.substr(path.size()-4)!=".png")throw std::runtime_error("Invalid screenshot path");
 std::vector<uint8_t> raw;raw.reserve((surface->w*3+1)*surface->h);
 for(int y=0;y<surface->h;y++){raw.push_back(0);for(int x=0;x<surface->w;x++){Uint8 r,g,b;auto value=*((Uint32*)((Uint8*)surface->pixels+y*surface->pitch)+x);SDL_GetRGB(value,surface->format,&r,&g,&b);raw.insert(raw.end(),{r,g,b});}}
 auto be=[](std::vector<uint8_t>&v,uint32_t n){for(int i=24;i>=0;i-=8)v.push_back(uint8_t(n>>i));};
 std::vector<uint8_t> png{137,80,78,71,13,10,26,10};
 auto chunk=[&](const char*type,const std::vector<uint8_t>&data){be(png,uint32_t(data.size()));size_t start=png.size();png.insert(png.end(),type,type+4);png.insert(png.end(),data.begin(),data.end());uint32_t crc=~0u;for(size_t i=start;i<png.size();i++){crc^=png[i];for(int j=0;j<8;j++)crc=(crc>>1)^(0xedb88320u&uint32_t(-int(crc&1)));}be(png,~crc);};
 std::vector<uint8_t> header;be(header,surface->w);be(header,surface->h);header.insert(header.end(),{8,2,0,0,0});chunk("IHDR",header);
 std::vector<uint8_t> z{0x78,0x01};for(size_t pos=0;pos<raw.size();){size_t n=std::min(size_t(65535),raw.size()-pos);z.push_back(pos+n==raw.size()?1:0);z.push_back(n&255);z.push_back(n>>8);z.push_back((~n)&255);z.push_back((~n)>>8);z.insert(z.end(),raw.begin()+pos,raw.begin()+pos+n);pos+=n;}
 uint32_t a=1,b=0;for(auto v:raw){a=(a+v)%65521;b=(b+a)%65521;}be(z,(b<<16)|a);chunk("IDAT",z);chunk("IEND",{});
 std::filesystem::create_directories(std::filesystem::path(path).parent_path());
 const auto temporary=path+".tmp";try{std::ofstream file(temporary,std::ios::binary|std::ios::trunc);file.write(reinterpret_cast<const char*>(png.data()),png.size());file.close();if(!file)throw std::runtime_error("Screenshot write failed");std::filesystem::rename(temporary,path);}catch(...){std::filesystem::remove(temporary);throw;}
}
