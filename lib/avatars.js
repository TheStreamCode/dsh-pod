import { createHash } from 'node:crypto'
import { readFile, realpath, stat } from 'node:fs/promises'
import { isAbsolute, relative, resolve } from 'node:path'
import { ExpertsError } from './errors.js'

export const AVATAR_TYPES = Object.freeze({
  svg: { mime: 'image/svg+xml', ext: 'svg' },
  png: { mime: 'image/png', ext: 'png' },
  jpeg: { mime: 'image/jpeg', ext: 'jpg' },
  webp: { mime: 'image/webp', ext: 'webp' },
})

const MIME_TO_EXT = new Map(Object.values(AVATAR_TYPES).map(item => [item.mime, item.ext]))
export const AVATAR_MIMES = new Set(MIME_TO_EXT.keys())

export function extensionForMime(mime) {
  const ext = MIME_TO_EXT.get(mime)
  if (ext === undefined) throw new ExpertsError('unsupported-media', 'Avatars must be SVG, PNG, JPEG or WebP images.', 415)
  return ext
}

export function mimeForExtension(ext) {
  for (const item of Object.values(AVATAR_TYPES)) if (item.ext === ext) return item.mime
  return undefined
}

export function digestBytes(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

/**
 * Decode CSS backslash escapes so a style block cannot spell a keyword or URL
 * that the literal checks below would miss, for example `@\69 mport` or
 * `url(\68 ttps://…)`. This follows the CSS escape rules: one to six hex
 * digits with an optional trailing whitespace, a backslash-newline line
 * continuation, or a backslash escaping the next character.
 */
export function decodeCssEscapes(text) {
  return String(text).replace(
    /\\(?:([0-9a-fA-F]{1,6})(?:[ \t\n\f]|\r\n?)?|(\r\n|[\n\r\f])|([\s\S]))/g,
    (match, hex, newline, literal) => {
      if (hex !== undefined) {
        let code = Number.parseInt(hex, 16)
        if (!Number.isFinite(code) || code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) code = 0xfffd
        return String.fromCodePoint(code)
      }
      if (newline !== undefined) return ''
      return literal
    },
  )
}

function hashNumber(text) {
  return parseInt(createHash('sha256').update(text).digest('hex').slice(0, 8), 16)
}

function escapeXml(text) {
  return String(text).replace(/[<>&"']/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[ch])
}

function initials(name) {
  const words = String(name ?? '').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return 'EX'
  if (words.length === 1) return [...words[0]].slice(0, 2).join('').toUpperCase()
  return ([...words[0]][0] + [...words[words.length - 1]][0]).toUpperCase()
}

const PALETTES = [
  ['#163a5f', '#2f7f93', '#b8e8e2', '#f8fafc'],
  ['#3b214e', '#9a4f9f', '#f3b6cf', '#fff7fb'],
  ['#233b2b', '#5e9d68', '#d9efb9', '#f8fcf3'],
  ['#4a2618', '#c36a3b', '#ffd7a8', '#fffaf3'],
  ['#1e2b52', '#5168c9', '#b9c8ff', '#f7f8ff'],
  ['#3a3320', '#9b813d', '#f3dfa3', '#fffdf5'],
  ['#143b3c', '#2d8a86', '#a7e5d8', '#f2fffc'],
  ['#42233b', '#b15378', '#ffc3d7', '#fff7fa'],
]

/**
 * Draw an original, deterministic portrait tile. The output is plain SVG with
 * no external references, scripts, or user-controlled markup.
 */
export function generateAvatarSvg({ id, name }) {
  const seed = hashNumber(`${id}:${name}`)
  const palette = PALETTES[seed % PALETTES.length]
  const variant = seed % 4
  const [deep, mid, light, ink] = palette
  const text = escapeXml(initials(name))
  const rings = []
  if (variant === 0) {
    rings.push(`<circle cx="128" cy="52" r="58" fill="${light}" opacity=".88"/>`)
    rings.push(`<circle cx="38" cy="134" r="36" fill="${mid}" opacity=".82"/>`)
  } else if (variant === 1) {
    rings.push(`<path d="M0 154 C58 98 98 178 160 108 L160 160 L0 160 Z" fill="${light}" opacity=".86"/>`)
    rings.push(`<circle cx="128" cy="42" r="28" fill="${mid}" opacity=".9"/>`)
  } else if (variant === 2) {
    rings.push(`<rect x="-22" y="94" width="204" height="68" rx="34" fill="${light}" opacity=".82" transform="rotate(-12 80 128)"/>`)
    rings.push(`<circle cx="131" cy="42" r="17" fill="${mid}"/>`)
  } else {
    rings.push(`<path d="M18 20 L92 0 L142 38 L110 88 L32 78 Z" fill="${light}" opacity=".78"/>`)
    rings.push(`<circle cx="138" cy="128" r="34" fill="${mid}" opacity=".82"/>`)
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" role="img" aria-label="${escapeXml(name)} avatar">`,
    '<defs>',
    `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${deep}"/><stop offset="1" stop-color="${mid}"/></linearGradient>`,
    '<clipPath id="clip"><rect width="160" height="160" rx="80"/></clipPath>',
    '</defs>',
    '<g clip-path="url(#clip)">',
    '<rect width="160" height="160" fill="url(#g)"/>',
    ...rings,
    `<text x="80" y="101" text-anchor="middle" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="54" font-weight="700" letter-spacing="-2" fill="${ink}">${text}</text>`,
    '</g>',
    '</svg>',
  ].join('')
}

/**
 * Detect supported image bytes without trusting a file name or request header.
 */
export function sniffImage(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 4) return undefined
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return 'image/png'
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  const prefix = bytes.subarray(0, Math.min(bytes.length, 4096)).toString('utf8').replace(/^\uFEFF/, '').trimStart()
  if (prefix.startsWith('<')) {
    const text = bytes.toString('utf8').replace(/^\uFEFF/, '')
    const withoutProlog = text.replace(/^\s*(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*/i, '')
    if (/^<svg(?:\s|>)/i.test(withoutProlog) && /<\/svg>\s*$/i.test(text)) return 'image/svg+xml'
  }
  return undefined
}

export function validateImageBytes(bytes, limits) {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) throw new ExpertsError('empty-avatar', 'The avatar file is empty.')
  const mime = sniffImage(bytes)
  if (mime === undefined) throw new ExpertsError('unsupported-media', 'Avatars must be valid SVG, PNG, JPEG or WebP images.', 415)
  if (mime === 'image/svg+xml') {
    if (bytes.length > limits.maxSvgBytes) throw new ExpertsError('avatar-too-large', `SVG avatars must be at most ${Math.floor(limits.maxSvgBytes / 1024)} KiB.`, 413)
    const text = bytes.toString('utf8')
    // CSS can escape any character, so screen the raw document and a decoded
    // copy. These checks are a best-effort denylist; the sandboxed Blob image
    // context in the browser is the real barrier.
    for (const candidate of [text, decodeCssEscapes(text)]) {
      if (/<!DOCTYPE|<!ENTITY|<script\b|<foreignObject\b|\son[a-z]+\s*=|javascript:|data:text\/html/i.test(candidate)) {
        throw new ExpertsError('unsafe-svg', 'This SVG contains active content that cannot be used as an avatar.', 415)
      }
      const external = [...candidate.matchAll(/\b(?:href|src)\s*=\s*["']\s*([^"']+)["']/gi)].map(m => m[1].trim())
      if (external.some(url => /^(?:https?:)?\/\//i.test(url) || /^javascript:/i.test(url))) {
        throw new ExpertsError('unsafe-svg', 'SVG avatars cannot load external resources.', 415)
      }
      const cssReferences = [...candidate.matchAll(/url\(\s*['"]?\s*([^'")\s]+)/gi)].map(m => m[1].trim())
      if (cssReferences.some(url => /^(?:https?:)?\/\//i.test(url) || /^javascript:/i.test(url))) {
        throw new ExpertsError('unsafe-svg', 'SVG avatars cannot load external resources.', 415)
      }
      if (/@import\b/i.test(candidate)) {
        throw new ExpertsError('unsafe-svg', 'SVG avatars cannot load external resources.', 415)
      }
    }
  } else if (bytes.length > limits.maxRasterBytes) {
    throw new ExpertsError('avatar-too-large', `Raster avatars must be at most ${Math.floor(limits.maxRasterBytes / (1024 * 1024))} MiB.`, 413)
  }
  return mime
}

export function avatarForStoredBytes(bytes, source, limits) {
  const mime = validateImageBytes(bytes, limits)
  const assetId = digestBytes(bytes)
  return { bytes, mime, assetId, ext: extensionForMime(mime), bytesCount: bytes.length, source }
}

export function isInsideDirectory(root, target) {
  const rel = relative(root, target)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

/**
 * Read one avatar from the session workspace. Absolute paths are accepted only
 * when their real target remains inside that workspace.
 */
export async function readAvatarFromWorkspace(filePath, cwd, maxBytes) {
  if (typeof filePath !== 'string' || filePath.trim().length === 0) throw new ExpertsError('missing-avatar-path', 'avatar_path must be a non-empty path inside the workspace.')
  if (typeof cwd !== 'string' || cwd.trim().length === 0) throw new ExpertsError('no-workspace', 'This session has no workspace directory for reading an avatar file.')
  let rootReal
  let targetReal
  try {
    rootReal = await realpath(resolve(cwd))
    targetReal = await realpath(resolve(cwd, filePath.trim()))
  } catch {
    throw new ExpertsError('avatar-not-found', 'The avatar file could not be found in this workspace.', 404)
  }
  if (!isInsideDirectory(rootReal, targetReal)) throw new ExpertsError('avatar-outside-workspace', 'The avatar file must be inside the current workspace.', 403)
  const info = await stat(targetReal)
  if (!info.isFile()) throw new ExpertsError('avatar-not-file', 'The avatar path must name a regular file.')
  if (info.size > maxBytes) throw new ExpertsError('avatar-too-large', 'The avatar file is larger than the configured limit.', 413)
  try {
    return await readFile(targetReal)
  } catch {
    throw new ExpertsError('avatar-unreadable', 'The avatar file could not be read.', 400)
  }
}
