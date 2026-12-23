import type {DesignDocument} from '@design/document';
import {nodeBounds,worldMatrix,unionBounds,topLevelSelection,type Point} from './geometry';
import {makeNode} from './designer-commands';

export interface FramePreset {name:string;width:number;height:number}
const items=(values:[string,number,number][]):FramePreset[]=>values.map(([name,width,height])=>({name,width,height}));
/** Logical canvas pixels, not display-panel resolution. Paper uses 96 px/in. */
export const framePresetGroups=[
 {id:'phone',name:'手机',items:items([
  ['iPhone 17 / 17 Pro',402,874],['iPhone 17 Pro Max',440,956],['iPhone 17 Air',420,912],
  ['iPhone 16',393,852],['iPhone 16 Pro',402,874],['iPhone 16 Pro Max',440,956],['iPhone 16 Plus',430,932],
  ['iPhone 14 / 15 Pro Max',430,932],['iPhone 14 / 15 Pro',393,852],['iPhone 13 / 14',390,844],['iPhone 13 mini',375,812],
  ['iPhone SE',320,568],['iPhone 8 Plus',414,736],['iPhone 8',375,667],['Android Compact',412,917],['Android',360,800],
 ])},
 {id:'tablet',name:'平板',items:items([['平板 768 × 1024',768,1024],['平板 820 × 1180',820,1180],['平板 834 × 1194',834,1194],['平板 1024 × 1366',1024,1366]])},
 {id:'desktop',name:'桌面',items:items([['桌面 1280',1280,800],['桌面 1440',1440,900],['桌面 1512',1512,982],['桌面 1728',1728,1117],['桌面 1920',1920,1080]])},
 {id:'slides',name:'幻灯片',items:items([['演示文稿 16:9',1920,1080],['演示文稿 4:3',1024,768]])},
 {id:'watch',name:'手表',items:items([['手表 162 × 197',162,197],['手表 176 × 215',176,215],['手表 184 × 224',184,224],['手表 198 × 242',198,242],['手表 205 × 251',205,251]])},
 {id:'paper',name:'纸张',note:'按 96 px/in 换算，尺寸单位为 px。',items:items([['A3',1123,1587],['A4',794,1123],['A5',559,794],['A6',397,559],['Letter',816,1056]])},
 {id:'social',name:'社媒',items:items([['方形内容 1:1',1080,1080],['竖版内容 3:4',1080,1440],['竖版内容 4:5',1080,1350],['全屏内容 9:16',1080,1920],['横版内容 16:9',1920,1080]])},
];

/** Presets create top-level frames; move right until no existing root is covered. */
export function presetFrame(doc:DesignDocument,pageId:string,preset:FramePreset,center:Point,selection:string[]=[]){
 const page=doc.pages.find(p=>p.id===pageId);if(!page)throw new Error('页面不存在');
 const {width,height}=preset;if(![width,height].every(v=>Number.isFinite(v)&&v>=1&&v<=100000))throw new Error('画板宽高需要在 1 到 100000 px 之间');
 const roots=page.children.filter(id=>doc.nodes[id].visible),selected=topLevelSelection(doc,selection).filter(id=>roots.includes(id));
 const anchor=selected.length?unionBounds(selected.map(id=>nodeBounds(doc.nodes[id],worldMatrix(doc,id)))):undefined;
 const node=makeNode('frame',pageId,{x:anchor?anchor.x+anchor.width+80:center.x-width/2,y:anchor?anchor.y:center.y-height/2,width,height});
 const bounds=roots.map(id=>nodeBounds(doc.nodes[id],worldMatrix(doc,id)));
 for(let i=0;i<=bounds.length;i++){
  const overlap=bounds.filter(b=>node.x<b.x+b.width+40&&node.x+width+40>b.x&&node.y<b.y+b.height+40&&node.y+height+40>b.y);
  if(!overlap.length)break;node.x=Math.max(...overlap.map(b=>b.x+b.width))+80;
 }
 if(Math.abs(node.x)>1000000||Math.abs(node.y)>1000000)throw new Error('此处超出画布范围，请移到空白区域创建');
 const base=preset.name.trim()||`画板 ${width} × ${height}`,names=new Set(Object.values(doc.nodes).map(n=>n.name));let number=1;
 while(names.has(`${base} - ${number}`))number++;node.name=`${base} - ${number}`;
 return node;
}
