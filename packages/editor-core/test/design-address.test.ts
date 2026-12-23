import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSampleDocument} from '@design/document';
import {designAddress,readDesignFocus} from '../src/design-address';

test('layer links round trip page and selection without losing unrelated settings',()=>{
 const doc=createSampleDocument(),page=doc.pages[0],selection=Object.keys(doc.nodes).slice(0,2);
 const href='https://example.org/editor/demo?mode=edit&page=old&node=old&node=other&lang=zh#outline';
 const next=new URL(designAddress(href,{pageId:page.id,selection},'dev')!,href);
 assert.equal(next.hash,'#outline');
 assert.equal(next.searchParams.get('lang'),'zh');
 assert.equal(next.searchParams.get('mode'),'dev');
 assert.deepEqual(readDesignFocus(doc,next.search),{pageId:page.id,selection});
 assert.equal(designAddress(href,{pageId:page.id,selection:[]})?.includes('node='),false);
 assert.equal(designAddress('https://example.org/editor/demo?compare&node=old',{pageId:page.id,selection}),undefined);
 assert.equal(designAddress('https://example.org/view/demo?node=old',{pageId:'p',selection:[]}),'/view/demo?page=p');
 assert.deepEqual(readDesignFocus(doc,'?page=missing&node=deleted').selection,[]);
});
test('large selections produce a bounded URL pointing at the active layer',()=>{
 const ids=Array.from({length:9680},(_,i)=>'text_'+i);
 assert.equal(designAddress('https://example.org/editor/demo',{pageId:'page',selection:ids},'dev'),'/editor/demo?mode=dev&page=page&node=text_9679');
});
