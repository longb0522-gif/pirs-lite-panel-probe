// S16-C2-C2：PIRS 只读面板第一步——仅验证右栏 tab 与 keyed slot 挂载。
// 本阶段故意不请求后端 API；静态面板通过后再接入 summary 数据。
window.__ModuleLoader__.load({
  id: 'pirs-panel-backend',
  factory(require) {
    const React = require('react')
    const { useEffect, useRef } = React

    const TAB_ID = 'pirs-panel'
    const TAB_KIND = 'pirs-panel'
    const SLOT_NAME = 'sidebar.right.pane.tab'

    const Panel = () => {
      const rootRef = useRef(null)

      useEffect(() => {
        const host = rootRef.current
        if (!host) return undefined

        const panel = document.createElement('section')
        panel.setAttribute('aria-label', 'PIRS 投资面板')
        panel.style.cssText = [
          'box-sizing:border-box',
          'padding:16px',
          'color:var(--fg,inherit)',
          'font:inherit',
          'width:100%',
        ].join(';')

        const heading = document.createElement('h2')
        heading.textContent = 'PIRS 投资面板'
        heading.style.cssText = 'margin:0 0 8px;font-size:16px;font-weight:600'

        const status = document.createElement('p')
        status.textContent = '面板入口已挂载。下一步将连接只读摘要接口。'
        status.style.cssText = 'margin:0;line-height:1.6;opacity:.8'

        const note = document.createElement('p')
        note.textContent = '当前为静态挂载验证阶段，尚未读取账户或持仓数据。'
        note.style.cssText = 'margin:10px 0 0;font-size:12px;line-height:1.5;opacity:.65'

        panel.append(heading, status, note)
        host.appendChild(panel)

        return () => {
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
