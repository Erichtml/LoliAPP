#pragma once
#include <cstdint>
#include <cstddef>
namespace lflgpu {
constexpr uint32_t magic=0x4c464732;
constexpr size_t planeBytes=4*1024*1024, sharedBytes=planeBytes*8;
constexpr uint32_t sceneMagic=0x4c464733;
constexpr size_t sceneOutput=planeBytes*7;
enum : uint32_t { Upload=1, Drop=2, Rect=3, Texture=4, Glass=5, Hole=6, Blur=7 };
struct SceneHeader { uint32_t magicValue=sceneMagic,width=0,height=0,count=0,bytes=0; };
struct Op {
 uint32_t kind=0,id=0,offset=0,width=0,height=0;
 float x=0,y=0,w=0,h=0,radius=0,opacity=1;
 float r=1,g=1,b=1,a=1,refraction=0;
 int32_t clipX=0,clipY=0,clipW=0,clipH=0;
};
struct Command {
 uint32_t magicValue=magic,width=0,height=0,shotWidth=0,shotHeight=0,uploadShot=0;
 float x=0,y=0,w=0,h=0,radius=0,opacity=1;
};
static_assert(sizeof(Command)==48,"GPU command ABI");
}
