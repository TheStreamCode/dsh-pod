import { TOOL_ADMIN, TOOL_DELEGATE, TOOL_MEMORY } from './constants.js'
import { ExpertsError } from './errors.js'
import { readAvatarFromWorkspace, validateImageBytes } from './avatars.js'
import { routeAllowedForAgentTool } from './models.js'
import { normalizeModelInput } from './validation.js'

function renderText(_args, value) {
  const text = value && typeof value.text === 'string' ? value.text : JSON.stringify(value)
  return [{ type: 'text', text }]
}

function text(value) {
  return { text: typeof value === 'string' ? value : JSON.stringify(value) }
}

/**
 * Private memory belongs to direct expert chats. The model-facing lead tool
 * may manage the roster but must not read or echo a notebook note into a team
 * chat or the main transcript. The owner UI still reads it through the routes.
 */
function withoutMemory(expert) {
  const { memory: _memory, ...rest } = expert
  return rest
}

function requireId(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) throw new ExpertsError('missing-field', `${label} is required.`)
  return value.trim()
}

function sessionCwd(ctx, agent) {
  const session = agent?.session
  const workingDirectory = ctx.get?.('workingDirectory')
  if (session && workingDirectory && typeof workingDirectory.get === 'function') {
    try {
      const cwd = workingDirectory.get(session)
      if (typeof cwd === 'string' && cwd.trim().length > 0) return cwd.trim()
    } catch { /* fall back to the header */ }
  }
  const headerCwd = session?.header?.cwd
  return typeof headerCwd === 'string' && headerCwd.trim().length > 0 ? headerCwd.trim() : undefined
}

/**
 * The model-facing tools are thin adapters over the same service the owner UI
 * uses. They never touch the store or native runtime directly.
 */
export function createTools(service, ctx) {
  const admin = {
    name: TOOL_ADMIN,
    description: [
      'Manage the local library of custom expert agents and expert teams, and activate a team in this chat.',
      'Use list to inspect experts and teams, save_expert to create or update one expert (name, role, instructions, avatar, model), save_team to compose a team and its slash command, and activate_team to put it to work.',
      'Only the lead of the main chat can use this tool. Expert teammates cannot edit the library.',
    ].join(' '),
    host: 'independent',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'save_expert', 'delete_expert', 'save_team', 'delete_team', 'activate_team', 'deactivate_team'],
          description: 'The operation to perform.',
        },
        expert_id: { type: 'string', description: 'Expert id for save_expert (update), delete_expert or list (expert details, without private memory notes).' },
        team_id: { type: 'string', description: 'Team id for save_team (update), delete_team or activate_team.' },
        name: { type: 'string', description: 'Expert display name, or team name.' },
        role: { type: 'string', description: 'Short expert role shown in the UI and used in the expert persona.' },
        instructions: { type: 'string', description: 'Working instructions for the expert. Stored as the expert persona for new instances.' },
        avatar_svg: { type: 'string', description: 'Complete SVG markup for the expert avatar. It is stored as an image, not injected into the page.' },
        avatar_path: { type: 'string', description: 'Path inside the current workspace to an SVG, PNG, JPEG or WebP image to import as avatar.' },
        reset_avatar: { type: 'boolean', description: 'Return to the bundled animated Gaze 3D avatar instead of keeping a custom image.' },
        gaze_variant: { type: 'integer', description: 'Gaze 3D variant index from 0 to 31. Omit to keep the current choice; a new expert gets a stable default.' },
        handle: { type: 'string', description: 'Unique @mention handle for the expert, for example ada. Derived from the name when omitted.' },
        pinned: { type: 'boolean', description: 'Pin the expert to the top of the roster.' },
        model_provider: { type: 'string', description: 'Pinned model provider. Pass an empty string together with an empty model_id to return to the chat model.' },
        model_id: { type: 'string', description: 'Pinned model id from the DSH model catalog, paired with model_provider.' },
        description: { type: 'string', description: 'Optional short description of the team shown in the slash-command menu.' },
        command: { type: 'string', description: 'Slash command name without the slash. Lowercase letters, digits, underscore or hyphen. Derived from the team name when omitted on creation.' },
        expert_ids: { type: 'array', items: { type: 'string' }, description: 'Ordered expert ids that make up the team. Every id must exist in the library.' },
        leader_id: { type: 'string', description: 'Expert id of the team leader. Must be one of the team members. Defaults to the first member when omitted.' },
      },
      required: ['action'],
    },
    output: { schema: {}, render: renderText },
    async execute(args, exec) {
      const input = args && typeof args === 'object' ? args : {}
      const agent = exec?.agent
      if (!agent) throw new ExpertsError('agent-unavailable', 'This operation requires a live chat agent.')
      const root = service.rootOf(agent)
      if (service.isDirectAgent(agent)) throw new ExpertsError('direct-expert-cannot-admin', 'A direct expert chat cannot manage the roster. Open the main chat or the Experts page to change experts and teams.')
      if (root.id !== agent.id) throw new ExpertsError('lead-only', 'Only the lead of the main chat can manage or activate expert teams.')
      const action = input.action
      if (action === 'list') {
        if (typeof input.expert_id === 'string' && input.expert_id.trim().length > 0) {
          const detail = await service.expertDetail(input.expert_id.trim())
          return text({ ...withoutMemory(detail), activeTeamId: service.catalogSummary(agent).activeTeamId })
        }
        return text(service.catalogSummary(agent))
      }
      if (action === 'save_expert') {
        const expert = {}
        if (input.expert_id !== undefined && input.expert_id !== '') expert.id = requireId(input.expert_id, 'expert_id')
        for (const key of ['name', 'role', 'instructions']) {
          if (input[key] !== undefined) expert[key] = input[key]
        }
        if (input.handle !== undefined) expert.handle = input.handle
        if (input.pinned !== undefined) expert.pinned = input.pinned
        if (input.gaze_variant !== undefined) expert.gazeVariant = input.gaze_variant
        const hasProvider = input.model_provider !== undefined
        const hasModel = input.model_id !== undefined
        if (hasProvider !== hasModel) throw new ExpertsError('invalid-model', 'model_provider and model_id must be supplied together.')
        if (hasProvider) {
          const provider = typeof input.model_provider === 'string' ? input.model_provider.trim() : ''
          const modelId = typeof input.model_id === 'string' ? input.model_id.trim() : ''
          if (provider === '' && modelId === '') {
            expert.model = null
          } else {
            const model = normalizeModelInput({ provider, model: modelId })
            const selectionService = ctx.get('subagentModelSelection')
            if (!routeAllowedForAgentTool(root, model, selectionService)) {
              throw new ExpertsError('model-not-allowed', 'That model is not authorized for agent-chosen subagent routes. Choose an allowed route or ask the user to pin it from the Experts page.')
            }
            expert.model = model
          }
        }
        const avatarModes = [
          input.avatar_svg !== undefined ? 'svg' : null,
          input.avatar_path !== undefined ? 'path' : null,
          input.reset_avatar === true ? 'reset' : null,
        ].filter(Boolean)
        if (avatarModes.length > 1) throw new ExpertsError('conflicting-avatar', 'Use only one of avatar_svg, avatar_path or reset_avatar.')
        const options = {}
        if (avatarModes[0] === 'svg') {
          if (typeof input.avatar_svg !== 'string' || input.avatar_svg.trim().length === 0) throw new ExpertsError('missing-avatar-svg', 'avatar_svg must be a non-empty SVG string.')
          const bytes = Buffer.from(input.avatar_svg, 'utf8')
          validateImageBytes(bytes, service.limits)
          options.avatarBytes = bytes
          options.avatarSource = 'inline-svg'
        } else if (avatarModes[0] === 'path') {
          const bytes = await readAvatarFromWorkspace(input.avatar_path, sessionCwd(ctx, agent), service.limits.maxRasterBytes)
          validateImageBytes(bytes, service.limits)
          options.avatarBytes = bytes
          options.avatarSource = 'file'
        } else if (avatarModes[0] === 'reset') {
          options.resetAvatar = true
        }
        const saved = await service.saveExpert(expert, options)
        return text({ saved: true, expert: withoutMemory(saved), activeTeamId: service.catalogSummary(agent).activeTeamId })
      }
      if (action === 'delete_expert') {
        return text(await service.deleteExpert(requireId(input.expert_id, 'expert_id')))
      }
      if (action === 'save_team') {
        const team = {}
        if (input.team_id !== undefined && input.team_id !== '') team.id = requireId(input.team_id, 'team_id')
        for (const key of ['name', 'description', 'command']) {
          if (input[key] !== undefined) team[key] = input[key]
        }
        if (input.expert_ids !== undefined) team.expertIds = input.expert_ids
        if (input.leader_id !== undefined) team.leaderId = input.leader_id === '' ? null : input.leader_id
        const saved = await service.saveTeam(team)
        return text({ saved: true, team: saved })
      }
      if (action === 'delete_team') {
        return text(await service.deleteTeam(requireId(input.team_id, 'team_id')))
      }
      if (action === 'activate_team') {
        const teamId = requireId(input.team_id, 'team_id')
        const result = await service.activateTeam(root, teamId, exec.signal)
        return text({ ...result, message: `Team "${result.team.name}" is active. Use expert_delegate to give its experts work.` })
      }
      if (action === 'deactivate_team') {
        return text(await service.deactivateTeam(root))
      }
      throw new ExpertsError('invalid-action', 'action must be list, save_expert, delete_expert, save_team, delete_team, activate_team or deactivate_team.')
    },
  }

  const delegate = {
    name: TOOL_DELEGATE,
    description: [
      'Delegate a self-contained task to a saved expert from the active expert team in this chat. The expert starts in a fresh conversation with only the brief you send; it cannot see this chat or its transcript.',
      'The first call starts the expert as a native subagent teammate; later calls reuse and resume the same teammate. The call returns immediately with the native agent name; the expert\'s messages and final reply arrive later through native messaging and completion notices. The user already sees the expert reply directly with its name and role: do not restate, quote or echo it.',
      'The team leader answers the user directly and can consult other members. Only one expert can work at a time in this chat: wait for the active expert to finish before consulting another, and reuse the same teammate for follow-ups. Do not delegate to the selected team leader.',
      'Only the lead of the main chat can use this tool. Use the native team_task_* tools for shared plans and dependencies.',
    ].join(' '),
    host: 'independent',
    parameters: {
      type: 'object',
      properties: {
        expert_id: { type: 'string', description: 'Id of an expert in the active team.' },
        task: { type: 'string', description: 'A concise, self-contained brief with only the relevant facts, inputs, constraints and the expected result. Do not paste the whole chat.' },
      },
      required: ['expert_id', 'task'],
    },
    output: { schema: {}, render: renderText },
    async execute(args, exec) {
      const input = args && typeof args === 'object' ? args : {}
      if (!exec?.agent) throw new ExpertsError('agent-unavailable', 'This operation requires a live chat agent.')
      if (service.isDirectAgent(exec.agent)) throw new ExpertsError('direct-expert-cannot-delegate', 'A direct expert chat cannot delegate to expert teams.')
      const result = await service.delegate(exec.agent, { expertId: input.expert_id, task: input.task }, exec.signal)
      return text(result)
    },
  }

  return [admin, delegate]
}

/**
 * Private notebook tool registered only inside a direct expert's scoped
 * context. Team subagents and ordinary chats never see it.
 */
export function createMemoryTool(service) {
  return {
    name: TOOL_MEMORY,
    description: [
      'Manage your private long-term notebook for this expert.',
      'Use list to read what you remember. Use remember when the user explicitly asks you to remember a durable preference, boundary or fact; keep notes short and self-contained. Use update to correct a note by id, and forget to remove one when asked.',
      'Do not store transient task details or secrets. Memory is local to this expert and is not shared with team chats.',
    ].join(' '),
    host: 'independent',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'remember', 'update', 'forget'], description: 'Notebook operation to perform.' },
        note_id: { type: 'string', description: 'Note id for update or forget.' },
        text: { type: 'string', description: 'Short note text for remember or update.' },
      },
      required: ['action'],
    },
    output: { schema: {}, render: renderText },
    async execute(args, exec) {
      const agent = exec?.agent
      if (!agent || !service.isDirectAgent(agent)) throw new ExpertsError('memory-not-available', 'Private memory is available only while an expert is talking directly with the user.')
      const input = args && typeof args === 'object' ? args : {}
      const found = service.directExpertForAgent(agent)
      if (!found) throw new ExpertsError('direct-expert-not-found', 'This chat is not linked to an expert anymore.')
      const expertId = found.expert.id
      if (input.action === 'list') {
        const notes = await service.listMemory(expertId)
        return text({ notes })
      }
      if (input.action === 'remember') {
        const result = await service.rememberMemory(expertId, input.text)
        return text({ remembered: true, note: result.note, notes: result.expert.memory })
      }
      if (input.action === 'update') {
        if (typeof input.note_id !== 'string' || !input.note_id.trim()) throw new ExpertsError('missing-field', 'note_id is required.')
        const result = await service.updateMemory(expertId, input.note_id.trim(), input.text)
        return text({ updated: true, note: result.note, notes: result.expert.memory })
      }
      if (input.action === 'forget') {
        if (typeof input.note_id !== 'string' || !input.note_id.trim()) throw new ExpertsError('missing-field', 'note_id is required.')
        const result = await service.forgetMemory(expertId, input.note_id.trim())
        return text({ forgotten: true, id: result.id, notes: result.expert.memory })
      }
      throw new ExpertsError('invalid-action', 'action must be list, remember, update or forget.')
    },
  }
}
