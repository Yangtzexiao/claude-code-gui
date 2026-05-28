import { useState, useRef, useCallback, forwardRef, useImperativeHandle } from 'react'
import type { Attachment } from '../../shared/types'

export interface InputBoxHandle {
  focus: () => void
}

interface Props {
  running: boolean
  onSend: (text: string) => void
  attachments: Attachment[]
  onSelectFiles: () => void
  onRemoveAttachment: (index: number) => void
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

const DOC_ICONS: Record<string, string> = {
  '.pdf': '📑', '.docx': '📝',
  '.png': '🖼️', '.jpg': '🖼️', '.jpeg': '🖼️', '.gif': '🖼️', '.webp': '🖼️', '.bmp': '🖼️',
}

function getFileIcon(name: string): string {
  const ext = name.slice(name.lastIndexOf('.')).toLowerCase()
  return DOC_ICONS[ext] || '📄'
}

export default forwardRef<InputBoxHandle, Props>(function InputBox({ running, onSend, attachments, onSelectFiles, onRemoveAttachment }, ref) {
  const [input, setInput] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useImperativeHandle(ref, () => ({
    focus: () => { textareaRef.current?.focus() }
  }), [])

  const send = useCallback(() => {
    const text = input.trim()
    if ((!text && attachments.length === 0) || !running) return
    onSend(text)
    setInput('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'
  }, [input, running, onSend, attachments])

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() }
  }, [send])

  return (
    <div className="input-area">
      {attachments.length > 0 && (
        <div className="attachments-bar">
          {attachments.map((att, i) => (
            <div key={i} className="attachment-chip">
              <span className="attachment-icon">{getFileIcon(att.name)}</span>
              <span className="attachment-name">{att.name}</span>
              <span className="attachment-size">{formatSize(att.size)}</span>
              <button className="attachment-remove" onClick={() => onRemoveAttachment(i)} title="移除">×</button>
            </div>
          ))}
        </div>
      )}
      <div className="input-box">
        <textarea
          ref={textareaRef}
          className="input-textarea"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          onInput={() => { if (textareaRef.current) textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 200) + 'px' }}
          placeholder={running ? '输入消息... (Enter 发送, Shift+Enter 换行)' : '请先启动 Claude Code'}
          disabled={!running}
          rows={1}
        />
        <button className="btn btn-attach" onClick={onSelectFiles} disabled={!running} title="附加文件（支持 PDF/Word/图片）">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
          </svg>
        </button>
        <button className="btn btn-primary btn-send" onClick={send} disabled={(!running || (!input.trim() && attachments.length === 0))}>
          发送
        </button>
      </div>
    </div>
  )
})
