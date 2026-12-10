// C6：PIRS 五面板（行情走势 / 自选库 / 策略选股 / 板块热点 / 我的持仓）。
// 只读：仅 GET 固定接口，same-origin，不保存或传递 token；无写库、无新增依赖。
// 行情/板块为 LIMITED 数据源快照（腾讯行情 / 同花顺问财），非交易所官方直连。
window.__ModuleLoader__.load({
  id: 'pirs-panel-backend',
  factory(require) {
    const React = require('react')
    const { useEffect, useRef } = React

    const TAB_ID = 'pirs-panel'
    const TAB_KIND = 'pirs-panel'
    const SLOT_NAME = 'sidebar.right.pane.tab'
    const FETCH_TIMEOUT_MS = 40000
    const STYLE_ID = 'pirs-panel-style'
    const WATCH_KEY = 'pirs-watchlist-v2'

    const TOP_TABS = [
      { key: 'market', label: '行情走势' },
      { key: 'watch', label: '自选库' },
      { key: 'strategy', label: '策略选股' },
      { key: 'sector', label: '板块热点' },
      { key: 'portfolio', label: '我的持仓' },
    ]

    const FEATURED = [
      { name: '双档 MACD 波段', tone: '趋势', desc: '绿柱翻红买、红柱翻绿清仓；牛市/常态双档参数切换。',
        chips: ['日线', '场内 ETF', '趋势'], kind: 'macd' },
      { name: '布林回踩起涨 BPR', tone: '回踩', desc: '下轨抬头 B1 主买点 + 中轨突破 B2 确认，六级卖出。',
        chips: ['日线', '个股', '回踩'], kind: 'bpr' },
      { name: '一夜持股法', tone: '短线', desc: '6 硬条件选股，14:30 后建仓、次日 10:00 前清仓。',
        chips: ['分时', '个股', '短线'], kind: 'overnight' },
      { name: '龙头二波选股', tone: '事件', desc: '20日内≥2次涨停的龙头，缩量回踩3~12日不破位，放量重启日介入；读盘后快照。',
        chips: ['日线', '个股', '二波'], kind: 'longtou2' },
      { name: 'GS 双轨 G 点', tone: '择时', desc: '决策线（3/7/13/27 均线合成基准线 + 十级迟滞）上穿基准线出 G 点，再叠加站上 MA20/MA60 与 1.2 倍量能；读盘后快照。',
        chips: ['日线', '个股', '择时'], kind: 'gs' },
      { name: '均线多头趋势', tone: '趋势', desc: 'MA5>MA10>MA20 且量价齐升，顺势持有。',
        chips: ['日线', '个股', '趋势'] },
      { name: '低估值高 ROE', tone: '价值', desc: 'PE<20、ROE>15%、净利润稳定增长的基本面筛选。',
        chips: ['基本面', '个股', '价值'] },
    ]

    const STRATEGY_KIND = {
      'st-macd-band-etf-v1': 'macd',
      'st-boll-pullback-bpr-v1': 'bpr',
      'st-overnight-hold-yy-v1': 'overnight',
      'st-longtou2-wave2-v1': 'longtou2',
      'st-gs-dual-gpoint-v1': 'gs',
    }

    const STRATEGY_NAME = {
      'st-macd-band-etf-v1': 'MACD 双档波段',
      'st-boll-pullback-bpr-v1': '布林回踩起涨 BPR',
      'st-overnight-hold-yy-v1': '一夜持股法',
      'st-longtou2-wave2-v1': '龙头二波选股',
      'st-gs-dual-gpoint-v1': 'GS 双轨 G 点',
    }

    const DEFAULT_GROUPS = [
      { id: 'default', name: '默认' },
      { id: 'etf', name: 'ETF' },
      { id: 'strategy', name: '策略命中' },
    ]

    const DEFAULT_WATCH = {
      groups: DEFAULT_GROUPS,
      stock: [
        { code: '600519', name: '贵州茅台', type: 'stock', group: 'default' },
        { code: '300750', name: '宁德时代', type: 'stock', group: 'default' },
        { code: '002594', name: '比亚迪', type: 'stock', group: 'default' },
        { code: '601318', name: '中国平安', type: 'stock', group: 'default' },
        { code: '600036', name: '招商银行', type: 'stock', group: 'default' },
        { code: '510300', name: '沪深300ETF', type: 'etf', group: 'etf' },
        { code: '510500', name: '中证500ETF', type: 'etf', group: 'etf' },
        { code: '159915', name: '创业板ETF', type: 'etf', group: 'etf' },
        { code: '512480', name: '半导体ETF', type: 'etf', group: 'etf' },
        { code: '588170', name: '科创芯片ETF', type: 'etf', group: 'etf' },
      ],
      fund: [],
      other: [
        { code: 'sh000001', name: '上证指数' },
        { code: 'sz399001', name: '深证成指' },
        { code: 'sz399006', name: '创业板指' },
        { code: 'sh000300', name: '沪深300' },
        { code: 'sh000905', name: '中证500' },
        { code: 'sh000688', name: '科创50' },
      ],
    }

    const isNil = (v) => v === null || v === undefined || v === ''
    const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null }

    const money = (v) => {
      if (isNil(v)) return '—'
      const n = Number(v)
      if (!Number.isFinite(n)) return String(v)
      return n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    }
    const pct = (v) => {
      if (isNil(v)) return '—'
      const n = Number(v)
      if (!Number.isFinite(n)) return '—'
      return (n * 100).toFixed(2) + '%'
    }
    const pctNum = (v) => {
      if (isNil(v)) return '—'
      const n = Number(v)
      if (!Number.isFinite(n)) return '—'
      return (n > 0 ? '+' : '') + n.toFixed(2) + '%'
    }
    const priceText = (v) => {
      if (isNil(v)) return '—'
      const n = Number(v)
      if (!Number.isFinite(n)) return '—'
      return Math.abs(n) < 10 ? n.toFixed(3) : n.toFixed(2)
    }
    const text = (v) => (isNil(v) ? '—' : String(v))
    const signCls = (v) => {
      const n = Number(v)
      if (!Number.isFinite(n) || n === 0) return ''
      return n > 0 ? 'pp-up' : 'pp-down'
    }
    const fmtDate = (s) => {
      const t = String(s || '')
      if (/^\d{8}$/.test(t)) return t.slice(4, 6) + '-' + t.slice(6, 8)
      return t || '—'
    }
    const fmtDateTime = (s) => {
      if (!s) return '—'
      return String(s).replace('T', ' ').slice(0, 16)
    }
    const fmtHM = (t) => {
      const s = String(t || '')
      if (/^\d{3,4}$/.test(s)) return s.padStart(4, '0').slice(0, 2) + ':' + s.slice(2, 4)
      return s || '—'
    }
    const secTypeText = (v) => {
      const m = { fund: '基金', stock: '股票', etf: 'ETF', money: '货币类', synthetic: '合成资产' }
      return isNil(v) ? '—' : (m[v] || String(v) + '（未知类型）')
    }
    const qualityText = (v) => {
      const m = {
        unverified_zero: '零值未核实（不代表确认为 0）',
        recorded_unverified: '有记录值，来源未核验',
        unknown: '未知',
      }
      return isNil(v) ? '未知' : (m[v] || String(v) + '（未知质量）')
    }
    const lockText = (v) => {
      const n = Number(v)
      if (n === 0) return '未锁定'
      if (n === 1) return '已锁定'
      return '未知'
    }
    const cashText = (cash) => {
      if (!cash || typeof cash !== 'object') return '—'
      const amount = money(cash.amount)
      const st = cash.currency_status
      const status = Array.isArray(st)
        ? (st.includes('UNKNOWN') ? '币种待确认' : st.join('/'))
        : (st ? String(st) : '')
      return status ? amount + '（' + status + '）' : amount
    }
    // 场外基金没有自己的 K 线：登记「跟踪指数代理」后，详情页展示该代理的 K 线/MACD。
    // 映射不硬编码在前端，改为读 GET /api/pirs-panel/market/track-index
    // （数据文件 pirs-panel-backend/data/track_index.json；口径与来源见 12_面板基金跟踪指数映射.md）。
    let trackIndex = null
    let trackIndexPromise = null
    const loadTrackIndex = () => {
      if (trackIndex) return Promise.resolve(trackIndex)
      if (!trackIndexPromise) {
        trackIndexPromise = apiGet('/api/pirs-panel/market/track-index')
          .then((d) => { trackIndex = d || { map: {}, not_applicable: {} }; return trackIndex })
          .catch(() => { trackIndex = { map: {}, not_applicable: {}, error: true }; return trackIndex })
      }
      return trackIndexPromise
    }

    const symbolOf = (code) => {
      const c = String(code || '')
      if (/^[69]/.test(c) || /^5/.test(c)) return 'sh' + c
      if (/^[0123]/.test(c) || /^1[5-8]/.test(c)) return 'sz' + c
      if (/^[48]/.test(c)) return 'bj' + c
      return 'sh' + c
    }
    const describeError = (err) => {
      const msg = err && err.message ? err.message : String(err)
      if (msg === 'unauthorized') return '未认证：请确认当前处于已登录的 DSH GUI 会话。'
      if (msg === 'not-json') return '接口返回非 JSON。'
      if (msg === 'ok-false') return '接口返回 ok≠true。'
      if (/HTTP 404/.test(msg)) return '接口未启用：新增后端路由需重启 DSH 宿主后生效。'
      if (msg === 'AbortError' || /aborted/i.test(msg)) return '请求超时，请点「刷新」重试。'
      return '读取失败：' + msg
    }

    const CSS = [
      '.pp-root{height:100%;min-height:0;display:flex;flex-direction:column;--pp-bg:#0f141d;--pp-panel:#161b23;--pp-panel2:#1d232d;--pp-line:#2a3240;--pp-fg:#e6edf3;--pp-dim:#8b98a9;--pp-up:#ff5d5d;--pp-down:#2ecc8f;--pp-accent:#4c8dff;--pp-warn:#ffb020;--pp-danger:#ff5d5d;--pp-ok:#2ecc8f}',
      '.pp{box-sizing:border-box;color:var(--pp-fg);width:100%;flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;',
      'padding:12px;background:radial-gradient(420px 220px at 12% -8%,rgba(76,141,255,.12),transparent 62%),linear-gradient(170deg,var(--pp-bg),#121824);',
      'font:13px/1.5 -apple-system,"HarmonyOS Sans","Noto Sans CJK SC",system-ui,sans-serif}',
      '.pp *{box-sizing:border-box}',
      '.pp-title-box{min-width:0}',
      '.pp-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin:0 0 10px}',
      '.pp-title{font-size:17px;font-weight:700;margin:0;letter-spacing:.2px}',
      '.pp-sub{font-size:11px;color:var(--pp-dim);margin-top:2px}',
      '.pp-actions{display:flex;align-items:center;gap:8px;flex:0 0 auto}',
      '.pp-dot{width:7px;height:7px;border-radius:50%;background:var(--pp-dim);display:inline-block;margin-right:2px;vertical-align:middle}',
      '.pp-dot.on{background:var(--pp-ok)} .pp-dot.err{background:var(--pp-danger)}',
      '.pp-btn{font:inherit;font-size:12px;padding:5px 12px;border-radius:999px;border:1px solid var(--pp-line);background:var(--pp-panel2);color:var(--pp-fg);cursor:pointer}',
      '.pp-btn:active{background:var(--pp-line)} .pp-btn:disabled{opacity:.5}',
      '.pp-btn.primary{background:rgba(76,141,255,.16);border-color:var(--pp-accent);color:var(--pp-accent)}',
      '.pp-tabs{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px;padding:0 0 10px}',
      '.pp-tab{font:inherit;font-size:10.5px;padding:6px 1px;border-radius:999px;border:1px solid var(--pp-line);background:var(--pp-panel2);color:var(--pp-dim);cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center}',
      '.pp-tab.on{background:rgba(76,141,255,.16);border-color:var(--pp-accent);color:var(--pp-accent);font-weight:600}',
      '.pp-subtabs{display:flex;gap:6px;margin:2px 0 10px;overflow-x:auto;scrollbar-width:none}',
      '.pp-subtabs::-webkit-scrollbar{display:none}',
      '.pp-subtab{font:inherit;font-size:11.5px;padding:4px 10px;border-radius:8px;border:1px solid var(--pp-line);background:transparent;color:var(--pp-dim);cursor:pointer;white-space:nowrap}',
      '.pp-subtab.on{background:var(--pp-panel2);border-color:var(--pp-accent);color:var(--pp-fg)}',
      '.pp-content{min-height:40px}',
      '.pp-stack{display:flex;flex-direction:column;gap:10px}',
      '.pp-cards{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}',
      '.pp-card{background:var(--pp-panel);border:1px solid var(--pp-line);border-radius:12px;padding:10px;min-width:0}',
      '.pp-k{font-size:11px;color:var(--pp-dim)}',
      '.pp-v{font-size:15px;font-weight:600;margin-top:4px;font-variant-numeric:tabular-nums;word-break:break-all}',
      '.pp-v.pp-up{color:var(--pp-up)} .pp-v.pp-down{color:var(--pp-down)} .pp-v.pp-warn{color:var(--pp-warn)}',
      '.pp-note-inline{font-size:10.5px;color:var(--pp-dim);margin-top:3px}',
      '.pp-sec{font-size:12.5px;font-weight:600;color:var(--pp-dim);margin:2px 2px 0;display:flex;align-items:center;gap:6px}',
      '.pp-count{font-size:10.5px;font-weight:500;background:var(--pp-panel2);border:1px solid var(--pp-line);border-radius:999px;padding:0 7px;color:var(--pp-dim)}',
      '.pp-note{margin:0;font-size:11px;line-height:1.55;color:var(--pp-dim)}',
      '.pp-err{color:var(--pp-danger);margin:0;line-height:1.6;font-size:12.5px}',
      '.pp-index-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:7px}',
      '.pp-idx{display:flex;flex-direction:column;gap:3px;text-align:left;font:inherit;color:inherit;background:var(--pp-panel);border:1px solid var(--pp-line);border-radius:12px;padding:9px 9px 8px;cursor:pointer;min-width:0}',
      '.pp-idx.on{border-color:var(--pp-accent);background:rgba(76,141,255,.10)}',
      '.pp-idx-name{font-size:11px;color:var(--pp-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.pp-idx-price{font-size:15px;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:-.2px}',
      '.pp-idx-chg{font-size:10.5px;font-variant-numeric:tabular-nums}',
      '.pp-up{color:var(--pp-up)} .pp-down{color:var(--pp-down)}',
      '.pp-chart-card{background:var(--pp-panel);border:1px solid var(--pp-line);border-radius:12px;padding:10px 10px 8px}',
      '.pp-chart-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px}',
      '.pp-chart-title{font-size:12.5px;font-weight:600}',
      '.pp-chart-sub{font-size:10.5px;color:var(--pp-dim)}',
      '.pp-svg{display:block;width:100%;height:118px;margin-top:6px}',
      '.pp-chart-x{display:flex;justify-content:space-between;font-size:10px;color:var(--pp-dim);margin-top:2px;font-variant-numeric:tabular-nums}',
      '.pp-kv{display:grid;grid-template-columns:repeat(2,1fr);gap:6px}',
      '.pp-kvrow{background:var(--pp-panel);border:1px solid var(--pp-line);border-radius:10px;padding:7px 9px;display:flex;justify-content:space-between;gap:8px;min-width:0}',
      '.pp-kvrow .pp-k{flex:0 0 auto} .pp-kvrow .pp-v{font-size:12.5px;margin:0}',
      '.pp-list{display:flex;flex-direction:column;gap:7px}',
      '.pp-row{display:flex;align-items:center;gap:9px;width:100%;text-align:left;font:inherit;color:inherit;background:var(--pp-panel);border:1px solid var(--pp-line);border-radius:11px;padding:9px 10px;cursor:pointer}',
      '.pp-row:active{background:var(--pp-panel2)}',
      '.pp-row-main{flex:1 1 auto;min-width:0}',
      '.pp-row-name{font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.pp-row-sub{font-size:10.5px;color:var(--pp-dim);margin-top:2px;display:flex;gap:5px;align-items:center;flex-wrap:wrap}',
      '.pp-row-right{flex:0 0 auto;text-align:right}',
      '.pp-row-price{font-size:13.5px;font-weight:600;font-variant-numeric:tabular-nums}',
      '.pp-row-pct{font-size:10.5px;font-variant-numeric:tabular-nums;margin-top:2px}',
      '.pp-tag{display:inline-block;font-size:9.5px;line-height:1.5;padding:0 5px;border-radius:999px;border:1px solid var(--pp-line);color:var(--pp-dim)}',
      '.pp-badge{display:inline-block;font-size:10.5px;line-height:1.6;padding:0 6px;border-radius:999px;border:1px solid var(--pp-line);color:var(--pp-dim);margin:2px 4px 0 0;opacity:.95}',
      '.pp-badge.ok{color:var(--pp-ok);border-color:var(--pp-ok)}',
      '.pp-badge.warn{color:var(--pp-warn);border-color:var(--pp-warn)}',
      '.pp-badge.danger{color:var(--pp-danger);border-color:var(--pp-danger)}',
      '.pp-chip{display:inline-block;font-size:10px;line-height:1.6;padding:0 7px;border-radius:7px;background:var(--pp-panel2);border:1px solid var(--pp-line);color:var(--pp-dim);margin:3px 4px 0 0}',
      '.pp-quality{display:block;width:100%;text-align:left;font:inherit;color:var(--pp-fg);background:var(--pp-panel2);border:1px dashed var(--pp-warn);border-radius:12px;padding:9px 11px;margin:0;cursor:pointer;font-size:12px;line-height:1.5}',
      '.pp-sector-row{display:flex;align-items:center;gap:8px;background:var(--pp-panel);border:1px solid var(--pp-line);border-radius:10px;padding:8px 10px}',
      '.pp-rank{flex:0 0 18px;font-size:10.5px;color:var(--pp-dim);font-variant-numeric:tabular-nums;text-align:center}',
      '.pp-sector-main{flex:1 1 auto;min-width:0}',
      '.pp-sector-name{font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.pp-sector-sub{font-size:9.5px;color:var(--pp-dim);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.pp-sector-meta{font-size:9.5px;color:var(--pp-dim);margin-top:3px;line-height:1.4}',
      '.pp-bar-track{height:3px;border-radius:99px;background:var(--pp-panel2);margin-top:5px;overflow:hidden}',
      '.pp-bar-fill{height:100%;border-radius:99px;display:block}',
      '.pp-bar-fill.up{background:var(--pp-up)} .pp-bar-fill.down{background:var(--pp-down)}',
      '.pp-sector-chg{flex:0 0 auto;font-size:13px;font-weight:600;font-variant-numeric:tabular-nums}',
      '.pp-strategy{display:block;width:100%;text-align:left;font:inherit;color:inherit;background:var(--pp-panel);border:1px solid var(--pp-line);border-radius:12px;padding:11px;cursor:pointer}',
      '.pp-strategy:active{background:var(--pp-panel2)}',
      '.pp-strategy-head{display:flex;align-items:center;justify-content:space-between;gap:8px}',
      '.pp-strategy-name{font-size:13.5px;font-weight:700}',
      '.pp-strategy-desc{font-size:11.5px;color:var(--pp-dim);line-height:1.55;margin-top:5px}',
      '.pp-strategy-meta{font-size:10.5px;color:var(--pp-dim);margin-top:6px;display:flex;gap:8px;flex-wrap:wrap}',
      '.pp-skel{height:88px;border-radius:12px;background:linear-gradient(90deg,var(--pp-panel) 25%,var(--pp-panel2) 37%,var(--pp-panel) 63%);background-size:400% 100%;animation:ppsk 1.2s ease infinite;border:1px solid var(--pp-line)}',
      '@keyframes ppsk{0%{background-position:100% 0}100%{background-position:0 0}}',
      '.pp-loading{display:flex;flex-direction:column;gap:8px}',
      '.pp-add{display:inline-flex;align-items:center;gap:4px}',
      '.pp-dlg{position:fixed;left:0;right:0;bottom:0;top:auto;width:100%;max-width:100%;margin:0;border:none;border-radius:16px 16px 0 0;padding:0;background:var(--pp-panel,#161b23);color:var(--pp-fg,#e6edf3);font:inherit;max-height:82vh;box-shadow:0 -10px 40px rgba(0,0,0,.45);z-index:100;isolation:isolate}',
      '.pp-dlg::backdrop{background:rgba(0,0,0,.55)}',
      '.pp-dlg-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px;border-bottom:1px solid var(--pp-line);position:sticky;top:0;background:var(--pp-panel,#161b23);z-index:1}',
      '.pp-dlg-title{font-size:14px;font-weight:600;line-height:1.4;word-break:break-all}',
      '.pp-dlg-body{padding:12px;overflow-y:auto;max-height:66vh;display:flex;flex-direction:column;gap:8px}',
      '.pp-dlg-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:4px}',
      '.pp-input{font:inherit;width:100%;padding:9px 10px;border-radius:10px;border:1px solid var(--pp-line);background:var(--pp-panel2);color:var(--pp-fg);outline:none}',
      '.pp-foot{font-size:10px;line-height:1.55;color:var(--pp-dim);border-top:1px dashed var(--pp-line);padding-top:8px;margin-top:2px}',
      '.pp-hero{display:flex;align-items:flex-end;justify-content:space-between;gap:8px;padding:2px 2px 4px}',
      '.pp-hero-name{font-size:15px;font-weight:700}',
      '.pp-hero-code{font-size:10.5px;color:var(--pp-dim);margin-left:6px;font-weight:400}',
      '.pp-hero-price{font-size:22px;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:-.4px}',
      '.pp-hero-sub{font-size:11px;font-variant-numeric:tabular-nums;margin-top:1px}',
      '.pp-chart2{background:var(--pp-panel);border:1px solid var(--pp-line);border-radius:12px;padding:8px 6px 4px;margin-top:6px}',
      '.pp-candle{display:block;width:100%;height:150px}',
      '.pp-macd{display:block;width:100%;height:104px;margin-top:4px}',
      '.pp-chart-tools{display:flex;gap:6px;align-items:center;justify-content:flex-end;margin:2px 2px 4px}',
      '.pp-zoom{font:inherit;font-size:12px;line-height:1;padding:5px 10px;border-radius:8px;border:1px solid var(--pp-line);background:transparent;color:var(--pp-fg)}',
      '.pp-zoom:active{background:var(--pp-panel2)}',
      '.pp-chart2 svg{touch-action:none;user-select:none}',
      '.pp-chart-box{display:flex;flex-direction:column}',
      '.pp-chart-box.pp-chart-full{position:fixed;left:0;right:0;top:0;bottom:0;z-index:130;background:var(--pp-bg,#0b0f14);padding:8px;border-radius:0;display:flex;flex-direction:column;gap:4px;overflow:hidden}',
      '.pp-chart-box.pp-chart-full .pp-chart2{flex:1 1 auto;overflow:hidden;display:flex;flex-direction:column;justify-content:center;margin:0}',
      '.pp-chart-box.pp-chart-full .pp-candle{height:44vh}',
      '.pp-chart-box.pp-chart-full .pp-macd{height:16vh}',
      '.pp-chart-box.pp-chart-rot{left:50%;top:50%;right:auto;bottom:auto;width:100vh;height:100vw;margin-left:-50vh;margin-top:-50vw;transform:rotate(90deg);transform-origin:center center}',
      '.pp-chart-box.pp-chart-rot .pp-chart-plot{position:relative;flex:1 1 auto;min-height:0}',
      '.pp-chart-box.pp-chart-rot .pp-chart-plot .pp-svg{position:absolute;left:0;top:0;width:100%;height:100%;margin:0}',
      '.pp-chart-box.pp-chart-rot .pp-chart-plot .pp-chart-x{position:absolute;left:0;right:0;bottom:0;padding:0 4px}',
      '.pp-chart-box.pp-chart-rot .pp-candle{height:46vw}',
      '.pp-chart-box.pp-chart-rot .pp-macd{height:15vw}',
      '.pp-chart-box.pp-chart-rot .pp-chart-tools{justify-content:center}',
      '.pp-dlg.pp-dlg-full{top:0;bottom:0;max-height:100vh;border-radius:0}',
      '.pp-dlg.pp-dlg-full .pp-dlg-body{max-height:calc(100vh - 52px)}',
      '.pp-fs-host{position:relative}',
      '.pp-fs-host.pp-fs-on{display:flex;flex-direction:column;height:100%;min-height:0}',
      '.pp-dlg-body.pp-fs-on{overflow:visible}',
      '.pp-chart-box.pp-fs-fill.pp-chart-rot{position:absolute;left:50%;top:50%;width:100vh;height:100vw;margin-left:-50vh;margin-top:-50vw;transform:rotate(90deg);transform-origin:center center;z-index:5;padding:8px;background:var(--pp-bg,#0b0f14)}',
      '.pp-chart-box.pp-fs-fill.pp-chart-rot .pp-chart2{flex:1 1 auto}',
      '.pp-chart-box.pp-fs-fill.pp-chart-rot .pp-candle{height:44vw}',
      '.pp-chart-box.pp-fs-fill.pp-chart-rot .pp-macd{height:15vw}',
      '.pp-chart-box.pp-fs-fill.pp-chart-rot .pp-svg{height:70vw;margin:0}',
      '.pp-fs-host.pp-fs-on > *:not(.pp-chart-box){display:none}',
      '.pp-chart-box.pp-fs-fill{flex:1 1 auto;display:flex;flex-direction:column;overflow:hidden;min-height:0}',
      '.pp-chart-box.pp-fs-fill .pp-chart2{flex:1 1 auto;display:flex;flex-direction:column;justify-content:center;overflow:hidden;min-height:0}',
      '.pp-chart-box.pp-fs-fill .pp-candle{height:46vh}',
      '.pp-chart-box.pp-fs-fill .pp-macd{height:17vh}',
      '.pp-chart-box.pp-fs-fill .pp-svg{height:60vh;margin:0}',
      '.pp-chart-box.pp-chart-full .pp-svg{height:62vh;margin:0}',
      '.pp-chart-box.pp-chart-rot .pp-svg{height:52vw;margin:0}',
      '.pp-groups{display:flex;gap:5px;overflow-x:auto;padding:0 0 8px;scrollbar-width:none}',
      '.pp-groups::-webkit-scrollbar{display:none}',
      '.pp-group{font:inherit;font-size:10.5px;padding:4px 9px;border-radius:999px;border:1px solid var(--pp-line);background:transparent;color:var(--pp-dim);cursor:pointer;white-space:nowrap}',
      '.pp-group.on{background:var(--pp-panel2);border-color:var(--pp-accent);color:var(--pp-fg)}',
      '.pp-hit{display:flex;align-items:center;gap:8px;background:var(--pp-panel);border:1px solid var(--pp-line);border-radius:11px;padding:8px 9px}',
      '.pp-hit-main{flex:1 1 auto;min-width:0}',
      '.pp-hit-name{font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.pp-hit-sub{font-size:10px;color:var(--pp-dim);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.pp-hit-right{flex:0 0 auto;text-align:right}',
      '.pp-hit-pct{font-size:11px;font-variant-numeric:tabular-nums}',
      '.pp-hit-price{font-size:12.5px;font-weight:600;font-variant-numeric:tabular-nums}',
      '@media (prefers-color-scheme:light){.pp-root{--pp-bg:#f5f7fb;--pp-panel:#ffffff;--pp-panel2:#eef1f5;--pp-line:#dde3ea;--pp-fg:#1f2937;--pp-dim:#6b7280;--pp-up:#e5484d;--pp-down:#12a06b;--pp-accent:#2563eb;--pp-warn:#b45309;--pp-danger:#dc2626;--pp-ok:#12a06b}.pp{background:radial-gradient(420px 220px at 12% -8%,rgba(37,99,235,.08),transparent 62%),linear-gradient(170deg,#f8fafc,#eef2f8)}}',
      '@media (max-width:360px){.pp-index-grid{grid-template-columns:repeat(3,1fr);gap:5px}.pp-idx{padding:7px 6px}.pp-idx-price{font-size:13.5px}.pp-kv{grid-template-columns:1fr}}',
    ].join('\n')

    const ensureStyle = () => {
      if (typeof document === 'undefined') return
      if (document.getElementById(STYLE_ID)) return
      const s = document.createElement('style')
      s.id = STYLE_ID
      s.textContent = CSS
      document.head.appendChild(s)
    }

    const loadWatch = () => {
      const fallback = () => JSON.parse(JSON.stringify(DEFAULT_WATCH))
      try {
        const raw = window.localStorage.getItem(WATCH_KEY)
        if (!raw) return fallback()
        const d = JSON.parse(raw)
        const groups = Array.isArray(d.groups) && d.groups.length
          ? d.groups.map((g) => ({ id: String(g.id), name: String(g.name || g.id) }))
          : JSON.parse(JSON.stringify(DEFAULT_GROUPS))
        const norm = (arr, def) => (Array.isArray(arr) ? arr : []).map((x) => ({
          ...x,
          group: x && x.group ? x.group : def,
        }))
        return {
          groups,
          stock: norm(d.stock, 'default'),
          fund: norm(d.fund, 'default'),
          other: norm(d.other, 'default'),
        }
      } catch (e) {
        return fallback()
      }
    }

    const Panel = () => {
      const rootRef = useRef(null)

      useEffect(() => {
        ensureStyle()
        const host = rootRef.current
        if (!host) return undefined

        let disposed = false

        const S = {
          top: 'market',
          market: { data: null, loading: false, error: null, selected: 'sh000001', mode: 'minute', minute: { code: '', data: null, loading: false, error: null } },
          watch: {
            sub: 'stock',
            filter: 'all',
            entries: loadWatch(),
            quotes: {},
            loading: false,
            error: null,
            funds: null,
            fundsLoading: false,
            fundsError: null,
            fundNav: {},
            fundNavLoading: false,
            fundNavError: null,
            activeGroup: 'all',
            detail: null,
            screen: null,
          },
          strategy: { sub: 'featured', data: null, loading: false, error: null, stats: null, statsLoading: false, statsError: null },
          sector: { kind: 'industry', order: 'desc', data: {}, loading: {}, error: {} },
          portfolio: { sub: 'summary', data: {}, loading: {}, error: {} },
        }

        const el = (tag, cls) => {
          const node = document.createElement(tag)
          if (cls) node.className = cls
          return node
        }
        const txt = (tag, cls, v) => {
          const node = el(tag, cls)
          node.textContent = v === undefined || v === null ? '' : String(v)
          return node
        }
        const badge = (label, tone) => {
          const b = el('span', 'pp-badge' + (tone ? ' ' + tone : ''))
          b.textContent = label
          return b
        }
        const tag = (label) => {
          const b = el('span', 'pp-tag')
          b.textContent = label
          return b
        }
        const chip = (label) => {
          const c = el('span', 'pp-chip')
          c.textContent = label
          return c
        }
        const kvRow = (k, v, cls) => {
          const r = el('div', 'pp-kvrow')
          const a = el('span', 'pp-k'); a.textContent = k
          const b = el('span', 'pp-v' + (cls ? ' ' + cls : '')); b.textContent = v
          r.append(a, b)
          return r
        }
        const statCard = (label, value, noteText, valueCls) => {
          const c = el('div', 'pp-card')
          c.append(txt('div', 'pp-k', label), txt('div', 'pp-v' + (valueCls ? ' ' + valueCls : ''), value))
          if (noteText) c.appendChild(txt('div', 'pp-note-inline', noteText))
          return c
        }
        const sectionTitle = (t, count) => {
          const s = el('div', 'pp-sec')
          s.append(document.createTextNode(t))
          if (count !== undefined) s.appendChild(txt('span', 'pp-count', count))
          return s
        }
        const note = (t) => txt('p', 'pp-note', t)
        const foot = (t) => txt('div', 'pp-foot', t)

        // ---- 外壳 ----
        const section = el('section', 'pp')
        section.setAttribute('aria-label', 'PIRS 投资面板')

        const head = el('div', 'pp-head')
        const titleBox = el('div', 'pp-title-box')
        titleBox.append(
          txt('h2', 'pp-title', 'PIRS 面板'),
          txt('div', 'pp-sub', '只读 · 五面板 · v0.6.24 · 行情/板块 LIMITED')
        )
        const actions = el('div', 'pp-actions')
        const statusDot = el('span', 'pp-dot')
        const refresh = el('button', 'pp-btn'); refresh.type = 'button'; refresh.textContent = '刷新'
        actions.append(statusDot, refresh)
        head.append(titleBox, actions)

        const tabBar = el('div', 'pp-tabs')
        const tabButtons = {}
        TOP_TABS.forEach((v) => {
          const b = el('button', 'pp-tab'); b.type = 'button'; b.textContent = v.label
          b.addEventListener('click', () => selectTop(v.key))
          tabButtons[v.key] = b
          tabBar.appendChild(b)
        })

        const content = el('div', 'pp-content')
        section.append(head, tabBar, content)
        host.appendChild(section)

        // ---- 详情抽屉 ----
        const dlg = el('dialog', 'pp-dlg')
        dlg.setAttribute('aria-label', '详情')
        const dlgHead = el('div', 'pp-dlg-head')
        const dlgTitle = el('div', 'pp-dlg-title')
        const dlgClose = el('button', 'pp-btn'); dlgClose.type = 'button'; dlgClose.textContent = '关闭'
        dlgHead.append(dlgTitle, dlgClose)
        const dlgBody = el('div', 'pp-dlg-body')
        dlg.append(dlgHead, dlgBody)
        host.appendChild(dlg)

        const openDialog = () => {
          if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal() }
          else dlg.setAttribute('open', '')
        }
        const closeDialog = () => {
          dlg.classList.remove('pp-dlg-full')
          document.body.style.overflow = ''
          if (typeof dlg.close === 'function') { if (dlg.open) dlg.close() }
          else dlg.removeAttribute('open')
        }
        dlgClose.addEventListener('click', closeDialog)
        // 返回键 / Esc：先退全屏，再考虑关弹窗
        dlg.addEventListener('cancel', (e) => {
          if (exitChartFullscreen()) { e.preventDefault(); return }
          dlg.classList.remove('pp-dlg-full')
          document.body.style.overflow = ''
        })
        dlg.addEventListener('close', () => {
          exitChartFullscreen()
          dlg.classList.remove('pp-dlg-full')
          document.body.style.overflow = ''
        })
        document.addEventListener('keydown', (e) => {
          if (e.key === 'Escape' && exitChartFullscreen()) e.preventDefault()
        })
        dlg.addEventListener('click', (e) => { if (e.target === dlg) closeDialog() })

        const showDetail = (titleText, rows, extra) => {
          dlgTitle.textContent = titleText
          dlgBody.textContent = ''
          const box = el('div', 'pp-kv')
          rows.forEach(([k, v]) => box.appendChild(kvRow(k, v)))
          dlgBody.appendChild(box)
          if (extra) dlgBody.appendChild(extra)
          openDialog()
        }

        // ---- 通用请求 + 本地缓存（先显后刷） ----
        const LS_PREFIX = 'pirs-cache:'
        const LS_FRESH_MS = 2 * 60 * 1000          // 2 分钟内命中缓存、不后台刷新
        const LS_MAX_MS = 24 * 60 * 60 * 1000      // 默认 24 小时内旧数据可先上屏
        const LS_MAX_LIVE_MS = 30 * 60 * 1000      // 行情/分时类只复用 30 分钟内
        const lsMaxAge = (path) => {
          if (path.indexOf('/market/minute') >= 0 || path.indexOf('/market/quotes') >= 0
            || path.indexOf('/market/indices') >= 0) return LS_MAX_LIVE_MS
          return LS_MAX_MS
        }
        const lsGet = (k) => {
          try {
            const raw = window.localStorage.getItem(LS_PREFIX + k)
            return raw ? JSON.parse(raw) : null
          } catch (e) { return null }
        }
        const lsSet = (k, d) => {
          try { window.localStorage.setItem(LS_PREFIX + k, JSON.stringify({ t: Date.now(), d: d })) } catch (e) { /* ignore */ }
        }
        const staleBadge = el('span')
        staleBadge.textContent = '缓存'
        staleBadge.style.cssText = 'font-size:10.5px;color:var(--pp-warn);margin-left:6px;display:none'
        actions.appendChild(staleBadge)
        const showStale = () => { staleBadge.style.display = '' }
        const hideStale = () => { staleBadge.style.display = 'none' }
        const fetchJson = (path) => {
          const ac = new AbortController()
          const timer = setTimeout(() => { try { ac.abort() } catch (e) { /* ignore */ } }, FETCH_TIMEOUT_MS)
          return fetch(path, {
            method: 'GET',
            credentials: 'same-origin',
            headers: { Accept: 'application/json' },
            signal: ac.signal,
          }).then(async (res) => {
            if (res.status === 401 || res.status === 403) throw new Error('unauthorized')
            if (!res.ok) {
              let detail = ''
              try { const b = await res.json(); if (b && b.error) detail = ' · ' + b.error } catch (e) { /* ignore */ }
              throw new Error('HTTP ' + res.status + detail)
            }
            return res.text()
          }).then((body) => {
            let d
            try { d = JSON.parse(body) } catch (e) { throw new Error('not-json') }
            if (!d || d.ok !== true) throw new Error((d && d.error) || 'ok-false')
            return d
          }).finally(() => clearTimeout(timer))
        }
        const apiGet = (path, force) => {
          const url = path + (force ? (path.indexOf('?') >= 0 ? '&' : '?') + 'force=1' : '')
          if (!force) {
            const hit = lsGet(path)
            if (hit && hit.d && (Date.now() - hit.t) < lsMaxAge(path)) {
              if ((Date.now() - hit.t) > LS_FRESH_MS) {
                // 后台静默刷新：成功写缓存并通知当前视图重渲染；失败保留旧数据
                fetchJson(url).then((d) => {
                  lsSet(path, d)
                  hideStale()
                  if (disposed) return
                  try {
                    window.dispatchEvent(new CustomEvent('pirs-cache-refreshed', { detail: { path: path } }))
                  } catch (e) { /* ignore */ }
                }).catch(() => { showStale() })
              }
              return Promise.resolve(hit.d)
            }
          }
          return fetchJson(url).then((d) => { lsSet(path, d); hideStale(); return d })
            .catch((err) => {
              // 网络/服务失败：有缓存就降级显示缓存并标「缓存」徽标，不整页报错
              const hit2 = lsGet(path)
              if (hit2 && hit2.d) { showStale(); return hit2.d }
              throw err
            })
        }

        const setStatus = (err) => {
          statusDot.className = 'pp-dot' + (err ? ' err' : ' on')
        }
        // 交易时段判断（A 股：周一至周五 09:30–15:00）
        const tradingNow = () => {
          const n = new Date()
          const d = n.getDay()
          if (d === 0 || d === 6) return false
          const mins = n.getHours() * 60 + n.getMinutes()
          return mins >= 570 && mins <= 900
        }
        const loadingBox = (label) => {
          const w = el('div', 'pp-loading')
          w.append(txt('p', 'pp-note', label), el('div', 'pp-skel'))
          return w
        }
        const errorBox = (msg, retry) => {
          const w = el('div', 'pp-stack')
          w.appendChild(txt('p', 'pp-err', msg))
          if (retry) {
            const b = el('button', 'pp-btn primary'); b.type = 'button'; b.textContent = '重试'
            b.addEventListener('click', retry)
            w.appendChild(b)
          }
          return w
        }

        const subNav = (items, active, onSel) => {
          const bar = el('div', 'pp-subtabs')
          items.forEach((it) => {
            const b = el('button', 'pp-subtab' + (it.key === active ? ' on' : ''))
            b.type = 'button'; b.textContent = it.label
            b.addEventListener('click', () => onSel(it.key))
            bar.appendChild(b)
          })
          return bar
        }

        const setActiveTop = () => {
          TOP_TABS.forEach((v) => {
            const b = tabButtons[v.key]
            if (b) b.className = 'pp-tab' + (v.key === S.top ? ' on' : '')
          })
        }

        // ================= 行情走势 =================
        let indicesSeq = 0
        const loadIndices = (force) => {
          const m = S.market
          if (m.loading) return
          m.loading = true; m.error = null
          const my = ++indicesSeq
          const watchdog = setTimeout(() => {
            if (my !== indicesSeq || !m.loading) return
            m.loading = false
            m.error = '指数与近30日收盘线请求超过 9 秒未返回（数据源无响应）。点「重试」或稍后再试。'
            if (S.top === 'market') renderMarket()
            else if (S.top === 'watch') renderWatch()
          }, 9000)
          apiGet('/api/pirs-panel/market/indices', force)
            .then((d) => { if (my === indicesSeq) m.data = d })
            .catch((e) => { if (my === indicesSeq) m.error = describeError(e) })
            .finally(() => {
              clearTimeout(watchdog)
              if (disposed || my !== indicesSeq) return
              m.loading = false
              if (S.top === 'market') renderMarket()
              else if (S.top === 'watch') renderWatch()
            })
        }

        const buildChart = (points, up) => {
          const NS = 'http://www.w3.org/2000/svg'
          const svg = document.createElementNS(NS, 'svg')
          svg.setAttribute('viewBox', '0 0 320 120')
          svg.setAttribute('preserveAspectRatio', 'none')
          svg.setAttribute('class', 'pp-svg')
          svg.style.color = up ? 'var(--pp-up)' : 'var(--pp-down)'
          const vals = points.map((p) => Number(p.close)).filter((n) => Number.isFinite(n))
          if (vals.length < 2) return null
          const min = Math.min.apply(null, vals)
          const max = Math.max.apply(null, vals)
          const span = (max - min) || Math.max(1, max * 0.01)
          const lo = min - span * 0.08
          const hi = max + span * 0.08
          const W = 320; const H = 120; const P = 6
          const x = (i) => P + (i * (W - 2 * P)) / (vals.length - 1)
          const y = (v) => H - P - ((v - lo) / (hi - lo)) * (H - 2 * P)
          let line = ''
          vals.forEach((v, i) => { line += (i === 0 ? 'M' : 'L') + x(i).toFixed(1) + ',' + y(v).toFixed(1) })
          const area = line + 'L' + x(vals.length - 1).toFixed(1) + ',' + (H - P) + 'L' + P + ',' + (H - P) + 'Z'
          const gid = 'ppg' + (up ? 'u' : 'd')
          let grid = ''
          for (let i = 0; i <= 3; i++) {
            const gy = P + (i * (H - 2 * P)) / 3
            grid += '<line x1="0" y1="' + gy.toFixed(1) + '" x2="' + W + '" y2="' + gy.toFixed(1) + '"/>'
          }
          svg.innerHTML = '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">'
            + '<stop offset="0" stop-color="currentColor" stop-opacity=".22"/>'
            + '<stop offset="1" stop-color="currentColor" stop-opacity="0"/>'
            + '</linearGradient></defs>'
            + '<g stroke="rgba(128,128,128,.18)" stroke-width="1">' + grid + '</g>'
            + '<path d="' + area + '" fill="url(#' + gid + ')"/>'
            + '<path d="' + line + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>'
            + '<circle cx="' + x(vals.length - 1).toFixed(1) + '" cy="' + y(vals[vals.length - 1]).toFixed(1) + '" r="2.6" fill="currentColor"/>'
          return svg
        }

        const loadMinute = (code, force) => {
          const m = S.market
          if (m.minute.loading && m.minute.code === code) return
          m.minute.code = code
          m.minute.loading = true
          m.minute.error = null
          apiGet('/api/pirs-panel/market/minute?code=' + encodeURIComponent(code), force)
            .then((d) => { if (m.minute.code === code) m.minute.data = d })
            .catch((e) => {
              if (m.minute.code === code) m.minute.error = describeError(e)
              // 非交易时段：分时不可用属正常，自动切回 30 日日K
              if (!tradingNow()) S.market.mode = 'day'
            })
            .finally(() => {
              if (disposed) return
              m.minute.loading = false
              if (S.top === 'market' && S.market.selected === code) renderMarket()
            })
        }

        const buildMinuteChart = (points, prevClose, up) => {
          const NS = 'http://www.w3.org/2000/svg'
          const svg = document.createElementNS(NS, 'svg')
          svg.setAttribute('viewBox', '0 0 320 120')
          svg.setAttribute('preserveAspectRatio', 'none')
          svg.setAttribute('class', 'pp-svg')
          svg.style.color = up ? 'var(--pp-up)' : 'var(--pp-down)'
          const vals = points.map((p) => Number(p.p)).filter((n) => Number.isFinite(n))
          if (vals.length < 2) return null
          const base = Number(prevClose)
          const hasBase = Number.isFinite(base)
          const min = Math.min.apply(null, hasBase ? vals.concat([base]) : vals)
          const max = Math.max.apply(null, hasBase ? vals.concat([base]) : vals)
          const span = (max - min) || Math.max(1, max * 0.01)
          const lo = min - span * 0.08
          const hi = max + span * 0.08
          const W = 320; const H = 120; const P = 6
          const x = (i) => P + (i * (W - 2 * P)) / (vals.length - 1)
          const y = (v) => H - P - ((v - lo) / (hi - lo)) * (H - 2 * P)
          let line = ''
          vals.forEach((v, i) => { line += (i === 0 ? 'M' : 'L') + x(i).toFixed(1) + ',' + y(v).toFixed(1) })
          const gid = 'ppm' + (up ? 'u' : 'd')
          const area = line + 'L' + x(vals.length - 1).toFixed(1) + ',' + H + 'L' + P + ',' + H + 'Z'
          let grid = ''
          for (let i = 0; i <= 3; i++) {
            const gy = P + (i * (H - 2 * P)) / 3
            grid += '<line x1="0" y1="' + gy.toFixed(1) + '" x2="' + W + '" y2="' + gy.toFixed(1) + '"/>'
          }
          const baseLine = hasBase
            ? '<line x1="0" y1="' + y(base).toFixed(1) + '" x2="' + W + '" y2="' + y(base).toFixed(1)
              + '" stroke="rgba(128,128,128,.55)" stroke-width="1" stroke-dasharray="4 3"/>'
            : ''
          svg.innerHTML = '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">'
            + '<stop offset="0" stop-color="currentColor" stop-opacity=".20"/>'
            + '<stop offset="1" stop-color="currentColor" stop-opacity="0"/>'
            + '</linearGradient></defs>'
            + '<g stroke="rgba(128,128,128,.16)" stroke-width="1">' + grid + '</g>'
            + baseLine
            + '<path d="' + area + '" fill="url(#' + gid + ')"/>'
            + '<path d="' + line + '" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>'
            + '<circle cx="' + x(vals.length - 1).toFixed(1) + '" cy="' + y(vals[vals.length - 1]).toFixed(1)
            + '" r="2.4" fill="currentColor"/>'
          return svg
        }

        const smaSeries = (vals, n) => {
          const out = new Array(vals.length).fill(null)
          let sum = 0
          for (let i = 0; i < vals.length; i++) {
            sum += vals[i]
            if (i >= n) sum -= vals[i - n]
            if (i >= n - 1) out[i] = sum / n
          }
          return out
        }
        const emaSeries = (vals, n) => {
          const k = 2 / (n + 1)
          const out = []
          let e = vals[0]
          for (const v of vals) { e = v * k + e * (1 - k); out.push(e) }
          return out
        }
        const macdSeries = (closes) => {
          const e1 = emaSeries(closes, 12)
          const e2 = emaSeries(closes, 26)
          const dif = e1.map((v, i) => v - e2[i])
          const dea = emaSeries(dif, 9)
          return { dif, dea, hist: dif.map((v, i) => 2 * (v - dea[i])) }
        }
        // ---- 图表缩放/平移（自研，无第三方库）----
        // 参考 lightweight-charts / KLineChart 的交互模型：视窗 = { count 可见根数, end 末根索引 }，
        // 缩放改变 count，平移改变 end；绘制始终按 [end-count+1, end] 切片。
        const clampView = (view, n, defCount) => {
          const minCount = Math.min(8, n)
          let count = Math.round((view && view.count) || defCount || 60)
          count = Math.max(minCount, Math.min(n, count))
          let end = view && view.end != null ? Math.round(view.end) : n - 1
          end = Math.min(n - 1, Math.max(count - 1, end))
          return { count, end }
        }
        const attachChartGestures = (box, getN, repaint, view, defCount, isRot) => {
          let pinchDist = 0, pinchCount = 0, dragX = 0, dragEnd = 0, dragging = false
          const zoomBy = (factor) => {
            const n = getN(); if (n < 2) return
            const v = clampView(view, n, defCount)
            view.count = Math.max(8, Math.min(n, Math.round(v.count * factor)))
            view.end = Math.min(n - 1, Math.max(view.count - 1, v.end))
            repaint()
          }
          box.addEventListener('touchstart', (e) => {
            const n = getN(); if (n < 2) return
            if (e.touches.length >= 2) {
              const dx = e.touches[0].clientX - e.touches[1].clientX
              const dy = e.touches[0].clientY - e.touches[1].clientY
              pinchDist = Math.sqrt(dx * dx + dy * dy)
              pinchCount = clampView(view, n, defCount).count
            } else if (e.touches.length === 1) {
              const v = clampView(view, n, defCount)
              dragX = (isRot && isRot()) ? e.touches[0].clientY : e.touches[0].clientX
              dragEnd = v.end
              dragging = true
            }
          }, { passive: true })
          box.addEventListener('touchmove', (e) => {
            const n = getN(); if (n < 2) return
            if (e.touches.length >= 2 && pinchDist > 0) {
              const dx = e.touches[0].clientX - e.touches[1].clientX
              const dy = e.touches[0].clientY - e.touches[1].clientY
              const d = Math.sqrt(dx * dx + dy * dy)
              if (d <= 0) return
              const ratio = d / pinchDist
              if (Math.abs(ratio - 1) < 0.02) return
              const v = clampView(view, n, defCount)
              view.count = Math.max(8, Math.min(n, Math.round(pinchCount / ratio)))
              view.end = Math.min(n - 1, Math.max(view.count - 1, v.end))
              if (e.cancelable) e.preventDefault()
              repaint()
            } else if (dragging && e.touches.length === 1) {
              const pos = (isRot && isRot()) ? e.touches[0].clientY : e.touches[0].clientX
              const dx = pos - dragX
              if (Math.abs(dx) < 6) return
              const v = clampView(view, n, defCount)
              const perBar = Math.max(3, (box.clientWidth || 320) / Math.max(1, v.count))
              const shift = Math.round(-dx / perBar)
              const nextEnd = Math.min(n - 1, Math.max(v.count - 1, dragEnd + shift))
              if (nextEnd === v.end) return
              view.end = nextEnd
              if (e.cancelable) e.preventDefault()
              repaint()
            }
          }, { passive: false })
          box.addEventListener('touchend', () => { pinchDist = 0; dragging = false }, { passive: true })
          box.addEventListener('wheel', (e) => {
            if (e.cancelable) e.preventDefault()
            zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15)
          }, { passive: false })
          box.addEventListener('dblclick', () => {
            view.count = defCount; view.end = null; repaint()
          })
        }

        // 图表全屏 + 横屏（CSS 旋转模拟，不做屏幕方向锁定；旋转后手势坐标轴随之交换）
        // chartFullActive：当前处于全屏的图表容器，供「返回键 / Esc」优先退出全屏
        let chartFullActive = null
        const exitChartFullscreen = () => {
          if (!chartFullActive) return false
          const fn = chartFullActive.exit
          chartFullActive = null
          if (typeof fn === 'function') fn()
          return true
        }
        const bindChartFullscreen = (box, btnFull, btnRot, inBody, labelHint) => {
          let rotated = false
          const sync = () => {
            const full = box.dataset.full === '1'
            const fillMode = !!(full && inBody)
            box.classList.toggle('pp-chart-full', full && !inBody)
            box.classList.toggle('pp-chart-rot', full && rotated)
            box.classList.toggle('pp-fs-fill', fillMode)
            if (inBody) inBody.classList.toggle('pp-fs-on', fillMode)
            if (fillMode) {
              // 关键：显式给出像素高度，否则 100%/flex:auto 在 modal dialog 里会塌成 0，表现为黑屏
              const avail = Math.max(240, (window.innerHeight || 640) - 96)
              inBody.style.height = avail + 'px'
              box.style.height = avail + 'px'
            } else if (inBody) {
              inBody.style.height = ''
              box.style.height = ''
            }
            if (btnFull) btnFull.textContent = full ? '退出全屏' : '全屏'
            if (btnRot) {
              // 对话框内不做旋转（top-layer 裁剪会导致黑屏），只在独立容器里提供横屏
              btnRot.style.display = full ? '' : 'none'
              btnRot.textContent = rotated ? '竖屏' : '横屏'
            }
            if (labelHint) {
              labelHint.textContent = rotated ? '横屏：请横握手机查看' : ''
            }
            document.body.style.overflow = full ? 'hidden' : ''
            if (full) {
              chartFullActive = { box, exit: () => { box.dataset.full = '0'; rotated = false; sync() } }
            } else if (chartFullActive && chartFullActive.box === box) {
              chartFullActive = null
            }
          }
          if (btnFull) {
            btnFull.addEventListener('click', () => {
              box.dataset.full = box.dataset.full === '1' ? '0' : '1'
              if (box.dataset.full === '0') rotated = false
              sync()
            })
          }
          if (btnRot) btnRot.addEventListener('click', () => { rotated = !rotated; sync() })
          sync()
          return () => rotated
        }

        const buildCandleChart = (bars) => {
          const rows = (bars || []).slice(-120)
          if (rows.length < 2) return null
          const NS = 'http://www.w3.org/2000/svg'
          const svg = document.createElementNS(NS, 'svg')
          svg.setAttribute('viewBox', '0 0 320 150')
          svg.setAttribute('preserveAspectRatio', 'none')
          svg.setAttribute('class', 'pp-candle')
          const W = 320, H = 150, P = 6
          const closes = rows.map((b) => Number(b.close))
          const highs = rows.map((b) => Number(b.high))
          const lows = rows.map((b) => Number(b.low))
          const ma5 = smaSeries(closes, 5)
          const ma20 = smaSeries(closes, 20)
          let min = Math.min.apply(null, lows), max = Math.max.apply(null, highs)
          for (const line of [ma5, ma20]) for (const v of line) {
            if (Number.isFinite(v)) { min = Math.min(min, v); max = Math.max(max, v) }
          }
          const span = (max - min) || Math.max(1, max * 0.01)
          const lo = min - span * 0.05, hi = max + span * 0.05
          const step = (W - 2 * P) / rows.length
          const bw = Math.max(1.2, step * 0.62)
          const x = (i) => P + step * (i + 0.5)
          const y = (v) => H - P - ((v - lo) / (hi - lo)) * (H - 2 * P)
          let body = ''
          rows.forEach((b, i) => {
            const up = Number(b.close) >= Number(b.open)
            const color = up ? 'var(--pp-up)' : 'var(--pp-down)'
            const yo = y(Number(b.open)), yc = y(Number(b.close))
            const top = Math.min(yo, yc), hgt = Math.max(1, Math.abs(yc - yo))
            body += '<line x1="' + x(i).toFixed(1) + '" y1="' + y(Number(b.high)).toFixed(1)
              + '" x2="' + x(i).toFixed(1) + '" y2="' + y(Number(b.low)).toFixed(1)
              + '" style="stroke:' + color + '" stroke-width="1"/>'
            body += '<rect x="' + (x(i) - bw / 2).toFixed(1) + '" y="' + top.toFixed(1)
              + '" width="' + bw.toFixed(1) + '" height="' + hgt.toFixed(1)
              + '" style="fill:' + color + '"/>'
          })
          const linePath = (line) => {
            let d = '', started = false
            line.forEach((v, i) => {
              if (!Number.isFinite(v)) return
              d += (started ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1)
              started = true
            })
            return d
          }
          let grid = ''
          for (let i = 0; i <= 2; i++) {
            const gy = P + (i * (H - 2 * P)) / 2
            grid += '<line x1="0" y1="' + gy.toFixed(1) + '" x2="' + W + '" y2="' + gy.toFixed(1) + '"/>'
          }
          svg.innerHTML = '<g stroke="rgba(128,128,128,.16)" stroke-width="1">' + grid + '</g>'
            + body
            + '<path d="' + linePath(ma5) + '" fill="none" stroke="#ffb020" stroke-width="1.1"/>'
            + '<path d="' + linePath(ma20) + '" fill="none" stroke="#4c8dff" stroke-width="1.1"/>'
          return svg
        }
        const buildVolumeChart = (bars) => {
          const rows = (bars || []).slice(-120)
          if (!rows.length) return null
          const NS = 'http://www.w3.org/2000/svg'
          const svg = document.createElementNS(NS, 'svg')
          svg.setAttribute('viewBox', '0 0 320 46')
          svg.setAttribute('preserveAspectRatio', 'none')
          svg.setAttribute('class', 'pp-macd')
          const max = Math.max.apply(null, rows.map((b) => Number(b.volume) || 0)) || 1
          const step = 308 / rows.length
          const bw = Math.max(1, step * 0.62)
          let body = ''
          rows.forEach((b, i) => {
            const v = Number(b.volume) || 0
            const h = (v / max) * 38
            const up = Number(b.close) >= Number(b.open)
            body += '<rect x="' + (6 + step * (i + 0.5) - bw / 2).toFixed(1) + '" y="' + (42 - h).toFixed(1)
              + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1)
              + '" style="fill:' + (up ? 'var(--pp-up)' : 'var(--pp-down)') + '" opacity=".55"/>'
          })
          svg.innerHTML = body
          return svg
        }
        const buildMacdChart = (bars) => {
          const rows = (bars || []).slice(-120)
          if (rows.length < 30) return null
          const NS = 'http://www.w3.org/2000/svg'
          const svg = document.createElementNS(NS, 'svg')
          svg.setAttribute('viewBox', '0 0 320 104')
          svg.setAttribute('preserveAspectRatio', 'none')
          svg.setAttribute('class', 'pp-macd')
          const closes = rows.map((b) => Number(b.close))
          const m = macdSeries(closes)
          const vals = m.hist.concat(m.dif, m.dea).filter((v) => Number.isFinite(v))
          const maxAbs = Math.max.apply(null, vals.map((v) => Math.abs(v))) || 1
          const step = 308 / rows.length
          const bw = Math.max(1, step * 0.62)
          const zero = 52
          const y = (v) => zero - (v / maxAbs) * 42
          let body = '<line x1="0" y1="' + zero + '" x2="320" y2="' + zero + '" stroke="rgba(128,128,128,.25)" stroke-width="1"/>'
          m.hist.forEach((v, i) => {
            const yy = y(v)
            body += '<rect x="' + (6 + step * (i + 0.5) - bw / 2).toFixed(1) + '" y="' + Math.min(yy, zero).toFixed(1)
              + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, Math.abs(yy - zero)).toFixed(1)
              + '" style="fill:' + (v >= 0 ? 'var(--pp-up)' : 'var(--pp-down)') + '" opacity=".7"/>'
          })
          const line = (arr, color) => {
            let d = ''
            arr.forEach((v, i) => { d += (i === 0 ? 'M' : 'L') + (6 + step * (i + 0.5)).toFixed(1) + ',' + y(v).toFixed(1) })
            return '<path d="' + d + '" fill="none" style="stroke:' + color + '" stroke-width="1.5"/>'
          }
          svg.innerHTML = body + line(m.dif, '#4c8dff') + line(m.dea, '#ffb020')
          return svg
        }

        const idxCard = (r, selected) => {
          const b = el('button', 'pp-idx' + (selected ? ' on' : ''))
          b.type = 'button'
          b.appendChild(txt('div', 'pp-idx-name', r.name))
          b.appendChild(txt('div', 'pp-idx-price ' + signCls(r.change), priceText(r.price)))
          const chg = (!isNil(r.change) ? (Number(r.change) > 0 ? '+' : '') + money(r.change) : '—')
          b.appendChild(txt('div', 'pp-idx-chg ' + signCls(r.change), chg + '  ' + pctNum(r.change_pct)))
          b.addEventListener('click', () => {
            S.market.selected = r.code
            if (S.market.mode === 'minute') loadMinute(r.code, false)
            renderMarket()
          })
          return b
        }

        const renderMarket = () => {
          content.textContent = ''
          const m = S.market
          if (!m.data) {
            if (m.error) { content.appendChild(errorBox(m.error, () => loadIndices(true))); return }
            content.appendChild(loadingBox('正在读取指数与近30日收盘线…'))
            if (!m.loading) loadIndices(false)
            return
          }
          const data = m.data
          const rows = Array.isArray(data.rows) ? data.rows : []
          if (!rows.length) {
            content.appendChild(errorBox('未取到指数数据。', () => loadIndices(true)))
            return
          }
          const wrap = el('div', 'pp-stack')
          const sel = rows.find((r) => r.code === m.selected) || rows[0]
          S.market.selected = sel.code

          const grid = el('div', 'pp-index-grid')
          rows.slice(0, 3).forEach((r) => grid.appendChild(idxCard(r, r.code === sel.code)))
          wrap.appendChild(grid)

          // 分时 / 近30日
          const chartCard = el('div', 'pp-chart-card')
          const chHead = el('div', 'pp-chart-head')
          const chLeft = el('div')
          const mdata = m.minute.data
          const minuteReady = !!(mdata && mdata.code === sel.code && Array.isArray(mdata.points) && mdata.points.length >= 2)
          const isMinute = m.mode === 'minute'
          chLeft.append(
            txt('div', 'pp-chart-title', sel.name + ' · ' + (isMinute ? '分时' : '近30个交易日')),
            txt('div', 'pp-chart-sub', isMinute
              ? '腾讯分时 · 9:30–15:00' + (minuteReady && mdata.date ? ' · ' + fmtDate(mdata.date) : '')
              : '日线收盘 · 近30个交易日')
          )
          chHead.append(chLeft, txt('div', 'pp-chart-sub ' + signCls(sel.change), pctNum(sel.change_pct)))
          chartCard.appendChild(chHead)

          const modes = el('div', 'pp-subtabs')
          ;[['minute', '分时'], ['day', '近30日']].forEach(([k, label]) => {
            const b = el('button', 'pp-subtab' + (m.mode === k ? ' on' : ''))
            b.type = 'button'; b.textContent = label
            b.addEventListener('click', () => {
              if (m.mode === k) return
              m.mode = k
              if (k === 'minute') loadMinute(sel.code, false)
              renderMarket()
            })
            modes.appendChild(b)
          })
          chartCard.appendChild(modes)

          // 分时 / 近30日 图表：支持双指缩放、单指拖动、滚轮缩放、双击重置
          const minPtsM = (mdata && Array.isArray(mdata.points)) ? mdata.points : []
          const dayPts = sel.history && Array.isArray(sel.history.points) ? sel.history.points : []
          const nPlot = isMinute ? minPtsM.length : dayPts.length
          const defPlot = isMinute ? 120 : 20
          if (!m.viewMinute) m.viewMinute = { count: 120, end: null }
          if (!m.viewDay) m.viewDay = { count: 20, end: null }
          const viewM = isMinute ? m.viewMinute : m.viewDay

          const plot = el('div', 'pp-chart-plot')
          const labelM = txt('span', 'pp-chart-sub', '')
          const repaintM = () => {
            plot.textContent = ''
            const v = clampView(viewM, nPlot, defPlot)
            viewM.count = v.count; viewM.end = v.end
            labelM.textContent = nPlot ? ('显示 ' + v.count + '/' + nPlot + ' 根') : ''
            if (!nPlot) {
              if (isMinute) {
                if (m.minute.error) {
                  plot.appendChild(note('分时读取失败：' + m.minute.error))
                  const b = el('button', 'pp-btn'); b.type = 'button'; b.textContent = '改看近30日'
                  b.addEventListener('click', () => { m.mode = 'day'; renderMarket() })
                  plot.appendChild(b)
                } else {
                  plot.appendChild(loadingBox('正在读取分时…'))
                  if (!m.minute.loading) loadMinute(sel.code, false)
                }
              } else {
                plot.appendChild(note('历史收盘线未取到（同花顺问财历史查询失败或为空）。'))
              }
              return
            }
            const startIdx = Math.max(0, v.end - v.count + 1)
            if (isMinute) {
              const pts = minPtsM.slice(startIdx, v.end + 1)
              if (pts.length < 2) { plot.appendChild(note('可见区间不足 2 个点，请放大视图。')); return }
              const svg = buildMinuteChart(pts, mdata.prev_close, Number(sel.change) >= 0)
              if (svg) {
                plot.appendChild(svg)
                const xline = el('div', 'pp-chart-x')
                xline.append(
                  txt('span', '', fmtHM(pts[0].t)),
                  txt('span', '', '昨收 ' + priceText(mdata.prev_close)),
                  txt('span', '', fmtHM(pts[pts.length - 1].t))
                )
                plot.appendChild(xline)
              } else {
                plot.appendChild(note('分时点不足，无法绘图。'))
              }
              return
            }
            const pts = dayPts.slice(startIdx, v.end + 1)
            const svg = buildChart(pts, Number(sel.change) >= 0)
            if (svg) {
              plot.appendChild(svg)
              const xline = el('div', 'pp-chart-x')
              xline.append(
                txt('span', '', fmtDate(pts[0].date)),
                txt('span', '', '高 ' + priceText(sel.high) + ' / 低 ' + priceText(sel.low)),
                txt('span', '', fmtDate(pts[pts.length - 1].date))
              )
              plot.appendChild(xline)
            } else {
              plot.appendChild(note('可见区间不足 2 个点，请放大视图。'))
            }
          }
          const zoomM = (factor) => {
            if (nPlot < 2) return
            const v = clampView(viewM, nPlot, defPlot)
            viewM.count = Math.max(4, Math.min(nPlot, Math.round(v.count * factor)))
            viewM.end = Math.min(nPlot - 1, Math.max(viewM.count - 1, v.end))
            repaintM()
          }
          const mkM = (label, fn) => {
            const b = el('button', 'pp-zoom'); b.type = 'button'; b.textContent = label
            b.addEventListener('click', fn); return b
          }
          const toolsM = el('div', 'pp-chart-tools')
          toolsM.append(
            labelM,
            mkM('−', () => zoomM(1 / 1.5)),
            mkM('＋', () => zoomM(1.5)),
            mkM('重置', () => { viewM.count = defPlot; viewM.end = null; repaintM() })
          )
          const btnFullM = el('button', 'pp-zoom'); btnFullM.type = 'button'; btnFullM.textContent = '全屏'
          const btnRotM = el('button', 'pp-zoom'); btnRotM.type = 'button'; btnRotM.textContent = '横屏'; btnRotM.style.display = 'none'
          toolsM.append(btnFullM, btnRotM)
          const chartBoxM = el('div', 'pp-chart-box')
          chartBoxM.append(toolsM, plot)
          chartCard.appendChild(chartBoxM)
          repaintM()
          const isRotM = bindChartFullscreen(chartBoxM, btnFullM, btnRotM, null, labelM)
          attachChartGestures(plot, () => nPlot, () => repaintM(), viewM, defPlot, isRotM)
          wrap.appendChild(chartCard)

          // 大盘情况
          wrap.appendChild(sectionTitle('大盘情况', '指数快照'))
          const kv = el('div', 'pp-kv')
          kv.append(
            kvRow('今开', priceText(sel.open)),
            kvRow('昨收', priceText(sel.prev_close)),
            kvRow('最高', priceText(sel.high), signCls(Number(sel.high) - Number(sel.prev_close))),
            kvRow('最低', priceText(sel.low), signCls(Number(sel.low) - Number(sel.prev_close))),
            kvRow('成交额', isNil(sel.amount_yi) ? '—' : money(sel.amount_yi) + ' 亿'),
            kvRow('振幅', isNil(sel.amplitude_pct) ? '—' : Number(sel.amplitude_pct).toFixed(2) + '%'),
            kvRow('涨跌幅', pctNum(sel.change_pct), signCls(sel.change_pct)),
            kvRow('行情时间', fmtDateTime(sel.quote_time))
          )
          wrap.appendChild(kv)

          // 其他指数
          wrap.appendChild(sectionTitle('其他指数', rows.length - 3))
          const grid2 = el('div', 'pp-index-grid')
          rows.slice(3).forEach((r) => grid2.appendChild(idxCard(r, r.code === sel.code)))
          wrap.appendChild(grid2)

          if (m.loading) wrap.appendChild(note('更新中…'))
          const dataTime = fmtDateTime(sel.quote_time)
          const minuteSrc = (m.minute.data && m.minute.data.code === sel.code && m.minute.data.source_label)
            ? m.minute.data.source_label : '腾讯分时（LIMITED）'
          wrap.appendChild(foot('数据：腾讯行情（LIMITED，行情时间 ' + dataTime + '）· 分时：' + minuteSrc
            + ' · 历史收盘：同花顺问财'
            + (data.history_error ? '（历史失败：' + data.history_error + '）' : '')
            + ' · 抓取 ' + fmtDateTime(data.fetched_at) + '。分时为当日快照，历史为近30个交易日收盘；仅供研究。'))
          content.appendChild(wrap)
          setStatus(!m.error)
        }

        // ================= 自选库 =================
        const saveWatch = () => {
          try { window.localStorage.setItem(WATCH_KEY, JSON.stringify(S.watch.entries)) } catch (e) { /* ignore */ }
        }

        const loadQuotes = (force) => {
          const w = S.watch
          const list = (w.entries.stock || []).slice(0, 20)
          if (!list.length) { w.quotes = {}; if (S.top === 'watch') renderWatch(); return }
          const symbols = list.map((x) => symbolOf(x.code))
          const chunks = []
          for (let i = 0; i < symbols.length; i += 10) chunks.push(symbols.slice(i, i + 10))
          w.loading = true; w.error = null
          const out = {}
          const jobs = chunks.map((chunk) => apiGet('/api/pirs-panel/market/quotes?symbols=' + encodeURIComponent(chunk.join(',')) , force)
            .then((d) => { (d.rows || []).forEach((q) => { out[q.symbol] = q }) }))
          Promise.all(jobs)
            .then(() => { w.quotes = out })
            .catch((e) => { w.error = describeError(e) })
            .finally(() => {
              if (disposed) return
              w.loading = false
              if (S.top === 'watch') renderWatch()
            })
        }

        const loadFunds = (force) => {
          const w = S.watch
          if (w.funds || w.fundsLoading) return
          w.fundsLoading = true
          apiGet('/api/pirs-panel/positions', force)
            .then((d) => { w.funds = Array.isArray(d.rows) ? d.rows.filter((r) => r.security_type === 'fund' || r.security_type === 'synthetic' || r.security_type === 'money') : [] })
            .catch((e) => { w.fundsError = describeError(e) })
            .finally(() => {
              if (disposed) return
              w.fundsLoading = false
              if (S.top === 'watch') renderWatch()
            })
        }

        const loadFundNav = (force) => {
          const w = S.watch
          if (w.fundNavLoading) return
          const list = (w.entries.fund || []).map((x) => x.code)
            .filter((c) => /^\d{6}$/.test(c)).slice(0, 10)
          if (!list.length) { w.fundNav = {}; if (S.top === 'watch') renderWatch(); return }
          w.fundNavLoading = true
          w.fundNavError = null
          apiGet('/api/pirs-panel/market/fundnav?codes=' + encodeURIComponent(list.join(',')), force)
            .then((d) => {
              const out = {}
              ;(d.rows || []).forEach((r) => { out[r.code] = r })
              w.fundNav = out
            })
            .catch((e) => { w.fundNavError = describeError(e) })
            .finally(() => {
              if (disposed) return
              w.fundNavLoading = false
              if (S.top === 'watch') renderWatch()
            })
        }

        const quoteFor = (code) => S.watch.quotes[symbolOf(code)] || null

        const removeWatch = (type, code) => {
          const list = S.watch.entries[type] || []
          S.watch.entries[type] = list.filter((x) => x.code !== code)
          saveWatch()
          closeDialog()
          if (S.top === 'watch') renderWatch()
        }

        const openAddWatch = () => {
          dlgTitle.textContent = '添加自选'
          dlgBody.textContent = ''
          const wrap = el('div', 'pp-stack')
          wrap.appendChild(note('输入 6 位代码（股票/场内 ETF）或 sh/sz 开头的指数代码。数据为只读快照，自选仅存本机浏览器。'))
          const input = el('input', 'pp-input')
          input.setAttribute('inputmode', 'numeric')
          input.setAttribute('placeholder', '如 600519 / 510300 / sh000001')
          wrap.appendChild(input)
          const errLine = txt('p', 'pp-err', '')
          wrap.appendChild(errLine)
          const acts = el('div', 'pp-dlg-actions')
          const ok = el('button', 'pp-btn primary'); ok.type = 'button'; ok.textContent = '添加'
          ok.addEventListener('click', () => {
            const raw = String(input.value || '').trim()
            if (/^(sh|sz|bj)\d{6}$/.test(raw)) {
              const list = S.watch.entries.other || []
              if (!list.some((x) => x.code === raw)) list.push({ code: raw, name: raw, group: 'default' })
              S.watch.entries.other = list
              saveWatch(); closeDialog()
              if (S.top === 'watch') renderWatch()
              return
            }
            if (!/^\d{6}$/.test(raw)) { errLine.textContent = '代码格式不正确：请输入 6 位数字，或 sh/sz 开头的指数代码。'; return }
            const type = /^(5|15|16|18)/.test(raw) ? 'etf' : 'stock'
            const list = S.watch.entries.stock || []
            if (!list.some((x) => x.code === raw)) list.push({ code: raw, name: '待获取', type, group: S.watch.activeGroup === 'all' ? 'default' : S.watch.activeGroup })
            S.watch.entries.stock = list
            saveWatch(); closeDialog()
            loadQuotes(true)
          })
          const cancel = el('button', 'pp-btn'); cancel.type = 'button'; cancel.textContent = '取消'
          cancel.addEventListener('click', closeDialog)
          acts.append(ok, cancel)
          wrap.appendChild(acts)
          dlgBody.appendChild(wrap)
          openDialog()
          setTimeout(() => { try { input.focus() } catch (e) { /* ignore */ } }, 30)
        }

        const groupOf = (entry) => (entry && entry.group) || 'default'
        const watchItem = (code) => (S.watch.entries.stock || []).find((x) => x.code === code)

        const loadDetail = (entry) => {
          const d = S.watch.detail
          if (!d) return
          const isFund = entry.type === 'fund'
          if (!isFund) d.track = null
          d.minute = null
          d.kline = null
          d.loading = true
          d.error = null
          d.minuteError = null
          d.klineError = null
          const finish = () => {
            if (disposed) return
            d.loading = false
            if (S.watch.detail === d) renderDetail()
          }
          if (isFund) {
            // 场外基金：不取分时、不取本基金K线；映射从数据文件读，失败即视为未登记
            return loadTrackIndex().then(() => {
              const map = (trackIndex && trackIndex.map) || {}
              const na = (trackIndex && trackIndex.not_applicable) || {}
              const t = map[entry.code] || null
              d.track = t
              d.trackPending = na[entry.code] || null
              if (!t) { d.klineMissing = true; return finish() }
              d.klineMissing = false
              return apiGet('/api/pirs-panel/market/kline?code=' + encodeURIComponent(symbolOf(t.code)) + '&n=240')
                .then((r) => { d.kline = r })
                .catch((e) => { d.klineError = describeError(e) })
                .finally(() => finish())
            })
          }
          d.klineMissing = false
          const sym = symbolOf(entry.code)
          const p1 = apiGet('/api/pirs-panel/market/minute?code=' + encodeURIComponent(sym))
            .then((r) => { d.minute = r })
            .catch((e) => { d.minuteError = describeError(e) })
          const p2 = apiGet('/api/pirs-panel/market/kline?code=' + encodeURIComponent(sym) + '&n=240')
            .then((r) => { d.kline = r })
            .catch((e) => { d.klineError = describeError(e) })
          Promise.all([p1, p2]).finally(() => finish())
        }

        const financeCache = {}
        const yi = (v) => {
          if (v == null || v === '') return '—'
          const n = Number(v)
          if (!Number.isFinite(n)) return '—'
          return (n / 1e8).toFixed(2) + ' 亿'
        }
        const renderFinance = (box, d) => {
          const st = d.statements || {}
          let shown = 0
          ;['income', 'balance', 'cashflow'].forEach((k) => {
            const s = st[k]
            if (!s || !s.rows || !s.rows.length) return
            const r = s.rows[s.rows.length - 1]
            const card = el('div', 'pp-card')
            card.appendChild(txt('div', 'pp-k', s.label + ' · ' + (r.REPORT_DATE || '') + '（报告期累计）'))
            const kv = el('div', 'pp-kv')
            if (k === 'income') {
              kv.append(kvRow('营业总收入', yi(r.TOTAL_OPERATE_INCOME)),
                kvRow('归母净利润', yi(r.PARENT_NETPROFIT)),
                kvRow('基本每股收益', r.BASIC_EPS == null ? '—' : String(r.BASIC_EPS) + ' 元'))
            } else if (k === 'balance') {
              kv.append(kvRow('总资产', yi(r.TOTAL_ASSETS)),
                kvRow('总负债', yi(r.TOTAL_LIABILITIES)),
                kvRow('所有者权益', yi(r.TOTAL_EQUITY)))
            } else {
              kv.append(kvRow('经营现金流', yi(r.NETCASH_OPERATE)),
                kvRow('投资现金流', yi(r.NETCASH_INVEST)),
                kvRow('筹资现金流', yi(r.NETCASH_FINANCE)))
            }
            card.appendChild(kv)
            box.appendChild(card)
            shown += 1
          })
          if (!shown) box.appendChild(note('暂无财务数据（该标的可能未入库且实时抓取失败）。'))
          else box.appendChild(note('财务口径：东财 F10 报告期累计（非单季度），单位亿元；来源 ' +
            (d.source === 'pirs_db' ? 'PIRS 本地库' : (d.source === 'mixed' ? '本地库+东财实时' : '东财 F10 实时')) + '（LIMITED）。'))
        }
        const loadFinance = (code, box) => {
          const cached = financeCache[code]
          if (cached) { renderFinance(box, cached); return }
          let rendered = false
          const url = (extra) => '/api/pirs-panel/market/finance?code=' + encodeURIComponent(code) +
            '&statement=all&periods=4' + (extra || '')
          box.appendChild(loadingBox('正在读取本地库财务…'))
          apiGet(url('&local=1'))
            .then((d) => {
              const st = (d && d.statements) || {}
              const has = Object.keys(st).some((k) => ((st[k] && st[k].rows) || []).length > 0)
              box.textContent = ''
              if (has) { renderFinance(box, d); rendered = true }
              else box.appendChild(loadingBox('本地库无该股财务，正在实时抓取（约 5-10 秒）…'))
              return apiGet(url(''))
            })
            .then((d) => {
              financeCache[code] = d
              box.textContent = ''
              renderFinance(box, d)
            })
            .catch((e) => {
              if (rendered) return
              box.textContent = ''
              box.appendChild(note('财务读取失败：' + describeError(e)))
            })
        }

        const renderDetail = () => {
          const d = S.watch.detail
          if (!d) return
          const entry = d.entry
          const q = quoteFor(entry.code)
          const minute = d.minute
          const kline = d.kline
          const lastMinute = minute && minute.points && minute.points.length
            ? Number(minute.points[minute.points.length - 1].p) : null
          const lastBar = kline && kline.rows && kline.rows.length
            ? kline.rows[kline.rows.length - 1] : null
          const price = q ? Number(q.price) : (lastMinute || (lastBar ? Number(lastBar.close) : null))
          const prev = q ? Number(q.prev_close) : (minute ? Number(minute.prev_close) : null)
          const chg = (price != null && prev != null) ? price - prev : null
          const chgPct = (chg != null && prev) ? (chg / prev) * 100 : null
          const isWatch = !!watchItem(entry.code)

          dlgTitle.textContent = (q ? q.name : entry.name || '') + '  ' + entry.code
          dlg.classList.add('pp-dlg-full')
          dlgBody.textContent = ''
          const wrap = el('div', 'pp-stack')

          const hero = el('div', 'pp-hero')
          const left = el('div')
          left.append(
            txt('div', 'pp-hero-name', (q ? q.name : entry.name || entry.code)),
            txt('div', 'pp-hero-code', entry.code + ' · ' + (entry.type === 'etf' ? '场内 ETF' : (entry.type === 'fund' ? '场外基金' : '股票')))
          )
          const right = el('div')
          right.style.textAlign = 'right'
          right.appendChild(txt('div', 'pp-hero-price ' + signCls(chg), price == null ? '—' : priceText(price)))
          right.appendChild(txt('div', 'pp-hero-sub ' + signCls(chg),
            (chg == null ? '—' : (chg > 0 ? '+' : '') + money(chg) + '  ') + (chgPct == null ? '' : pctNum(chgPct))))
          hero.append(left, right)
          wrap.appendChild(hero)

          const isFundEntry = entry.type === 'fund'
          if (isFundEntry) d.mode = 'day'
          const modes = el('div', 'pp-subtabs')
          ;(isFundEntry ? [['day', '跟踪指数日K']] : [['minute', '分时'], ['day', '日K']]).forEach(([k, label]) => {
            const b = el('button', 'pp-subtab' + (d.mode === k ? ' on' : ''))
            b.type = 'button'; b.textContent = label
            b.addEventListener('click', () => { d.mode = k; renderDetail() })
            modes.appendChild(b)
          })
          wrap.appendChild(modes)

          const isMinMode = d.mode === 'minute'
          const minPts = (minute && minute.points) || []
          const barsAll = (kline && kline.rows) || []
          const nAll = isMinMode ? minPts.length : barsAll.length
          const defCount = isMinMode ? 120 : 60
          if (!d.viewDaily) d.viewDaily = { count: 60, end: null }
          if (!d.viewMinute) d.viewMinute = { count: 120, end: null }
          const view = isMinMode ? d.viewMinute : d.viewDaily

          const toolsRow = el('div', 'pp-chart-tools')
          const zoomLabel = txt('span', 'pp-chart-sub', '')
          const mkZoom = (label, fn) => {
            const b = el('button', 'pp-zoom'); b.type = 'button'; b.textContent = label
            b.addEventListener('click', fn); return b
          }
          const zoomStep = (factor) => {
            if (nAll < 2) return
            const v = clampView(view, nAll, defCount)
            view.count = Math.max(8, Math.min(nAll, Math.round(v.count * factor)))
            view.end = Math.min(nAll - 1, Math.max(view.count - 1, v.end))
            repaint()
          }
          toolsRow.append(
            zoomLabel,
            mkZoom('−', () => zoomStep(1 / 1.5)),
            mkZoom('＋', () => zoomStep(1.5)),
            mkZoom('重置', () => { view.count = defCount; view.end = null; repaint() })
          )
          const btnFull = el('button', 'pp-zoom'); btnFull.type = 'button'; btnFull.textContent = '全屏'
          const btnRotD = el('button', 'pp-zoom'); btnRotD.type = 'button'; btnRotD.textContent = '横屏'; btnRotD.style.display = 'none'
          toolsRow.append(btnFull, btnRotD)
          const chartBox = el('div', 'pp-chart-box')
          chartBox.append(toolsRow)
          wrap.appendChild(chartBox)

          const chart = el('div', 'pp-chart2')
          chartBox.append(chart)

          const repaint = () => {
            chart.textContent = ''
            const v = clampView(view, nAll, defCount)
            view.count = v.count; view.end = v.end
            const startIdx = Math.max(0, v.end - v.count + 1)
            zoomLabel.textContent = nAll ? ('显示 ' + v.count + '/' + nAll + ' 根') : ''
            if (d.klineMissing) {
              chart.appendChild(note(d.trackPending
                ? ('该基金跟踪「' + d.trackPending + '」，但尚未登记可用的 A 股代理 ETF，暂不显示 K 线 / MACD（不猜代码）。')
                : '该基金未登记跟踪指数代理，暂不显示 K 线 / MACD（登记表见面板 TRACK_INDEX）。'))
              return
            }
            if (!nAll) {
              if (isMinMode) {
                if (d.minuteError) chart.appendChild(note('分时读取失败：' + d.minuteError))
                else chart.appendChild(loadingBox('正在读取分时…'))
              } else {
                if (d.klineError) chart.appendChild(note('日K读取失败：' + d.klineError))
                else chart.appendChild(loadingBox('正在读取日K…'))
              }
              return
            }
            if (isMinMode) {
              const pts = minPts.slice(startIdx, v.end + 1)
              if (pts.length >= 2) {
                const svg = buildMinuteChart(pts, minute.prev_close, chg == null ? true : chg >= 0)
                if (svg) chart.appendChild(svg)
                const xl = el('div', 'pp-chart-x')
                xl.append(
                  txt('span', '', fmtHM(pts[0].t)),
                  txt('span', '', '昨收 ' + priceText(minute.prev_close)),
                  txt('span', '', fmtHM(pts[pts.length - 1].t))
                )
                chart.appendChild(xl)
              } else {
                chart.appendChild(note('可见区间不足 2 个点，请放大视图。'))
              }
              return
            }
            const win = barsAll.slice(startIdx, v.end + 1)
            if (win.length >= 2) {
              const candle = buildCandleChart(win)
              const vol = buildVolumeChart(win)
              const macd = buildMacdChart(win)
              if (candle) chart.appendChild(candle)
              if (vol) chart.appendChild(vol)
              if (macd) chart.appendChild(macd)
              const xl = el('div', 'pp-chart-x')
              xl.append(
                txt('span', '', fmtDate(win[0].date)),
                txt('span', '', d.track ? ('跟踪指数代理 ' + d.track.code + ' · ' + d.track.name) : 'MA5 / MA20 / VOL / MACD'),
                txt('span', '', fmtDate(win[win.length - 1].date))
              )
              chart.appendChild(xl)
            } else {
              chart.appendChild(note('可见区间不足 2 根，请放大视图。'))
            }
          }

          repaint()
          wrap.classList.add('pp-fs-host')
          const isRotDetail = bindChartFullscreen(chartBox, btnFull, btnRotD, wrap, zoomLabel)
          attachChartGestures(chart, () => nAll, () => repaint(), view, defCount, isRotDetail)

          const finBox = el('div', 'pp-stack')
          wrap.appendChild(finBox)
          loadFinance(entry.code, finBox)

          const kv = el('div', 'pp-kv')
          kv.append(
            kvRow('今开', q ? priceText(q.open) : '—'),
            kvRow('昨收', q ? priceText(q.prev_close) : (minute ? priceText(minute.prev_close) : '—')),
            kvRow('最高', q ? priceText(q.high) : '—', q ? signCls(Number(q.high) - Number(q.prev_close)) : ''),
            kvRow('最低', q ? priceText(q.low) : '—', q ? signCls(Number(q.low) - Number(q.prev_close)) : ''),
            kvRow('成交量', q && !isNil(q.volume) ? money(q.volume) + ' ' + (q.volume_unit || '手') : '—'),
            kvRow('成交额', q && !isNil(q.amount_yi) ? money(q.amount_yi) + ' 亿' : '—'),
            kvRow('行情时间', q ? fmtDateTime(q.quote_time) : '—'),
            kvRow('数据源', '腾讯行情（LIMITED）')
          )
          wrap.appendChild(kv)

          if (isWatch) {
            wrap.appendChild(sectionTitle('分组', '点击切换'))
            const groups = el('div', 'pp-groups')
            ;(S.watch.entries.groups || DEFAULT_GROUPS).forEach((g) => {
              const b = el('button', 'pp-group' + (groupOf(entry) === g.id ? ' on' : ''))
              b.type = 'button'; b.textContent = g.name
              b.addEventListener('click', () => {
                const it = watchItem(entry.code)
                if (!it) return
                it.group = g.id
                saveWatch()
                renderDetail()
                if (S.top === 'watch') renderWatch()
              })
              groups.appendChild(b)
            })
            wrap.appendChild(groups)
          }

          const acts = el('div', 'pp-dlg-actions')
          if (isWatch) {
            const rm = el('button', 'pp-btn'); rm.type = 'button'; rm.textContent = '从自选移除'
            rm.addEventListener('click', () => removeWatch('stock', entry.code))
            acts.appendChild(rm)
          } else {
            const add = el('button', 'pp-btn primary'); add.type = 'button'; add.textContent = '＋ 自选'
            add.addEventListener('click', () => {
              const list = S.watch.entries.stock || []
              if (!list.some((x) => x.code === entry.code)) {
                list.push({ code: entry.code, name: q ? q.name : entry.name, type: entry.type === 'etf' ? 'etf' : 'stock', group: 'default' })
                S.watch.entries.stock = list
                saveWatch()
                loadQuotes(true)
                renderDetail()
                if (S.top === 'watch') renderWatch()
              }
            })
            acts.appendChild(add)
          }
          wrap.appendChild(acts)
          wrap.appendChild(note('行情为只读快照；分时/日K 来源腾讯（LIMITED）。K线为前复权，仅作观察。'))
          dlgBody.appendChild(wrap)
          openDialog()
        }

        const openStockDetail = (entry) => {
          S.watch.detail = { entry, mode: 'minute', minute: null, kline: null, loading: true, error: null }
          renderDetail()
          loadDetail(entry)
        }

        const openAddFund = () => {
          dlgTitle.textContent = '添加场外基金'
          dlgBody.textContent = ''
          const wrap = el('div', 'pp-stack')
          wrap.appendChild(note('输入 6 位场外基金代码（如 024418）。净值来自天天基金 lsjz（只读），自选仅存本机。'))
          const input = el('input', 'pp-input')
          input.setAttribute('inputmode', 'numeric')
          input.setAttribute('placeholder', '6 位基金代码')
          const nameInput = el('input', 'pp-input')
          nameInput.setAttribute('placeholder', '名称（可选）')
          const errLine = txt('p', 'pp-err', '')
          wrap.append(input, nameInput, errLine)
          const acts = el('div', 'pp-dlg-actions')
          const ok = el('button', 'pp-btn primary'); ok.type = 'button'; ok.textContent = '添加'
          ok.addEventListener('click', () => {
            const code = String(input.value || '').trim()
            if (!/^\d{6}$/.test(code)) { errLine.textContent = '代码须为 6 位数字。'; return }
            const name = String(nameInput.value || '').trim() || ('基金 ' + code)
            const list = S.watch.entries.fund || []
            if (!list.some((x) => x.code === code)) list.push({ code, name })
            S.watch.entries.fund = list
            saveWatch(); closeDialog(); loadFundNav(true)
          })
          const cancel = el('button', 'pp-btn'); cancel.type = 'button'; cancel.textContent = '取消'
          cancel.addEventListener('click', closeDialog)
          acts.append(ok, cancel)
          wrap.appendChild(acts)
          dlgBody.appendChild(wrap)
          openDialog()
        }

        const openFundDetail = (entry) => {
          const nav = S.watch.fundNav[entry.code]
          const good = !!(nav && nav.ok)
          const rows = [
            ['代码', entry.code],
            ['名称', entry.name || '—'],
            ['单位净值', good ? text(nav.nav) : '—'],
            ['累计净值', good ? text(nav.cum_nav) : '—'],
            ['净值日期', good ? text(nav.nav_date) : '—'],
            ['日涨跌', good ? pctNum(nav.day_change_pct) : '—'],
            ['申购状态', good ? text(nav.purchase_status) : '—'],
            ['赎回状态', good ? text(nav.redemption_status) : '—'],
            ['数据源', '天天基金 lsjz（APPROVED）'],
          ]
          const extra = el('div', 'pp-stack')
          extra.appendChild(note('场外基金无实时行情；净值为官方披露值，不以盘中估值冒充。'))
          const acts = el('div', 'pp-dlg-actions')
          const rm = el('button', 'pp-btn'); rm.type = 'button'; rm.textContent = '从自选移除'
          rm.addEventListener('click', () => removeWatch('fund', entry.code))
          acts.appendChild(rm)
          extra.appendChild(acts)
          showDetail((entry.name || '基金') + '  ' + entry.code, rows, extra)
        }

        const openIndexDetail = (entry) => {
          const m = S.market
          const rowsData = m.data && Array.isArray(m.data.rows) ? m.data.rows : []
          const r = rowsData.find((x) => x.code === entry.code)
          const rows = [
            ['名称', r ? r.name : entry.name],
            ['代码', entry.code],
            ['最新', r ? priceText(r.price) : '—'],
            ['涨跌幅', r ? pctNum(r.change_pct) : '—'],
            ['今开', r ? priceText(r.open) : '—'],
            ['昨收', r ? priceText(r.prev_close) : '—'],
            ['最高/最低', r ? priceText(r.high) + ' / ' + priceText(r.low) : '—'],
            ['成交额', r && !isNil(r.amount_yi) ? money(r.amount_yi) + ' 亿' : '—'],
            ['行情时间', r ? fmtDateTime(r.quote_time) : '—'],
            ['历史线', r && r.history && r.history.points.length ? r.history.points.length + ' 个交易日（同花顺问财）' : '—'],
          ]
          const extra = el('div', 'pp-stack')
          extra.appendChild(note('指数行情来自腾讯行情，历史收盘来自同花顺问财（LIMITED）。'))
          const acts = el('div', 'pp-dlg-actions')
          const rm = el('button', 'pp-btn'); rm.type = 'button'; rm.textContent = '从自选移除'
          rm.addEventListener('click', () => removeWatch('other', entry.code))
          acts.appendChild(rm)
          extra.appendChild(acts)
          showDetail((r ? r.name : entry.name) + '  ' + entry.code, rows, extra)
        }

        const openAddGroup = () => {
          dlgTitle.textContent = '新建自选分组'
          dlgBody.textContent = ''
          const wrap = el('div', 'pp-stack')
          wrap.appendChild(note('分组仅存本机浏览器；创建后可在个股详情里切换分组。'))
          const input = el('input', 'pp-input')
          input.setAttribute('placeholder', '分组名称，如 波段/红利/观察')
          const errLine = txt('p', 'pp-err', '')
          wrap.append(input, errLine)
          const acts = el('div', 'pp-dlg-actions')
          const ok = el('button', 'pp-btn primary'); ok.type = 'button'; ok.textContent = '创建'
          ok.addEventListener('click', () => {
            const name = String(input.value || '').trim()
            if (!name) { errLine.textContent = '请输入分组名称。'; return }
            if (name.length > 12) { errLine.textContent = '名称最多 12 个字。'; return }
            const groups = S.watch.entries.groups || []
            if (groups.some((g) => g.name === name)) { errLine.textContent = '分组已存在。'; return }
            groups.push({ id: 'g' + Date.now(), name })
            S.watch.entries.groups = groups
            S.watch.activeGroup = groups[groups.length - 1].id
            saveWatch(); closeDialog(); renderWatch()
          })
          const cancel = el('button', 'pp-btn'); cancel.type = 'button'; cancel.textContent = '取消'
          cancel.addEventListener('click', closeDialog)
          acts.append(ok, cancel)
          wrap.appendChild(acts)
          dlgBody.appendChild(wrap)
          openDialog()
        }

        const renderWatch = () => {
          content.textContent = ''
          const w = S.watch
          const wrap = el('div', 'pp-stack')
          wrap.appendChild(subNav([
            { key: 'stock', label: '股票' },
            { key: 'fund', label: '基金' },
            { key: 'other', label: '其他' },
          ], w.sub, (k) => {
            w.sub = k
            if (k === 'fund') {
              loadFunds(false)
              if ((w.entries.fund || []).length) loadFundNav(false)
            }
            if (k === 'other' && !S.market.data) loadIndices(false)
            renderWatch()
          }))

          if (w.sub === 'stock') {
            const groupBar = el('div', 'pp-groups')
            ;[{ id: 'all', name: '全部' }].concat(w.entries.groups || []).forEach((g) => {
              const b = el('button', 'pp-group' + (w.activeGroup === g.id ? ' on' : ''))
              b.type = 'button'; b.textContent = g.name
              b.addEventListener('click', () => { w.activeGroup = g.id; renderWatch() })
              groupBar.appendChild(b)
            })
            const addG = el('button', 'pp-group'); addG.type = 'button'; addG.textContent = '＋分组'
            addG.addEventListener('click', openAddGroup)
            groupBar.appendChild(addG)
            const chips = el('div', 'pp-subtabs')
            ;[['all', '全部'], ['stock', '个股'], ['etf', 'ETF场内']].forEach(([k, label]) => {
              const b = el('button', 'pp-subtab' + (w.filter === k ? ' on' : ''))
              b.type = 'button'; b.textContent = label
              b.addEventListener('click', () => { w.filter = k; renderWatch() })
              chips.appendChild(b)
            })
            const add = el('button', 'pp-btn add'); add.type = 'button'; add.textContent = '＋ 自选'
            add.addEventListener('click', openAddWatch)
            const headRow = el('div', 'pp-chart-head')
            headRow.append(sectionTitle('股票 / 场内 ETF', (w.entries.stock || []).length), add)
            wrap.appendChild(headRow)
            wrap.appendChild(groupBar)
            wrap.appendChild(chips)
            if (w.error) wrap.appendChild(note(w.error))
            if (w.loading && !Object.keys(w.quotes).length) wrap.appendChild(loadingBox('正在读取自选行情…'))
            const list = (w.entries.stock || []).filter((x) => (w.activeGroup === 'all' || (x.group || 'default') === w.activeGroup) && (w.filter === 'all' || x.type === w.filter))
            if (!list.length) wrap.appendChild(note('（空）点右上「＋ 自选」添加。'))
            const box = el('div', 'pp-list')
            list.forEach((entry) => {
              const q = quoteFor(entry.code)
              const row = el('button', 'pp-row')
              row.type = 'button'
              const main = el('div', 'pp-row-main')
              const name = q && q.name ? q.name : entry.name
              main.appendChild(txt('div', 'pp-row-name', name))
              const sub = el('div', 'pp-row-sub')
              sub.append(txt('span', '', entry.code), tag(entry.type === 'etf' ? '场内ETF' : '个股'))
              main.appendChild(sub)
              const right = el('div', 'pp-row-right')
              right.appendChild(txt('div', 'pp-row-price ' + (q ? signCls(q.change) : ''), q ? priceText(q.price) : '—'))
              right.appendChild(txt('div', 'pp-row-pct ' + (q ? signCls(q.change) : ''), q ? pctNum(q.change_pct) : '—'))
              row.append(main, right)
              row.addEventListener('click', () => openStockDetail(entry))
              box.appendChild(row)
            })
            wrap.appendChild(box)
            wrap.appendChild(foot('行情：腾讯行情（LIMITED）· 自选清单仅存本机浏览器 · 点击行查看详情'))
          } else if (w.sub === 'fund') {
            if (!w.funds && !w.fundsLoading && !w.fundsError) loadFunds(false)
            const watchFunds = w.entries.fund || []
            if (watchFunds.length && !Object.keys(w.fundNav).length && !w.fundNavLoading && !w.fundNavError) loadFundNav(false)
            const fHead = el('div', 'pp-chart-head')
            const addF = el('button', 'pp-btn'); addF.type = 'button'; addF.textContent = '＋基金'
            addF.addEventListener('click', openAddFund)
            fHead.append(sectionTitle('自选基金', watchFunds.length), addF)
            wrap.appendChild(fHead)
            if (w.fundNavError) wrap.appendChild(note('净值读取失败：' + w.fundNavError))
            if (!watchFunds.length) {
              wrap.appendChild(note('（空）点「＋基金」添加场外基金代码；净值来自天天基金 lsjz。'))
            } else {
              const box0 = el('div', 'pp-list')
              watchFunds.forEach((entry) => {
                const nav = w.fundNav[entry.code]
                const good = !!(nav && nav.ok)
                const row = el('button', 'pp-row')
                row.type = 'button'
                const main = el('div', 'pp-row-main')
                main.appendChild(txt('div', 'pp-row-name', entry.name || ('基金 ' + entry.code)))
                const sub = el('div', 'pp-row-sub')
                sub.append(txt('span', '', entry.code),
                  tag(good ? ('净值 ' + text(nav.nav) + ' @' + text(nav.nav_date))
                    : (w.fundNavLoading ? '读取中…' : '净值未取到')))
                main.appendChild(sub)
                const right = el('div', 'pp-row-right')
                right.appendChild(txt('div', 'pp-row-price', good ? text(nav.nav) : '—'))
                right.appendChild(txt('div', 'pp-row-pct ' + (good ? signCls(nav.day_change_pct) : ''),
                  good ? pctNum(nav.day_change_pct) : '—'))
                row.append(main, right)
                row.addEventListener('click', () => openFundDetail(entry))
                box0.appendChild(row)
              })
              wrap.appendChild(box0)
            }

            wrap.appendChild(sectionTitle('账本基金持仓', w.funds ? w.funds.length : '…'))
            if (w.fundsError) wrap.appendChild(errorBox(w.fundsError, () => { w.fundsError = null; loadFunds(true) }))
            else if (!w.funds) wrap.appendChild(loadingBox('正在读取账本基金数据…'))
            else {
              const box = el('div', 'pp-list')
              w.funds.forEach((r) => {
                const row = el('button', 'pp-row')
                row.type = 'button'
                const main = el('div', 'pp-row-main')
                main.appendChild(txt('div', 'pp-row-name', r.name))
                const sub = el('div', 'pp-row-sub')
                sub.append(txt('span', '', r.code), tag(secTypeText(r.security_type)),
                  tag('净值 ' + text(r.latest_nav) + (r.nav_date ? ' @' + fmtDate(r.nav_date) : '')))
                main.appendChild(sub)
                const right = el('div', 'pp-row-right')
                right.appendChild(txt('div', 'pp-row-price', isNil(r.market_value) ? '未估值' : money(r.market_value)))
                right.appendChild(txt('div', 'pp-row-pct ' + signCls(r.pnl), isNil(r.pnl) ? '—' : (Number(r.pnl) > 0 ? '+' : '') + money(r.pnl)))
                row.append(main, right)
                row.addEventListener('click', () => positionDetail(r))
                box.appendChild(row)
              })
              wrap.appendChild(box)
            }
            wrap.appendChild(foot('自选基金：天天基金 lsjz（APPROVED）· 持仓：Portfolio_Ledger（只读）；场外基金无实时行情，净值即官方披露值。'))
          } else {
            wrap.appendChild(sectionTitle('指数', (w.entries.other || []).length))
            if (!S.market.data) {
              wrap.appendChild(loadingBox('正在读取指数…'))
              if (!S.market.loading) loadIndices(false)
            } else {
              const box = el('div', 'pp-list')
              ;(w.entries.other || []).forEach((entry) => {
                const r = S.market.data.rows.find((x) => x.code === entry.code)
                const row = el('button', 'pp-row')
                row.type = 'button'
                const main = el('div', 'pp-row-main')
                main.appendChild(txt('div', 'pp-row-name', r ? r.name : entry.name))
                main.appendChild(txt('div', 'pp-row-sub', entry.code))
                const right = el('div', 'pp-row-right')
                right.appendChild(txt('div', 'pp-row-price ' + (r ? signCls(r.change) : ''), r ? priceText(r.price) : '—'))
                right.appendChild(txt('div', 'pp-row-pct ' + (r ? signCls(r.change) : ''), r ? pctNum(r.change_pct) : '—'))
                row.append(main, right)
                row.addEventListener('click', () => openIndexDetail(entry))
                box.appendChild(row)
              })
              wrap.appendChild(box)
            }
            wrap.appendChild(foot('指数行情：腾讯行情（LIMITED）· 历史收盘：同花顺问财'))
          }
          content.appendChild(wrap)
          setStatus(!w.error)
        }

        // ================= 策略选股 =================
        const loadStrategies = (force) => {
          const st = S.strategy
          if (st.loading) return
          st.loading = true; st.error = null
          apiGet('/api/pirs-panel/strategies', force)
            .then((d) => { st.data = d })
            .catch((e) => { st.error = describeError(e) })
            .finally(() => {
              if (disposed) return
              st.loading = false
              if (S.top === 'strategy') renderStrategy()
            })
        }

        const loadStrategyStats = (force) => {
          const st = S.strategy
          if (st.statsLoading) return
          st.statsLoading = true
          st.statsError = null
          apiGet('/api/pirs-panel/strategy-stats', force)
            .then((d) => { st.stats = d })
            .catch((e) => { st.statsError = describeError(e) })
            .finally(() => {
              if (disposed) return
              st.statsLoading = false
              if (S.top === 'strategy') renderStrategy()
            })
        }

        const strategyRecords = () => {
          const d = S.strategy.data
          const arr = d && Array.isArray(d.records) ? d.records.slice() : []
          arr.sort((a, b) => String(b.confirmed_at || '').localeCompare(String(a.confirmed_at || '')))
          return arr
        }

        const addHitToWatch = (hit, kind) => {
          const groups = S.watch.entries.groups || []
          if (!groups.some((g) => g.id === 'strategy')) {
            groups.push({ id: 'strategy', name: '策略命中' })
            S.watch.entries.groups = groups
          }
          const list = S.watch.entries.stock || []
          if (!list.some((x) => x.code === hit.code)) {
            list.push({
              code: hit.code,
              name: hit.name || ('代码 ' + hit.code),
              type: kind === 'macd' ? 'etf' : 'stock',
              group: 'strategy',
            })
            S.watch.entries.stock = list
            saveWatch()
            loadQuotes(true)
            if (S.top === 'watch') renderWatch()
          }
        }

        const renderScreenDialog = () => {
          const sc = S.watch.screen
          if (!sc) return
          dlgTitle.textContent = sc.title + ' · 一键选股'
          dlgBody.textContent = ''
          const wrap = el('div', 'pp-stack')
          if (sc.loading) {
            wrap.appendChild(loadingBox('正在跑策略（最长约 20 秒）…'))
            dlgBody.appendChild(wrap)
            openDialog()
            return
          }
          if (sc.error) {
            wrap.appendChild(errorBox(sc.error, () => runScreen(sc.kind, sc.title)))
            dlgBody.appendChild(wrap)
            openDialog()
            return
          }
          const d = sc.data || {}
          if (d.ok === false) {
            wrap.appendChild(note(d.error ? ('不可用：' + d.error) : '快照不可用'))
            wrap.appendChild(note(d.note || '面板只读盘后快照；请盘后运行扫描脚本更新。'))
            const snapFile = sc.kind === 'gs' ? 'gs_snapshot.json' : 'longtou2_snapshot.json'
            wrap.appendChild(foot('本策略在面板上只读快照（面板数据/' + snapFile + '），不现场跑全市场。'))
            dlgBody.appendChild(wrap)
            openDialog()
            return
          }
          const hits = Array.isArray(d.hits) ? d.hits : []
          const head = el('div', 'pp-chart-head')
          head.append(sectionTitle('命中', hits.length), txt('span', 'pp-chart-sub', d.asof ? fmtDate(String(d.asof).replace(/-/g, '')) : ''))
          wrap.appendChild(head)
          wrap.appendChild(note((d.source_label || '') + (d.note ? ' · ' + d.note : '')))
          if (d.gate && d.gate.ok) {
            wrap.appendChild(note('情绪闸门（仅指数项可判）：' +
              (d.gate.proxy || '') + ' 收 ' + text(d.gate.close) + ' / MA20 ' + text(d.gate.ma20) +
              (d.gate.index_gate_pass ? ' → 通过' : ' → 未通过（策略要求当日空仓）') +
              '；未验证项：' + (d.gate.unknown_gates || []).join('、')))
          }
          const bt = sc.backtest
          if (d.strategy === 'longtou2' && bt && bt.available && bt.base) {
            const b = bt.base
            const sd = bt.sample || {}
            wrap.appendChild(sectionTitle('样本回测（仅作信号质量参考）'))
            wrap.appendChild(note('样本 ' + text(sd.usable_stocks) + ' 只 · ' +
              text(sd.bars_range && sd.bars_range[0]) + ' ~ ' + text(sd.bars_range && sd.bars_range[1]) +
              ' ｜ 信号 ' + text(b.signals) + ' 个 · 成交 ' + text(b.trades) + ' 笔 · 胜率 ' +
              (b.win_rate === null || b.win_rate === undefined ? '—' : (b.win_rate * 100).toFixed(0) + '%') + ' · 均值 ' + (b.mean_ret === null || b.mean_ret === undefined ? '—' : pctNum(b.mean_ret * 100)) +
              ' · 平均持有 ' + text(b.avg_days) + ' 日'))
            wrap.appendChild(foot('⚠ n 很小，无统计功效：不得当作收益预期。样本为本机有长历史的股票子集（非全 A），未建模涨跌停/税费/滑点。'))
          } else if (d.strategy === 'longtou2' && bt && bt.available === false) {
            wrap.appendChild(note('样本回测：' + (bt.note || '尚未生成')))
          }
          if (!hits.length) {
            wrap.appendChild(note('当前无命中。休市/盘前或条件未触发都可能是 0 条；不代表策略失效。'))
          } else {
            const list = el('div', 'pp-list')
            hits.forEach((hit) => {
              const row = el('div', 'pp-hit')
              const main = el('div', 'pp-hit-main')
              main.appendChild(txt('div', 'pp-hit-name', (hit.name || '') + '  ' + hit.code))
              main.appendChild(txt('div', 'pp-hit-sub', (hit.signal || '') + (hit.reason ? ' · ' + hit.reason : '')))
              const right = el('div', 'pp-hit-right')
              right.appendChild(txt('div', 'pp-hit-price', priceText(hit.price)))
              right.appendChild(txt('div', 'pp-hit-pct ' + signCls(hit.change_pct), pctNum(hit.change_pct)))
              const add = el('button', 'pp-btn'); add.type = 'button'; add.textContent = '＋自选'
              add.addEventListener('click', () => {
                addHitToWatch(hit, d.strategy || sc.kind)
                add.textContent = '已加入'; add.disabled = true
              })
              right.appendChild(add)
              row.append(main, right)
              list.appendChild(row)
            })
            wrap.appendChild(list)
          }
          wrap.appendChild(foot('策略仅给候选/观察清单，不构成买卖指令；样本口径见上。'))
          dlgBody.appendChild(wrap)
          openDialog()
        }

        const runScreen = (kind, title) => {
          if (!kind) return
          const sc = { kind, title, loading: true, data: null, error: null, backtest: null }
          S.watch.screen = sc
          renderScreenDialog()
          apiGet('/api/pirs-panel/screen?strategy=' + encodeURIComponent(kind))
            .then((d) => { sc.data = d })
            .catch((e) => { sc.error = describeError(e) })
            .finally(() => {
              sc.loading = false
              if (S.watch.screen === sc) renderScreenDialog()
            })
          if (kind === 'longtou2') {
            apiGet('/api/pirs-panel/strategy-backtest?strategy=longtou2')
              .then((b) => { sc.backtest = b })
              .catch(() => { sc.backtest = null })
              .finally(() => {
                if (!sc.loading && S.watch.screen === sc) renderScreenDialog()
              })
          }
        }

        const openStrategyDetail = (r) => {
          const rows = [
            ['策略', STRATEGY_NAME[r.strategy_id] || r.strategy_id],
            ['状态', r.status || '—'],
            ['记录号', r.record_id],
            ['版本', 'v' + text(r.version)],
            ['确认时间', fmtDateTime(r.confirmed_at)],
            ['标的', r.name || '—'],
            ['周期', r.timeframe === 'day' ? '日线' : text(r.timeframe)],
            ['授权', r.authorization || '—'],
          ]
          const extra = el('div', 'pp-stack')
          extra.appendChild(sectionTitle('信号定义'))
          extra.appendChild(note(r.signal_definition || '—'))
          extra.appendChild(sectionTitle('动作'))
          const acts = el('div', 'pp-list')
          ;(r.actions || []).forEach((a) => {
            const c = el('div', 'pp-card')
            c.append(txt('div', 'pp-k', a.when || ''), txt('div', 'pp-v', (a.verb || '') + ' · ' + (a.size_rule || '')))
            acts.appendChild(c)
          })
          extra.appendChild(acts)
          extra.appendChild(sectionTitle('执行时点'))
          extra.appendChild(note(r.execution_timing || '—'))
          if (r.assistant_summary) {
            extra.appendChild(sectionTitle('摘要（辅助，不替代原话）'))
            extra.appendChild(note(r.assistant_summary))
          }
          extra.appendChild(note('凭据：策略确认/confirmations.jsonl（record_id ' + r.record_id + '）；状态以只读校验器为准。'))
          showDetail(STRATEGY_NAME[r.strategy_id] || r.strategy_id, rows, extra)
        }

        const renderStrategy = () => {
          content.textContent = ''
          const st = S.strategy
          const wrap = el('div', 'pp-stack')
          wrap.appendChild(subNav([
            { key: 'featured', label: '精选策略' },
            { key: 'mine', label: '我的策略' },
            { key: 'rank', label: '策略排行' },
          ], st.sub, (k) => {
            st.sub = k
            if (k !== 'featured' && !st.data && !st.loading) loadStrategies(false)
            if (k === 'rank' && !st.stats && !st.statsLoading && !st.statsError) loadStrategyStats(false)
            renderStrategy()
          }))

          if (st.sub === 'featured') {
            wrap.appendChild(sectionTitle('当前常用的策略', FEATURED.length))
            wrap.appendChild(note('策略目录为通用参考，不附带收益或命中率数字；真实策略以「我的策略」中的确认凭据为准。'))
            FEATURED.forEach((f) => {
              const card = el('div', 'pp-strategy')
              const h = el('div', 'pp-strategy-head')
              h.append(txt('span', 'pp-strategy-name', f.name), badge(f.tone, 'ok'))
              card.appendChild(h)
              card.appendChild(txt('div', 'pp-strategy-desc', f.desc))
              const chips = el('div')
              f.chips.forEach((c) => chips.appendChild(chip(c)))
              card.appendChild(chips)
              if (f.kind) {
                const btn = el('button', 'pp-btn primary'); btn.type = 'button'; btn.textContent = '一键选股'
                btn.style.marginTop = '7px'
                btn.addEventListener('click', () => runScreen(f.kind, f.name))
                card.appendChild(btn)
              }
              wrap.appendChild(card)
            })
            wrap.appendChild(foot('「精选策略」只描述规则，不展示未回测的收益数字。'))
          } else if (st.sub === 'mine') {
            if (!st.data) {
              if (st.error) wrap.appendChild(errorBox(st.error, () => { st.error = null; loadStrategies(true) }))
              else {
                wrap.appendChild(loadingBox('正在读取策略确认凭据…'))
                if (!st.loading) loadStrategies(false)
              }
            } else {
              const rows = strategyRecords()
              wrap.appendChild(sectionTitle('我的策略', rows.length))
              if (!rows.length) wrap.appendChild(note('（未找到确认记录）'))
              rows.forEach((r) => {
                const card = el('div', 'pp-strategy')
                card.style.cursor = 'pointer'
                const h = el('div', 'pp-strategy-head')
                const left = el('span')
                left.append(txt('span', 'pp-strategy-name', STRATEGY_NAME[r.strategy_id] || r.strategy_id))
                h.append(left, badge(r.status || 'UNVERIFIED', r.status === 'CONFIRMED' ? 'ok' : 'warn'))
                card.appendChild(h)
                const first = String(r.signal_definition || '').split('；')[0]
                card.appendChild(txt('div', 'pp-strategy-desc', first.length > 90 ? first.slice(0, 90) + '…' : first))
                const meta = el('div', 'pp-strategy-meta')
                meta.append(txt('span', '', '记录 ' + r.record_id), txt('span', '', 'v' + text(r.version)),
                  txt('span', '', '确认 ' + fmtDateTime(r.confirmed_at)))
                card.appendChild(meta)
                const kind = STRATEGY_KIND[r.strategy_id]
                if (kind) {
                  const btn = el('button', 'pp-btn primary'); btn.type = 'button'; btn.textContent = '一键选股'
                  btn.style.marginTop = '7px'
                  btn.addEventListener('click', (ev) => { ev.stopPropagation(); runScreen(kind, STRATEGY_NAME[r.strategy_id] || r.strategy_id) })
                  card.appendChild(btn)
                }
                card.addEventListener('click', () => openStrategyDetail(r))
                wrap.appendChild(card)
              })
              wrap.appendChild(foot('凭据来源：' + (st.data.source || '') + ' · ' + fmtDateTime(st.data.fetched_at)))
            }
          } else {
            if (!st.data) {
              if (st.error) wrap.appendChild(errorBox(st.error, () => { st.error = null; loadStrategies(true) }))
              else {
                wrap.appendChild(loadingBox('正在读取策略清单…'))
                if (!st.loading) loadStrategies(false)
              }
            } else {
              if (!st.stats && !st.statsLoading && !st.statsError) loadStrategyStats(false)
              wrap.appendChild(sectionTitle('策略排行', strategyRecords().length))
              if (st.statsError) wrap.appendChild(note('回测快照读取失败：' + st.statsError))
              const stats = st.stats
              if (!stats) {
                wrap.appendChild(loadingBox('正在读取策略回测快照…'))
              } else if (stats.available === false) {
                wrap.appendChild(note(stats.note || '尚未生成策略回测快照。'))
                strategyRecords().forEach((r, i) => {
                  const row = el('div', 'pp-sector-row')
                  row.append(
                    txt('div', 'pp-rank', i + 1),
                    txt('div', 'pp-sector-main', STRATEGY_NAME[r.strategy_id] || r.strategy_id),
                    txt('div', 'pp-sector-chg', '—')
                  )
                  wrap.appendChild(row)
                })
                wrap.appendChild(foot('生成命令：/usr/local/bin/python3 PIRS_Lite/scripts/strategy_stats.py --write'))
              } else {
                const list = Array.isArray(stats.strategies) ? stats.strategies.slice() : []
                list.sort((a, b) => {
                  const av = Number(a.return_30d_pct)
                  const bv = Number(b.return_30d_pct)
                  const aok = Number.isFinite(av)
                  const bok = Number.isFinite(bv)
                  if (aok && !bok) return -1
                  if (!aok && bok) return 1
                  if (aok && bok) return bv - av
                  return 0
                })
                list.forEach((it, i) => {
                  const ret = Number(it.return_30d_pct)
                  const ok = Number.isFinite(ret)
                  const row = el('div', 'pp-sector-row')
                  const main = el('div', 'pp-sector-main')
                  main.appendChild(txt('div', 'pp-sector-name', it.name || STRATEGY_NAME[it.strategy_id] || it.strategy_id))
                  const meta = el('div', 'pp-sector-meta')
                  if (ok) {
                    meta.textContent = '命中率 ' + (isNil(it.hit_rate_pct) ? '—' : Number(it.hit_rate_pct).toFixed(1) + '%')
                      + ' · 交易 ' + text(it.trades) + ' · 信号 ' + text(it.signals)
                      + (it.sample ? ' · ' + it.sample : '')
                  } else {
                    meta.textContent = it.reason || '不可回测'
                  }
                  main.appendChild(meta)
                  row.appendChild(txt('div', 'pp-rank', ok ? i + 1 : '—'))
                  row.appendChild(main)
                  row.appendChild(txt('div', 'pp-sector-chg ' + (ok ? signCls(ret) : ''), ok ? pctNum(ret) : '—'))
                  wrap.appendChild(row)
                })
                wrap.appendChild(foot('样本日期见每条 · 生成 ' + fmtDateTime(stats.generated_at)
                  + ' · 口径不同，排序不等于优劣。'
                  + (stats.note ? ' ' + stats.note : '')))
              }
            }
          }
          if (st.error) wrap.appendChild(note(st.error))
          content.appendChild(wrap)
          setStatus(!st.error)
        }

        // ================= 板块热点 =================
        const sectorKey = (kind, order) => kind + ':' + order
        const loadSectors = (kind, order, force) => {
          const key = sectorKey(kind, order)
          if (S.sector.loading[key]) return
          S.sector.loading[key] = true
          S.sector.error[key] = null
          apiGet('/api/pirs-panel/market/sectors?kind=' + encodeURIComponent(kind) + '&order=' + encodeURIComponent(order), force)
            .then((d) => { S.sector.data[key] = d })
            .catch((e) => { S.sector.error[key] = describeError(e) })
            .finally(() => {
              if (disposed) return
              S.sector.loading[key] = false
              if (S.top === 'sector') renderSector()
            })
        }

        const renderSector = () => {
          content.textContent = ''
          const sec = S.sector
          const wrap = el('div', 'pp-stack')
          wrap.appendChild(subNav([
            { key: 'industry', label: '行业板块' },
            { key: 'concept', label: '概念板块' },
            { key: 'region', label: '地域板块' },
          ], sec.kind, (k) => { sec.kind = k; renderSector() }))
          const toggle = el('div', 'pp-subtabs')
          ;[['desc', '涨幅榜'], ['asc', '跌幅榜']].forEach(([k, label]) => {
            const b = el('button', 'pp-subtab' + (sec.order === k ? ' on' : ''))
            b.type = 'button'; b.textContent = label
            b.addEventListener('click', () => { sec.order = k; renderSector() })
            toggle.appendChild(b)
          })
          wrap.appendChild(toggle)

          const key = sectorKey(sec.kind, sec.order)
          const data = sec.data[key]
          const err = sec.error[key]
          if (err) wrap.appendChild(errorBox(err, () => { sec.error[key] = null; loadSectors(sec.kind, sec.order, true) }))
          if (!data) {
            if (!err) {
              wrap.appendChild(loadingBox('正在读取板块涨跌幅…'))
              if (!sec.loading[key]) loadSectors(sec.kind, sec.order, false)
            }
          } else {
            const rows = Array.isArray(data.rows) ? data.rows : []
            const maxAbs = rows.reduce((m, r) => Math.max(m, Math.abs(Number(r.change_pct) || 0)), 0.01)
            wrap.appendChild(sectionTitle(sec.kind === 'industry' ? '行业板块' : (sec.kind === 'concept' ? '概念板块' : '地域板块'), rows.length))
            if (!rows.length) wrap.appendChild(note('（空）'))
            const box = el('div', 'pp-list')
            rows.forEach((r) => {
              const chg = Number(r.change_pct)
              const row = el('div', 'pp-sector-row')
              row.appendChild(txt('div', 'pp-rank', r.rank))
              const main = el('div', 'pp-sector-main')
              main.appendChild(txt('div', 'pp-sector-name', r.name))
              const track = el('div', 'pp-bar-track')
              const fill = el('span', 'pp-bar-fill ' + (chg >= 0 ? 'up' : 'down'))
              fill.style.width = Math.max(3, Math.min(100, Math.abs(chg) / maxAbs * 100)) + '%'
              track.appendChild(fill)
              main.appendChild(track)
              main.appendChild(txt('div', 'pp-sector-sub', (r.board_type || '') + ' · ' + (r.code || '')))
              const net = isNil(r.net_inflow_yi) ? null : Number(r.net_inflow_yi)
              const netTxt = net === null ? '—' : (net > 0 ? '+' : '') + money(net) + ' 亿'
                + (isNil(r.net_ratio) ? '' : '（' + Number(r.net_ratio).toFixed(1) + '%）')
              const meta = el('div', 'pp-sector-meta')
              meta.append(
                txt('span', '', '主力净流入 '),
                txt('span', net === null ? '' : signCls(net), netTxt),
                txt('span', '', ' · 领涨 '),
                txt('span', isNil(r.leader_change_pct) ? '' : signCls(r.leader_change_pct),
                  (r.leader_name || '—') + (isNil(r.leader_change_pct) ? '' : ' ' + pctNum(r.leader_change_pct)))
              )
              main.appendChild(meta)
              row.appendChild(main)
              row.appendChild(txt('div', 'pp-sector-chg ' + signCls(chg), pctNum(chg)))
              box.appendChild(row)
            })
            wrap.appendChild(box)
            wrap.appendChild(foot('数据：' + (data.source_label || '同花顺问财（LIMITED）')
              + ' · 数据日期 ' + fmtDate(data.asof) + ' · 抓取 ' + fmtDateTime(data.fetched_at)
              + '。板块涨跌幅/主力净流入为同花顺板块指数口径，领涨股名为腾讯快照；非个股行情，不构成投资依据。'))
          }
          content.appendChild(wrap)
          setStatus(!err)
        }

        // ================= 我的持仓 =================
        const POSITION_VIEW = {
          summary: '/api/pirs-panel/summary',
          positions: '/api/pirs-panel/positions',
          pnl: '/api/pirs-panel/pnl',
          cash: '/api/pirs-panel/cash',
        }

        const loadPortfolio = (sub, force) => {
          const p = S.portfolio
          if (p.loading[sub]) return
          p.loading[sub] = true
          p.error[sub] = null
          apiGet(POSITION_VIEW[sub], force)
            .then((d) => { p.data[sub] = d })
            .catch((e) => { p.error[sub] = describeError(e) })
            .finally(() => {
              if (disposed) return
              p.loading[sub] = false
              if (S.top === 'portfolio') renderPortfolio()
            })
        }

        const positionDetail = (r) => {
          const rows = [
            ['代码', text(r.code)],
            ['名称', text(r.name)],
            ['证券类型', secTypeText(r.security_type)],
            ['身份ID', text(r.identity_id)],
            ['身份状态', text(r.identity_status)],
            ['成本质量', text(r.cost_quality)],
            ['确认份额', text(r.confirmed_shares)],
            ['估算份额', text(r.estimated_shares)],
            ['报告份额', text(r.reported_shares)],
            ['在途金额', money(r.pending_amount)],
            ['成本(正式)', money(r.cost_amount)],
            ['成本(报告)', money(r.reported_cost_amount)],
            ['最新净值', text(r.latest_nav)],
            ['净值日期', text(r.nav_date)],
            ['净值状态', text(r.nav_data_status)],
            ['净值来源', text(r.nav_source)],
            ['市值', money(r.market_value)],
            ['盈亏', money(r.pnl) + (r.pnl_basis ? '（' + r.pnl_basis + '）' : '')],
            ['合成持仓', r.synthetic_flag ? '是（非真实份额）' : '否'],
            ['待确认', r.pending_confirm_flag ? '是' : '否'],
            ['更新时间', text(r.updated_at)],
          ]
          const items = Array.isArray(r.pending_items) ? r.pending_items : []
          let extra = null
          if (items.length) {
            extra = el('div', 'pp-stack')
            extra.appendChild(sectionTitle('告警', items.length))
            const box = el('div', 'pp-note')
            items.forEach((t) => { box.appendChild(txt('div', '', '· ' + t)) })
            extra.appendChild(box)
          }
          showDetail(r.code + '  ' + (r.name || ''), rows, extra)
        }

        const renderSummary = (target, data) => {
          const wrap = el('div', 'pp-stack')
          const cards = el('div', 'pp-cards')
          cards.append(
            statCard('总报告成本', money(data.total_reported_cost), 'Portfolio_Ledger'),
            statCard('已估值市值', money(data.valued_amount), '确认份额×有效净值'),
            statCard('未估值金额', money(data.unvalued_amount), '', data.unvalued_amount ? 'pp-warn' : ''),
            statCard('现金', cashText(data.cash), '币种见现金页'),
            statCard('净值覆盖', pct(data.nav_coverage), ''),
            statCard('数据更新', text(data.data_updated_at), '')
          )
          wrap.appendChild(cards)
          const c = data.completeness && typeof data.completeness === 'object' ? data.completeness : {}
          const parts = []
          if (c.positions !== undefined) parts.push('持仓 ' + c.positions)
          if (c.pending_positions !== undefined) parts.push('在途 ' + c.pending_positions)
          if (c.trade_date_unknown_txns !== undefined) parts.push('日期未知流水 ' + c.trade_date_unknown_txns)
          const kvbox = el('div', 'pp-kv')
          kvbox.appendChild(kvRow('完整性', parts.length ? parts.join(' / ') : '—'))
          kvbox.appendChild(kvRow('未估值持仓', Array.isArray(data.unvalued_positions) ? data.unvalued_positions.join('、') : '—'))
          wrap.appendChild(kvbox)
          wrap.appendChild(note('只读摘要，不包含交易操作；数据来自本地 Portfolio_Ledger。'))
          target.appendChild(wrap)
        }

        const renderPositions = (target, data) => {
          const wrap = el('div', 'pp-stack')
          const rows = Array.isArray(data.rows) ? data.rows : []
          wrap.appendChild(sectionTitle('持仓', data.count !== undefined ? data.count : rows.length))
          wrap.appendChild(note('点击任一持仓查看详情；市值/盈亏仅对「确认份额×有效净值」计算，缺失一律 null。'))
          const list = el('div', 'pp-list')
          rows.forEach((r) => {
            const ok = r.market_value !== null
            const badges = []
            badges.push({ label: secTypeText(r.security_type), tone: r.security_type === 'synthetic' ? 'danger' : undefined })
            badges.push({ label: r.cost_quality || 'unknown' })
            if (r.identity_status && r.identity_status !== 'partial') {
              badges.push({ label: r.identity_status, tone: r.identity_status === 'collision' ? 'danger' : 'ok' })
            }
            badges.push(ok ? { label: '已估值', tone: 'ok' } : { label: '未估值', tone: 'warn' })
            const row = el('button', 'pp-row')
            row.type = 'button'
            const main = el('div', 'pp-row-main')
            main.appendChild(txt('div', 'pp-row-name', r.code + '  ' + (r.name || '')))
            const sub = el('div', 'pp-row-sub')
            badges.forEach((x) => sub.appendChild(badge(x.label, x.tone)))
            main.appendChild(sub)
            const right = el('div', 'pp-row-right')
            right.appendChild(txt('div', 'pp-row-price ' + (ok ? '' : 'pp-warn'), ok ? money(r.market_value) : '未估值'))
            row.append(main, right)
            row.addEventListener('click', () => positionDetail(r))
            list.appendChild(row)
          })
          wrap.appendChild(list)
          wrap.appendChild(note('estimated 的成本 0 是占位、不是真实成本；synthetic 不是真实份额；collision 冻结。'))
          target.appendChild(wrap)
        }

        const openPnlItem = (kind, it, q) => {
          const rows = [['代码', text(it.code)], ['名称', text(it.name)]]
          if (kind === 'confirmed') {
            rows.push(['成本', money(it.cost)], ['成本口径', text(it.note)], ['市值', money(it.market_value)], ['浮动盈亏', money(it.unrealized)])
          } else if (kind === 'derived') {
            rows.push(['报告成本', money(it.reported_cost)], ['成本口径', text(it.note)], ['市值', money(it.market_value)], ['参考盈亏', money(it.ref_pnl) + '（参考口径，非已实现）'])
          } else if (kind === 'estimated') {
            rows.push(['报告成本', money(it.reported_cost)], ['估算份额', text(it.estimated_shares)], ['在途金额', money(it.pending_amount)], ['说明', text(it.note)])
          } else if (kind === 'pending') {
            rows.push(['方向', text(it.txn_kind)], ['金额', money(it.amount)], ['说明', text(it.note)],
              ['费用(原始)', text(it.fee_raw)], ['费用质量', qualityText(it.fee_quality)], ['费用锁定', lockText(it.fee_locked)])
          } else {
            rows.push(['原因', text(it.reason)])
          }
          if (kind === 'confirmed' || kind === 'derived' || kind === 'estimated') {
            rows.push(['已实现(原始)', text(it.realized_pnl_raw)], ['已实现质量', qualityText(it.realized_pnl_quality)])
          }
          const td = (q && q.trade_date) || {}
          rows.push(['日期缺失', text(td.null_count) + ' 条（XIRR/TWR 不可准确计算）'])
          showDetail((it.code ? it.code + '  ' : '') + (it.name || ''), rows, null)
        }

        const openQuality = (q) => {
          const g = q && typeof q === 'object' ? q : {}
          const rp = g.realized_pnl || {}
          const fee = g.fee || {}
          const td = g.trade_date || {}
          const rows = [
            ['已实现收益 总数', text(rp.total)], ['已实现收益 零值', text(rp.zero)],
            ['已实现收益 非零', text(rp.nonzero)], ['已实现收益 缺失', text(rp.missing)],
            ['已实现收益 质量', qualityText(rp.quality)],
            ['费用 总数', text(fee.total)], ['费用 零值', text(fee.zero)],
            ['费用 非零', text(fee.nonzero)], ['费用 缺失', text(fee.missing)],
            ['费用 质量', qualityText(fee.quality)], ['费用 未锁定', text(fee.unlocked)],
            ['费用 已锁定', text(fee.locked)], ['日期缺失', text(td.null_count) + ' 条交易流水'],
          ]
          const extra = el('div', 'pp-stack')
          extra.appendChild(note('交易流水日期缺失时 XIRR/TWR 暂不可计算；零值未核实不代表已确认为 0。'))
          showDetail('数据质量详情', rows, extra)
        }

        const renderPnl = (target, data) => {
          const wrap = el('div', 'pp-stack')
          const sec = data.sections && typeof data.sections === 'object' ? data.sections : {}
          const q = data.quality && typeof data.quality === 'object' ? data.quality : {}
          const rp0 = q.realized_pnl || {}
          const fee0 = q.fee || {}
          const td0 = q.trade_date || {}
          const qbar = el('button', 'pp-quality'); qbar.type = 'button'
          qbar.textContent = '数据质量：已实现 ' + text(rp0.zero) + '/' + text(rp0.total) + ' 零未核实'
            + ' · 费用 ' + text(fee0.zero) + '/' + text(fee0.total) + ' 零未核实'
            + ' · 日期缺失 ' + text(td0.null_count) + '（点击查看）'
          qbar.addEventListener('click', () => openQuality(q))
          wrap.appendChild(qbar)

          const group = (title, list, kind) => {
            const arr = Array.isArray(list) ? list : []
            wrap.appendChild(sectionTitle(title, arr.length))
            if (!arr.length) { wrap.appendChild(note('（空）')); return }
            const l = el('div', 'pp-list')
            arr.forEach((it) => {
              const badges = []
              let right = ''
              let rightCls = ''
              if (kind === 'confirmed') { badges.push({ label: '正式成本', tone: 'ok' }); right = money(it.unrealized); rightCls = signCls(it.unrealized) }
              else if (kind === 'derived') { badges.push({ label: 'derived', tone: 'warn' }); right = money(it.ref_pnl) + ' 参考'; rightCls = signCls(it.ref_pnl) }
              else if (kind === 'estimated') { badges.push({ label: 'estimated', tone: 'warn' }); right = money(it.pending_amount) }
              else if (kind === 'pending') { badges.push({ label: '待确认', tone: 'warn' }); right = money(it.amount) }
              else { badges.push({ label: '未估值', tone: 'warn' }); right = '未估值' }
              if (kind === 'confirmed' || kind === 'derived' || kind === 'estimated') {
                const qq = it.realized_pnl_quality
                if (qq) badges.push({ label: '已实现:' + (qq === 'unverified_zero' ? '零未核实' : qq), tone: 'warn' })
              }
              const row = el('button', 'pp-row')
              row.type = 'button'
              const main = el('div', 'pp-row-main')
              main.appendChild(txt('div', 'pp-row-name', (it.code ? it.code + '  ' : '') + (it.name || '')))
              const sub = el('div', 'pp-row-sub')
              badges.forEach((x) => sub.appendChild(badge(x.label, x.tone)))
              main.appendChild(sub)
              const rightBox = el('div', 'pp-row-right')
              rightBox.appendChild(txt('div', 'pp-row-price ' + rightCls, right))
              row.append(main, rightBox)
              row.addEventListener('click', () => openPnlItem(kind, it, q))
              l.appendChild(row)
            })
            wrap.appendChild(l)
          }

          group('已确认浮动盈亏', sec.confirmed_scope, 'confirmed')
          group('参考成本盈亏', sec.derived_scope, 'derived')
          group('估算成本盈亏', sec.estimated_positions, 'estimated')
          group('待确认持仓', sec.pending_transactions, 'pending')
          group('未估值持仓', sec.unvalued_items, 'unvalued')
          wrap.appendChild(note('已实现收益仅展示原始值与质量标记，未完成来源核验；derived 的 ref_pnl 只是参考口径，不是已实现收益。'))
          target.appendChild(wrap)
        }

        const renderCash = (target, data) => {
          const wrap = el('div', 'pp-stack')
          const cards = el('div', 'pp-cards')
          cards.append(
            statCard('现金总额', money(data.total_amount), ''),
            statCard('币种状态', text(data.currency_status), ''),
            statCard('迁移状态', text(data.migration_status), '')
          )
          wrap.appendChild(cards)
          const rows = Array.isArray(data.rows) ? data.rows : []
          wrap.appendChild(sectionTitle('现金账户', rows.length))
          if (!rows.length) wrap.appendChild(note('（无现金记录）'))
          else {
            const list = el('div', 'pp-list')
            rows.forEach((r) => {
              const c = el('div', 'pp-card')
              c.appendChild(txt('div', 'pp-k', '现金账户'))
              const kv = el('div', 'pp-kv')
              kv.append(kvRow('币种', text(r.currency)), kvRow('金额', money(r.amount)),
                kvRow('更新时间', text(r.updated_at)), kvRow('备注', text(r.note)))
              c.appendChild(kv)
              list.appendChild(c)
            })
            wrap.appendChild(list)
          }
          const hd = data.history_diff
          if (hd && typeof hd === 'object') {
            const kv = el('div', 'pp-kv')
            kv.append(kvRow('历史差额', text(hd.status)), kvRow('快照变体', text(hd.positions_json_variant)),
              kvRow('当前差额', text(hd.diff_vs_current)))
            wrap.appendChild(kv)
          }
          wrap.appendChild(note('币种 UNKNOWN 未经用户确认前不折算为 CNY；账本币种不做任何修改。'))
          target.appendChild(wrap)
        }

        const renderPortfolio = () => {
          content.textContent = ''
          const p = S.portfolio
          const wrap = el('div', 'pp-stack')
          wrap.appendChild(subNav([
            { key: 'summary', label: '总览' },
            { key: 'positions', label: '持仓' },
            { key: 'pnl', label: '盈亏' },
            { key: 'cash', label: '现金' },
          ], p.sub, (k) => { p.sub = k; renderPortfolio() }))
          const sub = p.sub
          const data = p.data[sub]
          const err = p.error[sub]
          if (err) wrap.appendChild(errorBox(err, () => loadPortfolio(sub, true)))
          if (!data) {
            if (!err) {
              wrap.appendChild(loadingBox('正在读取 Portfolio_Ledger…'))
              if (!p.loading[sub]) loadPortfolio(sub, false)
            }
          } else {
            if (sub === 'summary') renderSummary(wrap, data)
            else if (sub === 'positions') renderPositions(wrap, data)
            else if (sub === 'pnl') renderPnl(wrap, data)
            else renderCash(wrap, data)
          }
          content.appendChild(wrap)
          setStatus(!err)
        }

        // ================= 路由 =================
        const render = () => {
          if (disposed) return
          setActiveTop()
          if (S.top === 'market') renderMarket()
          else if (S.top === 'watch') renderWatch()
          else if (S.top === 'strategy') renderStrategy()
          else if (S.top === 'sector') renderSector()
          else renderPortfolio()
        }

        const selectTop = (key) => {
          if (S.top === key) return
          S.top = key
          closeDialog()
          if (key === 'watch') {
            if (!Object.keys(S.watch.quotes).length) loadQuotes(false)
            if (S.watch.sub === 'fund') {
              if (!S.watch.funds) loadFunds(false)
              if ((S.watch.entries.fund || []).length) loadFundNav(false)
            }
          }
          render()
        }

        const onRefresh = () => {
          if (S.top === 'market') {
            loadIndices(true)
            if (S.market.mode === 'minute') loadMinute(S.market.selected, true)
          }
          else if (S.top === 'watch') {
            loadQuotes(true)
            loadFunds(true)
            if ((S.watch.entries.fund || []).length) loadFundNav(true)
          }
          else if (S.top === 'strategy') {
            loadStrategies(true)
            if (S.strategy.sub === 'rank') loadStrategyStats(true)
          }
          else if (S.top === 'sector') loadSectors(S.sector.kind, S.sector.order, true)
          else loadPortfolio(S.portfolio.sub, true)
        }
        refresh.addEventListener('click', onRefresh)

        const onCacheRefreshed = (ev) => {
          if (disposed) return
          const path = (ev && ev.detail && ev.detail.path) || ''
          if (!path) return
          const is = (p) => path.indexOf(p) === 0
          if (S.top === 'market') {
            if (is('/api/pirs-panel/market/indices')) loadIndices(false)
            else if (is('/api/pirs-panel/market/minute') && S.market.mode === 'minute') loadMinute(S.market.selected, false)
          } else if (S.top === 'watch') {
            if (is('/api/pirs-panel/market/quotes')) loadQuotes(false)
            else if (is('/api/pirs-panel/market/fundnav')) loadFundNav(false)
            else if (is('/api/pirs-panel/positions')) loadFunds(false)
          } else if (S.top === 'strategy') {
            if (is('/api/pirs-panel/strategies')) loadStrategies(false)
            else if (is('/api/pirs-panel/strategy-stats')) loadStrategyStats(false)
          } else if (S.top === 'sector') {
            if (is('/api/pirs-panel/market/sectors')) loadSectors(S.sector.kind, S.sector.order, false)
          } else {
            loadPortfolio(S.portfolio.sub, false)
          }
        }
        window.addEventListener('pirs-cache-refreshed', onCacheRefreshed)

        // 非交易时段：默认展示 30 日日K（分时只在盘中走腾讯实时）
        if (S.market.mode === 'minute' && !tradingNow()) S.market.mode = 'day'

        render()

        return () => {
          disposed = true
          refresh.removeEventListener('click', onRefresh)
          window.removeEventListener('pirs-cache-refreshed', onCacheRefreshed)
          closeDialog()
          section.remove()
          dlg.remove()
        }
      }, [])

      return React.createElement('div', { ref: rootRef, className: 'pp-root' })
    }

    return {
      name: 'pirs-panel-backend',
      apply(ctx) {
        ctx.inject(['sidebarRightTabs', 'slots'], scope => {
          scope.sidebarRightTabs.register({
            id: TAB_ID,
            kind: TAB_KIND,
            title: () => 'PIRS 面板',
            guide: [{
              id: 'pirs',
              order: 10,
              title: () => 'PIRS 面板',
            }],
          })

          scope.slots.inject(SLOT_NAME, () =>
            scope.slots.register({
              name: SLOT_NAME,
              key: TAB_ID,
            }, Panel),
          )
        })
      },
    }
  },
})
