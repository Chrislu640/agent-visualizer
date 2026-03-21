// 图片存储管理模块
import { join } from 'path'
import fs from 'fs'
import os from 'os'
import { randomUUID } from 'crypto'

const IMAGES_DIR = join(os.homedir(), '.openclaw', 'generated-images')
const METADATA_FILE = join(IMAGES_DIR, 'images.json')

export interface GeneratedImage {
  id: string
  prompt: string
  originalDescription: string
  filePath: string
  createdAt: number
  status: 'generating' | 'complete' | 'error'
  error?: string
}

interface ImageMetadata {
  images: GeneratedImage[]
}

// 确保目录存在
function ensureDirectory(): void {
  if (!fs.existsSync(IMAGES_DIR)) {
    fs.mkdirSync(IMAGES_DIR, { recursive: true })
  }
}

// 读取元数据
export function readMetadata(): ImageMetadata {
  ensureDirectory()
  try {
    if (fs.existsSync(METADATA_FILE)) {
      const content = fs.readFileSync(METADATA_FILE, 'utf-8')
      return JSON.parse(content)
    }
  } catch (error) {
    console.error('Failed to read image metadata:', error)
  }
  return { images: [] }
}

// 写入元数据
export function writeMetadata(metadata: ImageMetadata): void {
  ensureDirectory()
  try {
    fs.writeFileSync(METADATA_FILE, JSON.stringify(metadata, null, 2))
  } catch (error) {
    console.error('Failed to write image metadata:', error)
  }
}

// 清理文件名（移除特殊字符）
function sanitizeFileName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 50)
}

// 保存图片
export async function saveImage(
  buffer: Buffer,
  metadata: {
    prompt: string
    originalDescription: string
  }
): Promise<GeneratedImage> {
  const id = randomUUID()
  const timestamp = Date.now()
  const sanitizedPrompt = sanitizeFileName(metadata.prompt)
  const fileName = `${timestamp}_${sanitizedPrompt}.png`
  const filePath = join(IMAGES_DIR, fileName)

  ensureDirectory()

  // 保存图片文件
  fs.writeFileSync(filePath, buffer)

  // 创建元数据记录
  const imageRecord: GeneratedImage = {
    id,
    prompt: metadata.prompt,
    originalDescription: metadata.originalDescription,
    filePath,
    createdAt: timestamp,
    status: 'complete'
  }

  // 更新元数据文件
  const meta = readMetadata()
  meta.images.unshift(imageRecord) // 新图片放在前面
  writeMetadata(meta)

  return imageRecord
}

// 获取图片列表
export function listImages(): GeneratedImage[] {
  const meta = readMetadata()
  return meta.images
}

// 删除图片
export function deleteImage(id: string): { success: boolean; error?: string } {
  try {
    const meta = readMetadata()
    const imageIndex = meta.images.findIndex(img => img.id === id)

    if (imageIndex === -1) {
      return { success: false, error: '图片不存在' }
    }

    const image = meta.images[imageIndex]

    // 删除图片文件
    if (fs.existsSync(image.filePath)) {
      fs.unlinkSync(image.filePath)
    }

    // 从元数据中移除
    meta.images.splice(imageIndex, 1)
    writeMetadata(meta)

    return { success: true }
  } catch (error) {
    console.error('Failed to delete image:', error)
    return { success: false, error: String(error) }
  }
}

// 更新图片状态
export function updateImageStatus(
  id: string,
  status: 'generating' | 'complete' | 'error',
  error?: string
): void {
  const meta = readMetadata()
  const image = meta.images.find(img => img.id === id)

  if (image) {
    image.status = status
    if (error) {
      image.error = error
    }
    writeMetadata(meta)
  }
}

// 创建生成中的记录
export function createPendingImage(
  prompt: string,
  originalDescription: string
): GeneratedImage {
  const id = randomUUID()
  const timestamp = Date.now()

  const imageRecord: GeneratedImage = {
    id,
    prompt,
    originalDescription,
    filePath: '', // 生成完成后再设置
    createdAt: timestamp,
    status: 'generating'
  }

  const meta = readMetadata()
  meta.images.unshift(imageRecord)
  writeMetadata(meta)

  return imageRecord
}

// 获取图片文件
export function getImageBuffer(id: string): Buffer | null {
  const meta = readMetadata()
  const image = meta.images.find(img => img.id === id)

  if (!image || !image.filePath || !fs.existsSync(image.filePath)) {
    return null
  }

  return fs.readFileSync(image.filePath)
}

// 获取图片存储目录
export function getImagesDirectory(): string {
  return IMAGES_DIR
}
