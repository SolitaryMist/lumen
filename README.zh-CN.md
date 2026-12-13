# Lumen

[English](./README.md) | 简体中文

*当光学会律动（Where light learns to move.）* —— 一座聚焦微交互、动效、WebGL 着色器与弹簧物理的个人交互实验室，涵盖 **Web、SwiftUI、Jetpack Compose、React 与 Vue** 多端实现。

在线预览：https://lumen-motion.vercel.app

## 特性亮点

- **明暗双主题与径向光波换肤**：基于 View Transitions API 的径向光波过渡，搭配光学快门主题开关（快捷键 `T`）。
- **悬浮毛玻璃胶囊导航与光学光圈 Logo**：滚动后自动收敛为毛玻璃悬浮胶囊，搭配顶栏阅读进度条。
- **高性能画廊与目录双视图**：默认展示 `4:5` 高清 `card.webp` 封面，悬停按需激活实时 `<iframe>` 并自动离屏休眠；支持 **画廊（Gallery）** / **目录（Index）** 视图、动态标签筛选与最新/最早排序，并同步至 URL。
- **作品详情弹窗**：内置实时预览、一键重播（`R`）、弹窗内全屏模式（`F`）、一键分享深链接、5 框架源码切换与高亮复制、双语简介与设计手记。
- **`⌘K` 命令面板与可切换微音效**：支持模糊搜索作品与快捷操作（`⌘K` / `/`）、纯 Web Audio API 合成的触感微音效（`M`），以及默认英文的中英文双语切换（`L`）。
- **自动生成 RSS 订阅源**：构建时同步生成 `dist/rss.xml`，并在站内提供订阅与一键复制 RSS 弹窗。

## 目录结构

```text
public/
  index.html           # 画廊首页（自动读取 pieces.json 渲染）
  og.png               # 1200×630 OpenGraph 社交分享封面
pieces/
  001-some-slug/
    index.html         # 作品本体（独立自包含）
    meta.json          # 作品元数据（title / subtitle / subtitle_zh / note / note_zh / tags / date / featured）
    card.webp          # 4:5 竖版画廊封面
    og.png             # 1200×630 横版分享图
    preview.gif        # 动态预览图
    swiftui/           # SwiftUI 实现
    android/           # Jetpack Compose 实现
    react/             # React 实现
    vue/               # Vue 实现
scripts/build.mjs      # 拷贝 public/ 与 pieces/ 至 dist/，并生成 dist/pieces.json 与 dist/rss.xml
vercel.json            # Vercel 静态构建配置（零框架依赖）
```

每个作品独立部署在 `/<folder>/`，例如 `/016-silk/`。

## 本地开发

```bash
npm run dev    # 构建并本地启动预览服务
npm run build  # 仅执行构建输出至 dist/
```

## 添加新作品

1. 新建目录 `pieces/NNN-slug/`（三位递增编号 + kebab-case 名称）。
2. 添加 `index.html`（必需）与 `meta.json`（推荐，支持 `title`、`subtitle`、`subtitle_zh`、`note`、`note_zh`、`date`、`tags`、`featured`）。
3. 建议附上 `card.webp`（`4:5` 封面）与 `preview.gif`。
4. 运行 `npm run dev` 本地预览。
5. 提交并推送至 `main`，Vercel 会自动构建部署并在首页展示新作品。

## 后端接口与数据库（Vercel + Upstash Redis）

仓库 `api/` 目录内置零 npm 依赖的 Vercel Serverless Functions，为站点提供 **点亮（Spark `✦`）**、**浏览量统计**、**邮箱订阅入库** 与 **访客留言板** 能力：

- `api/stats.js` — `GET/POST /api/stats`（作品点亮数与按天去重的浏览量统计，含单访客限流）
- `api/subscribe.js` — `GET/POST /api/subscribe`（访客邮箱真实落库至 Redis Set `lumen:subscribers`）
- `api/guestbook.js` — `GET/POST /api/guestbook`（访客留言板，含 30 秒单 IP 冷却防刷）

开启方式：在 Vercel 项目后台进入 **Storage** 面板，一键创建免费的 **Upstash Redis** 并关联到 `lumen` 项目即可（会自动注入 `UPSTASH_REDIS_REST_URL` 和 `UPSTASH_REDIS_REST_TOKEN`）。本地开发未配置环境变量时会自动优雅降级为 `localStorage`。

## 开源协议

除非单个作品另有说明，项目代码均采用 MIT 协议开源。
