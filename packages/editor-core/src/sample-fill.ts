import type {DesignDocument,DesignNode} from '@design/document';
import {instanceRoot} from './components';
import {isLocked,nodeBounds,topLevelSelection,worldMatrix} from './geometry';

export const sampleLabels={auto:'按图层名识别',name:'姓名',phone:'手机号（脱敏）',email:'邮箱',city:'城市',product:'商品名称',price:'价格',sales:'销量',date:'日期',number:'递增序号',sentence:'短文案',custom:'自定义列表'};
export type SampleKind=keyof typeof sampleLabels;
type Field=Exclude<SampleKind,'auto'>;
export interface SampleOptions {kind:SampleKind;seed:number;custom:string;count:number;columns:number;gap:number}
const fields:[Field,RegExp][]=[
 ['price',/价格|售价|金额|单价|price|amount|^[¥￥]/i],['sales',/已售|销量|人付款|sold|sales/i],
 ['phone',/电话|手机|phone|mobile/i],
 ['email',/邮箱|邮件|email|e-mail/i],['city',/城市|地点|地区|city|location/i],
 ['date',/时间|日期|date|time/i],['number',/序号|编号|index/i],
 ['sentence',/简介|描述|文案|摘要|副标题|description|subtitle/i],['product',/商品|产品|品名|标题|product|title/i],
 ['name',/姓名|昵称|用户名|联系人|作者|name|author/i]
];
function detect(node:DesignNode){return fields.find(([,match])=>match.test(node.name.trim()))?.[0]??
  fields.find(([,match])=>match.test(node.text!.content.trim()))?.[0];}
const names=['林舒','陈沐阳','许知夏','江遥','周以安','苏言','吴小满','乔宁','方之晴','沈亦然','宋嘉树','陆思齐'];
const products=['手冲咖啡壶','轻量帆布包','胡桃木托盘','降噪耳机','白瓷马克杯','便携露营灯','亚麻抱枕','折叠晴雨伞','海盐香薰','旅行手帐','复古台灯','藤编收纳篮'];
const cities=['成都','杭州','广州','重庆','大理','苏州','西安','北京','上海','福州','青岛','南京'];
const captions=['去山野里过一个慢周末','把喜欢的风景装进口袋','城市漫步指南','给生活留一点空白','沿着小路遇见春天','一起寻找街角的咖啡馆'];
const pad=(n:number)=>String(n).padStart(2,'0');
export function sampleValue(kind:Field,index:number,custom:string[]){
  switch(kind){
    case 'name':return names[index%names.length];
    case 'city':return cities[index%cities.length];
    case 'product':return products[index%products.length];
    case 'sentence':return captions[index%captions.length];
    case 'email':return 'member'+(index+1)+'@example.com';
    case 'phone':return '13'+(index%10)+'****'+String(1000+(index*2371)%9000);
    case 'price':return '¥'+(39+(index*37)%500)+'.90';
    case 'sales':return '已售 '+(56+index*173%9000)+' 件';
    case 'date':return '2026-'+pad(1+Math.floor(index/28)%12)+'-'+pad(1+index%28);
    case 'number':return pad(index+1);
    case 'custom':return custom[index%custom.length];
  }
}

export function samplePlan(doc:DesignDocument,selection:string[],options:SampleOptions){
  const {kind,seed,custom,count,columns,gap}=options;
  if(!Number.isInteger(count)||count<1||count>100||!Number.isInteger(columns)||columns<1||columns>20||
    !Number.isInteger(gap)||gap<0||gap>1000||!Number.isSafeInteger(seed)||seed<0)throw Error('请检查数量、列数和间距');
  const lines=custom.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  if(kind==='custom'&&(!lines.length||lines.some(s=>s.length>10000)))throw Error('每行填一个值，单行不超过 10000 字');
  const roots=topLevelSelection(doc,selection);
  if(!roots.length)throw Error('请在画布上选中文字、编组或画板');
  const root=doc.nodes[roots[0]],parent=doc.nodes[root.parentId];
  const flow=!!parent?.layout&&parent.layout.mode!=='none'&&root.layoutItem?.position!=='absolute';
  if(count>1&&(roots.length!==1||root.component||instanceRoot(doc,root.parentId)))throw Error('生成多份时请只选一个可复制的图层或编组');
  const targets:{id:string;field:Field;x:number;y:number}[]=[];
  let skipped=0,size=0;
  function visit(n:DesignNode,blocked:boolean){
    size++;
    const skip=blocked||n.locked||!n.visible;
    if(n.text){
      const field=kind==='auto'?detect(n):kind;
      if(skip||!field||n.variableBindings?.textContent||n.prototypeWidget){skipped++;return;}
      const {x,y}=nodeBounds(n,worldMatrix(doc,n.id));
      targets.push({id:n.id,field,x,y});
    }
    for(const id of n.children)visit(doc.nodes[id],skip);
  }
  for(const id of roots){
    let hidden=false;
    for(let p=doc.nodes[id];p;p=doc.nodes[p.parentId])if(!p.visible)hidden=true;
    visit(doc.nodes[id],hidden||isLocked(doc,id));
  }
  if(!targets.length)throw Error(kind==='auto'?'没有匹配的文字，请指定数据类型或改用自定义列表':'未找到可填充的文字，请检查锁定、隐藏或变量绑定');
  if(targets.length*count>1000||size*(count-1)+Object.keys(doc.nodes).length>10000)throw Error('请减少生成数量，每次最多填充 1000 条文字，文档上限为 10000 层');
  targets.sort((a,b)=>a.y-b.y||a.x-b.x);
  const index=new Map<Field,number>();
  const rows=Array.from({length:count},()=>targets.map(({id,field})=>{
    const i=index.get(field)??seed;
    index.set(field,i+1);
    return {id,content:sampleValue(field,i,lines)};
  }));
  return {rows,skipped,roots,flow};
}
