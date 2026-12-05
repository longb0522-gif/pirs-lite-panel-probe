// pirs-panel-backend 客户端最小占位（本阶段不建侧栏 UI）。
window.__ModuleLoader__.load({
  id: 'pirs-panel-backend',
  factory() {
    return {
      name: 'pirs-panel-backend',
      apply() { /* no-op 占位：S16-C2-C 再实现侧栏面板 */ },
    }
  },
})
