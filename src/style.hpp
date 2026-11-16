#pragma once
#include <string>
#include <unordered_map>
#include <yoga/Yoga.h>
struct Color { unsigned char r=0,g=0,b=0,a=255; };
using Properties=std::unordered_map<std::string,std::string>;
class Styles {
 std::unordered_map<std::string,Properties> rules;
 Properties variables;
public:
 explicit Styles(const std::string& file);
 void light(bool enabled);
 Properties get(const std::string& cls) const;
 void layout(YGNodeRef node,const Properties& props) const;
 static Color color(const std::string& value);
};
