/*!
 * QR Code Generator for JavaScript (qrcode-generator)
 * Copyright (c) 2009 Kazuhiko Arase
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import qrcode from 'qrcode-generator';
import {normalizePath,type DesignDocument,type DesignNode,type VectorPath} from '@design/document';
import {makeNode} from './designer-commands';
import {contrast,hex} from './tool-colors';
import {readRows} from './tool-data';

export interface QRSettings {content:string;size:number;level:'L'|'M'|'Q'|'H';ink:string;paper:string}
export const defaultQR:QRSettings={content:'https://example.org',size:256,level:'M',ink:'#14213C',paper:'#FFFFFF'};
export const chartKinds={bar:'柱状图',line:'折线图',pie:'饼图',donut:'环形图'};
export type ChartKind=keyof typeof chartKinds;
export interface ChartSettings {kind:ChartKind;title:string;data:string;colors:string[];labels:boolean}
export const chartPalettes=[
  ['#3866ED','#25B8A1','#F6B451','#9474EF','#FA7974','#63B2FF','#90C34A','#EF83B8','#767D91','#EE8B49','#0C8399','#4755AC'],
  ['#0D806A','#55A67A','#B9D367','#EAB668','#765844','#A0A68A','#347050','#858A30','#B9784C','#D7513B','#DABF8C','#35464A'],
  ['#E85E47','#F89846','#F9C74F','#F28493','#6759CF','#5C79E2','#EB78B5','#CA5468','#AA8AD3','#5B8C97','#ECAD94','#AC6D44']
];
export const defaultChart:ChartSettings={kind:'bar',title:'每月访问量',data:'月份,访问量\n1 月,320\n2 月,480\n3 月,370\n4 月,610\n5 月,540\n6 月,820',colors:chartPalettes[0],labels:true};

const point=(x:number,y:number)=>({x,y,inX:0,inY:0,outX:0,outY:0});
// A native one-frame document feeds preview, export and insertion identically.
function graphic(name:string,width:number,height:number,background='#FFFFFF'){
  const page={id:'page_tools',name:'工具预览',children:[] as string[]};
  const root=makeNode('frame',page.id,{width,height});root.name=name;root.paint.fill=hex(background)+'FF';
  page.children.push(root.id);
  const doc:DesignDocument={schemaVersion:3,pages:[page],nodes:{[root.id]:root},styles:{}};
  function add(type:DesignNode['type'],label:string,x:number,y:number,w:number,h:number,fill:string){
    const n=makeNode(type,root.id,{x,y,width:w,height:h});
    n.name=label;n.paint.fill=hex(fill)+'FF';n.paint.strokeWidth=0;
    root.children.push(n.id);doc.nodes[n.id]=n;return n;
  }
  function text(name:string,content:string,x:number,y:number,w:number,fontSize:number,align:'left'|'center'|'right'='left',bold=false,color='#4E5C75'){
    const lineHeight=Math.ceil(fontSize*1.35);
    const n=add('text',name,x,y,w,lineHeight,color);
    n.textAutoName=false;n.textAutoHeight=false;n.paint.fill='#00000000';
    n.text={...n.text!,content,fontSize,fontWeight:bold?600:400,align,lineHeight,color:color+'FF'};
  }
  function path(name:string,contours:VectorPath['contours'],color:string,stroke=0){
    const shape=normalizePath({fillRule:'nonzero',contours});
    const n=add('path',name,shape.x,shape.y,shape.width,shape.height,color);
    n.path=shape.path;
    if(stroke){n.paint.fill='#00000000';n.paint.strokeWidth=stroke;n.paint.stroke=hex(color)+'FF';}
  }
  return {doc,add,text,path};
}

export function graphicCapacity(doc:DesignDocument,scene:DesignDocument){
  const existing=Object.values(doc.nodes),incoming=Object.values(scene.nodes);
  if(existing.length+incoming.length>10000)return '插入后将超过 10000 个图层，请先减少图层数量';
  const anchors=(nodes:DesignNode[])=>nodes.reduce((sum,n)=>sum+(n.path?.contours.reduce((count,c)=>count+c.anchors.length,0)||0),0);
  if(anchors(existing)+anchors(incoming)>20000)return '插入后将超过 20000 个矢量锚点，请改为插入图片或减少路径';
  return '';
}

export function qrGraphic(options:QRSettings){
  const {content,size,level,ink,paper}=options;
  if(!content.trim())throw Error('请输入链接或文字');
  if(!Number.isInteger(size)||size<64||size>2048)throw Error('边长应为 64 至 2048 的整数');
  const bytes=new TextEncoder().encode(content);
  if(bytes.length>512)throw Error('内容超过 512 字节，请缩短文字或链接');
  if(contrast(ink,paper)<3)throw Error('前景和背景太接近，请增大颜色对比度');
  const qr=qrcode(0,level);
  qr.addData(String.fromCharCode(...bytes),'Byte');qr.make();
  const cells=qr.getModuleCount(),step=Math.floor(size/(cells+8));
  if(!step)throw Error('内容较长，请增大二维码尺寸');
  const start=Math.floor((size-step*cells)/2),g=graphic('二维码',size,size,paper);
  const contours:VectorPath['contours']=[];
  // Merge identical runs on adjacent rows to save vector anchors.
  let above=new Map<number,VectorPath['contours'][number]>();
  for(let row=0;row<cells;row++){
    const line=new Map<number,VectorPath['contours'][number]>();
    for(let col=0;col<cells;){
      if(!qr.isDark(row,col)){col++;continue;}
      const x=start+step*col,y=start+step*row;
      do{col++;}while(col<cells&&qr.isDark(row,col));
      const right=start+step*col;
      let rect=above.get(x);
      if(rect&&rect.anchors[1].x===right){
        rect.anchors[2].y=y+step;rect.anchors[3].y=y+step;
      }else{
        rect={closed:true,anchors:[point(x,y),point(right,y),point(right,y+step),point(x,y+step)]};
        contours.push(rect);
      }
      line.set(x,rect);
    }
    above=line;
  }
  // Pack contiguous modules; a path has a 256 contour limit in the editor.
  for(let i=0;i<contours.length;i+=224)g.path('码点 '+(i/224+1),contours.slice(i,i+224),ink);
  return g.doc;
}

export function chartData(data:string){
  const rows=readRows(data);
  if(rows.length&&rows[0].length===2&&/^(数值|值|数量|访问量|金额|销量|比例|占比|value|count|amount|total)$/i.test(rows[0][1]))rows.shift();
  if(rows.length<2||rows.length>12)throw Error('请输入 2 至 12 行数据，每行一组「名称,数值」');
  return rows.map((row,i)=>{
    const [name,raw]=row;
    if(row.length!==2||!name||Array.from(name).length>24||/[\x00-\x1f]/.test(name))throw Error('第 '+(i+1)+' 组需要一个 1 至 24 字的名称和一个数值');
    if(!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(raw)||Math.abs(Number(raw))>1e9)throw Error('第 '+(i+1)+' 组数值无效，请使用不超过十亿的数字');
    return {name,value:Number(raw)};
  });
}
const short=(v:string,n:number)=>Array.from(v).length>n?Array.from(v).slice(0,n-1).join('')+'…':v;
const format=(v:number)=>String(Number(v.toPrecision(5)));
export function chartGraphic(options:ChartSettings){
  const {kind,colors,labels}=options,items=chartData(options.data);
  const title=options.title.trim()||chartKinds[kind],radial=kind==='pie'||kind==='donut';
  const width=radial?660:Math.max(600,items.length*84+110),height=radial?Math.max(350,items.length*29+90):360;
  const {doc,add,path,text}=graphic(short(title,80),width,height);
  text('图表标题',short(title,26),26,20,width-52,19,'left',true,'#1B2740');
  if(radial){
    const total=items.reduce((acc,item)=>acc+item.value,0);
    if(total<=0||items.some(item=>item.value<0))throw Error('饼图和环形图需要非负数，且总和必须大于零');
    let angle=270;
    const cy=(height+40)/2;
    items.forEach(({name,value},i)=>{
      const color=colors[i%colors.length],sweep=360*(value/total);
      if(value>0){
        const n=add('ellipse',name+' · '+value,40,cy-120,240,240,color);
        n.ellipseArc={start:angle%360,sweep,innerRatio:kind==='donut'?.64:0,mode:'sector'};
        angle+=sweep;
      }
      const y=cy-14*items.length+i*28;
      add('rect','图例色块 '+name,322,y+3,10,10,color).paint.radius=3;
      text('图例 '+name,short(name,10),344,y,141,12);
      text('数值 '+name,labels?format(value)+'   '+Number((value/total*100).toFixed(1))+'%':format(value),480,y,148,12,'right',true);
    });
    if(kind==='donut'&&labels){
      text('合计标签','合计',105,cy-25,110,13,'center');
      text('合计数值',format(total),86,cy-4,148,20,'center',true);
    }
    return doc;
  }
  const values=items.map(i=>i.value);
  const min=Math.min(0,...values),max=Math.max(0,...values)||(min===0?1:0);
  const left=80,top=83,bottom=298,span=width-left-26,cell=span/items.length;
  const y=(value:number)=>Math.round(bottom-(value-min)/(max-min)*(bottom-top));
  for(let i=0;i<=4;i++){
    const value=min+(max-min)*i/4,gy=y(value);
    add('rect','网格线 '+i,left,gy,span,1,'#E7EAF2');
    text('坐标 '+i,format(value),4,gy-8,left-14,11,'right');
  }
  if(min<0&&max>0)add('rect','零基线',left,y(0),span,1,'#A8B4C7');
  const points=items.map(({value},i)=>point(Math.round(left+cell*(i+.5)),y(value)));
  if(kind==='line')path('趋势线',[{closed:false,anchors:points}],colors[0],3);
  items.forEach(({name,value},i)=>{
    const {x,y:py}=points[i],w=Math.min(52,Math.floor(cell*.57));
    if(kind==='bar'){
      if(value!==0)add('rect',name+' · '+value,x-Math.floor(w/2),Math.min(py,y(0)),w,Math.max(1,Math.abs(py-y(0))),colors[i%colors.length]).paint.radius=3;
    }else add('ellipse','数据点 '+name,x-5,py-5,10,10,colors[0]);
    text('分类 '+name,short(name,Math.floor((cell-6)/13)),x-cell/2,327,cell,12,'center');
    if(labels)text('数值 '+name,format(value),x-cell/2,value<0?py+5:py-24,cell,12,'center',true,'#27344B');
  });
  return doc;
}

export function swatchGraphic(colors:string[]){
  const {doc,add,text}=graphic('配色方案',colors.length*102+32,156);
  colors.forEach((v,i)=>{
    const color=hex(v),x=20+i*102;
    add('rect','色块 '+color,x,20,94,86,color).paint.radius=8;
    text('色值 '+color,color,x,116,94,13,'center',true);
  });
  return doc;
}
