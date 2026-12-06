// S16-C2-C5-B5：PIRS 只读面板——视觉升级版（对齐选股面板设计语言：卡片/芯片/统计卡/红涨绿跌）。
// 只读：仅 GET 四个固定接口，same-origin，不保存或传递 token；无写操作、无新增依赖。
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

    const VIEWS = [
      { key: 'summary', label: '资产总览', url: '/api/pirs-panel/summary' },
      { key: 'positions', label: '持仓明细', url: '/api/pirs-panel/positions' },
      { key: 'pnl', label: '盈亏分析', url: '/api/pirs-panel/pnl' },
      { key: 'cash', label: '现金明细', url: '/api/pirs-panel/cash' },
    ]

    const isNil = (v) => v === null || v === undefined || v === ''

    const money = (v) => {
      if (isNil(v)) return '—'
      const n = Number(v)
      if (!Number.isFinite(n)) return String(v)
      return n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    }

    const pct = (v) => {
      const n = Number(v)
      if (!Number.isFinite(n)) return '—'
      return (n * 100).toFixed(2) + '%'
    }

    const text = (v) => (isNil(v) ? '—' : String(v))

    const signCls = (v) => {
      const n = Number(v)
      if (!Number.isFinite(n) || n === 0) return ''
      return n > 0 ? 'pp-up' : 'pp-down'
    }

    const SEC_TYPE_LABEL = {
      fund: '基金', stock: '股票', etf: 'ETF', money: '货币类', synthetic: '合成资产',
    }
    const secTypeText = (v) => {
      if (isNil(v)) return '—'
      return SEC_TYPE_LABEL[v] ? SEC_TYPE_LABEL[v] : (String(v) + '（未知类型）')
    }
    const QUALITY_TEXT = {
      unverified_zero: '零值未核实（不代表确认为 0）',
      recorded_unverified: '有记录值，来源未核验',
      unknown: '未知',
    }
    const qualityText = (v) => (isNil(v) ? '未知' : (QUALITY_TEXT[v] || (String(v) + '（未知质量）')))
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

    const describeError = (err) => {
      const msg = err && err.message ? err.message : String(err)
      if (msg === 'unauthorized') return '未认证：请确认当前处于已登录的 DSH GUI 会话。'
      if (msg === 'not-json') return '接口返回非 JSON。'
      if (msg === 'ok-false') return '接口返回 ok≠true。'
      return '读取失败：' + msg
    }

    const CSS = [
      '.pp-root{height:100%;min-height:0;display:flex;flex-direction:column}',
      '.pp-root,.pp{--pp-panel:#161b23;--pp-panel2:#1d232d;--pp-line:#2a3240;--pp-fg:#e6edf3;--pp-dim:#8b98a9;--pp-up:#ff5d5d;--pp-down:#2ecc8f;--pp-accent:#4c8dff;--pp-warn:#ffb020;--pp-danger:#ff5d5d;--pp-ok:#2ecc8f;}',
      'box-sizing:border-box;padding:12px;color:var(--pp-fg);width:100%;flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;',
      'font:13px/1.5 -apple-system,"HarmonyOS Sans","Noto Sans CJK SC",system-ui,sans-serif}',
      '@media (prefers-color-scheme:light){.pp-root,.pp{--pp-panel:#ffffff;--pp-panel2:#eef1f5;--pp-line:#dde3ea;--pp-fg:#1f2937;--pp-dim:#6b7280;--pp-up:#e5484d;--pp-down:#12a06b;--pp-accent:#2563eb;--pp-warn:#b45309;--pp-danger:#dc2626;--pp-ok:#12a06b}}',
      '.pp-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin:0 0 10px}',
      '.pp-title{font-size:16px;font-weight:700;margin:0;letter-spacing:.2px}',
      '.pp-sub{font-size:11px;color:var(--pp-dim);margin-top:2px}',
      '.pp-actions{display:flex;align-items:center;gap:8px;flex:0 0 auto}',
      '.pp-dot{width:7px;height:7px;border-radius:50%;background:var(--pp-dim);display:inline-block;margin-right:5px;vertical-align:middle}',
      '.pp-dot.on{background:var(--pp-ok)} .pp-dot.err{background:var(--pp-danger)}',
      '.pp-btn{font:inherit;font-size:12px;padding:5px 12px;border-radius:999px;border:1px solid var(--pp-line);background:var(--pp-panel2);color:var(--pp-fg);cursor:pointer}',
      '.pp-btn:active{background:var(--pp-line)} .pp-btn:disabled{opacity:.5}',
      '.pp-tabs{display:flex;gap:8px;overflow-x:auto;padding:0 0 10px;scrollbar-width:none}',
      '.pp-tabs::-webkit-scrollbar{display:none}',
      '.pp-tab{font:inherit;font-size:12.5px;padding:6px 14px;border-radius:999px;border:1px solid var(--pp-line);background:var(--pp-panel2);color:var(--pp-dim);cursor:pointer;white-space:nowrap;flex:0 0 auto}',
      '.pp-tab.on{background:rgba(76,141,255,.16);border-color:var(--pp-accent);color:var(--pp-accent);font-weight:600}',
      '.pp-content{min-height:40px}',
      '.pp-stack{display:flex;flex-direction:column;gap:10px}',
      '.pp-cards{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}',
      '.pp-card{background:var(--pp-panel);border:1px solid var(--pp-line);border-radius:12px;padding:10px;min-width:0}',
      '.pp-k{font-size:11px;color:var(--pp-dim)}',
      '.pp-v{font-size:15px;font-weight:600;margin-top:4px;font-variant-numeric:tabular-nums;word-break:break-all}',
      '.pp-v.pp-up{color:var(--pp-up)} .pp-v.pp-down{color:var(--pp-down)} .pp-v.pp-warn{color:var(--pp-warn)}',
      '.pp-note-inline{font-size:10.5px;color:var(--pp-dim);margin-top:3px}',
      '.pp-kv{display:grid;grid-template-columns:repeat(2,1fr);gap:6px}',
      '.pp-kvrow{background:var(--pp-panel);border:1px solid var(--pp-line);border-radius:10px;padding:7px 9px;display:flex;justify-content:space-between;gap:8px;min-width:0}',
      '.pp-kvrow .pp-k{flex:0 0 auto} .pp-kvrow .pp-v{font-size:12.5px;margin:0}',
      '.pp-sec{font-size:12.5px;font-weight:600;color:var(--pp-dim);margin:2px 2px 0;display:flex;align-items:center;gap:6px}',
      '.pp-count{font-size:10.5px;font-weight:500;background:var(--pp-panel2);border:1px solid var(--pp-line);border-radius:999px;padding:0 7px;color:var(--pp-dim)}',
      '.pp-list{display:flex;flex-direction:column;gap:7px}',
      '.pp-item{display:flex;align-items:stretch;width:100%;text-align:left;font:inherit;color:inherit;background:var(--pp-panel);border:1px solid var(--pp-line);border-radius:12px;padding:0;cursor:pointer;overflow:hidden}',
      '.pp-item:active{background:var(--pp-panel2)}',
      '.pp-bar{width:3px;flex:0 0 3px;background:var(--pp-dim)}',
      '.pp-bar.ok{background:var(--pp-ok)} .pp-bar.warn{background:var(--pp-warn)} .pp-bar.danger{background:var(--pp-danger)}',
      '.pp-item-body{flex:1 1 auto;min-width:0;padding:9px 11px;display:flex;flex-direction:column;gap:3px}',
      '.pp-item-row{display:flex;justify-content:space-between;gap:8px;align-items:baseline}',
      '.pp-item-name{font-size:13px;font-weight:600;word-break:break-all;min-width:0}',
      '.pp-item-mv{font-size:13px;font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--pp-fg)}',
      '.pp-item-mv.pp-warn{color:var(--pp-warn)} .pp-item-mv.pp-up{color:var(--pp-up)} .pp-item-mv.pp-down{color:var(--pp-down)}',
      '.pp-item-sub{font-size:11.5px;color:var(--pp-dim);word-break:break-all}',
      '.pp-item-sub.pp-up{color:var(--pp-up)} .pp-item-sub.pp-down{color:var(--pp-down)} .pp-item-sub.pp-warn{color:var(--pp-warn)}',
      '.pp-badges{display:flex;flex-wrap:wrap;margin-top:2px}',
      '.pp-badge{display:inline-block;font-size:10.5px;line-height:1.6;padding:0 6px;border-radius:999px;border:1px solid var(--pp-line);color:var(--pp-dim);margin:2px 4px 0 0;opacity:.95}',
      '.pp-badge.ok{color:var(--pp-ok);border-color:var(--pp-ok)}',
      '.pp-badge.warn{color:var(--pp-warn);border-color:var(--pp-warn)}',
      '.pp-badge.danger{color:var(--pp-danger);border-color:var(--pp-danger)}',
      '.pp-quality{display:block;width:100%;text-align:left;font:inherit;color:var(--pp-fg);background:var(--pp-panel2);border:1px dashed var(--pp-warn);border-radius:12px;padding:9px 11px;margin:0;cursor:pointer;font-size:12px;line-height:1.5}',
      '.pp-note{margin:2px 0 0;font-size:11px;line-height:1.5;color:var(--pp-dim)}',
      '.pp-err{color:var(--pp-danger);margin:0;line-height:1.6;font-size:12.5px}',
      '.pp-dlg{position:fixed;left:0;right:0;bottom:0;top:auto;width:100%;max-width:100%;margin:0;border:none;border-radius:16px 16px 0 0;padding:0;background:var(--pp-panel,#161b23);color:var(--pp-fg,#e6edf3);font:inherit;max-height:82vh;box-shadow:0 -10px 40px rgba(0,0,0,.45);z-index:100;isolation:isolate}',
      '.pp-dlg::backdrop{background:rgba(0,0,0,.55)}',
      '.pp-dlg-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px;border-bottom:1px solid var(--pp-line);position:sticky;top:0;background:var(--pp-panel,#161b23);z-index:1}',
      '.pp-dlg-title{font-size:14px;font-weight:600;line-height:1.4;word-break:break-all}',
      '.pp-dlg-body{padding:12px;overflow-y:auto;max-height:66vh;display:flex;flex-direction:column;gap:8px}',
    ].join('\n')

    const ensureStyle = () => {
      if (typeof document === 'undefined') return
      if (document.getElementById(STYLE_ID)) return
      const s = document.createElement('style')
      s.id = STYLE_ID
      s.textContent = CSS
      document.head.appendChild(s)
    }

    const Panel = () => {
      const rootRef = useRef(null)

      useEffect(() => {
        ensureStyle()
        const host = rootRef.current
        if (!host) return undefined

        let cancelled = false
        let controller = null
        let reqSeq = 0
        let currentTab = 'summary'
        const cache = {}

        const el = (tag, cls) => {
          const node = document.createElement(tag)
          if (cls) node.className = cls
          return node
        }

        const badge = (label, tone) => {
          const b = el('span', 'pp-badge' + (tone ? ' ' + tone : ''))
          b.textContent = label
          return b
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
          const k = el('div', 'pp-k'); k.textContent = label
          const v = el('div', 'pp-v' + (valueCls ? ' ' + valueCls : '')); v.textContent = value
          c.append(k, v)
          if (noteText) { const n = el('div', 'pp-note-inline'); n.textContent = noteText; c.append(n) }
          return c
        }

        const sectionTitle = (t, count) => {
          const s = el('div', 'pp-sec')
          s.append(document.createTextNode(t))
          if (count !== undefined) { const c = el('span', 'pp-count'); c.textContent = String(count); s.append(c) }
          return s
        }

        const note = (t) => { const p = el('p', 'pp-note'); p.textContent = t; return p }

        // ---- 外壳 ----
        const section = el('section', 'pp')
        section.setAttribute('aria-label', 'PIRS 投资面板')

        const head = el('div', 'pp-head')
        const titleBox = el('div', 'pp-title-box')
        const heading = el('h2', 'pp-title'); heading.textContent = 'PIRS 投资面板'
        const subline = el('div', 'pp-sub'); subline.textContent = '只读 · 本地 Portfolio_Ledger · 四视图'
        titleBox.append(heading, subline)
        const actions = el('div', 'pp-actions')
        const statusDot = el('span', 'pp-dot')
        const dotWrap = el('span'); dotWrap.append(statusDot)
        const refresh = el('button', 'pp-btn'); refresh.type = 'button'; refresh.textContent = '刷新'
        actions.append(dotWrap, refresh)
        head.append(titleBox, actions)

        const tabBar = el('div', 'pp-tabs')
        const tabButtons = {}
        VIEWS.forEach((v) => {
          const b = el('button', 'pp-tab'); b.type = 'button'; b.textContent = v.label
          b.addEventListener('click', () => select(v.key))
          tabButtons[v.key] = b
          tabBar.appendChild(b)
        })

        const content = el('div', 'pp-content')
        section.append(head, tabBar, content)
        host.appendChild(section)

        // ---- 详情抽屉（原生 dialog，自带 backdrop / Esc / 焦点陷阱） ----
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
          if (typeof dlg.close === 'function') { if (dlg.open) dlg.close() }
          else dlg.removeAttribute('open')
        }
        const fillDetail = (titleText, rows, extra) => {
          dlgTitle.textContent = titleText
          dlgBody.textContent = ''
          const box = el('div', 'pp-kv')
          rows.forEach(([k, v]) => box.appendChild(kvRow(k, v)))
          dlgBody.appendChild(box)
          if (extra) dlgBody.appendChild(extra)
          openDialog()
        }
        dlgClose.addEventListener('click', closeDialog)
        dlg.addEventListener('click', (e) => { if (e.target === dlg) closeDialog() })

        // ---- 状态 ----
        const showStatus = (msg, isError) => {
          content.textContent = ''
          statusDot.className = 'pp-dot' + (isError ? ' err' : ' on')
          const p = el('p', isError ? 'pp-err' : 'pp-note')
          p.textContent = msg
          content.appendChild(p)
        }

        const setActiveTab = (key) => {
          VIEWS.forEach((v) => {
            const b = tabButtons[v.key]
            if (!b) return
            b.className = 'pp-tab' + (v.key === key ? ' on' : '')
          })
        }

        // ---- 紧凑列表行 ----
        const listRow = (title, sub, badges, onClick) => {
          const btn = el('button', 'pp-item')
          btn.type = 'button'
          const barCls = badges && badges.some((x) => x.tone === 'danger') ? 'danger'
            : badges && badges.some((x) => x.tone === 'warn') ? 'warn' : 'ok'
          btn.appendChild(el('span', 'pp-bar ' + barCls))
          const body = el('div', 'pp-item-body')
          const row1 = el('div', 'pp-item-row')
          const n = el('span', 'pp-item-name'); n.textContent = title || '—'
          const c = el('span', 'pp-item-mv'); c.textContent = sub || ''
          row1.append(n, c)
          body.appendChild(row1)
          if (badges && badges.length) {
            const b = el('div', 'pp-badges')
            badges.forEach((x) => b.appendChild(badge(x.label, x.tone)))
            body.appendChild(b)
          }
          btn.appendChild(body)
          btn.addEventListener('click', onClick)
          return btn
        }

        // ---- 各视图渲染（按真实 JSON 字段） ----
        const renderSummary = (data) => {
          content.textContent = ''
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
          wrap.appendChild(kvbox)
          wrap.appendChild(note('只读摘要，不包含交易操作；数据来自本地 Portfolio_Ledger。'))
          content.appendChild(wrap)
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
            const ul = el('div', 'pp-note')
            items.forEach((t) => {
              const li = el('div'); li.textContent = '· ' + t
              ul.appendChild(li)
            })
            extra.appendChild(ul)
          }
          fillDetail(r.code + '  ' + (r.name || ''), rows, extra)
        }

        const renderPositions = (data) => {
          content.textContent = ''
          const wrap = el('div', 'pp-stack')
          const rows = Array.isArray(data.rows) ? data.rows : []
          wrap.appendChild(sectionTitle('持仓', data.count !== undefined ? data.count : rows.length))
          wrap.appendChild(note('点击任一持仓查看详情；市值/盈亏仅对「确认份额×有效净值」计算，缺失一律 null。'))
          const list = el('div', 'pp-list')
          rows.forEach((r) => {
            const ok = r.market_value !== null
            const badges = []
            badges.push({ label: '类型:' + secTypeText(r.security_type),
              tone: r.security_type === 'synthetic' ? 'danger' : undefined })
            badges.push({ label: r.cost_quality || 'unknown' })
            if (r.identity_status && r.identity_status !== 'partial') {
              badges.push({ label: r.identity_status, tone: r.identity_status === 'collision' ? 'danger' : 'ok' })
            }
            badges.push(ok ? { label: '已估值', tone: 'ok' } : { label: '未估值', tone: 'warn' })
            const item = listRow(r.code + '  ' + (r.name || ''), ok ? money(r.market_value) : '未估值', badges,
              () => positionDetail(r))
            if (!ok) item.querySelector('.pp-item-mv').classList.add('pp-warn')
            list.appendChild(item)
          })
          wrap.appendChild(list)
          wrap.appendChild(note('estimated 的成本 0 是占位、不是真实成本；synthetic 不是真实份额；collision 冻结。'))
          content.appendChild(wrap)
        }

        const renderPnl = (data) => {
          content.textContent = ''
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
              if (kind === 'confirmed') {
                badges.push({ label: '正式成本', tone: 'ok' })
                right = money(it.unrealized)
                rightCls = signCls(it.unrealized)
              } else if (kind === 'derived') {
                badges.push({ label: 'derived', tone: 'warn' })
                right = money(it.ref_pnl) + ' 参考'
                rightCls = signCls(it.ref_pnl)
              } else if (kind === 'estimated') {
                badges.push({ label: 'estimated', tone: 'warn' })
                right = money(it.pending_amount)
              } else if (kind === 'pending') {
                badges.push({ label: '待确认', tone: 'warn' })
                right = money(it.amount)
              } else {
                badges.push({ label: '未估值', tone: 'warn' })
                right = '未估值'
              }
              if (kind === 'confirmed' || kind === 'derived' || kind === 'estimated') {
                const qq = it.realized_pnl_quality
                if (qq) badges.push({ label: '已实现:' + (qq === 'unverified_zero' ? '零未核实' : qq), tone: 'warn' })
              }
              const item = listRow((it.code ? it.code + '  ' : '') + (it.name || ''), right, badges,
                () => openPnlItem(kind, it, q))
              if (rightCls) item.querySelector('.pp-item-mv').classList.add(rightCls)
              l.appendChild(item)
            })
            wrap.appendChild(l)
          }

          group('已确认浮动盈亏', sec.confirmed_scope, 'confirmed')
          group('参考成本盈亏', sec.derived_scope, 'derived')
          group('估算成本盈亏', sec.estimated_positions, 'estimated')
          group('待确认持仓', sec.pending_transactions, 'pending')
          group('未估值持仓', sec.unvalued_items, 'unvalued')
          wrap.appendChild(note('已实现收益仅展示原始值与质量标记，未完成来源核验；'
            + 'derived 的 ref_pnl 只是参考口径，不是已实现收益。'))
          content.appendChild(wrap)
        }

        const openPnlItem = (kind, it, q) => {
          const rows = [['代码', text(it.code)], ['名称', text(it.name)]]
          if (kind === 'confirmed') {
            rows.push(['成本', money(it.cost)])
            rows.push(['成本口径', text(it.note)])
            rows.push(['市值', money(it.market_value)])
            rows.push(['浮动盈亏', money(it.unrealized)])
          } else if (kind === 'derived') {
            rows.push(['报告成本', money(it.reported_cost)])
            rows.push(['成本口径', text(it.note)])
            rows.push(['市值', money(it.market_value)])
            rows.push(['参考盈亏', money(it.ref_pnl) + '（参考口径，非已实现）'])
          } else if (kind === 'estimated') {
            rows.push(['报告成本', money(it.reported_cost)])
            rows.push(['估算份额', text(it.estimated_shares)])
            rows.push(['在途金额', money(it.pending_amount)])
            rows.push(['说明', text(it.note)])
          } else if (kind === 'pending') {
            rows.push(['方向', text(it.txn_kind)])
            rows.push(['金额', money(it.amount)])
            rows.push(['说明', text(it.note)])
            rows.push(['费用(原始)', text(it.fee_raw)])
            rows.push(['费用质量', qualityText(it.fee_quality)])
            rows.push(['费用锁定', lockText(it.fee_locked)])
          } else {
            rows.push(['原因', text(it.reason)])
          }
          if (kind === 'confirmed' || kind === 'derived' || kind === 'estimated') {
            rows.push(['已实现(原始)', text(it.realized_pnl_raw)])
            rows.push(['已实现质量', qualityText(it.realized_pnl_quality)])
          }
          const qinfo = q && typeof q === 'object' ? q : {}
          const td = qinfo.trade_date || {}
          rows.push(['日期缺失', text(td.null_count) + ' 条（XIRR/TWR 不可准确计算）'])
          fillDetail((it.code ? it.code + '  ' : '') + (it.name || ''), rows, null)
        }

        const openQuality = (q) => {
          const g = q && typeof q === 'object' ? q : {}
          const rp = g.realized_pnl || {}
          const fee = g.fee || {}
          const td = g.trade_date || {}
          const rows = [
            ['已实现收益 总数', text(rp.total)],
            ['已实现收益 零值', text(rp.zero)],
            ['已实现收益 非零', text(rp.nonzero)],
            ['已实现收益 缺失', text(rp.missing)],
            ['已实现收益 质量', qualityText(rp.quality)],
            ['费用 总数', text(fee.total)],
            ['费用 零值', text(fee.zero)],
            ['费用 非零', text(fee.nonzero)],
            ['费用 缺失', text(fee.missing)],
            ['费用 质量', qualityText(fee.quality)],
            ['费用 未锁定', text(fee.unlocked)],
            ['费用 已锁定', text(fee.locked)],
            ['日期缺失', text(td.null_count) + ' 条交易流水'],
          ]
          fillDetail('数据质量详情', rows, note('交易流水日期缺失时 XIRR/TWR 暂不可计算；零值未核实不代表已确认为 0。'))
        }

        const renderCash = (data) => {
          content.textContent = ''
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
          if (!rows.length) {
            wrap.appendChild(note('（无现金记录）'))
          } else {
            const list = el('div', 'pp-stack')
            rows.forEach((r) => {
              const c = el('div', 'pp-card')
              const t = el('div', 'pp-k'); t.textContent = '现金账户'
              c.appendChild(t)
              const kv = el('div', 'pp-kv')
              kv.appendChild(kvRow('币种', text(r.currency)))
              kv.appendChild(kvRow('金额', money(r.amount)))
              kv.appendChild(kvRow('更新时间', text(r.updated_at)))
              kv.appendChild(kvRow('备注', text(r.note)))
              c.appendChild(kv)
              list.appendChild(c)
            })
            wrap.appendChild(list)
          }

          const hd = data.history_diff
          if (hd && typeof hd === 'object') {
            const kv = el('div', 'pp-kv')
            kv.appendChild(kvRow('历史差额', text(hd.status)))
            kv.appendChild(kvRow('快照变体', text(hd.positions_json_variant)))
            kv.appendChild(kvRow('当前差额', text(hd.diff_vs_current)))
            wrap.appendChild(kv)
          }
          wrap.appendChild(note('币种 UNKNOWN 未经用户确认前不折算为 CNY；账本币种不做任何修改。'))
          content.appendChild(wrap)
        }

        const render = (key) => {
          const d = cache[key]
          if (!d) return
          if (key === 'summary') renderSummary(d)
          else if (key === 'positions') renderPositions(d)
          else if (key === 'pnl') renderPnl(d)
          else renderCash(d)
        }

        // ---- 请求：串行、单飞、可取消、40s 超时 ----
        const load = (key, force) => {
          if (cancelled) return
          const view = VIEWS.find((v) => v.key === key)
          if (!view) return
          if (!force && cache[key]) { render(key); return }
          if (controller) { try { controller.abort() } catch (e) { /* ignore */ } }
          const ac = new AbortController()
          controller = ac
          const my = ++reqSeq
          const timer = setTimeout(() => { try { ac.abort() } catch (e) { /* ignore */ } }, FETCH_TIMEOUT_MS)

          refresh.disabled = true
          showStatus('正在读取…', false)

          fetch(view.url, {
            method: 'GET',
            credentials: 'same-origin',
            headers: { Accept: 'application/json' },
            signal: ac.signal,
          })
            .then(async (res) => {
              if (res.status === 401 || res.status === 403) throw new Error('unauthorized')
              if (!res.ok) {
                let detail = ''
                try { const b = await res.json(); if (b && b.error) detail = ' · ' + b.error + (b.detail ? ' · ' + b.detail : '') } catch (e) { /* ignore */ }
                throw new Error('HTTP ' + res.status + detail)
              }
              return res.text()
            })
            .then((body) => {
              let d
              try { d = JSON.parse(body) } catch (e) { throw new Error('not-json') }
              if (!d || d.ok !== true) throw new Error('ok-false')
              return d
            })
            .then((d) => {
              if (cancelled || my !== reqSeq) return
              cache[key] = d
              if (currentTab === key) render(key)
            })
            .catch((err) => {
              if (cancelled || my !== reqSeq) return
              if (err && err.name === 'AbortError') { showStatus('请求超时或已取消，请点「刷新」重试。', true); return }
              showStatus(describeError(err), true)
            })
            .finally(() => {
              clearTimeout(timer)
              if (cancelled || my !== reqSeq) return
              refresh.disabled = false
            })
        }

        const select = (key) => {
          if (cancelled) return
          if (currentTab !== key) {
            if (controller) { try { controller.abort() } catch (e) { /* ignore */ } controller = null }
            reqSeq += 1
            refresh.disabled = false
            closeDialog()
          }
          currentTab = key
          setActiveTab(key)
          if (cache[key]) render(key)
          else load(key, false)
        }

        const onRefresh = () => load(currentTab, true)
        refresh.addEventListener('click', onRefresh)

        setActiveTab('summary')
        load('summary', true)

        return () => {
          cancelled = true
          refresh.removeEventListener('click', onRefresh)
          if (controller) { try { controller.abort() } catch (e) { /* ignore */ } }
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
