# Calamus

现代 Canvas 在线画板与零运行时依赖的 TypeScript 绘图 SDK。

[English](README.md) · [API 说明](docs/API.md) · [数据格式](docs/DOCUMENT_FORMAT.md) · [架构说明](docs/ARCHITECTURE.md) · [开发计划](docs/DEVELOPMENT_PLAN.md)

## 当前能力

- 自适应平滑、半径跟随、触控笔压力与速度宽度计算。
- 整笔擦除、撤销重做、可暂停/调速的笔画回放。
- PNG、SVG、JSON 导出；图像导出支持内容裁切与留白。
- 直线、矩形、椭圆与约束形状，支持选区移动、复制和删除。
- 作品库整包备份、恢复前预览，恢复为新副本并保留删除状态。
- React 画板：本地多作品管理、可恢复删除、缩放平移、主题、参数实验区。
- 原生 TypeScript 核心，当前输出 ESM 与声明文件，提供独立原生 JS 示例。

首版目标为 0.1.0，包名为 `calamus`。`private: true` 阻止误发布；在线画板已部署至 [calamus-five.vercel.app](https://calamus-five.vercel.app/)，npm 尚未发布。已提供独立 UMD 产物（`calamus/umd`），根入口仍为 ESM；Worker 填充尚未实现，采用 MIT 许可证，署名 Kyrie Lin；最终验收及发布状态见[首版交付清单](docs/V1_RELEASE.md)。

## 本地启动

需要 Node.js ≥22.12、pnpm 10.15.1。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

打开终端显示的地址。运行 `pnpm example:vanilla` 查看不依赖 React 的 SDK 接入示例：其产物来自实际 tarball 安装，不直接引用核心源码。详见[示例运行说明](examples/vanilla/README.md)。

## 接入与验证

按[包说明](packages/core/README.md)安装本地 tarball，在具有非零 CSS 尺寸的 Canvas 上创建 `Calamus`，通过公开 API 绑定工具和导出操作，组件卸载时调用 `destroy()`。SDK 本身不保存或上传作品。

```sh
pnpm verify:v1
```

包消费检查包含仓库外离线安装、无 DOM 的 ESM 导入、NodeNext/Bundler 类型消费和原生 JS 示例严格检查。它们不能替代真实浏览器交互及像素验收。

## 已知边界

透明高密度路径仍可能卡顿；近期渲染优化的浏览器回归、真实触屏/触控笔和跨浏览器验收尚未完成。作品保存在当前浏览器，本地多标签冲突合并及云同步未实现；建议导出 JSON 备份。未完成手势不会进入导出文件。

[开发进度](docs/PROGRESS.md)区分实现完成与验收完成；[性能报告](docs/PERFORMANCE.md)保留测量条件，不将 Node 计算耗时当作浏览器帧率。

[Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Release checklist](docs/RELEASE_CHECKLIST.md)

### 键盘备份

在画板区域使用 Ctrl+S（Windows/Linux）或 Cmd+S（macOS）下载当前作品的 JSON 备份。文件使用已保存的作品名称；可通过 Import 重新导入。输入框、作品/实验弹窗和移动设置弹窗内不接管这些画板命令。自动保存仍只保存在当前浏览器设备上，JSON 文件可用于手动备份。

## 许可证

[MIT](LICENSE) © 2026 Kyrie Lin。
