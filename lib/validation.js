import { randomBytes } from 'node:crypto'
import { ExpertsError } from './errors.js'
import { DEFAULTS, RESERVED_COMMANDS } from './constants.js'
import { GAZE_PACK_SIZE } from './gaze-3d.js'

export function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function assertRecord(value, label = 'Request body') {
  if (!isRecord(value)) throw new ExpertsError('invalid-body', `${label} must be a JSON object.`)
  return value
}

export function cleanSingleLine(value, label, max, { required = false } = {}) {
  if (value === undefined || value === null) {
    if (required) throw new ExpertsError('missing-field', `${label} is required.`)
    return undefined
  }
  if (typeof value !== 'string') throw new ExpertsError('invalid-field', `${label} must be a string.`)
  const cleaned = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (cleaned.length === 0) {
    if (required) throw new ExpertsError('missing-field', `${label} is required.`)
    return undefined
  }
  if (cleaned.length > max) throw new ExpertsError('field-too-long', `${label} must be at most ${max} characters.`)
  return cleaned
}

export function cleanMultiline(value, label, max, { required = false } = {}) {
  if (value === undefined || value === null) {
    if (required) throw new ExpertsError('missing-field', `${label} is required.`)
    return undefined
  }
  if (typeof value !== 'string') throw new ExpertsError('invalid-field', `${label} must be a string.`)
  const cleaned = value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim()
  if (cleaned.length === 0) {
    if (required) throw new ExpertsError('missing-field', `${label} is required.`)
    return undefined
  }
  if (cleaned.length > max) throw new ExpertsError('field-too-long', `${label} must be at most ${max} characters.`)
  return cleaned
}

export function newId(prefix) {
  return `${prefix}_${randomBytes(6).toString('hex')}`
}

export function slugify(value, fallback = 'expert') {
  const text = String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/-{2,}/g, '-')
  return (text || fallback).slice(0, 32).replace(/-+$/g, '') || fallback
}

export function normalizeCommand(value) {
  const command = String(value ?? '').trim().toLowerCase()
  if (!/^[a-z][a-z0-9_-]{0,31}$/.test(command)) {
    throw new ExpertsError('invalid-command', 'Command names must start with a lowercase letter and contain only lowercase letters, digits, underscores or hyphens (maximum 32 characters).')
  }
  return command
}

export function commandFromName(name) {
  let command = slugify(name, 'team').replace(/_/g, '-').slice(0, 28).replace(/-+$/g, '')
  if (!/^[a-z]/.test(command)) command = `team-${command}`.slice(0, 32)
  if (RESERVED_COMMANDS.has(command)) command = `team-${command}`.slice(0, 32)
  return command
}

export function normalizeHandle(value, fallback = 'expert') {
  const handle = slugify(value, fallback).replace(/_/g, '-').slice(0, 32).replace(/-+$/g, '')
  return handle || fallback
}

export function normalizeModelInput(value) {
  if (value === null) return null
  if (!isRecord(value)) throw new ExpertsError('invalid-model', 'Model must be null or an object with provider and model.')
  const provider = typeof value.provider === 'string' ? value.provider.trim() : ''
  const model = typeof value.model === 'string' ? value.model.trim() : ''
  if (!provider || !model) throw new ExpertsError('invalid-model', 'Both provider and model are required for a pinned model.')
  if (provider.length > 120 || model.length > 200) throw new ExpertsError('invalid-model', 'The model route is too long.')
  return { provider, model }
}

export function modelKey(model) {
  return model === null ? 'inherit' : `${model.provider}\u0000${model.model}`
}

export function sanitizeStoredState(value) {
  if (!isRecord(value) || (value.version !== 1 && value.version !== 2)) return null
  if (!isRecord(value.experts) || !isRecord(value.teams) || !isRecord(value.sessions)) return null
  if (value.version === 2 && !isRecord(value.directSessions)) return null
  const usedHandles = new Set()
  for (const [id, expert] of Object.entries(value.experts)) {
    if (!isRecord(expert) || expert.id !== id || typeof expert.name !== 'string' || typeof expert.role !== 'string' || typeof expert.instructions !== 'string') return null
    if (expert.model !== null && expert.model !== undefined && !isRecord(expert.model)) return null
    if (isRecord(expert.model) && (typeof expert.model.provider !== 'string' || typeof expert.model.model !== 'string')) return null
    if (expert.avatar !== undefined && expert.avatar !== null
      && (!isRecord(expert.avatar) || typeof expert.avatar.assetId !== 'string' || typeof expert.avatar.mime !== 'string')) return null
    if (expert.gazeVariant !== undefined && (!Number.isInteger(expert.gazeVariant) || expert.gazeVariant < 0 || expert.gazeVariant >= GAZE_PACK_SIZE)) return null
    if (expert.pinned !== undefined && typeof expert.pinned !== 'boolean') return null
    if (expert.memory !== undefined) {
      if (!Array.isArray(expert.memory) || expert.memory.length > DEFAULTS.maxMemoryNotes) return null
      for (const note of expert.memory) {
        if (!isRecord(note) || typeof note.id !== 'string' || typeof note.text !== 'string' || note.text.length === 0 || note.text.length > DEFAULTS.maxMemoryChars) return null
      }
    }
    let handle = typeof expert.handle === 'string' ? normalizeHandle(expert.handle, 'expert') : normalizeHandle(expert.name, 'expert')
    if (usedHandles.has(handle)) {
      const base = handle.slice(0, 27)
      let suffix = 2
      while (usedHandles.has(`${base}-${suffix}`)) suffix++
      handle = `${base}-${suffix}`
    }
    usedHandles.add(handle)
    expert.handle = handle
    expert.pinned = expert.pinned === true
    expert.memory = Array.isArray(expert.memory) ? expert.memory : []
  }
  for (const [id, team] of Object.entries(value.teams)) {
    if (!isRecord(team) || team.id !== id || typeof team.name !== 'string' || typeof team.command !== 'string' || !Array.isArray(team.expertIds)) return null
    if (team.leaderId !== undefined && team.leaderId !== null && typeof team.leaderId !== 'string') return null
    if (typeof team.leaderId !== 'string' || !team.expertIds.includes(team.leaderId)) {
      team.leaderId = team.expertIds.find(expertId => value.experts[expertId]) ?? team.expertIds[0] ?? null
    }
  }
  for (const session of Object.values(value.sessions)) {
    if (!isRecord(session) || !isRecord(session.instances)) return null
    if (session.teamId !== undefined && session.teamId !== null && typeof session.teamId !== 'string') return null
    for (const [expertId, instance] of Object.entries(session.instances)) {
      if (!isRecord(instance) || instance.expertId !== expertId) return null
      if (typeof instance.childSessionId !== 'string' || instance.childSessionId.length === 0) return null
      if (typeof instance.agentName !== 'string' || typeof instance.teamId !== 'string' || typeof instance.teamName !== 'string') return null
      if (typeof instance.createdAt !== 'number') return null
      if (!isRecord(instance.snapshot) || typeof instance.snapshot.name !== 'string'
        || typeof instance.snapshot.role !== 'string' || typeof instance.snapshot.instructions !== 'string') return null
    }
  }
  if (value.version === 1) {
    value.version = 2
    value.directSessions = {}
  }
  for (const [sessionId, mapping] of Object.entries(value.directSessions)) {
    if (typeof sessionId !== 'string' || sessionId.length === 0 || !isRecord(mapping) || typeof mapping.expertId !== 'string' || !mapping.expertId) return null
    if (typeof mapping.createdAt !== 'number' || typeof mapping.lastUsedAt !== 'number') return null
    if (!value.experts[mapping.expertId]) delete value.directSessions[sessionId]
  }
  return value
}

export function defaultLimits() {
  return { ...DEFAULTS }
}
