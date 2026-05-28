import { contextBridge, ipcRenderer } from 'electron'
import type { ApiConfig } from '../shared/types'

contextBridge.exposeInMainWorld('electronAPI', {
  selectFolder: () => ipcRenderer.invoke('select-folder'),
  getLastWorkspace: () => ipcRenderer.invoke('get-last-workspace'),
  checkClaudeAvailable: () => ipcRenderer.invoke('check-claude-available'),
  ensureClaudeMd: (p: string) => ipcRenderer.invoke('ensure-claude-md', p),
  startClaude: (p: string) => ipcRenderer.invoke('start-claude', p),
  stopClaude: () => ipcRenderer.invoke('stop-claude'),
  sendToClaude: (t: string) => ipcRenderer.invoke('send-to-claude', t),
  resizeTerminal: (c: number, r: number) => ipcRenderer.invoke('resize-terminal', c, r),

  writeToPty: (data: string) => ipcRenderer.send('write-to-pty', data),

  selectFiles: () => ipcRenderer.invoke('select-files'),
  readFileForAttachment: (filePath: string) => ipcRenderer.invoke('read-file-for-attachment', filePath),

  getApiConfigs: () => ipcRenderer.invoke('get-api-configs'),
  saveApiConfigs: (configs: ApiConfig[], activeIndex: number) => ipcRenderer.invoke('save-api-configs', configs, activeIndex),
  getActiveApi: () => ipcRenderer.invoke('get-active-api'),
  detectLocalApiUrl: () => ipcRenderer.invoke('detect-local-api-url'),

  onPtyData: (cb: (data: string) => void) => {
    const h = (_: unknown, d: string) => cb(d)
    ipcRenderer.on('pty-data', h)
    return () => { ipcRenderer.removeListener('pty-data', h) }
  },
  onPtyExit: (cb: (code: number) => void) => {
    const h = (_: unknown, c: number) => cb(c)
    ipcRenderer.on('pty-exit', h)
    return () => { ipcRenderer.removeListener('pty-exit', h) }
  },
  onMenuSelectFolder: (cb: () => void) => {
    ipcRenderer.on('menu-select-folder', cb)
    return () => { ipcRenderer.removeListener('menu-select-folder', cb) }
  },
})
