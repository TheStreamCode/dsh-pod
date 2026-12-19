import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export const GAZE_PACK_SIZE = 32
export const GAZE_PACK_SOURCE = 'https://www.dicebear.com/styles/gaze-3d/'
export const GAZE_PACK_LICENSE = 'CC0 1.0'

const cache = new Map()

/**
 * Stable fallback choice when an older record has no stored Gaze variant.
 */
export function gazeVariantFor(id, name = '') {
  const digest = createHash('sha256').update(`${id}:${name}`).digest()
  return digest.readUInt32BE(0) % GAZE_PACK_SIZE
}

export function normalizeGazeVariant(value, fallback) {
  return Number.isInteger(value) && value >= 0 && value < GAZE_PACK_SIZE ? value : fallback
}

export function gazeAssetFile(variant) {
  return `gaze-3d-${String(variant + 1).padStart(2, '0')}.svg`
}

/**
 * Read one bundled Gaze 3D SVG. The pack is generated offline from the CC0
 * DiceBear style and shipped with the plugin, so runtime needs no network or
 * DiceBear code dependency.
 */
export async function loadGazeAvatar(assetsDir, variant) {
  if (typeof assetsDir !== 'string' || assetsDir.length === 0) return undefined
  const normalized = normalizeGazeVariant(variant, 0)
  const file = join(assetsDir, gazeAssetFile(normalized))
  if (cache.has(file)) return cache.get(file)
  try {
    const bytes = await readFile(file)
    cache.set(file, bytes)
    return bytes
  } catch {
    return undefined
  }
}
