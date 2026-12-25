# magpie-raccoon-sendinput

商汤小浣熊（xiaohuanxiong.com）每日积分自动领取的 **SendInput 真实鼠标补丁**，给 [magpie-raccoon](https://github.com/Johorion/magpie-raccoon) 插件用。

## 解决什么问题

小浣熊每日签到要过阿里云滑块验证。原版 magpie-raccoon 用 Playwright CDP 注入鼠标事件，被阿里云识别为 `isTrusted=false` 的合成事件，**永远返回 1000201（验证失败）**。

本补丁改用 **Windows SendInput 系统级真实鼠标事件**（`SetCursorPos` + `mouse_event`），`isTrusted=true`，阿里云认，**实测可过**。

## 包含什么

| 文件 | 作用 |
|---|---|
| `apply-patch.mjs` | 一键给 magpie-raccoon 打/还原补丁（幂等，可重复执行） |
| `patch/dragSlider.mjs.txt` | 打过补丁的 `dragSlider` 函数全文（SendInput + 原 CDP 双分支） |
| `claim-all.mjs` | 批量领取脚本：动态读全部账号、已领取跳过、未领取全自动拖 |

## 前置条件

1. 已安装 [magpie-raccoon](https://github.com/Johorion/magpie-raccoon) 插件（magpie 的 `plugins/node_modules/magpie-raccoon/`）
2. Windows 系统（SendInput 依赖 PowerShell + user32）
3. 已有小浣熊账号凭证（magpie-raccoon 登录后生成的 `plugin-auth.json`）

## 用法

### 打补丁

```bash
node apply-patch.mjs apply
```

自动备份原文件为 `claim-worker.mjs.bak.patch`，然后注入两处改动：
- `dragSlider` 替换为带 SendInput 分支的版本
- `browser.newContext` 后注入 stealth（隐藏 `navigator.webdriver` 等指纹）

### 还原

```bash
node apply-patch.mjs revert
```

从备份恢复原文件。

### 批量领取

```bash
node claim-all.mjs          # 处理全部账号
node claim-all.mjs 155      # 只处理手机号含 155 的
```

逻辑：
1. 已领取的账号跳过
2. 未领取的 → SendInput 真实鼠标全自动拖滑块
3. 万一失败 → 转人工弹有头窗口兜底

## 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `RACCOON_PLUGIN_DIR` | `C:/Users/Administrator/.config/magpie/plugins/node_modules/magpie-raccoon/claim-worker.mjs` | magpie-raccoon 的 claim-worker.mjs 路径 |
| `RACCOON_SENDINPUT` | 不设置=CDP 拖动 | 设为 `1` 时 dragSlider 走 SendInput 真实鼠标 |

## 原理

阿里云滑块检测鼠标事件的 `isTrusted` 标志：
- Playwright `page.mouse` → CDP 合成事件 → `isTrusted=false` → 拦截
- Windows SendInput → 系统级输入 → `isTrusted=true` → 通过

坐标映射：滑块在浏览器视口内的位置 + `window.screenX/screenY` + 窗口 chrome 高度差 × `devicePixelRatio` = 屏幕绝对坐标。

## 注意

- 补丁是**对官方包的本地修改**，magpie-raccoon 更新后需重新 `node apply-patch.mjs apply`
- 备份文件 `.bak.patch` 是打补丁前的原版，revert 靠它
- 凭证文件 `plugin-auth.json` 含敏感 token，**不要提交到仓库**

## License

MIT
