import { randomUUID } from 'node:crypto'
import { isAbsolute } from 'node:path'
import {
  DEFAULTS, DIRECT_PROMPT_SECTION, EXPERT_AGENT_PREFIX, EXPERT_PROMPT_SECTION, HARD_LIMITS, RESERVED_COMMANDS,
  ROOT_PROMPT_SECTION, TOOL_ADMIN, TOOL_DELEGATE,
} from './constants.js'
import { ExpertsError } from './errors.js'
import {
  assertRecord, cleanMultiline, cleanSingleLine, commandFromName,
  newId, normalizeCommand, normalizeHandle, normalizeModelInput, slugify,
} from './validation.js'
import {
  avatarForStoredBytes, generateAvatarSvg, readAvatarFromWorkspace,
} from './avatars.js'
import { assertModelAvailable, desiredSelection } from './models.js'
import { buildDirectPersona, buildExpertPersona, buildTeamGuide } from './prompts.js'
import { GAZE_PACK_SIZE, gazeVariantFor, loadGazeAvatar, normalizeGazeVariant } from './gaze-3d.js'
import { createMemoryTool } from './tools.js'

function now() {
  return Date.now()
}

function latestDirectUse(directSessions, expertId) {
  let latest = 0
  for (const mapping of Object.values(directSessions ?? {})) {
    if (mapping?.expertId === expertId && Number.isFinite(mapping.lastUsedAt)) latest = Math.max(latest, mapping.lastUsedAt)
  }
  return latest
}

function frozenUserMessage(text) {
  const content = Object.freeze([Object.freeze({ type: 'text', text })])
  const source = Object.freeze({ kind: 'user' })
  return Object.freeze({ id: randomUUID(), role: 'user', content, source })
}

function errorText(error) {
  if (error instanceof ExpertsError) return error.message
  if (error && typeof error.message === 'string' && error.message.trim().length > 0) return error.message
  return 'The native runtime could not complete the operation.'
}

function comparablePath(value) {
  const trimmed = String(value ?? '').trim().replace(/[\\/]+$/, '')
  return process.platform === 'win32' ? trimmed.toLowerCase() : trimmed
}

function workspaceEnvironment(registry, workspace) {
  const environments = registry?.environments
  if (!environments || workspace?.defaultEnvironmentId === undefined) return undefined
  try {
    return typeof environments.get === 'function' ? environments.get(workspace.defaultEnvironmentId) : undefined
  } catch {
    return undefined
  }
}

function workspaceDirectories(registry, workspace) {
  const environment = workspaceEnvironment(registry, workspace)
  if (!environment || !Array.isArray(environment.resources)) return []
  return environment.resources
    .filter(resource => resource?.kind === 'dir' && typeof resource.path === 'string' && resource.path.length > 0)
    .map(resource => resource.path)
}

function workspaceMainDirectory(registry, workspace) {
  const environments = registry?.environments
  if (environments && workspace?.defaultEnvironmentId !== undefined && typeof environments.mainDirectory === 'function') {
    try {
      const directory = environments.mainDirectory(workspace.defaultEnvironmentId)
      if (typeof directory === 'string' && directory.length > 0) return directory
    } catch { /* fall back to the stored resource order below */ }
  }
  return workspaceDirectories(registry, workspace)[0]
}

/**
 * Shared Experts domain used by tools, slash commands, HTTP routes and prompt
 * projection. The native subagent and Agent Teams services remain the owners of
 * orchestration, messaging, completion and task state.
 */
export class ExpertsService {
  constructor({ ctx, store, config = {}, limits = DEFAULTS, logger, gazeDir }) {
    this.ctx = ctx
    this.store = store
    this.config = config
    this.limits = { ...DEFAULTS, ...limits, ...HARD_LIMITS }
    this.logger = logger ?? ctx.logger
    this.gazeDir = gazeDir
    this.disposed = false
    this.promptRegistrations = new Map()
    this.restrictionRegistrations = new Map()
    this.commandRegistrations = new Map()
    this.adminCommandRegistration = null
    this.pendingAssignments = new Map()
    this.delegationReservations = new Map()
    this.directHandles = new Map()
    this.directToolRegistrations = new Map()
    this.directOperations = Promise.resolve()
  }

  start() {
    this.ctx.on('agent/created', ({ agent }) => {
      if (!this.disposed) this.syncAgent(agent)
    })
    this.ctx.on('agent/disposed', ({ agent }) => {
      this.releaseAgent(agent.id)
    })
    this.syncAllAgents()
    this.syncCommands()
    this.syncAdminCommand()
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    for (const registration of [...this.promptRegistrations.values()]) {
      try { registration.dispose() } catch { /* teardown continues */ }
    }
    this.promptRegistrations.clear()
    for (const dispose of [...this.restrictionRegistrations.values()]) {
      try { dispose() } catch { /* teardown continues */ }
    }
    this.restrictionRegistrations.clear()
    for (const registration of [...this.commandRegistrations.values()]) {
      try { registration.dispose() } catch { /* teardown continues */ }
    }
    this.commandRegistrations.clear()
    if (this.adminCommandRegistration) {
      try { this.adminCommandRegistration.dispose() } catch { /* teardown continues */ }
      this.adminCommandRegistration = null
    }
    for (const dispose of [...this.directToolRegistrations.values()]) {
      try { dispose() } catch { /* teardown continues */ }
    }
    this.directToolRegistrations.clear()
    const pendingDisposals = []
    for (const handle of [...this.directHandles.values()]) {
      try { pendingDisposals.push(Promise.resolve(handle?.dispose?.())) } catch { /* teardown continues */ }
    }
    this.directHandles.clear()
    this.delegationReservations.clear()
    // Returning the pending disposals lets the Cordis effect cleanup await
    // direct-chat handle teardown before a plugin reload starts a new lifetime.
    return Promise.allSettled(pendingDisposals).then(() => undefined)
  }

  // -------------------------------------------------------------------------
  // Views and catalog
  // -------------------------------------------------------------------------

  #gazeVariant(expert) {
    return normalizeGazeVariant(expert.gazeVariant, gazeVariantFor(expert.id, expert.name))
  }

  #avatarView(expert) {
    const gazeVariant = this.#gazeVariant(expert)
    const version = expert.avatar?.assetId?.slice(0, 16) ?? `${expert.updatedAt ?? expert.createdAt ?? 0}-${gazeVariant}`
    if (expert.avatar) {
      return {
        url: `api/dsh-experts/experts/${encodeURIComponent(expert.id)}/avatar?v=${encodeURIComponent(version)}`,
        mime: expert.avatar.mime,
        source: expert.avatar.source,
        bytes: expert.avatar.bytes,
        animated: false,
        transparent: false,
        gazeVariant,
      }
    }
    return {
      url: `api/dsh-experts/experts/${encodeURIComponent(expert.id)}/avatar?v=${encodeURIComponent(version)}`,
      mime: 'image/svg+xml',
      source: 'gaze-3d',
      bytes: null,
      animated: true,
      transparent: true,
      gazeVariant,
    }
  }

  expertView(expert) {
    return { ...structuredClone(expert), avatar: this.#avatarView(expert) }
  }

  teamView(team) {
    return structuredClone(team)
  }

  catalog() {
    const state = this.store.snapshot()
    return {
      experts: Object.values(state.experts).map(expert => this.expertView(expert)).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)),
      teams: Object.values(state.teams).map(team => this.teamView(team)).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)),
      limits: {
        maxExperts: this.limits.maxExperts,
        maxTeams: this.limits.maxTeams,
        maxTeamMembers: this.limits.maxTeamMembers,
        maxActiveExperts: this.limits.maxActiveExperts,
      },
    }
  }

  isDirectAgent(agent) {
    return Boolean(agent?.id && this.store.snapshot().directSessions?.[agent.id])
  }

  directExpertForAgent(agent) {
    const state = this.store.snapshot()
    const mapping = state.directSessions?.[agent?.id]
    const expert = mapping ? state.experts[mapping.expertId] : undefined
    return expert ? { expert, mapping } : undefined
  }

  #archivedSessionIds() {
    try { return new Set(this.ctx.get('workspaceRegistry')?.archivedSessionIds ?? []) } catch { return new Set() }
  }

  #workspaceRegistry() {
    try {
      return this.ctx.get('workspaceRegistry')
    } catch {
      return undefined
    }
  }

  #workspaceForCwd(cwd) {
    if (!cwd) return undefined
    const registry = this.#workspaceRegistry()
    const target = comparablePath(cwd)
    try {
      return registry?.list?.().find(workspace =>
        workspaceDirectories(registry, workspace).some(directory => comparablePath(directory) === target))
    } catch {
      return undefined
    }
  }

  #directTarget(explicitCwd, workspaceId) {
    const registry = this.#workspaceRegistry()
    if (workspaceId) {
      const workspace = registry?.get?.(workspaceId)
      if (!workspace) throw new ExpertsError('workspace-not-found', 'The selected DSH workspace was not found.', 404)
      const cwd = workspaceMainDirectory(registry, workspace)
      if (typeof cwd !== 'string' || !isAbsolute(cwd)) {
        throw new ExpertsError('invalid-workspace', 'The selected DSH workspace has no usable main directory.')
      }
      return { cwd, workspace }
    }
    const workspaces = registry?.list?.()
    if (Array.isArray(workspaces)) {
      if (workspaces.length === 0) {
        throw new ExpertsError('workspace-required', 'Choose a DSH workspace before starting a direct expert chat.', 409)
      }
      const explicitTarget = explicitCwd ? comparablePath(explicitCwd) : undefined
      const matchingExplicit = explicitTarget
        ? workspaces.find(workspace =>
          workspaceDirectories(registry, workspace).some(directory => comparablePath(directory) === explicitTarget))
        : undefined
      let selected = matchingExplicit
      if (!selected) {
        const workingDirectory = this.ctx.get('workingDirectory')
        const defaultDirectory = workingDirectory?.defaultDirectory
        if (defaultDirectory) {
          const normalizedDefault = comparablePath(defaultDirectory)
          selected = workspaces.find(workspace =>
            workspaceDirectories(registry, workspace).some(directory => comparablePath(directory) === normalizedDefault))
        }
      }
      if (!selected) {
        selected = [...workspaces].sort((a, b) => (b.sessionIds?.length ?? 0) - (a.sessionIds?.length ?? 0))[0]
      }
      const selectedDirectory = workspaceMainDirectory(registry, selected)
      if (selected && typeof selectedDirectory === 'string' && isAbsolute(selectedDirectory)) {
        return { cwd: selectedDirectory, workspace: selected }
      }
      throw new ExpertsError('invalid-workspace', 'The selected DSH workspace has no usable main directory.')
    }
    const workingDirectory = this.ctx.get('workingDirectory')
    const fallback = typeof workingDirectory?.defaultDirectory === 'string' ? workingDirectory.defaultDirectory : process.cwd()
    const cwd = typeof explicitCwd === 'string' && explicitCwd.trim().length > 0 ? explicitCwd.trim() : fallback
    if (typeof cwd !== 'string' || !isAbsolute(cwd)) throw new ExpertsError('invalid-workspace', 'The expert chat needs an absolute DSH workspace directory.')
    return { cwd, workspace: this.#workspaceForCwd(cwd) }
  }

  #withDirectLock(task) {
    const next = this.directOperations.then(task, task)
    this.directOperations = next.then(() => undefined, () => undefined)
    return next
  }

  #pinnedOptions(expert) {
    return expert?.model ? { provider: expert.model.provider, model: expert.model.model } : undefined
  }

  #syncDirectPinnedModel(expert) {
    if (!expert?.model || this.disposed) return
    const agents = this.ctx.get('agents')
    if (!agents || typeof agents.get !== 'function') return
    const mapping = Object.entries(this.store.snapshot().directSessions ?? {}).filter(([, value]) => value.expertId === expert.id)
    for (const [sessionId] of mapping) {
      const agent = agents.get(sessionId)
      if (!agent?.model || typeof agent.model.select !== 'function') continue
      try {
        Promise.resolve(agent.model.select({ provider: expert.model.provider, model: expert.model.model })).catch(error => {
          this.logger?.warn?.(`dsh-experts: could not apply the pinned model to a direct chat (${error?.code ?? 'error'})`)
        })
      } catch { /* the next turn will retry the pinned selection */ }
    }
  }

  async #selectPinnedModel(agent, expert) {
    if (!expert?.model || typeof agent?.model?.select !== 'function') return
    try { await agent.model.select({ provider: expert.model.provider, model: expert.model.model }) } catch { /* the stored request still carries its fallback */ }
  }

  async expertDetail(id) {
    const expert = this.store.snapshot().experts[id]
    if (!expert) throw new ExpertsError('expert-not-found', 'Expert not found.', 404)
    return this.expertView(expert)
  }

  async generateExpertDraft(input) {
    const body = assertRecord(input, 'Expert brief')
    const brief = cleanMultiline(body.prompt, 'Expert description', 2000, { required: true })
    const llm = this.ctx.get('llm')
    if (!llm || typeof llm.stream !== 'function') throw new ExpertsError('generation-unavailable', 'AI expert generation is not available in this DSH profile.', 409)
    const selection = this.ctx.get('agentDefaultModel')?.currentSelection?.()
    if (!selection || !selection.provider || !selection.model) throw new ExpertsError('generation-model-unavailable', 'Choose a chat model before generating an expert.', 409)
    const roster = Object.values(this.store.snapshot().experts).map(expert => `${expert.name} (@${expert.handle})`)
    const system = [
      'You design one focused expert agent profile for a local multi-agent studio.',
      'Return exactly one JSON object with the keys "name", "role" and "instructions". Do not use markdown fences, commentary or extra keys.',
      'Schema: {"name": string, "role": string, "instructions": string}.',
      'name: a short, natural professional name (at most 60 characters).',
      'role: a concise function title (at most 120 characters), for example "Product strategist" or "Data analyst".',
      'instructions: a practical operating brief for the expert, ideally 120 to 220 words. Cover mission, when to use the expert, working method, expected output and useful boundaries. Do not invent tools, credentials or facts about the user. Keep it specific to the request.',
      'Always write the instructions in English by default, even when the user description is in another language. Use another language for the instructions only when the user explicitly requests it. The name and role should read naturally and may follow the language of the user description.',
      roster.length > 0 ? `Choose a distinct name that does not duplicate this existing roster: ${roster.join('; ')}.` : 'The current roster is empty.',
    ].join('\n')
    let text = ''
    let reason
    const signal = AbortSignal.timeout(60000)
    try {
      for await (const chunk of llm.stream({
        provider: selection.provider, model: selection.model, system, signal, temperature: 0.35, maxTokens: 2400,
        messages: [{ role: 'user', content: [{ type: 'text', text: brief }] }],
      })) {
        if (chunk?.type === 'text-delta' && typeof chunk.text === 'string') text += chunk.text
        if (chunk?.type === 'finish') reason = chunk.reason
      }
    } catch (error) {
      if (signal.aborted || error?.name === 'TimeoutError' || error?.code === 'ABORT_ERR') throw new ExpertsError('generation-timeout', 'The model took too long to generate the expert. Try again.', 504)
      throw new ExpertsError('generation-failed', `The model could not generate an expert draft (${error?.code ?? 'provider error'}). Try again or choose another model.`, 502)
    }
    if (reason?.kind === 'aborted') throw new ExpertsError('generation-timeout', 'The model took too long to generate the expert. Try again.', 504)
    if (reason?.kind === 'error') {
      const code = reason.failure?.code ?? 'provider error'
      throw new ExpertsError('generation-failed', `The model could not generate an expert draft (${code}). Try again or choose another model.`, 502)
    }
    if (reason?.kind === 'max-tokens') throw new ExpertsError('generation-invalid', 'The generated draft was too long and was cut off. Try again with a shorter description.', 502)
    if (!text.trim()) throw new ExpertsError('generation-invalid', 'The model returned an empty draft. Try again.', 502)
    let parsed
    try {
      const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
      const start = cleaned.indexOf('{')
      const end = cleaned.lastIndexOf('}')
      if (start < 0 || end <= start) throw new Error('missing-json')
      parsed = JSON.parse(cleaned.slice(start, end + 1))
      if (parsed && typeof parsed.expert === 'object' && parsed.expert && typeof parsed.name !== 'string') parsed = parsed.expert
    } catch {
      throw new ExpertsError('generation-invalid', 'The model returned an unexpected draft. Try again or choose another model.', 502)
    }
    let name, role, instructions
    try {
      name = cleanSingleLine(parsed?.name, 'Name', this.limits.maxNameChars, { required: true })
      role = cleanSingleLine(parsed?.role, 'Role', this.limits.maxRoleChars, { required: true })
      instructions = cleanMultiline(parsed?.instructions, 'Instructions', this.limits.maxInstructionsChars, { required: true })
    } catch (error) {
      throw new ExpertsError('generation-invalid', `The generated draft was incomplete: ${errorText(error)}`, 502)
    }
    const usedHandles = new Set(Object.values(this.store.snapshot().experts).map(expert => expert.handle))
    const base = normalizeHandle(name, 'expert')
    let handle = base
    if (usedHandles.has(handle)) {
      const shortened = base.slice(0, 27)
      let suffix = 2
      while (usedHandles.has(`${shortened}-${suffix}`)) suffix++
      handle = `${shortened}-${suffix}`
    }
    return { draft: { name, role, instructions, handle }, generatedBy: { provider: selection.provider, model: selection.model } }
  }

  #getExpertOrThrow(state, id) {
    const expert = state.experts[id]
    if (!expert) throw new ExpertsError('expert-not-found', 'Expert not found.', 404)
    return expert
  }

  #getTeamOrThrow(state, id) {
    const team = state.teams[id]
    if (!team) throw new ExpertsError('team-not-found', 'Team not found.', 404)
    return team
  }

  // -------------------------------------------------------------------------
  // Experts
  // -------------------------------------------------------------------------

  async saveExpert(input, options = {}) {
    const body = assertRecord(input, 'Expert')
    const creating = body.id === undefined || body.id === null || body.id === ''
    const id = creating ? newId('exp') : String(body.id)
    if (!/^(?:exp_[a-f0-9]{12}|[A-Za-z0-9_-]{1,80})$/.test(id)) throw new ExpertsError('invalid-id', 'Invalid expert id.')
    const has = key => Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined
    const name = cleanSingleLine(body.name, 'Name', this.limits.maxNameChars, { required: creating || has('name') })
    const role = cleanSingleLine(body.role, 'Role', this.limits.maxRoleChars, { required: creating || has('role') })
    const instructions = cleanMultiline(body.instructions, 'Instructions', this.limits.maxInstructionsChars, { required: creating || has('instructions') })
    const current = this.store.snapshot()
    const existing = creating ? undefined : this.#getExpertOrThrow(current, id)
    if (creating && Object.keys(current.experts).length >= this.limits.maxExperts) {
      throw new ExpertsError('expert-limit', `The library already has ${this.limits.maxExperts} experts. Delete an expert before creating another.`, 409)
    }
    if (!creating && !existing) throw new ExpertsError('expert-not-found', 'Expert not found.', 404)
    let model
    if (has('model')) {
      model = normalizeModelInput(body.model)
      await assertModelAvailable(this.ctx.get('llm'), model)
    }
    let gazeVariant
    if (has('gazeVariant')) {
      if (!Number.isInteger(body.gazeVariant) || body.gazeVariant < 0 || body.gazeVariant >= GAZE_PACK_SIZE) {
        throw new ExpertsError('invalid-gaze-variant', `gazeVariant must be an integer from 0 to ${GAZE_PACK_SIZE - 1}.`)
      }
      gazeVariant = body.gazeVariant
    }
    const fallbackGazeVariant = existing ? this.#gazeVariant(existing) : gazeVariantFor(id, name ?? '')
    let avatar
    if (options.avatarBytes !== undefined) {
      const prepared = avatarForStoredBytes(Buffer.from(options.avatarBytes), options.avatarSource ?? 'upload', this.limits)
      const stored = await this.store.putAsset(prepared.bytes, prepared.mime)
      avatar = { ...stored, source: prepared.source }
    } else if (options.resetAvatar === true) {
      avatar = null
    }
    let requestedHandle
    if (has('handle')) {
      if (typeof body.handle !== 'string' || body.handle.trim().length === 0) throw new ExpertsError('missing-field', 'handle must be a non-empty string.')
      requestedHandle = normalizeHandle(body.handle, 'expert')
      if (Object.values(current.experts).some(item => item.id !== id && item.handle === requestedHandle)) {
        throw new ExpertsError('handle-unavailable', `@${requestedHandle} is already used by another expert.`, 409)
      }
    }
    let pinned
    if (has('pinned')) {
      if (typeof body.pinned !== 'boolean') throw new ExpertsError('invalid-field', 'pinned must be a boolean.')
      pinned = body.pinned
    }
    const timestamp = now()
    let saved
    let previousAssetId = null
    await this.store.transact(state => {
      if (creating) {
        if (Object.keys(state.experts).length >= this.limits.maxExperts) {
          throw new ExpertsError('expert-limit', `The library already has ${this.limits.maxExperts} experts. Delete an expert before creating another.`, 409)
        }
      } else if (!state.experts[id]) {
        throw new ExpertsError('expert-not-found', 'Expert not found.', 404)
      }
      // Merge onto the state the transaction actually sees. A save form only
      // carries the fields it edits; memory notes and concurrent edits made
      // while a slow save was validating or uploading must survive.
      const live = creating ? undefined : state.experts[id]
      const taken = value => Object.values(state.experts).some(item => item.id !== id && item.handle === value)
      let handle
      if (requestedHandle !== undefined) {
        if (taken(requestedHandle)) throw new ExpertsError('handle-unavailable', `@${requestedHandle} is already used by another expert.`, 409)
        handle = requestedHandle
      } else if (live) {
        handle = live.handle
      } else {
        const base = normalizeHandle(name, 'expert')
        handle = base
        for (let suffix = 2; taken(handle); suffix++) handle = `${base.slice(0, 27)}-${suffix}`
      }
      const next = {
        id,
        handle,
        name: has('name') ? name : live.name,
        role: has('role') ? role : live.role,
        instructions: has('instructions') ? instructions : live.instructions,
        model: has('model') ? model : (live?.model ?? null),
        gazeVariant: has('gazeVariant') ? gazeVariant : (live ? this.#gazeVariant(live) : fallbackGazeVariant),
        pinned: has('pinned') ? pinned : live?.pinned === true,
        memory: live?.memory ?? [],
        avatar: avatar === undefined ? (live?.avatar ?? null) : avatar,
        createdAt: live?.createdAt ?? timestamp,
        updatedAt: timestamp,
      }
      previousAssetId = live?.avatar?.assetId ?? null
      state.experts[id] = next
      saved = next
    })
    if (previousAssetId && previousAssetId !== saved.avatar?.assetId) await this.store.removeAssetIfUnreferenced(previousAssetId)
    if (saved.model) this.#syncDirectPinnedModel(saved)
    return this.expertView(saved)
  }

  async setExpertAvatar(id, bytes, source = 'upload') {
    this.#getExpertOrThrow(this.store.snapshot(), id)
    const prepared = avatarForStoredBytes(Buffer.from(bytes), source, this.limits)
    const stored = await this.store.putAsset(prepared.bytes, prepared.mime)
    const avatar = { ...stored, source: prepared.source }
    let updated
    let previousAssetId = null
    await this.store.transact(draft => {
      const live = this.#getExpertOrThrow(draft, id)
      previousAssetId = live.avatar?.assetId ?? null
      updated = { ...live, avatar, updatedAt: now() }
      draft.experts[id] = updated
    })
    if (previousAssetId && previousAssetId !== avatar.assetId) {
      await this.store.removeAssetIfUnreferenced(previousAssetId)
    }
    return this.expertView(updated)
  }

  async setExpertAvatarFromSvg(id, svg) {
    if (typeof svg !== 'string' || svg.trim().length === 0) throw new ExpertsError('missing-avatar-svg', 'avatar_svg must be a non-empty SVG string.')
    const bytes = Buffer.from(svg, 'utf8')
    return this.setExpertAvatar(id, bytes, 'inline-svg')
  }

  async setExpertAvatarFromPath(id, filePath, cwd) {
    const bytes = await readAvatarFromWorkspace(filePath, cwd, this.limits.maxRasterBytes)
    return this.setExpertAvatar(id, bytes, 'file')
  }

  async resetExpertAvatar(id) {
    this.#getExpertOrThrow(this.store.snapshot(), id)
    let updated
    let previousAssetId = null
    await this.store.transact(draft => {
      const live = this.#getExpertOrThrow(draft, id)
      previousAssetId = live.avatar?.assetId ?? null
      updated = { ...live, avatar: null, updatedAt: now() }
      draft.experts[id] = updated
    })
    if (previousAssetId) await this.store.removeAssetIfUnreferenced(previousAssetId)
    return this.expertView(updated)
  }

  async deleteExpert(id) {
    const state = this.store.snapshot()
    const existing = this.#getExpertOrThrow(state, id)
    const usedBy = Object.values(state.teams).filter(team => team.expertIds.includes(id))
    if (usedBy.length > 0) {
      throw new ExpertsError('expert-in-use', `This expert is used by ${usedBy.map(team => `"${team.name}"`).join(', ')}. Remove it from those teams first.`, 409)
    }
    const directIds = Object.entries(state.directSessions ?? {}).filter(([, mapping]) => mapping.expertId === id).map(([sessionId]) => sessionId)
    await this.#deleteExpertRoutines(directIds)
    await this.store.transact(draft => {
      this.#getExpertOrThrow(draft, id)
      // Re-check inside the serialized transaction: a team saved while this
      // deletion was validating must not be left with a dangling member.
      const stillUsedBy = Object.values(draft.teams).filter(team => team.expertIds.includes(id))
      if (stillUsedBy.length > 0) {
        throw new ExpertsError('expert-in-use', `This expert is used by ${stillUsedBy.map(team => `"${team.name}"`).join(', ')}. Remove it from those teams first.`, 409)
      }
      delete draft.experts[id]
      for (const sessionId of directIds) if (draft.directSessions) delete draft.directSessions[sessionId]
    })
    const agents = this.ctx.get('agents')
    for (const sessionId of directIds) {
      const handle = this.directHandles.get(sessionId)
      this.directHandles.delete(sessionId)
      if (handle && typeof handle.dispose === 'function') {
        try { await handle.dispose() } catch { /* the history remains in DSH */ }
      }
      const live = agents?.get?.(sessionId)
      if (live) this.syncAgent(live)
      this.releaseAgent(sessionId)
    }
    if (existing.avatar?.assetId) await this.store.removeAssetIfUnreferenced(existing.avatar.assetId)
    return { deleted: true, id, detachedDirectChats: directIds.length }
  }

  async expertAvatarBytes(id) {
    const expert = this.store.snapshot().experts[id]
    if (!expert) throw new ExpertsError('expert-not-found', 'Expert not found.', 404)
    if (expert.avatar) {
      const bytes = await this.store.readAsset(expert.avatar)
      if (bytes !== undefined) return { bytes, mime: expert.avatar.mime, source: expert.avatar.source }
    }
    const gazeBytes = await loadGazeAvatar(this.gazeDir, this.#gazeVariant(expert))
    if (gazeBytes !== undefined) return { bytes: gazeBytes, mime: 'image/svg+xml', source: 'gaze-3d' }
    const svg = generateAvatarSvg({ id: expert.id, name: expert.name })
    return { bytes: Buffer.from(svg, 'utf8'), mime: 'image/svg+xml', source: 'generated' }
  }

  async gazeAvatarBytes(variant) {
    if (!Number.isInteger(variant) || variant < 0 || variant >= GAZE_PACK_SIZE) {
      throw new ExpertsError('invalid-gaze-variant', `Gaze variant must be an integer from 0 to ${GAZE_PACK_SIZE - 1}.`, 404)
    }
    const bytes = await loadGazeAvatar(this.gazeDir, variant)
    if (bytes === undefined) throw new ExpertsError('gaze-pack-missing', 'The bundled Gaze 3D avatar is not available.', 404)
    return { bytes, mime: 'image/svg+xml', source: 'gaze-3d' }
  }

  // -------------------------------------------------------------------------
  // Direct expert chats and private notebook
  // -------------------------------------------------------------------------

  async listMemory(expertId) {
    const expert = this.#getExpertOrThrow(this.store.snapshot(), expertId)
    return structuredClone(expert.memory ?? [])
  }

  async rememberMemory(expertId, inputText) {
    const text = cleanSingleLine(inputText, 'Memory note', this.limits.maxMemoryChars, { required: true })
    const timestamp = now()
    let note
    let saved
    await this.store.transact(draft => {
      const expert = this.#getExpertOrThrow(draft, expertId)
      if (!Array.isArray(expert.memory)) expert.memory = []
      if (expert.memory.length >= this.limits.maxMemoryNotes) {
        throw new ExpertsError('memory-limit', `This expert already has ${this.limits.maxMemoryNotes} memory notes. Forget one before adding another.`, 409)
      }
      note = { id: newId('mem'), text, createdAt: timestamp, updatedAt: timestamp }
      expert.memory.push(note)
      saved = expert
    })
    return { expert: this.expertView(saved), note: structuredClone(note) }
  }

  async updateMemory(expertId, noteId, inputText) {
    const text = cleanSingleLine(inputText, 'Memory note', this.limits.maxMemoryChars, { required: true })
    let saved
    let note
    await this.store.transact(draft => {
      const expert = this.#getExpertOrThrow(draft, expertId)
      const found = (expert.memory ?? []).find(item => item.id === noteId)
      if (!found) throw new ExpertsError('memory-not-found', 'Memory note not found.', 404)
      found.text = text
      found.updatedAt = now()
      saved = expert
      note = found
    })
    return { expert: this.expertView(saved), note: structuredClone(note) }
  }

  async forgetMemory(expertId, noteId) {
    let saved
    await this.store.transact(draft => {
      const expert = this.#getExpertOrThrow(draft, expertId)
      if (!Array.isArray(expert.memory)) expert.memory = []
      const before = expert.memory.length
      expert.memory = expert.memory.filter(item => item.id !== noteId)
      if (expert.memory.length === before) throw new ExpertsError('memory-not-found', 'Memory note not found.', 404)
      saved = expert
    })
    return { expert: this.expertView(saved), forgotten: true, id: noteId }
  }

  async openDirectChat(expertId, options = {}) {
    return this.#withDirectLock(async () => {
      if (this.disposed) throw new ExpertsError('plugin-disposed', 'The Experts plugin is not active.')
      const state = this.store.snapshot()
      const expert = this.#getExpertOrThrow(state, String(expertId ?? ''))
      const mode = options?.mode === 'new' ? 'new' : 'latest'
      if (mode === 'latest') {
        const archived = this.#archivedSessionIds()
        const rows = Object.entries(state.directSessions ?? {})
          .filter(([sessionId, mapping]) => mapping.expertId === expert.id && !archived.has(sessionId))
          .sort((a, b) => b[1].lastUsedAt - a[1].lastUsedAt)
        for (const [sessionId] of rows) {
          try {
            await this.#ensureDirectLive(sessionId, expert)
            await this.store.transact(draft => {
              const mapping = draft.directSessions?.[sessionId]
              if (mapping) mapping.lastUsedAt = Math.max(now(), (mapping.lastUsedAt ?? 0) + 1)
            })
            return { sessionId, created: false }
          } catch (error) {
            this.logger?.warn?.(`dsh-experts: direct chat ${sessionId} could not be reopened (${error?.code ?? 'error'})`)
            await this.store.transact(draft => { if (draft.directSessions) delete draft.directSessions[sessionId] })
          }
        }
      }
      const agents = this.ctx.get('agents')
      if (!agents || typeof agents.create !== 'function') throw new ExpertsError('agents-unavailable', 'Direct expert chats are not available in this DSH composition.', 409)
      const { cwd, workspace } = this.#directTarget(options?.cwd, options?.workspaceId)
      const sessionId = `session-${randomUUID()}`
      await this.store.transact(draft => {
        draft.directSessions ??= {}
        const timestamp = now()
        draft.directSessions[sessionId] = {
          expertId: expert.id,
          createdAt: timestamp,
          lastUsedAt: Math.max(timestamp, latestDirectUse(draft.directSessions, expert.id) + 1),
        }
      })
      try {
        await this.#createDirectLive(sessionId, expert, cwd, workspace)
      } catch (error) {
        await this.store.transact(draft => { if (draft.directSessions) delete draft.directSessions[sessionId] })
        if (error instanceof ExpertsError) throw error
        throw new ExpertsError(typeof error?.code === 'string' ? error.code : 'direct-create-failed', errorText(error), 409)
      }
      return { sessionId, created: true }
    })
  }

  async #ensureDirectLive(sessionId, expert) {
    const agents = this.ctx.get('agents')
    if (!agents) throw new ExpertsError('agents-unavailable', 'Direct expert chats are not available in this DSH composition.', 409)
    const existing = typeof agents.get === 'function' ? agents.get(sessionId) : undefined
    if (existing) {
      this.syncAgent(existing)
      if (expert.model) await this.#selectPinnedModel(existing, expert)
      return existing
    }
    if (typeof agents.resume !== 'function') throw new ExpertsError('agents-unavailable', 'Direct expert chats cannot be resumed in this DSH composition.', 409)
    const handle = await agents.resume({ resumeSessionId: sessionId, agentOptions: this.#pinnedOptions(expert) })
    if (handle) this.directHandles.set(sessionId, handle)
    const agent = handle?.agent ?? agents.get?.(sessionId)
    if (expert.model) await this.#selectPinnedModel(agent, expert)
    return agent
  }

  async #createDirectLive(sessionId, expert, cwd, workspace = this.#workspaceForCwd(cwd)) {
    const agents = this.ctx.get('agents')
    let agentOptions = this.#pinnedOptions(expert)
    if (!agentOptions) {
      const selection = this.ctx.get('agentDefaultModel')?.currentSelection?.()
      if (selection && selection.provider && selection.model) {
        agentOptions = { provider: selection.provider, model: selection.model }
        if (selection.reasoningEffort) agentOptions.reasoningEffort = selection.reasoningEffort
      }
    }
    const handle = await agents.create({
      sessionId,
      meta: { cwd },
      ...(agentOptions ? { agentOptions } : {}),
    })
    if (handle) this.directHandles.set(sessionId, handle)
    const agent = handle?.agent ?? agents.get?.(sessionId)
    if (expert.model) await this.#selectPinnedModel(agent, expert)
    if (workspace?.attachSession) {
      try { await workspace.attachSession(sessionId) } catch (error) {
        this.logger?.warn?.(`dsh-experts: direct chat was created but not attached to its workspace (${error?.code ?? 'error'})`)
      }
    }
    return agent
  }

  // -------------------------------------------------------------------------
  // Opt-in routines through DSH's native schedule service
  // -------------------------------------------------------------------------

  #scheduleService() {
    const schedule = this.ctx.get('schedule')
    if (!schedule || typeof schedule.create !== 'function' || typeof schedule.catalog !== 'function' || typeof schedule.edit !== 'function') {
      throw new ExpertsError('schedule-unavailable', 'Scheduled routines are not available in this DSH profile.', 409)
    }
    return schedule
  }

  #routineTiming(input) {
    const frequency = input.frequency
    if (frequency !== 'daily' && frequency !== 'weekly') throw new ExpertsError('invalid-routine', 'frequency must be daily or weekly.')
    const time = typeof input.time === 'string' ? input.time.trim() : ''
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new ExpertsError('invalid-routine', 'time must use 24-hour HH:mm, for example 09:00.')
    const timeZone = typeof input.timeZone === 'string' && input.timeZone.trim() ? input.timeZone.trim() : 'UTC'
    try { new Intl.DateTimeFormat('en-US', { timeZone }).format(0) } catch { throw new ExpertsError('invalid-routine', 'timeZone must be a valid IANA time zone such as Europe/Rome.') }
    if (frequency === 'daily') return { kind: 'daily', daily: { time: `${time}:00`, time_zone: timeZone } }
    if (!Array.isArray(input.weekdays)) throw new ExpertsError('invalid-routine', 'Choose at least one weekday for a weekly routine.')
    const weekdays = [...new Set(input.weekdays)].filter(day => Number.isInteger(day) && day >= 1 && day <= 7).sort((a, b) => a - b)
    if (weekdays.length === 0 || weekdays.length !== input.weekdays.length) throw new ExpertsError('invalid-routine', 'weekdays must be distinct integers from 1 (Monday) to 7 (Sunday).')
    return { kind: 'weekly', weekly: { time: `${time}:00`, time_zone: timeZone, weekdays } }
  }

  #routineView(entry) {
    return {
      id: entry.id,
      title: entry.title,
      prompt: entry.prompt,
      kind: entry.kind,
      status: entry.status,
      scheduledAt: entry.scheduledAt ?? null,
      time: entry.time?.slice(0, 5) ?? null,
      timeZone: entry.timeZone ?? entry.daily?.time_zone ?? null,
      weekdays: Array.isArray(entry.weekdays) ? [...entry.weekdays] : null,
      expression: entry.expression ?? null,
      createdAt: entry.createdAt ?? null,
      updatedAt: entry.updatedAt ?? null,
      executionActive: entry.executionActive === true,
      lastDelivery: entry.lastDelivery ?? null,
    }
  }

  async #routineEntriesForExpert(expertId, schedule) {
    const state = this.store.snapshot()
    const sessionIds = new Set(Object.entries(state.directSessions ?? {}).filter(([, mapping]) => mapping.expertId === expertId).map(([sessionId]) => sessionId))
    const all = await schedule.catalog()
    return Array.isArray(all) ? all.filter(entry => entry?.target?.kind === 'session' && sessionIds.has(entry.target.sessionId)) : []
  }

  #routineFailure(error, fallback = 'The routine could not be saved.') {
    if (error instanceof ExpertsError) return error
    const code = typeof error?.code === 'string' ? error.code : 'routine-failed'
    return new ExpertsError(code, errorText(error) || fallback, code === 'schedule_conflict' ? 409 : 400)
  }

  async listRoutines(expertId) {
    this.#getExpertOrThrow(this.store.snapshot(), expertId)
    try {
      const schedule = this.#scheduleService()
      const entries = await this.#routineEntriesForExpert(expertId, schedule)
      return entries.map(entry => this.#routineView(entry))
    } catch (error) {
      if (error instanceof ExpertsError && error.code === 'schedule-unavailable') return []
      throw error
    }
  }

  async createRoutine(expertId, input) {
    const body = assertRecord(input, 'Routine')
    this.#getExpertOrThrow(this.store.snapshot(), expertId)
    const title = cleanSingleLine(body.title, 'Routine title', 120, { required: true })
    const prompt = cleanMultiline(body.prompt, 'Routine instruction', this.limits.maxInstructionsChars, { required: true })
    const timing = this.#routineTiming(body)
    const schedule = this.#scheduleService()
    const { sessionId } = await this.openDirectChat(expertId, { mode: 'latest' })
    try {
      const entry = await schedule.create({ title, prompt, timing, target: { kind: 'session', sessionId } }, sessionId)
      return this.#routineView(entry)
    } catch (error) {
      throw this.#routineFailure(error)
    }
  }

  async updateRoutine(expertId, routineId, input) {
    this.#getExpertOrThrow(this.store.snapshot(), expertId)
    const body = assertRecord(input, 'Routine update')
    const schedule = this.#scheduleService()
    const owned = await this.#routineEntriesForExpert(expertId, schedule)
    if (!owned.some(entry => entry.id === routineId)) throw new ExpertsError('routine-not-found', 'Routine not found for this expert.', 404)
    const patch = {}
    const has = key => Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined
    if (has('title')) patch.title = cleanSingleLine(body.title, 'Routine title', 120, { required: true })
    if (has('prompt')) patch.prompt = cleanMultiline(body.prompt, 'Routine instruction', this.limits.maxInstructionsChars, { required: true })
    if (has('active')) {
      if (typeof body.active !== 'boolean') throw new ExpertsError('invalid-routine', 'active must be a boolean.')
      patch.active = body.active
    }
    if (has('frequency') || has('time') || has('timeZone') || has('weekdays')) patch.timing = this.#routineTiming(body)
    if (Object.keys(patch).length === 0) throw new ExpertsError('invalid-routine', 'The routine update has no changes.')
    try {
      const result = await schedule.edit({
        id: routineId, action: 'update', patch,
        ...(typeof body.updatedAt === 'string' ? { expectedUpdatedAt: body.updatedAt } : {}),
      })
      if (result?.code === 'schedule_not_found') throw new ExpertsError('routine-not-found', 'Routine not found.', 404)
      if (result?.code === 'schedule_conflict') throw new ExpertsError('routine-conflict', 'The routine changed elsewhere. Reload and try again.', 409)
      if (result?.code) throw new ExpertsError(result.code, 'The routine could not be updated.', 400)
      return this.#routineView(result)
    } catch (error) {
      throw this.#routineFailure(error)
    }
  }

  async deleteRoutine(expertId, routineId) {
    this.#getExpertOrThrow(this.store.snapshot(), expertId)
    const schedule = this.#scheduleService()
    const owned = await this.#routineEntriesForExpert(expertId, schedule)
    if (!owned.some(entry => entry.id === routineId)) throw new ExpertsError('routine-not-found', 'Routine not found for this expert.', 404)
    try {
      const result = await schedule.edit({ id: routineId, action: 'delete' })
      if (result?.deleted === true) return { deleted: true, id: routineId }
      if (result?.code === 'schedule_not_found') throw new ExpertsError('routine-not-found', 'Routine not found.', 404)
      throw new ExpertsError(result?.code || 'routine-delete-failed', 'The routine could not be deleted.', 400)
    } catch (error) {
      throw this.#routineFailure(error)
    }
  }

  async runRoutine(expertId, routineId) {
    this.#getExpertOrThrow(this.store.snapshot(), expertId)
    const schedule = this.#scheduleService()
    const owned = await this.#routineEntriesForExpert(expertId, schedule)
    if (!owned.some(entry => entry.id === routineId)) throw new ExpertsError('routine-not-found', 'Routine not found for this expert.', 404)
    if (typeof schedule.run !== 'function') throw new ExpertsError('routine-run-unavailable', 'Running a routine on demand is not available in this DSH profile.', 409)
    try {
      const result = await schedule.run({ id: routineId })
      if (result?.code === 'schedule_not_found') throw new ExpertsError('routine-not-found', 'Routine not found.', 404)
      if (result?.code === 'schedule_execution_pending') throw new ExpertsError('routine-pending', 'This routine is already running.', 409)
      if (result?.code) throw new ExpertsError(result.code, 'The routine could not be started.', 400)
      return this.#routineView(result)
    } catch (error) {
      throw this.#routineFailure(error)
    }
  }

  async #deleteExpertRoutines(directSessionIds) {
    if (directSessionIds.length === 0) return
    try {
      const schedule = this.ctx.get('schedule')
      if (!schedule || typeof schedule.catalog !== 'function' || typeof schedule.edit !== 'function') return
      const ids = new Set(directSessionIds)
      const entries = await schedule.catalog()
      for (const entry of entries) {
        if (entry?.target?.kind !== 'session' || !ids.has(entry.target.sessionId) || entry.status === 'ended') continue
        try { await schedule.edit({ id: entry.id, action: 'delete' }) } catch (error) {
          this.logger?.warn?.(`dsh-experts: routine ${entry.id} was not removed with its expert (${error?.code ?? 'error'})`)
        }
      }
    } catch (error) {
      this.logger?.warn?.(`dsh-experts: could not inspect routines while deleting an expert (${error?.code ?? 'error'})`)
    }
  }

  // -------------------------------------------------------------------------
  // Teams and slash commands
  // -------------------------------------------------------------------------

  async #nativeCommandConflict(command, ownTeamId) {
    if (RESERVED_COMMANDS.has(command)) return true
    const commands = this.ctx.get('commands')
    if (!commands || typeof commands.find !== 'function') return false
    const agents = this.ctx.get('agents')
    const live = agents && typeof agents.list === 'function' ? agents.list() : []
    for (const agent of live) {
      try {
        const found = commands.find(agent, command)
        if (found && found.definitionId !== `dsh-experts:team:${ownTeamId}`) return true
      } catch { /* an unrelated broken agent scope does not block validation */ }
    }
    return false
  }

  async saveTeam(input) {
    const body = assertRecord(input, 'Team')
    const creating = body.id === undefined || body.id === null || body.id === ''
    const id = creating ? newId('team') : String(body.id)
    if (!/^(?:team_[a-f0-9]{12}|[A-Za-z0-9_-]{1,80})$/.test(id)) throw new ExpertsError('invalid-id', 'Invalid team id.')
    const has = key => Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined
    const current = this.store.snapshot()
    if (!creating) this.#getTeamOrThrow(current, id)
    if (creating && Object.keys(current.teams).length >= this.limits.maxTeams) {
      throw new ExpertsError('team-limit', `The library already has ${this.limits.maxTeams} teams. Delete a team before creating another.`, 409)
    }
    // Shape and length checks need no stored state: validate them before the
    // transaction, then merge only the fields this request actually carries.
    const name = cleanSingleLine(body.name, 'Team name', this.limits.maxNameChars, { required: creating || has('name') })
    let description
    if (has('description')) {
      if (typeof body.description !== 'string') throw new ExpertsError('invalid-field', 'Description must be a string.')
      description = body.description.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
      if (description.length > this.limits.maxDescriptionChars) throw new ExpertsError('field-too-long', `Description must be at most ${this.limits.maxDescriptionChars} characters.`)
    }
    let requestedExpertIds
    if (has('expertIds')) {
      if (!Array.isArray(body.expertIds)) throw new ExpertsError('invalid-field', 'expertIds must be an array of expert ids.')
      const unique = []
      for (const value of body.expertIds) {
        if (typeof value !== 'string' || value.length === 0) throw new ExpertsError('invalid-field', 'Every expertIds entry must be a non-empty string.')
        if (!unique.includes(value)) unique.push(value)
      }
      if (unique.length > this.limits.maxTeamMembers) throw new ExpertsError('team-too-large', `A team can contain at most ${this.limits.maxTeamMembers} experts.`)
      requestedExpertIds = unique
    }
    let requestedLeaderId
    if (has('leaderId')) {
      if (body.leaderId !== null && typeof body.leaderId !== 'string') throw new ExpertsError('invalid-field', 'leaderId must be a team member id or null.')
      requestedLeaderId = body.leaderId
    }
    const explicitCommand = has('command') && body.command !== null
    const requestedCommand = explicitCommand ? normalizeCommand(body.command) : undefined
    const timestamp = now()
    let savedTeam
    await this.store.transact(async state => {
      const live = creating ? undefined : this.#getTeamOrThrow(state, id)
      if (creating && Object.keys(state.teams).length >= this.limits.maxTeams) {
        throw new ExpertsError('team-limit', `The library already has ${this.limits.maxTeams} teams. Delete a team before creating another.`, 409)
      }
      // Merge onto the state the transaction actually sees. The owner form and
      // the lead's `experts` tool can save the same team concurrently, and each
      // one only carries the fields it edits: unsent fields must survive.
      const nextName = has('name') ? name : live.name
      const nextDescription = has('description') ? description : (live?.description ?? '')
      // Revalidate membership against the experts that exist inside the
      // transaction, so an expert deleted since the snapshot cannot stay
      // referenced by the saved team.
      let nextExpertIds
      if (requestedExpertIds !== undefined) {
        for (const expertId of requestedExpertIds) this.#getExpertOrThrow(state, expertId)
        nextExpertIds = requestedExpertIds
      } else {
        // A carried-over list can only be stale for data written before this
        // check existed: drop the missing member instead of blocking an
        // unrelated rename.
        nextExpertIds = (live?.expertIds ?? []).filter(expertId => state.experts[expertId])
      }
      let nextLeaderId = requestedLeaderId !== undefined ? requestedLeaderId : (live?.leaderId ?? null)
      if (nextLeaderId !== null && !nextExpertIds.includes(nextLeaderId)) {
        if (requestedLeaderId !== undefined && requestedLeaderId !== null) {
          throw new ExpertsError('invalid-leader', 'The team leader must be one of the team members.')
        }
        nextLeaderId = null
      }
      if (nextLeaderId === null && nextExpertIds.length > 0) nextLeaderId = nextExpertIds[0]
      // Re-check command uniqueness inside the serialized transaction: two
      // concurrent creates can pass the snapshot validation with the same
      // derived command.
      const taken = value => Object.values(state.teams).some(item => item.id !== id && item.command === value)
      let finalCommand
      if (requestedCommand !== undefined) {
        finalCommand = requestedCommand
        if (taken(finalCommand) || await this.#nativeCommandConflict(finalCommand, id)) {
          throw new ExpertsError('command-unavailable', `/${finalCommand} is already in use. Choose another command name.`, 409)
        }
      } else if (live) {
        finalCommand = live.command
        if (taken(finalCommand)) {
          throw new ExpertsError('command-unavailable', `/${finalCommand} is already in use. Choose another command name.`, 409)
        }
      } else {
        const base = commandFromName(nextName)
        finalCommand = base
        for (let index = 2; index < 100; index++) {
          if (!taken(finalCommand) && !(await this.#nativeCommandConflict(finalCommand, id))) break
          finalCommand = `${base.slice(0, 28)}-${index}`
        }
        if (taken(finalCommand) || await this.#nativeCommandConflict(finalCommand, id)) {
          throw new ExpertsError('command-unavailable', 'Could not derive a free slash command. Set a command explicitly.', 409)
        }
      }
      const next = {
        id,
        name: nextName,
        description: nextDescription,
        command: finalCommand,
        expertIds: nextExpertIds,
        leaderId: nextLeaderId,
        createdAt: live?.createdAt ?? timestamp,
        updatedAt: timestamp,
      }
      savedTeam = next
      state.teams[id] = next
    })
    this.syncCommands()
    this.syncAllAgents()
    return this.teamView(savedTeam)
  }

  async deleteTeam(id) {
    const state = this.store.snapshot()
    this.#getTeamOrThrow(state, id)
    await this.store.transact(draft => {
      this.#getTeamOrThrow(draft, id)
      delete draft.teams[id]
      for (const session of Object.values(draft.sessions)) {
        if (session.teamId === id) session.teamId = null
      }
    })
    this.syncCommands()
    this.syncAllAgents()
    return { deleted: true, id }
  }

  syncCommands() {
    const commands = this.ctx.get('commands')
    if (!commands || typeof commands.register !== 'function') return
    const teams = Object.values(this.store.snapshot().teams)
    const byId = new Map(teams.map(team => [team.id, team]))
    for (const [teamId, registration] of [...this.commandRegistrations]) {
      const team = byId.get(teamId)
      const signature = team ? `${team.command}\u0000${team.name}\u0000${team.description}` : ''
      if (!team || signature !== registration.signature) {
        try { registration.dispose() } catch { /* keep syncing */ }
        this.commandRegistrations.delete(teamId)
      }
    }
    for (const team of teams) {
      if (this.commandRegistrations.has(team.id)) continue
      try {
        const dispose = commands.register({
          definitionId: `dsh-experts:team:${team.id}`,
          name: team.command,
          description: `Activate the "${team.name}" expert team`,
          input: { hint: '[task]' },
          handler: async ({ agent, rawInput, signal }) => {
            try {
              const root = this.rootOf(agent)
              if (root.id !== agent.id) return { kind: 'error', text: 'Expert teams can only be activated from the main chat.' }
              await this.activateTeam(root, team.id, signal)
              const task = typeof rawInput === 'string' ? rawInput.trim() : ''
              if (task.length > 0) {
                if (typeof agent.steer !== 'function') throw new ExpertsError('agent-input-unavailable', 'This chat cannot accept the task after the command.')
                agent.steer(frozenUserMessage(task))
              }
              return {
                kind: 'success',
                text: task.length > 0
                  ? `Expert team "${team.name}" activated. Task sent to the lead.`
                  : `Expert team "${team.name}" activated. Type a request to put the team to work.`,
              }
            } catch (error) {
              return { kind: 'error', text: errorText(error) }
            }
          },
        })
        this.commandRegistrations.set(team.id, {
          command: team.command,
          signature: `${team.command}\u0000${team.name}\u0000${team.description}`,
          dispose,
        })
      } catch (error) {
        this.logger?.warn?.(`dsh-experts: could not register /${team.command} (${error?.code ?? 'error'})`)
      }
    }
  }

  syncAdminCommand() {
    if (this.adminCommandRegistration || this.disposed) return
    const commands = this.ctx.get('commands')
    if (!commands || typeof commands.register !== 'function') return
    try {
      const dispose = commands.register({
        definitionId: 'dsh-experts:assistant',
        name: TOOL_ADMIN,
        description: 'Ask the lead to create or update experts and teams',
        input: { hint: '[request]' },
        handler: async ({ agent, rawInput }) => {
          try {
            const root = this.rootOf(agent)
            if (root.id !== agent.id) return { kind: 'error', text: 'Ask the lead to manage experts from the main chat.' }
            if (this.isDirectAgent(agent)) return { kind: 'error', text: 'A direct expert chat cannot change the roster. Open the main chat or use the Ask the agent button in the studio.' }
            const request = typeof rawInput === 'string' ? rawInput.trim() : ''
            if (request.length === 0) {
              return { kind: 'success', text: 'Add a request after /experts, for example: /experts create a data analyst named Ada and put her in a team called Growth Studio.' }
            }
            if (typeof agent.steer !== 'function') throw new ExpertsError('agent-input-unavailable', 'This chat cannot accept the request after the command.')
            const orchestration = [
              'Use the `experts` tool to carry out this request in the local Experts library. Make the requested changes, then report the expert names and handles (and the team command, if any). If an essential detail is ambiguous, ask one concise question first.',
              `User request: ${request}`,
            ].join('\n\n')
            agent.steer(frozenUserMessage(orchestration))
            return { kind: 'success', text: 'Experts request sent to the lead. The agent can update the roster for you.' }
          } catch (error) {
            return { kind: 'error', text: errorText(error) }
          }
        },
      })
      this.adminCommandRegistration = { dispose }
    } catch (error) {
      this.logger?.warn?.(`dsh-experts: could not register /${TOOL_ADMIN} (${error?.code ?? 'error'})`)
    }
  }

  // -------------------------------------------------------------------------
  // Prompts and agent lifecycle
  // -------------------------------------------------------------------------

  rootOf(agent) {
    const subagents = this.ctx.get('subagents')
    if (subagents && typeof subagents.rootOf === 'function') {
      try { return subagents.rootOf(agent) } catch { /* ordinary live agent */ }
    }
    return agent
  }

  teamworkEnabled(root) {
    const teams = this.ctx.get('agentTeams')
    if (!teams || typeof teams.isEnabled !== 'function') return false
    try { return teams.isEnabled(root) === true } catch { return false }
  }

  #rootGuideText(agent) {
    const state = this.store.snapshot()
    const session = state.sessions[agent.id]
    const team = session?.teamId ? state.teams[session.teamId] : undefined
    if (!team) return ''
    const experts = team.expertIds.map(id => state.experts[id]).filter(Boolean)
    return buildTeamGuide({
      team,
      experts,
      teamworkEnabled: this.teamworkEnabled(agent),
      maxActiveExperts: this.limits.maxActiveExperts,
    })
  }

  #attachRootPrompt(agent) {
    const current = this.promptRegistrations.get(agent.id)
    if (current?.kind === 'root') return
    if (current) this.#releasePrompt(agent.id)
    const systemPrompt = agent.ctx?.systemPrompt
    if (!systemPrompt || typeof systemPrompt.section !== 'function') return
    const dispose = systemPrompt.section({
      name: ROOT_PROMPT_SECTION,
      order: systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX') + 10,
      interpolate: false,
      retirement: 'The expert team is no longer active. Do not use its roster or expert delegation guidance.',
      text: () => this.#rootGuideText(agent),
    })
    this.promptRegistrations.set(agent.id, { kind: 'root', name: ROOT_PROMPT_SECTION, dispose })
  }

  #attachExpertPrompt(agent, assignment) {
    const current = this.promptRegistrations.get(agent.id)
    if (current?.kind === 'child') return
    if (current) this.#releasePrompt(agent.id)
    const systemPrompt = agent.ctx?.systemPrompt
    if (systemPrompt && typeof systemPrompt.section === 'function') {
      const text = buildExpertPersona({ teamName: assignment.teamName, snapshot: assignment.snapshot })
      const dispose = systemPrompt.section({
        name: EXPERT_PROMPT_SECTION,
        order: systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX') + 10,
        interpolate: false,
        retirement: 'The expert role for this teammate is no longer active.',
        text,
      })
      this.promptRegistrations.set(agent.id, { kind: 'child', name: EXPERT_PROMPT_SECTION, dispose })
    }
    if (!this.restrictionRegistrations.has(agent.id) && typeof agent.ctx?.tools?.restrict === 'function') {
      try {
        const dispose = agent.ctx.tools.restrict({ deny: [TOOL_ADMIN, TOOL_DELEGATE] })
        this.restrictionRegistrations.set(agent.id, dispose)
      } catch { /* tool visibility is not required for the role itself */ }
    }
  }

  #attachDirectPrompt(agent, expertId) {
    const current = this.promptRegistrations.get(agent.id)
    if (current?.kind === 'direct' && current.expertId === expertId) return
    if (current) this.#releasePrompt(agent.id)
    const systemPrompt = agent.ctx?.systemPrompt
    if (systemPrompt && typeof systemPrompt.section === 'function') {
      const dispose = systemPrompt.section({
        name: DIRECT_PROMPT_SECTION,
        order: systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX') + 10,
        interpolate: false,
        retirement: 'The direct expert persona for this chat is no longer active.',
        text: () => {
          const expert = this.store.snapshot().experts[expertId]
          return expert ? buildDirectPersona({ expert, memory: expert.memory ?? [] }) : ''
        },
      })
      this.promptRegistrations.set(agent.id, { kind: 'direct', expertId, name: DIRECT_PROMPT_SECTION, dispose })
    }
    if (!this.restrictionRegistrations.has(agent.id) && typeof agent.ctx?.tools?.restrict === 'function') {
      try {
        const dispose = agent.ctx.tools.restrict({ deny: [TOOL_ADMIN, TOOL_DELEGATE] })
        this.restrictionRegistrations.set(agent.id, dispose)
      } catch { /* tool visibility is not required for the role itself */ }
    }
    if (!this.directToolRegistrations.has(agent.id) && typeof agent.ctx?.tools?.register === 'function') {
      try {
        const dispose = agent.ctx.tools.register(createMemoryTool(this))
        if (typeof dispose === 'function') this.directToolRegistrations.set(agent.id, dispose)
      } catch (error) {
        this.logger?.warn?.(`dsh-experts: the expert memory tool was not attached (${error?.code ?? 'error'})`)
      }
    }
  }

  #releasePrompt(agentId) {
    const registration = this.promptRegistrations.get(agentId)
    if (!registration) return
    try { registration.dispose() } catch { /* already gone */ }
    this.promptRegistrations.delete(agentId)
  }

  releaseAgent(agentId) {
    // A direct chat handle is bound to one live Agent. Once that Agent is
    // disposed the old handle is stale; a later openDirectChat resumes and
    // records a fresh handle. Keeping the stale entry would leak it until
    // plugin unload.
    if (this.directHandles.has(agentId)) this.directHandles.delete(agentId)
    this.#releasePrompt(agentId)
    const directTool = this.directToolRegistrations.get(agentId)
    if (directTool) {
      try { directTool() } catch { /* already gone */ }
      this.directToolRegistrations.delete(agentId)
    }
    const restriction = this.restrictionRegistrations.get(agentId)
    if (restriction) {
      try { restriction() } catch { /* already gone */ }
      this.restrictionRegistrations.delete(agentId)
    }
  }

  #findAssignment(childId) {
    const state = this.store.snapshot()
    for (const [rootSessionId, session] of Object.entries(state.sessions)) {
      for (const instance of Object.values(session.instances)) {
        if (instance?.childSessionId === childId) return { instance, rootSessionId }
      }
    }
    return undefined
  }

  syncAgent(agent) {
    if (this.disposed || !agent?.id) return
    const pending = this.pendingAssignments.get(agent.id)
    if (pending) {
      this.#attachExpertPrompt(agent, pending)
      return
    }
    const state = this.store.snapshot()
    const direct = state.directSessions?.[agent.id]
    if (direct && state.experts[direct.expertId]) {
      this.#attachDirectPrompt(agent, direct.expertId)
      return
    }
    const session = state.sessions[agent.id]
    const team = session?.teamId ? state.teams[session.teamId] : undefined
    if (team) {
      this.#attachRootPrompt(agent)
      return
    }
    const found = this.#findAssignment(agent.id)
    if (found) {
      this.#attachExpertPrompt(agent, found.instance)
      return
    }
    this.releaseAgent(agent.id)
  }

  syncAllAgents() {
    const agents = this.ctx.get('agents')
    if (!agents || typeof agents.list !== 'function') return
    for (const agent of agents.list()) this.syncAgent(agent)
  }

  async activateTeam(root, teamId, signal) {
    if (this.disposed) throw new ExpertsError('plugin-disposed', 'The Experts plugin is not active.')
    if (this.isDirectAgent(root)) {
      throw new ExpertsError('direct-expert-cannot-team', 'A direct expert chat cannot activate an expert team. Open the main chat instead.', 409)
    }
    const state = this.store.snapshot()
    const team = this.#getTeamOrThrow(state, teamId)
    const agentTeams = this.ctx.get('agentTeams')
    if (!agentTeams || typeof agentTeams.setEnabled !== 'function') throw new ExpertsError('teamwork-unavailable', 'Native Agent Teams is not available in this profile.')
    const live = this.ctx.get('agents')?.get?.(root.id)
    if (live !== root) throw new ExpertsError('session-not-live', 'Open the chat before activating a team.', 409)
    if (signal?.aborted) throw new ExpertsError('cancelled', 'The request was cancelled.', 409)
    try {
      await agentTeams.setEnabled(root, true, signal)
    } catch (error) {
      throw new ExpertsError('teamwork-unavailable', errorText(error), 409)
    }
    await this.store.transact(draft => {
      const session = draft.sessions[root.id] ?? (draft.sessions[root.id] = { teamId: null, instances: {} })
      if (!session.instances) session.instances = {}
      session.teamId = team.id
    })
    this.#attachRootPrompt(root)
    return { activated: true, team: this.teamView(team) }
  }

  async deactivateTeam(root) {
    const live = this.ctx.get('agents')?.get?.(root.id)
    if (live !== root) throw new ExpertsError('session-not-live', 'Open the chat before changing its team.', 409)
    await this.store.transact(draft => {
      const session = draft.sessions[root.id]
      if (session) session.teamId = null
    })
    this.#releasePrompt(root.id)
    return { deactivated: true }
  }

  // -------------------------------------------------------------------------
  // Session view and delegation
  // -------------------------------------------------------------------------

  async sessionView(agent, viewingSessionId = agent.id) {
    const root = this.rootOf(agent)
    const isRoot = root.id === agent.id
    const state = this.store.snapshot()
    const session = state.sessions[root.id]
    const team = session?.teamId ? state.teams[session.teamId] : undefined
    const directMapping = state.directSessions?.[root.id]
    const directExpert = directMapping ? state.experts[directMapping.expertId] : undefined
    const leader = team ? state.experts[team.leaderId] ?? state.experts[team.expertIds?.[0]] : undefined
    const instances = []
    let activity = new Map()
    const subagents = this.ctx.get('subagents')
    if (isRoot && subagents && typeof subagents.listDescendants === 'function') {
      try {
        const rows = await subagents.listDescendants(root.id)
        activity = new Map(rows.map(row => [row.id, row.activity]))
      } catch { /* a missing catalog leaves activity unknown */ }
    }
    for (const instance of Object.values(session?.instances ?? {})) {
      const current = state.experts[instance.expertId]
      instances.push({
        expertId: instance.expertId,
        childSessionId: instance.childSessionId,
        agentName: instance.agentName,
        teamId: instance.teamId,
        createdAt: instance.createdAt,
        activity: activity.get(instance.childSessionId) ?? (isRoot ? 'missing' : 'unknown'),
        snapshot: structuredClone(instance.snapshot),
        avatar: current ? this.#avatarView(current) : null,
      })
    }
    const activeCount = instances.filter(instance => instance.activity === 'running').length
    return {
      viewingSessionId,
      rootSessionId: root.id,
      isRoot,
      activeTeamId: team?.id ?? null,
      team: team ? this.teamView(team) : null,
      leader: leader ? this.expertView(leader) : null,
      teamworkEnabled: isRoot ? this.teamworkEnabled(root) : false,
      direct: directExpert ? { expertId: directExpert.id, expert: this.expertView(directExpert) } : null,
      instances,
      capacity: isRoot
        ? { used: activeCount, running: activeCount, limit: this.limits.maxActiveExperts }
        : null,
    }
  }

  async sessionViewForId(sessionId) {
    const agent = this.ctx.get('agents')?.get?.(sessionId)
    if (!agent) {
      const state = this.store.snapshot()
      const directMapping = state.directSessions?.[sessionId]
      const directExpert = directMapping ? state.experts[directMapping.expertId] : undefined
      return {
        viewingSessionId: sessionId, rootSessionId: null, isRoot: false, activeTeamId: null, team: null, teamworkEnabled: false,
        direct: directExpert ? { expertId: directExpert.id, expert: this.expertView(directExpert) } : null,
        instances: [], capacity: null,
      }
    }
    return this.sessionView(agent, sessionId)
  }

  #agentName(expert, used) {
    const slug = slugify(expert.name || expert.id, 'expert').replace(/_/g, '-').slice(0, 20).replace(/-+$/g, '') || 'expert'
    const base = `${EXPERT_AGENT_PREFIX}${slug}`.slice(0, 32)
    let candidate = base
    let suffix = 2
    while (used.has(candidate) || candidate === 'lead') {
      const tail = `-${suffix++}`
      candidate = `${base.slice(0, 32 - tail.length)}${tail}`
    }
    used.add(candidate)
    return candidate
  }

  #nativeError(error, fallback) {
    if (error instanceof ExpertsError) return error
    const code = error && typeof error.code === 'string' ? error.code : 'runtime-error'
    return new ExpertsError(code, errorText(error) || fallback, 409)
  }

  #claimActiveSlot(rootId, active) {
    const limit = this.limits.maxActiveExperts
    const pending = this.delegationReservations.get(rootId) ?? 0
    if (active.length + pending >= limit) {
      const names = active.map(instance => instance.snapshot?.name || instance.expertId).filter(Boolean).join(', ')
      const wait = names ? `Wait for ${names} to finish` : 'Wait for the active expert to finish'
      throw new ExpertsError('expert-busy', `Only one expert can work at a time in this chat. ${wait} before consulting another expert.`, 409)
    }
    this.delegationReservations.set(rootId, pending + 1)
    let released = false
    return () => {
      if (released) return
      released = true
      const next = (this.delegationReservations.get(rootId) ?? 1) - 1
      if (next > 0) this.delegationReservations.set(rootId, next)
      else this.delegationReservations.delete(rootId)
    }
  }

  #runningInstances(state, rootId, rows) {
    const running = new Set(rows.filter(row => row && row.activity === 'running').map(row => row.id))
    return Object.values(state.sessions[rootId]?.instances ?? {}).filter(instance => running.has(instance.childSessionId))
  }

  async #startExpert(root, team, expert, expertId, task, signal) {
    const subagents = this.ctx.get('subagents')
    let used = new Set()
    try {
      const rows = await subagents.listDescendants(root.id, signal)
      used = new Set(rows.filter(row => row && row.parentId === root.id && typeof row.path === 'string').map(row => row.path))
    } catch { /* naming can still succeed; the runtime is authoritative */ }
    let lastError
    for (let attempt = 0; attempt < 5; attempt++) {
      const childId = randomUUID()
      const agentName = this.#agentName(expert, used)
      const snapshot = { name: expert.name, role: expert.role, instructions: expert.instructions, model: expert.model ? { ...expert.model } : null }
      const pending = { teamId: team.id, teamName: team.name, expertId, snapshot, agentName }
      this.pendingAssignments.set(childId, pending)
      try {
        const activation = await subagents.startActivation({
          provider: this.limits.spawnProvider,
          label: `Expert: ${expert.name}`,
          name: agentName,
          prompt: [{ type: 'text', text: task }],
          parent: root,
          signal,
          delivery: 'parent',
          childId,
          ...(expert.model ? { agentOptions: { provider: expert.model.provider, model: expert.model.model } } : {}),
        })
        const instance = {
          expertId,
          childSessionId: activation.childId,
          agentName: activation.name || agentName,
          teamId: team.id,
          teamName: team.name,
          snapshot,
          createdAt: now(),
        }
        let warning
        try {
          await this.store.transact(draft => {
            const slot = draft.sessions[root.id] ?? (draft.sessions[root.id] = { teamId: team.id, instances: {} })
            if (!slot.instances) slot.instances = {}
            slot.instances[expertId] = instance
          })
          this.pendingAssignments.delete(childId)
        } catch (error) {
          warning = 'The expert started, but its assignment could not be saved. It will work for this process; reload may lose the association.'
          this.logger?.warn?.(`dsh-experts: could not save expert assignment (${error?.code ?? 'error'})`)
        }
        return {
          status: 'started',
          expertId,
          expertName: expert.name,
          agentName: instance.agentName,
          childSessionId: instance.childSessionId,
          ...(warning ? { warning } : {}),
        }
      } catch (error) {
        this.pendingAssignments.delete(childId)
        lastError = error
        if (error && error.code === 'DUPLICATE_AGENT_NAME') continue
        throw this.#nativeError(error, 'The expert teammate could not be started.')
      }
    }
    throw this.#nativeError(lastError, 'The expert teammate could not be started with a unique name.')
  }

  async delegate(caller, input, signal) {
    const body = assertRecord(input, 'Delegation')
    const expertId = typeof body.expertId === 'string' ? body.expertId.trim() : ''
    const task = typeof body.task === 'string' ? body.task.trim() : ''
    if (!expertId) throw new ExpertsError('missing-expert', 'expert_id is required.')
    if (!task) throw new ExpertsError('missing-task', 'task must be a non-empty description for the expert.')
    if (task.length > 60000) throw new ExpertsError('task-too-long', 'The task is too long (maximum 60,000 characters).')
    if (signal?.aborted) throw new ExpertsError('cancelled', 'The delegation was cancelled.', 409)
    const root = this.rootOf(caller)
    if (root.id !== caller.id) throw new ExpertsError('lead-only', 'Only the lead of the main chat can delegate to saved experts.')
    if (this.isDirectAgent(caller)) throw new ExpertsError('direct-expert-cannot-delegate', 'A direct expert chat cannot delegate to expert teams.', 409)
    const subagents = this.ctx.get('subagents')
    if (!subagents || typeof subagents.startActivation !== 'function') throw new ExpertsError('subagents-unavailable', 'Native subagents are not available in this profile.')
    const state = this.store.snapshot()
    const session = state.sessions[root.id]
    const team = session?.teamId ? state.teams[session.teamId] : undefined
    if (!team) throw new ExpertsError('no-active-team', 'No expert team is active in this chat. Activate one with its /command or by typing @ and choosing a team.')
    if (!team.expertIds.includes(expertId)) throw new ExpertsError('expert-not-in-team', `That expert is not a member of the active team "${team.name}".`)
    const expert = this.#getExpertOrThrow(state, expertId)
    if (team.leaderId === expertId) {
      throw new ExpertsError('team-leader-direct', 'The selected team leader answers directly in this chat and cannot be delegated to. Consult another team member instead.')
    }
    if (!this.teamworkEnabled(root)) throw new ExpertsError('teamwork-disabled', 'Native Agent teamwork is disabled for this chat. Re-enable it from the model menu or the Experts dock before delegating.')
    if (expert.model !== null) await assertModelAvailable(this.ctx.get('llm'), expert.model)
    const desired = desiredSelection(expert, root)
    let rows
    try {
      rows = await subagents.listDescendants(root.id, signal)
    } catch (error) {
      throw this.#nativeError(error, 'Could not inspect the expert teammates.')
    }
    const existing = session.instances?.[expertId]
    if (existing) {
      const present = rows.some(row => row && row.id === existing.childSessionId)
      if (present) {
        const running = new Set(rows.filter(row => row && row.activity === 'running').map(row => row.id))
        const release = running.has(existing.childSessionId)
          ? null
          : this.#claimActiveSlot(root.id, this.#runningInstances(this.store.snapshot(), root.id, rows))
        try {
          await subagents.selectModel(existing.childSessionId, desired, { kind: 'ancestor', agent: root }, signal)
          await subagents.sendMessage(root, existing.childSessionId, [{ type: 'text', text: task }], { signal })
        } catch (error) {
          throw this.#nativeError(error, 'Could not deliver the task to the existing expert teammate.')
        } finally {
          release?.()
        }
        return {
          status: 'messaged',
          expertId,
          expertName: existing.snapshot.name,
          agentName: existing.agentName,
          childSessionId: existing.childSessionId,
        }
      }
      await this.store.transact(draft => {
        const slot = draft.sessions[root.id]
        if (slot?.instances?.[expertId]?.childSessionId === existing.childSessionId) delete slot.instances[expertId]
      })
    }
    const releaseExpertSlot = this.#claimActiveSlot(root.id, this.#runningInstances(this.store.snapshot(), root.id, rows))
    try {
      return await this.#startExpert(root, team, expert, expertId, task, signal)
    } finally {
      releaseExpertSlot()
    }
  }

  // -------------------------------------------------------------------------
  // Tool-facing summaries
  // -------------------------------------------------------------------------

  catalogSummary(agent) {
    const state = this.store.snapshot()
    const root = this.rootOf(agent)
    const session = state.sessions[root.id]
    return {
      experts: Object.values(state.experts).map(expert => ({
        id: expert.id,
        name: expert.name,
        role: expert.role,
        model: expert.model ?? 'chat',
        avatar: expert.avatar ? expert.avatar.source : 'generated',
      })),
      teams: Object.values(state.teams).map(team => ({
        id: team.id,
        name: team.name,
        command: `/${team.command}`,
        description: team.description,
        expertIds: team.expertIds,
        leaderId: team.leaderId,
      })),
      activeTeamId: session?.teamId ?? null,
      teamworkEnabled: root.id === agent.id ? this.teamworkEnabled(root) : false,
      limits: {
        maxExperts: this.limits.maxExperts,
        maxTeams: this.limits.maxTeams,
        maxTeamMembers: this.limits.maxTeamMembers,
        maxActiveExperts: this.limits.maxActiveExperts,
      },
    }
  }
}
