import type {DesignDocument} from '@design/document';
import {transformPoint,worldMatrix} from './geometry';
export interface CommentAnchor {pageId:string;nodeId:string;x:number;y:number;areaWidth?:number;areaHeight?:number;proofread?:boolean}
/** Layer comments follow the layer across transforms and pages; deleted layers retain their original position. */
export function commentPosition(doc:DesignDocument,anchor:CommentAnchor):CommentAnchor {
  const node=doc.nodes[anchor.nodeId];
  if(!node)return anchor;
  let parent=node.parentId;while(doc.nodes[parent])parent=doc.nodes[parent].parentId;
  return {...anchor,pageId:parent,...transformPoint(worldMatrix(doc,node.id),{x:node.width,y:0})};
}
