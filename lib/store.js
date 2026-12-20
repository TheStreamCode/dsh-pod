import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, existsSync, statSync, unlinkSync } from 'node:fs'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { sanitizeStoredState } from './validation.js'
import { extensionForMime, mimeForExtension } from './avatars.js'
import { ExpertsError } from './errors.js'

function emptyState() {
  return { version: 2, experts: {}, teams: {}, sessions: {}, directSessions: {} }
}

/**
 * Small durable store owned by the plugin. It deliberately uses ordinary files
 * under DSH_HOME so a local bundle needs no private imports or extra packages.
 */
export class ExpertsStore {
  constructor({ rootDir, logger }) {
    this.rootDir = rootDir
    this.assetsDir = join(rootDir, 'assets')
    this.file = join(rootDir, 'store.json')
    this.logger = logger
    this.writeChain = Promise.resolve()
    mkdirSync(this.assetsDir, { recursive: true })
    this.state = this.#load()
  }

  #load() {
    if (!existsSync(this.file)) return emptyState()
    try {
      const parsed = JSON.parse(readFileSync(this.file, 'utf8'))
      const state = sanitizeStoredState(parsed)
      if (state === null) throw new Error('invalid Experts store shape')
      return state
    } catch (error) {
      const quarantine = `${this.file}.corrupt-${Date.now()}`
      try { renameSync(this.file, quarantine) } catch { /* keep starting with defaults */ }
      this.logger?.warn?.(`dsh-experts: unreadable store moved to ${quarantine}`)
      return emptyState()
    }
  }

  snapshot() {
    return structuredClone(this.state)
  }

  async #writeState(state) {
    const body = JSON.stringify(state, null, 2)
    const temp = `${this.file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
    await writeFile(temp, body, 'utf8')
    try {
      await rename(temp, this.file)
    } catch (error) {
      if (error && (error.code === 'EEXIST' || error.code === 'EPERM')) {
        await unlink(this.file).catch(() => {})
        await rename(temp, this.file)
      } else {
        await unlink(temp).catch(() => {})
        throw error
      }
    }
  }

  /**
   * Apply one serialized state mutation. The in-memory state changes only after
   * the new file is durable.
   */
  async transact(mutator) {
    const run = async () => {
      const draft = structuredClone(this.state)
      const result = await mutator(draft)
      await this.#writeState(draft)
      this.state = draft
      return result
    }
    const next = this.writeChain.then(run, run)
    this.writeChain = next.then(() => undefined, () => undefined)
    return next
  }

  async putAsset(bytes, mime) {
    const ext = extensionForMime(mime)
    const assetId = createHash('sha256').update(bytes).digest('hex')
    const target = join(this.assetsDir, `${assetId}.${ext}`)
    try {
      if (!existsSync(target)) await writeFile(target, bytes, { flag: 'wx' })
    } catch (error) {
      if (!error || error.code !== 'EEXIST') throw error
    }
    return { assetId, mime, ext, bytes: bytes.length }
  }

  async readAsset(avatar) {
    if (!avatar || typeof avatar.assetId !== 'string' || !/^[a-f0-9]{64}$/.test(avatar.assetId)) return undefined
    let ext = typeof avatar.ext === 'string' ? avatar.ext.toLowerCase() : undefined
    if (ext !== 'svg' && ext !== 'png' && ext !== 'jpg' && ext !== 'webp') {
      try { ext = extensionForMime(avatar.mime) } catch { return undefined }
    }
    try {
      return await readFile(join(this.assetsDir, `${avatar.assetId}.${ext}`))
    } catch {
      return undefined
    }
  }

  assetMime(avatar) {
    if (avatar?.mime) return avatar.mime
    if (avatar?.ext) return mimeForExtension(avatar.ext)
    return undefined
  }

  async removeAssetIfUnreferenced(assetId) {
    if (!assetId) return
    const state = this.snapshot()
    if (Object.values(state.experts).some(expert => expert.avatar?.assetId === assetId)) return
    for (const ext of ['svg', 'png', 'jpg', 'webp']) {
      try { await unlink(join(this.assetsDir, `${assetId}.${ext}`)) } catch { /* already gone */ }
    }
  }

  fileExists(path) {
    try { return statSync(path).isFile() } catch { return false }
  }

  removeFileSync(path) {
    try { unlinkSync(path) } catch { /* already gone */ }
  }
}
