/** Shared labels for the workspace catalog and the editor. No installation or remote scripts. */
export const officialTools=[
  {id:'icons',name:'图标库',description:'搜索图标，设置尺寸和颜色，插入可编辑的矢量图层。',icon:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM17.5 14v7M14 17.5h7'},
  {id:'images',name:'图片素材库',description:'使用内置插画、当前文件的图片或本地素材填充图层。',icon:'M3 4h18v16H3zM3 16l5-5 4 4 4-5 5 6M15 8h.1'},
  {id:'samples',name:'模拟数据填充',description:'批量填入姓名、商品、价格等数据，或用模板生成列表。',icon:'M3 4h18v16H3zM3 9h18M3 14h18M10 9v11'},
  {id:'cutout',name:'取色抠图',description:'点击背景取色，按容差去除相连区域或整张图中的同色背景。',icon:'M3 4h4m10 0h4v4M3 16v4h4m10 0h4v-4M3 8V4M7 16l5-9 5 9z'},
  {id:'compress',name:'图片压缩',description:'调整长边和质量，对比体积后替换、插入或下载。',icon:'M3 4l6 6M9 4v6H3M21 20l-6-6m0 6v-6h6M14 4h6v5M4 15v5h6'},
  {id:'svg',name:'SVG 优化',description:'精简矢量源码、对比体积和预览，复制或下载优化结果。',icon:'M7 6l-5 6 5 6M17 6l5 6-5 6M14 3l-4 18'},
  {id:'qr',name:'二维码生成',description:'将链接或文字生成矢量二维码，设置颜色、尺寸和纠错等级。',icon:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM21 14v4M17 21h4M14 21h.2'},
  {id:'rename',name:'批量重命名',description:'按类型筛选图层，添加前后缀、连续编号或查找替换。',icon:'M3 5h13M3 11h8M3 17h4M10 21l1-4L20 8l3 3-9 9Z'},
  {id:'audit',name:'设计规范检查',description:'检查选区或整页的字体、颜色与间距，定位问题并导出清单。',icon:'M4 3h13v6M4 3v17h6M8 7h5M8 11h2M20 15a4 4 0 1 1-8 0a4 4 0 1 1 8 0M19 18l3 3'},
  {id:'translate',name:'多语言翻译',description:'使用本地词典或团队译表，预览并批量翻译界面文字。',icon:'M2 5h12M8 2v3M4 9q2 5 8 7M12 5Q11 13 2 18M12 22l5-13 5 13M14 18h6'},
  {id:'charts',name:'图表生成',description:'粘贴表格数据生成柱状图、折线图、饼图和环形图。',icon:'M3 3v18h18M7 17v-5m5 5V6m5 11V9'},
  {id:'palette',name:'配色工具',description:'生成配色方案，查看对比度，应用颜色或保存为文件样式。',icon:'M12 3a9 9 0 1 0 0 18q3 0 2-3t3-3q5 0 4-5-2-7-9-7ZM7 11h.5M11 7h.5M16 9h.5M8 16h.5'}
] as const;
export type OfficialTool=typeof officialTools[number]['id'];
