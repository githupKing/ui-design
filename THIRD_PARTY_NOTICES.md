# 第三方组件与素材

项目自有代码的 AGPL 许可不改变第三方组件的原有许可。源码包通过依赖清单和锁文件引用依赖，未附带 node_modules、Go 模块缓存、第三方插件原包或设计参考稿。

- **前端运行时**使用 React、React DOM、React Router DOM、qiankun、Konva、Paper.js、fontkit、color、Ajv、ajv-formats、@xmldom/xmldom、@noble/hashes 和 qrcode-generator。直接依赖的版本和许可证见[前端清单](DEPENDENCIES.md)与 [pnpm-lock.yaml](pnpm-lock.yaml)。二维码生成器原作者 Kazuhiko Arase 的许可声明保留在 [tool-graphics.ts](packages/editor-core/src/tool-graphics.ts)。
- **字体**使用 Fontsource 提供的 Inter 和 Noto Sans SC。二者采用 SIL Open Font License 1.1，构建输出保留各自的字体许可文本。
- **后端**的直接及间接模块由 [go.mod](server/go.mod) 与 [go.sum](server/go.sum) 记录。Go 标准库及各依赖按上游许可证提供。
- **部署与开发工具**使用 PostgreSQL、MinIO、Nginx 等独立组件。对应镜像、源码与工具的许可由其各自上游提供。
- **插件与品牌**由各自权利人持有。兼容性名称用于标明支持的接口范围。第三方账号、服务及插件的使用取决于相应授权。

分发构建好的客户端、可执行文件、字体或容器镜像时，请对实际包含的依赖版本核对上游许可证，并保留适用的版权声明、许可文本和源码提供方式。
