// Families in the same row are localized names. Rows are ordered fallbacks,
// never implicit edits to the family saved in a document.
const groups=[
  [['PingFang SC','苹方-简','苹方'],['Microsoft YaHei','微软雅黑'],['Noto Sans CJK SC','Noto Sans SC'],['Source Han Sans SC','思源黑体'],['Heiti SC','黑体-简'],['SimHei','黑体'],['sans-serif']],
  [['Songti SC','宋体-简'],['SimSun','宋体'],['Noto Serif CJK SC','Noto Serif SC'],['Source Han Serif SC','思源宋体'],['serif']],
  [['Kaiti SC','楷体-简'],['KaiTi','楷体'],['STKaiti','华文楷体'],['serif']],
  [['PingFang TC','蘋方-繁'],['Microsoft JhengHei','微軟正黑體'],['Noto Sans CJK TC','Noto Sans TC'],['sans-serif']],
  [['Hiragino Sans','ヒラギノ角ゴシック'],['Yu Gothic','游ゴシック'],['Noto Sans CJK JP','Noto Sans JP'],['sans-serif']],
  [['Apple SD Gothic Neo'],['Malgun Gothic','맑은 고딕'],['Noto Sans CJK KR','Noto Sans KR'],['sans-serif']],
  [['Helvetica Neue'],['Helvetica'],['Arial'],['Liberation Sans'],['sans-serif']],
  [['Menlo'],['Consolas'],['Courier New'],['Liberation Mono'],['monospace']],
  [['Times New Roman'],['Times'],['Liberation Serif'],['serif']]
];
export const bundledFamilies=['Noto Sans SC Variable','Inter Variable'] as const;
export function isBundledFont(name:string){return bundledFamilies.some(f=>f===name);}
const generics=new Set(['system-ui','sans-serif','monospace','serif','cursive','fantasy','emoji','math','ui-monospace','ui-sans-serif','ui-serif']);
const fold=(s:string)=>s.toLowerCase().replace(/[\s_-]/g,'');
const catalogs=new Map<string,{names:string[];fallbacks:string[]}>();
for(const group of groups)for(const names of group){
  if(generics.has(names[0]))continue;
  const fallbacks=group.filter(row=>row!==names).map(row=>row[0]);
  for(const name of names)catalogs.set(fold(name),{names,fallbacks});
}
export function familyAliases(name:string){return catalogs.get(fold(name))?.names??[name];}
export function fontFallbacks(name:string){
  if(name===bundledFamilies[0])return ['Noto Sans SC','Source Han Sans SC','PingFang SC','Microsoft YaHei','sans-serif'];
  if(name===bundledFamilies[1])return ['Inter','Arial','Helvetica','sans-serif'];
  const data=catalogs.get(fold(name));
  return data?[...data.names.filter(n=>n.toLowerCase()!==name.toLowerCase()),...data.fallbacks]:[];
}
export function fontFamilyCSS(name:string){
  return [name,...fontFallbacks(name)].map(n=>generics.has(n.toLowerCase())?n.toLowerCase():JSON.stringify(n)).join(', ');
}
