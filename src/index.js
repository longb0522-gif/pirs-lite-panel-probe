// pirs-panel-backend —— 最小后端：GET /api/pirs-panel/summary
// 只读调用 Portfolio Ledger 的 portfolio_summary 命令（经认证 loopback Python 桥）。
// 无任意命令/路径/SQL，无 shell，无写库。
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export const name = 'pirs-panel-backend'

const LEDGER_CLI = '/storage/Users/currentUser/DSHM/股市和基金/Portfolio_Ledger/scripts/ledger_cli.py'
const ARGV_SEP = '\u001f'
const TIMEOUT_SEC = 25
const MAX_STDOUT_BYTES = 64 * 1024
const MAX_PENDING = 4

// 串行：单核环境，同一时刻只允许一个数据库读取任务；队列上限 MAX_PENDING（执行中+排队中）。
let chain = Promise.resolve()
let pending = 0

// baseUrl 严格限制 loopback：仅 HTTP + 明确 IPv4(127/8)/IPv6(::1) 回环地址；
// 拒绝公网/局域网/域名/非 HTTP/userinfo/异常 URL。校验失败抛错，不发送 token。
function validateLoopback(baseUrl) {
  let u
  try { u = new URL(baseUrl) } catch { throw new Error('bridge baseUrl invalid') }
  if (u.protocol !== 'http:') throw new Error('bridge baseUrl not http')
  if (u.username !== '' || u.password !== '') throw new Error('bridge baseUrl has userinfo')
  const host = u.hostname.replace(/^\[|\]$/g, '')
  const v4 = /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)
  const v6 = host === '::1'
  if (!v4 && !v6) throw new Error('bridge baseUrl not loopback')
}

async function bridgeEndpoint() {
  const home = process.env.DSHM_HOME
  if (!home) throw new Error('DSHM_HOME unset')
  const info = JSON.parse(await readFile(join(home, 'host-ready.json'), 'utf8'))
  if (typeof info.baseUrl !== 'string' || typeof info.token !== 'string' || !info.baseUrl || !info.token) {
    throw new Error('bridge missing baseUrl/token')
  }
  validateLoopback(info.baseUrl) // 校验失败即抛错，不发送 token
  return info
}

async function runLedger(command) {
  const { baseUrl, token } = await bridgeEndpoint()
  // 固定脚本 + 固定命令；无用户输入拼接，无 shell。
  const argv = [LEDGER_CLI, command].join(ARGV_SEP)
  const url = `${baseUrl}/dshm-python/exec?token=${encodeURIComponent(token)}`
    + `&timeout=${TIMEOUT_SEC}&argv=${encodeURIComponent(argv)}`
  const ac = new AbortController()
  // 外层等待 > 桥端 8s（桥端会 kill python 并回 124）；12s 留 4s 余量防桥 HTTP 层拖尾。
  const timer = setTimeout(() => ac.abort(), (TIMEOUT_SEC + 6) * 1000)
  try {
    const resp = await fetch(url, { signal: ac.signal })
    const raw = await resp.json()
    if (raw.ok !== true) throw new Error('bridge refused')
    const rc = (raw.rc === undefined || raw.rc === null || raw.rc === 'None') ? 0 : Number(raw.rc)
    if (!Number.isFinite(rc) || rc !== 0) throw new Error('ledger_cli non-zero exit')
    const stdout = typeof raw.stdout === 'string' ? raw.stdout : ''
    if (stdout.length > MAX_STDOUT_BYTES) throw new Error('stdout too large')
    return stdout
  } finally {
    clearTimeout(timer)
  }
}

function sendJson(res, status, obj) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(obj))
}

async function handleSummary(req, res) {
  if (req.method !== 'GET') {
    res.writeHead(405, { allow: 'GET', 'cache-control': 'no-store' })
    res.end('method not allowed')
    return
  }
  if (pending >= MAX_PENDING) {
    sendJson(res, 503, { ok: false, error: 'busy' })
    return
  }
  pending += 1
  const run = chain.then(() => runLedger('portfolio_summary'))
  chain = run.then(() => {}, () => {})
  try {
    const stdout = await run
    const data = JSON.parse(stdout)
    sendJson(res, 200, data)
  } catch (_err) {
    const detail = String(_err).slice(0, 200)
    sendJson(res, 502, { ok: false, error: 'summary unavailable', detail: detail })
  } finally {
    pending -= 1
  }
}

// 固定命令的只读处理器：每个 HTTP 请求只执行一条固定 CLI 命令，
// 复用同一 validateLoopback / Python 桥 / 串行队列 / 8s+12s 超时 / 64KB 限长。
async function handleRead(req, res, command) {
  if (req.method !== 'GET') {
    res.writeHead(405, { allow: 'GET', 'cache-control': 'no-store' })
    res.end('method not allowed')
    return
  }
  if (pending >= MAX_PENDING) {
    sendJson(res, 503, { ok: false, error: 'busy' })
    return
  }
  pending += 1
  const run = chain.then(() => runLedger(command))
  chain = run.then(() => {}, () => {})
  try {
    const stdout = await run
    const data = JSON.parse(stdout)
    sendJson(res, 200, data)
  } catch (_err) {
    const detail = String(_err).slice(0, 200)
    sendJson(res, 502, { ok: false, error: command + ' unavailable', detail: detail })
  } finally {
    pending -= 1
  }
}

function handlePositions(req, res) {
  return handleRead(req, res, 'positions_list')
}

function handlePnl(req, res) {
  return handleRead(req, res, 'pnl_report')
}

function handleCash(req, res) {
  return handleRead(req, res, 'cash_summary')
}

export function apply(ctx) {
  ctx.inject(['webServer'], (scope) => {
    scope.effect(() => scope.webServer.register({
      kind: 'exact',
      path: '/api/pirs-panel/summary',
      auth: 'required',
      handler: handleSummary,
    }), 'pirs-panel: summary route')

    scope.effect(() => scope.webServer.register({
      kind: 'exact',
      path: '/api/pirs-panel/positions',
      auth: 'required',
      handler: handlePositions,
    }), 'pirs-panel: positions route')

    scope.effect(() => scope.webServer.register({
      kind: 'exact',
      path: '/api/pirs-panel/pnl',
      auth: 'required',
      handler: handlePnl,
    }), 'pirs-panel: pnl route')

    scope.effect(() => scope.webServer.register({
      kind: 'exact',
      path: '/api/pirs-panel/cash',
      auth: 'required',
      handler: handleCash,
    }), 'pirs-panel: cash route')
  })
}
