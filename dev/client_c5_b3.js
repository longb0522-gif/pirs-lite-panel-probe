// S16-C2-C4-C1：PIRS 只读面板——四个入口：资产总览 / 持仓明细 / 盈亏分析 / 现金明细。
// 只读：仅 GET 四个固定接口，same-origin，不保存或传递 token；无写操作、无新增依赖。
window.__ModuleLoader__.load({
  id: 'pirs-panel-backend',
  factory(require) {
    const React = require('react')
    const { useEffect, useRef } = React

    const TAB_ID = 'pirs-panel'
    const TAB_KIND = 'pirs-panel'
    const SLOT_NAME = 'sidebar.right.pane.tab'
    const FETCH_TIMEOUT_MS = 15000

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

        const renderPositions = (data) => {
          content.textContent = ''
          const rows = Array.isArray(data.rows) ? data.rows : []
          const top = el('p', 'margin:0 0 8px;font-size:12px;line-height:1.5;opacity:.75')
          top.textContent = '共 ' + (data.count !== undefined ? data.count : rows.length)
            + ' 条持仓；市值/盈亏仅对「确认份额 × 有效净值」计算，缺失一律 null。'
          content.appendChild(top)

          rows.forEach((r) => {
            const c = card()
            const title = el('div', 'font-size:13px;font-weight:600;line-height:1.5;margin:0 0 4px')
            title.textContent = r.code + '  ' + (r.name || '')
            c.appendChild(title)

            const badges = el('div', 'margin:0 0 4px')
            badges.appendChild(badge(r.cost_quality || 'unknown'))
            badges.appendChild(badge('类型:' + secTypeText(r.security_type),
              r.security_type === 'synthetic' ? 'danger' : undefined))
            if (r.identity_status) {
              badges.appendChild(badge(r.identity_status,
                r.identity_status === 'collision' ? 'danger'
                  : r.identity_status === 'exact_match' ? 'ok' : 'warn'))
            }
            badges.appendChild(r.market_value === null ? badge('未估值', 'warn') : badge('已估值', 'ok'))
            if (r.pending_confirm_flag) badges.appendChild(badge('在途'))
            if (r.synthetic_flag) badges.appendChild(badge('合成', 'danger'))
            c.appendChild(badges)

            const dl = grid()
            kv(dl, '确认份额', text(r.confirmed_shares))
            kv(dl, '估算份额', text(r.estimated_shares))
            kv(dl, '报告份额', text(r.reported_shares))
            kv(dl, '证券类型', secTypeText(r.security_type))
            kv(dl, '身份ID', text(r.identity_id))
            kv(dl, '身份状态', text(r.identity_status))
            kv(dl, '成本(正式)', money(r.cost_amount))
            kv(dl, '成本(报告)', money(r.reported_cost_amount))
            kv(dl, '市值', money(r.market_value))
            kv(dl, '盈亏', money(r.pnl) + (r.pnl_basis ? '（' + r.pnl_basis + '）' : ''))
            kv(dl, '在途金额', money(r.pending_amount))
            kv(dl, '最新净值', text(r.latest_nav))
            kv(dl, '净值日期', text(r.nav_date))
            kv(dl, '净值状态', text(r.nav_data_status))
            kv(dl, '净值来源', text(r.nav_source))
            c.appendChild(dl)

            const items = Array.isArray(r.pending_items) ? r.pending_items : []
            if (items.length) {
              const ul = el('ul', 'margin:6px 0 0;padding-left:16px;font-size:12px;line-height:1.5;opacity:.75')
              items.forEach((t) => {
                const li = el('li')
                li.textContent = t
                ul.appendChild(li)
              })
              c.appendChild(ul)
            }
            content.appendChild(c)
          })
          content.appendChild(note('estimated 的成本 0 是占位、不是真实成本；synthetic 不是真实份额；collision 冻结。'))
        }

        const miniRow = (item, fields) => {
          const c = card()
          const title = el('div', 'font-size:13px;font-weight:600;line-height:1.5;margin:0 0 4px')
          title.textContent = (item.code ? item.code + '  ' : '') + (item.name || '')
          c.appendChild(title)
          const dl = grid()
          fields.forEach((f) => {
            const value = typeof f.v === 'function' ? f.v(item) : money(item[f.k])
            kv(dl, f.label, value)
          })
          c.appendChild(dl)
          return c
        }

        const renderPnl = (data) => {
          content.textContent = ''
          const sec = data.sections && typeof data.sections === 'object' ? data.sections : {}

          const heading3 = (t) => {
            const h = el('h3', 'margin:12px 0 6px;font-size:13px;font-weight:600')
            h.textContent = t
            content.appendChild(h)
          }
          const empty = () => {
            const p = el('p', 'margin:0;font-size:12px;opacity:.6')
            p.textContent = '（空）'
            content.appendChild(p)
          }

          heading3('正式浮动盈亏（confirmed，' + (Array.isArray(sec.confirmed_scope) ? sec.confirmed_scope.length : 0) + '）')
          const confirmed = Array.isArray(sec.confirmed_scope) ? sec.confirmed_scope : []
          if (!confirmed.length) empty()
          confirmed.forEach((it) => content.appendChild(miniRow(it, [
            { k: 'cost', label: '成本' },
            { k: 'market_value', label: '市值' },
            { k: 'unrealized', label: '浮动盈亏' },
            { k: 'note', label: '口径', v: (x) => text(x.note) },
            { k: 'realized_pnl_raw', label: '已实现(原始)', v: (x) => text(x.realized_pnl_raw) },
            { k: 'realized_pnl_quality', label: '已实现质量', v: (x) => qualityText(x.realized_pnl_quality) },
          ])))

          heading3('参考盈亏（derived，' + (Array.isArray(sec.derived_scope) ? sec.derived_scope.length : 0) + '）')
          const derived = Array.isArray(sec.derived_scope) ? sec.derived_scope : []
          if (!derived.length) empty()
          derived.forEach((it) => content.appendChild(miniRow(it, [
            { k: 'reported_cost', label: '报告成本' },
            { k: 'market_value', label: '市值' },
            { k: 'ref_pnl', label: '参考盈亏' },
            { k: 'note', label: '口径', v: (x) => text(x.note) },
            { k: 'realized_pnl_raw', label: '已实现(原始)', v: (x) => text(x.realized_pnl_raw) },
            { k: 'realized_pnl_quality', label: '已实现质量', v: (x) => qualityText(x.realized_pnl_quality) },
          ])))

          heading3('估算/在途（estimated，不参与正式盈亏，' + (Array.isArray(sec.estimated_positions) ? sec.estimated_positions.length : 0) + '）')
          const est = Array.isArray(sec.estimated_positions) ? sec.estimated_positions : []
          if (!est.length) empty()
          est.forEach((it) => content.appendChild(miniRow(it, [
            { k: 'reported_cost', label: '报告成本' },
            { k: 'estimated_shares', label: '估算份额' },
            { k: 'pending_amount', label: '在途金额' },
            { k: 'note', label: '说明', v: (x) => text(x.note) },
            { k: 'realized_pnl_raw', label: '已实现(原始)', v: (x) => text(x.realized_pnl_raw) },
            { k: 'realized_pnl_quality', label: '已实现质量', v: (x) => qualityText(x.realized_pnl_quality) },
          ])))

          heading3('待确认交易（' + (Array.isArray(sec.pending_transactions) ? sec.pending_transactions.length : 0) + '）')
          const pend = Array.isArray(sec.pending_transactions) ? sec.pending_transactions : []
          if (!pend.length) empty()
          pend.forEach((it) => content.appendChild(miniRow(it, [
            { k: 'txn_kind', label: '方向', v: (x) => text(x.txn_kind) },
            { k: 'amount', label: '金额' },
            { k: 'note', label: '说明', v: (x) => text(x.note) },
            { k: 'fee_raw', label: '费用(原始)', v: (x) => text(x.fee_raw) },
            { k: 'fee_quality', label: '费用质量', v: (x) => qualityText(x.fee_quality) },
            { k: 'fee_locked', label: '费用锁定', v: (x) => lockText(x.fee_locked) },
          ])))

          heading3('未估值项目（' + (Array.isArray(sec.unvalued_items) ? sec.unvalued_items.length : 0) + '）')
          const unv = Array.isArray(sec.unvalued_items) ? sec.unvalued_items : []
          if (!unv.length) empty()
          unv.forEach((it) => content.appendChild(miniRow(it, [
            { k: 'reason', label: '原因', v: (x) => text(x.reason) },
          ])))

          const q = data.quality && typeof data.quality === 'object' ? data.quality : {}
          const rp = q.realized_pnl && typeof q.realized_pnl === 'object' ? q.realized_pnl : {}
          const fee = q.fee && typeof q.fee === 'object' ? q.fee : {}
          const td = q.trade_date && typeof q.trade_date === 'object' ? q.trade_date : {}
          const qbox = el('div', 'margin:14px 0 0;padding:8px 10px;border:1px dashed var(--border,rgba(127,127,127,.4));border-radius:8px;font-size:12px;line-height:1.6')
          const qt = el('div', 'font-weight:600;margin:0 0 4px')
          qt.textContent = '数据质量汇总'
          qbox.appendChild(qt)
          const qline = (t) => { const p = el('div', 'opacity:.85'); p.textContent = t; qbox.appendChild(p) }
          qline('已实现收益：总 ' + text(rp.total) + ' / 零 ' + text(rp.zero) + ' / 非零 ' + text(rp.nonzero)
            + ' / 缺失 ' + text(rp.missing) + ' / 质量 ' + qualityText(rp.quality))
          qline('费用：总 ' + text(fee.total) + ' / 零 ' + text(fee.zero) + ' / 非零 ' + text(fee.nonzero)
            + ' / 缺失 ' + text(fee.missing) + ' / 质量 ' + qualityText(fee.quality)
            + ' / 未锁定 ' + text(fee.unlocked) + ' / 已锁定 ' + text(fee.locked))
          qline('日期缺失：' + text(td.null_count) + ' 条交易流水日期缺失，XIRR/TWR 暂不可计算。')
          content.appendChild(qbox)
          content.appendChild(note('已实现收益仅展示原始值与质量标记，未完成来源核验；'
            + 'derived 的 ref_pnl 只是参考口径，不是已实现收益。'))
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
            .then((res) => {
              if (res.status === 401 || res.status === 403) throw new Error('unauthorized')
              if (!res.ok) throw new Error('HTTP ' + res.status)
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
          section.remove()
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
