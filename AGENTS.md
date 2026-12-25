# h5-video-tools-mobile 项目

手机浏览器 H5 视频工具箱用户脚本（单个脚本，独立仓库）。v3.8.0 之前的历史版本在旧仓库 `gh-star-tags` 的 Releases 里。

## 目录

- `h5-video-tools-mobile.user.js`：唯一脚本，零外部依赖，UI 在 Shadow DOM 内
- `README.md`、`LICENSE`（MIT）、`.gitignore`

## 版本号约定

- 只能递增，格式 `主.次.修订`（如 `3.8.1`）。
- **小改动 / 修复 / 微调**：只累加最后一位，`3.8.1` → `3.8.2`。
- **大功能加入**：进位到第二位，`3.8.1` → `3.9.0`（修订位归零）。
- 每个版本都发布 GitHub Release：tag 规则 `v<版本>`（如 `v3.8.1`），附件为 `h5-video-tools-mobile.user.js`。
- 只保留最新版脚本，不留副本、不建 archive 目录。

## README 与更新日志

- README 只写「当前功能说明」，功能描述保持当前状态；章节和子节用 `<details open><summary>` 折叠。
- 首页带**适配表**：网站名 + 地址 + `UI 控件` / `集数嗅探` 两列，✅ 已适配 / ❌ 未适配。
- 更新说明只写在 GitHub Releases 里。
- 更新日志写法：写「做了什么」，用 新增 / 修复 / 改进 / 优化 / 移除 客观表述；不复述聊天过程、不写谁提的需求。

## 当前策略（改代码前先看）

1. **接管优先级**：`tryAutoTakeover()` —— 顶层有可见 `<video>` 就 `startAdopt()`（只换控件、不换源）；没有才用 `player_aaaa` 直链 `startTakeover()`（换源，hls.js）；B站/YouTube/抖音不接管。
2. **接入流程**：白名单站点 / 直链页面直接 `boot()`；未白名单站点只注册两条菜单（「在此站点启用」「立即在此页启动」），零注入、**不自动探测启动**（页面背景视频会被误判成播放器）。
2.5. **样式注入**：`ensureHost()` 用 `makeSheet()` 走 Constructable Stylesheet（`adoptedStyleSheets`），失败才回退 `<style>`；严格 CSP 站点也能显示。
3. **直链自动播放**：页面 URL 是媒体文件直接开内置播放器；已启用站点嗅探到可播直链且页面没有播放器时自动开。
4. **DRM/MSE 不破解**：只换控件，不碰许可服务器和密钥；`manifest.mpd` 不交给内置播放器。
5. **清晰度**：hls.js 档位 → `hls.currentLevel`；站点画质按钮 → 点开读选项 → 在自家面板列出来替用户点。

## 远程仓库

- GitHub：`https://github.com/Apingkk/h5-video-tools-mobile`（分支 `main`）
- raw：`https://raw.githubusercontent.com/Apingkk/h5-video-tools-mobile/main/h5-video-tools-mobile.user.js`
- 推送：`python3 /root/.config/gh_push_classic.py Apingkk/h5-video-tools-mobile main "<commit msg>" <files...>`
- 发布：`python3 /root/.config/gh_release_classic.py Apingkk/h5-video-tools-mobile <tag> "<标题>" <说明文件.md> <附件...>`
- Token：`/root/.config/gh_token_classic`（classic，`repo` scope）

## 约定

- 用户脚本为个人自用、AI 辅助生成，`@description` 结尾保留「｜AI 生成的自用脚本」，`@author` 为 `Eta (AI 生成)`。
- 每次改完先 `node --check`，交付前用本地页面 / jsdom 实测一遍，再推送发布。
