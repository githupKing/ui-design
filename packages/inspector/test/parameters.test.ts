import test from 'node:test';
import assert from 'node:assert/strict';
import {createSampleDocument} from '@design/document';
import {inspectNode,toCSS,effectiveOpacity,measureBetween} from '../src/index';
const cases:[string,(doc:ReturnType<typeof createSampleDocument>)=>void][]=[
 ['width',d=>{d.nodes.rect_button.width=231.5;assert.equal(inspectNode(d,'rect_button').geometry.width,231.5);}],
 ['height',d=>{d.nodes.rect_button.height=48.25;assert.equal(inspectNode(d,'rect_button').geometry.height,48.25);}],
 ['parent x',d=>{d.nodes.rect_button.x=-12;assert.equal(inspectNode(d,'rect_button').geometry.x,-12);}],
 ['parent y',d=>{d.nodes.rect_button.y=127.5;assert.equal(inspectNode(d,'rect_button').geometry.y,127.5);}],
 ['rotation',d=>{d.nodes.rect_button.rotation=37;assert.match(toCSS(d,'rect_button'),/rotate\(37deg\)/);}],
 ['opacity',d=>{d.nodes.rect_button.opacity=.35;assert.match(toCSS(d,'rect_button'),/opacity: 0.35;/);}],
 ['nested opacity',d=>{const n=d.nodes.rect_button;n.opacity=.5;d.nodes[n.parentId].opacity=.4;assert.equal(effectiveOpacity(d,n.id),.2);}],
 ['fill style',d=>{d.styles.fillTest={name:'Shared',kind:'color',value:'#12345678'};d.nodes.rect_button.colorStyleId='fillTest';assert.equal(inspectNode(d,'rect_button').paint.fill,'#12345678');}],
 ['stroke',d=>{d.nodes.rect_button.paint.stroke='#C0FFEEDD';d.nodes.rect_button.paint.strokeWidth=2.5;assert.match(toCSS(d,'rect_button'),/border: 2.5px solid #C0FFEEDD;/);}],
 ['radius',d=>{d.nodes.rect_button.paint.radius=12;assert.match(toCSS(d,'rect_button'),/border-radius: 12px;/);}],
 ['ellipse',d=>{d.nodes.rect_button.type='ellipse';assert.match(toCSS(d,'rect_button'),/border-radius: 50%/);}],
 ['font family',d=>{const n=Object.values(d.nodes).find(n=>n.type==='text')!;delete n.textStyleId;n.text!.fontFamily='Noto Sans SC';assert.match(toCSS(d,n.id),/font-family: "Noto Sans SC", "Noto Sans CJK SC", .*"Microsoft YaHei".*sans-serif;/);}],
 ['font size',d=>{const n=Object.values(d.nodes).find(n=>n.type==='text')!;delete n.textStyleId;n.text!.fontSize=22.5;assert.match(toCSS(d,n.id),/font-size: 22.5px;/);}],
 ['font weight',d=>{const n=Object.values(d.nodes).find(n=>n.type==='text')!;delete n.textStyleId;n.text!.fontWeight=600;assert.match(toCSS(d,n.id),/font-weight: 600;/);}],
 ['line height',d=>{const n=Object.values(d.nodes).find(n=>n.type==='text')!;delete n.textStyleId;n.text!.lineHeight=31;assert.match(toCSS(d,n.id),/line-height: 31px;/);}],
 ['letter spacing',d=>{const n=Object.values(d.nodes).find(n=>n.type==='text')!;delete n.textStyleId;n.text!.letterSpacing=1.25;assert.match(toCSS(d,n.id),/letter-spacing: 1.25px;/);}],
 ['text alignment',d=>{const n=Object.values(d.nodes).find(n=>n.type==='text')!;delete n.textStyleId;n.text!.align='right';assert.match(toCSS(d,n.id),/text-align: right;/);}],
 ['layout padding and alignment',d=>{const n=Object.values(d.nodes).find(n=>n.type==='frame')!;n.layout={mode:'vertical',gap:9,padding:[1,2,3,4],align:'end',widthMode:'fixed',heightMode:'hug'};const css=toCSS(d,n.id);assert.match(css,/flex-direction: column;/);assert.match(css,/align-items: flex-end;/);assert.match(css,/padding: 1px 2px 3px 4px;/);}],
 ['unrotated spacing',d=>{const a=d.nodes.rect_button,b=structuredClone(a);b.id='comparison';a.rotation=0;a.x=20;a.y=40;a.width=100;a.height=50;b.x=150;b.y=110;b.width=80;b.height=30;d.nodes[b.id]=b;const m=measureBetween(d,a.id,b.id)!;assert.equal(m.horizontalGap,30);assert.equal(m.verticalGap,20);assert.equal(m.approximate,false);}],
 ['rotated parent measurement',d=>{const a=d.nodes.rect_button,b=structuredClone(a);b.id='comparison';b.x+=a.width+20;d.nodes[b.id]=b;d.nodes[a.parentId].rotation=30;assert.equal(measureBetween(d,a.id,b.id)!.approximate,true);assert.equal(inspectNode(d,a.id).geometry.width,a.width);}]
];
for(const [name,verify]of cases)test('parameter sample: '+name,()=>verify(createSampleDocument()));

test('effective paint parameters expose side widths and effects rather than stale legacy paint',async()=>{const {appearanceParameters,displayNumber}=await import('../src/appearance');const {makeNode}=await import('../../editor-core/src');const n=makeNode('rect','p');n.paint.stroke='#000000FF';n.paint.strokeWidth=0;n.paint.strokes=[{width:0,color:'#112233FF',visible:true,sides:[2,4,6,0],align:'inside'}];n.paint.effects=[{type:'innerShadow',x:2,y:3,blur:4,color:'#00000080',visible:true},{type:'backgroundBlur',blur:8,visible:true}];const rows=appearanceParameters(n);assert.deepEqual(rows.find(r=>r.label==='描边'),{label:'描边',value:'#112233FF'});assert.equal(rows.find(r=>r.label==='描边上 / 右 / 下 / 左')?.value,'2px 4px 6px 0px');assert.equal(rows.find(r=>r.label==='描边位置')?.value,'内部');assert.ok(rows.some(r=>r.label==='背景模糊 2'&&r.value==='模糊 8px'));assert.equal(displayNumber(120.00000000000003),'120');});
