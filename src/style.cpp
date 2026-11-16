#include "style.hpp"
#include <fstream>
#include <regex>
#include <sstream>
#include <stdexcept>
static std::string trim(std::string s){auto a=s.find_first_not_of(" \r\n\t");if(a==s.npos)return "";return s.substr(a,s.find_last_not_of(" \r\n\t")-a+1);}
Styles::Styles(const std::string& file){
 std::ifstream f(file);if(!f)throw std::runtime_error("Cannot open CSS: "+file);
 std::string s((std::istreambuf_iterator<char>(f)),{});
 std::regex block(R"((:root|\.[\w-]+)\s*\{([^}]*)\})");
 for(auto i=std::sregex_iterator(s.begin(),s.end(),block);i!=std::sregex_iterator();++i){Properties p;std::istringstream lines((*i)[2]);std::string line;while(std::getline(lines,line,';')){auto k=line.find(':');if(k!=line.npos)p[trim(line.substr(0,k))]=trim(line.substr(k+1));}auto cls=(*i)[1].str();if(cls==":root")variables=p;else rules[cls.substr(1)]=p;}
}
void Styles::light(bool on){variables["--background"]=on?"#e9edf5":"#10141f";variables["--panel"]=on?"#ffffff":"#1b2231";variables["--raised"]=on?"#dce4f1":"#293347";variables["--ink"]=on?"#192139":"#f1f4fc";variables["--muted"]=on?"#576884":"#9daac3";variables["--accent"]=on?"#55c6a0":"#a6f0ce";}
Properties Styles::get(const std::string& cls) const{auto it=rules.find(cls);if(it==rules.end())throw std::runtime_error("Unknown CSS class: "+cls);auto p=it->second;for(auto&[k,v]:p)if(v.starts_with("var(")){auto key=v.substr(4,v.size()-5);auto a=variables.find(key);if(a==variables.end())throw std::runtime_error("Missing CSS variable: "+key);v=a->second;}return p;}
Color Styles::color(const std::string& s){if(s.size()!=7||s[0]!='#')return {};unsigned v=std::stoul(s.substr(1),nullptr,16);return {static_cast<unsigned char>(v>>16),static_cast<unsigned char>(v>>8),static_cast<unsigned char>(v),255};}
void Styles::layout(YGNodeRef n,const Properties&p) const{
 YGNodeStyleSetFlexShrink(n,1);
 for(auto&[k,v]:p){
 if(k=="width"||k=="height"){bool pc=v.ends_with('%');float f=std::stof(v);if(k=="width"){if(pc)YGNodeStyleSetWidthPercent(n,f);else YGNodeStyleSetWidth(n,f);}else{if(pc)YGNodeStyleSetHeightPercent(n,f);else YGNodeStyleSetHeight(n,f);}}
 else if(k=="flex-grow")YGNodeStyleSetFlexGrow(n,std::stof(v));
 else if(k=="padding")YGNodeStyleSetPadding(n,YGEdgeAll,std::stof(v));
 else if(k=="gap")YGNodeStyleSetGap(n,YGGutterAll,std::stof(v));
 else if(k=="flex-direction")YGNodeStyleSetFlexDirection(n,v=="row"?YGFlexDirectionRow:YGFlexDirectionColumn);
 else if(k=="align-items")YGNodeStyleSetAlignItems(n,v=="center"?YGAlignCenter:YGAlignStretch);
 else if(k=="justify-content")YGNodeStyleSetJustifyContent(n,v=="space-between"?YGJustifySpaceBetween:YGJustifyFlexStart);
 }
}
