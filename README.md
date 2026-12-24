# H5 视频工具箱（手机版）

> 面向手机浏览器的 H5 视频增强用户脚本，由 AI 辅助生成，按需取用；不保证长期维护，改版适配可能滞后。

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

**安装** → **[📥 点击安装](https://raw.githubusercontent.com/Apingkk/h5-video-tools-mobile/main/h5-video-tools-mobile.user.js)**

> 点开只会显示脚本源码；装了 Violentmonkey / Tampermonkey 的浏览器会直接弹出安装确认。
> 没装的话先装脚本管理器：[Violentmonkey](https://violentmonkey.github.io/) · [Tampermonkey](https://www.tampermonkey.net/)

> v3.8.0 及更早的历史版本记录在旧仓库 [gh-star-tags 的 Releases](https://github.com/Apingkk/gh-star-tags/releases)；本仓库自 v3.8.1 起接管并独立发布。

<details open>
<summary><strong>功能</strong></summary>

面向手机触屏、完全不依赖键盘的视频增强。默认在 B站、YouTube、抖音、爱奇艺、优酷、芒果TV、腾讯视频、微博、AcFun、西瓜视频、头条、咪咕视频、虎牙、斗鱼、Twitch、TED、Vimeo、WeTV、Viu、myTV SUPER、TVBAnywhere、Netflix、Disney+、Prime Video、Max、Hulu、Dailymotion 等站点启用；其它站点（如各种 MacCMS 影视站）可在面板或菜单里一键加入启用列表。

</details>

<details open>
<summary><strong>适配表</strong></summary>

| 网站 | 地址 | UI 控件 | 集数嗅探 |
| --- | --- | :---: | :---: |
| 港剧网 | https://gangjuwang.cn/ | ✅ | ✅ |

> ✅ 已适配 · ❌ 未适配。UI 控件 = 播放控件与手势接管（进度条 / 倍速 / 音量 / 全屏 / 画中画）；集数嗅探 = 自动解析同一部剧的分集与线路。

</details>

<details open>
<summary><strong>自动启用（未列入白名单的站点）</strong></summary>

未在白名单里的站点，脚本不再直接退出：挂上「在此站点启用」和「▶ 立即在此页启动 H5 视频工具箱」两个菜单后进入**轻量探测**（事件驱动：页面 `play` / `loadedmetadata` / `load` 时才检查，另有约 45 秒的兜底轮询，页面隐藏时暂停），一旦发现页面存在播放器就自动启动工具箱 —— `<video>` 元素宽 ≥ 120 高 ≥ 60、常见播放器容器（DPlayer / ArtPlayer / video.js / xgplayer / plyr / jwplayer / shaka / MacCMS `.mac-player` 等），或 ID/class/src 带 `player`/`video`/`hls`/`dash` 的 16:9 iframe。自动启用后吐司提示「已自动启用 · 菜单/悬浮球可用」，不写盘（刷新后按同样规则自动判断）。

> DRM（Widevine / PlayReady）保护的流媒体（如 myTV SUPER、Netflix）**不破解 DRM**：脚本不碰许可服务器、不提取解密密钥。这类站点走「控件接管」——流仍是站点受保护的原流，只是控件和手势换成我们的；截图会失败（画布被污染）、地址提取拿不到可用直链。DASH 清单 `manifest.mpd` 内置播放器放不了（需要 dash.js 且多数带 DRM），不会自动打开。

</details>

<details open>
<summary><strong>直链自动播放（默认开启）</strong></summary>

- 页面 URL 本身就是视频文件时（`.m3u8` / `.mpd` / `.ts` / `.m2ts` / `.mp4` / `.m4v` / `.flv` / `.webm` / `.mkv` / `.mov` / `.avi` / `.3gp` / `.m4a` / `.mp3` / `.aac` / `.ogg` / `.flac` / `.wav`），**直接启动内置播放器**，不受站点启用白名单限制（任何域名的直链都能播）。
- 在已启用的站点里，如果页面自己没有任何播放器（没有 `player_aaaa`、没有 `<video>`），但脚本从 `fetch` / `XHR` / 资源记录里嗅探到 `.m3u8` / `.mp4` / `.webm` / `.mov` / `.m4v` 直链，也会自动用内置播放器打开（最多尝试约 20 秒）。
- `.ts` 单文件会包一层 inline m3u8（`#EXTM3U … #EXT-X-ENDLIST`）交给 hls.js 拉流；`.m3u8` / `.mpd` 走 hls.js；其余格式直接 `video.src`。
- 面板「站点设置」里的「直链自动播放」开关、脚本菜单里的「开启/关闭直链自动播放」都可以关掉这个规则。

</details>

<details open>
<summary><strong>接管策略：优先只换控件，不换源</strong></summary>

`接管站点播放器`（默认开启）按下面顺序决定怎么接管：

1. **控件接管（优先，adopt）**——顶层文档里能找到可见的 `<video>`（宽 ≥ 120、高 ≥ 60）时，把站点自己的 `<video>` 搬进我们的播放器容器，隐藏站点播放器容器，用我们的控件和手势操作它。**站点原视频源（包括 blob:/MSE/DRM 流）原样保留**，清晰度切换、字幕、站点逻辑都不受影响。
   - 能解析到选集就解析（面板 / 选集宫格照常显示）；adopt 下点选集、下一集 = 跳转到该集页面（站点自己的路由），新页面自动重新接管。
   - 解析不到选集就只做一件事：把播放 UI 换成我们的。
   - 退出接管后 `<video>` 放回原位、样式还原、站点 UI 恢复；站点换集重建 `<video>` 时自动重新接管。
2. **直链换源（没有可接管的顶层 `<video>` 时）**——例如播放器在 iframe 里、或页面用 `player_aaaa` / `player_data` 提供直链时，才把站点播放器整个换掉、用内置 `<video>` + hls.js 播直链。

B站 / YouTube / 抖音 保留站点原生播放器，不走接管。

</details>

<details open>
<summary><strong>直链换源接管（播放器在 iframe 里 / 无顶层 video 时）</strong></summary>

在能拿到直链的站点（MacCMS 类影视站，页面带 `player_aaaa` / `player_data`），脚本**把站点播放器整个换掉**：

- 站点原播放器容器加 `.h5mt-taken`（`visibility: hidden`），原控件的播放按钮、进度条全部不再显示。
- 我们的播放器（自带 `<video>` + hls.js + 控制条 + 选集）**锚定在原播放器的位置上**（`topRect` / `findStage` 取容器矩形，`resize` / `scroll` / 轮询同步），页面布局不变。
- 站点播放器若是**跨域 iframe**（如 `#skrplayer`），同样能被识别为舞台：把 iframe（或容器）当锚点，接管时把 iframe 的 `src` 换成 `about:blank` 停掉站点播放器免得双声道，退出接管时恢复原 `src`。
- 顶栏：标题（`vod_name · 线路名 · 第N集`）、选集、⋮ 更多（按钮 46px 大号触控区，离屏幕边缘留 16px）。播放器内不设退出按钮。
- 中央三键：⟲10 快退 10 秒、▶/❚❚ 播放暂停、⟳10 快进 10 秒。
- 底栏：当前时间、进度条、总时长；右下 `倍速` / `HD`（有清晰度时出现）/ 画中画图标 / 裁剪图标 / 全屏图标。
- **清晰度**：底栏按钮文字直接显示当前分辨率（如 `576P`、`1080P`，取 hls.js 当前档位高度或 `videoHeight`，拿不到才回退显示 `HD`）；内置 hls.js 播放时列出 hls.js 的清晰度档位，直接切换；控件接管（站点自己的 `<video>`）时脚本会找站点自己的画质按钮（文案含 清晰度 / 畫質 / 画质 / quality / resolution 的按钮或菜单）→ 点开读取选项 → 在我们的「清晰度」面板里列出来（自动 / 低 / 中 / 高 / 高清 之类），点哪项就替你去点站点那一项。站点没有可读的清晰度选项时按钮隐藏。
- **画面比例**：底栏裁剪图标（或 ⋮ 更多里的「画面比例」）弹出 适应 / 裁剪铺满 / 拉伸 / 16:9 / 4:3。
- **音量条**：底栏左侧一条紧凑的横条（最大宽 150px）：喇叭图标点按静音，滑条拖动调音量；窗口和全屏共用同一条控制栏，全屏时同样可用。
- 更多面板（⋮）：底部抽屉，标题栏有 ✕，点抽屉外的遮罩也能关闭；内容为 **当前视频信息**、画面比例（适应 / 裁剪铺满 / 拉伸 / 16:9 / 4:3）、清晰度、后台播放（画中画）、退出接管。
- **当前视频信息**：列出 播放地址（抓到 m3u8/mp4 直链就显示直链，抓不到时回退为当前网页地址）、地址来源、blob 流地址（MSE/DRM 页面才有）、网页地址、视频标题、清晰度（hls 档位或 `videoHeight`）、分辨率、播放格式（M3U8/MP4 等，blob 则显示「MSE / blob」）、编码、时长、当前进度、倍速、音量、接管模式、线路、站点画质按钮。**播放地址 / blob 流地址两行右侧各有「复制」按钮**；底部有「复制全部信息」「返回」。
- 选集面板：全屏宫格，右上 ✕ 或点空白处关闭。
- 退出接管：⋮ 更多面板最下方的「退出接管（恢复站点播放器）」。退出后站点原播放器恢复显示，右侧出现「▶」圆钮可随时重新接管（带安全区偏移，横竖屏都可见）。
- 控件在播放 3.2 秒后自动淡出，点画面唤出；暂停时保持常显；选集或更多面板打开时不隐藏。
- 播放器手势绑在整块播放器容器上（不只在 `<video>` 上），全屏 / 有黑边 / 触点在空白处同样生效。
- 面板「站点设置」里可以打开 / 关闭「接管站点播放器」。

</details>

<details open>
<summary><strong>其它能力</strong></summary>

- **内置播放器（我们就是原生播放器）**：点面板「▶ 内置播放器」弹出全屏自建播放器（进度条、播放/暂停、±10s、倍速、全屏、旋转、选集），不再受站点播放器 UI 限制。控制条和顶栏播放几秒后自动隐藏，点画面任意处唤出 / 隐藏；暂停时保持常显。
  - 自动识别 MacCMS 站点的 `player_aaaa` / `player_data`（`url` 直链 m3u8/mp4、`url_next` 下一集、`vod_data.vod_name` 标题）。
  - 非 MacCMS 站点：取 `<video>.currentSrc` 直链或用抓到的媒体地址（媒体地址列表里每条都有「内置播放」）。
  - m3u8 用 hls.js 播放（从 3 个 CDN 懒加载：npmmirror → jsdelivr → unpkg，失败自动切换），不支持时退回浏览器原生 HLS。
- **播放进度记忆**：按「站点 + 剧集 id + 线路 + 集数」记录每集看到的位置，下次打开自动续播（片尾 3 秒内不记，30 天过期，播完自动清除）。
- **选集 / 线路**：不依赖固定容器 class —— 先扫 40 多个常见主题选集容器（`.pbs-vod-player__eps-list`、`.stui-play__list`、`.play-content .play-item`、`ul.playlist`、`[class*="episode"]`、`[class*="playlist"]`、`[class*="ji-list"]` …），容器没命中就直接整页扫 `a[href]`，按 URL 里的剧集 id / 线路 sid 归到同一部剧，再把同一部剧的链接按 sid 分组得到「线路」列表（线路名取自页面的线路 tab 的 `title`/文字）。当前 URL 没有 id 时取全页出现最多的 id 作为目标；上/下集、展开/收起、排序等导航链接与空 `href`、`javascript:` 链接会被剔除，线路 tab 的链接只用来取线路名不算一集。支持 `/vod/play/id/259/sid/1/nid/1.html`、`/play/10161-1-1.html`、`/vodplay/294406-5-1/`、`?id=&sid=&nid=` 等格式。选集面板顶部是一排线路按钮，点线路即切到该线路的分集；播放中切线路会 `fetch` 新线路同一集继续播放。分集以宫格列在面板和播放器里；点了直接 `fetch` 目标页解析 `player_aaaa` 换流，不刷新整页，成功后 `history.replaceState` 同步地址栏（失败自动退化为普通跳转）。播完自动下一集。
- **叠加控制条（可选，默认关闭）**：给不开接管模式的站点用，贴着你正在看的 `<video>` 底边：左侧 ▶ + 当前时间，中间进度条 + 总时长，右侧倍速、⛶ 全屏、⋯ 更多。开启后才隐藏原生控件；默认关闭以免与站点自己的控件重叠。
  - 点画面任意处切换控制条显示 / 隐藏；播放 3.2 秒后自动淡出，暂停时保持常显；拖动进度时不会误隐藏。
  - 控件条坐标做了 iframe 穿透换算（`frameElement` 累加偏移），播放器在 iframe 里也不会错位。
- **悬浮球（默认关闭）**：可拖动、记住位置；在面板里或菜单里打开，点开是面板（内置播放器、播放/暂停、±5s、全屏、网页全屏、画中画、截图、下一集、倍速 ±0.1 并记忆、缩放 / 重置 / 裁剪填充、选集、媒体地址、站点设置）。悬浮球按钮做了事件拦截，点它不会再穿透触发站点自己的按钮（抖音画中画按钮）。
- **播放器手势**（接管播放器 / 内置播放器内）：

| 手势 | 作用 |
| --- | --- |
| 单击画面 | 显示 / 隐藏控件 |
| 双击画面 | 播放 / 暂停 |
| 左右滑动 | 拖动进度（滑动距离换算为时间，显示预览时间） |
| 左半屏上下滑 | 调节画面亮度（`filter: brightness`） |
| 右半屏上下滑 | 调节音量 |
| 长按 400ms | 2x 速播放，松手恢复 |
| 双指捏合 | 1–4 倍缩放画面 |

- **普通站点（非接管）双击手势**：双击视频左 1/3 快退 5s、中间切网页全屏、右 1/3 快进 5s（YouTube、抖音不拦截，交给原生双击）。
- **双指捏合**：1–4 倍缩放 + 平移，横屏旋转后手势方向自动换算。
- **网页全屏自动横屏**：竖屏进入网页全屏时用 CSS 把播放舞台旋转 90° 呈横屏，物理转到横屏后自动回正；并尝试 `screen.orientation.lock('landscape')`。
- **视频查找兼容 iframe / Shadow DOM**：会递归扫描同源 iframe 与开放的 shadowRoot（MacCMS 这种把播放器塞进 iframe 的站点也能识别）。
- **媒体地址**：`document-start` 钩 `fetch` / `XMLHttpRequest.open`，Resource Timing 兜底，B站额外解析 `__playinfo__`；每条可复制 / 打开 / 内置播放 / 下载（B站自动带 Referer）。
- **站点开关**：默认白名单 + 自定义启用 / 排除列表；未启用站点只注册一个「在此站点启用」菜单，之后立刻退出，零注入。
- **零外链依赖**：Vue / jQuery 都不需要，UI 全在 Shadow DOM 里与站点样式隔离。

</details>

<details open>
<summary><strong>安装</strong></summary>

- 点这里安装 → **[📥 安装 H5 视频工具箱（手机版）](https://raw.githubusercontent.com/Apingkk/h5-video-tools-mobile/main/h5-video-tools-mobile.user.js)**

</details>

<details open>
<summary><strong>已知限制</strong></summary>

- YouTube 是 MSE 流，拿不到直链，内置播放器只能用抓到的非 blob 地址；下 YouTube 用 yt-dlp。
- `.m3u8` 通过「媒体地址 → 下载」只能拿到播放列表文本；B站 DASH 是音视频分离两轨，需自行合并。
- 截图对 MSE 播放（B站 / YouTube）通常可用；跨域直链 mp4 无 CORS 时 canvas 会被污染并提示失败。
- 内置播放器播放跨域 m3u8 依赖 hls.js；三个 CDN 全被墙时只能等原生 HLS（iPhone Safari 可以，安卓 Chrome 不行）。
- 选集解析对 MacCMS 类站点开箱即用；B站 / YouTube 等多线路站点仍用站点自带的选集。
- 播放器手势仅在「接管播放器」与「内置播放器」内生效；普通站点（叠加控制条）只支持双击手势与捏合缩放。
- 画中画、投屏、后台播放依赖浏览器能力，Chrome / Edge 手机版不支持时可忽略该按钮。
- 部分 MacCMS 主题会把 `player_aaaa.url` 混淆（`encrypt=1/2`：base64、base64 后再 urlencode），脚本会自动解码；若遇到其它加密方式只能退回站点自带的 iframe 播放器。
- 跨域 iframe 内部无法读取，拿不到直链时只能放弃接管（不会破坏页面）。
- 站点若改版换了播放器容器的 class（当前优先 `#pbs-mac-player-host`、`.pbs-vod-player`、`.mac-player`），会自动回退到 `findStage(video)` 的父级几何匹配。

</details>

---

## 更新说明

每个版本的改动都记录在 [Releases](https://github.com/Apingkk/h5-video-tools-mobile/releases) 页面（含更新日志与可下载的 `.user.js` 附件），本 README 只描述当前功能，不再逐条罗列更新。

## 声明

- 脚本为本人自用，由 AI 辅助生成，代码供参考，按现状提供。
- 不采集、不上传任何信息。

## License

MIT（见 [LICENSE](LICENSE)）
