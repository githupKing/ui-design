/** 24-unit paths shared by the thumbnail and editable SVG import. */
const groups:Record<string,[string,string,string][]>={
  常用:[
    ['首页','home 主页','M3 11 12 3 21 11V21H15V14H9V21H3Z'],
    ['搜索','search 放大镜','M17 10a7 7 0 1 1-14 0a7 7 0 1 1 14 0M15 15l6 6'],
    ['用户','user 个人 我的','M16 7a4 4 0 1 1-8 0a4 4 0 1 1 8 0M4 21v-2q0-5 8-5t8 5v2'],
    ['喜欢','heart 爱心 点赞','M12 21 3.8 12.2C-1 6 7 1 12 6.6 17 1 25 6 20.2 12.2Z'],
    ['收藏','star 星星','M12 2 15 8.4 22 9.1 17 14l1.3 7L12 17.6 5.7 21 7 14 2 9.1 9 8.4Z'],
    ['消息','chat 评论 聊天','M3 4h18v13H9l-6 4zM7 9h10m-10 4h6'],
    ['通知','bell 铃铛','M3 17q3-3 3-8a6 6 0 0 1 12 0q0 5 3 8ZM10 20q2 3 4 0'],
    ['分享','share 转发','M4 13v8h16v-8M12 16V3M7 8l5-5 5 5'],
    ['定位','map location 位置','M12 22S4.5 15 4.5 10a7.5 7.5 0 1 1 15 0C19.5 15 12 22 12 22ZM15 10a3 3 0 1 1-6 0a3 3 0 1 1 6 0'],
    ['设置','setting 调节 sliders','M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M7 4h4v4H7zM13 10h4v4h-4zM7 16h4v4H7z']
  ],
  导航:[
    ['返回','back left 左','M15 4l-8 8 8 8'],['前进','right 右','M9 4l8 8-8 8'],
    ['展开','down 下','M4 8l8 8 8-8'],['收起','up 上','M4 16l8-8 8 8'],
    ['向左','arrow left 左箭头','M21 12H3m7-7-7 7 7 7'],['向右','arrow right 右箭头','M3 12h18m-7-7 7 7-7 7'],
    ['菜单','menu 更多','M3 5h18M3 12h18M3 19h18'],['链接','external link 跳转','M11 4H4v16h16v-7M11 13 21 3M14 3h7v7'],
    ['刷新','refresh 重试','M20 10a8 8 0 1 0 0 5M20 4v6h-6'],['罗盘','compass 发现','M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0M16 8l-2 6-6 2 2-6z']
  ],
  编辑:[
    ['添加','add plus 加号 新建','M3 12h18M12 3v18'],['移除','minus 减号','M3 12h18'],
    ['关闭','close 叉号 取消','M5 5l14 14M19 5 5 19'],['确认','check 对号 完成','M3 12l6 6L21 5'],
    ['编辑','edit pen 铅笔','M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4'],
    ['复制','copy','M8 8h13v13H8zM4 16H3V3h13v1'],
    ['删除','delete trash 回收站','M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7'],
    ['剪裁','crop 裁剪','M6 2v16h16M2 6h16v16'],['图层','layer 层级','M12 3l10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5'],
    ['文字','text 字体','M4 8V4h16v4M12 4v16M8 20h8']
  ],
  媒体:[
    ['图片','image photo 相册','M3 4h18v16H3zM3 16l5-5 5 5 3-3 5 5M17 9a2 2 0 1 1-4 0a2 2 0 1 1 4 0'],
    ['相机','camera 拍照','M2 7h5l2-3h6l2 3h5v13H2zM16 13a4 4 0 1 1-8 0a4 4 0 1 1 8 0'],
    ['播放','play','M6 3l15 9-15 9z'],['暂停','pause','M5 4h4v16H5zM15 4h4v16h-4z'],
    ['视频','video 录像','M2 5h13v14H2zM15 10l7-4v12l-7-4'],
    ['音乐','music 音符','M9 17V6l11-3v12M9 17a3 3 0 1 1-6 0a3 3 0 1 1 6 0M20 15a3 3 0 1 1-6 0a3 3 0 1 1 6 0'],
    ['音量','volume 声音','M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 5q6 7 0 14'],
    ['静音','mute','M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6'],
    ['全屏','fullscreen','M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6'],
    ['麦克风','mic 录音','M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4']
  ],
  文件:[
    ['文件夹','folder','M2 5h8l2 3h10v12H2z'],['文档','document file 文件','M5 3h9l5 5v13H5zM14 3v5h5M8 12h8M8 16h6'],
    ['下载','download 保存','M3 16v5h18v-5M12 3v13M6 10l6 6 6-6'],['上传','upload','M3 16v5h18v-5M12 16V3M6 9l6-6 6 6'],
    ['邮件','mail 信封','M2.5 5h19v14h-19zM3 6l9 7 9-7'],['书签','bookmark 标记','M5 3h14v18l-7-5-7 5z'],
    ['日历','calendar 日期','M3 5h18v16H3zM7 2v6M17 2v6M3 10h18M7 15h4'],
    ['时钟','clock 时间','M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0M12 6v6l4 3'],
    ['锁定','lock 密码','M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3'],
    ['可见','eye 眼睛 显示','M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0']
  ],
  商城:[
    ['购物车','cart 购买','M2 3h3l3 13h11l3-9H6M11 20a1.2 1.2 0 1 1-2.4 0a1.2 1.2 0 1 1 2.4 0M19 20a1.2 1.2 0 1 1-2.4 0a1.2 1.2 0 1 1 2.4 0'],
    ['购物袋','bag','M5 7h14l2 14H3zM9 11V6a3 3 0 0 1 6 0v5'],
    ['钱包','wallet','M3 6h17v14H3V5l13-3v4M21 10h-6v6h6z'],
    ['银行卡','card 支付','M2 5h20v14H2zM2 10h20M6 15h5'],
    ['礼物','gift 礼盒','M3 8h18v5H3zM5 13v8h14v-8M12 8v13M12 8q-10 0-6-5 4-2 6 5 2-7 6-5 4 5-6 5'],
    ['标签','tag 价格','M3 3h9l10 10-9 9L3 12zM9 8a1 1 0 1 1-2 0a1 1 0 1 1 2 0'],
    ['店铺','store 商店','M5 11v10h14V11M2 9l3-6h14l3 6q-2 6-7 1-3 5-6 0-5 5-7-1ZM10 21v-6h4v6'],
    ['订单','order 清单','M5 3h14v18l-4-2-3 2-3-2-4 2zM8 8h8M8 12h8'],
    ['扫码','scan 二维码','M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6M4 12h16'],
    ['点赞','like 赞','M3 10h4v11H3zM7 10q5-3 5-7 4-2 3 6h5q2 0 1 4l-2 6q0 2-3 2H7z']
  ]
};
export const iconGroups=Object.keys(groups);
export const icons=Object.entries(groups).flatMap(([group,items])=>items.map(([name,keywords,path])=>({group,name,keywords,path})));
export function iconSVG(item:typeof icons[number],size:number,color:string){
  if(!Number.isInteger(size)||size<12||size>512||!/^#[\da-f]{6}$/i.test(color))throw Error('请选择有效颜色和 12 至 512 的整数尺寸');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+size+'" height="'+size+'" viewBox="0 0 24 24"><path id="'+item.name+'" fill="none" stroke="'+color+'" stroke-width="1.7" d="'+item.path+'"/></svg>';
}
