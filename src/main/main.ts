import { app, BrowserWindow, ipcMain, dialog, Menu } from 'electron'
import * as path from 'path'
import * as fs from 'fs'
import { execSync } from 'child_process'
import { PtyManager } from './ptyManager'
import { lazyImport } from './utils'
import type { ApiConfig } from '../shared/types'
import {
  DEFAULT_API_BASE_URL, DEFAULT_MODEL, ANTHROPIC_API_VERSION,
  VISION_API_TIMEOUT_MS, BRACKETED_PASTE_THRESHOLD,
  MAX_ATTACH_SIZE, MAX_PDF_SIZE, MAX_IMAGE_SIZE,
  WINDOW_WIDTH, WINDOW_HEIGHT, WINDOW_MIN_WIDTH, WINDOW_MIN_HEIGHT,
  WHERE_TIMEOUT_MS, POWERSHELL_ENV_TIMEOUT_MS,
} from '../shared/constants'

interface AppConfig {
  lastWorkspace: string
  apiConfigs: ApiConfig[]
  activeApiIndex: number
  configVersion?: number
}

const configPath = path.join(app.getPath('userData'), 'config.json')

function loadConfig(): AppConfig {
  const defaults: AppConfig = {
    lastWorkspace: '',
    apiConfigs: [{ name: '默认配置', apiKey: '', model: DEFAULT_MODEL, baseUrl: DEFAULT_API_BASE_URL }],
    activeApiIndex: 0
  }
  try {
    if (fs.existsSync(configPath)) {
      const saved = JSON.parse(fs.readFileSync(configPath, 'utf-8'))
      const cfg = { ...defaults, ...saved }
      if (!saved.configVersion || saved.configVersion < 2) {
        if (cfg.apiConfigs?.[0]?.model?.startsWith('claude-')) {
          cfg.apiConfigs[0].model = DEFAULT_MODEL
          cfg.apiConfigs[0].baseUrl = DEFAULT_API_BASE_URL
        }
        cfg.configVersion = 2
        saveConfig(cfg)
      }
      return cfg
    }
  } catch (e) {
    console.warn('[Config] 加载配置失败:', e)
  }
  return defaults
}

function saveConfig(cfg: AppConfig) {
  try {
    fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2), 'utf-8')
  } catch (e) {
    console.warn('[Config] 保存配置失败:', e)
  }
}

let config = loadConfig()
let mainWindow: BrowserWindow | null = null
let ptyManager: PtyManager | null = null

// ── Claude 可用性检测 ──
function isClaudeAvailable(): boolean {
  try {
    execSync('where claude', { encoding: 'utf-8', timeout: WHERE_TIMEOUT_MS })
    return true
  } catch {
    try {
      execSync('claude --version', { encoding: 'utf-8', timeout: WHERE_TIMEOUT_MS })
      return true
    } catch { return false }
  }
}

// ── 读取本地 Claude Code 的 API 配置（带缓存） ──
const ENV_URL_VARS = ['ANTHROPIC_BASE_URL', 'ANTHROPIC_API_URL', 'CLAUDE_BASE_URL', 'API_BASE_URL', 'MIMO_API_BASE_URL']
const ENV_KEY_VARS = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_API_KEY', 'API_KEY', 'MIMO_API_KEY']

let _cachedApiConfig: { url: string; key: string; source: string } | null = null

function detectApiConfig(): { url: string; key: string; source: string } {
  if (_cachedApiConfig) return _cachedApiConfig

  const allVars = [...ENV_URL_VARS, ...ENV_KEY_VARS]
  const found: Record<string, string> = {}

  // 1. 当前进程环境变量
  for (const v of allVars) {
    const val = process.env[v]
    if (val?.trim()) found[v] = val.trim()
  }

  // 2. Windows 用户级环境变量
  const missing = allVars.filter((v) => !found[v])
  if (missing.length) {
    for (const v of missing) {
      try {
        const val = execSync(
          `[Environment]::GetEnvironmentVariable("${v}","User")`,
          { encoding: 'utf-8', timeout: POWERSHELL_ENV_TIMEOUT_MS, shell: 'powershell.exe' }
        ).trim()
        if (val) found[v] = val
      } catch {}
    }
  }

  // 3. 项目 .env 文件
  const workspace = config.lastWorkspace
  const searchDirs = [workspace, app.getPath('home')].filter(Boolean)
  for (const dir of searchDirs) {
    for (const file of ['.env', '.env.local', '.env.example']) {
      try {
        const p = path.join(dir, file)
        if (!fs.existsSync(p)) continue
        const content = fs.readFileSync(p, 'utf-8')
        for (const v of allVars) {
          if (found[v]) continue
          const match = content.match(new RegExp(`^${v}\\s*=\\s*(.+)$`, 'mi'))
          if (match) {
            const val = match[1].trim().replace(/^["']|["']$/g, '')
            if (val) found[v] = val
          }
        }
      } catch {}
    }
  }

  // 4. Claude 配置目录
  const configDirs = [
    path.join(app.getPath('home'), '.claude'),
    path.join(app.getPath('home'), '.config', 'claude'),
    path.join(app.getPath('appData'), 'Claude'),
    path.join(app.getPath('appData'), 'Claude Code'),
  ]
  for (const dir of configDirs) {
    try {
      if (!fs.existsSync(dir)) continue
      const files = fs.readdirSync(dir)
      for (const file of files) {
        if (!file.endsWith('.json') && !file.endsWith('.toml') && !file.endsWith('.yaml')) continue
        const content = fs.readFileSync(path.join(dir, file), 'utf-8')
        for (const v of allVars) {
          if (found[v]) continue
          const match = content.match(new RegExp(`"${v}"\\s*:\\s*"([^"]+)"`))
          if (match) found[v] = match[1]
        }
      }
    } catch {}
  }

  // 5. 回退到 GUI 配置
  const active = config.apiConfigs[config.activeApiIndex]
  const url = ENV_URL_VARS.map((v) => found[v]).find(Boolean) || active?.baseUrl || ''
  const key = ENV_KEY_VARS.map((v) => found[v]).find(Boolean) || active?.apiKey || ''
  const source = url ? (ENV_URL_VARS.some((v) => found[v]) ? '环境变量/配置文件' : 'GUI 手动设置') : '未检测到'

  _cachedApiConfig = { url, key, source }
  return _cachedApiConfig
}

function invalidateApiConfigCache() {
  _cachedApiConfig = null
  imageInputUnsupported = false
}

// ── 菜单 ──
function createMenu() {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: '文件',
      submenu: [
        { label: '选择工作文件夹', accelerator: 'CmdOrCtrl+O', click: () => mainWindow?.webContents.send('menu-select-folder') },
        { type: 'separator' },
        { role: 'quit', label: '退出' },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '视图',
      submenu: [
        { role: 'reload', label: '刷新' },
        { role: 'toggleDevTools', label: '开发者工具' },
        { type: 'separator' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { role: 'resetZoom', label: '重置缩放' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '全屏' },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

// ── 窗口 ──
function createWindow() {
  mainWindow = new BrowserWindow({
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    minWidth: WINDOW_MIN_WIDTH,
    minHeight: WINDOW_MIN_HEIGHT,
    title: 'Claude Code GUI - MiMo V2.5 Pro',
    backgroundColor: '#1a1a2e',
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  })

  const isDev = !app.isPackaged
  if (isDev) {
    mainWindow.loadURL('http://localhost:5173')
    mainWindow.webContents.openDevTools()
  } else {
    mainWindow.loadFile(path.join(__dirname, '../../app/index.html'))
  }

  mainWindow.on('closed', () => {
    ptyManager?.kill()
    ptyManager = null
    mainWindow = null
  })
}

app.whenReady().then(() => {
  createMenu()
  createWindow()
})

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })

// ════════════════════════════════════════════════════
//  IPC Handlers
// ════════════════════════════════════════════════════

ipcMain.handle('select-folder', async () => {
  if (!mainWindow) return null
  const result = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] })
  if (result.canceled || !result.filePaths.length) return null
  config.lastWorkspace = result.filePaths[0]
  saveConfig(config)
  return config.lastWorkspace
})

ipcMain.handle('get-last-workspace', () => config.lastWorkspace)

ipcMain.handle('get-api-configs', () => ({
  configs: config.apiConfigs,
  activeIndex: config.activeApiIndex
}))

ipcMain.handle('save-api-configs', (_event, configs: ApiConfig[], activeIndex: number) => {
  config.apiConfigs = configs
  config.activeApiIndex = activeIndex
  saveConfig(config)
  invalidateApiConfigCache()
  return { success: true }
})

ipcMain.handle('get-active-api', () => {
  return config.apiConfigs[config.activeApiIndex] || config.apiConfigs[0] || { name: '', apiKey: '', model: '', baseUrl: '' }
})

ipcMain.handle('detect-local-api-url', () => {
  const { url, source } = detectApiConfig()
  return { url, source }
})

ipcMain.handle('check-claude-available', () => isClaudeAvailable())

ipcMain.handle('ensure-claude-md', async (_event, workspacePath: string) => {
  const mdPath = path.join(workspacePath, 'CLAUDE.md')
  try {
    if (!fs.existsSync(mdPath)) {
      fs.writeFileSync(mdPath, `# Claude Code GUI\n\n工作目录: ${workspacePath}\n`, 'utf-8')
    }
    return { success: true, message: 'CLAUDE.md 已就绪' }
  } catch (e: any) { return { success: false, message: e.message } }
})

ipcMain.handle('start-claude', async (_event, workspacePath: string) => {
  if (!mainWindow) return { success: false, message: '窗口未初始化' }
  ptyManager?.kill()

  const apiConfig = config.apiConfigs[config.activeApiIndex]
  if (!apiConfig.baseUrl) {
    const { url } = detectApiConfig()
    if (url) apiConfig.baseUrl = url
  }

  try {
    ptyManager = new PtyManager(workspacePath, apiConfig)
    ptyManager.onData((data) => mainWindow?.webContents.send('pty-data', data))
    ptyManager.onExit((code) => { mainWindow?.webContents.send('pty-exit', code); ptyManager = null })
    return { success: true, message: 'Claude Code 已启动' }
  } catch (e: any) { return { success: false, message: e.message } }
})

ipcMain.on('write-to-pty', (_event, data: string) => {
  ptyManager?.write(data)
})

ipcMain.handle('send-to-claude', (_event, text: string) => {
  if (!ptyManager) return { success: false, message: 'Claude Code 未启动' }
  if (text.includes('\n') || text.length > BRACKETED_PASTE_THRESHOLD) {
    ptyManager.write('\x1b[200~' + text + '\x1b[201~\r')
  } else {
    ptyManager.write(text + '\r')
  }
  return { success: true }
})

ipcMain.handle('stop-claude', () => {
  if (!ptyManager) return { success: false, message: 'Claude Code 未在运行' }
  ptyManager.kill()
  ptyManager = null
  return { success: true, message: 'Claude Code 已停止' }
})

ipcMain.handle('resize-terminal', (_event, cols: number, rows: number) => {
  ptyManager?.resize(cols, rows)
})

ipcMain.handle('select-files', async () => {
  if (!mainWindow) return []
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile', 'multiSelections'],
    title: '选择要附加的文件',
    filters: [
      { name: '支持的附件', extensions: ['txt', 'md', 'json', 'js', 'jsx', 'ts', 'tsx', 'css', 'html', 'py', 'go', 'rs', 'java', 'c', 'cpp', 'h', 'hpp', 'cs', 'php', 'rb', 'sh', 'ps1', 'yaml', 'yml', 'toml', 'xml', 'csv', 'log', 'pdf', 'docx', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] },
      { name: '图片', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] },
      { name: '所有文件', extensions: ['*'] },
    ],
  })
  if (result.canceled || !result.filePaths.length) return []
  return result.filePaths.map((p) => {
    try {
      const stat = fs.statSync(p)
      return { name: path.basename(p), path: p, size: stat.size }
    } catch {
      return { name: path.basename(p), path: p, size: 0 }
    }
  })
})

// ── PDF 解析（延迟加载 + 缓存） ──
let _pdfjsLib: any = null
async function loadPdfjs() {
  if (!_pdfjsLib) {
    const lib = await lazyImport('pdfjs-dist/legacy/build/pdf.mjs')
    lib.GlobalWorkerOptions.workerPort = null
    _pdfjsLib = lib
  }
  return _pdfjsLib
}

async function parsePdfBuffer(buf: Buffer): Promise<{ text: string; pages: number; error: string | null }> {
  try {
    const lib = await loadPdfjs()
    const doc = await lib.getDocument({
      data: new Uint8Array(buf),
      disableAutoFetch: true,
      disableFontFace: true,
      isEvalSupported: false,
    }).promise
    const pageTexts = await Promise.all(
      Array.from({ length: doc.numPages }, async (_, i) => {
        const page = await doc.getPage(i + 1)
        const content = await page.getTextContent()
        return content.items.map((item: any) => item.str).join(' ')
      })
    )
    return { text: pageTexts.join('\n\n'), pages: doc.numPages, error: null }
  } catch (e: any) {
    return { text: '', pages: 0, error: e.message }
  }
}

// ── Word 解析（延迟加载 + 缓存） ──
let _mammoth: any = null
async function loadMammoth() {
  if (!_mammoth) _mammoth = await lazyImport('mammoth')
  return _mammoth
}

async function parseDocxBuffer(buf: Buffer): Promise<{ text: string; error: string | null }> {
  try {
    const lib = await loadMammoth()
    const result = await lib.extractRawText({ buffer: buf })
    return { text: result.value, error: null }
  } catch (e: any) {
    return { text: '', error: e.message }
  }
}

// ── 图片 Vision API 解析 ──
const IMAGE_MIME: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp',
}

const MAX_RETRIES = 2
const RETRY_DELAY_MS = 1000
let imageInputUnsupported = false

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function getRuntimeApiConfig(): { baseUrl: string; apiKey: string; model: string; source: string } {
  const detected = detectApiConfig()
  const api = config.apiConfigs[config.activeApiIndex]
  const baseUrl = api?.baseUrl?.trim() || detected.url
  const apiKey = api?.apiKey?.trim() || detected.key
  const model = api?.model?.trim() || DEFAULT_MODEL
  const source = api?.baseUrl?.trim() || api?.apiKey?.trim()
    ? `GUI 当前配置${api?.name ? `(${api.name})` : ''}`
    : detected.source

  return { baseUrl, apiKey, model, source }
}

function buildMessagesEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/, '')
  if (/\/v1\/messages$/i.test(trimmed)) return trimmed
  if (/\/v1$/i.test(trimmed)) return `${trimmed}/messages`
  return `${trimmed}/v1/messages`
}

function extractTextContent(data: any): string {
  if (!Array.isArray(data?.content)) return ''
  return data.content
    .map((block: any) => typeof block?.text === 'string' ? block.text : '')
    .filter(Boolean)
    .join('\n\n')
    .trim()
}

function isImageInputUnsupported(error: string): boolean {
  return /no endpoints found that support image input|image input|vision|multimodal|unsupported.*image/i.test(error)
}

function imagePathAttachment(base: { name: string; path: string; size: number }, mediaType: string) {
  return {
    ...base,
    content: [
      '图片附件未在 GUI 中预解析。',
      '请使用 Claude Code 的 Read 工具读取 file path 属性中的本地图片，并基于图片视觉内容回答用户问题。',
      `媒体类型: ${mediaType}`,
    ].join('\n'),
    error: null,
    docType: 'image',
    mediaType,
  }
}

async function analyzeImageWithApi(base64Data: string, mediaType: string): Promise<{ text: string; error: string | null }> {
  if (imageInputUnsupported) {
    return { text: '', error: '当前 API 已检测为不支持 image input' }
  }

  const { baseUrl, apiKey, model, source } = getRuntimeApiConfig()

  if (!baseUrl) {
    return { text: '', error: '未检测到 API Base URL，无法识别图片。请在设置中配置 API 或设置环境变量 ANTHROPIC_BASE_URL' }
  }

  console.log(`[Vision API] 使用 ${source} 检测到的 API 地址: ${baseUrl}`)

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'anthropic-version': ANTHROPIC_API_VERSION,
  }
  if (apiKey) {
    headers['x-api-key'] = apiKey
    headers['Authorization'] = `Bearer ${apiKey}`
  }

  const url = buildMessagesEndpoint(baseUrl)
  const body = JSON.stringify({
    model,
    max_tokens: 1024,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64Data } },
        { type: 'text', text: '请识别并详细描述这张图片的全部可见内容，包括文字、图形、颜色、布局、界面元素和空间关系。不要只做代码/OCR识别；如果图片中有代码或文本，请保留原文和结构。' },
      ],
    }],
  })

  let lastError: string | null = null

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      console.log(`[Vision API] 第 ${attempt} 次重试...`)
      await sleep(RETRY_DELAY_MS * attempt)
    }

    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), VISION_API_TIMEOUT_MS)

      const resp = await fetch(url, {
        method: 'POST',
        headers,
        body,
        signal: controller.signal,
      })

      clearTimeout(timeoutId)

      if (!resp.ok) {
        const errText = await resp.text().catch(() => resp.statusText)
        lastError = `Vision API 请求失败 (${resp.status}): ${errText}`

        if (resp.status === 429 || resp.status >= 500) {
          continue
        }
        if (isImageInputUnsupported(lastError)) {
          imageInputUnsupported = true
        }
        return { text: '', error: lastError }
      }

      const data = await resp.json() as any
      const text = extractTextContent(data) || '图片解析完成，但未返回文本内容'
      console.log(`[Vision API] 图片识别成功，返回 ${text.length} 字符`)
      return { text, error: null }
    } catch (e: any) {
      if (e.name === 'AbortError') {
        lastError = 'Vision API 请求超时 (30秒)'
      } else {
        lastError = `Vision API 调用失败: ${e.message}`
      }
      console.error(`[Vision API] ${lastError}`)
    }
  }

  return { text: '', error: lastError || 'Vision API 调用失败: 超过最大重试次数' }
}

ipcMain.handle('read-file-for-attachment', async (_event, filePath: string) => {
  const fail = (error: string) => ({ name: path.basename(filePath), path: filePath, content: '', size: 0, error })
  try {
    const stat = fs.statSync(filePath)
    const base = { name: path.basename(filePath), path: filePath, size: stat.size }
    const ext = path.extname(filePath).toLowerCase()

    // 图片：调用 Vision API
    const mime = IMAGE_MIME[ext]
    if (mime) {
      if (stat.size > MAX_IMAGE_SIZE) return { ...base, content: '', error: `图片文件过大(${(stat.size / 1024 / 1024).toFixed(1)}MB)，限制 10MB` }
      if (imageInputUnsupported) return imagePathAttachment(base, mime)
      const buf = fs.readFileSync(filePath)
      const result = await analyzeImageWithApi(buf.toString('base64'), mime)
      return result.error
        ? imagePathAttachment(base, mime)
        : { ...base, content: result.text, error: null, docType: 'image', mediaType: mime }
    }

    // PDF / Word：先检查大小
    if (ext === '.pdf' || ext === '.docx') {
      if (stat.size > MAX_PDF_SIZE) return { ...base, content: '', error: `文件过大(${(stat.size / 1024).toFixed(0)}KB)，请直接读取路径`, oversized: true }
      const buf = fs.readFileSync(filePath)
      if (ext === '.pdf') {
        const r = await parsePdfBuffer(buf)
        return r.error ? fail(r.error) : { ...base, content: r.text, error: null, docType: 'pdf', docPages: r.pages }
      }
      const r = await parseDocxBuffer(buf)
      return r.error ? fail(r.error) : { ...base, content: r.text, error: null, docType: 'docx' }
    }

    // 大文件直接跳过内容读取
    if (stat.size > MAX_ATTACH_SIZE) return { ...base, content: '', error: null, oversized: true }

    const buf = fs.readFileSync(filePath)
    if (buf.subarray(0, 8192).includes(0x00)) return { ...base, content: '', error: null, binary: true }
    return { ...base, content: buf.toString('utf-8'), error: null }
  } catch (e: any) {
    return fail(e.message)
  }
})
