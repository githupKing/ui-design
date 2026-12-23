import test from 'node:test';
import assert from 'node:assert/strict';
import {clipboardImageSources,clipboardImageFile,rasterImageType,isClipboardImage,clipboardImageLimit} from '../src/clipboard-images';
import {DocumentStore,DesignerCommands,makeNode} from '../src';

test('clipboard images accept image data and HTML image references without executing markup',()=>{
 const data='data:image/png;base64,iVBORw0KGgo=';
 assert.deepEqual(clipboardImageSources(data),[data]);
 assert.deepEqual(clipboardImageSources('','<img src="'+data+'"><img src="'+data+'">'),[data]);
 assert.deepEqual(clipboardImageSources('','<img src="https://example.test/image?id=1&amp;size=2"><img src=\'https://example.test/b.jpg\'>'),['https://example.test/image?id=1&size=2','https://example.test/b.jpg']);
 assert.deepEqual(clipboardImageSources('https://example.test/photo.webp?size=1'),['https://example.test/photo.webp?size=1']);
 assert.deepEqual(clipboardImageSources('','', '# copied image\nhttps://example.test/a.png'),['https://example.test/a.png']);
 for(const source of ['javascript:alert(1)','file:///etc/passwd','data:text/html;base64,AA==','https://user:pass@example.test/a.png','/relative.png'])assert.deepEqual(clipboardImageSources('',`<img src="${source}">`),[]);
 assert.deepEqual(clipboardImageSources('https://example.test/ordinary-link'),[]);
 assert.throws(()=>clipboardImageSources('',Array.from({length:21},(_,i)=>`<img src="https://example.test/${i}.png">`).join('')),/20/);
});

test('clipboard file detection handles missing MIME and real raster signatures',()=>{
 assert.ok(isClipboardImage({name:'screenshot.PNG',type:''}));assert.ok(isClipboardImage({name:'image',type:'image/png'}));assert.equal(isClipboardImage({name:'notes.txt',type:'text/plain'}),false);
 for(const [bytes,type] of [[new Uint8Array([137,80,78,71]),'image/png'],[new Uint8Array([255,216,255]),'image/jpeg'],[new TextEncoder().encode('RIFF1234WEBP'),'image/webp'],[new TextEncoder().encode('GIF89a'),'image/gif'],[new TextEncoder().encode('BM'),'image/bmp'],[new TextEncoder().encode('0000ftypavif'),'image/avif']] as const)assert.equal(rasterImageType(bytes),type);
 assert.equal(rasterImageType(new TextEncoder().encode('<html>not an image</html>')),undefined);
});

test('image reference reads are bounded and do not send credentials or referrers',async()=>{
 let options:RequestInit|undefined;
 const file=await clipboardImageFile('https://example.test/screenshot.png',async(_source,init)=>{options=init;return new Response(new Uint8Array([137,80,78,71]),{headers:{'content-type':'image/png'}});});
 assert.equal(file.name,'screenshot.png');assert.equal(file.type,'image/png');assert.equal(file.size,4);assert.equal(options?.credentials,'omit');assert.equal(options?.referrerPolicy,'no-referrer');
 await assert.rejects(clipboardImageFile('file:///etc/passwd'),/不受支持/);
 await assert.rejects(clipboardImageFile('https://example.test/a.png',async()=>{throw new TypeError('CORS');}),/复制图片/);
 await assert.rejects(clipboardImageFile('https://example.test/a.png',async()=>new Response('x',{headers:{'content-length':String(clipboardImageLimit+1)}})),/5 MB/);
 await assert.rejects(clipboardImageFile('https://example.test/a.png',async()=>new Response(new Uint8Array(clipboardImageLimit+1))),/5 MB/);
});

test('multiple pasted images form one undo entry and cannot partially enter a locked target',()=>{
 const store=new DocumentStore({schemaVersion:3,pages:[{id:'page',name:'Page',children:[]}],nodes:{},styles:{}}),commands=new DesignerCommands(store);
 const board=makeNode('frame','page',{width:300,height:400});commands.add(board);
 const images=[0,1].map(i=>{const n=makeNode('image',board.id,{x:20+i*24,y:20+i*24,width:120,height:80});n.assetId=crypto.randomUUID();n.imageFit='cover';return n;});
 const before=store.getSnapshot();commands.addMany(images);assert.equal(store.getSnapshot().nodes[board.id].children.length,2);
 store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();assert.equal(store.getSnapshot().nodes[board.id].children.length,2);
 commands.lock([board.id]);const locked=store.getSnapshot();assert.throws(()=>commands.addMany([makeNode('rect','page'),makeNode('rect',board.id)]),/锁定/);assert.deepEqual(store.getSnapshot(),locked);
});
