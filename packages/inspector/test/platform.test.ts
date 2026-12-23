import test from 'node:test';
import assert from 'node:assert/strict';
import type {DesignDocument} from '@design/document';
import {makeNode} from '../../editor-core/src';
import {generateCode,lengthValue,validatedUnits,defaultUnits,appearanceParameters} from '../src';

function fixture(){
 const board=makeNode('frame','page',{width:375,height:812});
 const text=makeNode('text',board.id,{x:30,y:50,width:315,height:22});
 board.children=[text.id];
 Object.assign(text.text!,{content:'@正文 & <"test">\n\\u0001 \\(value)',fontSize:15,lineHeight:22,letterSpacing:1.5,fontFamily:'Studio16px',color:'#10203080'});
 const doc:DesignDocument={schemaVersion:3,pages:[{id:'page',name:'首页',children:[board.id]}],nodes:{[board.id]:board,[text.id]:text},styles:{}};
 return {board,text,doc};
}
test('web units convert geometric values, leave quoted names alone and do not affect React or Flutter',()=>{
 const {doc,text}=fixture(),units=validatedUnits({web:'rem',remRoot:15});
 const css=generateCode(doc,text.id,'CSS','positioned',units).code;
 for(const value of ['width: 21rem;','font-size: 1rem;','line-height: 1.466667rem;','font-family: "Studio16px";','left: 2rem;'])assert.ok(css.includes(value),css);
 assert.match(generateCode(doc,text.id,'Less','positioned',units).code,/^\.layer \{\n  box-sizing:/);
 assert.match(generateCode(doc,text.id,'Sass','positioned',{...units,web:'rpx',rpxScale:2}).code,/^  width: 630rpx$/m);
 for(const platform of ['React','Flutter'] as const)assert.deepEqual(generateCode(doc,text.id,platform,'positioned',units),generateCode(doc,text.id,platform,'positioned'));
});
test('mobile snippets convert text and margins, preserve alpha, and escape markup and Swift interpolation',()=>{
 const {doc,text}=fixture(),units=validatedUnits({nativeDensity:2});
 const xml=generateCode(doc,text.id,'Android','positioned',units).code;
 for(const value of ['<TextView','android:layout_gravity="top|center_horizontal"','android:layout_width="157.5dp"','android:layout_marginTop="25dp"','android:textSize="7.5sp"','android:letterSpacing="0.1"','#80102030','\\@正文 &amp; &lt;\\&quot;test\\&quot;&gt;\\n'])assert.ok(xml.includes(value),xml);
 const swift=generateCode(doc,text.id,'iOS','positioned',units).code;
 for(const value of ['CGRect(x: 15, y: 25, width: 157.5, height: 11)','alpha: 0.501961','\\\\u0001 \\\\(value)','layerView.heightAnchor.constraint(equalToConstant: 11)'])assert.ok(swift.includes(value),swift);
});
test('unit defaults survive bad storage, including nonfinite or zero scales',()=>{
 assert.deepEqual(validatedUnits({web:'em' as never,nativeDensity:0,rpxScale:-1,remRoot:Infinity}),defaultUnits);
 const {board}=fixture();board.paint.radius=6;
 const units=validatedUnits({nativeDensity:3});
 assert.equal(appearanceParameters(board,v=>lengthValue(v,'iOS',units)).find(p=>p.label==='圆角')?.value,'2pt');
 assert.equal(lengthValue(-3,'Android',units),'-1dp');
 assert.equal(lengthValue(42,'Android',units,true),'14sp');
});
