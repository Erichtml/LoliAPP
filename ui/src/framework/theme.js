// A neutral base with restrained accents shared by every Canvas page.
export const ACCENTS={sage:'#c8cbd1',sand:'#d9bd96',lilac:'#c5b4d9'};
export const palette={accent:ACCENTS.sage,font:'modern'};
export function setAccent(name){palette.accent=ACCENTS[name]||ACCENTS.sage;}

export function setFont(name){palette.font=name==='classic'?'classic':'modern';}
