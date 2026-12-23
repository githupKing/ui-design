// Webpack emits content-addressed WOFF2 subsets. The browser requests only
// ranges used by the current document, from the same host as this micro-app.
import '@fontsource-variable/noto-sans-sc/index.css';
import '@fontsource-variable/inter/index.css';
import '@fontsource-variable/inter/wght-italic.css';
import noto from '@fontsource-variable/noto-sans-sc/LICENSE';
import inter from '@fontsource-variable/inter/LICENSE';
import {isBundledFont} from '@design/document';
import {clearFontProbes} from '../../editor-core/src/fonts';

export const fontNotices=[{name:'Noto Sans SC',url:noto},{name:'Inter',url:inter}];
for(const {url} of fontNotices){
 const link=document.createElement('link');link.rel='license';link.href=url;
 if(!Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="license"]')).some(n=>n.href===link.href))
   document.head.appendChild(link);
}
// Canvas measurements taken before a new unicode range arrived are stale.
export function installBundledFontEvents() {
 const onLoad = (event: FontFaceSetLoadEvent) => {
   clearFontProbes();
   if (event.fontfaces.some(face => isBundledFont(face.family.replace(/^["']|["']$/g, '')))) {
     window.dispatchEvent(new Event('design-fonts-changed'));
   }
 };
 const fonts = document.fonts;
 window.addEventListener('design-fonts-changed', clearFontProbes);
 fonts?.addEventListener('loadingdone', onLoad);
 fonts?.addEventListener('loadingerror', onLoad);
 return () => {
   window.removeEventListener('design-fonts-changed', clearFontProbes);
   fonts?.removeEventListener('loadingdone', onLoad);
   fonts?.removeEventListener('loadingerror', onLoad);
   clearFontProbes();
 };
}
