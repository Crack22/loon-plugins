# 許諾的 Loon 插件合集

許諾自用的 Loon 插件合集：每日签到、去广告、BoxJs 订阅、图标库，全部亲测可用。

> 提示：Loon 里更新插件不会刷新插件的标题和描述，更新后请删除插件再重新导入。

## 目录结构

```text
loon-plugins/
├── loon-*/            # 插件：每个插件一个文件夹（.plugin + 脚本）
├── boxjs.json         # BoxJs 统一订阅：許諾自用应用
├── boxjs-leguan.json  # BoxJs 独立订阅：乐观专用
├── boxjs-checkins.json # BoxJs 独立订阅：許諾签到合集（135 个签到）
├── loon-fmz/          # 許諾签到合集：87 个插件
├── loon-import/       # 重新启动项目：51 个新签到插件 + 27 个工具插件
├── icons/             # 图标与图标库
├── docs/              # 使用指南
└── actions/           # GitHub Actions 云端签到脚本
```

## 插件

| 插件 | 功能 | 定时 | 安装 |
| --- | --- | --- | --- |
| 步道乐跑 · 全量去广告 | 去除步道乐跑广告 | — | [一键安装](https://raw.githubusercontent.com/Crack22/loon-plugins/main/loon-bdlp/BudaolepaoAD.plugin) |
| WPS Office 每日签到 | WPS 每日签到领会员 | 10:00 | [一键安装](https://raw.githubusercontent.com/Crack22/loon-plugins/main/loon-wps/WPSCheckin.plugin) |
| 大蓝树每日签到 | 大蓝树每日签到 | 08:30 | [一键安装](https://raw.githubusercontent.com/Crack22/loon-plugins/main/loon-dalanshu/DalanshuCheckin.plugin) |
| 蜗牛每日签到 | 蜗牛 4K 每日签到，+10 积分 | 09:00 | [一键安装](https://raw.githubusercontent.com/Crack22/loon-plugins/main/loon-woniu/WoNiuCheckin.plugin) |
| 七日杀每日签到 | 七日杀中文网每日签到 | 08:30 | [一键安装](https://raw.githubusercontent.com/Crack22/loon-plugins/main/loon-7risha/7risha.plugin) |
| ChilledMelon 每日签到 | ChilledMelon 每日签到，+5~20 积分 | 09:00 | [一键安装](https://raw.githubusercontent.com/Crack22/loon-plugins/main/loon-chilledmelon/ChilledMelonCheckin.plugin) |
| 微博超话签到 | 微博每日签到 + 所有超话全部签到，无打卡 | 09:00 | [一键安装](https://raw.githubusercontent.com/Crack22/loon-plugins/main/loon-weibo/WeiboChaohuaSignin.plugin) |
| 乐蛙每日签到 | EmbyPulse 乐蛙每日签到，+100~120 积分 | 09:00 | [一键安装](https://raw.githubusercontent.com/Crack22/loon-plugins/main/loon-embypulse1/EmbyPulseTaotuCheckin.plugin) |
| 乐观每日签到 | EmbyPulse 乐观每日签到，+90~130 积分 | 09:00 | [一键安装](https://raw.githubusercontent.com/Crack22/loon-plugins/main/loon-embypulse2/EmbyPulseDijiaCheckin.plugin) |
| 夸克每日签到 | 夸克网盘 + 夸克浏览器每日签到领容量 | 09:00 | [一键安装](https://raw.githubusercontent.com/Crack22/loon-plugins/main/loon-quark/QuarkCheckin.plugin) |
| 网易云音乐每日签到 | 网易云音乐每日签到，+2 成长值 | 09:00 | [一键安装](https://raw.githubusercontent.com/Crack22/loon-plugins/main/loon-netease/NetEaseCheckin.plugin) |
| X 网页版会员标签页 | X 网页版会员标签页 | — | [一键安装](https://raw.githubusercontent.com/Crack22/loon-plugins/main/loon-x/XWebEnhance.plugin) |
| lume 相机 | Lume 相机 VIP 验证响应修改 | — | [一键安装](https://raw.githubusercontent.com/Crack22/loon-plugins/main/loon-lume/LumeCamera.plugin) |
| 同步 Git Secrets | 把 BoxJs 里的签到账号同步到 GitHub Secrets | 手动 | [一键安装](https://raw.githubusercontent.com/Crack22/loon-plugins/main/loon-gh-sync/GitHubSecretsSync.plugin) |
| NetECG 流量心电图 | 把 Loon 运行模式 / 策略组 / 选中节点上报给 Scripting 的 NetECG 页面，并回传实时网速做高速提醒（配套 Scripting 心电图组件） | 每 15 秒 | [一键安装](https://raw.githubusercontent.com/Crack22/loon-plugins/main/loon-netecg/NetECG.plugin) |

安装方法：点「一键安装」打开插件文件，复制地址栏链接，在 Loon 里用「从链接导入」粘贴即可（GitHub 页面不支持直接跳到 Loon）。

## NetECG 流量心电图

配套的 Scripting 组件（手机流量「心电图」：三尺寸组件 + 锁屏实时活动 + 实时主页面 + Loon 桥接）也放在本仓库 `loon-netecg/` 里：

- **Loon 插件**：[loon-netecg/NetECG.plugin](https://raw.githubusercontent.com/Crack22/loon-plugins/main/loon-netecg/NetECG.plugin) · [一键安装（打开 Loon）](https://www.nsloon.com/openloon/import?plugin=https%3A%2F%2Fraw.githubusercontent.com%2FCrack22%2Floon-plugins%2Fmain%2Floon-netecg%2FNetECG.plugin)
- **Scripting 组件**：[loon-netecg/NetECG-0.1.1.zip](https://raw.githubusercontent.com/Crack22/loon-plugins/main/loon-netecg/NetECG-0.1.1.zip) · [一键导入 Scripting](https://www.scripting.fun/import_scripts/?urls=%5B%22https%3A%2F%2Fraw.githubusercontent.com%2FCrack22%2Floon-plugins%2Fmain%2Floon-netecg%2FNetECG-latest.zip%22%5D) · 官网 https://crack22.github.io/scripting/netecg/
- **截图**：[loon-netecg/preview.png](https://raw.githubusercontent.com/Crack22/loon-plugins/main/loon-netecg/preview.png)（效果示意 · 示例数据）

用法：在 Scripting 打开 NetECG 点「开始监测」（想锁屏看就打开「锁屏实时活动」），本页本地桥接 `127.0.0.1:18960` 保持开启；再在 Loon 导入并启用上面的插件，15 秒内 NetECG 页面与大号组件会显示「Loon 在线 · 分流 · 策略节点」。在 NetECG 页面「Loon 联动」里可以点选 / 手填要显示哪个策略组（全球策略 / 节点选择 / 油管视频…），页面和大号组件会跟着你在 Loon 里的选择变（换组会立即补报一次）。插件参数 `threshold`（KB/s）> 0 时，上下行合计超过阈值会发通知，点通知跳回 Scripting 看实时波形。

> Loon 的脚本 API 不暴露系统流量计数，上下行数据来自 Scripting 读取的 iOS 网卡计数（`getifaddrs` 的 `ifi_ibytes / ifi_obytes`，整机所有 App）；Loon 插件负责状态上报与高速提醒联动。

签到类插件支持多账号：Cookie 和账号密码二选一，Cookie 过期时有账号密码会自动重新登录。Cookie 和密码只保存在手机本地，不会上传。

## 許諾签到合集

把签到类任务全部转成 Loon 插件，共 135 个（京东、爱奇艺、哔哩哔哩、腾讯视频、百度贴吧、QQ 音乐、喜马拉雅、美团、饿了么、顺丰、携程、芒果 TV……）。这里提供插件外壳和 BoxJs 设置；只在 Loon 本地跑，不进云端。每个带抓取的插件都有「去抓取」手动按钮（Loon → 脚本里点一下，点通知打开抓取页）和设置里的抓取开关。

完整列表：[docs/xunuo-checkins.md](docs/xunuo-checkins.md)

## BoxJs 订阅

| 订阅 | 内容 | 导入 |
| --- | --- | --- |
| 許諾自用应用 | 92 个应用：上面全部签到插件 + 工具 + 同步 Git Secrets | https://raw.githubusercontent.com/Crack22/loon-plugins/main/boxjs.json |
| 乐观专用 | 乐观每日签到 + 同步 Git Secrets（可分享给别人用） | https://raw.githubusercontent.com/Crack22/loon-plugins/main/boxjs-leguan.json |
| 許諾签到合集 | 135 个签到应用，详见 [docs/xunuo-checkins.md](docs/xunuo-checkins.md) | https://raw.githubusercontent.com/Crack22/loon-plugins/main/boxjs-checkins.json |

乐观专用完整使用指南：[docs/leguan-guide.md](docs/leguan-guide.md)

## 图标库

| 图标库 | 内容 | 链接 |
| --- | --- | --- |
| 許諾图标合集 | 16 个图标库合并，5375 个图标，每天 06:00 自动更新 | https://raw.githubusercontent.com/Crack22/loon-plugins/main/icons/icons-merged.json |
| 許諾 BoxJs 图标 | 本仓库全部 BoxJs 图标，159 个图标，每天 06:00 自动更新 | https://raw.githubusercontent.com/Crack22/loon-plugins/main/icons/icons-boxjs.json |

图标库来源在 [icons/sources.json](icons/sources.json) 里，改它就能增减图标库。`icons/zishi-cs.json` 是 LovedGM 图标库的原样备份，不参与合并。

## 致谢

### 图标库来源

<details>
<summary>16 个图标库（点击展开）</summary>

- [TheMagic-Icons](https://github.com/Twoandz9/TheMagic-Icons) — Twoandz9
- [Quremini / QureColor / QureColor-All](https://github.com/Koolson/Qure) — Koolson
- [mini / miniColor / Color+](https://github.com/Orz-3/mini) — Orz-3
- [Sakura](https://github.com/baiitang/Sakura) — baiitang
- [Semporia](https://github.com/Semporia) — Semporia
- [EDC Airport](https://github.com/erdongchanyo) — erdongchanyo
- [Cute](https://github.com/tugepaopao) — tugepaopao
- [Catcat](https://github.com/Yuanxsxs) — Yuanxsxs
- [lige](https://github.com/lige47) — lige47
- [PVSZ](https://github.com/shoujiqiyuan) — shoujiqiyuan
- [wool_scripts 图标](https://github.com/fmz200/wool_scripts) — fmz200
- 第三方 BoxJs 订阅图标（本仓库 icons/icons-third-party-boxjs.json，从 24 个第三方 BoxJs 订阅收集）

</details>

## License

[MIT](LICENSE)
