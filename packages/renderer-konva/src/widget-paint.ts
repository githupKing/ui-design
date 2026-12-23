import Konva from 'konva';
import {pathData,widgetVisualNodes,widgetValue,type DesignDocument,type DesignNode} from '@design/document';
export function paintWidget(group:Konva.Group,node:DesignNode,doc:DesignDocument){
 for(const n of widgetVisualNodes(node,widgetValue(doc,node))){const attrs={x:n.x,y:n.y,width:n.width,height:n.height,fill:n.paint.fill,stroke:n.paint.stroke,strokeWidth:n.paint.strokeWidth,listening:false};if(n.text)group.add(new Konva.Text({...attrs,...n.text,fill:n.text.color,text:n.text.content,lineHeight:1.4,padding:0,wrap:'word'}));else if(n.path)group.add(new Konva.Path({...attrs,data:pathData(n.path)}));else if(n.type==='ellipse')group.add(new Konva.Ellipse({...attrs,x:n.x+n.width/2,y:n.y+n.height/2,radiusX:n.width/2,radiusY:n.height/2}));else group.add(new Konva.Rect({...attrs,cornerRadius:n.paint.radius}));}
}
