import {widgetValue} from '@design/document';
import {paintWidget} from './widget-paint';
import {backdropEffect} from '@design/document';
import Konva from 'konva';
import {renderTransform} from '@design/editor-core';
import {ellipseGeometry,imageFilter,pathFillData,resolveNode,strokeLayers,effectiveCorners,type DesignDocument} from '@design/document';
import {applyFontOptions,textConfig,layoutText,styleBaseline,needsRichLayout} from './text-layout';
import {backdropShape} from './backdrop';
import {paintShape,applyEffects} from './appearance';

export interface SceneContext {
 doc:DesignDocument;index:Map<string,Konva.Group>;textEditing?:string;prototype?:boolean;
 scale:number;effectBudget:number;
 images?:Map<string,HTMLImageElement>;
 /** Omitted for exports and prototype playback, which always build complete scenes. */
 included?:ReadonlySet<string>;
 loadImage?:(id:string,valid:()=>boolean)=>Promise<HTMLImageElement|undefined>;
 imageReady?:(group:Konva.Group)=>void;
 valid:()=>boolean;
 /** Loading assets in a mask stay transparent, rather than showing placeholders. */
 asMask?:boolean;
}
/** The same full-detail shapes serve the live canvas and independent export scenes. */
export function buildSceneNode(id:string,parent:Konva.Container,context:SceneContext):Konva.Group{
 const {doc,index}=context,source=doc.nodes[id],n=source.colorStyleId||source.textStyleId||source.effectStyleId||source.strokeStyleId?resolveNode(doc,id):source;
 const group=new Konva.Group({id,name:'designer-node',width:n.width,height:n.height,...renderTransform(n),opacity:n.opacity,visible:n.visible,globalCompositeOperation:n.blendMode&&!['normal','pass-through'].includes(n.blendMode)?n.blendMode as GlobalCompositeOperation:'source-over'});index.set(id,group);parent.add(group);
 const mask=doc.nodes[n.parentId]?.mask,asSource=mask?.sourceId===id,vectorSource=asSource&&mask.type==='vector';
 if(asSource){group.addName('mask-source');group.globalCompositeOperation('destination-in');group.listening(false);if(vectorSource){group.addName('vector-mask-source');group.opacity(1);}}
 if(n.type==='frame'&&(n.clipContent||context.prototype&&n.prototypeScroll))group.clipFunc(ctx=>{ctx.roundRect(0,0,n.width,n.height,effectiveCorners(n));});
 if(!vectorSource&&!context.asMask)for(const effect of n.paint.effects||[])if(effect.visible&&backdropEffect(effect))group.add(backdropShape(n,effect,context.effectBudget));
 if(vectorSource)paintShape(group,{...n,path:n.path?.regions?{...n.path,regions:n.path.regions.map(region=>({...region,fills:region.fills.some(fill=>fill.visible)?[{type:'solid',visible:true,color:'#FFFFFFFF'}]:[]}))}:n.path,paint:{fill:'#FFFFFFFF',stroke:'#00000000',strokeWidth:0,radius:n.paint.radius,cornerRadii:n.paint.cornerRadii}});
 else if(n.type==='text'&&n.text){
  group.add(new Konva.Rect({width:n.width,height:n.height,fill:'#00000000'}));
  const paintText=(config:Konva.TextConfig)=>{
   const shape=new Konva.Text(config),style=n.text!;
   if(style.kerning||style.ligatures){
    const draw=shape.getSceneFunc();
    shape.sceneFunc((context,node)=>{
     const ctx=context._context;
     ctx.save();
     try{applyFontOptions(ctx,style);draw.call(shape,context,node);}finally{ctx.restore();}
    });
   }
   return shape;
  };
  const addText=(target:Konva.Group,config:Konva.TextConfig)=>{target.add(paintText({...config,strokeEnabled:false}));for(const stroke of strokeLayers(n.paint))if(stroke.visible&&stroke.width>0)target.add(paintText({...config,fillEnabled:false,stroke:stroke.color,strokeWidth:stroke.width,lineCap:stroke.cap||'butt',lineJoin:stroke.join||'miter',miterLimit:stroke.miterLimit||10,dash:stroke.dash||[],dashOffset:stroke.dashOffset||0}));};
  if(needsRichLayout(n)){
   const textGroup=new Konva.Group({clipX:0,clipY:0,clipWidth:n.width,clipHeight:n.height,visible:id!==context.textEditing,name:'editable-text'});group.add(textGroup);
   for(const line of layoutText(n)){const t=line.style!;addText(textGroup,{...textConfig({...n,text:{...t,content:line.text}}),x:line.x,y:line.y-styleBaseline(t),width:undefined,height:t.lineHeight,wrap:'none',align:'left',fill:t.color});}
  }else addText(group,{name:'editable-text',...textConfig(n),fill:n.text.color,visible:id!==context.textEditing});
 }else if(n.assetId){
  const placeholder=new Konva.Rect({width:n.width,height:n.height,fill:context.asMask?'#00000000':'#e9e8f1',listening:false});group.add(placeholder);
  const label=new Konva.Text({width:n.width,height:n.height,text:'载入图片…',fontSize:14,fill:'#777389',align:'center',verticalAlign:'middle',visible:!context.asMask,listening:false});group.add(label);
  const paint=(image:HTMLImageElement)=>{
   label.destroy();placeholder.destroy();
   const {width,height}=n,geometry=ellipseGeometry(n),c=n.imageCrop,filter=imageFilter(n);
   const path=geometry.path&&new Path2D(pathFillData(geometry.path));
   const clipped=new Konva.Group({clipFunc:ctx=>{
     if(path)return [path,geometry.path!.fillRule];
     if(n.type==='ellipse')ctx._context.ellipse(width/2,height/2,width/2,height/2,0,0,2*Math.PI);
     else ctx.roundRect(0,0,width,height,effectiveCorners(n));
   }});
   const ratio=n.imageFit==='contain'?Math.min(width/image.width,height/image.height):Math.max(width/image.width,height/image.height);
   const w=image.width*ratio,h=image.height*ratio;
   const bitmap=new Konva.Image({image,width,height,sceneFunc:context=>{
     const ctx=context._context;
     ctx.save();
     if(filter!=='none')ctx.filter=filter;
     if(c)ctx.drawImage(image,c.x*image.width,c.y*image.height,c.width*image.width,c.height*image.height,0,0,width,height);
     else if(n.imageFit==='tile'){
       const pattern=ctx.createPattern(image,'repeat'),[tw,th]=n.imageTile??[96,96];
       if(pattern){
         pattern.setTransform(new DOMMatrix().scale(tw/image.width,th/image.height));
         ctx.fillStyle=pattern;ctx.fillRect(0,0,width,height);
       }
     }else if(n.imageFit==='stretch')ctx.drawImage(image,0,0,width,height);
     else ctx.drawImage(image,(width-w)/2,(height-h)/2,w,h);
     ctx.restore();
   }});
   clipped.add(bitmap);group.add(clipped);
   const outline=n.path?.regions?{...n.path,regions:undefined}:n.path;
   paintShape(group,{...n,path:outline,paint:{...n.paint,fills:[]}});
  };
  const ready=n.assetId&&context.images?.get(n.assetId);
  if(ready)paint(ready);
  else if(n.visible&&n.assetId&&context.loadImage){
   const valid=()=>context.valid()&&index.get(id)===group;
   void context.loadImage(n.assetId,valid).then(image=>{if(!image||!valid())return;paint(image);context.imageReady?.(group);}).catch(()=>{if(valid()){label.text('图片丢失，请重新导入');context.imageReady?.(group);}});
  }
 }else if(n.type==='group')group.add(new Konva.Rect({width:n.width,height:n.height,fill:'#00000000'}));
 else paintShape(group,n);
 // Invisible subtrees remain in the document and layer list, not the draw graph.
 if(n.prototypeWidget&&(!context.prototype||context.asMask))paintWidget(group,n,doc);
 const children=n.prototypeWidget?.kind==='panel'?n.children.filter((_,i)=>i===Math.max(0,Math.min(n.children.length-1,Math.floor(Number(widgetValue(doc,n))||0)))):n.mask?[...n.children.filter(child=>child!==n.mask!.sourceId),n.mask.sourceId]:n.children;
 if(n.visible)for(const child of children)if(doc.nodes[child].visible&&(!context.included||context.included.has(child)))buildSceneNode(child,group,{...context,asMask:context.asMask||child===n.mask?.sourceId});
 if(n.mask&&!doc.nodes[n.mask.sourceId].visible)group.opacity(0);
 applyEffects(group,n,context.scale,context.effectBudget);
 return group;
}

export function removeSceneNode(group:Konva.Group,index:Map<string,Konva.Group>){
 const forget=(node:Konva.Group)=>{index.delete(node.id());for(const child of node.getChildren())if(child instanceof Konva.Group&&child.hasName('designer-node'))forget(child);};
 forget(group);group.destroy();
}

/** Keep existing nodes/images while only mounting or removing branches at viewport edges. */
export function reconcileSceneNode(id:string,context:SceneContext):boolean{
 const group=context.index.get(id)!;let changed=false;const node=context.doc.nodes[id],panel=node.prototypeWidget?.kind==='panel'?node.children[Math.max(0,Math.min(node.children.length-1,Math.floor(Number(widgetValue(context.doc,node))||0)))]:undefined;
 for(const child of group.getChildren().slice())if(child instanceof Konva.Group&&child.hasName('designer-node')&&(context.included&&!context.included.has(child.id())||panel&&child.id()!==panel)){removeSceneNode(child,context.index);changed=true;}
 const children=context.doc.nodes[id].children.filter(key=>context.doc.nodes[key].visible&&(!panel||key===panel)&&(!context.included||context.included.has(key)));
 for(const child of children){
  if(context.index.has(child)){if(reconcileSceneNode(child,context))changed=true;}
  else{buildSceneNode(child,group,context);changed=true;}
 }
 if(changed){for(const child of children)context.index.get(child)!.moveToTop();const mask=context.doc.nodes[id].mask;if(mask)context.index.get(mask.sourceId)?.moveToTop();applyEffects(group,context.doc.nodes[id],context.scale,context.effectBudget);}
 return changed;
}
