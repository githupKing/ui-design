<p align="center">
  <img src="assets/brand/jiezhou/jiezhou-logo-256.png" width="64" height="64" alt="界舟设计">
</p>

<h1 align="center">界舟设计 · Jiezhou Design</h1>

<p align="center">
  <strong>开源在线 UI 设计工具，支持实时协作和私有化部署</strong><br>
  An open-source, self-hosted Figma alternative for UI design, prototyping and developer handoff.
</p>

<p align="center">
  <a href="https://design.quwanya.cn/"><strong>在线体验</strong></a>　·　
  <a href="#功能演示">功能演示</a>　·　
  <a href="https://github.com/githupKing/ui-design/raw/refs/heads/main/examples/weekend-trails.design">下载示例设计稿</a>　·　
  <a href="#在本机运行">本机部署</a>　·　
  <a href="#支持界舟">支持界舟</a>
</p>

![界舟设计编辑器中的山野漫游示例，左侧是图层树，画布上有三张手机界面，右侧是画板属性](assets/showcase/editor.png)

在浏览器里画矢量图形，用自动布局和组件变体搭建界面，再把画板连成可以点击的原型。团队成员可以在同一份设计稿上评论、查看历史版本，或通过只读链接查看标注、切图和代码片段。

## 功能演示

**试试「山野漫游」**。上图中的三张画板共有 189 个可编辑图层。山峰、松树和海拔曲线都是矢量路径，你可以直接修改轮廓、颜色和文字。

1. [下载 `weekend-trails.design`](https://github.com/githupKing/ui-design/raw/refs/heads/main/examples/weekend-trails.design)，登录[界舟工作台](https://design.quwanya.cn/files)，在主页点击「导入文件」。工作台会新建一份设计稿。
2. 在画布上按 `Shift + 1` 查看全部画板。选中「01 探索」，点击右上角的「预览」。
3. 依次点击「查看路线」→「加入行程」→「回到首页」。点击画板空白处可以查看交互热点。

<p align="center">
  <img src="assets/showcase/prototype.gif" width="500" alt="原型实录，从探索页进入青岚湖路线详情，打开徒步通行证，再回到探索页">
</p>

### 从设计稿查看 CSS

在「02 路线详情」中选中「按钮 · 加入行程」，按 `Shift + D` 切到研发模式，再按 `Shift + 2` 放大选区。右侧可以复制 CSS。这个按钮宽 312 px、高 60 px，圆角为 30 px，距上方的海拔图 24 px。

![研发模式中的按钮间距、尺寸和 CSS 代码](assets/showcase/handoff.png)

### 运行一个插件

[下载画板交付检查插件](https://github.com/githupKing/ui-design/raw/refs/heads/main/examples/plugins/handoff-check.zip)或[查看示例源码](examples/plugins/handoff-check/)。在「山野漫游」中取消选区，打开「插件 → 已安装插件」，选择 ZIP 文件。勾选「读取当前设计文档」并确认本次权限，点击「本地试运行」，就能检查三张画板的尺寸、文本层数量和导出设置。

<details>
<summary>查看插件运行截图</summary>

![画板交付检查插件在界舟中列出三张画板和各自的文本层数量](assets/showcase/plugin.png)

</details>

界舟支持开发者上传自己的插件，也可以通过「插件中心 → 安装本机插件」导入有权使用的 JS 或 ZIP。界舟实现了部分 MasterGo 和 Figma 插件 API，运行上述示例无需连接 MasterGo。第三方插件的兼容性取决于所用接口和外部服务，仓库不附带第三方插件包。

### 导入与导出

- 在编辑器的「文件菜单 → 导入源文件」中打开 `.design`、Sketch、SVG 或 Figma REST API / 插件导出的 JSON。导入会替换当前画布，请先新建空白设计。暂不支持直接打开 `.fig` 或 `.mg`。
- 使用「导出源文件」将图层和图片打包进 `.design`，方便备份、分享或迁移到自建站点。

## 在本机运行

使用 Node.js 22、pnpm 8.6.1、Go 1.26.x 和 Docker Compose v2。以下命令适用于 macOS 或 Linux 上的 Bash。在仓库根目录执行。

```sh
pnpm install --frozen-lockfile
node scripts/init-env.mjs
pnpm infra:up
pnpm dev:server
```

初次构建对象存储需要下载 Go 依赖。另开终端运行 `pnpm dev`，打开 [本机界舟](http://localhost:3000/)。可用邮箱注册测试账号，创建空白设计。开发配置不要求真实短信和支付账号。

- [健康检查](http://127.0.0.1:8888/api/v1/health)用于确认进程响应，[就绪检查](http://127.0.0.1:8888/api/v1/ready)用于检查依赖。
- `node scripts/init-env.mjs` 为本机随机生成凭据，保留已有的 `.env`。工作台用 3000，编辑器和查看器用 7101、7102。数据库用 54329，对象存储用 19000、19001。
- 首次创建空数据库卷时，会按文件名执行 [db](db/) 下的 SQL。已有数据库要先备份，再按序应用缺失的迁移。重启容器不会自动迁移旧卷。
- 只想用本机 PostgreSQL 时，在空库依次执行上述 SQL，将 `.env` 内的 `DESIGN_POSTGRES_DSN` 指向该库，在 `server/etc/design-api.yaml` 中把 `Storage.Enabled` 改成 `false`，跳过 `pnpm infra:up`。此模式下云端图片存储不可用。
- 结束本机服务后用 `pnpm infra:down` 停止依赖容器。请保留数据库卷和对象存储卷。

## 开发与测试

前端使用 React、TypeScript 和 Konva，后端使用 Go、go-zero 和 PostgreSQL。欢迎[参与贡献](CONTRIBUTING.md)或[提交问题](https://github.com/githupKing/ui-design/issues)。

```sh
pnpm test
pnpm build
pnpm check:server
```

| 目录 | 内容 |
| --- | --- |
| [apps](apps/) | 工作台、编辑器、只读查看器 |
| [packages](packages/) | 文档校验、编辑命令、Konva 渲染、标注、共享界面和 API 客户端 |
| [server](server/) | Go、go-zero、GORM 服务 |
| [contracts](contracts/) | 接口定义和文档 JSON Schema |
| [tools/design-mcp](tools/design-mcp/) | 只读设计分享工具 |

开发默认关闭短信、正式支付和共享管理平台。公开部署前请设置自己的域名、HTTPS、密钥和访问控制，关闭不需要的注册和预览功能。不要公开开发数据库、存储控制台或 `.env`。

## 支持界舟

如果界舟帮你少做了一次重复劳动，欢迎请开发者喝杯咖啡。你的支持会帮助我们持续改进编辑器、插件兼容性和自建部署体验。

| 微信赞赏 | 支付宝收款 |
|:---:|:---:|
| <img src="assets/support/wechat.jpg" alt="微信赞赏码" width="280"> | <img src="assets/support/alipay.jpg" alt="支付宝收款码" width="210"> |

请用微信或支付宝扫描对应的图片，付款前核对收款方。赞赏完全自愿，不影响功能和授权，也不会开通付费套餐。提交问题、分享插件和改进文档同样能帮到我们。

自建站点默认不展示上方的收款码。站点维护者可按[配置说明](CONTRIBUTING.md#站点维护)设置自己的赞赏入口。

## 许可证

界舟自有代码采用 [GNU Affero General Public License 第 3 版](LICENSE)（SPDX `AGPL-3.0-only`）。允许商业使用。若修改程序并通过网络提供交互，请按许可证第 13 条显著地向所有与该版本远程交互的用户免费提供该版本的相应源码。交付软件副本时也请遵守许可证的分发条件。以许可证原文为准。

构建时将 `DESIGN_SOURCE_URL` 指向当前运行版本公开可下载的源码，官网和工作台会显示「源代码」。请提供你实际部署的修改版本及所需构建脚本。第三方依赖和字体保留[各自的许可](THIRD_PARTY_NOTICES.md)。请勿将自己的部署标为官方站点。
