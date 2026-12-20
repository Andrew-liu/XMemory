<div align="center">
  <a href="https://github.com/Andrew-liu/XMemory">
    <img src="docs/images/logo.svg" width="96" height="96" alt="XMemeory Logo" />
  </a>
  <h1 align="center">XMemeory</h1>
  <p><strong>本地优先的桌面写作与创作资产工作区（Obsidian 兼容 · GitHub 私有同步）</strong></p>
  <p>灵感日历待办 · X 书签自动增量采集 · 长文选题与大纲 · 生财双币种台账 · 双向链接与全文搜索 · 和纸亮暗主题</p>
  <p>
    <a href="./ChangeLog.md"><img src="https://img.shields.io/badge/Version-0.8.1-b8412c?style=flat-square" alt="Version 0.8.1" /></a>
    <img src="https://img.shields.io/badge/Electron-44%20%7C%20React%2019-2e4a62?style=flat-square" alt="Electron 44 | React 19" />
    <a href="#下载与安装"><img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20(arm64)-1e293b?style=flat-square" alt="Platform Windows | macOS (arm64)" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-0f172a?style=flat-square" alt="MIT License" /></a>
  </p>
  <p>
    <a href="#产品预览">产品预览</a> |
    <a href="#核心功能">核心功能</a> |
    <a href="#四个工作区">四个工作区</a> |
    <a href="#下载与安装">下载与安装</a> |
    <a href="#开发与构建">开发与构建</a> |
    <a href="#数据与隐私">数据与隐私</a> |
    <a href="#开源协议与参与贡献">开源协议</a>
  </p>
</div>

## 产品预览

<p align="center">
  <a href="./docs/images/xmemory-demo.mp4">
    <img src="docs/images/xmemory-demo.webp" width="100%" alt="XMemory v0.8.1 商业宣传片预览" />
  </a>
</p>
<p align="center">
  <sub>自动播放宣传片精华预览 · <a href="./docs/images/xmemory-demo.mp4">点击观看完整 720p HD 带声宣传视频（xmemory-demo.mp4，含配乐与音效）</a> · 演示界面均来自合成资料库</sub>
</p>

> **本地优先、数据自主** — 所有正文与台账均直接保存为标准 Markdown 文件，可用 Obsidian 或任意编辑器打开；**0** 内置云端服务、**0** 账号体系、**0** 遥测数据收集；GitHub Token 仅通过系统凭据能力在本机加密保存，仅在你主动配置私有仓库后双向同步。

---

## 界面画廊

<table>
  <tr>
    <th width="50%">记忆阅读 · X 书签自动沉淀</th>
    <th width="50%">长文选题 · 大纲与正文同文档</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/memory.png" width="100%" alt="XMemeory 记忆阅读视图" />
      <p>按发布时间排列已采集的 X 书签与长文，原位保留配图与链接；支持列表/卡片视图切换、<code>@作者</code> 检索以及不完整条目自动/手动补采。</p>
    </td>
    <td>
      <img src="docs/images/topics.png" width="100%" alt="XMemeory 长文选题视图" />
      <p>将零散想法沉淀为独立选题，在同一篇文档中编写大纲与正文；未完成选题始终置顶，写完勾选划线并可随时续写或撤销。</p>
    </td>
  </tr>
  <tr>
    <th>全局搜索 · 关键词高亮与正文定位</th>
    <th>和纸暗色模式 · 对比度分级校准</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/search.png" width="100%" alt="XMemeory 全局搜索与正文定位" />
      <p>离线检索全部灵感、记忆、选题、生财与历史候选稿，按类型、作者、标签和日期组合筛选，点击结果直接滚动并高亮定位到正文位置。</p>
    </td>
    <td>
      <img src="docs/images/memory-dark.png" width="100%" alt="XMemeory 和纸暗色模式" />
      <p>提供和纸亮色、暗色与跟随系统三种模式；正文与标题内置思源宋体（离线打包），暗色模式针对正文与辅助信息进行对比度校准。</p>
    </td>
  </tr>
</table>

---

## 核心功能

- **灵感日历待办**：按周或按月查看每日想法，输入标题按 Enter 即可记录；每条灵感都是一条待办，支持勾选已使用、拖拽调整同日顺序或跨日期移动，未完成项留在当天不催办。
- **X 书签自动增量采集**：通过本机正式版 Google Chrome 独立 Profile 增量采集 X 书签（约每 3 小时一轮，夜间 1:00–8:00 暂停），保留正文、原图、短链还原与长文结构；内置每日/每轮额度、连续已存在提前停止、429 冷却退避与不完整记忆补采。
- **长文选题与所见即所得编辑**：基于 Tiptap 3 的富文本与 Markdown 源码一键切换，支持表格、链接、双向链接、笔记嵌入、一键清除格式、剪贴板直接贴图（双击放大 / 右键复制 / 邮件富文本复制）与单篇携带引用图片导出。
- **「生财」创作收入台账与报表**：支持 `CNY ¥` / `USD $` 双币种与自定义参考汇率折算，内置 `X工资`、`厂家商单`、`tutti商单`、`VPS分成`、`VPN分成` 及自定义分类；列表行内一键流转 `已确定 / 已完成 / 已到账`，实时聚合月度与年度统计报表。
- **Obsidian 兼容资料库与 GitHub 私有同步**：资料库根目录仅保留 `inspirations/`、`memories/`、`topics/`、`drafts/`、`incomes/` 与 `attachments/`，可直接作为 Obsidian Vault 打开；支持启动时与每 10 分钟增量双向同步、大仓库打包下载与分批提交、冲突并排对比与手动合并。
- **桌面端稳定运行与低开销索引**：支持托盘常驻、最小化可靠唤起、GPU/渲染进程异常监听与自动恢复、菜单/托盘一键「重新加载界面」及轻量本机诊断日志；本地 SQLite FTS5 索引按条目摘要差量更新并自动截断与瘦身 WAL。

---

## 四个工作区

| 工作区 | 用来做什么                     | 核心能力                                                     |
| ------ | ------------------------------ | ------------------------------------------------------------ |
| 灵感   | 每天随手记下一闪而过的想法     | 周/月日历、快速创建、勾选已使用、拖拽排序与跨日移动          |
| 记忆   | 把 X 书签沉淀成可检索的资料库  | 自动增量采集、长文与原图保存、不完整内容补采、按发布时间排序 |
| 选题   | 把一个长文想法写成完整文章     | 待写/已写完分组、大纲与正文同文档、随时续写与撤销完成        |
| 生财   | 记录每笔创作收入与月度/年度统计 | 双币种录入、已确定/已完成/已到账一键流转、月度与年度报表     |

<details>
<summary><b>展开查看各模块完整功能说明</b></summary>

### 灵感与选题
- 灵感默认按周展示，可切至整月；点击任意标题展开正文，已使用项勾选划线并可撤销。
- 选题按未完成优先排序，支持在同一篇 Markdown 文档中完成大纲构思与成文。
- v0.5.1 起移除了 AI 创作与模型配置；此前生成的候选稿仍保留在 `drafts/` 中，支持检索、编辑、返回原灵感与同步。

### 记忆与 X 书签采集
- 在设置中开启「在这台电脑上自动采集书签」后，默认只采新书签（连续 5 条已存在或单轮查满 30 条即停；连续 3 轮无新增自动退避至 6 / 12 小时）；需要补采历史老书签时可手动开启「回溯历史书签」，到底后自动关闭。
- 限额与风控保护：每日最多新增 60 条（其中长文 15 篇），每轮最多 20 条（回溯模式 30 条）；遇到 429 首次冷却 6 小时，同日再次限流冷却至次日 8:00。
- 采集使用独立 Chrome Profile，不读取日常 Chrome Cookie；不采集推文串、回复与引用推文正文，不下载视频文件（保留视频封面）。

### 生财收入台账
- 顶栏提供 `台账明细`、`统计报表`、`记一笔` 视图切换及美元参考汇率设置（默认 `1 USD = 7.20 CNY`）。
- 每笔收入保存为 `incomes/YYYY/YYYY-MM-DD 分类 - 事项.md`，金额以整数分/美分计算避免浮点误差；切换为 `已到账` 自动记录到账时间。

### 编辑器、搜索与私有同步
- 粘贴网页/聊天软件多行内容自动拆成独立段落（`Shift+Enter` 仍为段内换行）；支持外部编辑回读与冲突保留双方。
- GitHub 同步先拉取合并再上传，远端大仓库支持一次打包下载校验与分批建树提交；图片上传记录可跨轮续传。
- 应用私有数据（索引、元数据、删除标记、冲突、回收站、升级备份）全部位于 `.xmemeory/` 隐藏目录；从 0.6.x 升级首次启动会自动整库备份并迁移到 schemaVersion 2。

### 外观与桌面集成
- 支持关闭窗口驻留托盘（macOS 菜单栏）与安装版开机静默自启；最小化窗口可通过托盘图标、托盘菜单或应用菜单直接还原聚焦。
- 托盘与应用菜单提供「重新加载界面」（有未保存正文先走保存确认或另存恢复副本保护），主进程监控渲染/GPU 异常并记录不含用户数据的本机诊断日志 `diagnostics.jsonl`。

</details>

---

## 下载与安装

在 [Releases](https://github.com/Andrew-liu/XMemory/releases) 页面下载对应安装包，或按下方步骤从源码构建（源码通过 Git 版本标签发布）。

### Windows

- 系统要求：Windows 10 / 11 x64；本机数据目录 `%APPDATA%\xmemeory`（安装版与免安装版共用）。
- 安装方式：下载安装版 `XMemeory.Setup.<版本>.exe`，或下载免安装版 `XMemeory-<版本>-win-x64.zip` 完整解压后运行 `XMemeory.exe`。
- 说明：Windows 安装包与免安装包目前均未进行代码签名，首次运行可能触发系统 SmartScreen 提示。

### macOS (Apple Silicon)

- 系统要求：Apple Silicon（arm64），macOS 13 及以上；本机数据目录 `~/Library/Application Support/xmemeory`。
- 构建方式：在 macOS 上执行 `pnpm pack:mac` 生成 `.dmg` 或 `.zip`。
- 首次打开放行（包仅做临时签名 ad-hoc，未经过 Apple 公证）：
  1. 将 `XMemeory.app` 拖入「应用程序」，在访达中按住 `Control` 点击图标选「打开」；
  2. 或在「系统设置 → 隐私与安全性」底部点击「仍要打开」；
  3. 或在终端执行 `xattr -dr com.apple.quarantine /Applications/XMemeory.app`。

> **X 书签采集前置条件**：需要本机安装正式版 Google Chrome（macOS 位于「应用程序」目录）。

---

## 开发与构建

> 环境要求：**Node.js `^20.19.0` 或 `>=22.12.0`**，**pnpm 11**（`packageManager` 已锁定版本）。

### 安装与运行

```bash
# 安装依赖并下载 Electron 运行时
pnpm install
pnpm exec install-electron

# 开发模式（Electron 窗口 + 渲染端热更新）
pnpm dev

# 生产构建并运行
pnpm build
pnpm start
```

### 打包发布

```bash
# Windows 安装包（NSIS），输出至 release/
pnpm pack:win

# Windows 免安装目录，输出至 release/win-unpacked/
pnpm build
pnpm exec electron-builder --win --x64 --dir

# macOS Apple Silicon 安装包与 zip（需在 macOS 上执行），输出至 release/
pnpm pack:mac
```

> 两个平台的构建产物目前均未经开发者签名与公证；macOS 产物仅包含临时签名以保证包结构完整。

### 测试与验证

```bash
# 类型检查
pnpm typecheck

# 单元测试（Vitest）
pnpm test

# 真实 Electron 窗口专项测试（需先执行 pnpm build）
pnpm test:desktop           # 桌面主流程验收
pnpm test:topics            # 长文选题
pnpm test:calendar          # 灵感日历
pnpm test:memory            # 记忆阅读与排序
pnpm test:themes            # 和纸亮暗主题与对比度
pnpm test:recovery          # 单实例与退出恢复
pnpm test:window-recovery   # 最小化唤起、安全重载与渲染异常自动恢复
pnpm test:clean-exit        # 无编辑退出
pnpm test:migration         # 旧资料库自动升级为 Obsidian 兼容结构
pnpm test:income            # 生财双币种录入、状态流转与统计报表
pnpm test:perf              # 2000 条记忆性能阈值（Windows PowerShell 请先设 $env:XMEMEORY_PERF_ASSERT='1' 再运行 tsx tests/desktop-perf.ts）
```

`tests/` 目录下另有搜索定位、图片复制、同步缓存、冲突处理等专项，可通过 `pnpm exec tsx tests/<文件名>.ts` 运行；设置环境变量 `XMEMEORY_TEST_EXE` 指向打包后的 `XMemeory.exe` 即可对打包程序执行冒烟测试。Lint 工具尚未配置。

---

## 技术栈与项目结构

| 层级     | 选型                                                              |
| -------- | ----------------------------------------------------------------- |
| 桌面外壳 | Electron 44、electron-vite、electron-builder                      |
| 前端界面 | React 19、TypeScript、Tiptap 3 编辑器、Lucide 图标、思源宋体      |
| 本地数据 | Markdown 为权威正文（Obsidian 兼容），SQLite FTS5 为可重建差量索引 |
| 书签采集 | Playwright 连接本机正式版 Chrome 独立 Profile                     |
| 云端同步 | GitHub REST API（用户自配私有仓库双向同步）                       |
| 质量保障 | Vitest 单元测试 + Playwright 驱动的真实 Electron 窗口测试         |

```text
XMemory/
├── src/
│   ├── main/        # 主进程：本地资料库、SQLite 索引、窗口恢复、凭据、采集与同步
│   ├── preload/     # 受限 IPC 桥接
│   ├── renderer/    # 工作区界面与富文本/源码编辑器
│   └── shared/      # 主题、类型定义与共享纯逻辑
├── tests/           # Vitest 单元测试与真实 Electron 桌面专项测试
├── docs/images/     # README 截图与 Logo
├── Design.md        # 各版本详细设计方案
└── ChangeLog.md     # 各版本功能与验证记录
```

---

## 数据与隐私

- **纯本地 Markdown**：所有笔记与收入台账直接以标准 Markdown 存在本机资料库中，可随时迁移或用 Obsidian 打开。
- **零云端与零遥测**：不内置任何自有服务器或数据统计；只有你主动配置的 GitHub 私有仓库才会接收同步数据。
- **本机加密凭据**：GitHub Token 使用操作系统凭据加密保存于本机应用目录，不写入资料库，不参与同步。
- **可重建索引与无隐私日志**：删除 `.xmemeory/local/index.sqlite` 不会丢失任何内容，重启自动从 Markdown 重建；本机 `diagnostics.jsonl` 仅记录事件名与退出码等技术字段，不包含正文、路径或密钥。
- **升级自动备份**：旧版资料库升级前自动完整备份至 `.xmemeory/backup-<时间>/`，由用户确认后自行清理。

---

## 开源协议与参与贡献

本项目基于 **[MIT License](./LICENSE)** 开源（版权权利人署名待确认）。

- 问题反馈与建议：[GitHub Issues](https://github.com/Andrew-liu/XMemory/issues)
- 设计方案与演进：[Design.md](./Design.md) · [ChangeLog.md](./ChangeLog.md)
- 开发约定与规范：提交代码前请阅读 [AGENTS.md](./AGENTS.md)
