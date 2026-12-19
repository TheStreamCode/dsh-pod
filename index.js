import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULTS, ROUTE_PREFIX } from './lib/constants.js'
import { ExpertsStore } from './lib/store.js'
import { ExpertsService } from './lib/service.js'
import { createTools } from './lib/tools.js'
import { createRoutes } from './lib/routes.js'

export const inject = ['tools', 'systemPrompt', 'webServer', 'llm', 'commands']

function resolveHome() {
  return typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME.trim().length > 0
    ? process.env.DSH_HOME.trim()
    : join(homedir(), '.dsh')
}

function positiveInt(value, fallback, max = Number.MAX_SAFE_INTEGER) {
  return Number.isInteger(value) && value > 0 && value <= max ? value : fallback
}

export function apply(ctx, config = {}) {
  const limits = {
    ...DEFAULTS,
    maxExperts: positiveInt(config.maxExperts, DEFAULTS.maxExperts, 1000),
    maxTeams: positiveInt(config.maxTeams, DEFAULTS.maxTeams, 1000),
    maxTeamMembers: positiveInt(config.maxTeamMembers, DEFAULTS.maxTeamMembers, 64),
    maxInstructionsChars: positiveInt(config.maxInstructionsChars, DEFAULTS.maxInstructionsChars, 100000),
    maxSvgBytes: positiveInt(config.maxSvgBytes, DEFAULTS.maxSvgBytes, 8 * 1024 * 1024),
    maxRasterBytes: positiveInt(config.maxRasterBytes, DEFAULTS.maxRasterBytes, 16 * 1024 * 1024),
    maxJsonBytes: positiveInt(config.maxJsonBytes, DEFAULTS.maxJsonBytes, 1024 * 1024),
    storageDirectory: typeof config.storageDirectory === 'string' && config.storageDirectory.trim().length > 0
      ? config.storageDirectory.trim()
      : DEFAULTS.storageDirectory,
  }
  const rootDir = join(resolveHome(), 'storages', limits.storageDirectory)
  const store = new ExpertsStore({ rootDir, logger: ctx.logger })
  const gazeDir = fileURLToPath(new URL('./assets/gaze-3d', import.meta.url))
  const service = new ExpertsService({ ctx, store, config, limits, logger: ctx.logger, gazeDir })

  for (const tool of createTools(service, ctx)) {
    ctx.effect(() => ctx.tools.register(tool), `dsh-experts: tool ${tool.name}`)
  }
  const handler = createRoutes({ ctx, service, limits })
  ctx.effect(() => ctx.webServer.register({ kind: 'prefix', path: ROUTE_PREFIX, handler }), 'dsh-experts: owner routes')
  ctx.effect(() => () => service.dispose(), 'dsh-experts: lifecycle')
  service.start()
}
