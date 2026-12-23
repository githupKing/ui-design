/** CSV and tab-separated rows. Quoted cells may contain delimiters or line breaks. */
export function readRows(source:string){
  if(source.length>500_000)throw Error('表格过大，请分批导入');
  const text=source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').replace(/\n+$/,'');
  const header=text.split('\n',1)[0];
  const delimiter=header.includes('\t')?'\t':header.includes('，')&&!header.includes(',')?'，':',';
  const rows:string[][]=[];let row:string[]=[],cell='',quoted=false;
  for(let i=0;i<=text.length;i++){
    const ch=text[i]??'\n';
    if(quoted){
      if(ch!=='"')cell+=ch;
      else if(text[i+1]==='"'){cell+='"';i++;}
      else quoted=false;
    }else if(ch==='"'&&!cell)quoted=true;
    else if(ch===delimiter||ch==='\n'){
      row.push(cell.trim());cell='';
      if(row.length>32)throw Error('列数过多，请检查分隔符');
      if(ch==='\n'){if(row.some(Boolean))rows.push(row);row=[];}
    }else cell+=ch;
  }
  if(quoted)throw Error('表格中有未闭合的双引号');
  return rows;
}
export function exportRows(rows:string[][]){
  return '\uFEFF'+rows.map(row=>row.map(value=>{
    const safe=/^\s*[=+\-@]/.test(value)?"'"+value:value;
    return '"'+safe.replace(/"/g,'""')+'"';
  }).join(',')).join('\r\n');
}
