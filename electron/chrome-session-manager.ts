import { chromium, type Browser, type BrowserContext, type Page } from 'playwright'
import { execSync, spawn, type ChildProcess } from 'child_process'
import http from 'http'
import fs from 'fs'
import os from 'os'
import { join, normalize } from 'path'

const CHROME_EXECUTABLE = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const CHROME_AUTOMATION_USER_DATA_DIR = join(os.homedir(), '.openclaw', 'gemini-chrome-profile')
const GEMINI_URL = 'https://gemini.google.com/app?hl=en'
const CHROME_PROFILE_DIR = 'Default'
const REMOTE_DEBUGGING_PORT = 9333
const REMOTE_DEBUGGING_URL = `http://127.0.0.1:${REMOTE_DEBUGGING_PORT}`

export interface ChromeSessionResult {
  success: boolean
  error?: string
}

interface PrepareSessionOptions {
  foreground?: boolean
}

interface ChromeProcessInfo {
  pid: number
  command: string
}

export class ChromeSessionManager {
  private browser: Browser | null = null
  private chromeProcess: ChildProcess | null = null
  private ownedPid: number | null = null

  isChromeInstalled(): boolean {
    return fs.existsSync(CHROME_EXECUTABLE)
  }

  private isProcessAlive(pid: number | null): boolean {
    if (!pid) return false

    try {
      process.kill(pid, 0)
      return true
    } catch {
      return false
    }
  }

  private isDebuggerReachable(): Promise<boolean> {
    return new Promise((resolve) => {
      const request = http.get(`${REMOTE_DEBUGGING_URL}/json/version`, (response) => {
        response.resume()
        resolve(response.statusCode === 200)
      })

      request.on('error', () => resolve(false))
      request.setTimeout(1000, () => {
        request.destroy()
        resolve(false)
      })
    })
  }

  private setChromeVisible(visible: boolean): void {
    try {
      if (visible) {
        execSync(`osascript -e 'tell application "Google Chrome" to activate'`, {
          stdio: 'ignore'
        })
        return
      }

      execSync(`osascript -e 'tell application "System Events" to set visible of process "Google Chrome" to false'`, {
        stdio: 'ignore'
      })
    } catch {
      // Ignore AppleScript failures in headless or permission-constrained environments.
    }
  }

  private getMainChromeProcesses(): ChromeProcessInfo[] {
    try {
      const output = execSync('ps -ax -o pid=,command=', {
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'ignore']
      }).trim()

      if (!output) {
        return []
      }

      return output
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const firstSpace = line.indexOf(' ')
          if (firstSpace < 0) return null

          const pid = Number(line.slice(0, firstSpace).trim())
          const command = line.slice(firstSpace + 1).trim()
          if (!Number.isFinite(pid)) return null

          return { pid, command }
        })
        .filter((process): process is ChromeProcessInfo => Boolean(process))
        .filter((process) => process.command.startsWith(CHROME_EXECUTABLE))
        .filter((process) => !process.command.includes('Google Chrome Helper'))
        .filter((process) => !process.command.includes('--type='))
    } catch {
      return []
    }
  }

  private extractUserDataDir(command: string): string | null {
    const match = command.match(/--user-data-dir=([^\s]+)/)
    if (!match?.[1]) {
      return null
    }

    return match[1].replace(/^["']|["']$/g, '')
  }

  private usesAutomationProfile(command: string): boolean {
    const userDataDir = this.extractUserDataDir(command)
    if (!userDataDir) {
      return false
    }

    return normalize(userDataDir) === normalize(CHROME_AUTOMATION_USER_DATA_DIR)
  }

  private isAutomationChromeRunning(): boolean {
    return this.getMainChromeProcesses().some((process) => this.usesAutomationProfile(process.command))
  }

  private ensureProfileDirectory(): void {
    if (!fs.existsSync(CHROME_AUTOMATION_USER_DATA_DIR)) {
      fs.mkdirSync(CHROME_AUTOMATION_USER_DATA_DIR, { recursive: true })
    }
  }

  private async waitForDebugger(timeoutMs: number = 15000): Promise<boolean> {
    const startedAt = Date.now()

    while (Date.now() - startedAt < timeoutMs) {
      if (await this.isDebuggerReachable()) {
        return true
      }

      await new Promise(resolve => setTimeout(resolve, 300))
    }

    return false
  }

  private async connectBrowser(): Promise<Browser> {
    if (this.browser?.isConnected()) {
      return this.browser
    }

    this.browser = await chromium.connectOverCDP(REMOTE_DEBUGGING_URL, { isLocal: true })
    return this.browser
  }

  async prepareSession(options: PrepareSessionOptions = {}): Promise<ChromeSessionResult> {
    const shouldForeground = options.foreground ?? false

    if (!this.isChromeInstalled()) {
      return { success: false, error: '未检测到 Google Chrome，请先安装 Chrome。' }
    }

    if (this.browser?.isConnected()) {
      if (shouldForeground) {
        this.setChromeVisible(true)
      }
      return { success: true }
    }

    const debuggerReachable = await this.isDebuggerReachable()
    if (debuggerReachable) {
      if (this.isProcessAlive(this.ownedPid) || this.isAutomationChromeRunning()) {
        await this.connectBrowser()
        this.setChromeVisible(shouldForeground)
        return { success: true }
      }

      return {
        success: false,
        error: '检测到一个未知的 Chrome 调试会话。请先关闭现有 Gemini 专用 Chrome，再点击“准备 Chrome 会话”。'
      }
    }

    if (this.isAutomationChromeRunning()) {
      return {
        success: false,
        error: '检测到 Gemini 专用 Chrome 已在其他窗口中运行。请先关闭它，再点击“准备 Chrome 会话”。'
      }
    }

    this.ensureProfileDirectory()

    this.chromeProcess = spawn(
      CHROME_EXECUTABLE,
      [
        `--remote-debugging-port=${REMOTE_DEBUGGING_PORT}`,
        `--user-data-dir=${CHROME_AUTOMATION_USER_DATA_DIR}`,
        `--profile-directory=${CHROME_PROFILE_DIR}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-background-networking',
        '--disable-sync',
        '--new-window',
        GEMINI_URL
      ],
      {
        stdio: 'ignore',
      }
    )

    this.ownedPid = this.chromeProcess.pid ?? null
    this.chromeProcess.on('exit', () => {
      this.chromeProcess = null
      this.ownedPid = null
      this.browser = null
    })

    const isReady = await this.waitForDebugger()
    if (!isReady) {
      return {
        success: false,
        error: 'Gemini 专用 Chrome 已启动，但调试端口没有准备好。请关闭该窗口后重试。'
      }
    }

    await this.connectBrowser()
    this.setChromeVisible(shouldForeground)
    return { success: true }
  }

  async getContext(options: PrepareSessionOptions = {}): Promise<BrowserContext> {
    const prepared = await this.prepareSession(options)
    if (!prepared.success) {
      throw new Error(prepared.error || '无法准备 Chrome 会话')
    }

    const browser = await this.connectBrowser()
    const [context] = browser.contexts()

    if (!context) {
      throw new Error('Gemini 专用 Chrome 已启动，但未找到可用的浏览器上下文。')
    }

    return context
  }

  async getPage(url: string, options: PrepareSessionOptions = {}): Promise<Page> {
    const context = await this.getContext(options)
    let targetPage = context.pages().find(page => !page.isClosed() && page.url().includes('gemini.google.com'))

    if (!targetPage) {
      targetPage = await context.newPage()
    }

    if (options.foreground) {
      await targetPage.bringToFront()
    }
    if (!targetPage.url().includes('gemini.google.com')) {
      await targetPage.goto(url || GEMINI_URL, { waitUntil: 'domcontentloaded', timeout: 60000 })
    }

    return targetPage
  }

  async revealPage(page?: Page | null): Promise<void> {
    this.setChromeVisible(true)
    if (page && !page.isClosed()) {
      await page.bringToFront().catch(() => undefined)
    }
  }

  async disconnect(): Promise<void> {
    if (this.browser?.isConnected()) {
      this.browser.close().catch(() => undefined)
    }
    this.browser = null
  }
}

let chromeSessionManager: ChromeSessionManager | null = null

export function getChromeSessionManager(): ChromeSessionManager {
  if (!chromeSessionManager) {
    chromeSessionManager = new ChromeSessionManager()
  }

  return chromeSessionManager
}
