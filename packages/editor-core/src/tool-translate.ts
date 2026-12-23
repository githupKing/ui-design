import {editTextContent,resolveNode,type DesignDocument} from '@design/document';
import {editableLayer,scopedLayers,type LayerScope} from './tool-layers';
import {readRows} from './tool-data';

export const languages={zh:'简体中文',en:'英语',ja:'日语',ko:'韩语'};
export type Language=keyof typeof languages;
const phrases=[
  ['首页','Home','ホーム','홈'],['主页','Home','ホーム','홈'],['发现','Discover','見つける','둘러보기'],
  ['搜索','Search','検索','검색'],['消息','Messages','メッセージ','메시지'],['通知','Notifications','通知','알림'],
  ['我的','Me','マイページ','마이 페이지'],['个人中心','Profile','プロフィール','프로필'],['设置','Settings','設定','설정'],
  ['登录','Log in','ログイン','로그인'],['注册','Sign up','新規登録','회원 가입'],['退出登录','Log out','ログアウト','로그아웃'],
  ['欢迎使用','Welcome','ようこそ','환영합니다'],['忘记密码','Forgot password','パスワードをお忘れですか','비밀번호 찾기'],
  ['手机号','Phone number','電話番号','전화번호'],['邮箱','Email','メールアドレス','이메일'],['密码','Password','パスワード','비밀번호'],
  ['验证码','Verification code','認証コード','인증 코드'],['获取验证码','Get code','認証コードを取得','인증 코드 받기'],
  ['请输入手机号','Enter your phone number','電話番号を入力','전화번호를 입력하세요'],['请输入密码','Enter your password','パスワードを入力','비밀번호를 입력하세요'],
  ['用户名','Username','ユーザー名','사용자 이름'],['昵称','Nickname','ニックネーム','닉네임'],
  ['确定','OK','OK','확인'],['确认','Confirm','確認','확인하기'],['取消','Cancel','キャンセル','취소'],
  ['保存','Save','保存','저장'],['保存修改','Save changes','変更を保存','변경 사항 저장'],['返回','Back','戻る','뒤로'],
  ['关闭','Close','閉じる','닫기'],['删除','Delete','削除','삭제'],['编辑','Edit','編集','편집'],
  ['添加','Add','追加','추가'],['复制','Copy','コピー','복사'],['粘贴','Paste','貼り付け','붙여넣기'],
  ['下一步','Next','次へ','다음'],['上一步','Previous','前へ','이전'],['完成','Done','完了','완료'],
  ['全部','All','すべて','전체'],['更多','More','もっと見る','더 보기'],['查看全部','View all','すべて見る','전체 보기'],
  ['刷新','Refresh','更新','새로 고침'],['重试','Retry','再試行','다시 시도'],['提交','Submit','送信','제출'],
  ['发送','Send','送る','보내기'],['分享','Share','共有','공유'],['收藏','Favorites','お気に入り','즐겨찾기'],
  ['点赞','Like','いいね','좋아요'],['评论','Comments','コメント','댓글'],['关注','Follow','フォロー','팔로우'],
  ['推荐','Recommended','おすすめ','추천'],['广场','Feed','フィード','피드'],['发布','Post','投稿','게시'],
  ['商品','Products','商品','상품'],['商品名称','Product name','商品名','상품명'],['商品详情','Product details','商品詳細','상품 상세'],
  ['购物车','Cart','カート','장바구니'],['加入购物车','Add to cart','カートに入れる','장바구니에 담기'],['立即购买','Buy now','今すぐ購入','바로 구매'],
  ['价格','Price','価格','가격'],['销量','Sales','販売数','판매량'],['数量','Quantity','数量','수량'],
  ['订单','Orders','注文','주문'],['我的订单','My orders','注文履歴','내 주문'],['订单详情','Order details','注文詳細','주문 상세'],
  ['结算','Checkout','レジに進む','결제하기'],['立即支付','Pay now','今すぐ支払う','바로 결제'],['支付成功','Payment successful','支払い完了','결제 완료'],
  ['配送地址','Shipping address','配送先住所','배송지'],['合计','Total','合計','합계'],['优惠券','Coupons','クーポン','쿠폰'],
  ['团队','Team','チーム','팀'],['文件','Files','ファイル','파일'],['草稿箱','Drafts','下書き','임시 저장'],
  ['导出','Export','エクスポート','내보내기'],['导入','Import','インポート','가져오기'],['下载','Download','ダウンロード','다운로드'],
  ['帮助','Help','ヘルプ','도움말'],['联系我们','Contact us','お問い合わせ','문의하기'],['隐私政策','Privacy policy','プライバシーポリシー','개인정보 처리방침'],
  ['暂无数据','No data','データなし','데이터 없음'],['暂无消息','No messages','メッセージなし','메시지 없음'],
  ['今天','Today','今日','오늘'],['昨天','Yesterday','昨日','어제'],['加载中','Loading','読み込み中','불러오는 중']
];
const index=(lang:Language)=>Object.keys(languages).indexOf(lang);
const key=(s:string)=>s.trim().toLowerCase();
export type TranslationRow={source:string;target:string;ids:string[];origin:'词典'|'译表'|'手动'|'待翻译'};
export function translationTable(raw:string){
  const entries=new Map<string,string>(),rows=readRows(raw);
  if(rows.length&&/^(原文|source)$/i.test(rows[0][0])&&/^(译文|target)$/i.test(rows[0][1]))rows.shift();
  for(const [i,row] of rows.entries()){
    if(row.length!==2||!row[0])throw Error('译表第 '+(i+1)+' 行需要原文和译文两列');
    const from=key(row[0]),to=row[1];
    if(!to)continue;
    if(to.length>10000)throw Error('单条译文不能超过 10000 字');
    if(entries.has(from)&&entries.get(from)!==to)throw Error('同一原文有多个译文，请核对第 '+(i+1)+' 行');
    entries.set(from,to);
  }
  return entries;
}
export function translationPlan(doc:DesignDocument,scope:LayerScope,from:Language,to:Language,raw:string){
  if(from===to)throw Error('请选择不同的原文和译文语言');
  const dict=new Map<string,string>(),custom=translationTable(raw);
  for(const row of phrases){const word=key(row[index(from)]);if(!dict.has(word))dict.set(word,row[index(to)]);}
  const rows=new Map<string,TranslationRow>();let skipped=0;
  for(const n of scopedLayers(doc,scope)){
    const text=n.text;if(!text?.content.trim())continue;
    if(!editableLayer(doc,n)||n.variableBindings?.textContent||n.prototypeWidget||
        text.runs?.some(run=>run.start!==0||run.end!==text.content.length)){skipped++;continue;}
    const source=text.content.trim(),existing=rows.get(source);
    if(existing){existing.ids.push(n.id);continue;}
    const k=key(source),picked=custom.get(k),match=dict.get(k);
    rows.set(source,{source,ids:[n.id],target:picked??match??'',origin:picked?'译表':match?'词典':'待翻译'});
  }
  return {rows:[...rows.values()],skipped};
}
export function translationUpdates(doc:DesignDocument,rows:TranslationRow[]){
  return rows.flatMap(({source,target,ids})=>{
    const content=target.trim();
    if(!content||content===source)return [];
    if(content.length>10000)throw Error('单条译文不能超过 10000 字');
    const tokens=(v:string)=>v.match(/\{\{?[\w.]+\}?\}|%[dsf]/g)?.sort().join('|')||'';
    if(tokens(source)!==tokens(content))throw Error('请保留原文中的占位符「'+source.slice(0,32)+'」');
    return ids.map(id=>{
      const n=doc.nodes[id];
      if(!n?.text||n.text.content.trim()!==source||!editableLayer(doc,n)||n.variableBindings?.textContent||n.prototypeWidget)throw Error('文字或权限已变化，请重新预览');
      const value=n.text.content.replace(source,()=>content);
      // patchMany expects the rendered style, even if the underlying layer has stale local defaults.
      const text=n.textStyleId||n.colorStyleId?resolveNode(doc,id).text!:n.text;
      return {id,changes:{text:editTextContent(text,value)}};
    });
  });
}
