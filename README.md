# st-vault

适用于 **SillyTavern 1.19.1**（Termux 后端 + Android Chrome 手机竖屏前端）的轻量化角色卡与世界书冷仓库扩展。将暂不使用的 `.png` 角色卡与关联 `.json` 世界书物理移出酒馆扫描目录，平时彻底不可见，需要时再一键无损取回。

---

## 目录结构（单仓库双端一体）

本仓库直接放在 SillyTavern 的第三方扩展目录下，通过酒馆自带「扩展更新（`git pull`）」即可同时更新前端扩展与配套服务端插件：

```text
st-vault/
├── manifest.json             # SillyTavern 前端扩展清单（指向 frontend-extension/）
├── frontend-extension/
│   ├── index.js              # 前端扩展主体（#extensions_settings2 折叠入口 + 仓库弹窗）
│   └── style.css             # 沿用 --SmartTheme* 主题变量与手机竖屏触控样式
├── server-plugin/
│   ├── package.json          # ESM 模块标记
│   ├── manifest.json         # SillyTavern 服务端插件清单
│   ├── index.js              # 插件路由入口 (/api/plugins/st-vault/*)
│   └── lib/
│       ├── security.js       # 路径穿越防护、白名单校验、动态用户目录解析
│       ├── png-metadata.js   # 纯 JS PNG tEXt/zTXt/iTXt chara/ccv3 解析器
│       ├── vault-logic.js    # 世界书联动分析、全局/共用冲突检测、charLore 恢复逻辑
│       └── vault-service.js  # 文件物理迁移、index.json 原子读写、只读缩略图读取
├── tests/                    # 后端接口与纯逻辑单元测试（node:test）
└── README.md                 # 部署与更新说明
```

---

## 一、部署步骤（Termux + SillyTavern 1.19.1）

### 1. 开启 SillyTavern 服务端插件支持
编辑 `~/SillyTavern/config.yaml`，确保启用服务端插件：

```yaml
enableServerPlugins: true
```

### 2. 通过 SillyTavern 内置「安装扩展」安装（推荐）
1. 将本仓库推送到你的 GitHub（仓库名建议保持为 `st-vault`）；
2. 打开 SillyTavern → **扩展程序** → **安装扩展（Install Extension）**；
3. 填入你的 GitHub 仓库地址（例如 `https://github.com/<你的用户名>/st-vault`）并点击安装。

> 也可以在 Termux 中手动克隆：
> ```bash
> cd ~/SillyTavern/public/scripts/extensions/third-party
> git clone https://github.com/<你的用户名>/st-vault.git st-vault
> ```

### 3. 建立服务端插件软链接（仅需一条命令）
> SillyTavern 的「安装扩展」出于安全限制不会自动启用服务端插件，需在 Termux 中执行一次软链接（如果你的仓库名不是 `st-vault`，请把路径中的 `st-vault` 换成实际文件夹名）：

```bash
ln -sfn ~/SillyTavern/public/scripts/extensions/third-party/st-vault/server-plugin ~/SillyTavern/plugins/st-vault
```

### 4. 重启 SillyTavern 服务
在 Termux 中重启 `node server.js`（或 `bash start.sh`），刷新浏览器即可在「扩展程序」面板底部看到默认折叠的 **ST Vault** 抽屉。

---

## 二、卸载重装与 SillyTavern 大版本更新保障

所有冷仓库数据都保存在 SillyTavern **用户数据目录**下（`<userDirectories.root>/.st-vault/`，包含 `characters/`、`worlds/`、`index.json`），与扩展代码目录 `public/scripts/extensions/third-party/st-vault/` 以及软链接 `plugins/st-vault` **完全物理分离**。

- **卸载 / 删除扩展再重装**：删除扩展目录与软链接**不会删除** `.st-vault/` 中的任何角色卡、世界书或 `index.json`。重装扩展并重新执行上述软链接命令后，所有已收纳资产仍在原处，可立即继续管理与调用。
- **SillyTavern 大版本更新**：只要保留你的 `data/` 用户目录（与常规备份 `data/` 相同），更新或重装酒馆主体后 `.st-vault/` 依然完整保留。
- **零后台占用（平时完全“不存在”）**：
  - 无定时器、无轮询、无 `fs.watch` 文件监听、无服务端启动扫描，也**不会自动备份或复制任何角色卡 `.png` 与世界书 `.json`**（入仓/出仓仅原地移动文件，不占双倍空间）；
  - SillyTavern 前端刷新载入时，折叠状态下**不发任何接口请求、不动态加载额外模块**，对启动速度和网页刷新速度零影响；
  - 展开抽屉时仅统计 `.st-vault/` 目录下的文件名数量（纯只读、不读文件内容、不写磁盘）。
- **按需索引自愈**：仅在你主动点击「打开仓库管理」读取列表时，如果发现 `index.json` 意外缺失或损坏，才会自动重建索引；若是 JSON 损坏，最多只保留**单个覆盖式** `index.corrupt.bak.json` 供排查，绝不会无限堆积备份文件。

### 日常更新方式
- 在酒馆「扩展程序 → 管理扩展」中点击 **Update（更新）** 执行 `git pull`，前端扩展与服务端插件代码会同步拉取更新；
- 若更新内容涉及 `server-plugin/`，重启一次 SillyTavern 后端进程即可生效。

---

## 三、核心功能与安全设计

1. **角色卡描述预览（入仓/取出前辅助判断）**：
   - 在「外部（可收纳）」和「仓库中（已收纳）」两个标签页中，点击左侧复选框仅用于勾选，点击缩略图或角色名即可打开**角色描述预览**；
   - 安全展示角色描述、性格设定、场景背景、开场白、作者备注、关联世界书与标签，并提供快捷「收纳此卡 / 取出此卡」按钮，全部使用纯文本安全渲染。
2. **Android Chrome 手机竖屏深度适配**：
   - 弹窗采用移动端底部抽屉布局，适配 `100dvh` / `92dvh` 与 `env(safe-area-inset-bottom)` 系统手势条安全区；
   - 输入框字号保持 `16px` 防止 Android Chrome 聚焦自动放大页面，打开弹窗时锁定背景滚动，所有触控热区 ≥ `44×44px`。
3. **零请求劫持、零原生侵入**：
   - 不重写或劫持 `window.fetch`；
   - 不拦截或修改 `/api/characters/*`、`/api/worldinfo/*`、`/api/settings/*`；
   - 不修改任何 SillyTavern 原生源码，也不在角色卡详情页、聊天消息列表、顶栏或输入栏魔棒菜单注入按钮。
4. **绝不触碰聊天记录**：所有操作仅针对 `.png` 角色卡与 `.json` 世界书，绝对不会移动、修改或删除 `chats/` 目录下的任何文件。
5. **动态用户隔离目录与防覆盖**：通过 `req.user.directories` 动态解析当前登录用户的目录，将冷仓库隔离在 `<userDirectories.root>/.st-vault/`，仅允许合法 `.png` 与 `.json` 纯文件名，拦截 `..`、`/`、`\`、隐藏文件与越界符号链接；出仓检测到外部同名文件时弹窗提示「重命名恢复」或「跳过」，绝不静默覆盖。
6. **联动防误伤与 `charLore` 无损恢复**：
   - 入仓自动识别 PNG metadata 主世界书（`data.extensions.world`）与设置中的 `world_info.charLore` 额外世界书；
   - 仅当前待入仓角色使用的世界书默认勾选「一并入仓」；若被其他外部活跃角色共用或处于全局启用（`world_info.globalSelect`），明确标注原因并默认不勾选；
   - 若角色仍在群聊（`groups`）成员中，入仓前给予轻量确认提醒；
   - 出仓时按 `index.json` 恢复角色卡、世界书与 `charLore` 绑定关系，并调用酒馆原生列表刷新接口即时生效。

---

## 四、本地测试与开发

```bash
# 运行全部后端接口与纯逻辑单元测试
npx --yes tsx --test tests/security.test.ts tests/png-metadata.test.ts tests/vault-logic.test.ts tests/server-routes.test.ts

# 启动交互式移动端竖屏测试工作台 (http://localhost:3000)
npm run dev
```
