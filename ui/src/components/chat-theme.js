export const chatPalettes={
dark:{bg:'#111318',rail:'#171a21',list:'#1b1f28',card:'#252a34',ink:'#edf0f6',muted:'#a0a8b8',accent:'#9bcaff',selected:'#303c50',input:'#252b36',self:'#29435d',avatar:'#303d50',badge:'#415775',line:'#333b48',primary:'#147bd1',onPrimary:'#ffffff',island:'#292e3bed'},
light:{bg:'#f2f4f7',rail:'#ffffff',list:'#f8f9fc',card:'#ffffff',ink:'#202733',muted:'#657184',accent:'#176fba',selected:'#e0eafb',input:'#eaf0f6',self:'#d4e9ff',avatar:'#deebfc',badge:'#dae8fa',line:'#dce2eb',primary:'#147bd1',onPrimary:'#ffffff',island:'#fffffff2'}
};
export function setupChatTheme(scene) {
  scene.chatTheme = chatPalettes[scene.appearance];
  return scene;
}
