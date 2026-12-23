import type {DesignDocument,DesignNode,ImageCrop} from './types';
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
export function coverCrop(imageWidth:number,imageHeight:number,width:number,height:number):ImageCrop{
 const scale=Math.max(width/imageWidth,height/imageHeight),w=width/(imageWidth*scale),h=height/(imageHeight*scale);
 return {x:(1-w)/2,y:(1-h)/2,width:w,height:h};
}
export function zoomCrop(base:ImageCrop,zoom:number,center={x:.5,y:.5}):ImageCrop{
 const width=base.width/Math.max(1,zoom),height=base.height/Math.max(1,zoom);
 return {x:clamp(center.x-width/2,0,1-width),y:clamp(center.y-height/2,0,1-height),width,height};
}
export function zoomCropAt(base:ImageCrop,from:ImageCrop,zoom:number,anchor:{x:number;y:number}):ImageCrop{
 const next=zoomCrop(base,clamp(zoom,1,20));
 return {...next,
  x:clamp(from.x+(from.width-next.width)*clamp(anchor.x,0,1),0,1-next.width),
  y:clamp(from.y+(from.height-next.height)*clamp(anchor.y,0,1),0,1-next.height)};
}
/** Preserve image aspect and zoom when an already-cropped frame is resized. */
export function resizeImageCrops(doc:DesignDocument,before:Pick<DesignDocument,'nodes'>){
 for(const n of Object.values(doc.nodes)){
  const old=before.nodes[n.id],c=n.imageCrop;
  if(!old?.imageCrop||!c||n.width<=0||n.height<=0||old.width<=0||old.height<=0||JSON.stringify(c)!==JSON.stringify(old.imageCrop)||(n.width===old.width&&n.height===old.height))continue;
  const aspect=old.width/old.height*c.height/c.width,base=coverCrop(aspect,1,old.width,old.height);
  n.imageCrop=zoomCrop(coverCrop(aspect,1,n.width,n.height),base.width/c.width,{x:c.x+c.width/2,y:c.y+c.height/2});
 }
}
export const vectorMaskSupported=(node:DesignNode)=>['rect','ellipse','path'].includes(node.type)&&node.ellipseArc?.mode!=='arc';
export function maskAndCropIssues(doc:DesignDocument):string[]{
 const issues:string[]=[];
 for(const n of Object.values(doc.nodes)){
  const c=n.imageCrop;
  if(c&&(!n.assetId||c.x+c.width>1+1e-7||c.y+c.height>1+1e-7))issues.push('Invalid image crop: '+n.id);
  if(n.mask){const source=doc.nodes[n.mask.sourceId];if(!['frame','group'].includes(n.type)||!source||source.parentId!==n.id||!n.children.includes(source.id)||(n.mask.type==='vector'&&!vectorMaskSupported(source)))issues.push('Invalid mask source: '+n.id);}
 }
 return issues;
}

export function canFillImage(n:DesignNode):boolean{
  return n.type==='rect'||(n.type==='ellipse'&&n.ellipseArc?.mode!=='arc')||
    (n.type==='path'&&!!n.path?.contours.some(c=>c.closed));
}
export function imageFilter(n:DesignNode):string{
  const a=n.imageAdjustments;
  if(!a||(!a.brightness&&!a.contrast&&!a.saturation))return 'none';
  return 'brightness('+(100+a.brightness)+'%) contrast('+(100+a.contrast)+'%) saturate('+(100+a.saturation)+'%)';
}
export function imageTileSize(width:number,height:number):[number,number]{
  const scale=Math.min(1,128/Math.max(width,height));
  return [Math.max(1,Math.round(width*scale)),Math.max(1,Math.round(height*scale))];
}
