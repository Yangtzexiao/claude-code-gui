import { useState, useEffect, useCallback, useRef } from 'react'
import { CONTEXT_MENU_WIDTH, CONTEXT_MENU_HEIGHT } from '../../shared/constants'

interface MenuItem {
  label: string
  action: () => void
  disabled?: boolean
}

export default function ContextMenu() {
  const [visible, setVisible] = useState(false)
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const [items, setItems] = useState<MenuItem[]>([])
  const ref = useRef<HTMLDivElement>(null)

  const hide = useCallback(() => setVisible(false), [])

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      // Don't intercept right-click on input/textarea elements
      if (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.closest('input, textarea')) return

      e.preventDefault()

      let selectedText = ''
      const xtermEl = target.closest('.xterm')
      if (xtermEl) {
        const term = (xtermEl as any).__xtermTerminal
        if (term?.hasSelection()) {
          selectedText = term.getSelection()
        }
      }
      if (!selectedText) {
        selectedText = window.getSelection()?.toString() || ''
      }

      const menuItems: MenuItem[] = [
        {
          label: '复制',
          action: () => { if (selectedText) navigator.clipboard.writeText(selectedText) },
          disabled: !selectedText,
        },
        { label: '粘贴', action: async () => {
          try {
            const text = await navigator.clipboard.readText()
            const el = document.activeElement as HTMLTextAreaElement | HTMLInputElement
            if (el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')) {
              const start = el.selectionStart || 0
              const end = el.selectionEnd || 0
              const val = el.value
              el.value = val.slice(0, start) + text + val.slice(end)
              el.dispatchEvent(new Event('input', { bubbles: true }))
            }
          } catch {}
        }},
        { label: '全选', action: () => {
          const el = document.activeElement
          if (el && 'select' in el) (el as HTMLInputElement).select()
          else window.getSelection()?.selectAllChildren(document.body)
        }},
      ]

      setItems(menuItems)

      const x = Math.min(e.clientX, window.innerWidth - CONTEXT_MENU_WIDTH)
      const y = Math.min(e.clientY, window.innerHeight - CONTEXT_MENU_HEIGHT)
      setPos({ x, y })
      setVisible(true)
    }

    document.addEventListener('contextmenu', handler)
    return () => document.removeEventListener('contextmenu', handler)
  }, [])

  useEffect(() => {
    if (!visible) return
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) hide()
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [visible, hide])

  useEffect(() => {
    if (!visible) return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') hide() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [visible, hide])

  if (!visible) return null

  return (
    <div ref={ref} className="context-menu" style={{ left: pos.x, top: pos.y }}>
      {items.map((item, i) => (
        <div
          key={i}
          className={`context-menu-item${item.disabled ? ' disabled' : ''}`}
          onClick={() => { if (!item.disabled) { item.action(); hide() } }}
        >
          {item.label}
        </div>
      ))}
    </div>
  )
}
