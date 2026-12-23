import Konva from 'konva';
import type {DesignDocument} from '@design/document';

/** Konva's hit graph intentionally ignores destination-in. Check actual cached
 * mask alpha, then retry behind transparent containers without changing the scene. */
export function maskedIntersection(stage:Konva.Stage,scene:Konva.Layer,doc:DesignDocument|undefined,p:{x:number;y:number},hitLayer:Konva.Stage|Konva.Layer=stage):Konva.Node|null{
 const skipped:Konva.Group[]=[];
 try{
  for(;;){
   const hit=hitLayer.getIntersection(p);let current:Konva.Node|null=hit,blocked:Konva.Group|undefined;
   while(current){
    if(current instanceof Konva.Group&&doc?.nodes[current.id()]?.mask){
     const sample=current.toCanvas({x:Math.floor(p.x),y:Math.floor(p.y),width:1,height:1,pixelRatio:1});
     const alpha=sample.getContext('2d')!.getImageData(0,0,1,1).data[3];sample.width=sample.height=0;
     if(alpha===0)blocked=current;
    }
    current=current.getParent();
   }
   if(!blocked)return hit;
   skipped.push(blocked);blocked.listening(false);scene.drawHit();
  }
 }finally{for(const group of skipped)group.listening(true);if(skipped.length)scene.drawHit();}
}
