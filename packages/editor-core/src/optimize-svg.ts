import {DOMParser,XMLSerializer,type Element as XMLElement} from '@xmldom/xmldom';

const svgNS='http://www.w3.org/2000/svg';
const shapeNumbers=/^(x[12]?|y[12]?|cx|cy|r[xy]?|width|height|stroke-width|stroke-dashoffset|opacity|fill-opacity|stroke-opacity|font-size|offset|pathLength|dx|dy|fx|fy|fr)$/;
const numeric=/^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)(px|%)?$/i;
const numberTokens=/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/ig;
function compactNumber(v:string,precision?:number){
  const n=Number(v);
  if(!Number.isFinite(n))return v;
  const rounded=precision===undefined?n:Number(n.toFixed(precision));
  return (rounded===0&&n!==0?n:rounded).toString().replace(/^(-?)0\./,'$1.');
}
function compactAttribute(name:string,value:string,precision?:number){
  if(/^(fill|stroke|color|stop-color|flood-color)$/.test(name))return value.replace(/^#([a-f0-9])\1([a-f0-9])\2([a-f0-9])\3$/i,'#$1$2$3');
  if(shapeNumbers.test(name))return value.replace(numeric,(_,n,unit)=>compactNumber(n,precision)+(unit||''));
  // Preserve packed SVG arc flags, viewBox and transform matrices exactly.
  if(name==='points'||(name==='d'&&!/[aA]/.test(value))){
    const result=value.replace(numberTokens,(v,offset)=> {
      const n=compactNumber(v,precision);
      return offset&&/[.\d]/.test(value[offset-1])&&!n.startsWith('-')?' '+n:n;
    }).trim().replace(/[\s,]+/g,' ').replace(/ *([MmLlHhVvCcSsQqTtZz]) */g,'$1').replace(/ -/g,'-');
    if(result.length<=value.length)return result;
  }
  return value;
}
function validateAttribute(name:string,value:string){
  const v=value.trim();
  if(/^on/i.test(name)||name==='base'||name==='src'||name==='action')throw Error('请移除 SVG 中的事件和外部资源');
  if(name==='href'){
    if(!/^#[^\s]+$/.test(v)&&!/^data:image\/(?:png|jpeg|webp);base64,[a-z\d+/=\s]+$/i.test(v))throw Error('请先将外链图片嵌入 SVG');
    return;
  }
  if(/url\s*\(/i.test(v.replace(/url\(\s*['"]?#[\w.:-]+['"]?\s*\)/gi,''))||/javascript\s*:|@import|expression\s*\(/i.test(v)||
    (['style','fill','stroke','clip-path','filter','mask','cursor'].includes(name)&&/\\|\/\*/.test(v)))throw Error('仅支持无外部引用的静态 SVG');
}

/** Only render the validated, serialized root in an image, never as page HTML. */
export function optimizeSVG(source:string,precision?:number){
  if(!source.trim()||source.length>2_000_000||new TextEncoder().encode(source).length>2_000_000)throw Error('请使用不超过 2 MB 的 SVG');
  if(/<!DOCTYPE|<!ENTITY/i.test(source))throw Error('SVG 不能包含 DTD 或实体定义');
  if(precision!==undefined&&(!Number.isInteger(precision)||precision<1||precision>6))throw Error('小数位数应为 1 至 6');
  const xml=new DOMParser({onError:()=>{throw Error('SVG 格式错误，请检查源文件');}}).parseFromString(source,'image/svg+xml');
  const root=xml.documentElement;
  if(!root||root.tagName!=='svg'||(root.namespaceURI&&root.namespaceURI!==svgNS))throw Error('请选择有效的 SVG 文件');
  if(!root.hasAttribute('xmlns'))root.setAttribute('xmlns',svgNS);
  let count=0;
  function walk(node:XMLElement,depth:number,keepText:boolean){
    if(++count>10000||depth>64)throw Error('SVG 图层过多或嵌套过深');
    const tag=(node.localName||node.tagName).toLowerCase();
    if(node.namespaceURI&&node.namespaceURI!==svgNS||/^(script|style|foreignobject|iframe|object|embed|link|audio|video|set|discard|animate.*|handler)$/.test(tag))
      throw Error('仅支持静态 SVG，请移除脚本、动画或样式表，使用行内样式');
    for(let i=0;i<node.attributes.length;i++){
      const attr=node.attributes[i];
      validateAttribute(attr.localName||attr.name,attr.value);
      const result=compactAttribute(attr.name,attr.value,precision);
      if(result!==attr.value)node.setAttribute(attr.name,result);
    }
    const preserve=keepText||/^(text|tspan|textpath|title|desc)$/.test(tag)||node.getAttribute('xml:space')==='preserve';
    for(let child=node.firstChild;child;){
      const next=child.nextSibling;
      if(child.nodeType===8||child.nodeType===7||(!preserve&&child.nodeType===3&&!child.nodeValue?.trim())||
         (child.nodeType===1&&(child as XMLElement).localName==='metadata'))node.removeChild(child);
      else if(child.nodeType===1)walk(child as XMLElement,depth+1,preserve);
      child=next;
    }
  }
  walk(root,0,false);
  return new XMLSerializer().serializeToString(root);
}
