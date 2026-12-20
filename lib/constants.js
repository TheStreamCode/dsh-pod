export const ROUTE_PREFIX = '/api/dsh-experts'
export const TOOL_ADMIN = 'experts'
export const TOOL_DELEGATE = 'expert_delegate'
export const EXPERT_AGENT_PREFIX = 'expert-'
export const ROOT_PROMPT_SECTION = 'experts:team'
export const EXPERT_PROMPT_SECTION = 'experts:role'
export const DIRECT_PROMPT_SECTION = 'experts:direct'
export const TOOL_MEMORY = 'expert_memory'

export const DEFAULTS = Object.freeze({
  maxExperts: 100,
  maxTeams: 50,
  maxInstructionsChars: 12000,
  maxNameChars: 60,
  maxRoleChars: 120,
  maxDescriptionChars: 500,
  maxMemoryNotes: 50,
  maxMemoryChars: 500,
  maxSvgBytes: 256 * 1024,
  maxRasterBytes: 2 * 1024 * 1024,
  maxJsonBytes: 256 * 1024,
  spawnProvider: 'spawn',
  storageDirectory: 'dsh-experts',
})

/** Fixed product caps. These are intentionally not configurable. */
export const HARD_LIMITS = Object.freeze({
  maxTeamMembers: 8,
  maxExpertsPerChat: 1,
})

export const RESERVED_COMMANDS = new Set([
  'compact', 'experts', 'feedback', 'goal', 'help', 'model', 'permission', 'plan', 'status', 'team',
])
