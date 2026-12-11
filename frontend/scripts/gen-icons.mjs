// Generates PWA icons (PNG) without external deps: dark bg + ascending bars.
import { deflateSync } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons')
mkdirSync(outDir, { recursive: true })

const crcTable = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
const crc32 = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}

function makePng(size, maskable) {
  const px = Buffer.alloc(size * size * 4)
  const bg = [0x0b, 0x0e, 0x13]
  const accent = [0x4f, 0x8c, 0xff]
  const accent2 = [0x22, 0xd3, 0xee]
  const safe = maskable ? 0.2 : 0.08 // maskable keeps content inside 80% safe zone

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      px[i] = bg[0]; px[i + 1] = bg[1]; px[i + 2] = bg[2]; px[i + 3] = 255
    }
  }

  // rounded-rect clip for non-maskable; maskable = full bleed square
  const r = maskable ? 0 : size * 0.18
  const inRound = (x, y) => {
    if (maskable) return true
    const cx = Math.min(Math.max(x, r), size - r)
    const cy = Math.min(Math.max(y, r), size - r)
    const dx = x - cx, dy = y - cy
    return dx * dx + dy * dy <= r * r || (x >= r && x <= size - r) || (y >= r && y <= size - r)
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      if (!inRound(x + 0.5, y + 0.5)) px[i + 3] = 0
    }
  }

  // three ascending bars (progress motif), centered in safe area
  const cx = size / 2
  const base = size * (maskable ? 0.78 : 0.82)
  const heights = [0.22, 0.38, 0.56].map((f) => size * f)
  const widths = [0.09, 0.09, 0.09].map((f) => size * f)
  const gap = size * 0.045
  const totalW = widths[0] * 3 + gap * 2
  let bx = cx - totalW / 2
  heights.forEach((h, bi) => {
    const col = bi === 2 ? accent2 : accent
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < widths[bi]; x++) {
        const sx = Math.floor(bx + x)
        const sy = Math.floor(base - h + y)
        if (sx < 0 || sy < 0 || sx >= size || sy >= size) continue
        const i = (sy * size + sx) * 4
        if (px[i + 3] === 0) continue
        // round bar tops slightly
        px[i] = col[0]; px[i + 1] = col[1]; px[i + 2] = col[2]
      }
    }
    bx += widths[bi] + gap
  })

  // baseline
  const lineY = Math.floor(base)
  for (let x = Math.floor(cx - totalW / 2); x < cx + totalW / 2; x++) {
    for (let t = 0; t < Math.max(2, size * 0.008); t++) {
      const sy = lineY + t
      if (sy >= size) break
      const i = (sy * size + x) * 4
      if (px[i + 3] === 0) continue
      px[i] = accent[0]; px[i + 1] = accent[1]; px[i + 2] = accent[2]
    }
  }

  const raw = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

for (const [name, size, maskable] of [
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['icon-maskable-512.png', 512, true],
]) {
  writeFileSync(join(outDir, name), makePng(size, maskable))
  console.log('wrote', name)
}
