// 商汤小浣熊 每日积分 批量手动领取
// 动态读取 plugin-auth.json 里全部 raccoon 账号（uid 以 pu- 开头），新加账号自动包含。
// 已领取的跳过；未领取的逐个弹有头浏览器，人工拖滑块（stealth 已注入 claim-worker）。
// 用法：node claim-all.mjs            处理全部账号
//       node claim-all.mjs 155        只处理手机号含 155 的账号（模糊匹配）
import { readFileSync } from 'node:fs'
import { claimDailyPoints } from 'file:///C:/Users/Administrator/.config/magpie/plugins/node_modules/magpie-raccoon/claim-worker.mjs'

const AUTH_PATH = 'C:/Users/Administrator/.config/magpie/plugin-auth.json'
const PLAYWRIGHT = 'C:/Users/Administrator/.config/magpie/plugins/node_modules/playwright-core/index.mjs'

async function claimStatus(access) {
  const res = await fetch('https://xiaohuanxiong.com/api/web/office/v3/setting_info', {
    headers: { Accept: 'application/json', Authorization: `Bearer ${access}`, 'X-Raccoon-Language': 'zh' },
  })
  const data = await res.json()
  const d = data?.data || {}
  return { status: d?.daily_point_claim?.status, points: d?.available_points }
}

async function main() {
  const filter = process.argv[2] || ''
  const auth = JSON.parse(readFileSync(AUTH_PATH, 'utf8'))
  const accounts = Object.entries(auth)
    .filter(([, v]) => v && typeof v === 'object' && String(v.uid || '').startsWith('pu-') && v.access)
    .map(([key, v]) => ({
      key,
      phone: v.phone || key,
      access: String(v.access).replace(/^Bearer\s+/i, ''),
      refresh: String(v.refresh || '').replace(/^Bearer\s+/i, ''),
    }))
    .filter((a) => !filter || a.phone.includes(filter))

  console.log(`共 ${accounts.length} 个账号待处理${filter ? `（筛选：${filter}）` : ''}\n`)

  const results = []
  for (const [i, acct] of accounts.entries()) {
    const tag = `[${i + 1}/${accounts.length}] ${acct.phone}`
    let st
    try {
      st = await claimStatus(acct.access)
    } catch (e) {
      console.log(`${tag}: 状态查询失败 ${e.message}\n`)
      results.push({ phone: acct.phone, outcome: 'error', message: e.message })
      continue
    }

    if (st.status === 'claimed') {
      console.log(`${tag}: 已领取（余额 ${st.points}），跳过\n`)
      results.push({ phone: acct.phone, outcome: 'done', message: 'alreadyClaimed' })
      continue
    }

    // 全自动：SendInput 真实鼠标拖动（isTrusted=true），无需人工
    console.log(`${tag}: SendInput 真实鼠标拖动...`)
    process.env.RACCOON_SENDINPUT = '1'
    let final = null
    try {
      final = await claimDailyPoints({
        access: acct.access, refresh: acct.refresh,
        headless: false, channel: 'msedge', playwrightModule: PLAYWRIGHT,
      })
    } catch (e) { final = { outcome: 'failed', message: e.message } }

    if (final.outcome === 'claimed' || final.outcome === 'done') {
      console.log(`${tag}: ✅ 全自动成功 ${final.outcome === 'claimed' ? '+' + final.grantedPoints : final.message || ''}\n`)
      results.push({ phone: acct.phone, auto: true, ...final })
      continue
    }

    console.log(`${tag}: SendInput 失败（${final.message || final.outcome}），转人工拖滑块...`)
    try {
      const retry = await claimDailyPoints({
        access: acct.access, refresh: acct.refresh,
        headless: false, manualOnly: true, manualTimeoutMs: 5 * 60 * 1000,
        channel: 'msedge', playwrightModule: PLAYWRIGHT,
      })
      console.log(`${tag}: ${retry.outcome} ${retry.grantedPoints ? '+' + retry.grantedPoints : retry.message || ''}\n`)
      results.push({ phone: acct.phone, auto: false, ...retry })
    } catch (e) {
      console.log(`${tag}: 人工也失败 ${e.message}\n`)
      results.push({ phone: acct.phone, outcome: 'failed', message: e.message })
    }
  }

  const ok = results.filter((r) => r.outcome === 'claimed' || r.outcome === 'done').length
  console.log('=== 总结 ===')
  console.log(`成功 ${ok}/${accounts.length}`)
  for (const r of results) {
    const mark = r.outcome === 'claimed' || r.outcome === 'done' ? '✅' : '❌'
    console.log(`  ${mark} ${r.phone}  ${r.outcome}`)
  }
}

main().catch((e) => { console.error(e); process.exit(1) })
