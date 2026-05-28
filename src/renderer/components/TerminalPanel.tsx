import { useEffect, useRef, forwardRef, useImperativeHandle } from 'react'
import { Terminal } from 'xterm'
import { FitAddon } from 'xterm-addon-fit'
import { WebLinksAddon } from 'xterm-addon-web-links'
import 'xterm/css/xterm.css'
import {
  DEFAULT_TERMINAL_COLS, DEFAULT_TERMINAL_ROWS,
  TERMINAL_SCROLLBACK, REFIT_DELAY_MS,
} from '../../shared/constants'

export interface TerminalPanelHandle {
  focus: () => void
}

interface Props {
  running: boolean
}

export default forwardRef<TerminalPanelHandle, Props>(function TerminalPanel({ running }, ref) {
  const containerRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)

  useImperativeHandle(ref, () => ({
    focus: () => { termRef.current?.focus() }
  }), [])

  // Create terminal and set up pty listener together
  useEffect(() => {
    if (!containerRef.current) return

    const t = new Terminal({
      fontFamily: 'Consolas, "Cascadia Mono", "Courier New", monospace',
      fontSize: 14,
      fontWeight: '400',
      lineHeight: 1.2,
      theme: {
        background: '#1e1e1e',
        foreground: '#d4d4d4',
        cursor: '#d4d4d4',
        cursorAccent: '#1e1e1e',
        selectionBackground: '#264f78',
        selectionForeground: '#ffffff',
      },
      cursorBlink: true,
      cursorStyle: 'block',
      cols: DEFAULT_TERMINAL_COLS,
      rows: DEFAULT_TERMINAL_ROWS,
      scrollback: TERMINAL_SCROLLBACK,
      allowProposedApi: true,
      convertEol: false,
      disableStdin: false,
    })

    const f = new FitAddon()
    t.loadAddon(f)
    t.loadAddon(new WebLinksAddon())
    t.open(containerRef.current)
    f.fit()

    termRef.current = t
    fitRef.current = f

    // Expose terminal instance on DOM element for context menu access
    ;(containerRef.current.querySelector('.xterm') as any).__xtermTerminal = t

    const dataDisposable = t.onData((data: string) => {
      window.electronAPI.writeToPty(data)
    })

    const binaryDisposable = t.onBinary((data: string) => {
      window.electronAPI.writeToPty(data)
    })

    const handleResize = () => {
      f.fit()
      if (termRef.current) {
        window.electronAPI.resizeTerminal(termRef.current.cols, termRef.current.rows)
      }
    }
    window.addEventListener('resize', handleResize)

    // Set up pty data listener (depends on terminal being created first)
    const ptyDisposable = window.electronAPI.onPtyData((data: string) => {
      termRef.current?.write(data)
    })

    return () => {
      dataDisposable.dispose()
      binaryDisposable.dispose()
      ptyDisposable()
      window.removeEventListener('resize', handleResize)
      t.dispose()
      termRef.current = null
      fitRef.current = null
    }
  }, [])

  // Refit when running state changes (terminal becomes visible/hidden)
  useEffect(() => {
    setTimeout(() => {
      if (fitRef.current && termRef.current) {
        fitRef.current.fit()
        window.electronAPI.resizeTerminal(termRef.current.cols, termRef.current.rows)
      }
    }, REFIT_DELAY_MS)
  }, [running])

  return (
    <div className="terminal-panel">
      <div className="terminal-header">
        <span>终端</span>
        <button className="btn btn-small" onClick={() => termRef.current?.clear()}>清空</button>
      </div>
      <div ref={containerRef} className="terminal-container" />
    </div>
  )
})
