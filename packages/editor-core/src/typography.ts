import {normalizeTextRuns,resolveNode,type DesignDocument,type DesignNode,type TextRun,type TextStyle} from '@design/document';

export const automaticLineHeight=(size:number)=>Math.max(1,Math.round(size*1.44));
const keys=['fontFamily','fontWeight','fontSize','lineHeight','letterSpacing'] as const;
export type Typography=Pick<TextStyle,typeof keys[number]>;
type Text=NonNullable<DesignNode['text']>;
const rangeKeys=[...keys,'color','italic','decoration'] as const;

// Include the base only where it is visible, including gaps between runs.
export function commonTextStyle(text:Text,start=0,end=text.content.length):TextRun['style']{
  let result:TextRun['style']|undefined;
  const add=(style:TextRun['style'])=>{
    if(!result){
      result={};
      for(const key of rangeKeys)if(style[key]!==undefined)Object.assign(result,{[key]:style[key]});
    }else for(const key of rangeKeys)if(result[key]!==style[key])delete result[key];
  };
  let cursor=start;
  for(const run of text.runs||[]){
    if(run.end<=start)continue;
    if(run.start>=end)break;
    if(cursor<run.start)add(text);
    add({...text,...run.style});
    cursor=run.end;
  }
  if(!result||cursor<end)add(text);
  return result!;
}

export function selectionTypography(doc:DesignDocument,ids:string[]):Partial<Typography>{
  const result:Partial<Typography>={};
  ids.forEach((id,i)=>{
    const common=commonTextStyle(resolveNode(doc,id).text!);
    for(const key of keys){
      if(i===0&&common[key]!==undefined)Object.assign(result,{[key]:common[key]});
      else if(common[key]!==result[key])delete result[key];
    }
  });
  return result;
}

// Unify only the changed attributes. Preserve unrelated overrides and their ranges.
export function textStyleChange(source:Text,update:TextRun['style'],baseOnly=false){
  const text={...source,...update};
  if(source.runs&&!baseOnly){
    const runs=source.runs.flatMap(run=>{
      const style={...run.style};
      for(const key of rangeKeys)if(update[key]!==undefined)delete style[key];
      return Object.keys(style).length?[{...run,style}]:[];
    });
    if(runs.length)text.runs=normalizeTextRuns(runs,text.content.length);
    else delete text.runs;
  }
  return update.lineHeight===undefined?{text}:{text,textAutoLineHeight:false};
}

export function typographyChanges(doc:DesignDocument,ids:string[],update:Partial<Typography>){
  return ids.filter(id=>{
    const node=doc.nodes[id];
    // Batch edits must not silently detach a published style or a bound field.
    return !node.textStyleId&&!keys.some(key=>key!=='fontWeight'&&update[key]!==undefined&&node.variableBindings?.[key]);
  }).map(id=>{
    const source=doc.nodes[id].text;
    if(!source)throw new Error('请选择文字图层');
    return {id,changes:textStyleChange(source,update)};
  });
}
