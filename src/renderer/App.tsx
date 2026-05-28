import { useState, useEffect, useCallback, useRef } from 'react'
import TopBar from './components/TopBar'
import TerminalPanel, { type TerminalPanelHandle } from './components/TerminalPanel'
import InputBox, { type InputBoxHandle } from './components/InputBox'
import SettingsPanel from './components/SettingsPanel'
import ContextMenu from './components/ContextMenu'
import type { Attachment } from '../shared/types'

declare global {
  interface Window {
    electronAPI: {
      selectFolder: () => Promise<string | null>
      getLastWorkspace: () => Promise<string>
      checkClaudeAvailable: () => Promise<boolean>
      ensureClaudeMd: (p: string) => Promise<{ success: boolean; message: string }>
      startClaude: (p: string) => Promise<{ success: boolean; message: string }>
      sendToClaude: (t: string) => Promise<{ success: boolean; message: string }>
      stopClaude: () => Promise<{ success: boolean; message: string }>
      resizeTerminal: (c: number, r: number) => Promise<void>
      writeToPty: (data: string) => void
      selectFiles: () => Promise<Array<{ name: string; path: string; size: number }>>
      readFileForAttachment: (filePath: string) => Promise<Attachment>
      getApiConfigs: () => Promise<{ configs: any[]; activeIndex: number }>
      saveApiConfigs: (configs: any[], activeIndex: number) => Promise<any>
      getActiveApi: () => Promise<any>
      detectLocalApiUrl: () => Promise<{ url: string; source: string }>
      onPtyData: (cb: (data: string) => void) => () => void
      onPtyExit: (cb: (code: number) => void) => () => void
      onMenuSelectFolder: (cb: () => void) => () => void
    }
  }
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

function buildFileTag(result: Attachment): string {
  const { path: p, error, oversized, binary, docType, docPages, mediaType, size, content } = result
  if (error) return `<file path="${escapeXml(p)}" note="读取失败: ${escapeXml(error)}"></file>`
  if (oversized) return `<file path="${escapeXml(p)}" note="文件过大(${(size / 1024).toFixed(0)}KB)，请直接读取此路径"></file>`
  if (binary) return `<file path="${escapeXml(p)}" note="二进制文件，未包含内容"></file>`
  if (docType === 'image') {
    const mediaAttr = mediaType ? ` media_type="${escapeXml(mediaType)}"` : ''
    const imageContent = content || '请使用 Claude Code 的 Read 工具读取 path 属性中的本地图片，并基于视觉内容回答用户问题。'
    return `<image path="${escapeXml(p)}"${mediaAttr}>\n${imageContent}\n</image>`
  }
  const attrs = docType
    ? docPages ? ` type="${docType}" pages="${docPages}"` : ` type="${docType}"`
    : ''
  return `<file path="${escapeXml(p)}"${attrs}>\n${content}\n</file>`
}

export default function App() {
  const [workspace, setWorkspace] = useState('')
  const [running, setRunning] = useState(false)
  const [claudeOk, setClaudeOk] = useState<boolean | null>(null)
  const [status, setStatus] = useState('')
  const [showSettings, setShowSettings] = useState(false)
  const [activeApiName, setActiveApiName] = useState('')
  const [activeModel, setActiveModel] = useState('')
  const [attachments, setAttachments] = useState<Array<{ name: string; path: string; size: number }>>([])
  const termPanelRef = useRef<TerminalPanelHandle>(null)
  const inputBoxRef = useRef<InputBoxHandle>(null)

  useEffect(() => {
    window.electronAPI.getLastWorkspace().then((w) => { if (w) setWorkspace(w) })
    window.electronAPI.checkClaudeAvailable().then(setClaudeOk)
    window.electronAPI.getActiveApi().then((api) => {
      setActiveApiName(api?.name || '')
      setActiveModel(api?.model || '')
    })
    const rm1 = window.electronAPI.onPtyExit(() => { setRunning(false); setStatus('Claude Code 已退出') })
    const rm2 = window.electronAPI.onMenuSelectFolder(() => selectFolder())
    return () => { rm1(); rm2() }
  }, [])

  const selectFolder = useCallback(async () => {
    const folder = await window.electronAPI.selectFolder()
    if (!folder) return
    setWorkspace(folder)
    const r = await window.electronAPI.ensureClaudeMd(folder)
    setStatus(r.message)
  }, [])

  const startClaude = useCallback(async () => {
    if (!workspace) { setStatus('请先选择工作文件夹'); return }
    if (!claudeOk) { setStatus('未检测到 Claude Code，请确认已安装并加入 PATH'); return }
    await window.electronAPI.ensureClaudeMd(workspace)
    const r = await window.electronAPI.startClaude(workspace)
    if (r.success) setRunning(true)
    setStatus(r.message)
  }, [workspace, claudeOk])

  const stopClaude = useCallback(async () => {
    const r = await window.electronAPI.stopClaude()
    if (r.success) setRunning(false)
    setStatus(r.message)
  }, [])

  const sendMessage = useCallback(async (text: string) => {
    if (!running) { setStatus('请先启动 Claude Code'); return }

    let fullMessage = text

    if (attachments.length > 0) {
      const results = await Promise.all(
        attachments.map((att) => window.electronAPI.readFileForAttachment(att.path))
      )
      const parts = results.map(buildFileTag)
      fullMessage = `<attached_files>\n${parts.join('\n')}\n</attached_files>\n\n${text}`
      setAttachments([])
    }

    const r = await window.electronAPI.sendToClaude(fullMessage)
    if (!r.success) setStatus(r.message)
  }, [running, attachments])

  const selectFiles = useCallback(async () => {
    const files = await window.electronAPI.selectFiles()
    if (!files.length) return
    setAttachments((prev) => [...prev, ...files])
  }, [])

  const removeAttachment = useCallback((index: number) => {
    setAttachments((prev) => prev.filter((_, i) => i !== index))
  }, [])

  const handleSettingsClose = useCallback(() => {
    setShowSettings(false)
    window.electronAPI.getActiveApi().then((api) => {
      setActiveApiName(api?.name || '')
      setActiveModel(api?.model || '')
    })
  }, [])

  return (
    <div className="app-container">
      <TopBar
        workspace={workspace} running={running} claudeOk={claudeOk} status={status}
        activeApiName={activeApiName} activeModel={activeModel}
        onSelectFolder={selectFolder} onStart={startClaude} onStop={stopClaude}
        onOpenSettings={() => setShowSettings(true)}
      />
      <TerminalPanel ref={termPanelRef} running={running} />
      <InputBox ref={inputBoxRef} running={running} onSend={sendMessage} attachments={attachments} onSelectFiles={selectFiles} onRemoveAttachment={removeAttachment} />
      {showSettings && <SettingsPanel onClose={handleSettingsClose} />}
      <ContextMenu />
    </div>
  )
}
