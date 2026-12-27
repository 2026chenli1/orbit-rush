# ASTRO ARENA — 部署与更新说明

已上线：https://orbit-rush-1hc6kncge9hq.2026chenli1.deno.net/
后续改代码只需 `git add . && git commit && git push origin main`，Deno Deploy 自动重新部署。
下方「建仓库 / 首次部署」流程仅作留档，已完成。

---

## 0. 当前状态（已完成的）

| 项目 | 状态 |
|---|---|
| 3D 第一人称太空射击竞技场（霓虹棋盘地面 + 掩体 + 星空边界） | ✅ |
| FPS 控制（WASD/跳跃/鼠标 Pointer Lock 隐藏鼠标环视瞄准/左键开火） | ✅ |
| 武器与技能（脉冲步枪 + 涡轮冲刺/能量护盾/追踪火箭/电磁脉冲 + 道具箱） | ✅ |
| 单人 + AI（5 个 Bot 追击/瞄准/开火/用技能，15 杀或 3 分钟结束） | ✅ |
| 联机（房间码 + WebSocket 位置/朝向/血量/击杀同步，最多 8 人） | ✅ |
| 无卡顿优化（GPU buffer 一次性上传复用、预分配对象池、零每帧分配、dpr≤1.5） | ✅ |
| 逻辑测试 32/32、WS 协议测试 13/13、逻辑 0.144ms/帧 | ✅ |
| 无头浏览器真实渲染截图（菜单 + 战斗 + 25 秒长跑） | ✅ |
| GitHub 仓库 / Deno Deploy 上线 | ✅ |

代码位置：`C:\Users\wx\WorkBuddy\2026-12-20-16-40-18\orbit-rush\`

---

## 1. 本机先配一次 git（只需一次）

打开 Git Bash，执行（换成你自己的用户名和邮箱）：

```bash
git config --global user.name "2026chenli1"
git config --global user.email "你的GitHub邮箱@example.com"
```

---

## 2. 建 GitHub 仓库

方式 A（网页，推荐）：
1. 打开 https://github.com/new
2. Repository name 填 `orbit-rush`
3. 选 **Public**（Deno Deploy 免费额度接私有仓库也可以，但 Public 最省事）
4. **不要**勾选 README / .gitignore / license（保持空仓库）
5. 点 **Create repository**

方式 B（命令行，需先装 gh CLI 并登录）：
```bash
gh repo create orbit-rush --public --source=. --remote=origin
```
> 本机目前没装 gh CLI，建议用方式 A。

---

## 3. 推送代码

在 Git Bash 里执行（注意路径）：

```bash
cd /c/Users/wx/WorkBuddy/2026-12-20-16-40-18/orbit-rush
git init
git add .
git commit -m "feat: ORBIT RUSH 3D 太空卡丁车竞速（联机+AI+技能）"
git remote add origin https://github.com/2026chenli1/orbit-rush.git
git branch -M main
git push -u origin main
```

推送时会弹窗要 GitHub 凭据：
- 用户名：`2026chenli1`
- 密码：**不是登录密码**，要填 Personal Access Token（PAT），见下一步。

### 生成 PAT（如果还没有）
1. https://github.com/settings/tokens → **Generate new token (classic)**
2. Note 随便填（如 `orbit-rush-deploy`），Expiration 选 90 days 或 No expiration
3. 勾选权限：**repo**（整个一组，含 repo:status / repo_deployment 等）
4. 点 Generate token，复制那串 `ghp_...`
5. 粘贴到推送时的密码框（Windows 凭据管理器会记住，之后不用再填）

---

## 4. 部署到 Deno Deploy

1. 打开 https://dash.deno.com （用 GitHub 账号登录，授权 Deno 访问仓库）
2. 点 **New Project** → **Deploy from GitHub**
3. 选择 `2026chenli1/orbit-rush` → 分支选 `main`
4. **Entry point** 填 `deploy.ts`（重要，别填成 index.html）
5. 点 **Deploy**，等约 30 秒
6. 部署成功后会给你一个网址，形如 `https://orbit-rush-xxxx.deno.dev`

以后每次 `git push`，Deno Deploy 会自动重新部署，不用手动操作。

> 备注：你之前的 blast-buddies 因免费额度耗尽 503，9/1 已重置；现在新建项目额度是独立的，正常可用。

---

## 5. 玩

### 线上
打开部署给你的网址即可。

### 单人 / 对战 AI
主菜单点「单人 · 对战 AI」。控制：
- `W`/`↑` 油门，`S`/`↓` 刹车，`A`/`D` 转向
- `空格` 漂移，`Shift` 或 `E` 释放技能
- 点击画面会**隐藏鼠标并锁定**，移动鼠标可环视；按 `Esc` 解锁

### 联机
1. 一人点「创建联机房间」，记住 4 位房间码
2. 好友在「输入房间码」填码，点「加入」
3. 房主点「开始比赛」，全员一起倒计时开跑
4. 最多 8 人；不足人数时用 AI 补位也可以（当前版本房间内全是真人，空位不补 AI）

---

## 6. 本地开发 / 调试（可选）

```bash
cd /c/Users/wx/WorkBuddy/2026-12-20-16-40-18/orbit-rush
# 改完 src/*.js 后重新构建单文件：
/c/Users/wx/.workbuddy/binaries/node/versions/22.22.2/node.exe tools/build.mjs
# 本地起联机服务器（可本机双开浏览器测联机）：
/c/Users/wx/.workbuddy/binaries/deno/deno.exe run --allow-net --allow-read --allow-env deploy.ts
# 浏览器打开 http://localhost:8000
```

跑测试：
```bash
/c/Users/wx/.workbuddy/binaries/node/versions/22.22.2/node.exe tests/harness.mjs   # 逻辑 30 项
"C:/Program Files/nodejs/node.exe" tests/wstest.mjs                                # WS 13 项（需先起服务）
```

---

## 7. 常见问题

- **推送被拒 `403`**：PAT 没勾 `repo` 权限，或把登录密码当密码填了。重新生成 PAT。
- **Deno Deploy 打开是空白/报 `先运行 node tools/build.mjs`**：说明 `dist/index.html` 没提交。确认 `dist/` 目录在仓库里（我已在本地生成，正常 `git add .` 会包含）。
- **联机连不上**：客户端默认连同源 `/ws`。如果本地开发用了别的端口，加参数 `?ws=ws://localhost:8000`。
- **鼠标没隐藏**：点击一下游戏画面触发 Pointer Lock；浏览器策略要求用户手势，首次必须点一下。
