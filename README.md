# 🎉 Party Hub · 跨年派对游戏大厅

面向 **安卓 Pad（主屏）+ 安卓 / iPhone 手机（网页扫码加入）** 的自托管聚会游戏中心，覆盖 **1~8+ 人** 玩法。采用 **单入口一体化网关（模式 A）**，宿主机仅需暴露 `127.0.0.1:8091`。

---

## 一、快速部署（NAS / Linux 服务器）

生产目录：`/vol1/party-hub`

```bash
cd /vol1
git clone <你的仓库地址> party-hub
cd /vol1/party-hub

# 首次构建并后台启动（总内存上限 832MB：gateway 64m + hub-api 128m + arcade 384m + werewolf 256m）
docker compose up -d --build

# 查看状态与健康检查
docker compose ps
curl -I http://127.0.0.1:8091/
```

Cloudflare Tunnel 路由指向：
* `https://party.141209.xyz` → `http://localhost:8091`（开启 WebSocket，`httpReadTimeout: 3600s`）

---

## 二、路由与容器规划

| 路径 | 后端/载体 | 内存上限 | 说明 |
| :--- | :--- | :--- | :--- |
| `/` | `gateway` (`nginx:1.27-alpine`) | 64MB | 跨年派对大厅（暖金红/暗黑霓虹双皮肤 + 全局房间条 + 筹码浮窗 + 动态二维码） |
| `/ledger/` | `gateway` (`nginx:1.27-alpine`) | — | 独立全屏麻将筹码 & 派对积分记账台（支持 1赢多付自摸、批量加减分、终局最优清算） |
| `/hub-api/` | `hub-api` (`node:20-alpine`) | 128MB | 聚会房间、轻量免登身份、昵称与全局筹码账本 API + Socket.IO（数据持久化到 `./data/store.json`） |
| `/games/party/` | 静态文件（0 额外内存） | — | 中文桌游工具箱（谁是卧底、行动代号、截码战、你比划我猜、大话王、两室一弹、捉鬼、发牌器） |
| `/games/wavelength/` | 静态文件（0 额外内存） | — | 波长 / 心有灵犀（内置简体中文） |
| `/games/mini/` | 静态文件（0 额外内存） | — | 40+ 款 1~2 人单机/双人同屏 HTML5 小游戏（含桌上冰球、四子棋、点格棋等） |
| `/arcade/` | `arcade` (`node:20-alpine`) | 384MB | 大屏体感 5 合 1（木头人、摇晃拔河、道具赛车、黄金矿工、坦克大战），已适配 `/arcade/` 子路径与 Socket.IO 25s 心跳 |
| `/werewolf/` | `werewolf` (`node:18-alpine`) | 256MB | 中文全自动狼人杀，已适配 `/werewolf/` 子路径、动态域名二维码与 Socket.IO 25s 心跳 |

> **关于《行动代号（联机版）》说明**：`static-games/party/codenames.html` 为纯前端实现，通过外网 PeerJS 公共信令服务器进行 P2P 点对点翻牌同步，**不在 NAS 上占用任何后端容器与内存**，但游玩时需要设备可访问外网。

---

## 三、试玩后一键筛选游戏

无需改代码或重新构建镜像！直接编辑 `hub/games.json`，将不想保留的游戏改为 `"enabled": false`，刷新网页即生效：

```json
{
  "id": "party-zhuogui",
  "enabled": false
}
```

---

## 四、本地快速预览（无需 Docker）

在本地开发机可直接运行静态预览脚本查看大厅皮肤与全部纯静态游戏：

```bash
python preview_local.py
# 浏览器打开 http://127.0.0.1:8091/
```

---

## 五、开源项目出处与许可（Licenses）

本项目完整保留上游开源仓库许可证（详见 `LICENSES/` 目录）：

1. **大屏多人派对游戏合集（5合1）**：[Textloding/party-games](https://github.com/Textloding/party-games) — MIT License (`LICENSES/arcade-LICENSE.txt`)
2. **中文线下聚会小游戏工具箱**：[Shayne-Gao/party_games](https://github.com/Shayne-Gao/party_games) — 源码出处见 `static-games/party/README.md`
3. **波长 / Wavelength**：[furkankoykiran/wavelength](https://github.com/furkankoykiran/wavelength) — MIT License (`LICENSES/wavelength-LICENSE.txt`)
4. **中文全自动狼人杀**：[xiong35/werewolf](https://github.com/xiong35/werewolf) — MIT License (`LICENSES/werewolf-LICENSE.txt`)
5. **HTML5 迷你游戏合集**：[spsokhi/mini-games](https://github.com/spsokhi/mini-games) — 源码出处见 `static-games/mini/README.md`
6. **QRCode.js**：[davidshimjs/qrcodejs](https://github.com/davidshimjs/qrcodejs) — MIT License (`hub/vendor/qrcode.min.js`)
