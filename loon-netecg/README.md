# NetECG 流量心电图 · Loon 桥接

把 Loon 的运行模式 / 策略组 / 选中节点上报给 Scripting 的 NetECG 页面（本地 `127.0.0.1:18960`），并把 Scripting 测得的实时上下行速度带回来做高速提醒。配套的 Scripting 组件 zip 也在本目录。

## 文件

| 文件 | 用途 |
| --- | --- |
| `NetECG.plugin` | Loon 插件（每 15 秒 + 网络变化时上报；参数 `port` / `threshold` / `script_name`） |
| `netecg-bridge.js` | 插件调用的脚本（兼容旧语法字符串参数与对象参数） |
| `NetECG-0.1.2.zip` / `NetECG-latest.zip` | 配套 Scripting 组件 v0.1.2（流量心电图：三尺寸 + 锁屏实时活动 + 主页面；支持 iPhone 与 Scripting for Mac，修复 iOS 读不到网卡计数、支持选 Loon 策略组） |
| `preview.png` | 组件效果示意（示例数据，非真机截图） |

## 安装

1. **Scripting 组件（iPhone 或 Mac 版 Scripting）**：导入 `NetECG-latest.zip`（或 [一键导入](https://www.scripting.fun/import_scripts/?urls=%5B%22https%3A%2F%2Fraw.githubusercontent.com%2FCrack22%2Floon-plugins%2Fmain%2Floon-netecg%2FNetECG-latest.zip%22%5D)），打开 NetECG 点「开始监测」，保持页面打开（或在页面里打开「后台保持」）。
2. **Loon 插件**：在 Loon 中从链接导入
   `https://raw.githubusercontent.com/Crack22/loon-plugins/main/loon-netecg/NetECG.plugin`
   或打开 [一键安装](https://www.nsloon.com/openloon/import?plugin=https%3A%2F%2Fraw.githubusercontent.com%2FCrack22%2Floon-plugins%2Fmain%2Floon-netecg%2FNetECG.plugin)，启用「NetECG 流量心电图 · Loon 桥接」。
3. 15 秒内 NetECG 页面和大号组件会出现「Loon 在线 · 分流 · 策略节点」。在 NetECG 页面「Loon 联动」里点选 / 手填要显示哪个策略组（如 全球策略、节点选择、油管视频），页面与大号组件就跟着 Loon 里该组的当前选中项变化（换组会立即补报一次）。插件参数 `threshold`（KB/s）> 0 时，上下行合计超过阈值发通知（30 秒节流）。

## 说明

Loon 的脚本 API 不暴露系统流量计数，上下行数据来自 Scripting 读取的 iOS 网卡计数（`getifaddrs` 的 `ifi_ibytes / ifi_obytes`，整机所有 App）；Loon 插件负责状态上报与高速提醒联动。官网：https://crack22.github.io/scripting/netecg/ ，源码：https://github.com/Crack22/scripting/tree/main/widgets/NetECG 。
