declare module 'fontkit' {
 export interface Face {
  familyName:string;subfamilyName:string;postscriptName:string;unitsPerEm:number;
  layout(text:string,features?:Record<string,boolean>):{
   advanceWidth:number;
   glyphs:{id:number;path:{commands:Array<{command:string;args:number[]}>}}[];
   positions:Array<{xOffset:number;yOffset:number;xAdvance:number}>;
  };
 }
 export function create(bytes:Uint8Array):Face|{fonts:Face[]};
}
