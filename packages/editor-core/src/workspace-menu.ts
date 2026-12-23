import type {MenuItem} from './context-menu';
const item=(id:string,label:string,disabled=false):MenuItem=>({id,label,disabled});
const sep:MenuItem={id:'separator',label:'',separator:true};
export function fileMenu(file:{role:string;teamId?:string},trash=false):MenuItem[]{
 if(trash)return file.role==='owner'?[item('restore','恢复文件')]:[];
 return [item('open','全部设计图'),item('edit','进入编辑模式',file.role==='viewer'),item('dev','进入研发模式'),item('newTab','在新标签页打开'),sep,
  item('copyLink','复制链接'),...(file.role==='owner'?[item('share','分享设置')]:[]),item('duplicate','另存副本到草稿箱'),item('export','导出源文件'),sep,
  item('rename','重命名',file.role!=='owner'),item('moveFolder','移动到项目',file.role!=='owner'||!!file.teamId),item('moveTeam','移动到空间',file.role!=='owner'),sep,item('trash','移至回收站',file.role!=='owner')];
}
export function projectMenu():MenuItem[]{return [item('open','打开项目'),item('newTab','在新标签页打开'),item('copyLink','复制项目链接'),sep,item('createFile','新建设计文件'),item('createFolder','新建子项目'),sep,item('rename','重命名项目'),item('move','移动项目'),item('delete','删除空项目')];}
export function folderDescendants(folders:{id:string;parentId:string}[],id:string){const result=new Set([id]);let changed=true;while(changed){changed=false;for(const f of folders)if(result.has(f.parentId)&&!result.has(f.id)){result.add(f.id);changed=true;}}return result;}
