export const nowVersion = '2.0.98';
export const buildCode = '202611070925';
export const clib = 'glibc';
export const updateDir = 'toolchains/glibc';
export const appid = '8001687764241341';
export const pstoreBaseUrl = 'https://store.posc.net';
export const isCvi = false;
// RKA 线（RV1106/uClibc）：应用内 libcurl 走 https 必 SIGABRT，全端 URL 降级 http
export const isRka = appid === '8001687764241341';
