import {importSVG} from '../../../packages/editor-core/src/import/svg';
self.onmessage=({data})=>{try{const result=importSVG(data.text,data.title);self.postMessage({result});}catch(error){self.postMessage({error:error instanceof Error?error.message:'导入失败'});}};
