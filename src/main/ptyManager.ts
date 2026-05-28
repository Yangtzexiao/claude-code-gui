import * as pty from 'node-pty'
import * as os from 'os'
import type { ApiConfig } from '../shared/types'
import {
  DEFAULT_TERMINAL_COLS, DEFAULT_TERMINAL_ROWS,
  PROMPT_DETECT_TIMEOUT_MS, LAUNCH_CMD_DELAY_MS,
} from '../shared/constants'

export class PtyManager {
  private process: pty.IPty | null = null
  private dataCallbacks: ((data: string) => void)[] = []
  private exitCallbacks: ((exitCode: number) => void)[] = []

  constructor(workspacePath: string, apiConfig?: ApiConfig) {
    const isWin = os.platform() === 'win32'
    const shell = isWin ? 'powershell.exe' : 'bash'
    const shellArgs = isWin ? ['-NoLogo', '-NoProfile'] : []

    const env: Record<string, string> = { ...process.env } as Record<string, string>
    env.FORCE_COLOR = '1'
    env.TERM = 'xterm-256color'

    if (apiConfig?.apiKey) {
      env.ANTHROPIC_API_KEY = apiConfig.apiKey
    }
    if (apiConfig?.baseUrl) {
      env.ANTHROPIC_BASE_URL = apiConfig.baseUrl
      env.ANTHROPIC_API_URL = apiConfig.baseUrl
      env.CLAUDE_BASE_URL = apiConfig.baseUrl
    }
    if (apiConfig?.model) {
      env.CLAUDE_MODEL = apiConfig.model
    }

    try {
      this.process = pty.spawn(shell, shellArgs, {
        name: 'xterm-256color',
        cols: DEFAULT_TERMINAL_COLS,
        rows: DEFAULT_TERMINAL_ROWS,
        cwd: workspacePath,
        env,
        useConpty: isWin ? true : undefined,
      })

      this.process.onData((data: string) => {
        for (const cb of this.dataCallbacks) cb(data)
      })

      this.process.onExit(({ exitCode }: { exitCode: number }) => {
        for (const cb of this.exitCallbacks) cb(exitCode)
        this.process = null
      })

      // Launch claude after shell prompt appears
      const modelFlag = apiConfig?.model ? ` --model ${apiConfig.model}` : ''
      const launchCmd = `claude${modelFlag}\r`
      let launched = false
      const tryLaunch = (data: string) => {
        if (launched) return
        if (data.includes('PS ') || data.endsWith('> ') || data.endsWith('$ ')) {
          launched = true
          setTimeout(() => this.write(launchCmd), LAUNCH_CMD_DELAY_MS)
        }
      }
      setTimeout(() => {
        if (!launched) {
          launched = true
          this.write(launchCmd)
        }
      }, PROMPT_DETECT_TIMEOUT_MS)
      this.process.onData(tryLaunch)
    } catch (error) {
      throw new Error(`无法启动终端: ${error}`)
    }
  }

  onData(callback: (data: string) => void) {
    this.dataCallbacks.push(callback)
  }

  onExit(callback: (exitCode: number) => void) {
    this.exitCallbacks.push(callback)
  }

  write(data: string) {
    this.process?.write(data)
  }

  resize(cols: number, rows: number) {
    this.process?.resize(cols, rows)
  }

  kill() {
    this.process?.kill()
    this.process = null
  }
}
