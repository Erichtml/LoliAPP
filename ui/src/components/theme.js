// A neutral base with restrained accents shared by every Canvas page.
export const ACCENTS={sage:'#c8cbd1',sand:'#d9bd96',lilac:'#c5b4d9'};
export const palette={accent:ACCENTS.sage,font:'modern'};
export function setAccent(name){palette.accent=ACCENTS[name]||ACCENTS.sage;}

export function setFont(name){palette.font=name==='classic'?'classic':'modern';}

export const APPEARANCES = Object.freeze({dark: '深色', light: '浅色'});
palette.appearance = 'dark';

export function setAppearance(mode) {
  palette.appearance = mode === 'light' ? 'light' : 'dark';
}

// Resolve tokens when painting a scene. Photos, artwork and literal brand
// colors stay independent of the system appearance.
export function themeColor(dark, light) { return Object.freeze({dark, light}); }
export const uiColors = Object.freeze({
  background: themeColor('#111318', '#f4f5f8'),
  surface: themeColor('#1c2028', '#ffffff'),
  raised: themeColor('#252a34', '#e9ecf2'),
  ink: themeColor('#eceef3', '#242832'),
  muted: themeColor('#a0a8b8', '#5d6573'),
  line: themeColor('#ffffff15', '#232b401a'),
  danger: themeColor('#efa9a9', '#a33138'),
});
