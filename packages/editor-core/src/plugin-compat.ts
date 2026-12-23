import {textStyleAt,type DesignDocument,type DesignNode} from '@design/document';
import {localMatrix,worldMatrix,nodeBounds,type Matrix} from './geometry';
import type {PluginPackage} from './plugin-package';
import {penNetwork,simplePathSvg} from './plugin-pen';
import {makeNode} from './designer-commands';

const transform=([a,b,c,d,x,y]:Matrix)=>[[a,c,x],[b,d,y]];
function rgba(hex:string){
  const [r,g,b,a=255]=hex.slice(1).match(/../g)!.map(v=>parseInt(v,16));
  return {r:r/255,g:g/255,b:b/255,a:a/255};
}
const types={frame:'FRAME',rect:'RECTANGLE',ellipse:'ELLIPSE',line:'LINE',group:'GROUP',text:'TEXT',path:'VECTOR',image:'RECTANGLE'};
export function describe(n:DesignNode,doc?:DesignDocument,mg=false,namespace?:string){
  const {paint:p,text:t}=n,world=doc?worldMatrix(doc,n.id):localMatrix(n);
  const solid=(hex:string,visible=true)=>({type:'SOLID',color:rgba(hex),opacity:rgba(hex).a,visible,isVisible:visible});
  const fills=t?[solid(t.color)]:p.fills?.map(f=>f.type==='solid'?solid(f.color,f.visible):{
    type:'GRADIENT_'+f.type.toUpperCase(),visible:f.visible,isVisible:f.visible,
    gradientStops:f.stops.map(s=>({position:s.offset,color:rgba(s.color)})),angle:f.angle
  })??[solid(p.fill)];
  const strokes=p.strokes?.map(s=>({...solid(s.color,s.visible),width:s.width}))??(p.strokeWidth?[solid(p.stroke)]:[]);
  const effects=p.effects?.map(e=>({
    type:({shadow:'DROP_SHADOW',innerShadow:'INNER_SHADOW',blur:'LAYER_BLUR',backgroundBlur:'BACKGROUND_BLUR',glass:'GLASS',motionBlur:'MOTION_BLUR'})[e.type],
    radius:e.blur,visible:e.visible,isVisible:e.visible,...('color' in e?{color:rgba(e.color),offset:{x:e.x,y:e.y},spread:e.spread||0}:{})
  }))??[];
  const textStyles=t?Array.from(new Set([0,...(t.runs||[]).flatMap(r=>[r.start,r.end]),t.content.length])).sort((a,b)=>a-b)
    .filter(start=>start<t.content.length||start===0).map((start,index,points)=>{
      const style=textStyleAt(t,start);
      return {start,end:points[index+1]??t.content.length,textStyleId:n.textStyleId,fills:[solid(style.color)],
        textStyle:{fontSize:style.fontSize,fontWeight:style.fontWeight,letterSpacing:style.letterSpacing,lineHeightByPx:style.lineHeight,
          fontName:{family:style.fontFamily,style:style.italic?'Italic':style.fontWeight>=600?'Bold':'Regular'},
          textDecoration:style.decoration==='underline'?'UNDERLINE':style.decoration==='line-through'?'STRIKETHROUGH':'NONE'}};
    }):undefined;
  return {
    id:n.id,type:n.instance?'INSTANCE':n.component?'COMPONENT':types[n.type],name:n.name,parentId:n.parentId,children:n.children,
    x:n.x,y:n.y,width:n.width,height:n.height,rotation:n.rotation,opacity:n.opacity,
    visible:n.visible,isVisible:n.visible,locked:n.locked,isLocked:n.locked,isMask:!!n.mask,
    clipsContent:!!n.clipContent,relativeTransform:transform(localMatrix(n)),absoluteTransform:transform(world),
    absoluteBoundingBox:nodeBounds(n,world),fills,strokes,strokeWeight:p.strokeWidth,cornerRadius:p.radius,effects,
    fillStyleId:n.colorStyleId,effectStyleId:n.effectStyleId,strokeStyleId:n.strokeStyleId,textStyleId:n.textStyleId,
    ...(t?{textStyles,paragraphSpacing:t.paragraphSpacing??0,textAlignVertical:t.verticalAlign==='middle'?'CENTER':(t.verticalAlign??'top').toUpperCase(),characters:t.content,fontSize:t.fontSize,fontWeight:t.fontWeight,fontName:{family:t.fontFamily,style:t.italic?'Italic':t.fontWeight>=600?'Bold':'Regular'},
      lineHeight:{unit:'PIXELS',value:t.lineHeight},letterSpacing:{unit:'PIXELS',value:t.letterSpacing},textAlignHorizontal:t.align==='justify'?'JUSTIFIED':t.align.toUpperCase()}:{}),
    exportSettings:(n.exportSettings||[]).map(r=>({format:r.format,suffix:r.suffix,constraint:{type:'SCALE',value:r.scale}})),
    // Internal copies let the worker preserve fields outside the API subset on edits.
    ...(mg&&n.path?{type:'PEN',penNetwork:penNetwork(n.path),pathSvg:doc?simplePathSvg(n):undefined}:{}),
    variant:mg&&doc?n.componentVariant:undefined,layerData:namespace?n.pluginData?.[namespace]:undefined,
    layoutItem:n.layoutItem,
    componentId:doc?n.instance?.componentId:undefined,
    originalLayout:n.layout,originalText:t,originalPaint:p
  };
}
export interface CompatContext {
  namespace?:string;
  documentId:number;
  title:string;
  viewport:{zoom:number;bound:{x:number;y:number;width:number;height:number}};
}
export function compatSnapshot(doc:DesignDocument,pageId:string,selection:string[],permissions:readonly string[],pkg:PluginPackage,context?:CompatContext){
  const all=permissions.includes('document.read'),selected=permissions.includes('selection.read')?selection:[];
  const nodes=all?Object.values(doc.nodes):selected.map(id=>doc.nodes[id]).filter(Boolean);
  const pages=all?doc.pages.map(({id,name,children})=>({id,name,children})):[{id:pageId,name:'',children:selected}];
  const templates=Object.fromEntries((['rect','ellipse','line','frame','text','group','path'] as const).map(t=>[t,describe(makeNode(t,pageId),undefined,true)]));
  if(pkg.target==='mastergo'){
    const layout=templates.frame.originalLayout!;
    layout.gap=0;layout.padding=[0,0,0,0];
  }
  const styles=all?Object.entries(doc.styles).map(([id,s])=>({id,name:s.name,type:s.kind==='color'||s.kind==='stroke'?'PAINT':s.kind.toUpperCase()})):[];
  const data={fullDocument:all,context:all&&context?{documentId:context.documentId,viewport:context.viewport,title:context.title}:undefined,styles,pageId,selection:selected,pages,nodes:nodes.map(n=>describe(n,all?doc:undefined,pkg.target==='mastergo',context?.namespace)),templates,api:pkg.api,ui:pkg.ui,target:pkg.target};
  if(JSON.stringify(data).length>32*1024*1024)throw new Error('插件快照过大，请减少图层或仅读取选区');
  return data;
}

// Serialized as source into the isolated worker. Keep this function self-contained.
async function compatWorker(call:(method:string,arg?:unknown)=>Promise<any>,sdk:any,run:(mg:any,figma:any,html:string)=>Promise<void>){
  type Node=Record<string,any>;
  const snapshot=await call('compatSnapshot'),fig=snapshot.target==='figma';
  const nodes=new Map<string,Node>(),edits=new Map<string,Node>(),created=new Map<string,string>(),deleted=new Set<string>();
  const patches=new Map<string,Node>(),details=new Map<string,Node>();
  const copies=new Map<string,()=>Node>(),variantValues=new Map<string,Node>(),variantSets=new Map<string,string>();
  const virtualText=new Map<string,Map<string,string>>(),flexItems=new Set<Node>();
  function detail(id:string){
    if(!details.has(id))details.set(id,{});
    return details.get(id)!;
  }
  const order:{id:string;index:number}[]=[],detached=new Set<string>();
  const sources=new Map<string,string>(),moves=new Set<string>();
  const children=(ids:string[])=>ids.map(id=>nodes.get(id)).filter(Boolean) as Node[];
  function tree(n:Node,ids:string[]){
    n.children=children(ids);
    n.findAll=(match=(item:Node)=>true):Node[]=>n.children.flatMap((child:Node)=>[...(match(child)?[child]:[]),...child.findAll(match)]);
    n.findAllWithCriteria=(criteria:{types?:string[]})=>n.findAll((child:Node)=>!criteria?.types||criteria.types.includes(child.type));
    n.findOne=(match:(item:Node)=>boolean)=>n.findAll(match)[0]??null;
    n.findChild=(match:(item:Node)=>boolean)=>n.children.find(match)??null;
    n.insertChild=(index:number,child:Node)=>{
      if(!Number.isInteger(index)||index<0||index>n.children.length||child.parent!==n||!n.children.includes(child))throw Error('仅支持在同一父层内排序');
      n.children.splice(n.children.indexOf(child),1);
      n.children.splice(index,0,child);
      if(!created.has(n.id))order.push({id:child.id,index});
    };
    n.appendChild=(child:Node)=>{
      // A component definition stays in its set. Only instances of it
      // may be placed inside another master.
      if(n.type==='COMPONENT'&&child.type==='COMPONENT'&&child.parent.type==='COMPONENT_SET')return;
      if(!['PAGE','FRAME','GROUP','COMPONENT','COMPONENT_SET'].includes(n.type)||child===n||child.findAll().includes(n)||deleted.has(child.id))throw Error('无效的目标容器');
      if(!created.has(child.id)){
        if(!created.has(n.id)||child.parent!==page)throw Error('仅支持将顶层图层移入新容器');
        moves.add(n.id);
        child.x-=n.x;child.y-=n.y;
      }
      child.parent.children=child.parent.children.filter((c:Node)=>c!==child);
      n.children.push(child);child.parent=n;
    };
  }
  function layer(raw:Node){
    const {originalPaint,originalText,originalLayout,pathSvg,parentId,componentId,children:ids,layerData,variant,...n}=raw;
    const attributes=new Map<string,string>(Object.entries(layerData||{}));
    n.getPluginData=(key:string)=>attributes.get(key)??'';
    n.getPluginDataKeys=()=>[...attributes.keys()];
    const record=()=>{detail(n.id).data=Object.fromEntries(attributes);};
    n.setPluginData=(key:string,value:string)=>{
      if(typeof key!=='string'||typeof value!=='string'||!key||key.length>96||value.length>4096)throw Error('图层插件数据必须是有效字符串');
      attributes.set(key,value);record();
    };
    n.removePluginData=(key:string)=>{attributes.delete(key);record();};
    n.clearPluginData=()=>{attributes.clear();record();};
    if(variant){variantValues.set(n.id,variant.values);variantSets.set(n.id,variant.setId);}
    nodes.set(n.id,n);
    const patch:Node={};patches.set(n.id,patch);
    function prop(key:string,update=(v:any)=>{patch[key]=v;}){
      let value=n[key];
      Object.defineProperty(n,key,{enumerable:true,get:()=>value,set:v=>{
        // Number inputs in older panels return strings after editing.
        if(!fig&&['x','y','width','height','rotation','opacity'].includes(key)){
          if(typeof v==='string'&&/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(v.trim()))v=Number(v);
          if(!Number.isFinite(v))throw Error('图层位置和尺寸必须为有效数字');
        }
        update(v);value=v;edits.set(n.id,patch);
      }});
    }
    for(const key of ['name','x','y','width','height','rotation','opacity'])prop(key);
    Object.defineProperty(n,'variantPropertyValues',{get:()=>({...variantValues.get(n.mainComponent?.id??n.id)})});
    if(componentId){
      const main=()=>detached.has(n.id)?null:nodes.get(details.get(n.id)?.swap??sources.get(n.id)??componentId)??null;
      n.swapComponent=(next:Node)=>{
        if(next.type!=='COMPONENT'||next.removed||!main())throw Error('替换目标必须是主组件');
        if(created.get(n.id)==='instance'){
          sources.set(n.id,next.id);project(n,next);
        }else detail(n.id).swap=next.id;
      };
      n.setVariantPropertyValues=(values:Node)=>{
        const source=main(),set=source&&variantSets.get(source.id);
        if(!set)throw Error('找不到组件集');
        const wanted={...variantValues.get(source!.id),...values};
        const match=[...variantSets].find(([id,key])=>set===key&&Object.keys(wanted).every(k=>variantValues.get(id)?.[k]===wanted[k]));
        if(!match)throw Error('找不到匹配的变体');
        n.swapComponent(nodes.get(match[0]));
      };
      for(const key of ['mainComponent','masterComponent'])Object.defineProperty(n,key,{get:main});
      n.detachInstance=()=>{
        const source=main();
        if(!source||source.removed)throw Error('找不到主组件');
        if(created.get(n.id)==='instance'){
          // A just-created instance has not been expanded by the host yet.
          // Materialize the main's subtree without creating an extra instance.
          if(created.has(source.id))throw Error('请先提交主组件，再分离实例');
          created.set(n.id,'detached');n.children=[];virtualText.delete(n.id);
          n.type='FRAME';
          for(const child of source.children)n.appendChild(child.clone());
        }else n.type='FRAME';
        detached.add(n.id);
        return n;
      };
    }
    let grow=0,align='INHERIT';
    Object.defineProperties(n,{
      flexGrow:{get:()=>grow,set:v=>{if(!Number.isFinite(v)||v<0)throw Error('填充比例无效');grow=v;flexItems.add(n);}},
      alignSelf:{get:()=>align,set:v=>{align=v;flexItems.add(n);}}
    });
    if(originalLayout){
      const layout=structuredClone(originalLayout);
      function setting(key:string,read:()=>any,write:(v:any)=>void){
        Object.defineProperty(n,key,{enumerable:true,get:read,set:v=>{write(v);patch.layout=layout;edits.set(n.id,patch);}});
      }
      setting('flexMode',()=>layout.mode.toUpperCase(),v=>{
        if(!['NONE','HORIZONTAL','VERTICAL'].includes(v))throw Error('自动布局方向无效');
        layout.mode=v.toLowerCase();
        if(v==='NONE')layout.widthMode=layout.heightMode='fixed';
        if(v!=='HORIZONTAL'){delete layout.wrap;delete layout.lineGap;}
      });
      setting('flexWrap',()=>layout.wrap?'WRAP':'NO_WRAP',v=>{
        if(layout.mode!=='horizontal'||!['WRAP','NO_WRAP'].includes(v))throw Error('仅水平自动布局支持换行');
        layout.wrap=v==='WRAP';
      });
      setting('crossAxisSpacing',()=>layout.lineGap??layout.gap,v=>{
        if(v===null)delete layout.lineGap;else layout.lineGap=v;
      });
      setting('itemSpacing',()=>layout.gap,v=>{layout.gap=v;});
      for(const [i,side] of ['Top','Right','Bottom','Left'].entries()){
        setting('padding'+side,()=>layout.padding[i],v=>{layout.padding[i]=v;});
      }
      for(const main of [true,false]){
        const axis=main?'mainAxis':'crossAxis';
        const size=()=>main===(layout.mode==='horizontal')?'widthMode':'heightMode';
        setting(axis+'SizingMode',()=>layout[size()]==='hug'?'AUTO':'FIXED',v=>{
          if(!['FIXED','AUTO'].includes(v))throw Error('自动布局尺寸模式无效');
          layout[size()]=v==='AUTO'?'hug':'fixed';
        });
        const align=main?'justify':'align',values:Record<string,string>={FLEX_START:'start',FLEX_END:'end',CENTER:'center',...(main?{SPACING_BETWEEN:'space-between'}:{})};
        setting(axis+'AlignItems',()=>Object.keys(values).find(k=>values[k]===layout[align])??'FLEX_START',v=>{
          if(!Object.hasOwn(values,v))throw Error('自动布局对齐方式无效');
          layout[align]=values[v];
        });
      }
    }
    if(['FRAME','COMPONENT'].includes(n.type))prop('clipsContent',v=>{patch.clipContent=v;});
    if(n.penNetwork){
      const original=structuredClone(n.penNetwork);
      let net=n.penNetwork;
      Object.defineProperty(n,'penNetwork',{enumerable:true,get:()=>net,set:value=>{
        const region=value.regions?.[0];
        if(region&&value.regions.length===1&&original.regions.length===1&&['Nonzero','Evenodd'].includes(region.windingRule)&&
           ['nodes','paths','ctrlNodes'].every(k=>JSON.stringify(value[k])===JSON.stringify(original[k]))&&
           JSON.stringify(region.loops)===JSON.stringify(original.regions[0].loops)&&!details.get(n.id)?.pen){
          patch.fillRule=region.windingRule.toLowerCase();edits.set(n.id,patch);
        }else{
          delete patch.fillRule;
          if(!Object.keys(patch).length)edits.delete(n.id);
          detail(n.id).pen=structuredClone(value);
        }
        net=structuredClone(value);
      }});
    }
    n.resize=(width:number,height:number)=>{n.width=width;n.height=height;};
    if(originalText){
      prop('textAlignHorizontal',v=>{patch.text={...originalText,...patch.text,align:v==='JUSTIFIED'?'justify':v.toLowerCase()};});
      prop('textAutoResize',v=>{patch.textAutoWidth=v==='WIDTH_AND_HEIGHT';patch.textAutoHeight=v==='HEIGHT'||patch.textAutoWidth;});
      function format(start:number,end:number,style:Node){
        end=Math.min(end,n.characters.length);
        if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||start>=end)throw Error('无效的文字范围');
        const text=patch.text??originalText;
        if(!start&&end===n.characters.length&&!text.runs?.length){
          patch.text={...text,...style};edits.set(n.id,patch);return;
        }
        const runs:Node[]=text.runs||[];
        const points=[...new Set([0,start,end,n.characters.length,...runs.flatMap(r=>[r.start,r.end])])].sort((a,b)=>a-b);
        const next=[];
        for(let i=1;i<points.length;i++){
          const a=points[i-1],b=points[i];
          const old=runs.find(r=>r.start<=a&&r.end>=b)?.style??{};
          const value=a>=start&&b<=end?{...old,...style}:old;
          if(Object.keys(value).length)next.push({start:a,end:b,style:value});
        }
        patch.text={...text,runs:next};edits.set(n.id,patch);
      }
      n.setRangeFontSize=(a:number,b:number,v:number)=>format(a,b,{fontSize:v});
      n.setRangeLineHeight=(a:number,b:number,v:Node)=>{
        if(v.unit!=='PIXELS')throw Error('仅支持像素行高');
        format(a,b,{lineHeight:v.value});
      };
      n.setRangeFills=(a:number,b:number,v:Node[])=>{
        if(v.length!==1||v[0].type!=='SOLID')throw Error('仅支持单色文本');
        format(a,b,{color:color(v[0].color,v[0].opacity)});
      };
      for(const key of ['characters','fontSize','fontWeight'])prop(key,v=>{
        patch.text={...originalText,...patch.text,[key==='characters'?'content':key]:v};
        if(key==='characters')delete patch.text.runs;
      });
    }
    prop('cornerRadius',v=>{patch.paint={...originalPaint,...patch.paint,radius:v,cornerRadii:undefined};});
    function color(c:Node,opacity=c.a??1){
      const values=[c.r,c.g,c.b,opacity];
      if(!values.every(Number.isFinite))throw Error('无效的插件颜色');
      return '#'+values.map(x=>Math.round(Math.max(0,Math.min(1,x))*255).toString(16).padStart(2,'0')).join('').toUpperCase();
    }
    prop('fills',fills=>{
      if(!Array.isArray(fills)||(!fills.length&&originalText))throw Error('无效的填充');
      if(!fills.length){
        patch.paint={...originalPaint,...patch.paint,fill:'#00000000'};
        delete patch.paint.fills;
        return;
      }
      const mapped=fills.map((f,i)=>{
        const visible=f.visible!==false&&f.isVisible!==false;
        if(f.type==='SOLID')return {type:'solid',color:color(f.color,f.opacity),visible};
        const base=originalPaint.fills?.[i];
        if(originalText||!base?.stops||f.type!=='GRADIENT_'+base.type.toUpperCase()||!Array.isArray(f.gradientStops))throw Error('仅支持修改已有渐变');
        const stops=f.gradientStops.map((stop:Node)=>({offset:stop.position,color:color(stop.color)}));
        return {...base,visible,angle:f.angle??base.angle,stops};
      });
      if(originalText)patch.text={...originalText,...patch.text,color:mapped[0].color};
      else patch.paint={...originalPaint,...patch.paint,fill:mapped[0].color??mapped[0].stops[0].color,fills:mapped};
    });
    const sides=['strokeTopWeight','strokeRightWeight','strokeBottomWeight','strokeLeftWeight'];
    const weights=()=>sides.map(key=>n[key]??n.strokeWeight);
    for(const [i,key] of sides.entries())prop(key,v=>{
      const values=weights();values[i]=v;
      if(patch.paint?.strokes)for(const s of patch.paint.strokes)s.sides=values;
    });
    prop('strokeWeight',width=>{
      patch.paint={...originalPaint,...patch.paint,strokeWidth:width};
      if(patch.paint.strokes)patch.paint.strokes=patch.paint.strokes.map((s:Node)=>({...s,width}));
    });
    prop('strokes',strokes=>{
      if(!Array.isArray(strokes)||strokes.some(s=>s.type!=='SOLID'))throw Error('仅支持纯色描边');
      const mapped=strokes.map((s,i)=>({...originalPaint.strokes?.[i],width:s.width??n.strokeWeight,
        ...(sides.some(key=>n[key]!==undefined)?{sides:weights()}:{}),
        color:color(s.color,s.opacity),visible:s.visible!==false&&s.isVisible!==false}));
      patch.paint={...originalPaint,...patch.paint,strokes:mapped,stroke:mapped[0]?.color??originalPaint.stroke,strokeWidth:mapped[0]?.width??0};
      if(!mapped.length)delete patch.paint.strokes;
    });
    const effectTypes=n.effects.map((e:Node)=>e.type);
    prop('effects',effects=>{
      if(!Array.isArray(effects)||effects.length!==effectTypes.length||effects.some((e,i)=>e.type!==effectTypes[i]))throw Error('仅支持修改已有特效');
      const mapped=effects.map((e,i)=>{
        const base=originalPaint.effects[i];
        return {...base,visible:e.visible!==false&&e.isVisible!==false,blur:e.radius,
          ...('color' in base?{color:color(e.color),x:e.offset.x,y:e.offset.y,spread:e.spread}:{})};
      });
      patch.paint={...originalPaint,...patch.paint,effects:mapped};
    });
    const duplicate=()=>{
      const kind=created.get(n.id)??(n.type==='COMPONENT'?'component':'clone');
      if(!created.has(n.id)&&!snapshot.fullDocument)throw Error('复制已有图层需要读取文档权限');
      const copy=create(kind,{...structuredClone(raw),layerData:Object.fromEntries(attributes),variant:undefined},created.has(n.id)?sources.get(n.id):n.id);
      if(flexItems.has(n)){copy.flexGrow=n.flexGrow;copy.alignSelf=n.alignSelf;}
      if(details.get(n.id)?.pen)copy.penNetwork=n.penNetwork;
      if(details.get(n.id)?.data)detail(copy.id).data=Object.fromEntries(attributes);
      if(!created.has(n.id)&&kind==='component'){
        for(const key of ['name','x','y','width','height'])copy[key]=n[key];
        const target=patches.get(copy.id)!;
        Object.assign(target,{layout:structuredClone(originalLayout),paint:structuredClone(originalPaint)});
        edits.set(copy.id,target);
      }
      const changes=edits.get(n.id);
      if(changes){
        for(const key of ['name','x','y','width','height','rotation','opacity','characters','fontSize','fontWeight','clipsContent']){
          if(key in n&&n[key]!==copy[key])copy[key]=n[key];
        }
        const target=patches.get(copy.id)!;
        Object.assign(target,structuredClone(changes));edits.set(copy.id,target);
      }
      for(const child of n.children)copy.appendChild(child.clone());
      return copy;
    };
    copies.set(n.id,duplicate);
    n.clone=()=>{
      if(n.type==='COMPONENT')return n.createInstance();
      if(n.type==='INSTANCE'&&n.mainComponent){
        const copy=n.mainComponent.createInstance();
        copy.name=n.name;copy.x=n.x;copy.y=n.y;
        if(flexItems.has(n)){copy.flexGrow=n.flexGrow;copy.alignSelf=n.alignSelf;}
        return copy;
      }
      return duplicate();
    };
    if(n.type==='COMPONENT')n.setVariantPropertyValues=(values:Node)=>setVariant(n,values);
    if(n.type==='COMPONENT')n.createInstance=()=>{
      const instance=create('instance',{...structuredClone(raw),type:'INSTANCE',componentId:n.id,name:n.name,width:n.width,height:n.height},n.id);
      instance.name=n.name;instance.x=0;instance.y=0;project(instance,n);return instance;
    };
    n.remove=()=>{
      if(created.has(n.id)){
        // If a plugin removes a temporary master, materialize live copies
        // while the source and all its children are still available.
        if(n.type==='COMPONENT')for(const [id,source] of [...sources]){
          if(source!==n.id||created.get(id)!=='instance'||deleted.has(id))continue;
          const placement=nodes.get(id)!;
          created.set(id,'frame');sources.delete(id);detached.add(id);virtualText.delete(id);
          placement.type='FRAME';placement.children=[];
          const values=patches.get(id)!;
          Object.assign(values,structuredClone(patches.get(n.id)),{name:placement.name,x:placement.x,y:placement.y,width:placement.width,height:placement.height});
          edits.set(id,values);
          for(const child of n.children)placement.appendChild(child.clone());
        }
        if(created.get(n.id)!=='instance')for(const child of [...n.children])child.remove();
      }
      deleted.add(n.id);edits.delete(n.id);n.removed=true;
      n.parent.children=n.parent.children.filter((child:Node)=>child!==n);
    };
    Object.defineProperty(n,'bound',{enumerable:true,get:()=>({x:n.x,y:n.y,width:n.width,height:n.height}),
      set:(box:Node)=>{n.x=box.x;n.y=box.y;n.resize(box.width,box.height);}});
    n.exportAsync=async (settings:Node={})=>{
      if(created.has(n.id))throw new Error('新图层提交后才能导出');
      const format=String(settings.format||'PNG').toUpperCase(),c=settings.constraint;
      if(c&&c.type!=='SCALE')throw new Error('暂仅支持 SCALE 导出');
      const data=await sdk.exportNode({id:n.id,format,scale:c?.value??1});
      const payload=data.slice(data.indexOf(',')+1);
      if(format==='SVG'&&!data.slice(0,data.indexOf(',')).includes('base64')){
        const svg=decodeURIComponent(payload);
        return fig?new TextEncoder().encode(svg):svg;
      }
      const bytes=Uint8Array.from(atob(payload),s=>s.charCodeAt(0));
      return format==='SVG'&&!fig?new TextDecoder().decode(bytes):bytes;
    };
    if(!fig)n.export=(settings:Node={})=>{
      if(!pathSvg||settings.format!=='SVG'||settings.constraint)return n.exportAsync(settings);
      return patch.fillRule?pathSvg.replace(/fill-rule="[^"]+"/,'fill-rule="'+patch.fillRule+'"'):pathSvg;
    };
    return n;
  }
  // Expand virtual descendants synchronously for plugins walking instances
  // immediately after creation. Only edited text is sent back to the host.
  let projected=0;
  function project(instance:Node,main:Node){
    const values=new Map<string,string>();
    virtualText.set(instance.id,values);
    function mirror(child:Node,parent:Node){
      if(++projected>4000)throw Error('组件副本过多');
      const copy:Node={type:child.type,name:child.name,id:instance.id+'/'+child.id,parent,
        getPluginData:child.getPluginData,getPluginDataKeys:child.getPluginDataKeys};
      tree(copy,[]);
      if(child.type==='TEXT')Object.defineProperty(copy,'characters',{
        get:()=>values.get(child.id)??child.characters,
        set:(v:string)=>{values.set(child.id,v);}
      });
      copy.children=child.children.map((c:Node)=>mirror(c,copy));
      return copy;
    }
    instance.children=main.children.map((c:Node)=>mirror(c,instance));
  }
  function variantState(node:Node,setId:string,values:Node){
    variantSets.set(node.id,setId);variantValues.set(node.id,values);
    detail(node.id).variant={setId,values};
  }
  function componentSet(set:Node){
    set.type='COMPONENT_SET';
    set.createVariantComponent=()=>{
      const base=set.children.at(-1),values={...variantValues.get(base.id)};
      const key=Object.keys(values)[0];
      let i=set.children.length+1;
      while(set.children.some((child:Node)=>variantValues.get(child.id)?.[key]==='状态'+i))i++;
      const copy=copies.get(base.id)!();
      set.appendChild(copy);
      variantState(copy,set.id,{...values,[key]:'状态'+i});
      return copy;
    };
    set.createVariantProperties=(names:string[])=>{
      if(!Array.isArray(names)||!names.length||names.some(k=>typeof k!=='string'||!k.trim()))throw Error('无效的变体属性');
      for(const child of set.children){
        const values={...variantValues.get(child.id)};
        for(const name of names){
          if(Object.hasOwn(values,name))throw Error('变体属性名重复');
          values[name]='默认';
        }
        variantState(child,set.id,values);
      }
    };
    set.deleteVariantProperty=(name:string)=>{
      for(const child of set.children){
        const values={...variantValues.get(child.id)};
        if(!Object.hasOwn(values,name)||Object.keys(values).length===1)throw Error('组件集至少保留一个有效属性');
        delete values[name];
        variantState(child,set.id,values);
      }
    };
    set.editVariantProperties=(keys:Node)=>{
      for(const child of set.children){
        const values=variantValues.get(child.id);
        if(!values)continue;
        const renamed=Object.fromEntries(Object.entries(values).map(([k,v])=>[Object.hasOwn(keys,k)?keys[k]:k,v]));
        if(Object.keys(renamed).length!==Object.keys(values).length)throw Error('变体属性名重复');
        variantState(child,set.id,renamed);
      }
    };
    set.editVariantPropertyValues=(changes:Node)=>{
      for(const child of set.children){
        const values={...variantValues.get(child.id)};
        for(const k of Object.keys(changes))if(values[k]===changes[k].oldValue)values[k]=changes[k].newValue;
        variantState(child,set.id,values);
      }
    };
  }
  function setVariant(node:Node,values:Node){
    const setId=variantSets.get(node.id);
    if(setId){variantState(node,setId,{...variantValues.get(node.id),...values});return;}
    if(!Object.keys(values).length)throw Error('缺少变体属性');
    const set=create('frame');
    set.name=node.name;set.x=node.x;set.y=node.y;
    set.flexMode='HORIZONTAL';set.itemSpacing=12;
    set.mainAxisSizingMode='AUTO';set.crossAxisSizingMode='AUTO';
    set.fills=[];set.clipsContent=false;
    if(node.parent!==page)node.parent.appendChild(set);
    componentSet(set);set.appendChild(node);node.x=0;node.y=0;
    variantState(node,set.id,{...values});
    set.createVariantComponent();
  }
  function readSvg(input:string){
    return track(call('compatSvg',input).then((raws:Node[])=>{
      const items=new Map(raws.map(raw=>[raw.id,raw]));
      const build=(raw:Node):Node=>{
        const node=create('svg',raw,raw.id);
        for(const id of raw.children)node.appendChild(build(items.get(id)!));
        return node;
      };
      return build(raws[0]);
    }));
  }
  const {documentId,title,viewport:initialView}=snapshot.context??{};
  const styles=new Map(snapshot.styles.map((style:Node)=>[style.id,style]));
  const root:Node={type:'DOCUMENT',id:String(documentId??'document'),name:title??'',parent:null};
  for(const raw of snapshot.nodes)layer(raw);
  for(const page of snapshot.pages){
    const n:Node={id:page.id,name:page.name,type:'PAGE',parent:root,selection:[]};
    nodes.set(n.id,n);tree(n,page.children);
  }
  tree(root,snapshot.pages.map((p:Node)=>p.id));
  const page=root.currentPage=nodes.get(snapshot.pageId)!;
  root.getNodeById=(id:string)=>nodes.get(id)??null;
  for(const raw of snapshot.nodes){
    const n=nodes.get(raw.id)!;
    n.parent=nodes.get(raw.parentId)??page;tree(n,raw.children);
  }
  for(const id of new Set(variantSets.values())){
    const set=nodes.get(id);
    if(set?.type==='FRAME'&&set.children.every((child:Node)=>variantSets.get(child.id)===id))componentSet(set);
  }
  function create(type:string,raw?:Node,source?:string){
    if(created.size>=(fig?100:500))throw Error('单次创建图层数量过多');
    const id='new:'+created.size;
    if(source)sources.set(id,source);
    const n=layer({...(raw??structuredClone(snapshot.templates[type])),id});
    created.set(id,type);tree(n,[]);n.parent=page;page.children.push(n);
    return n;
  }
  function container(type:'component'|'group',items:Node[]){
    const raw=structuredClone(snapshot.templates[type==='group'?'group':'frame']);
    if(type==='component'){raw.type='COMPONENT';raw.name='组件';}
    if(items.length){
      raw.x=Math.min(...items.map(n=>n.x));raw.y=Math.min(...items.map(n=>n.y));
      raw.width=Math.max(...items.map(n=>n.x+n.width))-raw.x;
      raw.height=Math.max(...items.map(n=>n.y+n.height))-raw.y;
    }
    const result=create(type,raw);
    for(const item of items){
      if(type==='group'&&created.has(item.id)){item.x-=result.x;item.y-=result.y;}
      result.appendChild(item);
    }
    if(items.length){result.x=raw.x;result.y=raw.y;if(type==='component')result.resize(raw.width,raw.height);}
    return result;
  }
  const events=new Map<string,Set<Function>>();
  // Stage navigation alongside edits so cancelling a panel leaves the editor alone.
  const navigation:{selection?:string[];focus?:string[];zoom?:number}={};
  let selection=children(snapshot.selection);
  function ids(items:Node[]){
    if(!Array.isArray(items)||items.length>1000||items.some(n=>!n||nodes.get(n.id)!==n||n.type==='PAGE'||deleted.has(n.id)))throw Error('插件图层选择无效');
    return [...new Set(items.map(n=>n.id as string))];
  }
  Object.defineProperty(page,'selection',{enumerable:true,get:()=>selection.slice(),set:(items:Node[])=>{
    const next=ids(items);
    if(next.length===selection.length&&next.every((id,i)=>selection[i].id===id))return;
    navigation.selection=next;selection=children(next);
    for(const f of events.get('selectionchange')||[])f();
  }});
  let zoom=initialView?.zoom??1;
  const viewport={
    bound:initialView?.bound,
    center:initialView?{x:initialView.bound.x+initialView.bound.width/2,y:initialView.bound.y+initialView.bound.height/2}:undefined,
    get zoom(){return zoom;},
    set zoom(value:number){
      if(!Number.isFinite(value)||value<=0)throw Error('缩放倍率无效');
      navigation.zoom=zoom=value;
    },
    scrollAndZoomIntoView(items:Node[]){
      if(!items.length)return;
      navigation.focus=ids(items);
      if(!initialView)return;
      const boxes=items.map(n=>n.absoluteBoundingBox);
      const width=Math.max(...boxes.map(b=>b.x+b.width))-Math.min(...boxes.map(b=>b.x));
      const height=Math.max(...boxes.map(b=>b.y+b.height))-Math.min(...boxes.map(b=>b.y));
      const {bound,zoom:scale}=initialView;
      viewport.zoom=Math.max(0.0002,Math.min(200,(bound.width*scale-100)/Math.max(1,width),(bound.height*scale-120)/Math.max(1,height)));
    }
  };
  let shown=false,closed=false;
  let end!:()=>void,fail!:(reason:unknown)=>void;
  const completion=new Promise<void>((resolve,reject)=>{end=resolve;fail=reject;});
  const pending:Promise<unknown>[]=[];
  const listeners=new Set<Function>();
  const ui:Node={postMessage:sdk.ui.postMessage,onmessage:undefined,
    on:(event:string,f:Function)=>{if(event==='message')listeners.add(f);},
    off:(event:string,f:Function)=>{if(event==='message')listeners.delete(f);},
    resize:(width:number,height:number)=>call('compatResize',{width,height}),
    close:()=>{closed=true;end();},hide:()=>call('compatVisibility',false),show:()=>call('compatVisibility',true)};
  // A plugin may start a font load without returning its promise to onmessage.
  // Drain outstanding work before taking the final copy of its edits.
  const handlers=new Set<Promise<unknown>>();
  function track(task:Promise<unknown>){
    handlers.add(task);
    task.then(()=>handlers.delete(task),fail);
    return task;
  }
  async function dispatch(data:unknown){
    await ui.onmessage?.(data,{origin:'null'});
    for(const f of listeners)await f(data,{origin:'null'});
  }
  sdk.ui.onmessage=(data:unknown)=>{if(!closed)track(dispatch(data));};
  const api={
    document:root,documentId,viewport,getStyleById:(id:string)=>styles.get(id)??null,currentPage:page,apiVersion:snapshot.api,command:'',mixed:Symbol('mixed'),ui,
    getNodeById:root.getNodeById,getNodeByIdAsync:async(id:string)=>nodes.get(id)??null,
    // The host keeps one atomic undo entry, even for multiple plugin undo groups.
    commitUndo:()=>undefined,
    withoutUndo:(action:Function)=>action(),
    loadFontAsync:(font:Node)=>track(call('compatFont',{family:font.family,style:font.style})),
    createRectangle:()=>create('rect'),createEllipse:()=>create('ellipse'),createLine:()=>create('line'),createText:()=>create('text'),
    createNodeFromSvgAsync:readSvg,
    createPen:()=>create('pen',structuredClone(snapshot.templates.path)),
    createStar:()=>create('star',{...structuredClone(snapshot.templates.rect),name:'星形',type:'STAR'}),
    createComponent:(items:Node[]=[])=>container('component',items),
    group:(items:Node[])=>container('group',items),
    createFrame:(items:Node[]=[])=>{const frame=create('frame');items.forEach(v=>frame.appendChild(v));return frame;},
    on:(event:string,f:Function)=>{if(!events.has(event))events.set(event,new Set());events.get(event)!.add(f);},
    off:(event:string,f:Function)=>events.get(event)?.delete(f),
    clientStorage:{getAsync:(key:string)=>call('compatStorage',{op:'get',key}),setAsync:(key:string,value:unknown)=>call('compatStorage',{op:'set',key,value}),
      deleteAsync:(key:string)=>call('compatStorage',{op:'delete',key}),keysAsync:()=>call('compatStorage',{op:'keys'})},
    notify:(text:string)=>{pending.push(sdk.notify(text));},
    showUI:(html:string,options:Node={})=>{
      if(!shown)call('compatFinish').then(ui.close,fail);
      shown=true;pending.push(call('compatUI',{html:html===snapshot.ui?null:html,options}));
    },
    closePlugin:(text?:string)=>{if(text)pending.push(sdk.notify(text));closed=true;end();}
  };
  await run(api,api,snapshot.ui);
  // Some packaged entries defer showUI to the next event-loop turn.
  if(!shown&&!closed)await new Promise(resolve=>setTimeout(resolve,0));
  for(const f of events.get('run')||[])await f({command:''});
  if(shown&&!closed&&selection.length)for(const f of events.get('selectionchange')||[])await f();
  await Promise.all(pending);
  if(shown)await completion;
  while(handlers.size)await Promise.all(handlers);
  for(const f of events.get('close')||[])await f();
  await Promise.all(pending);
  const mapped=new Map<string,string>();
  async function add(id:string):Promise<string>{
    if(!created.has(id))return id;
    if(!mapped.has(id)){
      const node=nodes.get(id)!;
      const parentId=await add(node.parent.id);
      const type=created.get(id)!,source=sources.get(id);
      if(deleted.has(id))throw Error('新图层的来源或父容器已被删除');
      const installed=['component','instance','clone','detached','svg','star','pen'].includes(type)?
        await call('compatCreate',{kind:type,parentId,sourceId:source?await add(source):undefined}):
        await sdk.createNode({type,parentId,name:node.name,x:node.x,y:node.y,width:node.width,height:node.height});
      mapped.set(id,installed.id);
    }
    return mapped.get(id)!;
  }
  // The plugin may build a foreground group before importing its background.
  // Traverse the final child order, not the chronology of create* calls.
  async function mount(n:Node){
    if(deleted.has(n.id))return;
    await add(n.id);
    for(const child of n.children)if(created.has(child.id))await mount(child);
  }
  for(const id of created.keys()){
    const node=nodes.get(id)!;
    if(!created.has(node.parent.id))await mount(node);
  }
  for(const id of detached)if(!created.has(id)&&!deleted.has(id))await call('compatDetach',id);
  for(const parentId of moves){
    for(const [index,child] of nodes.get(parentId)!.children.entries()){
      if(!created.has(child.id))await call('compatMove',{id:child.id,parentId:mapped.get(parentId),index});
    }
  }
  for(const {id,index} of order)if(!deleted.has(id))await call('compatReorder',{id:mapped.get(id)??id,index});
  const removals=[...deleted].filter(id=>!created.has(id));
  if(removals.length)await sdk.deleteNodes(removals);
  // Resolve per-item sizing after the final parent and layout direction are known.
  for(const n of flexItems){
    if(deleted.has(n.id))continue;
    const patch=patches.get(n.id)!;
    const horizontal=n.parent.flexMode!=='VERTICAL';
    const item:Node={widthMode:'fixed',heightMode:'fixed',minWidth:0,minHeight:0,maxWidth:100000,maxHeight:100000,...n.layoutItem,grow:n.flexGrow||1};
    item[horizontal?'widthMode':'heightMode']=n.flexGrow?'fill':'fixed';
    if(n.alignSelf==='STRETCH')item.alignSelf='stretch';
    else if(n.alignSelf==='INHERIT')delete item.alignSelf;
    else item.alignSelf=({FLEX_START:'start',FLEX_END:'end',CENTER:'center'} as Node)[n.alignSelf];
    patch.layoutItem=item;edits.set(n.id,patch);
  }
  const updates=[...edits].map(([id,changes])=>({id:mapped.get(id)??id,changes}));
  for(let i=0;i<updates.length;i+=50)await sdk.updateNodes(updates.slice(i,i+50));
  for(const [id,values] of virtualText)if(values.size)detail(id).instanceText=[...values].map(([source,content])=>({source:mapped.get(source)??source,content}));
  for(const [id,item] of details){
    if(deleted.has(id))continue;
    if(item.variant)item.variant.setId=mapped.get(item.variant.setId)??item.variant.setId;
    if(item.swap)item.swap=mapped.get(item.swap)??item.swap;
    await call('compatDetails',{...item,id:mapped.get(id)??id});
  }
  if(Object.keys(navigation).length){
    for(const key of ['selection','focus'] as const)if(navigation[key])navigation[key]=navigation[key]!.filter(id=>!deleted.has(id)).map(id=>mapped.get(id)??id);
    await call('compatNavigation',navigation);
  }
}

export function compatSource(pkg:PluginPackage){
  return 'await ('+compatWorker.toString()+')(call,jiezhou,async (mg,figma,__html__)=>{\n'+pkg.main+'\n});';
}
