import test from 'node:test';
import assert from 'node:assert/strict';
import {buildRasterPDF,jpegSize,pdfFromDataURL} from '../src/pdf';

test('raster PDF embeds the JPEG and uses the design page size',()=>{
 const jpeg=Uint8Array.from([0xff,0xd8,0xff,0xd9]);
 const pdf=buildRasterPDF(jpeg,720,1280,360,640);
 const text=new TextDecoder('latin1').decode(pdf);
 assert.ok(text.startsWith('%PDF-1.4'));
 assert.match(text,/\/MediaBox \[0 0 360 640\]/);
 assert.match(text,/\/Filter \/DCTDecode/);
 assert.match(text,/\/Width 720 \/Height 1280/);
 assert.match(text,/startxref\n\d+\n%%EOF/);
 assert.equal(pdf.filter(byte=>byte===0xff).length>=2,true);
});

test('JPEG dimensions are read from the SOF marker for the image dictionary',()=>{
 const jpeg=Uint8Array.from([0xff,0xd8,0xff,0xc0,0x00,0x11,0x08,0x00,0x02,0x00,0x03,0x03,0x01,0x11,0x00,0x02,0x11,0x01,0x03,0x11,0x01,0xff,0xd9]);
 assert.deepEqual(jpegSize(jpeg),{width:3,height:2});
 const dataURL='data:image/jpeg;base64,'+Buffer.from(jpeg).toString('base64');
 const pdf=new TextDecoder('latin1').decode(pdfFromDataURL(dataURL,100,200));
 assert.match(pdf,/\/MediaBox \[0 0 100 200\]/);
 assert.match(pdf,/\/Width 3 \/Height 2/);
});

test('PDF rejects a non-JPEG payload',()=>{
 assert.throws(()=>buildRasterPDF(Uint8Array.from([1,2,3]),10,10,10,10),/JPEG/);
});

import {PDFObjects,pdfPath} from '../src/pdf-objects';
import {contours} from '../src/pdf-text';
import {pdfAppearanceReport} from '../src/vector-pdf';
import {deliveryScene} from './delivery-scene';

test('vector paths, glyph counters and byte-based cross references survive binary data',()=>{
 assert.equal(pdfPath('M 1 2 H 4 V 5 L 6 7 C 1 2 3 4 5 6 Z'),'1 2 m\n4 2 l\n4 5 l\n6 7 l\n1 2 3 4 5 6 c\nh');
 assert.throws(()=>pdfPath('M 1 NaN'));assert.throws(()=>pdfPath('M 0 0 A 1 2 3'));
 const pixels=new Uint8ClampedArray(9*9*4);
 for(let y=1;y<8;y++)for(let x=1;x<8;x++)if(x<3||y<3||x>5||y>5)pixels[(y*9+x)*4+3]=255;
 assert.equal(contours(pixels,9,9).length,2);
 const out=new PDFObjects();out.stream(new Uint8Array([0,10,0xff,0xfe]));
 const pdf=Buffer.from(out.finish(123,456,'','q Q')).toString('latin1');
 const at=Number(pdf.match(/startxref\n(\d+)/)![1]);
 assert.equal(pdf.slice(at,at+4),'xref');
 const entries=[...pdf.matchAll(/(\d{10}) 00000 n /g)];
 assert.equal(entries.length,5);
 entries.forEach((entry,i)=>assert.ok(pdf.slice(Number(entry[1])).startsWith((i+1)+' 0 obj')));
});
test('PDF lists bitmap fallback layers while leaving ordinary text and paths selectable',()=>{
 const {store,avatar,board}=deliveryScene(),d=structuredClone(store.getSnapshot());
 d.nodes[avatar.id].assetId='11111111-1111-4111-8111-111111111111';
 const notes=pdfAppearanceReport(d,{ids:[board.id]});
 assert.equal(notes.length,2);
 assert.ok(notes.some(s=>s.includes('头像')));assert.ok(notes.some(s=>s.includes('暮色')));
});
