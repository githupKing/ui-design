import type {DesignDocument,DesignNode} from '@design/document';
import {nodeBounds,unionBounds,type Bounds} from './geometry';
import type {HandoffResource} from './handoff';

const anonymous=/^(?:path|rect(?:angle)?|circle|ellipse|line|vector|polygon|矢量|路径|矩形|圆形)[\s._#-]*\d*$/i;
const vector=(node:DesignNode)=>node.visible&&!node.exportSettings?.length&&!node.assetId&&
 !node.mask&&!node.instance&&node.children.length===0&&anonymous.test(node.name)&&
 ['path','rect','ellipse','line'].includes(node.type);

type Part={node:DesignNode;box:Bounds};
function near(a:Bounds,b:Bounds){
 const dx=Math.max(a.x-b.x-b.width,b.x-a.x-a.width,0),dy=Math.max(a.y-b.y-b.height,b.y-a.y-a.height,0);
 return dx<=1.5&&dy<=1.5;
}
function connected(parts:Part[]){
 const groups:Part[][]=[];
 for(const p of parts){
   const joined=[p];
   for(let i=groups.length-1;i>=0;i--){
     if(groups[i].some(other=>near(other.box,p.box)))joined.push(...groups.splice(i,1)[0]);
   }
   groups.push(joined);
 }
 return groups.sort((a,b)=>Math.min(...a.map(p=>p.box.x))-Math.min(...b.map(p=>p.box.x)));
}
function kind(parts:Part[]){
 const boxes=parts.map(p=>p.box).sort((a,b)=>a.x-b.x);
 const bounds=unionBounds(boxes);
 if(boxes.length>=3&&boxes.length<=5&&boxes.every((b,i)=>b.width<=5&&Math.abs(b.y+b.height-bounds.y-bounds.height)<.5&&
   (!i||b.height>boxes[i-1].height&&b.x>=boxes[i-1].x+boxes[i-1].width)))return '信号';
 if(boxes.length>=3&&boxes.length<=6&&bounds.width>=bounds.height*1.6&&boxes[0].width>=bounds.width*.8&&
   boxes.at(-1)!.width<=3&&boxes.at(-1)!.x>=bounds.x+boxes[0].width)return '电池';
 return '';
}

// Presentation only. Never reparent paths, change a saved export rule or touch a
// designer's filename override. A slender path may complete a glyph even when
// it was excluded from stand-alone icon detection (antenna bars, end caps).
export function organizeIcons(doc:DesignDocument,resources:HandoffResource[],aliases:ReadonlyMap<string,string>){
 const byParent=new Map<string,HandoffResource[]>();
 for(const r of resources){
   if(r.source!=='icon'||r.hidden||!r.nodeId)continue;
   const node=doc.nodes[r.nodeId];
   if(!vector(node))continue;
   const siblings=byParent.get(node.parentId)||[];
   siblings.push(r);byParent.set(node.parentId,siblings);
 }
 const replacements=new Map<string,{whole:HandoffResource[];parts:HandoffResource[]}>();
 for(const [id,items] of byParent){
   const parent=doc.nodes[id];
   if(!parent||parent.type!=='group'||parent.mask||aliases.has(id))continue;
   // A saved group is already a deliverable. Keep its anonymous geometry
   // available for inspection without duplicating it in the whole-icon view.
   if(parent.exportSettings?.length){
     for(const item of items)if(!aliases.has(item.nodeId!))replacements.set(item.key,{whole:[],parts:[item]});
     continue;
   }
   if(parent.children.length>64||items.length<2)continue;
   const children=parent.children.map(k=>doc.nodes[k]).filter(n=>n.visible);
   if(children.some(n=>n.exportSettings?.length||aliases.has(n.id)||(!n.text&&!vector(n))))continue;
   const pieces=children.filter(vector).map(node=>({node,box:nodeBounds(node)}));
   const label=children.filter(n=>n.text);
   const size=Math.max(parent.width,parent.height),short=Math.min(parent.width,parent.height);
   const backdrop=pieces.some(p=>p.box.width>=parent.width*.96&&p.box.height>=parent.height*.96);
   const illustration=!label.length&&size<=256&&short>=64&&size<=short*3&&backdrop&&pieces.length>=4;
   const dots=!label.length&&size<=32&&pieces.length===3&&pieces.every(p=>p.box.width<=6&&Math.abs(p.box.width-p.box.height)<.1);
   if(!illustration&&short>64)continue;
   const groups=dots?[pieces]:connected(pieces);
   const button=label.length===1&&parent.width<=128&&parent.height<=64&&
     pieces.some(p=>p.box.width>=parent.width-.1&&p.box.height>=parent.height-.1);
   // Don't treat single-child fragments, arbitrary artwork or a bar of
   // adjacent named icons as a single resource.
   if(!button&&!illustration&&(!groups.some(g=>g.length>1)||pieces.some(p=>Math.max(p.box.width,p.box.height)>64)))continue;
   const template=items[0],base=template.name,path=template.path.split(' / ').slice(0,-1).join(' / ');
   const tags=groups.map(kind);
   const status=tags.length===3&&tags[0]==='信号'&&tags[2]==='电池';
   const resourcesFor=(ids:string[],name:string,whole:boolean):HandoffResource=>({
     ...template,name,path:path+' / '+name,key:(whole?'composite:':'part:')+ids.join('/'),
     target:{ids,name},nodeId:ids.length===1?ids[0]:undefined,
   });
   const whole=button||illustration?[resourcesFor([id],parent.name,true)]:groups.map((g,i)=>{
     const ids=pieces.filter(p=>g.includes(p)).map(p=>p.node.id);
     const suffix=tags[i]||(status&&i===1?'无线网络':groups.length>1?String(i+1):'');
     return resourcesFor(ids,base+(suffix?'_'+suffix:''),true);
   });
   const parts=pieces.map(({node},i)=>{
     const resource=resourcesFor([node.id],base+'_路径'+(i+1),false);
     return {...resource,path:path+' / '+node.name};
   });
   items.forEach((item,i)=>replacements.set(item.key,i?{whole:[],parts:[]}:{whole,parts}));
 }
 const list=(mode:'whole'|'parts')=>resources.flatMap(r=>replacements.get(r.key)?.[mode]??[r]);
 return replacements.size?{whole:list('whole'),parts:list('parts'),canSplit:true}:{whole:resources,parts:resources,canSplit:false};
}
