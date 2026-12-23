/** Mutates a disposable RGBA buffer. Fully transparent pixels form a boundary. */
export function removeBackground(pixels:Uint8ClampedArray,width:number,height:number,x:number,y:number,tolerance:number,connected=true,extra:{x:number;y:number}[]=[]){
  const size=width*height;
  if(![width,height].every(Number.isInteger)||size>12_000_000||pixels.length!==size*4||extra.length>7||
     !Number.isFinite(tolerance)||tolerance<0||tolerance>255)throw Error('图片尺寸、取色点或容差无效');
  const seeds=[{x,y},...extra].map(p=>{
    if(!Number.isInteger(p.x)||!Number.isInteger(p.y)||p.x<0||p.x>=width||p.y<0||p.y>=height)throw Error('取色点超出图片范围');
    const index=p.y*width+p.x;
    if(!pixels[index*4+3])throw Error('这里已经透明，请在原图上选择有颜色的背景');
    return index;
  });
  const colors=seeds.map(index=>[pixels[index*4],pixels[index*4+1],pixels[index*4+2]]);
  const limit=3*tolerance*tolerance;
  function clear(index:number){
    const p=index*4;
    if(!pixels[p+3])return false;
    for(let k=0;k<colors.length;k++){
      const c=colors[k],dr=pixels[p]-c[0],dg=pixels[p+1]-c[1],db=pixels[p+2]-c[2];
      if(dr*dr+dg*dg+db*db<=limit){pixels[p+3]=0;return true;}
    }
    return false;
  }
  let count=0;
  if(connected){
    const queue=new Int32Array(size);
    for(const start of seeds)if(clear(start))queue[count++]=start;
    for(let cursor=0;cursor<count;cursor++){
      const p=queue[cursor],col=p%width;
      if(col>0&&clear(p-1))queue[count++]=p-1;
      if(col+1<width&&clear(p+1))queue[count++]=p+1;
      if(p>=width&&clear(p-width))queue[count++]=p-width;
      if(p<size-width&&clear(p+width))queue[count++]=p+width;
    }
  }else for(let p=0;p<size;p++)if(clear(p))count++;
  return {count,rgb:colors.at(-1)!};
}
