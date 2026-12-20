import assert from 'node:assert/strict'
import { rm } from 'node:fs/promises'
import test from 'node:test'
import { createHarness } from './helpers.mjs'
import { ExpertsStore } from '../lib/store.js'
import { ExpertsService } from '../lib/service.js'
import { DEFAULTS, HARD_LIMITS } from '../lib/constants.js'
import { createTools } from '../lib/tools.js'
import { buildExpertPersona, buildTeamGuide } from '../lib/prompts.js'
import { sanitizeStoredState } from '../lib/validation.js'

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
    assert.equal(team.leaderId, expert.id)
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
    const leader = await h.service.saveExpert({ name: 'Ada Lead', role: 'Team lead', instructions: 'Lead the team and consult Grace before major decisions.' })
    const expert = await h.service.saveExpert({ name: 'Grace Hopper', role: 'Engineer', instructions: 'Ship reliable systems.' })
    const team = await h.service.saveTeam({ name: 'Build Team', expertIds: [leader.id, expert.id], leaderId: leader.id })
    await h.service.activateTeam(h.root, team.id)

    await assert.rejects(
      () => h.service.delegate(h.root, { expertId: leader.id, task: 'Try to delegate to the leader.' }),
      /selected team leader answers directly/,
    )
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

test('teams choose a leader from their members and old teams migrate to the first member', async () => {
  const h = await createHarness()
  try {
    const ada = await h.service.saveExpert({ name: 'Ada', role: 'Analyst', instructions: 'Analyze.' })
    const grace = await h.service.saveExpert({ name: 'Grace', role: 'Engineer', instructions: 'Build.' })
    const linus = await h.service.saveExpert({ name: 'Linus', role: 'Reviewer', instructions: 'Review.' })
    const team = await h.service.saveTeam({ name: 'Chosen Lead', expertIds: [ada.id, grace.id], leaderId: grace.id })
    assert.equal(team.leaderId, grace.id)
    assert.equal(h.service.catalog().teams.find(item => item.id === team.id).leaderId, grace.id)
    assert.equal(h.service.catalogSummary(h.root).teams.find(item => item.id === team.id).leaderId, grace.id)
    await assert.rejects(() => h.service.saveTeam({ id: team.id, leaderId: linus.id }), /leader must be one of the team members/)
    const fallback = await h.service.saveTeam({ id: team.id, expertIds: [ada.id] })
    assert.equal(fallback.leaderId, ada.id)
    await h.service.activateTeam(h.root, team.id)
    const view = await h.service.sessionView(h.root)
    assert.equal(view.leader.id, ada.id)
    assert.equal(view.leader.name, 'Ada')

    const migrated = sanitizeStoredState({
      version: 2,
      experts: {
        exp_a: { id: 'exp_a', name: 'Old Expert', role: 'Analyst', instructions: 'Work.' },
        exp_b: { id: 'exp_b', name: 'Other Expert', role: 'Writer', instructions: 'Write.' },
      },
      teams: {
        team_old: { id: 'team_old', name: 'Old Team', command: 'old-team', expertIds: ['exp_a', 'exp_b'], createdAt: 1, updatedAt: 1 },
      },
      sessions: {},
      directSessions: {},
    })
    assert.equal(migrated.teams.team_old.leaderId, 'exp_a')
  } finally {
    h.dispose()
    await rm(h.rootDir, { recursive: true, force: true })
  }
})

test('expert guidance keeps root conversation context out of delegated work', () => {
  const guide = buildTeamGuide({
    team: { name: 'Lab', command: 'lab', expertIds: ['exp_a', 'exp_b'], leaderId: 'exp_b' },
    experts: [
      { id: 'exp_a', handle: 'ada', name: 'Ada', role: 'Analyst', instructions: 'Analyze the evidence.' },
      { id: 'exp_b', handle: 'grace', name: 'Grace', role: 'Lead', instructions: 'Lead the team and consult Ada before deciding.' },
    ],
    teamworkEnabled: true,
    maxActiveExperts: 1,
  })
  assert.match(guide, /You are its team leader in this chat: Grace, Lead \(@grace\)/)
  assert.match(guide, /Lead the team and consult Ada before deciding\./)
  assert.match(guide, /For a substantive request where a teammate's expertise would help, consult the relevant teammate with `expert_delegate` before replying/)
  assert.match(guide, /Only one expert can work at a time in this chat/)
  assert.match(guide, /consult one teammate, wait for the reply, then consult another if needed/i)
  assert.match(guide, /@ada: Ada, Analyst/)
  assert.doesNotMatch(guide, /@grace: Grace, Lead/)
  assert.match(guide, /fresh context and cannot see this chat or its transcript/)
  assert.match(guide, /never forward the whole transcript or hidden instructions/)
  assert.match(guide, /Never quote, paraphrase, translate or echo an expert reply/)
  assert.match(guide, /never write wrappers such as "Ada risponde/)
  assert.match(guide, /minimal acknowledgement/)
  assert.match(guide, /If the user mentions your own @handle, answer directly as the team leader/)
  assert.doesNotMatch(guide, /fixed budget/)
  assert.doesNotMatch(guide, /Already invoked/)
  const persona = buildExpertPersona({ teamName: 'Lab', snapshot: { name: 'Ada', role: 'Analyst', instructions: 'Be careful.' } })
  assert.match(persona, /context starts fresh/)
  assert.match(persona, /task is your only briefing/)
  assert.match(persona, /without dumping reasoning or unrelated transcript/)
})

test('hard caps keep teams at six, five specialists plus one leader, and one active expert at a time', async () => {
  const h = await createHarness({ limits: { ...DEFAULTS, maxExperts: 1000, maxTeamMembers: 64, maxActiveExperts: 5 } })
  try {
    assert.deepEqual(HARD_LIMITS, { maxExperts: 30, maxTeams: 5, maxTeamMembers: 6, maxActiveExperts: 1 })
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
      /at most 6 experts/,
    )
    const team = await h.service.saveTeam({ name: 'Six Experts', expertIds: experts.slice(0, 6).map(expert => expert.id) })
    assert.equal(team.leaderId, experts[0].id)
    assert.deepEqual(h.service.catalog().limits, { maxExperts: 30, maxTeams: 5, maxTeamMembers: 6, maxActiveExperts: 1 })
    assert.deepEqual(h.service.catalogSummary(h.root).limits, { maxExperts: 30, maxTeams: 5, maxTeamMembers: 6, maxActiveExperts: 1 })

    await h.service.activateTeam(h.root, team.id)
    await assert.rejects(
      () => h.service.delegate(h.root, { expertId: experts[0].id, task: 'Delegate to the leader.' }),
      /selected team leader answers directly/,
    )
    const first = await h.service.delegate(h.root, { expertId: experts[1].id, task: 'Take the first task.' })
    assert.equal(first.status, 'started')
    await assert.rejects(
      () => h.service.delegate(h.root, { expertId: experts[2].id, task: 'Try a second expert while the first is working.' }),
      /Only one expert can work at a time/,
    )
    assert.equal(h.children.size, 1)
    const reused = await h.service.delegate(h.root, { expertId: experts[1].id, task: 'Follow up with the same expert.' })
    assert.equal(reused.status, 'messaged')

    const other = await h.service.saveTeam({ name: 'Other Team', expertIds: [experts[2].id, experts[3].id], leaderId: experts[2].id })
    await h.service.activateTeam(h.root, other.id)
    await assert.rejects(
      () => h.service.delegate(h.root, { expertId: experts[3].id, task: 'Try another expert while the previous team member is still running.' }),
      /Only one expert can work at a time/,
    )
    const firstChild = [...h.children.values()][0]
    firstChild.activity = 'inactive'
    const second = await h.service.delegate(h.root, { expertId: experts[3].id, task: 'Now consult a second member.' })
    assert.equal(second.status, 'started')
    assert.equal(h.children.size, 2)
    const view = await h.service.sessionView(h.root)
    assert.deepEqual(view.capacity, { used: 1, running: 1, limit: 1 })
  } finally {
    h.dispose()
    await rm(h.rootDir, { recursive: true, force: true })
  }
})

test('library caps allow reuse across teams and let legacy over-limit data shrink but not grow', async () => {
  const h = await createHarness({ limits: { ...DEFAULTS, maxExperts: 1000, maxTeams: 1000 } })
  try {
    const experts = []
    for (let index = 0; index < 30; index++) {
      experts.push(await h.service.saveExpert({
        name: `Expert ${String(index + 1).padStart(2, '0')}`,
        role: 'Specialist',
        instructions: 'Do the work carefully.',
      }))
    }
    const firstTeam = await h.service.saveTeam({ name: 'Team One', expertIds: experts.slice(0, 6).map(expert => expert.id) })
    for (let index = 2; index <= 5; index++) {
      await h.service.saveTeam({ name: `Team ${index}`, expertIds: experts.slice(0, 6).map(expert => expert.id) })
    }
    assert.equal(h.service.catalog().experts.length, 30)
    assert.equal(h.service.catalog().teams.length, 5)
    assert.equal(h.service.catalog().teams.filter(team => team.expertIds.length === 6).length, 5)
    await assert.rejects(() => h.service.saveExpert({ name: 'Extra Expert', role: 'X', instructions: 'Y' }), /already has 30 experts/)
    await assert.rejects(() => h.service.saveTeam({ name: 'Extra Team', expertIds: [experts[0].id] }), /already has 5 teams/)
    assert.equal((await h.service.saveExpert({ id: experts[0].id, role: 'Updated specialist' })).role, 'Updated specialist')
    assert.equal((await h.service.saveTeam({ id: firstTeam.id, name: 'Team One Updated', expertIds: firstTeam.expertIds })).name, 'Team One Updated')

    const extraExpert = structuredClone(h.store.snapshot().experts[experts[29].id])
    extraExpert.id = 'exp_legacy_extra'
    extraExpert.handle = 'legacy-extra'
    extraExpert.name = 'Legacy Extra'
    await h.store.transact(draft => { draft.experts[extraExpert.id] = extraExpert })
    await assert.rejects(() => h.service.saveExpert({ name: 'Extra Expert', role: 'X', instructions: 'Y' }), /already has 30 experts/)
    assert.equal((await h.service.saveExpert({ id: experts[1].id, role: 'Still editable' })).role, 'Still editable')
    await h.service.deleteExpert(extraExpert.id)
    await assert.rejects(() => h.service.saveExpert({ name: 'Extra Expert', role: 'X', instructions: 'Y' }), /already has 30 experts/)
    await h.service.deleteExpert(experts[29].id)
    assert.match((await h.service.saveExpert({ name: 'Replacement Expert', role: 'Specialist', instructions: 'Work.' })).id, /^exp_/)
    assert.equal(h.service.catalog().experts.length, 30)

    const extraTeam = { ...structuredClone(h.store.snapshot().teams[firstTeam.id]), id: 'team_legacy_extra', command: 'legacy-extra-team', name: 'Legacy Extra Team' }
    await h.store.transact(draft => { draft.teams[extraTeam.id] = extraTeam })
    await assert.rejects(() => h.service.saveTeam({ name: 'Extra Team', expertIds: [experts[0].id] }), /already has 5 teams/)
    assert.equal((await h.service.saveTeam({ id: firstTeam.id, name: 'Editable During Overcap', expertIds: firstTeam.expertIds })).name, 'Editable During Overcap')
    await h.service.deleteTeam(extraTeam.id)
    await assert.rejects(() => h.service.saveTeam({ name: 'Extra Team', expertIds: [experts[0].id] }), /already has 5 teams/)
    await h.service.deleteTeam(firstTeam.id)
    const replacementTeam = await h.service.saveTeam({ name: 'Replacement Team', expertIds: experts.slice(0, 6).map(expert => expert.id) })
    assert.equal(replacementTeam.leaderId, experts[0].id)
    assert.equal(h.service.catalog().teams.length, 5)
  } finally {
    h.dispose()
    await rm(h.rootDir, { recursive: true, force: true })
  }
})

test('concurrent delegation attempts cannot both claim the single active-expert slot', async () => {
  const h = await createHarness()
  try {
    const leader = await h.service.saveExpert({ name: 'Race Lead', role: 'Lead', instructions: 'Lead the race.' })
    const first = await h.service.saveExpert({ name: 'First Expert', role: 'Analyst', instructions: 'Analyze carefully.' })
    const second = await h.service.saveExpert({ name: 'Second Expert', role: 'Engineer', instructions: 'Build carefully.' })
    const team = await h.service.saveTeam({ name: 'Race Team', expertIds: [leader.id, first.id, second.id], leaderId: leader.id })
    await h.service.activateTeam(h.root, team.id)
    const outcomes = await Promise.allSettled([
      h.service.delegate(h.root, { expertId: first.id, task: 'Take the first slot.' }),
      h.service.delegate(h.root, { expertId: second.id, task: 'Try to take another slot.' }),
    ])
    assert.equal(outcomes.filter(outcome => outcome.status === 'fulfilled').length, 1)
    assert.equal(outcomes.filter(outcome => outcome.status === 'rejected').length, 1)
    const rejected = outcomes.find(outcome => outcome.status === 'rejected')
    assert.match(String(rejected.reason), /Only one expert can work at a time/)
    assert.equal(h.children.size, 1)
    assert.equal(Object.keys(h.store.snapshot().sessions[h.root.id].instances).length, 1)
  } finally {
    h.dispose()
    await rm(h.rootDir, { recursive: true, force: true })
  }
})

test('interleaved saves preserve memory notes and keep handles and commands unique', async () => {
  const h = await createHarness()
  try {
    const expert = await h.service.saveExpert({ name: 'Ada Lovelace', role: 'Analyst', instructions: 'Analyze.' })
    const [note, saved] = await Promise.all([
      h.service.rememberMemory(expert.id, 'Prefer concise answers.'),
      h.service.saveExpert({ id: expert.id, role: 'Updated analyst' }),
    ])
    assert.equal(note.note.text, 'Prefer concise answers.')
    assert.equal(saved.role, 'Updated analyst')
    assert.deepEqual(saved.memory.map(item => item.text), ['Prefer concise answers.'])

    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>')
    const [avatar] = await Promise.all([
      h.service.setExpertAvatar(expert.id, svg, 'upload'),
      h.service.rememberMemory(expert.id, 'Keep this note through the avatar upload.'),
    ])
    assert.deepEqual(avatar.memory.map(item => item.text), [
      'Prefer concise answers.',
      'Keep this note through the avatar upload.',
    ])
    const reset = await h.service.resetExpertAvatar(expert.id)
    assert.equal(reset.memory.length, 2)

    const [first, second] = await Promise.all([
      h.service.saveExpert({ name: 'Grace Hopper', role: 'Engineer', instructions: 'Build systems.' }),
      h.service.saveExpert({ name: 'Grace Hopper', role: 'Reviewer', instructions: 'Review systems.' }),
    ])
    assert.notEqual(first.handle, second.handle)
    assert.equal(new Set(h.service.catalog().experts.map(item => item.handle)).size, 3)

    const [teamA, teamB] = await Promise.all([
      h.service.saveTeam({ name: 'Growth Studio', expertIds: [expert.id] }),
      h.service.saveTeam({ name: 'Growth Studio', expertIds: [second.id] }),
    ])
    assert.notEqual(teamA.command, teamB.command)
    assert.ok(h.commands.has(teamA.command))
    assert.ok(h.commands.has(teamB.command))
  } finally {
    h.dispose()
    await rm(h.rootDir, { recursive: true, force: true })
  }
})

test('interleaved team saves keep both edits and never reference a deleted expert', async () => {
  const h = await createHarness()
  try {
    const ada = await h.service.saveExpert({ name: 'Ada', role: 'Analyst', instructions: 'Analyze.' })
    const grace = await h.service.saveExpert({ name: 'Grace', role: 'Engineer', instructions: 'Build.' })
    const linus = await h.service.saveExpert({ name: 'Linus', role: 'Reviewer', instructions: 'Review.' })
    const team = await h.service.saveTeam({ name: 'Growth Studio', description: 'Original description.', expertIds: [ada.id] })

    // The owner form renames while the lead tool changes the description:
    // neither request carries the other field, so both edits must survive.
    await Promise.all([
      h.service.saveTeam({ id: team.id, name: 'Growth Lab' }),
      h.service.saveTeam({ id: team.id, description: 'Updated description.' }),
    ])
    let stored = h.service.catalog().teams.find(item => item.id === team.id)
    assert.equal(stored.name, 'Growth Lab')
    assert.equal(stored.description, 'Updated description.')
    assert.deepEqual(stored.expertIds, [ada.id])
    assert.equal(stored.command, team.command)
    assert.equal(stored.leaderId, ada.id)
    assert.match(h.commands.get(team.command).description, /Growth Lab/)

    // Members and description edited at the same time merge the same way.
    await Promise.all([
      h.service.saveTeam({ id: team.id, expertIds: [ada.id, grace.id] }),
      h.service.saveTeam({ id: team.id, description: 'Members and description.' }),
    ])
    stored = h.service.catalog().teams.find(item => item.id === team.id)
    assert.deepEqual(stored.expertIds, [ada.id, grace.id])
    assert.equal(stored.description, 'Members and description.')
    assert.equal(stored.leaderId, ada.id)

    // A deletion racing a member save must settle consistently: either the
    // save wins and the deletion is refused, or the deletion wins and the save
    // is rejected instead of leaving a team that references a missing expert.
    const lab = await h.service.saveTeam({ name: 'Lab', expertIds: [ada.id] })
    const [deleted, saved] = await Promise.allSettled([
      h.service.deleteExpert(linus.id),
      h.service.saveTeam({ id: lab.id, expertIds: [ada.id, linus.id] }),
    ])
    const finalLab = h.service.catalog().teams.find(item => item.id === lab.id)
    if (saved.status === 'fulfilled') {
      assert.equal(deleted.status, 'rejected')
      assert.match(String(deleted.reason), /used by/)
      assert.deepEqual(finalLab.expertIds, [ada.id, linus.id])
      assert.ok(h.service.catalog().experts.some(item => item.id === linus.id))
    } else {
      assert.equal(deleted.status, 'fulfilled')
      assert.match(String(saved.reason), /Expert not found/)
      assert.deepEqual(finalLab.expertIds, [ada.id])
      assert.equal(h.service.catalog().experts.some(item => item.id === linus.id), false)
    }

    // A team stored before this check existed may still name a missing expert.
    // Unrelated edits keep working and drop the stale member.
    const legacy = { ...structuredClone(h.store.snapshot().teams[lab.id]), id: 'team_legacy_dangling', command: 'legacy-dangling' }
    legacy.expertIds = [ada.id, 'exp_missing_legacy']
    legacy.leaderId = ada.id
    await h.store.transact(draft => { draft.teams[legacy.id] = legacy })
    const healed = await h.service.saveTeam({ id: legacy.id, description: 'Legacy team renamed.' })
    assert.deepEqual(healed.expertIds, [ada.id])
    assert.equal(healed.leaderId, ada.id)
  } finally {
    h.dispose()
    await rm(h.rootDir, { recursive: true, force: true })
  }
})

test('reload restores prompts for active roots and existing expert children', async () => {
  const h = await createHarness()
  try {
    const leader = await h.service.saveExpert({ name: 'Mina', role: 'Lead', instructions: 'Lead the lab.' })
    const expert = await h.service.saveExpert({ name: 'Lin', role: 'Researcher', instructions: 'Cite evidence.' })
    const team = await h.service.saveTeam({ name: 'Lab', expertIds: [leader.id, expert.id], leaderId: leader.id })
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
    assert.equal(JSON.parse(team.text).team.leaderId, parsed.expert.id)
    const lead = await admin.execute({ action: 'save_expert', name: 'Tool Lead', role: 'Lead', instructions: 'Lead the work.', model_provider: 'p', model_id: 'm2' }, { agent: h.root })
    const leadId = JSON.parse(lead.text).expert.id
    const teamWithLead = await admin.execute({ action: 'save_team', team_id: JSON.parse(team.text).team.id, expert_ids: [leadId, parsed.expert.id], leader_id: leadId }, { agent: h.root })
    const teamId = JSON.parse(teamWithLead.text).team.id
    assert.equal(JSON.parse(teamWithLead.text).team.leaderId, leadId)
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

test('the lead-facing experts tool never returns private memory notes', async () => {
  const h = await createHarness()
  try {
    const expert = await h.service.saveExpert({ name: 'Ada', role: 'Analyst', instructions: 'Analyze.' })
    await h.service.rememberMemory(expert.id, 'A preference for direct chats only.')
    const [admin] = createTools(h.service, {
      get(name) {
        if (name === 'workingDirectory') return { get: session => session?.header?.cwd }
        return undefined
      },
    })

    const detail = JSON.parse((await admin.execute({ action: 'list', expert_id: expert.id }, { agent: h.root })).text)
    assert.equal(detail.name, 'Ada')
    assert.equal('memory' in detail, false)
    assert.doesNotMatch(JSON.stringify(detail), /direct chats only/)

    const saved = JSON.parse((await admin.execute({ action: 'save_expert', expert_id: expert.id, role: 'Updated analyst' }, { agent: h.root })).text)
    assert.equal(saved.saved, true)
    assert.equal(saved.expert.role, 'Updated analyst')
    assert.equal('memory' in saved.expert, false)
    assert.doesNotMatch(JSON.stringify(saved), /direct chats only/)

    // The direct-chat memory manager and owner UI still see the note.
    assert.equal((await h.service.expertDetail(expert.id)).memory[0].text, 'A preference for direct chats only.')
  } finally {
    h.dispose()
    await rm(h.rootDir, { recursive: true, force: true })
  }
})
