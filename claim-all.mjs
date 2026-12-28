// 商汤小浣熊 每日积分 批量领取（SendInput 自动拖滑块，失败弹窗转人工）
// 动态读取 plugin-auth.json 里全部 raccoon 账号（uid 以 pu- 开头），新加账号自动包含。
// 已领取的跳过；每号结束都以 setting_info 的 daily_point_claim.status 复核到账。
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

  const handle = async (acct, tag) => {
    let st
    try {
      st = await claimStatus(acct.access)
    } catch (e) {
      console.log(`${tag}: 状态查询失败 ${e.message}\n`)
      return { phone: acct.phone, outcome: 'error', message: e.message }
    }

    if (st.status === 'claimed') {
      console.log(`${tag}: 已领取（余额 ${st.points}），跳过\n`)
      return { phone: acct.phone, outcome: 'done', message: 'alreadyClaimed' }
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

    // 不信返回消息，用官方接口复核（有时报失败其实已到账）
    let after = null
    try { after = await claimStatus(acct.access) } catch {}
    if (after?.status === 'claimed' || final.outcome === 'claimed' || final.outcome === 'done') {
      const delta = after && st.points != null ? after.points - st.points : null
      console.log(`${tag}: ✅ 已到账 status=${after?.status} 余额 ${st.points}→${after?.points}${delta != null ? ` (${delta >= 0 ? '+' : ''}${delta})` : ''}\n`)
      return { phone: acct.phone, auto: true, landed: true, ...final }
    }

    console.log(`${tag}: 未到账（${final.message || final.outcome}）→ 弹出浏览器窗口请手拖滑块（10 分钟内有效）`)
    try {
      const retry = await claimDailyPoints({
        access: acct.access, refresh: acct.refresh,
        headless: false, manualOnly: true, manualTimeoutMs: 10 * 60 * 1000,
        channel: 'msedge', playwrightModule: PLAYWRIGHT,
      })
      let after2 = null
      try { after2 = await claimStatus(acct.access) } catch {}
      if (after2?.status === 'claimed') {
        console.log(`${tag}: ✅ 人工后已到账 status=claimed 余额 ${st.points}→${after2.points}\n`)
        return { phone: acct.phone, auto: false, landed: true, ...retry }
      }
      console.log(`${tag}: 人工后仍未到账 ${retry.outcome} ${retry.message || ''}\n`)
      return { phone: acct.phone, outcome: 'failed', ...retry }
    } catch (e) {
      let after3 = null
      try { after3 = await claimStatus(acct.access) } catch {}
      if (after3?.status === 'claimed') {
        console.log(`${tag}: ✅ 异常退出但已到账 余额 ${st.points}→${after3.points}\n`)
        return { phone: acct.phone, auto: false, landed: true, message: e.message }
      }
      console.log(`${tag}: 人工也失败 ${e.message}\n`)
      return { phone: acct.phone, outcome: 'failed', message: e.message }
    }
  }

  const results = []
  for (const [i, acct] of accounts.entries()) {
    results.push(await handle(acct, `[${i + 1}/${accounts.length}] ${acct.phone}`))
  }

  // 失败自动补跑一轮（窗口被关、人工超时等）
  const isOk = (r) => r.landed || r.outcome === 'claimed' || r.outcome === 'done'
  const failed = results.filter((r) => !isOk(r))
  for (const r of failed) {
    const acct = accounts.find((a) => a.phone === r.phone)
    if (!acct) continue
    console.log(`\n--- 自动补跑 ${acct.phone} ---`)
    Object.assign(r, await handle(acct, `[补跑] ${acct.phone}`))
  }

  const ok = results.filter(isOk).length
  console.log('=== 总结 ===')
  console.log(`成功 ${ok}/${accounts.length}`)
  for (const r of results) {
    const mark = isOk(r) ? '✅' : '❌'
    console.log(`  ${mark} ${r.phone}  ${r.outcome || (r.landed ? 'landed' : '')}`)
  }
}

main().catch((e) => { console.error(e); process.exit(1) })
