import {booleanPath,outlineStrokes} from '../../../packages/editor-core/src/boolean';
self.onmessage=({data})=>{
 try{self.postMessage(data.kind==='outline'?{outlines:outlineStrokes(data.node)}:{path:booleanPath(data.document,data.ids,data.operation)});}
 catch(error){self.postMessage({error:error instanceof Error?error.message:'矢量运算失败'});}
};
