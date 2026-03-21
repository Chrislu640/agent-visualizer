import fs from 'fs'
import os from 'os'
import { join } from 'path'
import type { BrowserContext, Locator, Page } from 'playwright'
import { createPendingImage, readMetadata, saveImage, updateImageStatus, writeMetadata, type GeneratedImage } from './image-storage'
import { getChromeSessionManager } from './chrome-session-manager'

const GEMINI_URL = 'https://gemini.google.com/app?hl=en'
const DIAGNOSTICS_DIR = join(os.homedir(), '.openclaw', 'generated-images', 'diagnostics')

const SELECTORS = {
  signInButton: [
    'button:has-text("Sign in")',
    'a:has-text("Sign in")',
    'button:has-text("登录")',
    'a:has-text("登录")',
  ].join(', '),
  createImageButton: [
    'button[aria-label*="Create image"]',
    'button[aria-label*="创建图片"]',
    'button[aria-label*="生成图片"]',
    'button.card.card-zero-state',
    'button[aria-label*="Create image"]',
    'button[aria-label*="创建图片"]',
    'button[aria-label*="生成图片"]',
    'button:has-text("Create image")',
    'button:has-text("创建图片")',
    'button:has-text("生成图片")',
    '[role="button"]:has-text("Create image")',
    '[role="button"]:has-text("创建图片")',
    '[role="button"]:has-text("生成图片")',
  ].join(', '),
  promptInput: [
    'div.ql-editor[role="textbox"][contenteditable="true"]',
    'div[contenteditable="true"][data-placeholder]',
    'rich-textarea div[contenteditable="true"]',
    'div[contenteditable="true"][aria-label]',
    'div[contenteditable="true"][role="textbox"]',
    'textarea',
  ].join(', '),
  newChatButton: [
    'a[aria-label="New chat"]',
    'button[aria-label="New chat"]',
    'button:has-text("New chat")',
    'a:has-text("New chat")',
    'a[aria-label="新聊天"]',
    'button[aria-label="新聊天"]',
    'button:has-text("新聊天")',
    'a:has-text("新聊天")',
  ].join(', '),
  modelMenuTrigger: [
    'button:has-text("Fast")',
    'button:has-text("Thinking")',
    'button:has-text("Pro")',
    'button:has-text("快速")',
    'button:has-text("思考")',
    'button:has-text("专业")',
  ].join(', '),
  fastOption: [
    'button:has-text("Fast")',
    '[role="option"]:has-text("Fast")',
    'button:has-text("快速")',
    '[role="option"]:has-text("快速")',
  ].join(', '),
  submitButton: [
    'button[aria-label="Send message"]',
    'button[aria-label*="Send message"]',
    'button.send-button.submit',
    'button.send-button',
    'button[aria-label*="Submit"]',
    'button[aria-label*="Send"]',
    'button[aria-label*="发送"]',
    'button:has-text("Submit")',
    'button:has-text("Send")',
  ].join(', '),
  downloadFullSizeButton: [
    'button[aria-label="Download full size image"]',
    'button[aria-label*="Download full size image"]',
    'button[aria-label*="Download full size"]',
    'button[aria-label*="下载完整尺寸"]',
    'button[aria-label*="下载"]',
    'button:has-text("Download full size")',
    'button:has-text("Download")',
    'button:has-text("下载完整尺寸")',
    'button:has-text("下载")',
  ].join(', '),
  imageError: [
    '[role="alert"]',
    '.error-message',
    ':text("can’t create images")',
    ':text("can\'t create images")',
    ':text("cannot create images")',
    ':text("无法生成图片")',
    ':text("额度")',
  ].join(', '),
}

interface AuthStatusResult {
  isAuthenticated: boolean
  error?: string
}

interface GeminiPageOptions {
  foreground?: boolean
}

function ensureDiagnosticsDir(): void {
  if (!fs.existsSync(DIAGNOSTICS_DIR)) {
    fs.mkdirSync(DIAGNOSTICS_DIR, { recursive: true })
  }
}

function buildDiagnosticPath(prefix: string): string {
  ensureDiagnosticsDir()
  return join(DIAGNOSTICS_DIR, `${Date.now()}-${prefix}.png`)
}

async function captureDiagnostics(page: Page | null, prefix: string): Promise<string | undefined> {
  if (!page) return undefined

  try {
    const filePath = buildDiagnosticPath(prefix)
    await page.screenshot({ path: filePath, fullPage: true })
    return filePath
  } catch {
    return undefined
  }
}

function formatDiagnosticError(message: string, diagnosticPath?: string): string {
  return diagnosticPath ? `${message} 调试截图：${diagnosticPath}` : message
}

async function getGeminiPage(options: GeminiPageOptions = {}): Promise<{ context: BrowserContext; page: Page }> {
  const sessionManager = getChromeSessionManager()
  const page = await sessionManager.getPage(GEMINI_URL, { foreground: options.foreground })
  const context = await sessionManager.getContext({ foreground: options.foreground })

  await page.goto(GEMINI_URL, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForTimeout(2000)

  return { context, page }
}

async function isVisible(locator: Locator): Promise<boolean> {
  try {
    return await locator.first().isVisible({ timeout: 1000 })
  } catch {
    return false
  }
}

async function clickIfVisible(page: Page, selector: string): Promise<boolean> {
  const locator = page.locator(selector)
  if (await isVisible(locator)) {
    await locator.first().click()
    return true
  }

  return false
}

async function ensureSignedIn(page: Page): Promise<AuthStatusResult> {
  const currentUrl = page.url()
  if (currentUrl.includes('accounts.google.com') || currentUrl.includes('signin')) {
    return {
      isAuthenticated: false,
      error: 'Gemini 专用 Chrome 已打开，但当前页面要求重新登录。请先在该窗口中完成 Google 登录。'
    }
  }

  if (await isVisible(page.locator(SELECTORS.signInButton))) {
    return {
      isAuthenticated: false,
      error: '当前 Gemini 页面显示未登录状态。请先在 Gemini 专用 Chrome 中登录 Google 账号。'
    }
  }

  if (!(await isVisible(page.locator(SELECTORS.promptInput)))) {
    const diagnosticPath = await captureDiagnostics(page, 'gemini-auth')
    return {
      isAuthenticated: false,
      error: formatDiagnosticError('Gemini 页面已打开，但没有检测到可用输入框，可能页面结构已变化。', diagnosticPath)
    }
  }

  return { isAuthenticated: true }
}

async function startFreshChat(page: Page): Promise<void> {
  const clicked = await page.evaluate(() => {
    const candidates = Array.from(document.querySelectorAll('a,button,[role="button"]')).filter((element) => {
      const text = element.textContent || ''
      const aria = element.getAttribute('aria-label') || ''
      const visible = Boolean((element as HTMLElement).offsetWidth || (element as HTMLElement).offsetHeight || (element as HTMLElement).getClientRects().length)
      const disabled =
        (element as HTMLButtonElement).disabled ||
        element.getAttribute('aria-disabled') === 'true' ||
        element.classList.contains('disabled')

      if (!visible || disabled) return false
      return /New chat|新聊天/.test(text) || /New chat|新聊天/.test(aria)
    })

    const target = candidates[0] as HTMLElement | undefined
    if (!target) return false
    target.click()
    return true
  }).catch(() => false)

  if (clicked) {
    await page.waitForTimeout(1200)
  }
}

async function clickCreateImage(page: Page): Promise<void> {
  const alreadyInImageMode = await page.evaluate(() => {
    const input = document.querySelector('div.ql-editor[role="textbox"][contenteditable="true"], div[contenteditable="true"][data-placeholder], textarea')
    const placeholder = input?.getAttribute('data-placeholder') || input?.getAttribute('placeholder') || ''
    return /Describe your image|描述你的图片|描述图片/.test(placeholder)
  }).catch(() => false)

  if (alreadyInImageMode) {
    return
  }

  const clicked = await page.waitForFunction(() => {
    const isVisible = (element: Element) =>
      Boolean((element as HTMLElement).offsetWidth || (element as HTMLElement).offsetHeight || (element as HTMLElement).getClientRects().length)

    const candidates = Array.from(document.querySelectorAll('button,[role="button"]')).filter((element) => {
      const text = element.textContent || ''
      const aria = element.getAttribute('aria-label') || ''
      if (!isVisible(element)) return false
      return /Create image|创建图片|生成图片/.test(text) || /Create image|创建图片|生成图片/.test(aria)
    })

    const preferred =
      candidates.find((element) => /tap to use tool/.test(element.getAttribute('aria-label') || '')) ||
      candidates.find((element) => element.classList.contains('card-zero-state')) ||
      candidates[0]

    if (!preferred) {
      return false
    }

    ;(preferred as HTMLElement).click()
    return true
  }, { timeout: 15000 }).catch(() => false)

  if (!clicked) {
    const diagnosticPath = await captureDiagnostics(page, 'gemini-create-image')
    throw new Error(
      formatDiagnosticError('当前账号或页面中没有找到 “Create image” 入口，可能该账号暂时没有网页版出图能力。', diagnosticPath)
    )
  }

  const switched = await page.waitForFunction(() => {
    const input = document.querySelector('div.ql-editor[role="textbox"][contenteditable="true"], div[contenteditable="true"][data-placeholder], textarea')
    const placeholder = input?.getAttribute('data-placeholder') || input?.getAttribute('placeholder') || ''
    const hasSelectedTool = Array.from(document.querySelectorAll('button')).some((button) =>
      /Deselect Create image/.test(button.getAttribute('aria-label') || '')
    )
    const hasStylePicker = /Pick a style for your image|选择图片风格/.test(document.body.innerText)
    return /Describe your image|描述你的图片|描述图片/.test(placeholder) || hasSelectedTool || hasStylePicker
  }, { timeout: 10000 }).catch(() => false)

  if (!switched) {
    const diagnosticPath = await captureDiagnostics(page, 'gemini-create-image-not-activated')
    throw new Error(
      formatDiagnosticError('已点击 “Create image”，但 Gemini 没有切换到图像模式。', diagnosticPath)
    )
  }
}

async function selectFastModel(page: Page): Promise<void> {
  const pickerState = await page.evaluate(() => {
    const trigger = Array.from(document.querySelectorAll('button')).find((button) => {
      const aria = button.getAttribute('aria-label') || ''
      const visible = Boolean(button.offsetWidth || button.offsetHeight || button.getClientRects().length)
      const disabled = button.disabled || button.getAttribute('aria-disabled') === 'true'
      return visible && !disabled && /Open mode picker|打开模式选择器/.test(aria)
    })

    if (!trigger) {
      return { found: false, text: '' }
    }

    return { found: true, text: (trigger.textContent || '').trim().toLowerCase() }
  }).catch(() => ({ found: false, text: '' }))

  if (!pickerState.found) {
    return
  }

  if (pickerState.text === 'fast' || pickerState.text === '快速') {
    return
  }

  const trigger = page.locator('button[aria-label="Open mode picker"], button[aria-label*="Open mode picker"], button[aria-label*="打开模式选择器"]').first()
  if (!(await isVisible(trigger))) {
    return
  }

  await trigger.click()
  await page.waitForTimeout(500)

  const fastOption = page.locator(SELECTORS.fastOption)
  if (await isVisible(fastOption)) {
    await fastOption.first().click()
    await page.waitForTimeout(500)
    return
  }

  await page.keyboard.press('Escape').catch(() => undefined)
}

async function fillPrompt(page: Page, prompt: string): Promise<void> {
  const input = page.locator(SELECTORS.promptInput).filter({ visible: true }).first()
  await input.waitFor({ state: 'visible', timeout: 15000 })
  await input.click()

  await page.keyboard.press('Meta+A').catch(() => undefined)
  await page.keyboard.press('Backspace').catch(() => undefined)
  await page.keyboard.insertText(prompt)

  const actualText = (await input.textContent())?.trim() || ''
  if (!actualText) {
    await input.evaluate((element, text) => {
      const target = element as HTMLDivElement | HTMLTextAreaElement
      target.textContent = text
      target.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }))
    }, prompt)
  }
}

async function submitPrompt(page: Page): Promise<void> {
  const visibleButtons = page.locator(SELECTORS.submitButton).filter({ visible: true })
  const count = await visibleButtons.count().catch(() => 0)

  if (count > 0) {
    const beforeUrl = page.url()
    const input = page.locator(SELECTORS.promptInput).filter({ visible: true }).first()
    const button = visibleButtons.nth(count - 1)

    await button.click().catch(async () => {
      await button.click({ force: true })
    })

    await page.waitForFunction(
      ({ selector, url }) => {
        const element = document.querySelector(selector)
        const text = element?.textContent?.trim() || ''
        return window.location.href !== url || text.length === 0
      },
      { selector: 'div.ql-editor[role="textbox"][contenteditable="true"], div[contenteditable="true"][data-placeholder], textarea', url: beforeUrl },
      { timeout: 10000 }
    ).catch(async () => {
      const inputText = (await input.textContent().catch(() => ''))?.trim() || ''
      if (inputText) {
        await page.keyboard.press('Enter').catch(() => undefined)
      }
    })

    return
  }

  await page.keyboard.press('Enter')
}

async function collectCandidateImageKeys(page: Page): Promise<Set<string>> {
  const keys = await page.locator('img').evaluateAll((elements) =>
    elements
      .map((element, index) => {
        const image = element as HTMLImageElement
        const src = image.currentSrc || image.src || ''
        const width = image.naturalWidth || 0
        const height = image.naturalHeight || 0
        const rect = image.getBoundingClientRect()

        const isLargeEnough = width >= 256 && height >= 256 && rect.width >= 120 && rect.height >= 120
        const isGeminiAsset =
          src.includes('googleusercontent.com') ||
          src.includes('gstatic.com') ||
          src.startsWith('data:image/')

        if (!isLargeEnough || !isGeminiAsset) {
          return null
        }

        return `${index}:${src}`
      })
      .filter((item): item is string => Boolean(item))
  )

  return new Set(keys)
}

async function getNewGeneratedImage(page: Page, existingKeys: Set<string>, timeoutMs: number): Promise<Locator> {
  const startedAt = Date.now()

  while (Date.now() - startedAt < timeoutMs) {
    const errorLocator = page.locator(SELECTORS.imageError)
    if (await isVisible(errorLocator)) {
      const text = (await errorLocator.first().innerText()).trim()
      if (text) {
        throw new Error(`Gemini 返回了错误信息：${text}`)
      }
    }

    const images = page.locator('img')
    const count = await images.count()

    for (let index = count - 1; index >= 0; index -= 1) {
      const candidate = images.nth(index)
      try {
        const metadata = await candidate.evaluate((element, idx) => {
          const image = element as HTMLImageElement
          const src = image.currentSrc || image.src || ''
          const width = image.naturalWidth || 0
          const height = image.naturalHeight || 0
          const rect = image.getBoundingClientRect()

          return {
            key: `${idx}:${src}`,
            src,
            width,
            height,
            visibleWidth: rect.width,
            visibleHeight: rect.height,
          }
        }, index)

        const isLargeEnough =
          metadata.width >= 256 &&
          metadata.height >= 256 &&
          metadata.visibleWidth >= 120 &&
          metadata.visibleHeight >= 120

        const isGeminiAsset =
          metadata.src.includes('googleusercontent.com') ||
          metadata.src.includes('gstatic.com') ||
          metadata.src.startsWith('data:image/')

        if (isLargeEnough && isGeminiAsset && !existingKeys.has(metadata.key)) {
          return candidate
        }
      } catch {
        // Ignore detached nodes while polling.
      }
    }

    await page.waitForTimeout(1000)
  }

  const diagnosticPath = await captureDiagnostics(page, 'gemini-wait-image')
  throw new Error(formatDiagnosticError('等待 Gemini 出图超时，页面没有出现新的图片结果。', diagnosticPath))
}

async function downloadViaButton(page: Page, context: BrowserContext, imageLocator: Locator): Promise<Buffer | null> {
  await imageLocator.scrollIntoViewIfNeeded()
  await imageLocator.hover()
  await page.waitForTimeout(500)

  const downloadButton = page.locator(SELECTORS.downloadFullSizeButton).filter({ visible: true })
  if (!(await isVisible(downloadButton))) {
    return null
  }

  const download = await Promise.all([
    page.waitForEvent('download' as never, { timeout: 6000 }).catch(() => null) as unknown as Promise<{ saveAs: (path: string) => Promise<void> } | null>,
    downloadButton.first().click().catch(async () => {
      await downloadButton.first().click({ force: true })
    }),
  ]).then(([event]) => event)

  if (!download) {
    return null
  }

  const tempPath = join(os.tmpdir(), `gemini-download-${Date.now()}.png`)
  await download.saveAs(tempPath)
  const buffer = fs.readFileSync(tempPath)
  fs.unlinkSync(tempPath)
  return buffer
}

async function downloadViaSessionFetch(page: Page, imageLocator: Locator): Promise<Buffer | null> {
  const src = await imageLocator.getAttribute('src')
  if (!src) {
    return null
  }

  if (src.startsWith('data:image/')) {
    const base64 = src.split(',')[1]
    return base64 ? Buffer.from(base64, 'base64') : null
  }

  const response = await page.request.get(src)
  if (!response.ok()) {
    return null
  }

  return await response.body()
}

export async function launchBrowser(): Promise<{ success: boolean; error?: string }> {
  const sessionManager = getChromeSessionManager()
  return await sessionManager.prepareSession()
}

export async function checkAuth(): Promise<AuthStatusResult> {
  const sessionManager = getChromeSessionManager()
  const prepared = await sessionManager.prepareSession({ foreground: false })
  if (!prepared.success) {
    return { isAuthenticated: false, error: prepared.error }
  }

  try {
    const { page } = await getGeminiPage({ foreground: false })
    const authStatus = await ensureSignedIn(page)
    if (!authStatus.isAuthenticated) {
      await sessionManager.revealPage(page)
    }
    return authStatus
  } catch (error) {
    return {
      isAuthenticated: false,
      error: error instanceof Error ? error.message : '检查 Gemini 登录状态失败'
    }
  }
}

export async function openLoginWindow(): Promise<{ success: boolean; error?: string }> {
  const sessionManager = getChromeSessionManager()
  const prepared = await sessionManager.prepareSession({ foreground: true })
  if (!prepared.success) {
    return prepared
  }

  try {
    const { page } = await getGeminiPage({ foreground: true })
    await sessionManager.revealPage(page)
    return { success: true }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : '准备 Chrome 会话失败'
    }
  }
}

export async function generateImage(
  prompt: string,
  originalDescription: string,
  onProgress?: (message: string) => void
): Promise<{ success: boolean; image?: GeneratedImage; error?: string }> {
  let pendingImageId: string | null = null
  let activePage: Page | null = null

  try {
    onProgress?.('准备 Chrome')
    const sessionManager = getChromeSessionManager()
    const prepared = await sessionManager.prepareSession({ foreground: false })
    if (!prepared.success) {
      return { success: false, error: prepared.error }
    }

    const { context, page } = await getGeminiPage({ foreground: false })
    activePage = page

    const authStatus = await ensureSignedIn(page)
    if (!authStatus.isAuthenticated) {
      await sessionManager.revealPage(page)
      return { success: false, error: authStatus.error }
    }

    await fillPrompt(page, prompt)
    onProgress?.('进入 Create image')
    await clickCreateImage(page)

    const existingImageKeys = await collectCandidateImageKeys(page)

    onProgress?.('等待出图')
    const pendingImage = createPendingImage(prompt, originalDescription)
    pendingImageId = pendingImage.id

    await submitPrompt(page)

    const generatedImage = await getNewGeneratedImage(page, existingImageKeys, 120000)

    onProgress?.('下载图片')
    let imageBuffer = await downloadViaButton(page, context, generatedImage)
    if (!imageBuffer) {
      imageBuffer = await downloadViaSessionFetch(page, generatedImage)
    }

    if (!imageBuffer) {
      const diagnosticPath = await captureDiagnostics(page, 'gemini-download-missing')
      throw new Error(formatDiagnosticError('Gemini 已经出图，但没有找到可用的下载按钮，也无法直接抓取图片资源。', diagnosticPath))
    }

    const savedImage = await saveImage(imageBuffer, { prompt, originalDescription })
    const metadata = readMetadata()
    metadata.images = metadata.images.filter((image: GeneratedImage) => image.id !== pendingImageId)
    writeMetadata(metadata)

    return { success: true, image: savedImage }
  } catch (error) {
    const sessionManager = getChromeSessionManager()
    await sessionManager.revealPage(activePage).catch(() => undefined)
    const diagnosticPath = await captureDiagnostics(activePage, 'gemini-generate-error')
    const message = error instanceof Error ? error.message : '未知错误'

    if (pendingImageId) {
      updateImageStatus(
        pendingImageId,
        'error',
        diagnosticPath ? `${message} 调试截图：${diagnosticPath}` : message
      )
    }

    return {
      success: false,
      error: diagnosticPath ? `${message} 调试截图：${diagnosticPath}` : message
    }
  }
}

export async function closeBrowser(): Promise<void> {
  const sessionManager = getChromeSessionManager()
  await sessionManager.disconnect()
}
