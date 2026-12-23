import {removeBackground} from '../../../../packages/editor-core/src/color-key';

self.onmessage=({data})=>{
  const {width,height,pixels,x,y,tolerance,connected}=data;
  try{
    const {count,rgb}=removeBackground(pixels,width,height,x,y,tolerance,connected,data.extra);
    self.postMessage({pixels,count,rgb},{transfer:[pixels.buffer]});
  }catch(e){self.postMessage({error:(e as Error).message});}
};
