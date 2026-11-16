#pragma once
#include "style.hpp"
#include <SDL.h>
#include <functional>
#include <memory>
#include <string>
class CanvasScene {
 struct State;
 std::unique_ptr<State> state;
public:
 using Rounded = std::function<void(SDL_FRect,float,Color,Color)>;
 CanvasScene(SDL_Renderer*,const std::string&,Rounded);
 ~CanvasScene();
 void update(const std::string&);
 bool active() const;
 void draw();
 void prepareGpu();
 std::string metrics(const std::string&);
 void capture(const std::string& id);
 void forget(const std::string& id);
};
