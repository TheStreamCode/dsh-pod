import { EventEmitter } from 'node:events'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ExpertsStore } from '../lib/store.js'
import { ExpertsService } from '../lib/service.js'
import { DEFAULTS } from '../lib/constants.js'

function makeAgentCtx(events) {
  return {
    systemPrompt: {
      getSectionOrder: () => 0,
      section(definition) {
        events.push({ type: 'section', definition })
        return () => events.push({ type: 'section-dispose', name: definition.name })
      },
    },
    tools: {
      restrict(filter) {
        events.push({ type: 'restrict', filter })
        return () => events.push({ type: 'restrict-dispose', filter })
      },
      register(tool) {
        events.push({ type: 'tool-register', tool })
        return () => events.push({ type: 'tool-dispose', name: tool.name })
      },
    },
  }
}

export async function createHarness(options = {}) {
  const rootDir = await mkdtemp(join(tmpdir(), 'dsh-experts-test-'))
  const store = new ExpertsStore({ rootDir, logger: { warn() {} } })
  const emitter = new EventEmitter()
  const commands = new Map()
  const registeredCommands = []
  const children = new Map()
  const calls = { startActivation: [], sendMessage: [], selectModel: [], steer: [], enabled: [], agentCreate: [], agentResume: [], directModelSelect: [], workspaceAttach: [] }
  const models = new Map(options.models ?? [['p', ['m1', 'm2']]])
  let enabled = false
  let rootModel = options.rootModel ?? { provider: 'p', model: 'm1', reasoningEffort: 'high' }
  const agents = new Map()

  const root = {
    id: 'root-session',
    ctx: makeAgentCtx([]),
    model: { current: () => rootModel },
    steer(message) { calls.steer.push(message) },
    session: { header: { cwd: options.cwd ?? rootDir } },
  }
  agents.set(root.id, root)

  const workspaceOptions = options.workspaces === undefined
    ? [{ id: 'ws-root', title: 'Root', directories: [rootDir], sessionIds: [] }]
    : options.workspaces
  const environments = new Map()
  const workspaceRecords = Array.isArray(workspaceOptions)
    ? workspaceOptions.map(workspace => {
      const defaultEnvironmentId = workspace.defaultEnvironmentId ?? `${workspace.id}-env`
      const directories = workspace.directories ?? (workspace.main ? [workspace.main] : [rootDir])
      environments.set(defaultEnvironmentId, {
        id: defaultEnvironmentId,
        resources: directories.map(directory => ({ kind: 'dir', path: directory })),
      })
      const record = {
        id: workspace.id,
        title: workspace.title ?? workspace.id,
        defaultEnvironmentId,
        sessionIds: [...(workspace.sessionIds ?? [])],
        async attachSession(sessionId) {
          calls.workspaceAttach.push({ workspaceId: record.id, sessionId })
          record.sessionIds = [sessionId, ...record.sessionIds]
        },
      }
      return record
    })
    : []
  const workspaceRegistry = Array.isArray(workspaceOptions)
    ? {
      archivedSessionIds: [],
      list: () => workspaceRecords,
      get: id => workspaceRecords.find(workspace => workspace.id === id),
      environments: {
        get(id) { return environments.get(id) },
        mainDirectory(id) {
          const environment = environments.get(id)
          if (!environment) throw new Error(`unknown environment ${id}`)
          return environment.resources[0].path
        },
      },
    }
    : undefined

  const generationCalls = []
  let generationResponse = options.generation ?? JSON.stringify({
    name: 'Maya Chen', role: 'Product strategist', instructions: 'Clarify the product decision, compare the strongest options and recommend the smallest useful next step.',
  })
  let generationReason = { kind: 'stop' }
  const llm = {
    async listProviders() { return [{ id: 'p', name: 'Provider P' }] },
    async listModels(provider) { return (models.get(provider) ?? []).map(id => ({ id, name: id.toUpperCase() })) },
    async isModelInCatalog(provider, model) { return (models.get(provider) ?? []).includes(model) },
    async *stream(request) {
      generationCalls.push(request)
      const value = typeof generationResponse === 'function' ? await generationResponse(request) : generationResponse
      if (value instanceof Error) throw value
      if (value) yield { type: 'text-delta', index: 0, text: value }
      yield { type: 'finish', reason: generationReason }
    },
  }

  const subagents = {
    rootOf(agent) { return directAgents.has(agent.id) ? agent : root },
    async listDescendants(rootId) {
      return [...children.values()].map(child => ({
        id: child.id, parentId: root.id, path: child.name, activity: child.activity ?? 'inactive', kind: 'child',
      }))
    },
    async startActivation(spec) {
      calls.startActivation.push(spec)
      if ([...children.values()].some(child => child.name === spec.name)) {
        const error = new Error(`duplicate name ${spec.name}`)
        error.code = 'DUPLICATE_AGENT_NAME'
        throw error
      }
      const childEvents = []
      const child = {
        id: spec.childId,
        name: spec.name,
        activity: 'running',
        ctx: makeAgentCtx(childEvents),
        events: childEvents,
        parentId: spec.parent.id,
        spec,
      }
      children.set(child.id, child)
      agents.set(child.id, child)
      emitter.emit('agent/created', { agent: child })
      return {
        childId: child.id,
        name: child.name,
        messageId: 'msg-initial',
        result: Promise.resolve({ output: [], stopReason: 'completed' }),
        dispose: async () => {},
      }
    },
    async sendMessage(sender, targetId, content) {
      calls.sendMessage.push({ sender, targetId, content })
      return 'msg-followup'
    },
    async selectModel(childId, selection, authority) {
      calls.selectModel.push({ childId, selection, authority })
      return selection
    },
    capacityOf() { return { running: children.size, limit: 8 } },
  }

  const commandService = {
    register(definition) {
      if (commands.has(definition.name)) throw new Error(`duplicate command ${definition.name}`)
      commands.set(definition.name, definition)
      registeredCommands.push(definition)
      return () => {
        if (commands.get(definition.name) === definition) commands.delete(definition.name)
      }
    },
    find(_agent, name) { return commands.get(name) },
    list() { return [...commands.values()] },
  }

  const agentTeams = {
    isEnabled(agent) { return enabled && (agent.id === root.id || subagents.rootOf(agent).id === root.id) },
    async setEnabled(agent, value) { enabled = value; calls.enabled.push(value) },
  }

  const persistedDirect = new Map()
  const directAgents = new Map()
  function makeDirectAgent(options, resumed = false) {
    const events = []
    const header = { cwd: options.meta?.cwd ?? persistedDirect.get(options.sessionId ?? options.resumeSessionId)?.cwd ?? options.cwd ?? process.cwd() }
    let selection = options.agentOptions ?? { provider: 'p', model: 'm1' }
    const agent = {
      id: options.sessionId ?? options.resumeSessionId,
      ctx: makeAgentCtx(events),
      events,
      session: { header },
      get selection() { return selection },
      model: {
        current: () => selection,
        async select(next) { selection = next; calls.directModelSelect.push({ id: agent.id, selection: next }) },
      },
    }
    agents.set(agent.id, agent)
    directAgents.set(agent.id, agent)
    emitter.emit('agent/created', { agent })
    return {
      agent,
      async dispose() {
        agents.delete(agent.id)
        directAgents.delete(agent.id)
        emitter.emit('agent/disposed', { agent })
      },
    }
  }
  const agentRegistry = {
    get: id => agents.get(id),
    list: () => [...agents.values()],
    async create(options) {
      calls.agentCreate.push(options)
      persistedDirect.set(options.sessionId, { cwd: options.meta?.cwd })
      return makeDirectAgent(options)
    },
    async resume(options) {
      calls.agentResume.push(options)
      if (!persistedDirect.has(options.resumeSessionId)) throw new Error('session not found')
      return makeDirectAgent({ ...options, sessionId: options.resumeSessionId }, true)
    },
  }

  const scheduleEntries = []
  let scheduleSequence = 0
  const scheduleCalls = { create: [], edit: [], run: [] }
  function scheduleTimingFields(timing) {
    if (timing?.kind === 'daily') return { kind: 'daily', time: timing.daily.time.slice(0, 5), timeZone: timing.daily.time_zone }
    if (timing?.kind === 'weekly') return { kind: 'weekly', time: timing.weekly.time.slice(0, 5), timeZone: timing.weekly.time_zone, weekdays: [...timing.weekly.weekdays] }
    return { kind: timing?.kind ?? 'unknown' }
  }
  const schedule = {
    async catalog() { return structuredClone(scheduleEntries) },
    async create(request, actorSessionId) {
      scheduleCalls.create.push({ request, actorSessionId })
      const now = String(Date.now())
      const entry = { ...structuredClone(request), ...scheduleTimingFields(request.timing), id: `schedule-${++scheduleSequence}`, status: 'active', scheduledAt: '2099-01-01T08:00:00.000Z', createdAt: now, updatedAt: now }
      delete entry.timing
      scheduleEntries.push(entry)
      return structuredClone(entry)
    },
    async edit(request) {
      scheduleCalls.edit.push(request)
      const index = scheduleEntries.findIndex(entry => entry.id === request.id)
      if (index < 0) return { id: request.id, code: 'schedule_not_found' }
      const current = scheduleEntries[index]
      if (request.expectedUpdatedAt && request.expectedUpdatedAt !== current.updatedAt) return { id: request.id, code: 'schedule_conflict' }
      if (request.action === 'delete') {
        scheduleEntries.splice(index, 1)
        return { id: request.id, deleted: true }
      }
      const next = { ...current, ...structuredClone(request.patch) }
      if (request.patch.timing) Object.assign(next, scheduleTimingFields(request.patch.timing))
      delete next.timing
      if (typeof request.patch.active === 'boolean') next.status = request.patch.active ? 'active' : 'paused'
      next.updatedAt = String(Number(current.updatedAt) + 1)
      scheduleEntries[index] = next
      return structuredClone(next)
    },
    async run(request) {
      scheduleCalls.run.push(request)
      const entry = scheduleEntries.find(item => item.id === request.id)
      if (!entry) return { id: request.id, code: 'schedule_not_found' }
      return structuredClone({ ...entry, executionActive: true })
    },
  }

  const ctx = {
    logger: { warn() {} },
    get(name) {
      return {
        agents: agentRegistry,
        subagents,
        commands: commandService,
        agentTeams,
        llm: options.llm === false ? undefined : llm,
        subagentModelSelection: { allowedRoutes: () => [{ provider: 'p', model: 'm2' }] },
        workingDirectory: { get: session => session?.header?.cwd, defaultDirectory: options.cwd ?? rootDir },
        agentDefaultModel: { currentSelection: () => 'defaultModel' in options ? options.defaultModel : { provider: 'p', model: 'm1' } },
        schedule: options.schedule === false ? undefined : schedule,
        workspaceRegistry,
      }[name]
    },
    on(name, handler) { emitter.on(name, handler); return () => emitter.off(name, handler) },
  }

  const gazeDir = fileURLToPath(new URL('../assets/gaze-3d', import.meta.url))
  const limits = options.limits ? { ...DEFAULTS, ...options.limits } : DEFAULTS
  const service = new ExpertsService({ ctx, store, limits, logger: ctx.logger, gazeDir })
  service.start()

  return {
    rootDir, store, service, root, children, calls, commands, registeredCommands, agents, llm, emitter, directAgents, scheduleEntries, scheduleCalls, generationCalls,
    workspaces: workspaceRecords, environments, workspaceRegistry,
    setGeneration(value) { generationResponse = value },
    setGenerationReason(reason) { generationReason = reason },
    setRootModel(model) { rootModel = model },
    setEnabled(value) { enabled = value },
    setModels(provider, list) { models.set(provider, list) },
    dispose() { service.dispose() },
  }
}
