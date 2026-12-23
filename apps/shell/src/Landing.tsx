import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { BRAND_NAME, UiIcon, WorkbenchMark } from "@design/shared-ui";
import styles from "./landing.module.css";
import { ProjectLinks } from "./ProjectLinks";

export function MarketingHeader({ signedIn }: { signedIn: boolean }) {
  const { pathname } = useLocation(),
    [open, setOpen] = useState(false);
  return (
    <header className={styles.siteHeader}>
      <Link
        className={styles.brand}
        to="/"
        onClick={() => setOpen(false)}
        aria-label="界舟设计首页"
      >
        <WorkbenchMark size={34} />
        <span>{BRAND_NAME}</span>
      </Link>
      <nav
        className={`${styles.navigation} ${open ? styles.navOpen : ""}`}
        aria-label="官网导航"
      >
        <Link to="/#product" onClick={() => setOpen(false)}>
          产品能力
        </Link>
        <Link to="/#collaboration" onClick={() => setOpen(false)}>
          团队协作
        </Link>
        <Link to="/#pricing" onClick={() => setOpen(false)}>
          价格方案
        </Link>
      </nav>
      <div className={styles.headerActions}>
        {pathname === "/login" ? (
          <Link className={styles.homeLink} to="/">
            返回官网 <span>↗</span>
          </Link>
        ) : (
          <Link
            className={styles.headerCta}
            to={signedIn ? "/files" : "/login"}
          >
            {signedIn ? "进入控制台" : "登录 / 注册"}
            <span>↗</span>
          </Link>
        )}
        <button
          className={styles.menuButton}
          aria-label={open ? "收起导航" : "展开导航"}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <UiIcon name={open ? "close" : "list"} />
        </button>
      </div>
    </header>
  );
}

function Landscape({ sunset = false }: { sunset?: boolean }) {
  return (
    <svg viewBox="0 0 240 170" fill="none" aria-hidden="true">
      <rect width="240" height="170" fill={sunset ? "#FFDEBC" : "#D9EEE5"} />
      <circle
        cx={sunset ? 174 : 175}
        cy="46"
        r="23"
        fill={sunset ? "#FFAC69" : "#F8E6B7"}
      />
      <path
        d="M-30 148 57 35l86 128 46-71 89 78H-30Z"
        fill={sunset ? "#CC9A7E" : "#7DAE97"}
      />
      <path
        d="m-20 170 104-70 91 70 78-43v43Z"
        fill={sunset ? "#A37365" : "#447D67"}
      />
      <path
        d="M106 170c-3-21 40-32 30-50"
        stroke={sunset ? "#FFEACB" : "#DCECCF"}
        strokeWidth="14"
      />
    </svg>
  );
}
function Phone({ detail = false }: { detail?: boolean }) {
  return (
    <div className={`${styles.phone} ${detail ? styles.detailPhone : ""}`}>
      <div className={styles.phoneStatus}>
        <b>9:41</b>
        <span>▰ ▰ ▰</span>
      </div>
      {detail ? (
        <>
          <div className={styles.detailCover}>
            <Landscape sunset />
            <span>‹</span>
            <i>♡</i>
          </div>
          <div className={styles.phoneBody}>
            <small>WEEKEND ESCAPE</small>
            <h4>把周末交给山野</h4>
            <p>走慢一点，让风景多停留一会儿。</p>
            <div className={styles.location}>
              <UiIcon name="clock" size={12} /> 2 天 1 夜 <span>·</span>{" "}
              近郊出行
            </div>
            <div className={styles.trip}>
              <span>01</span>
              <div>
                <b>沿着山间小路出发</b>
                <p>与自然，重新建立连接。</p>
              </div>
            </div>
            <div className={styles.phoneAction}>
              收藏这段旅程 <span>↗</span>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className={styles.phoneBody}>
            <div className={styles.phoneGreeting}>
              屿见 <span>✳</span>
            </div>
            <h4>
              下一站，
              <br />
              去有风的地方。
            </h4>
            <div className={styles.phoneSearch}>
              <UiIcon name="search" size={11} /> 发现你的周末灵感
            </div>
            <div className={styles.phoneTabs}>
              <b>为你推荐</b>
              <span>山野</span>
              <span>城市</span>
            </div>
            <div className={styles.phoneCover}>
              <Landscape />
              <span>走进山野</span>
            </div>
            <div className={styles.phoneCardTitle}>
              <b>在自然里，找回自己</b>
              <span>↗</span>
            </div>
            <p>清新的空气，自由的周末。</p>
            <div className={styles.miniCards}>
              <span />
              <span />
            </div>
          </div>
          <div className={styles.phoneBottom}>
            <b>◈</b>
            <span>⌕</span>
            <span>♡</span>
            <span>◉</span>
          </div>
        </>
      )}
    </div>
  );
}
const modes = [
  { id: "design", label: "界面设计", icon: "edit" },
  { id: "collaboration", label: "团队协作", icon: "users" },
  { id: "development", label: "研发交付", icon: "code" },
] as const;
type PreviewMode = (typeof modes)[number]["id"];
function ProductPreview({ mode }: { mode: PreviewMode }) {
  const dev = mode === "development",
    collab = mode === "collaboration";
  return (
    <div
      className={styles.preview}
      role="img"
      aria-label={`${modes.find((m) => m.id === mode)?.label}功能示意：页面图层、移动界面画布${dev ? "及可复制的样式参数" : collab ? "及团队评论" : "与属性面板"}`}
    >
      <div className={styles.previewHeader}>
        <WorkbenchMark size={23} />
        <span>屿见 · 周末出行</span>
        <small>✓ 已保存</small>
        <div className={styles.previewPeople}>
          <i>林</i>
          <i>周</i>
          <i>陈</i>
        </div>
        <b className={dev ? styles.devBadge : styles.designBadge}>
          {dev ? "研发模式" : "设计模式"}
        </b>
      </div>
      <div className={styles.previewBody}>
        <aside className={styles.previewLayers}>
          <div className={styles.previewTabs}>
            <b>图层</b>
            <span>资源</span>
          </div>
          <strong>页面</strong>
          <div className={styles.currentPage}>✓ 移动端设计</div>
          <strong>图层</strong>
          {[
            "首页 / 发现",
            "状态栏",
            "导航与搜索",
            "推荐卡片",
            "底部导航",
            "旅程详情",
          ].map((name, i) => (
            <div
              key={name}
              className={
                i === 3
                  ? styles.activeLayer
                  : i > 0 && i < 5
                    ? styles.childLayer
                    : styles.parentLayer
              }
            >
              <UiIcon
                name={
                  i === 0 || i === 5 ? "frame" : i === 3 ? "layers" : "file"
                }
                size={12}
              />
              {name}
            </div>
          ))}
          <div className={styles.layerFooter}>
            <span>◈</span> 本地组件 <b>12</b>
          </div>
        </aside>
        <div className={styles.previewCanvas}>
          <div className={styles.canvasTools}>
            <UiIcon name="edit" size={15} />
            <span>▣</span>
            <span>○</span>
            <span>T</span>
            <UiIcon name="frame" size={15} />
          </div>
          <div className={styles.artboards}>
            <div className={styles.artboard}>
              <small>01 / 首页 · 发现</small>
              <Phone />
            </div>
            <div className={`${styles.artboard} ${styles.selectedArtboard}`}>
              <small>02 / 旅程详情</small>
              <Phone detail />
              <span className={styles.selectionSize}>390 × 844</span>
            </div>
          </div>
          <div
            className={`${styles.cursor} ${collab ? styles.collabCursor : ""}`}
          >
            <span>➤</span>
            <b>林设计</b>
          </div>
          {collab && (
            <div className={styles.floatingComment}>
              <i>周</i>
              <div>
                <b>这里的留白很舒服</b>
                <small>我们用这个版本继续吧。</small>
              </div>
              <span>✓</span>
            </div>
          )}
          <span className={styles.previewZoom}>
            − <b>75%</b> ＋
          </span>
        </div>
        <aside className={styles.previewInspector}>
          <div className={styles.previewTabs}>
            <b>{dev ? "检查" : collab ? "评论" : "设计"}</b>
            <span>{dev ? "资源" : "导出"}</span>
          </div>
          {collab ? (
            <>
              <strong>围绕设计展开讨论</strong>
              <div className={styles.comment}>
                <i>周</i>
                <b>
                  周产品 <small>刚刚</small>
                </b>
                <p>首页和详情页的按钮样式，可以复用同一个组件。</p>
              </div>
              <div className={styles.comment}>
                <i>林</i>
                <b>
                  林设计 <small>刚刚</small>
                </b>
                <p>已更新，研发模式里也可以直接查看。</p>
                <span>✓ 已解决</span>
              </div>
            </>
          ) : (
            <>
              <strong>旅程详情</strong>
              <div className={styles.propertyGrid}>
                <span>
                  X <b>464</b>
                </span>
                <span>
                  Y <b>80</b>
                </span>
                <span>
                  W <b>390</b>
                </span>
                <span>
                  H <b>844</b>
                </span>
              </div>
              <strong>自动布局</strong>
              <div className={styles.propertyGrid}>
                <span>
                  ↕ <b>垂直</b>
                </span>
                <span>
                  间距 <b>16</b>
                </span>
              </div>
              <strong>填充</strong>
              <div className={styles.colorRow}>
                <i /> <span>FFFFFF</span>
                <small>100%</small>
              </div>
              <strong>{dev ? "CSS 样式" : "圆角与效果"}</strong>
              {dev ? (
                <pre>
                  {
                    "display: flex;\nflex-direction: column;\ngap: 16px;\nborder-radius: 16px;\nbackground: #fff;"
                  }
                </pre>
              ) : (
                <>
                  <div className={styles.propertyGrid}>
                    <span>
                      圆角 <b>16</b>
                    </span>
                    <span>
                      透明度 <b>100%</b>
                    </span>
                  </div>
                  <div className={styles.componentCard}>
                    <span>◇</span>
                    <b>基础按钮</b>
                    <small>组件实例</small>
                  </div>
                </>
              )}
              <div className={styles.exportRow}>
                <b>导出</b>
                <span>＋</span>
              </div>
              <div className={styles.propertyGrid}>
                <span>2×</span>
                <span>PNG</span>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

export function Landing({ signedIn }: { signedIn: boolean }) {
  const [mode, setMode] = useState<PreviewMode>("design");
  const start = signedIn ? "/files" : "/login",
    plans = signedIn ? "/billing" : "/login?next=%2Fbilling";
  return (
    <main className={styles.landing}>
      <section className={styles.hero}>
        <div className={styles.heroBadge}>
          <span /> 为创作而生，为协作而来
        </div>
        <h1>
          好设计，<em>一起发生。</em>
        </h1>
        <p className={styles.heroDescription}>
          从第一笔灵感，到最后一处细节。
          <br />
          在同一个空间里，完成界面设计、团队协作与研发交付。
        </p>
        <div className={styles.heroActions}>
          <Link className={styles.primary} to={start}>
            {signedIn ? "进入我的工作台" : "开始设计"}
            <span>↗</span>
          </Link>
          <a className={styles.secondary} href="#product">
            探索产品 <span>↓</span>
          </a>
        </div>
        <p className={styles.heroNote}>打开浏览器，让想法落在画布上</p>
        <div className={styles.productShowcase} id="product">
          <div
            className={styles.modeTabs}
            role="tablist"
            aria-label="产品功能展示"
          >
            {modes.map((item) => (
              <button
                key={item.id}
                id={`preview-tab-${item.id}`}
                role="tab"
                aria-selected={mode === item.id}
                aria-controls="product-preview"
                tabIndex={mode === item.id ? 0 : -1}
                onClick={() => setMode(item.id)}
                onKeyDown={(e) => {
                  if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                  e.preventDefault();
                  const next =
                    modes[
                      (modes.indexOf(item) + (e.key === "ArrowRight" ? 1 : 2)) %
                        3
                    ];
                  setMode(next.id);
                  document.getElementById(`preview-tab-${next.id}`)?.focus();
                }}
              >
                <UiIcon name={item.icon} size={18} />
                {item.label}
              </button>
            ))}
          </div>
          <div
            id="product-preview"
            role="tabpanel"
            aria-labelledby={`preview-tab-${mode}`}
          >
            <ProductPreview mode={mode} />
          </div>
          <span className={styles.previewCaption}>
            产品功能示意 · 从设计到交付，连接每一个环节
          </span>
        </div>
      </section>
      <section
        className={styles.capabilities}
        aria-labelledby="capabilities-title"
      >
        <div className={styles.sectionHeading}>
          <span>DESIGN, WITH FLOW</span>
          <h2 id="capabilities-title">专注创作，也照顾每一处细节。</h2>
          <p>把重复的工作交给工具，把时间留给好想法。</p>
        </div>
        <div className={styles.featureGrid}>
          {[
            {
              icon: "frame",
              title: "灵感，自由铺开",
              copy: "多画板与图层管理，配合矢量绘制、钢笔和布尔运算，让界面的每个细节都可编辑。",
              tags: ["无限画布", "矢量编辑", "自动布局"],
            },
            {
              icon: "layers",
              title: "好设计，值得复用",
              copy: "通过组件、变体与共享样式建立设计规范，让每一个页面保持一致，也让下一次创作更轻松。",
              tags: ["组件与变体", "共享资源", "设计规范"],
            },
            {
              icon: "code",
              title: "让交付，清楚到位",
              copy: "研发模式查看尺寸、间距和样式，直接复制代码参数，按配置预览并导出所需切图。",
              tags: ["研发标注", "参数复制", "切图导出"],
            },
          ].map((item, i) => (
            <article className={styles.featureCard} key={item.title}>
              <div className={styles.featureIcon} data-tone={i}>
                <UiIcon name={item.icon} size={25} />
              </div>
              <h3>{item.title}</h3>
              <p>{item.copy}</p>
              <div className={styles.featureTags}>
                {item.tags.map((tag) => (
                  <span key={tag}>{tag}</span>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>
      <section className={styles.collaboration} id="collaboration">
        <div className={styles.collaborationCopy}>
          <span className={styles.eyebrow}>BETTER, TOGETHER</span>
          <h2>
            同一份设计，
            <br />
            同一个方向。
          </h2>
          <p>
            文件在团队空间里有序归档，讨论留在设计发生的地方。设计师与研发同事，随时对齐进展。
          </p>
          <ul>
            <li>
              <span>✓</span>多人协同编辑，实时看到彼此的更新
            </li>
            <li>
              <span>✓</span>评论与成员权限，让沟通有迹可循
            </li>
            <li>
              <span>✓</span>历史版本与恢复，安心推进每次修改
            </li>
          </ul>
          <Link to={start}>
            进入你的协作空间 <span>↗</span>
          </Link>
        </div>
        <div className={styles.teamVisual} aria-label="团队空间功能示意">
          <div className={styles.teamBoard}>
            <div className={styles.teamHeading}>
              <span className={styles.teamSymbol}>J</span>
              <div>
                <strong>周末灵感设计组</strong>
                <small>共享想法，共同创造</small>
              </div>
              <div className={styles.teamAvatars}>
                <i>林</i>
                <i>周</i>
                <i>陈</i>
              </div>
            </div>
            <div className={styles.teamProject}>
              <div className={styles.projectThumb}>
                <Landscape />
              </div>
              <div>
                <b>屿见 · 移动端设计</b>
                <small>团队文件 · 已同步更新</small>
              </div>
              <UiIcon name="more" />
            </div>
            <div className={styles.memberRow}>
              <i>林</i>
              <div>
                <b>林设计</b>
                <small>负责界面与组件</small>
              </div>
              <span>可编辑</span>
            </div>
            <div className={styles.memberRow}>
              <i>陈</i>
              <div>
                <b>陈研发</b>
                <small>检查参数与交付资源</small>
              </div>
              <span>可查看</span>
            </div>
          </div>
          <div className={styles.versionBadge}>
            <span>✓</span>
            <div>
              <b>每次进步，都有记录</b>
              <small>历史版本随时回看</small>
            </div>
          </div>
        </div>
      </section>
      <section className={styles.pricing} id="pricing">
        <div className={styles.sectionHeading}>
          <span>ROOM TO CREATE</span>
          <h2>给想法，刚刚好的空间。</h2>
          <p>从独立创作，到团队共创，选择适合你的年度套餐。</p>
        </div>
        <div className={styles.planGrid}>
          {[
            {
              name: "个人版",
              price: 99,
              teams: 3,
              copy: "独立设计师与小型团队的协作起点",
              icon: "edit",
            },
            {
              name: "公司版",
              price: 599,
              teams: 10,
              copy: "为更多项目与团队，留出创作空间",
              icon: "users",
            },
          ].map((plan, i) => (
            <article
              key={plan.name}
              className={`${styles.plan} ${i ? styles.companyPlan : ""}`}
            >
              <div className={styles.planHeading}>
                <UiIcon name={plan.icon} size={22} />
                <h3>{plan.name}</h3>
                {i === 1 && <span>更多协作空间</span>}
              </div>
              <p>{plan.copy}</p>
              <div className={styles.price}>
                <span>¥</span>
                <strong>{plan.price}</strong>
                <small>/ 年</small>
              </div>
              <div className={styles.allowance}>
                可创建 <b>{plan.teams} 个</b>团队
              </div>
              <ul>
                {[
                  "在线画布编辑与组件设计",
                  "团队文件管理、多人协作与评论",
                  "研发标注、参数复制与切图导出",
                  "加入他人团队不占创建名额",
                ].map((item) => (
                  <li key={item}>
                    <span>✓</span>
                    {item}
                  </li>
                ))}
              </ul>
              <Link
                className={i ? styles.primary : styles.secondary}
                to={plans}
              >
                查看{plan.name}套餐 <span>↗</span>
              </Link>
            </article>
          ))}
        </div>
        <p className={styles.pricingNote}>
          按年购买，不自动续费。到期后保留现有团队和协作，仅限制新建团队。
          <br />
          套餐开放购买状态以登录后的套餐页面为准。
        </p>
      </section>
      <section className={styles.finalCta}>
        <div>
          <span>MAKE SPACE FOR YOUR NEXT IDEA</span>
          <h2>下一份好设计，从这里开始。</h2>
        </div>
        <Link className={styles.primary} to={start}>
          {signedIn ? "打开工作台" : "开始设计"}
          <span>↗</span>
        </Link>
      </section>
      <footer className={styles.footer}>
        <Link className={styles.brand} to="/">
          <WorkbenchMark size={29} />
          <span>{BRAND_NAME}</span>
        </Link>
        <span>连接灵感，成就设计。</span>
        <nav aria-label="页脚导航">
          <a href="#product">产品</a>
          <a href="#collaboration">协作</a>
          <a href="#pricing">价格</a>
          <Link to={start}>{signedIn ? "控制台" : "登录"}</Link>
          <ProjectLinks />
        </nav>
      </footer>
    </main>
  );
}
