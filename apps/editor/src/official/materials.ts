// Authored, self-contained vector scenes. Only these static templates are rasterized here.
const palettes=[
  ['#4580db','#ffe0ba','#fff3c5','#8ba3c9','#466494','#213663','#ff8c51'],
  ['#ff9b76','#fce5ce','#ffefb2','#e69885','#955571','#472f55','#f06453'],
  ['#2fafa5','#f7fed5','#fffec9','#7abdae','#24877d','#094d54','#fcbc53'],
  ['#242457','#af96ed','#fff5cf','#826ebe','#49438e','#232053','#ffae9f']
];
const scenes=[
  {group:'风景',names:['远山晨雾','日落山谷','松间小径','月下群峰']},
  {group:'风景',names:['蓝色海岸','橘子海','薄荷浅滩','紫夜帆影']},
  {group:'风景',names:['晴空都市','傍晚街区','港口小城','城市之光']},
  {group:'头像',names:['蓝莓','蜜桃','青柠','葡萄']},
  {group:'封面',names:['天际轨道','暖阳轨道','绿野轨道','星际轨道']},
  {group:'封面',names:['晨光拱门','橙色拱门','森系拱门','暮色拱门']}
];
export const materials=scenes.flatMap((scene,kind)=>scene.names.map((name,variant)=>{
  const [sky,light,sun,far,near,ink,accent]=palettes[variant],avatar=kind===3;
  const width=avatar?512:1200,height=avatar?512:800;
  const circle=(x:number,y:number,r:number,color:string)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+color+'"/>';
  const path=(fill:string,d:string)=>'<path fill="'+fill+'" d="'+d+'"/>';
  const repeat=(n:number,draw:(i:number)=>string)=>Array.from({length:n},(_,i)=>draw(i)).join('');
  const water='<rect y="230" width="600" height="170" fill="'+near+'"/>';
  let body='';
  if(kind<=2){
    body=circle(420-variant*46,126+variant*14,58,sun);
    if(variant===3)body+=repeat(32,i=>circle(15+i*73%580,20+i*43%134,i%3*.45+.6,light));
    else body+='<g fill="none" stroke="'+ink+'" stroke-linecap="round" stroke-width="2">'+repeat(3,i=>'<path d="M'+(76+i*26)+' '+[122,95,107][i]+'q7-4 11 3q3-7 11-6"/>')+'</g>';
  }
  if(kind===0){
    body+=path(far,'M0 210 110 140 158 185 224 108 370 245 476 150 600 218V400H0Z')+
      path(light,'M184 155 224 108 278 159 232 138 213 146 205 137Z')+
      path(near,'M0 154Q185 208 273 264T600 182V400H0Z')+
      path(sun,'M345 276Q181 300 278 331T250 400H407Q245 342 314 314T345 276Z')+
      path(ink,'M0 230Q213 266 258 400H0ZM600 243Q468 244 369 400H600Z')+
      repeat(18,i=>'<g transform="translate('+(i<9?i*22:406+i%9*24)+' '+(i<9?254+i*10:336-i%9*10)+') scale('+(1.1-i*7%8/10)+')">'+path(ink,'M0 0v-12h-23l16-27h-11L0-88l20 49H9l15 27H5V0Z')+'</g>');
  }else if(kind===1){
    body+=water+path(far,'M0 230Q65 129 238 230H0ZM390 230Q498 202 600 110V231Z')+
      path(ink,'M0 190Q141 234 166 253H0ZM600 400H0V290Q177 356 229 364T600 335Z')+
      repeat(12,i=>'<rect x="'+(330+i*29%90)+'" y="'+(240+8*i)+'" width="'+(90-i*5)+'" height="3" rx="2" fill="'+light+'" opacity=".6"/>')+
      path(sun,'M290 158V281H209Z')+path(accent,'M298 191 346 281H298Z')+path(ink,'M201 287H350L327 304H223Z');
  }else if(kind===2){
    body+=repeat(20,i=>'<rect x="'+(i*31)+'" y="'+(125+i*47%110)+'" width="36" height="210" fill="'+far+'"/>')+
      repeat(10,i=>'<g transform="translate('+(i*65-15)+' '+(96+(i*77+variant*67)%130)+')">'+path(i%3===0?ink:near,'M0 0H57V300H0Z')+
        repeat(12,j=>'<rect x="'+(8+j%3*16)+'" y="'+(12+Math.floor(j/3)*24)+'" width="8" height="14" fill="'+((j+i)%4===1?sun:far)+'"/>')+'</g>')+
      path(ink,'M0 353 600 268V400H0Z')+path(accent,'M0 373 600 288V294L0 379Z');
  }else if(avatar){
    const skin=['#ffd7ad','#e59b6e','#ffddb7','#b97552'][variant];
    body=circle(196,171,127,light)+circle(200,184,105,ink);
    if(variant===1)body+=circle(272,86,50,ink);
    if(variant===2)body+=circle(116,133,57,ink)+circle(269,107,48,ink);
    body+=path(variant%2?near:accent,'M41 400Q55 297 200 292 345 297 359 400Z')+
      path(skin,'M168 257H232V308Q200 350 168 308Z')+circle(118,205,20,skin)+circle(282,205,20,skin)+circle(200,202,83,skin)+
      path(ink,variant%2?'M111 189Q98 84 207 86 301 91 289 184L216 126 187 171 187 146 139 187Z':'M110 185Q131 69 231 94 286 103 289 202L247 146Q212 184 110 185Z')+
      circle(170,210,7,ink)+circle(230,210,7,ink)+'<path d="M184 243Q200 256 216 243" fill="none" stroke="'+ink+'" stroke-width="5" stroke-linecap="round"/>';
    if(variant%2===0)body+='<g fill="none" stroke="'+ink+'" stroke-width="5"><circle cx="170" cy="210" r="24"/><circle cx="230" cy="210" r="24"/><path d="M194 210h12"/></g>';
    if(variant===3)body+=path(accent,'M99 139Q113 53 210 60 293 67 300 137L327 155H97Z');
  }else if(kind===4){
    body+=circle(289,203,152,ink)+circle(305,185,110,near)+circle(321,169,72,accent)+
      '<g transform="rotate(-24 300 200)" fill="none" stroke="'+light+'" stroke-width="3">'+repeat(4,i=>'<ellipse cx="300" cy="200" rx="'+(248+15*i)+'" ry="'+(48+i*10)+'"/>')+'</g>'+
      circle(116,342,27,sun)+circle(533,65,16,ink)+circle(57,100,8,accent);
  }else{
    body+=path(ink,'M0 337 600 280V400H0Z')+circle(126,113,67,sun)+
      repeat(6,i=>'<path d="M'+(184+i*26)+' 350v-165a'+(156-i*26)+' '+(156-i*26)+' 0 0 1 '+(312-52*i)+' 0v165" fill="none" stroke="'+[near,far,sun,accent,sky,ink][i]+'" stroke-width="27"/>')+
      path(near,'M0 400V337L422 400Z')+circle(122,310,44,accent)+circle(508,347,29,sun);
  }
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+(avatar?400:600)+' 400"><defs><linearGradient id="bg" x2="0" y2="1"><stop stop-color="'+sky+'"/><stop offset=".68" stop-color="'+light+'"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#bg)"/>'+body+'</svg>';
  return {name,group:scene.group,width,height,src:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)};
}));
