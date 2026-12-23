import type {ConnectorPort,DesignDocument,DesignNode} from './types';

/** Only an explicit web URL is actionable, including for imported and shared files. */
export function validTextLink(value:unknown):value is string{
 if(typeof value!=='string'||value.length>2048||!/^https?:\/\/[^/?#\\]+/.test(value)||/[\s\\\u0000-\u001f\u007f-\u009f]|%(?![a-f\d]{2})/iu.test(value)||value.split('/')[2].split(/[?#]/)[0].includes('%'))return false;
 try{
  const u=new URL(value);
  return !!u.hostname&&!u.username&&!u.password&&!value.split('/')[2].split(/[?#]/)[0].includes('@');
 }catch{return false;}
}
export function pageOfConnectorNode(doc:DesignDocument,id:string){
 let depth=0;
 while(doc.nodes[id]&&depth++<=32)id=doc.nodes[id].parentId;
 return id;
}
export function validPort(doc:DesignDocument,n:DesignNode,port:ConnectorPort){
 const target=doc.nodes[port.nodeId];
 if(!target||target.connector||target===n||target.type==='line')return false;
 let id=n.parentId;
 for(let i=0;doc.nodes[id]&&i<=32;i++){
  if(target.id===id)return false;
  id=doc.nodes[id].parentId;
 }
 return id===pageOfConnectorNode(doc,port.nodeId);
}
export function cleanConnectorPorts(doc:DesignDocument){
 for(const n of Object.values(doc.nodes))if(n.connector){
  for(const key of ['start','end'] as const){
   const port=n.connector[key];
   if(port&&!validPort(doc,n,port))delete n.connector[key];
  }
 }
}
export function connectorIssues(doc:DesignDocument,n:DesignNode){
 const c=n.connector;
 if(!c)return [];
 if(n.type!=='path'||n.shape||n.boolean||!n.path||n.path.contours.length!==1||n.path.contours[0].closed||n.path.regions?.length)return ['Invalid connector path: '+n.id];
 if(c.start&&!validPort(doc,n,c.start)||c.end&&!validPort(doc,n,c.end)||c.start&&c.start.nodeId===c.end?.nodeId)return ['Invalid connector port: '+n.id];
 return [];
}
