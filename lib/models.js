import { ExpertsError } from './errors.js'

function cleanDisplayText(value, fallback = '') {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : fallback
}

/**
 * Return the safe, provider-grouped model catalog used by the editor. A broken
 * provider is isolated so the remaining groups stay selectable.
 */
export async function listModelCatalog(llm) {
  const groups = []
  const failures = []
  let providers = []
  try {
    providers = await llm.listProviders()
  } catch {
    return { groups, failures: [{ provider: '*', name: 'Models', message: 'DSH could not list its model providers.' }] }
  }
  if (!Array.isArray(providers)) providers = []
  for (const provider of providers) {
    if (!provider || typeof provider.id !== 'string' || provider.id.length === 0) continue
    const id = provider.id
    const name = cleanDisplayText(provider.name, id)
    try {
      const listed = await llm.listModels(id)
      if (!Array.isArray(listed)) throw new Error('invalid model list')
      const seen = new Set()
      const models = []
      for (const entry of listed) {
        if (!entry || typeof entry.id !== 'string' || entry.id.length === 0 || seen.has(entry.id)) continue
        seen.add(entry.id)
        const model = { id: entry.id, name: cleanDisplayText(entry.name, entry.id) }
        if (typeof entry.description === 'string' && entry.description.trim().length > 0) model.description = entry.description.trim().slice(0, 240)
        models.push(model)
      }
      groups.push({ id, name, models })
    } catch {
      failures.push({ provider: id, name, message: 'DSH could not load models from this provider.' })
    }
  }
  return { groups, failures }
}

/**
 * Validate a pinned route against the live DSH catalog.
 */
export async function modelIsAvailable(llm, model) {
  if (model === null) return true
  try {
    if (typeof llm.isModelInCatalog === 'function') {
      return (await llm.isModelInCatalog(model.provider, model.model)) === true
    }
    if (typeof llm.listModels === 'function') {
      const listed = await llm.listModels(model.provider)
      return Array.isArray(listed) && listed.some(entry => entry && entry.id === model.model)
    }
  } catch {
    return false
  }
  return false
}

export async function assertModelAvailable(llm, model) {
  if (model === null) return
  if (!(await modelIsAvailable(llm, model))) {
    throw new ExpertsError('model-unavailable', `The pinned model ${model.provider}/${model.model} is not listed by DSH right now. Choose another model or reset this expert to the chat model.`, 409)
  }
}

/**
 * The complete selection that should be in force for the next expert step.
 * Inherited experts follow the lead's current provider, model and effort.
 */
export function desiredSelection(expert, root) {
  if (expert.model !== null && expert.model !== undefined) {
    return { provider: expert.model.provider, model: expert.model.model }
  }
  const current = root?.model && typeof root.model.current === 'function' ? root.model.current() : undefined
  if (!current || typeof current.provider !== 'string' || typeof current.model !== 'string') {
    throw new ExpertsError('model-unavailable', 'The chat has no current model selection for this expert to inherit.', 409)
  }
  return { ...current }
}

/**
 * A model-authored tool call may only pick routes the user's native subagent
 * model setting already allows. The owner UI is not limited by this helper.
 */
export function routeAllowedForAgentTool(root, model, selectionService) {
  if (model === null) return true
  let allowed
  try {
    allowed = selectionService && typeof selectionService.allowedRoutes === 'function'
      ? selectionService.allowedRoutes()
      : undefined
  } catch {
    return false
  }
  if (Array.isArray(allowed)) {
    return allowed.some(route => route && route.provider === model.provider && route.model === model.model)
  }
  const current = root?.model && typeof root.model.current === 'function' ? root.model.current() : undefined
  return Boolean(current && current.provider === model.provider && current.model === model.model)
}
