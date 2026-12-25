// 应用/还原 magpie-raccoon 的「SendInput 真实鼠标 + stealth」补丁
// 用法：node apply-patch.mjs apply   打补丁
//       node apply-patch.mjs revert  还原
// 幂等：重复 apply 不会叠加。
import { readFileSync, writeFileSync, copyFileSync, existsSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const TARGET = process.env.RACCOON_PLUGIN_DIR
  || 'C:/Users/Administrator/.config/magpie/plugins/node_modules/magpie-raccoon/claim-worker.mjs'
const HERE = dirname(fileURLToPath(import.meta.url))

const STEALTH = `    // [patch] stealth: 隐藏 automation 指纹，绕过阿里云风控
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined })
      Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] })
      Object.defineProperty(navigator, 'languages', { get: () => ['zh-CN', 'zh', 'en'] })
      window.chrome = { runtime: {} }
      const origQuery = window.navigator.permissions.query
      window.navigator.permissions.query = (p) => p.name === 'notifications' ? Promise.resolve({ state: Notification.permission }) : origQuery(p)
    })`

// dragSlider 整函数替换（SendInput 分支 + 原 CDP 分支）
const PATCHED_FN = readFileSync(join(HERE, 'patch', 'dragSlider.mjs.txt'), 'utf8')

const MARKERS = {
  stealth: '    // [patch] stealth: 隐藏 automation 指纹，绕过阿里云风控',
  sendinput: '      const useSendInput = process.env.RACCOON_SENDINPUT === "1"',
}

function ensureBackup(file) {
  const bak = file + '.bak.patch'
  if (!existsSync(bak)) copyFileSync(file, bak)
}

function apply() {
  if (!existsSync(TARGET)) { console.error('找不到目标:', TARGET); process.exit(1) }
  let src = readFileSync(TARGET, 'utf8')
  ensureBackup(TARGET)

  // 1) stealth 注入
  if (src.includes(MARKERS.stealth)) {
    console.log('stealth 补丁已存在，跳过')
  } else {
    const anchor = '    const cookies = ['
    const i = src.indexOf(anchor)
    if (i < 0) { console.error('找不到 stealth 注入锚点 (const cookies = [)'); process.exit(1) }
    src = src.slice(0, i) + STEALTH + '\n' + src.slice(i)
    console.log('stealth 注入完成')
  }

  // 2) dragSlider 替换（SendInput）
  if (src.includes(MARKERS.sendinput)) {
    console.log('SendInput 补丁已存在，跳过')
  } else {
    const fnStart = src.indexOf('async function dragSlider(page, events) {')
    const fnEnd = src.indexOf('\nasync function importPlaywright', fnStart)
    if (fnStart < 0 || fnEnd < 0) { console.error('找不到 dragSlider 函数边界'); process.exit(1) }
    src = src.slice(0, fnStart) + PATCHED_FN.trimEnd() + '\n' + src.slice(fnEnd)
    console.log('SendInput dragSlider 替换完成')
  }

  writeFileSync(TARGET, src, 'utf8')
  console.log('补丁已写入:', TARGET)
}

function revert() {
  const bak = TARGET + '.bak.patch'
  if (!existsSync(bak)) { console.error('找不到备份:', bak); process.exit(1) }
  copyFileSync(bak, TARGET)
  console.log('已从备份还原:', TARGET)
}

const mode = process.argv[2] || 'apply'
if (mode === 'apply') apply()
else if (mode === 'revert') revert()
else { console.error('用法: node apply-patch.mjs [apply|revert]'); process.exit(1) }
