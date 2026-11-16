#pragma once
#include <SDL.h>
#include <memory>
#include <vector>
#include <cstdint>
#include "gpu_protocol.hpp"
class GpuCompositor {
 struct State;std::unique_ptr<State> state;
public:
 GpuCompositor();~GpuCompositor();
 void prepare();
 bool begin(SDL_Renderer*);
 bool frameActive() const;
 SDL_Texture* createTexture(SDL_Renderer*,SDL_Surface*);
 void destroyTexture(SDL_Texture*);
 void texture(SDL_Texture*,SDL_FRect,float radius,float opacity);
 void shape(SDL_FRect,float radius,float r,float g,float b,float a,uint32_t kind=lflgpu::Rect,float refraction=0,float opacity=1);
 void clip(const SDL_Rect&);
 bool finish(SDL_Renderer*);
 bool draw(SDL_Renderer*,const std::vector<uint8_t>&shot,int sw,int sh,uint64_t revision,SDL_FRect box,float radius,float opacity);
};
