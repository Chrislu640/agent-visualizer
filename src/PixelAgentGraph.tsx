import { useEffect, useRef, useState, useCallback } from 'react'
import type { Agent, SubagentRun, SessionData } from './types'

interface PixelAgent {
  id: string
  name: string
  workspaceX: number
  workspaceY: number
  frame: number
  status: 'idle' | 'working' | 'thinking' | 'happy' | 'angry' | 'love' | 'idea' | 'sleep' | 'cry'
  // Gender
  gender: 'male' | 'female'
  // Face
  hairStyle: number
  hairColor: string
  skinTone: string
  hasGlasses: boolean
  hasHat: boolean
  hatColor: string
  // Clothes
  shirtStyle: number
  shirtColor: string
  pantsStyle: number
  pantsColor: string
  shoeColor: string
}

interface PixelAgentGraphProps {
  agents: Agent[]
  subagentRuns: { [key: string]: SubagentRun }
  sessions: SessionData[]
  selectedAgent: string | null
  onAgentSelect: (agentId: string | null) => void
}

const EMOTION_DURATION = 2000 // 2 seconds
const EMOTION_INTERVAL = 15000 // 15 seconds between emotions
const EMOTION_POP_DURATION = 300 // 300ms for pop animation

const SCALE = 4

// Color palettes
const HAIR_COLORS = ['#1a1a1a', '#3d2314', '#8b4513', '#daa520', '#cd853f', '#2c1810', '#d4a574', '#ff6b35', '#e74c3c', '#9b59b6', '#ff69b4', '#ffd700']
const SKIN_TONES = ['#ffdbac', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffe4c4', '#deb887']
const SHIRT_COLORS = ['#e74c3c', '#3498db', '#2ecc71', '#9b59b6', '#f39c12', '#1abc9c', '#e91e63', '#00bcd4', '#ff5722', '#795548', '#ff69b4', '#87ceeb', '#dda0dd', '#98fb98']
const PANTS_COLORS = ['#2c3e50', '#34495e', '#1a1a1a', '#4a4a4a', '#0d47a1', '#1b5e20', '#3e2723', '#263238', '#8b4513', '#2f4f4f', '#ff69b4', '#9370db']
const SHOE_COLORS = ['#1a1a1a', '#8b4513', '#2c3e50', '#795548', '#000000', '#4a4a4a', '#ff0000', '#ffffff']
const HAT_COLORS = ['#c0392b', '#2980b9', '#27ae60', '#8e44ad', '#d35400', '#16a085', '#f1c40f', '#ff69b4', '#e91e63']

function hashString(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash = hash & hash
  }
  return Math.abs(hash)
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, s: number) {
  ctx.fillStyle = color
  ctx.fillRect(Math.floor(x * s), Math.floor(y * s), Math.ceil(s), Math.ceil(s))
}

// Draw Ragnarok Online style emotion bubble with animation
function drawEmotionBubble(ctx: CanvasRenderingContext2D, x: number, y: number, status: string, animProgress: number) {
  const bubbleX = x  // Center on character
  const baseY = y - 120
  const size = 16

  // Animation: pop up effect
  const scale = animProgress < 0.15 ? animProgress / 0.15 : 1 // Pop in during first 15%
  const bounce = animProgress < 0.15 ? Math.sin(animProgress * Math.PI / 0.15) * 8 : 0
  const bubbleY = baseY - bounce
  const actualSize = size * scale

  if (actualSize < 1) return // Don't draw if too small

  ctx.save()
  ctx.translate(bubbleX, bubbleY)
  ctx.scale(scale, scale)
  ctx.translate(-bubbleX, -bubbleY)

  // Background bubble
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)'
  ctx.strokeStyle = '#333'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(bubbleX, bubbleY, size, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Emotion icon - centered
  ctx.font = '18px Arial'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  switch (status) {
    case 'working':
      ctx.fillText('⚡', bubbleX, bubbleY)
      break
    case 'thinking':
      ctx.fillText('💭', bubbleX, bubbleY)
      break
    case 'happy':
      ctx.fillText('😊', bubbleX, bubbleY)
      break
    case 'angry':
      ctx.fillText('😠', bubbleX, bubbleY)
      break
    case 'love':
      ctx.fillText('❤', bubbleX, bubbleY)
      break
    case 'idea':
      ctx.fillText('💡', bubbleX, bubbleY)
      break
    case 'sleep':
      ctx.fillText('💤', bubbleX, bubbleY)
      break
    case 'cry':
      ctx.fillText('😢', bubbleX, bubbleY)
      break
    default:
      ctx.restore()
      return
  }
  ctx.restore()
}

function drawPixelCharacter(
  ctx: CanvasRenderingContext2D,
  x: number, y: number,
  character: PixelAgent,
  frame: number,
  isSelected: boolean,
  emotionStatus: PixelAgent['status'] | null,
  emotionAnimProgress: number
) {
  const s = SCALE
  const walkOffset = frame === 1 ? 0 : (frame === 0 ? -1 : 1)
  const isFemale = character.gender === 'female'

  const cx = Math.floor(x / SCALE)
  const cy = Math.floor(y / SCALE)

  if (isSelected) {
    ctx.shadowColor = '#00d9ff'
    ctx.shadowBlur = 15
  }

  // ============ HEAD ============
  const headW = isFemale ? 9 : 10
  const headH = 8
  const headX = cx - Math.floor(headW / 2)
  const headY = cy - 22

  // Face
  for (let row = 0; row < headH; row++) {
    for (let col = 0; col < headW; col++) {
      const inHead = (row === 0 && col >= 2 && col <= headW - 3) ||
                     (row >= 1 && row <= headH - 2) ||
                     (row === headH - 1 && col >= 1 && col <= headW - 2)
      if (inHead) {
        px(ctx, headX + col, headY + row, character.skinTone, s)
      }
    }
  }

  // ============ EARS ============
  px(ctx, headX - 1, headY + 3, character.skinTone, s)
  px(ctx, headX - 1, headY + 4, character.skinTone, s)
  px(ctx, headX + headW, headY + 3, character.skinTone, s)
  px(ctx, headX + headW, headY + 4, character.skinTone, s)

  // ============ HAIR ============
  const hairStyles = isFemale ? 10 : 7
  const hairStyle = character.hairStyle % hairStyles

  if (!character.hasHat) {
    for (let col = 1; col < headW - 1; col++) {
      px(ctx, headX + col, headY - 1, character.hairColor, s)
    }

    if (isFemale) {
      switch (hairStyle) {
        case 0: // Long straight
          for (let col = 0; col < headW; col++) {
            px(ctx, headX + col, headY - 1, character.hairColor, s)
            px(ctx, headX + col, headY, character.hairColor, s)
          }
          for (let r = 1; r < 10; r++) {
            px(ctx, headX - 1, headY + r, character.hairColor, s)
            px(ctx, headX + headW, headY + r, character.hairColor, s)
          }
          break
        case 1: // Long wavy
          for (let col = -1; col <= headW; col++) {
            px(ctx, headX + col, headY - 1, character.hairColor, s)
            px(ctx, headX + col, headY, character.hairColor, s)
          }
          for (let r = 1; r < 12; r++) {
            px(ctx, headX - 2, headY + r, character.hairColor, s)
            px(ctx, headX + headW + 1, headY + r, character.hairColor, s)
          }
          break
        case 2: // Ponytail (high)
          for (let col = 1; col < headW - 1; col++) {
            px(ctx, headX + col, headY, character.hairColor, s)
          }
          for (let r = -3; r < 6; r++) {
            px(ctx, headX + headW + 1, headY + r, character.hairColor, s)
          }
          break
        case 3: // Double bun
          for (let col = 1; col < headW - 1; col++) {
            px(ctx, headX + col, headY, character.hairColor, s)
          }
          // Buns
          for (let c = 0; c < 3; c++) {
            for (let r = 0; r < 3; r++) {
              px(ctx, headX + c, headY - 3 - r, character.hairColor, s)
              px(ctx, headX + headW - 3 + c, headY - 3 - r, character.hairColor, s)
            }
          }
          break
        case 4: // Short bob
          for (let col = 0; col < headW; col++) {
            px(ctx, headX + col, headY, character.hairColor, s)
          }
          for (let r = 1; r < 5; r++) {
            px(ctx, headX - 1, headY + r, character.hairColor, s)
            px(ctx, headX + headW, headY + r, character.hairColor, s)
          }
          break
        case 5: // Twin tails
          for (let col = 1; col < headW - 1; col++) {
            px(ctx, headX + col, headY, character.hairColor, s)
          }
          for (let r = 0; r < 7; r++) {
            px(ctx, headX - 2, headY + r, character.hairColor, s)
            px(ctx, headX + headW + 1, headY + r, character.hairColor, s)
          }
          break
        case 6: // Curly
          for (let col = -1; col <= headW; col++) {
            px(ctx, headX + col, headY - 1, character.hairColor, s)
          }
          px(ctx, headX - 2, headY, character.hairColor, s)
          px(ctx, headX + headW + 1, headY, character.hairColor, s)
          px(ctx, headX - 1, headY + 1, character.hairColor, s)
          px(ctx, headX + headW, headY + 1, character.hairColor, s)
          for (let r = 2; r < 8; r++) {
            px(ctx, headX - 2, headY + r, character.hairColor, s)
            px(ctx, headX + headW + 1, headY + r, character.hairColor, s)
          }
          break
        case 7: // Side pony
          for (let col = 0; col < headW; col++) {
            px(ctx, headX + col, headY - 1, character.hairColor, s)
            px(ctx, headX + col, headY, character.hairColor, s)
          }
          for (let r = 0; r < 8; r++) {
            px(ctx, headX - 2, headY + r, character.hairColor, s)
          }
          break
        case 8: // Hime cut
          for (let col = 0; col < headW; col++) {
            px(ctx, headX + col, headY - 1, character.hairColor, s)
            px(ctx, headX + col, headY, character.hairColor, s)
          }
          px(ctx, headX + 2, headY + 1, character.hairColor, s)
          px(ctx, headX + 3, headY + 1, character.hairColor, s)
          px(ctx, headX + headW - 4, headY + 1, character.hairColor, s)
          px(ctx, headX + headW - 3, headY + 1, character.hairColor, s)
          for (let r = 1; r < 10; r++) {
            px(ctx, headX, headY + r, character.hairColor, s)
            px(ctx, headX + headW - 1, headY + r, character.hairColor, s)
          }
          break
        case 9: // Short pixie
          for (let col = 1; col < headW - 1; col++) {
            px(ctx, headX + col, headY - 1, character.hairColor, s)
            px(ctx, headX + col, headY, character.hairColor, s)
          }
          break
      }
    } else {
      switch (hairStyle) {
        case 0: // Short
          for (let col = 1; col < headW - 1; col++) {
            px(ctx, headX + col, headY, character.hairColor, s)
          }
          break
        case 1: // Spiky
          px(ctx, headX + 3, headY - 2, character.hairColor, s)
          px(ctx, headX + 4, headY - 3, character.hairColor, s)
          px(ctx, headX + 5, headY - 2, character.hairColor, s)
          for (let col = 1; col < headW - 1; col++) {
            px(ctx, headX + col, headY, character.hairColor, s)
          }
          break
        case 2: // Long
          for (let col = 0; col < headW; col++) {
            px(ctx, headX + col, headY - 1, character.hairColor, s)
            px(ctx, headX + col, headY, character.hairColor, s)
          }
          for (let r = 1; r < 6; r++) {
            px(ctx, headX, headY + r, character.hairColor, s)
            px(ctx, headX + headW - 1, headY + r, character.hairColor, s)
          }
          break
        case 3: // Curly
          for (let col = -1; col <= headW; col++) {
            px(ctx, headX + col, headY - 1, character.hairColor, s)
          }
          px(ctx, headX - 1, headY, character.hairColor, s)
          px(ctx, headX + headW, headY, character.hairColor, s)
          break
        case 4: // Mohawk
          for (let r = 0; r < 4; r++) {
            px(ctx, headX + 4, headY - 1 - r, character.hairColor, s)
            px(ctx, headX + 5, headY - 1 - r, character.hairColor, s)
          }
          break
        case 5: // Bun
          for (let col = 1; col < headW - 1; col++) {
            px(ctx, headX + col, headY, character.hairColor, s)
          }
          for (let c = 0; c < 3; c++) {
            for (let r = 0; r < 3; r++) {
              px(ctx, headX + 3 + c, headY - 2 - r, character.hairColor, s)
            }
          }
          break
        case 6: // Ponytail
          for (let col = 1; col < headW - 1; col++) {
            px(ctx, headX + col, headY, character.hairColor, s)
          }
          for (let r = 0; r < 4; r++) {
            px(ctx, headX + headW + 1, headY + r, character.hairColor, s)
          }
          break
      }
    }
  }

  // Hat
  if (character.hasHat) {
    for (let col = 1; col < headW - 1; col++) {
      px(ctx, headX + col, headY - 1, character.hatColor, s)
    }
    for (let col = 2; col < headW - 2; col++) {
      px(ctx, headX + col, headY - 2, character.hatColor, s)
    }
  }

  // ============ EYES ============
  const eyeY = headY + 3
  if (isFemale) {
    // Female eyes - bigger with makeup
    // Left eye
    px(ctx, headX + 1, eyeY, '#ffffff', s)
    px(ctx, headX + 2, eyeY, '#ffffff', s)
    px(ctx, headX + 3, eyeY, '#ffffff', s)
    px(ctx, headX + 1, eyeY + 1, '#ffffff', s)
    px(ctx, headX + 2, eyeY + 1, '#000000', s)
    px(ctx, headX + 3, eyeY + 1, '#ffffff', s)
    // Right eye
    px(ctx, headX + headW - 4, eyeY, '#ffffff', s)
    px(ctx, headX + headW - 3, eyeY, '#ffffff', s)
    px(ctx, headX + headW - 2, eyeY, '#ffffff', s)
    px(ctx, headX + headW - 4, eyeY + 1, '#ffffff', s)
    px(ctx, headX + headW - 3, eyeY + 1, '#000000', s)
    px(ctx, headX + headW - 2, eyeY + 1, '#ffffff', s)
    // Eyelashes
    px(ctx, headX + 1, eyeY - 1, '#1a1a1a', s)
    px(ctx, headX + 2, eyeY - 1, '#1a1a1a', s)
    px(ctx, headX + 3, eyeY - 1, '#1a1a1a', s)
    px(ctx, headX + headW - 4, eyeY - 1, '#1a1a1a', s)
    px(ctx, headX + headW - 3, eyeY - 1, '#1a1a1a', s)
    px(ctx, headX + headW - 2, eyeY - 1, '#1a1a1a', s)
    // Blush
    px(ctx, headX, eyeY + 2, '#ffb6c1', s)
    px(ctx, headX + headW - 1, eyeY + 2, '#ffb6c1', s)
  } else {
    // Male eyes
    px(ctx, headX + 1, eyeY, '#ffffff', s)
    px(ctx, headX + 2, eyeY, '#ffffff', s)
    px(ctx, headX + 1, eyeY + 1, '#ffffff', s)
    px(ctx, headX + 2, eyeY + 1, '#000000', s)
    px(ctx, headX + headW - 3, eyeY, '#ffffff', s)
    px(ctx, headX + headW - 2, eyeY, '#ffffff', s)
    px(ctx, headX + headW - 3, eyeY + 1, '#ffffff', s)
    px(ctx, headX + headW - 2, eyeY + 1, '#000000', s)
  }

  // Eyebrows
  px(ctx, headX + 1, headY + 1, '#1a1a1a', s)
  px(ctx, headX + 2, headY + 1, '#1a1a1a', s)
  px(ctx, headX + headW - 3, headY + 1, '#1a1a1a', s)
  px(ctx, headX + headW - 2, headY + 1, '#1a1a1a', s)

  // Mouth
  if (isFemale) {
    // Female - smaller, lipstick
    px(ctx, headX + 4, headY + 6, '#e91e63', s)
  } else {
    px(ctx, headX + 4, headY + 6, '#c0392b', s)
    px(ctx, headX + 5, headY + 6, '#c0392b', s)
  }

  // ============ NECK ============
  const neckY = headY + headH
  px(ctx, headX + 3, neckY, character.skinTone, s)
  px(ctx, headX + 4, neckY, character.skinTone, s)
  if (headW > 8) px(ctx, headX + 5, neckY, character.skinTone, s)

  // ============ BODY ============
  const bodyY = neckY + 1
  const bodyWidth = isFemale ? 7 : 8
  const bodyStartX = cx - Math.floor(bodyWidth / 2)

  const shirtStyle = character.shirtStyle % 6
  const shirtH = isFemale ? 5 : 6

  if (isFemale) {
    // Female tops - more fitted
    switch (shirtStyle) {
      case 0: // Fitted shirt
        for (let row = 0; row < shirtH; row++) {
          const w = row < 2 ? bodyWidth - 1 : bodyWidth
          const sx = row < 2 ? bodyStartX + 1 : bodyStartX
          for (let col = 0; col < w; col++) {
            px(ctx, sx + col, bodyY + row, character.shirtColor, s)
          }
        }
        break
      case 1: // V-neck
        for (let row = 0; row < shirtH; row++) {
          const w = row < 2 ? bodyWidth - row * 2 : bodyWidth - 2
          const startX = row < 2 ? bodyStartX + row + 1 : bodyStartX + 1
          for (let col = 0; col < w; col++) {
            px(ctx, startX + col, bodyY + row, character.shirtColor, s)
          }
        }
        break
      case 2: // Tank top
        for (let row = 1; row < shirtH; row++) {
          for (let col = 1; col < bodyWidth - 1; col++) {
            px(ctx, bodyStartX + col, bodyY + row, character.shirtColor, s)
          }
        }
        break
      case 3: // Dress top
        for (let row = 0; row < shirtH; row++) {
          const w = row === 0 ? bodyWidth - 2 : bodyWidth
          const sx = row === 0 ? bodyStartX + 1 : bodyStartX
          for (let col = 0; col < w; col++) {
            px(ctx, sx + col, bodyY + row, character.shirtColor, s)
          }
        }
        break
      case 4: // Crop top
        for (let row = 0; row < 3; row++) {
          for (let col = 0; col < bodyWidth; col++) {
            px(ctx, bodyStartX + col, bodyY + row, character.shirtColor, s)
          }
        }
        break
      case 5: // Off shoulder
        for (let row = 1; row < shirtH; row++) {
          for (let col = 0; col < bodyWidth; col++) {
            px(ctx, bodyStartX + col, bodyY + row, character.shirtColor, s)
          }
        }
        break
    }
  } else {
    // Male tops
    switch (shirtStyle) {
      case 0: // T-shirt
        for (let row = 0; row < shirtH; row++) {
          for (let col = 0; col < bodyWidth; col++) {
            px(ctx, bodyStartX + col, bodyY + row, character.shirtColor, s)
          }
        }
        break
      case 1: // Collared shirt
        for (let row = 0; row < shirtH; row++) {
          for (let col = 0; col < bodyWidth; col++) {
            px(ctx, bodyStartX + col, bodyY + row, character.shirtColor, s)
          }
        }
        px(ctx, bodyStartX + 3, bodyY, '#ffffff', s)
        px(ctx, bodyStartX + 4, bodyY, '#ffffff', s)
        break
      case 2: // Hoodie
        for (let row = 0; row < shirtH + 1; row++) {
          for (let col = 0; col < bodyWidth; col++) {
            px(ctx, bodyStartX + col, bodyY + row, character.shirtColor, s)
          }
        }
        break
      case 3: // Vest
        for (let row = 0; row < shirtH; row++) {
          for (let col = 1; col < bodyWidth - 1; col++) {
            px(ctx, bodyStartX + col, bodyY + row, character.shirtColor, s)
          }
        }
        break
      case 4: // Jacket
        for (let row = 0; row < shirtH; row++) {
          for (let col = 0; col < bodyWidth; col++) {
            px(ctx, bodyStartX + col, bodyY + row, character.shirtColor, s)
          }
        }
        px(ctx, bodyStartX, bodyY, '#1a1a1a', s)
        px(ctx, bodyStartX + bodyWidth - 1, bodyY, '#1a1a1a', s)
        break
      case 5: // Sweater
        for (let row = 0; row < shirtH + 1; row++) {
          for (let col = 0; col < bodyWidth; col++) {
            px(ctx, bodyStartX + col, bodyY + row, character.shirtColor, s)
          }
        }
        break
    }
  }

  // ============ ARMS ============
  const armY = bodyY + 1
  px(ctx, bodyStartX - 1, armY, character.shirtColor, s)
  px(ctx, bodyStartX - 1, armY + 1, character.shirtColor, s)
  px(ctx, bodyStartX - 1, armY + 2, character.skinTone, s)
  px(ctx, bodyStartX + bodyWidth, armY, character.shirtColor, s)
  px(ctx, bodyStartX + bodyWidth, armY + 1, character.shirtColor, s)
  px(ctx, bodyStartX + bodyWidth, armY + 2, character.skinTone, s)

  // ============ LEGS ============
  const legsY = bodyY + shirtH
  const pantsStyle = character.pantsStyle % 5

  if (isFemale) {
    switch (pantsStyle) {
      case 0: // Skirt
        const skirtW = bodyWidth + 4
        const skirtX = cx - Math.floor(skirtW / 2)
        for (let row = 0; row < 4; row++) {
          for (let col = 0; col < skirtW; col++) {
            px(ctx, skirtX + col, legsY + row, character.pantsColor, s)
          }
        }
        for (let r = 4; r < 6; r++) {
          px(ctx, cx - 2, legsY + r, character.skinTone, s)
          px(ctx, cx - 1, legsY + r, character.skinTone, s)
          px(ctx, cx + 1, legsY + r, character.skinTone, s)
          px(ctx, cx + 2, legsY + r, character.skinTone, s)
        }
        break
      case 1: // Jeans
        for (let row = 0; row < 6; row++) {
          px(ctx, cx - 3, legsY + row, character.pantsColor, s)
          px(ctx, cx - 2, legsY + row, character.pantsColor, s)
          px(ctx, cx + 2, legsY + row, character.pantsColor, s)
          px(ctx, cx + 3, legsY + row, character.pantsColor, s)
        }
        break
      case 2: // Shorts
        for (let row = 0; row < 3; row++) {
          px(ctx, cx - 3, legsY + row, character.pantsColor, s)
          px(ctx, cx - 2, legsY + row, character.pantsColor, s)
          px(ctx, cx + 2, legsY + row, character.pantsColor, s)
          px(ctx, cx + 3, legsY + row, character.pantsColor, s)
        }
        for (let row = 3; row < 6; row++) {
          px(ctx, cx - 2, legsY + row, character.skinTone, s)
          px(ctx, cx - 1, legsY + row, character.skinTone, s)
          px(ctx, cx + 1, legsY + row, character.skinTone, s)
          px(ctx, cx + 2, legsY + row, character.skinTone, s)
        }
        break
      case 3: // Dress
        const dressW = bodyWidth + 6
        for (let row = 0; row < 7; row++) {
          const w = dressW + row
          const dx = cx - Math.floor(w / 2)
          for (let col = 0; col < w; col++) {
            px(ctx, dx + col, legsY + row, character.pantsColor, s)
          }
        }
        break
      case 4: // Leggings
        for (let row = 0; row < 6; row++) {
          px(ctx, cx - 2, legsY + row, character.pantsColor, s)
          px(ctx, cx - 1, legsY + row, character.pantsColor, s)
          px(ctx, cx + 1, legsY + row, character.pantsColor, s)
          px(ctx, cx + 2, legsY + row, character.pantsColor, s)
        }
        break
    }
  } else {
    switch (pantsStyle) {
      case 0: // Regular pants
        for (let row = 0; row < 6; row++) {
          px(ctx, cx - 3, legsY + row, character.pantsColor, s)
          px(ctx, cx - 2, legsY + row, character.pantsColor, s)
          px(ctx, cx + 2, legsY + row, character.pantsColor, s)
          px(ctx, cx + 3, legsY + row, character.pantsColor, s)
        }
        break
      case 1: // Shorts
        for (let row = 0; row < 3; row++) {
          px(ctx, cx - 3, legsY + row, character.pantsColor, s)
          px(ctx, cx - 2, legsY + row, character.pantsColor, s)
          px(ctx, cx + 2, legsY + row, character.pantsColor, s)
          px(ctx, cx + 3, legsY + row, character.pantsColor, s)
        }
        for (let row = 3; row < 6; row++) {
          px(ctx, cx - 3, legsY + row, character.skinTone, s)
          px(ctx, cx - 2, legsY + row, character.skinTone, s)
          px(ctx, cx + 2, legsY + row, character.skinTone, s)
          px(ctx, cx + 3, legsY + row, character.skinTone, s)
        }
        break
      case 2: // Cargo pants
        for (let row = 0; row < 6; row++) {
          px(ctx, cx - 4, legsY + row, character.pantsColor, s)
          px(ctx, cx - 3, legsY + row, character.pantsColor, s)
          px(ctx, cx - 2, legsY + row, character.pantsColor, s)
          px(ctx, cx + 2, legsY + row, character.pantsColor, s)
          px(ctx, cx + 3, legsY + row, character.pantsColor, s)
          px(ctx, cx + 4, legsY + row, character.pantsColor, s)
        }
        break
      case 3: // Sweatpants
        for (let row = 0; row < 6; row++) {
          px(ctx, cx - 3, legsY + row, character.pantsColor, s)
          px(ctx, cx - 2, legsY + row, character.pantsColor, s)
          px(ctx, cx - 1, legsY + row, character.pantsColor, s)
          px(ctx, cx + 1, legsY + row, character.pantsColor, s)
          px(ctx, cx + 2, legsY + row, character.pantsColor, s)
          px(ctx, cx + 3, legsY + row, character.pantsColor, s)
        }
        break
      case 4: // Jeans
        for (let row = 0; row < 6; row++) {
          px(ctx, cx - 3, legsY + row, character.pantsColor, s)
          px(ctx, cx - 2, legsY + row, character.pantsColor, s)
          px(ctx, cx + 2, legsY + row, character.pantsColor, s)
          px(ctx, cx + 3, legsY + row, character.pantsColor, s)
        }
        break
    }
  }

  // ============ FEET ============
  const feetY = legsY + 6
  px(ctx, cx - 3, feetY + walkOffset, character.shoeColor, s)
  px(ctx, cx - 2, feetY + walkOffset, character.shoeColor, s)
  px(ctx, cx + 2, feetY - walkOffset, character.shoeColor, s)
  px(ctx, cx + 3, feetY - walkOffset, character.shoeColor, s)

  // ============ DESK & COMPUTER ============
  const deskY = feetY - 2
  const deskW = 18
  const deskX = cx - 9

  // Desk top (wider)
  for (let col = 0; col < deskW; col++) {
    px(ctx, deskX + col, deskY, '#5d4e37', s)
    px(ctx, deskX + col, deskY + 1, '#6b5b45', s)
  }
  // Desk legs
  px(ctx, deskX, deskY + 2, '#4a3f2f', s)
  px(ctx, deskX, deskY + 3, '#4a3f2f', s)
  px(ctx, deskX, deskY + 4, '#4a3f2f', s)
  px(ctx, deskX + deskW - 1, deskY + 2, '#4a3f2f', s)
  px(ctx, deskX + deskW - 1, deskY + 3, '#4a3f2f', s)
  px(ctx, deskX + deskW - 1, deskY + 4, '#4a3f2f', s)

  // Monitor (偏右，在人物右侧)
  const monX = cx + 2  // Monitor on the right side
  const monY = deskY - 10
  // Monitor frame
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 12; col++) {
      if (row === 0 || row === 8 || col === 0 || col === 11) {
        px(ctx, monX + col, monY + row, '#1a1a1a', s)
      } else {
        // Screen with glow effect
        const isGlow = row >= 2 && row <= 6 && col >= 2 && col <= 9
        px(ctx, monX + col, monY + row, isGlow ? '#0af' : '#0066aa', s)
      }
    }
  }
  // Screen content (code lines)
  px(ctx, monX + 2, monY + 2, '#00ff88', s)
  px(ctx, monX + 3, monY + 2, '#00ff88', s)
  px(ctx, monX + 4, monY + 2, '#00ff88', s)
  px(ctx, monX + 5, monY + 2, '#00ff88', s)
  px(ctx, monX + 2, monY + 3, '#ffffff', s)
  px(ctx, monX + 3, monY + 3, '#ffffff', s)
  px(ctx, monX + 4, monY + 3, '#ffffff', s)
  px(ctx, monX + 5, monY + 3, '#ffffff', s)
  px(ctx, monX + 6, monY + 3, '#ffffff', s)
  px(ctx, monX + 2, monY + 4, '#ff6b6b', s)
  px(ctx, monX + 3, monY + 4, '#ff6b6b', s)
  px(ctx, monX + 4, monY + 4, '#ff6b6b', s)
  px(ctx, monX + 5, monY + 4, '#ff6b6b', s)
  px(ctx, monX + 6, monY + 4, '#ff6b6b', s)
  px(ctx, monX + 7, monY + 4, '#ff6b6b', s)
  px(ctx, monX + 2, monY + 5, '#00ff88', s)
  px(ctx, monX + 3, monY + 5, '#00ff88', s)
  px(ctx, monX + 4, monY + 5, '#00ff88', s)
  px(ctx, monX + 2, monY + 6, '#ffd700', s)
  px(ctx, monX + 3, monY + 6, '#ffd700', s)
  px(ctx, monX + 4, monY + 6, '#ffd700', s)
  px(ctx, monX + 5, monY + 6, '#ffd700', s)

  // Monitor stand
  px(ctx, monX + 4, monY + 9, '#1a1a1a', s)
  px(ctx, monX + 5, monY + 9, '#1a1a1a', s)
  px(ctx, monX + 6, monY + 9, '#1a1a1a', s)
  px(ctx, monX + 7, monY + 9, '#1a1a1a', s)
  px(ctx, monX + 3, monY + 10, '#1a1a1a', s)
  px(ctx, monX + 4, monY + 10, '#1a1a1a', s)
  px(ctx, monX + 5, monY + 10, '#1a1a1a', s)
  px(ctx, monX + 6, monY + 10, '#1a1a1a', s)
  px(ctx, monX + 7, monY + 10, '#1a1a1a', s)
  px(ctx, monX + 8, monY + 10, '#1a1a1a', s)

  // Keyboard (在人物前方偏右)
  const kbX = cx - 1
  const kbY = deskY - 1
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 9; col++) {
      px(ctx, kbX + col, kbY + row, '#2a2a2a', s)
    }
  }
  // Keyboard keys
  for (let col = 1; col < 8; col++) {
    px(ctx, kbX + col, kbY, '#444', s)
    px(ctx, kbX + col, kbY + 1, '#444', s)
  }

  // Mouse
  px(ctx, kbX + 10, kbY, '#2a2a2a', s)
  px(ctx, kbX + 10, kbY + 1, '#2a2a2a', s)
  px(ctx, kbX + 10, kbY + 2, '#333', s)

  // Coffee mug (在左侧，不遮挡人)
  px(ctx, deskX + 2, deskY - 3, '#e74c3c', s)
  px(ctx, deskX + 2, deskY - 2, '#e74c3c', s)
  px(ctx, deskX + 2, deskY - 1, '#c0392b', s)
  px(ctx, deskX + 3, deskY - 3, '#e74c3c', s)
  px(ctx, deskX + 3, deskY - 2, '#8b4513', s)
  px(ctx, deskX + 3, deskY - 1, '#e74c3c', s)
  px(ctx, deskX + 4, deskY - 3, '#e74c3c', s)
  px(ctx, deskX + 4, deskY - 2, '#e74c3c', s)
  px(ctx, deskX + 4, deskY - 1, '#c0392b', s)
  // Mug handle
  px(ctx, deskX + 5, deskY - 2, '#e74c3c', s)

  ctx.shadowBlur = 0

  // Draw emotion bubble (Ragnarok style) with animation
  if (emotionStatus) {
    drawEmotionBubble(ctx, x, y, emotionStatus, emotionAnimProgress)
  }
}

function PixelAgentGraph({ agents, subagentRuns, sessions, selectedAgent, onAgentSelect }: PixelAgentGraphProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [pixelAgents, setPixelAgents] = useState<PixelAgent[]>([])
  const animationRef = useRef<number>(0)
  const [canvasReady, setCanvasReady] = useState(false)
  const frameCountRef = useRef(0)
  const dprRef = useRef<number>(1)
  const emotionStatesRef = useRef<Map<string, { status: PixelAgent['status'], showTime: number }>>(new Map())

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const container = canvas.parentElement
    if (!container) return

    const handleResize = () => {
      const newWidth = container.clientWidth
      const newHeight = container.clientHeight
      if (newWidth > 0 && newHeight > 0) {
        const dpr = window.devicePixelRatio || 1
        dprRef.current = dpr
        canvas.width = newWidth * dpr
        canvas.height = newHeight * dpr
        canvas.style.width = newWidth + 'px'
        canvas.style.height = newHeight + 'px'
        setCanvasReady(true)
      }
    }

    const timer = setTimeout(handleResize, 50)
    window.addEventListener('resize', handleResize)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('resize', handleResize)
    }
  }, [])

  useEffect(() => {
    if (!canvasReady) return

    const canvas = canvasRef.current
    if (!canvas) return

    const dpr = dprRef.current
    const width = (canvas.width || 800) / dpr
    const height = (canvas.height || 600) / dpr

    const cols = Math.ceil(Math.sqrt(agents.length))
    const rows = Math.ceil(agents.length / cols)
    const cellWidth = width / (cols + 1)
    const cellHeight = height / (rows + 1)

    // About half female
    const totalFemale = Math.max(4, Math.floor(agents.length / 2))
    const femaleIndices = new Set<number>()
    for (let i = 0; i < totalFemale && i < agents.length; i++) {
      femaleIndices.add(i * 2 % agents.length)
    }

    const statuses: PixelAgent['status'][] = ['idle', 'working', 'thinking', 'happy', 'angry', 'love', 'idea', 'sleep', 'cry']

    const newAgents: PixelAgent[] = agents.map((agent, index) => {
      const col = index % cols
      const row = Math.floor(index / cols)
      const hash = hashString(agent.id)
      const isFemale = femaleIndices.has(index)

      return {
        id: agent.id,
        name: agent.name,
        workspaceX: cellWidth * (col + 1),
        workspaceY: cellHeight * (row + 1),
        frame: 0,
        status: statuses[hash % statuses.length],
        gender: isFemale ? 'female' : 'male',
        hairStyle: hash % (isFemale ? 10 : 7),
        hairColor: HAIR_COLORS[hash % HAIR_COLORS.length],
        skinTone: SKIN_TONES[(hash * 7) % SKIN_TONES.length],
        hasGlasses: (hash % 5) === 0,
        hasHat: (hash % 8) === 0,
        hatColor: HAT_COLORS[(hash * 17) % HAT_COLORS.length],
        shirtStyle: hash % 6,
        shirtColor: SHIRT_COLORS[(hash * 11) % SHIRT_COLORS.length],
        pantsStyle: hash % 5,
        pantsColor: PANTS_COLORS[(hash * 13) % PANTS_COLORS.length],
        shoeColor: SHOE_COLORS[hash % SHOE_COLORS.length],
      }
    })

    setPixelAgents(newAgents)

    // Initialize emotion states with random delays
    const now = Date.now()
    const emotions: PixelAgent['status'][] = ['happy', 'angry', 'love', 'idea', 'sleep', 'cry', 'thinking', 'working']
    newAgents.forEach((agent, index) => {
      // Stagger initial emotions: each agent gets a different start time
      const initialDelay = (index * 3000) + Math.random() * 5000 // 0-5s + 3s per agent
      const randomEmotion = emotions[Math.floor(Math.random() * emotions.length)]
      emotionStatesRef.current.set(agent.id, {
        status: randomEmotion,
        showTime: now + initialDelay
      })
    })
  }, [agents, canvasReady])

  const render = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = dprRef.current

    // Reset transform and clear
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.scale(dpr, dpr)

    const width = canvas.width / dpr
    const height = canvas.height / dpr

    ctx.imageSmoothingEnabled = false
    // Clear to transparent - CSS provides the background
    ctx.clearRect(0, 0, width, height)

    // Subtle warm grid
    ctx.strokeStyle = 'rgba(180,160,140,0.15)'
    ctx.lineWidth = 1
    const gridSize = 60
    for (let x = 0; x < width; x += gridSize) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, height)
      ctx.stroke()
    }
    for (let y = 0; y < height; y += gridSize) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(width, y)
      ctx.stroke()
    }

    frameCountRef.current++
    const animFrame = Math.floor(frameCountRef.current / 20) % 3
    const now = Date.now()

    const sortedAgents = [...pixelAgents].sort((a, b) => a.workspaceY - b.workspaceY)

    sortedAgents.forEach(agent => {
      // Handle emotion timing
      const emotionState = emotionStatesRef.current.get(agent.id)
      let showEmotion = false
      let currentStatus: PixelAgent['status'] | null = null
      let animProgress = 1

      if (emotionState) {
        const elapsed = now - emotionState.showTime

        if (elapsed >= 0 && elapsed < EMOTION_DURATION) {
          // Currently showing emotion
          showEmotion = true
          currentStatus = emotionState.status
          animProgress = Math.min(1, elapsed / EMOTION_POP_DURATION)
        } else if (elapsed >= EMOTION_DURATION + EMOTION_INTERVAL) {
          // Time for next emotion
          const emotions: PixelAgent['status'][] = ['happy', 'angry', 'love', 'idea', 'sleep', 'cry', 'thinking', 'working']
          const randomEmotion = emotions[Math.floor(Math.random() * emotions.length)]
          emotionStatesRef.current.set(agent.id, {
            status: randomEmotion,
            showTime: now
          })
          showEmotion = true
          currentStatus = randomEmotion
          animProgress = 0
        }
      }

      drawPixelCharacter(ctx, agent.workspaceX, agent.workspaceY, agent, animFrame, agent.id === selectedAgent, showEmotion ? currentStatus : null, showEmotion && currentStatus ? animProgress : 1)

      const nameY = agent.workspaceY + 42
      ctx.fillStyle = 'rgba(255,250,240,0.9)'
      ctx.fillRect(agent.workspaceX - 50, nameY, 100, 22)
      ctx.strokeStyle = agent.id === selectedAgent ? '#c9a87c' : '#9cb8a0'
      ctx.lineWidth = agent.id === selectedAgent ? 2 : 1
      ctx.strokeRect(agent.workspaceX - 50, nameY, 100, 22)
      ctx.fillStyle = agent.id === selectedAgent ? '#8a6a40' : '#5a7a5a'
      ctx.font = 'bold 13px -apple-system, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(agent.name.slice(0, 10), agent.workspaceX, nameY + 11)
    })

    const sessionToAgent = new Map<string, string>()
    sessions.forEach(s => sessionToAgent.set(s.file, s.agentId))

    Object.values(subagentRuns).forEach(run => {
      const parentAgentId = sessionToAgent.get(run.controllerSessionKey)
      const childAgentId = sessionToAgent.get(run.childSessionKey)
      const parentAgent = parentAgentId ? pixelAgents.find(a => a.id === parentAgentId) : null
      const childAgent = childAgentId ? pixelAgents.find(a => a.id === childAgentId) : null

      if (parentAgent && childAgent) {
        const dashOffset = Date.now() / 50
        ctx.strokeStyle = 'rgba(201,168,124,0.6)'
        ctx.lineWidth = 2
        ctx.setLineDash([10, 5])
        ctx.lineDashOffset = -dashOffset
        ctx.beginPath()
        ctx.moveTo(parentAgent.workspaceX, parentAgent.workspaceY - 30)
        ctx.lineTo(childAgent.workspaceX, childAgent.workspaceY - 30)
        ctx.stroke()
        ctx.setLineDash([])
      }
    })

    animationRef.current = requestAnimationFrame(render)
  }, [pixelAgents, subagentRuns, sessions, selectedAgent])

  useEffect(() => {
    if (!canvasReady) return
    animationRef.current = requestAnimationFrame(render)
    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current)
    }
  }, [render, canvasReady])

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return

    const rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top

    // 点击检测：包含整个小人和工牌区域
    // 小人范围：x±60, y-70 到 y+20
    // 工牌范围：x±50, y+55 到 y+77
    const clickedAgent = pixelAgents.find(agent => {
      const ax = agent.workspaceX
      const ay = agent.workspaceY

      // 检测是否在小人区域内（矩形检测）
      const inCharacter = x >= ax - 60 && x <= ax + 60 && y >= ay - 70 && y <= ay + 20

      // 检测是否在工牌区域内
      const inNameTag = x >= ax - 50 && x <= ax + 50 && y >= ay + 55 && y <= ay + 77

      return inCharacter || inNameTag
    })

    if (clickedAgent) onAgentSelect(clickedAgent.id)
    else onAgentSelect(null) // 点击空白处取消选中
  }

  return (
    <canvas ref={canvasRef} className="pixel-canvas" onClick={handleClick} style={{ cursor: 'pointer' }} />
  )
}

export default PixelAgentGraph