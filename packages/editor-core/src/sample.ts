import type { DesignDocument, DesignNode } from '@design/document';
import { makeNode } from './designer-commands';
export function designerSample():DesignDocument {
  const doc:DesignDocument={schemaVersion:1,pages:[{id:'page_home',name:'页面 1',children:[]}],nodes:{},styles:{}};
  function add(type:DesignNode['type'],parentId:string,name:string,x:number,y:number,width:number,height:number,fill:string,extra:Partial<DesignNode>={}){
    const n=makeNode(type,parentId,{x,y,width,height});if(type==='text')n.textAutoHeight=false;Object.assign(n,{name,...extra});n.paint.fill=fill;doc.nodes[n.id]=n;(doc.nodes[parentId]?.children||doc.pages[0].children).push(n.id);return n;
  }
  const board=add('frame','page_home','首页 · Desktop',80,80,1080,720,'#F7F6F2FF');
  const text=(name:string,content:string,x:number,y:number,w:number,h:number,size:number,color='#252438FF',weight=400,parent=board.id)=>add('text',parent,name,x,y,w,h,'#00000000',{text:{content,fontFamily:'Arial',fontSize:size,fontWeight:weight,lineHeight:size*1.45,letterSpacing:0,align:'left',color}});
  text('品牌','forma.',44,27,160,46,29,'#343044FF',700);
  text('导航','概览          我的项目          资源库',620,38,390,28,15,'#777482FF');
  add('rect',board.id,'分隔线',44,91,992,1,'#E4E2DAFF');
  text('标签','YOUR CREATIVE SPACE',48,127,450,24,12,'#817791FF',600);
  text('主标题','好设计，从这里开始。',44,164,750,68,43,'#30283EFF',700);
  text('副标题','收集灵感，构思界面，让每一个想法都有自己的形状。',48,240,800,40,17,'#8B8493FF');
  const button=add('frame',board.id,'新建项目按钮',850,173,185,54,'#7565EBFF');button.paint.radius=12;
  text('按钮文案','＋  新建项目',24,12,150,30,17,'#FFFFFFFF',600,button.id);
  text('栏目标题','最近的项目',48,323,500,32,21,'#30283EFF',600);
  text('栏目操作','查看全部  →',923,329,110,24,14,'#8B8493FF');
  const colors=['#E6E1F6FF','#E3EAE1FF','#F2E5DAFF'];
  const labels=['品牌与视觉','产品界面','灵感收集'];
  for(let i=0;i<3;i++){
    const card=add('frame',board.id,labels[i]+' · 卡片',48+i*337,379,311,256,'#FFFFFFFF');card.paint.radius=16;
    add('rect',card.id,'封面',12,12,287,153,colors[i]).paint.radius=10;
    if(i===0){add('ellipse',card.id,'主圆',74,32,115,115,'#9586CAFF');add('ellipse',card.id,'辅圆',153,64,73,73,'#C5B9E9FF');}
    if(i===1){const ui=add('frame',card.id,'缩略界面',59,38,194,111,'#FCFDFBFF');ui.paint.radius=8;add('rect',ui.id,'导航条',13,12,168,9,'#B6C4ADFF').paint.radius=3;add('rect',ui.id,'内容块',13,33,61,64,'#D8E2D1FF').paint.radius=5;for(let j=0;j<3;j++)add('rect',ui.id,'文本行',86,37+j*22,91,6,'#D8DDD4FF').paint.radius=2;}
    if(i===2){const a=add('rect',card.id,'色卡 A',68,40,82,105,'#D2A581FF');a.rotation=-12;a.paint.radius=6;const b=add('rect',card.id,'色卡 B',155,27,82,105,'#EDD1BAFF');b.rotation=10;b.paint.radius=6;}
    text('项目名称',labels[i],22,182,265,28,18,'#373140FF',600,card.id);
    text('项目说明',i===0?'8 个画板 · 品牌探索':i===1?'12 个画板 · 设计系统':'6 个画板 · 创意笔记',22,219,270,21,13,'#A19AA8FF',400,card.id);
  }
  text('页脚','MADE FOR YOUR NEXT IDEA.',48,677,800,24,11,'#ADA6B1FF');
  return doc;
}
