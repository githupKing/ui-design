/** Decimal arithmetic only. No code evaluation, identifiers or partial matches. */
export function numericExpression(input:string):number|undefined {
  if(!input.trim()||input.length>128)return;
  const source=input.replaceAll('×','*').replaceAll('÷','/').replaceAll('−','-');
  let i=0;
  const peek=()=>{while(/\s/.test(source[i]||''))i++;return source[i];};
  function factor():number {
    const token=peek();
    if(token==='-'||token==='+'){i++;return (token==='-'?-1:1)*factor();}
    if(token==='('){
      i++;
      const value=expression();
      if(peek()!==')')return NaN;
      i++;return value;
    }
    const literal=/^(?:\d+(?:\.\d*)?|\.\d+)/.exec(source.slice(i));
    if(!literal)return NaN;
    i+=literal[0].length;
    return Number(literal[0]);
  }
  function term(){
    let value=factor();
    while(peek()==='*'||peek()==='/'){
      const op=source[i++],right=factor();
      if(op==='/'&&right===0)return NaN;
      value=op==='*'?value*right:value/right;
    }
    return value;
  }
  function expression():number {
    let value=term();
    while(peek()==='+'||peek()==='-'){
      const op=source[i++];
      const right=term();
      value=op==='+'?value+right:value-right;
    }
    return value;
  }
  const result=expression();
  if(peek()===undefined&&Number.isFinite(result))return Number(result.toPrecision(15));
}
