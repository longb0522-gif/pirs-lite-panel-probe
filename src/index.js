// pirs-panel-backend —— C6 五面板只读后端。
// 固定脚本 + 固定命令，经认证 loopback Python 桥读取；无 shell、无任意路径/SQL、无写库。
// 路由：
//   GET /api/pirs-panel/summary|positions|pnl|cash      Portfolio_Ledger（原有四视图）
//   GET /api/pirs-panel/strategies                      本地 策略确认/confirmations.jsonl（只读）
//   GET /api/pirs-panel/market/indices                  panel_market.py indices
//   GET /api/pirs-panel/market/quotes?symbols=a,b,c     panel_market.py quotes（≤10，严格校验）
//   GET /api/pirs-panel/market/sectors?kind=&order=     panel_market.py sectors
//   GET /api/pirs-panel/market/kline?code=&n=            panel_market.py kline
//   GET /api/pirs-panel/market/finance?code=&statement=&periods=  panel_finance.py finance（只读财务）
//   GET /api/pirs-panel/screen?strategy=macd|bpr|overnight|longtou2   strategy_screen.py <strategy>
//         （longtou2 只读盘后快照 PIRS_Lite/data/longtou2_snapshot.json，不现场跑全市场）
// 所有行情/板块均为 LIMITED 只读快照；不构成投资依据。
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export const name = 'pirs-panel-backend'

const LEDGER_CLI = '/storage/Users/currentUser/DSHM/股市和基金/Portfolio_Ledger/scripts/ledger_cli.py'
const MARKET_CLI = '/storage/Users/currentUser/DSHM/股市和基金/PIRS_Lite/scripts/panel_market.py'
const SCREEN_CLI = '/storage/Users/currentUser/DSHM/股市和基金/PIRS_Lite/scripts/strategy_screen.py'
const FINANCE_CLI = '/storage/Users/currentUser/DSHM/股市和基金/PIRS_Lite/scripts/panel_finance.py'
const STRATEGY_JSONL = '/storage/Users/currentUser/DSHM/股市和基金/策略确认/confirmations.jsonl'
const STRATEGY_STATS = '/storage/Users/currentUser/DSHM/股市和基金/PIRS_Lite/data/strategy_stats.json'
const LONGTOU2_BT = '/storage/Users/currentUser/DSHM/股市和基金/PIRS_Lite/data/longtou2_backtest.json'
const TRACK_INDEX_JSON = '/storage/Users/currentUser/DSHM/股市和基金/pirs-panel-backend/data/track_index.json'
const ARGV_SEP = '\u001f'
const TIMEOUT_SEC = 45
const MAX_STDOUT_BYTES = 256 * 1024
const MAX_PENDING = 8

const SYMBOL_RE = /^(sh|sz|bj)\d{6}$/
const SECTOR_KINDS = new Set(['industry', 'concept', 'region'])
const SECTOR_ORDERS = new Set(['desc', 'asc'])
const FUND_CODE_RE = /^\d{6}$/

// 串行：单核环境，同一时刻只允许一个数据库/网络读取任务；队列上限（执行中+排队中）。
let chain = Promise.resolve()
let pending = 0

// 只缓存成功结果，避免把一次失败放大成整段时间的不可用。
const cache = new Map()

function cacheGet(key) {
  const hit = cache.get(key)
  if (!hit) return null
  if (Date.now() > hit.expiresAt) { cache.delete(key); return null }
  return hit.data
}

function cacheSet(key, data, ttlMs) {
  cache.set(key, { data, expiresAt: Date.now() + ttlMs })
  if (cache.size > 64) {
    const now = Date.now()
    for (const [k, v] of cache) if (now > v.expiresAt) cache.delete(k)
  }
}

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

async function runBridge(argv) {
  const { baseUrl, token } = await bridgeEndpoint()
  if (!Array.isArray(argv) || argv.length < 2) throw new Error('bridge argv invalid')
  if (argv.some((a) => typeof a !== 'string' || a.includes(ARGV_SEP))) throw new Error('bridge arg invalid')
  // 固定脚本 + 固定/白名单参数；无用户输入拼接，无 shell。
  const url = `${baseUrl}/dshm-python/exec?token=${encodeURIComponent(token)}`
    + `&timeout=${TIMEOUT_SEC}&argv=${encodeURIComponent(argv.join(ARGV_SEP))}`
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), (TIMEOUT_SEC + 6) * 1000)
  try {
    const resp = await fetch(url, { signal: ac.signal })
    const raw = await resp.json()
    if (raw.ok !== true) throw new Error('bridge refused')
    const rc = (raw.rc === undefined || raw.rc === null || raw.rc === 'None') ? 0 : Number(raw.rc)
    if (!Number.isFinite(rc) || rc !== 0) throw new Error('script non-zero exit')
    const stdout = typeof raw.stdout === 'string' ? raw.stdout : ''
    if (stdout.length > MAX_STDOUT_BYTES) throw new Error('stdout too large')
    return stdout
  } finally {
    clearTimeout(timer)
  }
}

function parseJson(stdout) {
  try {
    return JSON.parse(stdout)
  } catch {
    throw new Error('script returned non-JSON')
  }
}

function sendJson(res, status, obj) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(obj))
}

function localIso() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  const off = -d.getTimezoneOffset()
  const sign = off >= 0 ? '+' : '-'
  const abs = Math.abs(off)
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
    + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds())
    + sign + p(Math.floor(abs / 60)) + ':' + p(abs % 60)
}

function methodGet(req, res) {
  if (req.method === 'GET') return true
  res.writeHead(405, { allow: 'GET', 'cache-control': 'no-store' })
  res.end('method not allowed')
  return false
}

function enterQueue(res) {
  if (pending >= MAX_PENDING) {
    sendJson(res, 503, { ok: false, error: 'busy' })
    return null
  }
  pending += 1
  let released = false
  return () => {
    if (!released) { released = true; pending -= 1 }
  }
}

// 固定命令的只读处理器：每个 HTTP 请求只执行一条固定 CLI 命令。
async function handleRead(req, res, command) {
  if (!methodGet(req, res)) return
  const release = enterQueue(res)
  if (!release) return
  const run = chain.then(() => runBridge([LEDGER_CLI, command]))
  chain = run.then(() => {}, () => {})
  try {
    const data = parseJson(await run)
    sendJson(res, 200, data)
  } catch (_err) {
    sendJson(res, 502, { ok: false, error: command + ' unavailable', detail: String(_err).slice(0, 200) })
  } finally {
    release()
  }
}

// 行情/板块：同一 key 短 TTL 缓存；?force=1 时跳读缓存（仍走同一固定脚本）。
async function handleMarket(req, res, argv, cacheKey, ttlMs) {
  if (!methodGet(req, res)) return
  let force = false
  try {
    const u = new URL(req.url || '/', 'http://127.0.0.1')
    force = u.searchParams.get('force') === '1'
  } catch { /* ignore */ }
  if (!force) {
    const hit = cacheGet(cacheKey)
    if (hit) { sendJson(res, 200, hit); return }
  }
  const release = enterQueue(res)
  if (!release) return
  const run = chain.then(() => runBridge(argv))
  chain = run.then(() => {}, () => {})
  try {
    const data = parseJson(await run)
    if (data && data.ok === true) cacheSet(cacheKey, data, ttlMs)
    sendJson(res, 200, data)
  } catch (_err) {
    sendJson(res, 502, { ok: false, error: 'market unavailable', detail: String(_err).slice(0, 200) })
  } finally {
    release()
  }
}

function handleIndices(req, res) {
  return handleMarket(req, res, [MARKET_CLI, 'indices'], 'indices', 5 * 60 * 1000)
}

function handleQuotes(req, res) {
  if (!methodGet(req, res)) return
  let symbols = []
  try {
    const u = new URL(req.url || '/', 'http://127.0.0.1')
    symbols = String(u.searchParams.get('symbols') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  } catch { /* ignore */ }
  if (symbols.length === 0) return sendJson(res, 400, { ok: false, error: 'symbols empty' })
  if (symbols.length > 10) return sendJson(res, 400, { ok: false, error: 'symbols > 10' })
  const bad = symbols.filter((s) => !SYMBOL_RE.test(s))
  if (bad.length) return sendJson(res, 400, { ok: false, error: 'invalid symbols' })
  const uniq = Array.from(new Set(symbols))
  return handleMarket(req, res, [MARKET_CLI, 'quotes', ...uniq],
    'quotes:' + uniq.join(','), 60 * 1000)
}

function handleSectors(req, res) {
  if (!methodGet(req, res)) return
  let kind = 'industry'
  let order = 'desc'
  try {
    const u = new URL(req.url || '/', 'http://127.0.0.1')
    kind = String(u.searchParams.get('kind') || 'industry')
    order = String(u.searchParams.get('order') || 'desc')
  } catch { /* ignore */ }
  if (!SECTOR_KINDS.has(kind)) return sendJson(res, 400, { ok: false, error: 'kind invalid' })
  if (!SECTOR_ORDERS.has(order)) return sendJson(res, 400, { ok: false, error: 'order invalid' })
  return handleMarket(req, res, [MARKET_CLI, 'sectors', kind, order],
    'sectors:' + kind + ':' + order, 5 * 60 * 1000)
}

function handleMinute(req, res) {
  if (!methodGet(req, res)) return
  let code = ''
  try {
    const u = new URL(req.url || '/', 'http://127.0.0.1')
    code = String(u.searchParams.get('code') || '').trim()
  } catch { /* ignore */ }
  if (!SYMBOL_RE.test(code)) return sendJson(res, 400, { ok: false, error: 'code invalid' })
  return handleMarket(req, res, [MARKET_CLI, 'minute', code], 'minute:' + code, 30 * 1000)
}

function handleFundnav(req, res) {
  if (!methodGet(req, res)) return
  let codes = []
  try {
    const u = new URL(req.url || '/', 'http://127.0.0.1')
    codes = String(u.searchParams.get('codes') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  } catch { /* ignore */ }
  if (codes.length === 0) return sendJson(res, 400, { ok: false, error: 'codes empty' })
  if (codes.length > 10) return sendJson(res, 400, { ok: false, error: 'codes > 10' })
  if (codes.some((c) => !FUND_CODE_RE.test(c))) return sendJson(res, 400, { ok: false, error: 'invalid codes' })
  const uniq = Array.from(new Set(codes))
  return handleMarket(req, res, [MARKET_CLI, 'fundnav', ...uniq],
    'fundnav:' + uniq.join(','), 10 * 60 * 1000)
}

function handleKline(req, res) {
  if (!methodGet(req, res)) return
  let code = ''
  let n = 240
  try {
    const u = new URL(req.url || '/', 'http://127.0.0.1')
    code = String(u.searchParams.get('code') || '').trim()
    const rawN = Number(u.searchParams.get('n') || 240)
    if (Number.isFinite(rawN)) n = Math.max(60, Math.min(640, Math.trunc(rawN)))
  } catch { /* ignore */ }
  if (!SYMBOL_RE.test(code)) return sendJson(res, 400, { ok: false, error: 'code invalid' })
  return handleMarket(req, res, [MARKET_CLI, 'kline', code, String(n)],
    'kline:' + code + ':' + n, 30 * 60 * 1000)
}

function handleScreen(req, res) {
  if (!methodGet(req, res)) return
  let strategy = ''
  try {
    const u = new URL(req.url || '/', 'http://127.0.0.1')
    strategy = String(u.searchParams.get('strategy') || '').trim()
  } catch { /* ignore */ }
  if (!['macd', 'bpr', 'overnight', 'longtou2'].includes(strategy)) {
    return sendJson(res, 400, { ok: false, error: 'strategy invalid' })
  }
  return handleMarket(req, res, [SCREEN_CLI, strategy], 'screen:' + strategy, 10 * 60 * 1000)
}

function handleFinance(req, res) {
  if (!methodGet(req, res)) return
  let code = ''
  let statement = 'all'
  let periods = 4
  let local = false
  try {
    const u = new URL(req.url || '/', 'http://127.0.0.1')
    code = String(u.searchParams.get('code') || '').trim()
    statement = String(u.searchParams.get('statement') || 'all').trim()
    local = u.searchParams.get('local') === '1'
    const rawP = Number(u.searchParams.get('periods') || 4)
    if (Number.isFinite(rawP)) periods = Math.max(1, Math.min(8, Math.trunc(rawP)))
  } catch { /* ignore */ }
  if (!SYMBOL_RE.test(code)) return sendJson(res, 400, { ok: false, error: 'code invalid' })
  if (!['balance', 'income', 'cashflow', 'all'].includes(statement)) {
    return sendJson(res, 400, { ok: false, error: 'statement invalid' })
  }
  const argv = [FINANCE_CLI, 'finance', code, statement, String(periods)]
  if (local) argv.push('--local')
  return handleMarket(req, res, argv,
    'finance:' + code + ':' + statement + ':' + periods + ':' + (local ? 'L' : 'F'), 10 * 60 * 1000)
}

// 策略确认：只读本地 JSONL，不做状态推导以外的改写；状态口径以校验器为准。
async function handleStrategies(req, res) {
  if (!methodGet(req, res)) return
  let force = false
  try {
    const u = new URL(req.url || '/', 'http://127.0.0.1')
    force = u.searchParams.get('force') === '1'
  } catch { /* ignore */ }
  if (!force) {
    const hit = cacheGet('strategies')
    if (hit) { sendJson(res, 200, hit); return }
  }
  const release = enterQueue(res)
  if (!release) return
  try {
    const raw = await readFile(STRATEGY_JSONL, 'utf8')
    const records = []
    for (const line of raw.split('\n')) {
      const t = line.trim()
      if (!t) continue
      let r
      try { r = JSON.parse(t) } catch { continue }
      if (r.record_kind !== 'confirmation') continue
      const reviewed = r.user_review_status === 'reviewed'
      const verbatim = r.source && r.source.kind === 'user_verbatim'
      records.push({
        record_id: r.record_id,
        strategy_id: r.strategy_id,
        version: r.version,
        confirmed_at: r.confirmed_at,
        name: r.security && r.security.name,
        asset_type: r.security && r.security.asset_type,
        timeframe: r.timeframe,
        scope_include: (r.scope && r.scope.include) || [],
        scope_exclude: (r.scope && r.scope.exclude) || [],
        signal_definition: r.signal && r.signal.definition,
        actions: r.actions || [],
        execution_timing: r.execution_timing,
        authorization: r.authorization,
        user_review_status: r.user_review_status,
        assistant_summary: r.assistant_summary,
        source_kind: r.source && r.source.kind,
        status: (reviewed && verbatim && !r.revoked_at) ? 'CONFIRMED' : 'UNVERIFIED',
        revoked_at: r.revoked_at || null,
      })
    }
    const data = {
      ok: true,
      source: '本地 策略确认/confirmations.jsonl（只读）',
      fetched_at: localIso(),
      count: records.length,
      records,
      note: '状态为页面摘要；CONFIRMED 的正式判定以 strategy_confirm_check.py 为准。',
    }
    cacheSet('strategies', data, 5 * 60 * 1000)
    sendJson(res, 200, data)
  } catch (_err) {
    sendJson(res, 502, { ok: false, error: 'strategies unavailable', detail: String(_err).slice(0, 200) })
  } finally {
    release()
  }
}

// 策略回测快照：只读本地 JSON（由 strategy_stats.py 生成）；不存在时返回 available:false。
// 龙头二波样本回测快照：只读 JSON（由 longtou2_backtest.py 生成），强制带“无统计功效”提示。
async function handleLongtou2Backtest(req, res) {
  if (!methodGet(req, res)) return
  let force = false
  try {
    const u = new URL(req.url || '/', 'http://127.0.0.1')
    force = u.searchParams.get('force') === '1'
    const strategy = String(u.searchParams.get('strategy') || '').trim()
    if (strategy && strategy !== 'longtou2') {
      return sendJson(res, 400, { ok: false, error: 'strategy invalid' })
    }
  } catch { /* ignore */ }
  if (!force) {
    const hit = cacheGet('longtou2bt')
    if (hit) { sendJson(res, 200, hit); return }
  }
  const release = enterQueue(res)
  if (!release) return
  try {
    const raw = await readFile(LONGTOU2_BT, 'utf8')
    const parsed = JSON.parse(raw)
    const data = {
      ok: true,
      available: true,
      ...parsed,
      warning: '样本回测仅作信号质量参考：n 很小，不得当作收益预期，也不构成买卖指令。',
    }
    cacheSet('longtou2bt', data, 5 * 60 * 1000)
    sendJson(res, 200, data)
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      sendJson(res, 200, {
        ok: true,
        available: false,
        note: '尚未生成龙头二波回测快照（PIRS_Lite/data/longtou2_backtest.json）。',
      })
    } else {
      sendJson(res, 502, { ok: false, error: 'longtou2 backtest unavailable', detail: String(err).slice(0, 200) })
    }
  } finally {
    release()
  }
}

// 基金 → 跟踪指数代理映射：只读数据文件（pirs-panel-backend/data/track_index.json），不含业务逻辑。
async function handleTrackIndex(req, res) {
  if (!methodGet(req, res)) return
  let force = false
  try {
    const u = new URL(req.url || '/', 'http://127.0.0.1')
    force = u.searchParams.get('force') === '1'
  } catch { /* ignore */ }
  if (!force) {
    const hit = cacheGet('trackIndex')
    if (hit) { sendJson(res, 200, hit); return }
  }
  const release = enterQueue(res)
  if (!release) return
  try {
    const raw = await readFile(TRACK_INDEX_JSON, 'utf8')
    const parsed = JSON.parse(raw)
    const data = { ok: true, available: true, ...parsed }
    cacheSet('trackIndex', data, 10 * 60 * 1000)
    sendJson(res, 200, data)
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      sendJson(res, 200, { ok: true, available: false, map: {}, not_applicable: {},
        note: '尚未登记基金跟踪指数映射（pirs-panel-backend/data/track_index.json）。' })
    } else {
      sendJson(res, 502, { ok: false, error: 'track index unavailable', detail: String(err).slice(0, 200) })
    }
  } finally {
    release()
  }
}

async function handleStrategyStats(req, res) {
  if (!methodGet(req, res)) return
  let force = false
  try {
    const u = new URL(req.url || '/', 'http://127.0.0.1')
    force = u.searchParams.get('force') === '1'
  } catch { /* ignore */ }
  if (!force) {
    const hit = cacheGet('strategyStats')
    if (hit) { sendJson(res, 200, hit); return }
  }
  const release = enterQueue(res)
  if (!release) return
  try {
    const raw = await readFile(STRATEGY_STATS, 'utf8')
    const parsed = JSON.parse(raw)
    const data = { ok: true, available: true, ...parsed }
    cacheSet('strategyStats', data, 5 * 60 * 1000)
    sendJson(res, 200, data)
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      sendJson(res, 200, {
        ok: true,
        available: false,
        note: '尚未生成策略回测快照（PIRS_Lite/data/strategy_stats.json）。',
      })
    } else {
      sendJson(res, 502, { ok: false, error: 'strategy stats unavailable', detail: String(err).slice(0, 200) })
    }
  } finally {
    release()
  }
}

export function apply(ctx) {
  ctx.inject(['webServer'], (scope) => {
    const route = (path, handler) => {
      scope.effect(() => scope.webServer.register({
        kind: 'exact',
        path,
        auth: 'required',
        handler,
      }), 'pirs-panel: ' + path)
    }
    route('/api/pirs-panel/summary', (req, res) => handleRead(req, res, 'portfolio_summary'))
    route('/api/pirs-panel/positions', (req, res) => handleRead(req, res, 'positions_list'))
    route('/api/pirs-panel/pnl', (req, res) => handleRead(req, res, 'pnl_report'))
    route('/api/pirs-panel/cash', (req, res) => handleRead(req, res, 'cash_summary'))
    route('/api/pirs-panel/strategies', handleStrategies)
    route('/api/pirs-panel/strategy-stats', handleStrategyStats)
    route('/api/pirs-panel/strategy-backtest', handleLongtou2Backtest)
    route('/api/pirs-panel/market/track-index', handleTrackIndex)
    route('/api/pirs-panel/market/indices', handleIndices)
    route('/api/pirs-panel/market/quotes', handleQuotes)
    route('/api/pirs-panel/market/sectors', handleSectors)
    route('/api/pirs-panel/market/minute', handleMinute)
    route('/api/pirs-panel/market/fundnav', handleFundnav)
    route('/api/pirs-panel/market/kline', handleKline)
    route('/api/pirs-panel/market/finance', handleFinance)
    route('/api/pirs-panel/screen', handleScreen)
  })
}
