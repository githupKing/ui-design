# 参与界舟

欢迎提交错误复现、文档改进和代码。复现材料请用新建的示例稿，移除账号、分享令牌、付款码、第三方未授权设计和真实客户数据。请勿将安全问题细节或私人凭据贴到公开讨论区。

## 提交前

1. 说明复现步骤、预期表现、实际表现和浏览器版本。画布问题请附缩放比例，并说明保存重开后是否仍有问题。
2. 运行 `pnpm test` 和 `pnpm build`。编辑功能还要核对选中、撤销、保存和重开。服务端改动运行 `pnpm check:server`。数据库集成测试的 `DESIGN_TEST_POSTGRES_DSN` 只能指向专用的临时测试库。
3. 接口定义位于 `contracts/design.api`。修改后可用 `pnpm generate:api` 刷新客户端。生成服务端前先阅读 `scripts/generate-server.sh` 并核对差异。文档格式变更要同步 `contracts/document.schema.json` 和 `server/internal/domain/schema/document.schema.json`。
4. 确认有权提交代码和资源，并注明第三方来源与授权。提交给本项目的自有贡献沿用 AGPL-3.0-only。

## 站点维护

- 在执行 `pnpm dev` 或 `pnpm build` 的终端设置环境变量 `DESIGN_SOURCE_URL`。使用没有账号、密码、查询参数或片段的 HTTPS 地址，推荐绑定到本次发布的源码归档。公开服务应确认该链接可由访客直接访问。
- 赞赏入口可选。将允许公开展示的微信、支付宝图片分别放到 `.local/support/wechat.png` 和 `.local/support/alipay.png`。支持小写的 png、jpg、jpeg，每种方式限一张、最大 2 MiB。也可设置 `DESIGN_SUPPORT_DIR` 指向本机专用目录。
- 重启开发进程或重新构建。只配置一种方式时直接显示对应图片，移走两张后重新构建会隐藏入口。更换时也要清理旧部署和 CDN 中的旧图片。请用全新的发布目录。
- `.local/` 被 Git 和 Docker 构建上下文忽略。**网站展示的赞赏码是公开资源。** 请先确认图片中的收款人、头像及其他信息适合公开。前端只展示静态图片，不处理交易或开通套餐。容器构建默认不带赞赏码。
- 首次展示前，用手机核对赞赏码的收款人，到确认付款界面为止即可。请勿用付款码、登录码或带个人访问令牌的链接替代赞赏码。
