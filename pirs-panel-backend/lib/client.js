// S16-C2-C3-B：PIRS 只读面板第二步——在 GUI 内同源请求只读摘要并渲染。
// 只读约束：仅 GET /api/pirs-panel/summary，不写库、不改任何账户/持仓数据、不携带 token。
window.__ModuleLoader__.load({
  id: 'pirs-panel-backend',
  factory(require) {
    const React = require('react')
    const { useEffect, useRef } = React

    const TAB_ID = 'pirs-panel'
    const TAB_KIND = 'pirs-panel'
    const SLOT_NAME = 'sidebar.right.pane.tab'
    const SUMMARY_URL = '/api/pirs-panel/summary'
    const FETCH_TIMEOUT_MS = 15000

    const money = (v) => {
      if (v === null || v === undefined || v === '') return '—'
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

    const cashText = (cash) => {
      if (!cash || typeof cash !== 'object') return '—'
      const amount = money(cash.amount)
      const st = cash.currency_status
      const status = Array.isArray(st)
        ? (st.includes('UNKNOWN') ? '币种待确认' : st.join('/'))
        : (st ? String(st) : '')
      return status ? amount + '（' + status + '）' : amount
    }

    const Panel = () => {
      const rootRef = useRef(null)

      useEffect(() => {
        const host = rootRef.current
        if (!host) return undefined

        let cancelled = false
        let controller = null

        const panel = document.createElement('section')
        panel.setAttribute('aria-label', 'PIRS 投资面板')
        panel.style.cssText = [
          'box-sizing:border-box',
          'padding:16px',
          'color:var(--fg,inherit)',
          'font:inherit',
          'width:100%',
        ].join(';')

        const head = document.createElement('div')
        head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 10px'

        const heading = document.createElement('h2')
        heading.textContent = 'PIRS 投资面板'
        heading.style.cssText = 'margin:0;font-size:16px;font-weight:600'

        const refresh = document.createElement('button')
        refresh.type = 'button'
        refresh.textContent = '刷新'
        refresh.style.cssText = [
          'font:inherit',
          'font-size:12px',
          'padding:3px 10px',
          'border-radius:6px',
          'border:1px solid var(--border,rgba(127,127,127,.4))',
          'background:transparent',
          'color:inherit',
          'cursor:pointer',
        ].join(';')

        head.append(heading, refresh)

        const body = document.createElement('div')
        body.style.cssText = 'min-height:24px'

        panel.append(head, body)
        host.appendChild(panel)

        const setStatus = (text, isError) => {
          body.textContent = ''
          const p = document.createElement('p')
          p.textContent = text
          p.style.cssText = 'margin:0;line-height:1.6;opacity:.8'
          if (isError) p.style.color = 'var(--danger,#d9534f)'
          body.appendChild(p)
        }

        const row = (dl, label, value) => {
          const dt = document.createElement('dt')
          dt.textContent = label
          dt.style.cssText = 'opacity:.7;white-space:nowrap'
          const dd = document.createElement('dd')
          dd.textContent = value
          dd.style.cssText = 'margin:0;font-variant-numeric:tabular-nums;word-break:break-all'
          dl.append(dt, dd)
        }

        const render = (data) => {
          if (cancelled) return
          body.textContent = ''
          const dl = document.createElement('dl')
          dl.style.cssText = 'margin:0;display:grid;grid-template-columns:auto 1fr;gap:7px 12px;line-height:1.5;font-size:13px'

          row(dl, '总报告成本', money(data.total_reported_cost))
          row(dl, '现金', cashText(data.cash))
          row(dl, '已估值市值', money(data.valued_amount))
          row(dl, '未估值金额', money(data.unvalued_amount))
          row(dl, '净值覆盖', pct(data.nav_coverage))
          row(dl, '数据更新时间', data.data_updated_at || '—')

          const c = data.completeness && typeof data.completeness === 'object' ? data.completeness : {}
          const parts = []
          if (c.positions !== undefined) parts.push('持仓 ' + c.positions)
          if (c.pending_positions !== undefined) parts.push('在途 ' + c.pending_positions)
          if (c.trade_date_unknown_txns !== undefined) parts.push('日期未知流水 ' + c.trade_date_unknown_txns)
          row(dl, '完整性', parts.length ? parts.join(' / ') : '—')

          body.appendChild(dl)

          const note = document.createElement('p')
          note.textContent = '只读摘要，不包含任何交易或修改操作；数据来自本地 Portfolio_Ledger。'
          note.style.cssText = 'margin:12px 0 0;font-size:12px;line-height:1.5;opacity:.65'
          body.appendChild(note)
        }

        const describeError = (err) => {
          const msg = err && err.message ? err.message : String(err)
          if (msg === 'unauthorized') return '未认证：请确认当前处于已登录的 DSH GUI 会话。'
          return '摘要读取失败：' + msg
        }

        const load = () => {
          if (cancelled) return
          if (controller) controller.abort()
          controller = new AbortController()
          const timer = setTimeout(() => {
            if (controller) controller.abort()
          }, FETCH_TIMEOUT_MS)

          refresh.disabled = true
          setStatus('正在读取只读摘要…', false)

          fetch(SUMMARY_URL, {
            method: 'GET',
            credentials: 'same-origin',
            headers: { Accept: 'application/json' },
            signal: controller.signal,
          })
            .then((res) => {
              if (res.status === 401 || res.status === 403) {
                throw new Error('unauthorized')
              }
              if (!res.ok) {
                throw new Error('HTTP ' + res.status)
              }
              return res.text()
            })
            .then((text) => {
              let data
              try {
                data = JSON.parse(text)
              } catch (e) {
                throw new Error('接口返回非 JSON')
              }
              if (!data || data.ok !== true) {
                throw new Error('接口返回 ok≠true')
              }
              return data
            })
            .then((data) => {
              if (!cancelled) render(data)
            })
            .catch((err) => {
              if (cancelled) return
              if (err && err.name === 'AbortError') {
                setStatus('摘要读取超时，请稍后点击刷新重试。', true)
              } else {
                setStatus(describeError(err), true)
              }
            })
            .finally(() => {
              clearTimeout(timer)
              if (!cancelled) refresh.disabled = false
            })
        }

        refresh.addEventListener('click', load)
        load()

        return () => {
          cancelled = true
          refresh.removeEventListener('click', load)
          if (controller) controller.abort()
          panel.remove()
        }
      }, [])

      return React.createElement('div', { ref: rootRef })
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
