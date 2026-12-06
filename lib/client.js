// S16-C2-C5-B4：PIRS 只读面板——列表优先 + 点击详情卡片（原生 <dialog>）。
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
      return n.toLocaleString('zh-CN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    }

    const pct = (v) => {
      const n = Number(v)
      if (!Number.isFinite(n)) return '—'
      return (n * 100).toFixed(2) + '%'
    }

    const text = (v) => (isNil(v) ? '—' : String(v))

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

    const Panel = () => {
      const rootRef = useRef(null)

      useEffect(() => {
        const host = rootRef.current
        if (!host) return undefined

        let cancelled = false
        let controller = null
        let reqSeq = 0
        let currentTab = 'summary'
        const cache = {}

        const el = (tag, css) => {
          const node = document.createElement(tag)
          if (css) node.style.cssText = css
          return node
        }

        const badge = (label, tone) => {
          const color = tone === 'warn' ? '#e0a800'
            : tone === 'danger' ? '#d9534f'
              : tone === 'ok' ? '#3c9d5d'
                : 'rgba(127,127,127,.6)'
          const b = el('span', 'display:inline-block;font-size:11px;line-height:1.5;padding:0 6px;'
            + 'border-radius:999px;border:1px solid ' + color + ';margin:0 4px 4px 0;opacity:.95')
          b.textContent = label
          return b
        }

        const grid = () => el('dl', 'margin:0;display:grid;grid-template-columns:auto 1fr;'
          + 'gap:5px 10px;line-height:1.5;font-size:13px')

        const kv = (dl, label, value) => {
          const dt = el('dt', 'opacity:.7;white-space:nowrap;grid-column:1')
          dt.textContent = label
          const dd = el('dd', 'margin:0;font-variant-numeric:tabular-nums;word-break:break-all;grid-column:2')
          dd.textContent = value
          dl.append(dt, dd)
        }

        const note = (t) => {
          const p = el('p', 'margin:10px 0 0;font-size:12px;line-height:1.5;opacity:.65')
          p.textContent = t
          return p
        }

        const card = () => el('div', 'border:1px solid var(--border,rgba(127,127,127,.28));'
          + 'border-radius:8px;padding:8px 10px;margin:0 0 8px')

        // ---- 外壳 ----
        const section = el('section', 'box-sizing:border-box;padding:14px;color:var(--fg,inherit);font:inherit;width:100%;'
          + 'flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch')
        section.setAttribute('aria-label', 'PIRS 投资面板')

        const head = el('div', 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 8px')
        const heading = el('h2', 'margin:0;font-size:16px;font-weight:600')
        heading.textContent = 'PIRS 投资面板'
        const refresh = el('button', 'font:inherit;font-size:12px;padding:3px 10px;border-radius:6px;'
          + 'border:1px solid var(--border,rgba(127,127,127,.4));background:transparent;color:inherit;cursor:pointer')
        refresh.type = 'button'
        refresh.textContent = '刷新'
        head.append(heading, refresh)

        const tabBar = el('div', 'display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px')
        const tabButtons = {}
        VIEWS.forEach((v) => {
          const b = el('button', 'font:inherit;font-size:12px;padding:3px 10px;border-radius:6px;'
            + 'border:1px solid var(--border,rgba(127,127,127,.4));background:transparent;color:inherit;'
            + 'cursor:pointer;opacity:.7')
          b.type = 'button'
          b.textContent = v.label
          b.addEventListener('click', () => select(v.key))
          tabButtons[v.key] = b
          tabBar.appendChild(b)
        })

        const content = el('div', 'min-height:40px')
        section.append(head, tabBar, content)
        host.appendChild(section)

        // ---- 详情卡片（原生 dialog，自带 backdrop / Esc / 焦点陷阱） ----
        const dlg = el('dialog', 'position:fixed;left:0;right:0;bottom:0;top:auto;width:100%;max-width:100%;'
          + 'margin:0;border:none;border-radius:12px 12px 0 0;padding:0;background:var(--bg,#1b1b1b);'
          + 'color:var(--fg,inherit);font:inherit;max-height:82vh;box-shadow:0 -6px 24px rgba(0,0,0,.45)')
        dlg.setAttribute('aria-label', '详情')
        const dlgHead = el('div', 'display:flex;align-items:center;justify-content:space-between;gap:8px;'
          + 'padding:10px 12px;border-bottom:1px solid var(--border,rgba(127,127,127,.28))')
        const dlgTitle = el('div', 'font-size:14px;font-weight:600;line-height:1.4;word-break:break-all')
        const dlgClose = el('button', 'font:inherit;font-size:12px;padding:3px 10px;border-radius:6px;'
          + 'border:1px solid var(--border,rgba(127,127,127,.4));background:transparent;color:inherit;cursor:pointer')
        dlgClose.type = 'button'
        dlgClose.textContent = '关闭'
        dlgHead.append(dlgTitle, dlgClose)
        const dlgBody = el('div', 'padding:12px;overflow-y:auto;max-height:66vh;-webkit-overflow-scrolling:touch')
        dlg.append(dlgHead, dlgBody)
        host.appendChild(dlg)

        const openDialog = () => {
          if (typeof dlg.showModal === 'function') {
            if (!dlg.open) dlg.showModal()
          } else {
            dlg.setAttribute('open', '')
          }
        }
        const closeDialog = () => {
          if (typeof dlg.close === 'function') {
            if (dlg.open) dlg.close()
          } else {
            dlg.removeAttribute('open')
          }
        }
        const fillDetail = (titleText, rows, extra) => {
          dlgTitle.textContent = titleText
          dlgBody.textContent = ''
          const dl = grid()
          rows.forEach(([k, v]) => kv(dl, k, v))
          dlgBody.appendChild(dl)
          if (extra) dlgBody.appendChild(extra)
          openDialog()
        }
        dlgClose.addEventListener('click', closeDialog)
        dlg.addEventListener('click', (e) => {
          if (e.target === dlg) closeDialog()
        })

        // ---- 状态 ----
        const showStatus = (msg, isError) => {
          content.textContent = ''
          const p = el('p', 'margin:0;line-height:1.6;opacity:.8')
          p.textContent = msg
          if (isError) p.style.color = 'var(--danger,#d9534f)'
          content.appendChild(p)
        }

        const setActiveTab = (key) => {
          VIEWS.forEach((v) => {
            const b = tabButtons[v.key]
            const on = v.key === key
            b.style.opacity = on ? '1' : '.7'
            b.style.fontWeight = on ? '600' : '400'
            b.style.borderColor = on ? 'var(--accent,#4a9eff)' : 'var(--border,rgba(127,127,127,.4))'
          })
        }

        // ---- 紧凑列表行 ----
        const listRow = (title, sub, badges, onClick) => {
          const btn = el('button', 'display:block;width:100%;text-align:left;font:inherit;color:inherit;'
            + 'background:transparent;cursor:pointer;border:1px solid var(--border,rgba(127,127,127,.28));'
            + 'border-radius:8px;padding:8px 10px;margin:0 0 6px')
          btn.type = 'button'
          const t = el('div', 'display:flex;justify-content:space-between;gap:8px;align-items:baseline')
          const n = el('span', 'font-size:13px;font-weight:600;line-height:1.4;word-break:break-all')
          n.textContent = title || '—'
          const c = el('span', 'font-size:11px;opacity:.6;white-space:nowrap')
          c.textContent = sub || ''
          t.append(n, c)
          btn.appendChild(t)
          if (badges && badges.length) {
            const b = el('div', 'margin:4px 0 0')
            badges.forEach((x) => b.appendChild(x))
            btn.appendChild(b)
          }
          btn.addEventListener('click', onClick)
          return btn
        }

        // ---- 各视图渲染（按真实 JSON 字段） ----
        const renderSummary = (data) => {
          content.textContent = ''
          const dl = grid()
          kv(dl, '总报告成本', money(data.total_reported_cost))
          kv(dl, '现金', cashText(data.cash))
          kv(dl, '已估值市值', money(data.valued_amount))
          kv(dl, '未估值金额', money(data.unvalued_amount))
          kv(dl, '净值覆盖', pct(data.nav_coverage))
          kv(dl, '数据更新时间', text(data.data_updated_at))
          const c = data.completeness && typeof data.completeness === 'object' ? data.completeness : {}
          const parts = []
          if (c.positions !== undefined) parts.push('持仓 ' + c.positions)
          if (c.pending_positions !== undefined) parts.push('在途 ' + c.pending_positions)
          if (c.trade_date_unknown_txns !== undefined) parts.push('日期未知流水 ' + c.trade_date_unknown_txns)
          kv(dl, '完整性', parts.length ? parts.join(' / ') : '—')
          content.appendChild(dl)
          content.appendChild(note('只读摘要，不包含交易操作；数据来自本地 Portfolio_Ledger。'))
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
            extra = el('div', 'margin:10px 0 0')
            const h = el('div', 'font-size:12px;font-weight:600;margin:0 0 4px;opacity:.85')
            h.textContent = '告警'
            extra.appendChild(h)
            const ul = el('ul', 'margin:0;padding-left:16px;font-size:12px;line-height:1.6;opacity:.8')
            items.forEach((t) => {
              const li = el('li')
              li.textContent = t
              ul.appendChild(li)
            })
            extra.appendChild(ul)
          }
          fillDetail(r.code + '  ' + (r.name || ''), rows, extra)
        }

        const renderPositions = (data) => {
          content.textContent = ''
          const rows = Array.isArray(data.rows) ? data.rows : []
          const top = el('p', 'margin:0 0 8px;font-size:12px;line-height:1.5;opacity:.75')
          top.textContent = '共 ' + (data.count !== undefined ? data.count : rows.length)
            + ' 条持仓；点击任一持仓查看详情。市值/盈亏仅对「确认份额 × 有效净值」计算，缺失一律 null。'
          content.appendChild(top)

          rows.forEach((r) => {
            const badges = []
            badges.push(badge('类型:' + secTypeText(r.security_type),
              r.security_type === 'synthetic' ? 'danger' : undefined))
            badges.push(badge(r.cost_quality || 'unknown'))
            if (r.identity_status && r.identity_status !== 'partial') {
              badges.push(badge(r.identity_status, r.identity_status === 'collision' ? 'danger' : 'ok'))
            }
            badges.push(r.market_value === null ? badge('未估值', 'warn') : badge('已估值', 'ok'))
            content.appendChild(listRow(r.code + '  ' + (r.name || ''), r.code, badges,
              () => positionDetail(r)))
          })
          content.appendChild(note('estimated 的成本 0 是占位、不是真实成本；synthetic 不是真实份额；collision 冻结。'))
        }

        const renderPnl = (data) => {
          content.textContent = ''
          const sec = data.sections && typeof data.sections === 'object' ? data.sections : {}
          const q = data.quality && typeof data.quality === 'object' ? data.quality : {}

          // 顶部质量条：点击看完整质量
          const qbar = el('button', 'display:block;width:100%;text-align:left;font:inherit;color:inherit;'
            + 'background:transparent;cursor:pointer;border:1px dashed var(--border,rgba(127,127,127,.4));'
            + 'border-radius:8px;padding:8px 10px;margin:0 0 10px;font-size:12px;line-height:1.5')
          qbar.type = 'button'
          const rp0 = q.realized_pnl || {}
          const fee0 = q.fee || {}
          const td0 = q.trade_date || {}
          qbar.textContent = '数据质量：已实现 ' + text(rp0.zero) + '/' + text(rp0.total) + ' 零未核实'
            + ' · 费用 ' + text(fee0.zero) + '/' + text(fee0.total) + ' 零未核实'
            + ' · 日期缺失 ' + text(td0.null_count) + '（点击查看）'
          qbar.addEventListener('click', () => openQuality(q))
          content.appendChild(qbar)

          const group = (title, list, kind) => {
            const h = el('h3', 'margin:12px 0 6px;font-size:13px;font-weight:600')
            h.textContent = title + '（' + (Array.isArray(list) ? list.length : 0) + '）'
            content.appendChild(h)
            const arr = Array.isArray(list) ? list : []
            if (!arr.length) {
              const p = el('p', 'margin:0;font-size:12px;opacity:.6')
              p.textContent = '（空）'
              content.appendChild(p)
              return
            }
            arr.forEach((it) => {
              const badges = []
              if (kind === 'confirmed') badges.push(badge('正式成本', 'ok'))
              else if (kind === 'derived') badges.push(badge('derived', 'warn'))
              else if (kind === 'estimated') badges.push(badge('estimated', 'warn'))
              else if (kind === 'pending') badges.push(badge('待确认', 'warn'))
              else badges.push(badge('未估值', 'warn'))
              if (kind === 'confirmed' || kind === 'derived' || kind === 'estimated') {
                const qq = it.realized_pnl_quality
                if (qq) badges.push(badge('已实现:' + (qq === 'unverified_zero' ? '零未核实' : qq)))
              }
              content.appendChild(listRow((it.code ? it.code + '  ' : '') + (it.name || ''),
                it.code || '', badges, () => openPnlItem(kind, it, q)))
            })
          }

          group('已确认浮动盈亏', sec.confirmed_scope, 'confirmed')
          group('参考成本盈亏', sec.derived_scope, 'derived')
          group('估算成本盈亏', sec.estimated_positions, 'estimated')
          group('待确认持仓', sec.pending_transactions, 'pending')
          group('未估值持仓', sec.unvalued_items, 'unvalued')

          content.appendChild(note('已实现收益仅展示原始值与质量标记，未完成来源核验；'
            + 'derived 的 ref_pnl 只是参考口径，不是已实现收益。'))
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
          fillDetail('数据质量详情', rows, note('交易流水日期缺失时 XIRR/TWR 暂不可计算；'
            + '零值未核实不代表已确认为 0。'))
        }

        const renderCash = (data) => {
          content.textContent = ''
          const dl = grid()
          kv(dl, '现金总额', money(data.total_amount))
          kv(dl, '币种状态', text(data.currency_status))
          kv(dl, '迁移状态', text(data.migration_status))
          content.appendChild(dl)

          const rows = Array.isArray(data.rows) ? data.rows : []
          if (!rows.length) {
            const p = el('p', 'margin:8px 0 0;font-size:12px;opacity:.6')
            p.textContent = '（无现金记录）'
            content.appendChild(p)
          }
          rows.forEach((r) => {
            const c = card()
            const title = el('div', 'font-size:13px;font-weight:600;line-height:1.5;margin:0 0 4px')
            title.textContent = '现金账户'
            c.appendChild(title)
            const d = grid()
            kv(d, '币种', text(r.currency))
            kv(d, '金额', money(r.amount))
            kv(d, '更新时间', text(r.updated_at))
            kv(d, '备注', text(r.note))
            c.appendChild(d)
            content.appendChild(c)
          })

          const hd = data.history_diff
          if (hd && typeof hd === 'object') {
            const h = el('p', 'margin:8px 0 0;font-size:12px;line-height:1.5;opacity:.75')
            h.textContent = '历史差额：' + text(hd.status)
              + '｜positions_json_variant=' + text(hd.positions_json_variant)
              + '｜diff=' + text(hd.diff_vs_current)
            content.appendChild(h)
          }
          content.appendChild(note('币种 UNKNOWN 未经用户确认前不折算为 CNY；账本币种不做任何修改。'))
        }

        const render = (key) => {
          const d = cache[key]
          if (!d) return
          if (key === 'summary') renderSummary(d)
          else if (key === 'positions') renderPositions(d)
          else if (key === 'pnl') renderPnl(d)
          else renderCash(d)
        }

        // ---- 请求：串行、单飞、可取消、15s 超时 ----
        const load = (key, force) => {
          if (cancelled) return
          const view = VIEWS.find((v) => v.key === key)
          if (!view) return
          if (!force && cache[key]) {
            render(key)
            return
          }
          if (controller) {
            try { controller.abort() } catch (e) { /* ignore */ }
          }
          const ac = new AbortController()
          controller = ac
          const my = ++reqSeq
          const timer = setTimeout(() => {
            try { ac.abort() } catch (e) { /* ignore */ }
          }, FETCH_TIMEOUT_MS)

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
              try {
                d = JSON.parse(body)
              } catch (e) {
                throw new Error('not-json')
              }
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
              if (err && err.name === 'AbortError') {
                showStatus('请求超时或已取消，请点「刷新」重试。', true)
                return
              }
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
            // 切换入口：取消未完成请求，并让其回调失效
            if (controller) {
              try { controller.abort() } catch (e) { /* ignore */ }
              controller = null
            }
            reqSeq += 1
            // 被取消的旧请求其 finally 已因 reqSeq 失配而跳过，这里补回按钮状态，
            // 否则切到「已缓存」入口时不会再触发 load，刷新会永久 disabled。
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
          if (controller) {
            try { controller.abort() } catch (e) { /* ignore */ }
          }
          closeDialog()
          section.remove()
          dlg.remove()
        }
      }, [])

      return React.createElement('div', {
        ref: rootRef,
        style: { height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column' },
      })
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
