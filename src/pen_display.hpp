#pragma once
#include <SDL.h>
#include <memory>
#include <utility>
#include <vector>
class PenDisplay {
 struct State; std::unique_ptr<State> state;
public:
 explicit PenDisplay(int ownerPid, bool captureInput=true, int logicalWidth=0, int logicalHeight=0);
 ~PenDisplay();
 int width() const; int height() const;
 void present(SDL_Surface* surface);
 std::vector<std::pair<float,float>> touches();
};
