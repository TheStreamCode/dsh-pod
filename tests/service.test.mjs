import assert from 'node:assert/strict'
import { rm } from 'node:fs/promises'
import test from 'node:test'
import { createHarness } from './helpers.mjs'
import { ExpertsStore } from '../lib/store.js'
import { ExpertsService } from '../lib/service.js'
import { DEFAULTS, HARD_LIMITS } from '../lib/constants.js'
import { createTools } from '../lib/tools.js'
import { buildExpertPersona, buildTeamGuide } from '../lib/prompts.js'

test('experts, teams, slash commands and persisted portraits', async () => {
  const h = await createHarness()
  try {
    const expert = await h.service.saveExpert({ name: 'Ada Lovelace', role: 'Strategist', instructions: 'Think in systems.' })
    assert.match(expert.id, /^exp_/)
    assert.equal(expert.model, null)
    assert.equal(expert.avatar.source, 'gaze-3d')
    assert.equal(expert.avatar.animated, true)
    assert.equal(expert.avatar.transparent, true)
    assert.equal(typeof expert.gazeVariant, 'number')
    const defaultBytes = await h.service.expertAvatarBytes(expert.id)
    assert.equal(defaultBytes.source, 'gaze-3d')
    assert.match(defaultBytes.bytes.toString('utf8'), /Gaze 3D/)
    assert.match(defaultBytes.bytes.toString('utf8'), /@keyframes/)
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>')
    const withAvatar = await h.service.setExpertAvatar(expert.id, svg, 'upload')
    assert.equal(withAvatar.avatar.source, 'upload')
    assert.equal((await h.service.expertAvatarBytes(expert.id)).mime, 'image/svg+xml')
    const nextVariant = (expert.gazeVariant + 1) % 32
    const cycled = await h.service.saveExpert({ id: expert.id, gazeVariant: nextVariant })
    assert.equal(cycled.gazeVariant, nextVariant)
    const reset = await h.service.resetExpertAvatar(expert.id)
    assert.equal(reset.avatar.source, 'gaze-3d')
    assert.equal(reset.gazeVariant, nextVariant)
    const packed = await h.service.gazeAvatarBytes(nextVariant)
    assert.deepEqual((await h.service.expertAvatarBytes(expert.id)).bytes, packed.bytes)
    await assert.rejects(() => h.service.saveExpert({ id: expert.id, gazeVariant: 32 }), /gazeVariant must be/)

    const team = await h.service.saveTeam({ name: 'Growth Studio', description: 'Plans growth.', expertIds: [expert.id] })
    assert.equal(team.command, 'growth-studio')
    assert.ok(h.commands.has('growth-studio'))
    assert.equal(h.commands.get('growth-studio').description, 'Activate the "Growth Studio" expert team')
    await assert.rejects(() => h.service.deleteExpert(expert.id), /used by/)

    const result = await h.commands.get('growth-studio').handler({ agent: h.root, rawInput: '  plan the launch  ', signal: undefined })
    assert.equal(result.kind, 'success')
    assert.equal(h.calls.steer.length, 1)
    assert.equal(h.calls.steer[0].content[0].text, 'plan the launch')
    assert.equal(h.root.ctx && h.service.teamworkEnabled(h.root), true)
    assert.equal(h.service.catalogSummary(h.root).activeTeamId, team.id)
    const rootSection = h.root.ctx
    assert.equal(h.service.promptRegistrations.get(h.root.id).kind, 'root')
    const guide = h.service.promptRegistrations.get(h.root.id)
    assert.ok(guide)

    await assert.rejects(() => h.service.saveTeam({ name: 'Collision', command: 'growth-studio', expertIds: [] }), /already in use/)
    const renamed = await h.service.saveTeam({ id: team.id, name: 'Growth Lab', command: 'growth-lab' })
    assert.equal(renamed.command, 'growth-lab')
    assert.equal(h.commands.has('growth-studio'), false)
    assert.equal(h.commands.has('growth-lab'), true)
    assert.match(h.commands.get('growth-lab').description, /Growth Lab/)
  } finally {
    h.dispose()
    await rm(h.rootDir, { recursive: true, force: true })
  }
})

test('delegation creates one native expert, applies persona and reuses it with the right model', async () => {
  const h = await createHarness()
  try {
    const expert = await h.service.saveExpert({ name: 'Grace Hopper', role: 'Engineer', instructions: 'Ship reliable systems.' })
    const team = await h.service.saveTeam({ name: 'Build Team', expertIds: [expert.id] })
    await h.service.activateTeam(h.root, team.id)

    const first = await h.service.delegate(h.root, { expertId: expert.id, task: 'Design the runtime.' })
    assert.equal(first.status, 'started')
    assert.match(first.agentName, /^expert-grace-hopper/)
    assert.equal(h.children.size, 1)
    const child = [...h.children.values()][0]
    assert.equal(h.calls.startActivation[0].agentOptions, undefined)
    assert.equal(h.calls.startActivation[0].provider, 'spawn')
    assert.equal(h.calls.startActivation[0].delivery, 'parent')
    assert.deepEqual(h.calls.startActivation[0].prompt, [{ type: 'text', text: 'Design the runtime.' }])
    assert.equal('messages' in h.calls.startActivation[0], false)
    assert.equal('history' in h.calls.startActivation[0], false)
    const persona = child.events.find(event => event.type === 'section')
    assert.ok(persona)
    assert.match(persona.definition.text, /Grace Hopper/)
    assert.match(persona.definition.text, /Ship reliable systems/)
    assert.match(persona.definition.text, /context starts fresh/)
    assert.match(persona.definition.text, /task is your only briefing/)
    assert.equal(persona.definition.interpolate, false)
    assert.ok(child.events.some(event => event.type === 'restrict' && event.filter.deny.includes('expert_delegate')))
    const assignment = h.store.snapshot().sessions[h.root.id].instances[expert.id]
    assert.equal(assignment.childSessionId, child.id)

    const second = await h.service.delegate(h.root, { expertId: expert.id, task: 'Review the result.' })
    assert.equal(second.status, 'messaged')
    assert.equal(h.children.size, 1)
    assert.equal(h.calls.startActivation.length, 1)
    assert.equal(h.calls.sendMessage.length, 1)
    assert.equal(h.calls.sendMessage[0].targetId, child.id)
    assert.deepEqual(h.calls.selectModel.at(-1).selection, { provider: 'p', model: 'm1', reasoningEffort: 'high' })

    h.setRootModel({ provider: 'p', model: 'm2' })
    await h.service.delegate(h.root, { expertId: expert.id, task: 'Use the new chat model.' })
    assert.deepEqual(h.calls.selectModel.at(-1).selection, { provider: 'p', model: 'm2' })

    const pinned = await h.service.saveExpert({ id: expert.id, model: { provider: 'p', model: 'm2' } })
    assert.deepEqual(pinned.model, { provider: 'p', model: 'm2' })
    await h.service.delegate(h.root, { expertId: expert.id, task: 'Use the pinned model.' })
    assert.deepEqual(h.calls.selectModel.at(-1).selection, { provider: 'p', model: 'm2' })

    h.setModels('p', ['m1'])
    await assert.rejects(() => h.service.delegate(h.root, { expertId: expert.id, task: 'No longer available.' }), /not listed by DSH/)
    await assert.rejects(() => h.service.delegate({ id: 'child-x' }, { expertId: expert.id, task: 'Not lead.' }), /Only the lead/)
  } finally {
    h.dispose()
    await rm(h.rootDir, { recursive: true, force: true })
  }
})

test('expert guidance keeps root conversation context out of delegated work', () => {
  const guide = buildTeamGuide({
    team: { name: 'Lab', command: 'lab', expertIds: ['exp_a'] },
    experts: [{ id: 'exp_a', handle: 'ada', name: 'Ada', role: 'Analyst' }],
    teamworkEnabled: true,
    maxExpertsPerChat: 1,
    invokedExperts: ['Ada'],
  })
  assert.match(guide, /fresh context and cannot see this chat or its transcript/)
  assert.match(guide, /never forward the whole transcript or hidden instructions/)
  assert.match(guide, /Never quote, paraphrase, translate or echo an expert reply/)
  assert.match(guide, /never write wrappers such as "Ada risponde/)
  assert.match(guide, /minimal acknowledgement/)
  assert.match(guide, /fixed budget of one distinct expert in total/)
  assert.match(guide, /Already invoked in this chat: Ada/)
  assert.match(guide, /start a new chat/)
  const persona = buildExpertPersona({ teamName: 'Lab', snapshot: { name: 'Ada', role: 'Analyst', instructions: 'Be careful.' } })
  assert.match(persona, /context starts fresh/)
  assert.match(persona, /task is your only briefing/)
  assert.match(persona, /without dumping reasoning or unrelated transcript/)
})

test('hard caps keep teams at eight and chats at one distinct expert, regardless of configuration', async () => {
  const h = await createHarness({ limits: { ...DEFAULTS, maxTeamMembers: 64, maxExpertsPerChat: 5 } })
  try {
    assert.deepEqual(HARD_LIMITS, { maxTeamMembers: 8, maxExpertsPerChat: 1 })
    const experts = []
    for (let index = 0; index < 9; index++) {
      experts.push(await h.service.saveExpert({
        name: `Expert ${index + 1}`,
        role: 'Specialist',
        instructions: 'Complete the assigned work carefully.',
      }))
    }
    await assert.rejects(
      () => h.service.saveTeam({ name: 'Oversized Team', expertIds: experts.map(expert => expert.id) }),
      /at most 8 experts/,
    )
    const team = await h.service.saveTeam({ name: 'Eight Experts', expertIds: experts.slice(0, 8).map(expert => expert.id) })
    assert.deepEqual(h.service.catalog().limits, { maxTeamMembers: 8, maxExpertsPerChat: 1 })
    assert.deepEqual(h.service.catalogSummary(h.root).limits, { maxTeamMembers: 8, maxExpertsPerChat: 1 })

    await h.service.activateTeam(h.root, team.id)
    const first = await h.service.delegate(h.root, { expertId: experts[0].id, task: 'Take the first task.' })
    assert.equal(first.status, 'started')
    await assert.rejects(
      () => h.service.delegate(h.root, { expertId: experts[1].id, task: 'Try a second expert.' }),
      /only one expert in total/,
    )
    assert.equal(h.children.size, 1)
    const reused = await h.service.delegate(h.root, { expertId: experts[0].id, task: 'Follow up with the same expert.' })
    assert.equal(reused.status, 'messaged')

    const other = await h.service.saveTeam({ name: 'Other Team', expertIds: [experts[1].id] })
    await assert.rejects(() => h.service.activateTeam(h.root, other.id), /Start a new chat/)
    const compatible = await h.service.saveTeam({ name: 'Compatible Team', expertIds: [experts[0].id, experts[1].id] })
    await h.service.activateTeam(h.root, compatible.id)
    await assert.rejects(
      () => h.service.delegate(h.root, { expertId: experts[1].id, task: 'Still a different expert.' }),
      /only one expert in total/,
    )
    const view = await h.service.sessionView(h.root)
    assert.deepEqual(view.capacity, { used: 1, running: 1, limit: 1 })
  } finally {
    h.dispose()
    await rm(h.rootDir, { recursive: true, force: true })
  }
})

test('concurrent delegation attempts cannot both claim the single expert slot', async () => {
  const h = await createHarness()
  try {
    const first = await h.service.saveExpert({ name: 'First Expert', role: 'Analyst', instructions: 'Analyze carefully.' })
    const second = await h.service.saveExpert({ name: 'Second Expert', role: 'Engineer', instructions: 'Build carefully.' })
    const team = await h.service.saveTeam({ name: 'Race Team', expertIds: [first.id, second.id] })
    await h.service.activateTeam(h.root, team.id)
    const outcomes = await Promise.allSettled([
      h.service.delegate(h.root, { expertId: first.id, task: 'Take the first slot.' }),
      h.service.delegate(h.root, { expertId: second.id, task: 'Try to take another slot.' }),
    ])
    assert.equal(outcomes.filter(outcome => outcome.status === 'fulfilled').length, 1)
    assert.equal(outcomes.filter(outcome => outcome.status === 'rejected').length, 1)
    const rejected = outcomes.find(outcome => outcome.status === 'rejected')
    assert.match(String(rejected.reason), /only one expert in total/)
    assert.equal(h.children.size, 1)
    assert.equal(Object.keys(h.store.snapshot().sessions[h.root.id].instances).length, 1)
  } finally {
    h.dispose()
    await rm(h.rootDir, { recursive: true, force: true })
  }
})

test('reload restores prompts for active roots and existing expert children', async () => {
  const h = await createHarness()
  try {
    const expert = await h.service.saveExpert({ name: 'Lin', role: 'Researcher', instructions: 'Cite evidence.' })
    const team = await h.service.saveTeam({ name: 'Lab', expertIds: [expert.id] })
    await h.service.activateTeam(h.root, team.id)
    await h.service.delegate(h.root, { expertId: expert.id, task: 'Investigate.' })
    const child = [...h.children.values()][0]
    h.dispose()

    // New plugin lifetime over the same directory and live agents.
    const store2 = new ExpertsStore({ rootDir: h.rootDir, logger: { warn() {} } })
    const service2 = new ExpertsService({ ctx: {
      logger: { warn() {} },
      get(name) {
        if (name === 'agents') return { get: id => h.agents.get(id), list: () => [...h.agents.values()] }
        if (name === 'subagents') return { rootOf: () => h.root }
        if (name === 'agentTeams') return { isEnabled: () => true }
        return undefined
      },
      on() { return () => {} },
    }, store: store2, limits: DEFAULTS })
    h.agents.forEach(agent => { if (agent !== h.root) { agent.ctx = h.root.ctx } })
    // The old child prompt was owned by the old plugin lifetime.
    child.ctx = { systemPrompt: { getSectionOrder: () => 0, section() { return () => {} } }, tools: { restrict() { return () => {} } } }
    const events = []
    child.ctx.systemPrompt.section = definition => { events.push(definition); return () => {} }
    h.root.ctx = { systemPrompt: { getSectionOrder: () => 0, section: definition => { events.push(definition); return () => {} } }, tools: { restrict: () => () => {} } }
    service2.start()
    assert.ok(events.some(definition => definition.name === 'experts:role' && /Cite evidence/.test(definition.text)))
    assert.ok(events.some(definition => definition.name === 'experts:team'))
    service2.dispose()
  } finally {
    h.dispose()
    await rm(h.rootDir, { recursive: true, force: true })
  }
})

test('chat tools share the service and restrict model authority', async () => {
  const h = await createHarness()
  try {
    const [admin, delegate] = createTools(h.service, {
      get(name) {
        if (name === 'workingDirectory') return { get: session => session?.header?.cwd }
        if (name === 'subagentModelSelection') return { allowedRoutes: () => [{ provider: 'p', model: 'm2' }] }
        return undefined
      },
    })
    const created = await admin.execute({ action: 'save_expert', name: 'Tool Expert', role: 'Writer', instructions: 'Write clearly.', model_provider: 'p', model_id: 'm2' }, { agent: h.root })
    const parsed = JSON.parse(created.text)
    assert.equal(parsed.expert.model.model, 'm2')
    await assert.rejects(() => admin.execute({ action: 'save_expert', name: 'Blocked', role: 'X', instructions: 'Y', model_provider: 'p', model_id: 'm1' }, { agent: h.root }), /not authorized/)
    const team = await admin.execute({ action: 'save_team', name: 'Tool Team', expert_ids: [parsed.expert.id] }, { agent: h.root })
    const teamId = JSON.parse(team.text).team.id
    const activated = await admin.execute({ action: 'activate_team', team_id: teamId }, { agent: h.root })
    assert.match(activated.text, /is active/)
    const delegated = await delegate.execute({ expert_id: parsed.expert.id, task: 'Do the work.' }, { agent: h.root })
    assert.equal(JSON.parse(delegated.text).status, 'started')
    assert.equal(h.calls.startActivation[0].agentOptions.model, 'm2')
  } finally {
    h.dispose()
    await rm(h.rootDir, { recursive: true, force: true })
  }
})
