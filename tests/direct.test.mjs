import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sanitizeStoredState } from '../lib/validation.js'
import { ExpertsStore } from '../lib/store.js'
import { createHarness } from './helpers.mjs'

function sectionFor(agent, name) {
  return agent.events.find(event => event.type === 'section' && event.definition.name === name)?.definition
}

test('store migration adds handles, pins, memory and direct chat storage', () => {
  const state = sanitizeStoredState({
    version: 1,
    experts: {
      exp_a: { id: 'exp_a', name: 'Ada Lovelace', role: 'Analyst', instructions: 'Be precise.', model: null, avatar: null, createdAt: 1, updatedAt: 2 },
      exp_b: { id: 'exp_b', name: 'Ada Lovelace', role: 'Analyst', instructions: 'Be precise.', model: null, avatar: null, createdAt: 3, updatedAt: 4 },
    },
    teams: {},
    sessions: {},
  })
  assert.equal(state.version, 2)
  assert.deepEqual(state.directSessions, {})
  assert.equal(state.experts.exp_a.handle, 'ada-lovelace')
  assert.equal(state.experts.exp_b.handle, 'ada-lovelace-2')
  assert.equal(state.experts.exp_a.pinned, false)
  assert.deepEqual(state.experts.exp_a.memory, [])
})

test('handles are unique, editable and pins persist', async () => {
  const h = await createHarness()
  const first = await h.service.saveExpert({ name: 'Ada Lovelace', role: 'Analyst', instructions: 'Be precise.' })
  const second = await h.service.saveExpert({ name: 'Ada Lovelace', role: 'Writer', instructions: 'Be brief.' })
  assert.equal(first.handle, 'ada-lovelace')
  assert.equal(second.handle, 'ada-lovelace-2')
  await assert.rejects(() => h.service.saveExpert({ id: second.id, handle: first.handle }), /already used/)
  const renamed = await h.service.saveExpert({ id: second.id, handle: 'Writer Ada', pinned: true })
  assert.equal(renamed.handle, 'writer-ada')
  assert.equal(renamed.pinned, true)
  await assert.rejects(() => h.service.saveExpert({ name: 'Third', role: 'Maker', instructions: 'Make things.', handle: 'ada-lovelace' }), /already used/)
  const third = await h.service.saveExpert({ name: 'Third', role: 'Maker', instructions: 'Make things.' })
  assert.equal(third.handle, 'third')
  assert.equal((await h.service.expertDetail(first.id)).pinned, false)
})

test('direct chats create a scoped expert root, reuse it and resume it without duplication', async () => {
  const h = await createHarness()
  const expert = await h.service.saveExpert({ name: 'Ada Lovelace', role: 'Analyst', instructions: 'Design careful experiments.' })
  const first = await h.service.openDirectChat(expert.id, { mode: 'latest' })
  assert.equal(first.created, true)
  assert.match(first.sessionId, /^session-/)
  assert.equal(h.calls.agentCreate.length, 1)
  assert.equal(h.calls.agentCreate[0].sessionId, first.sessionId)
  assert.equal(h.calls.agentCreate[0].meta.cwd, h.rootDir)
  const agent = h.agents.get(first.sessionId)
  assert.ok(agent)
  const persona = sectionFor(agent, 'experts:direct')
  assert.ok(persona)
  const prompt = persona.text()
  assert.match(prompt, /Ada Lovelace/)
  assert.match(prompt, /Design careful experiments/)
  assert.match(prompt, /expert_memory/)
  assert.deepEqual(agent.events.find(event => event.type === 'restrict').filter, { deny: ['experts', 'expert_delegate'] })
  const memoryTool = agent.events.find(event => event.type === 'tool-register')?.tool
  assert.equal(memoryTool?.name, 'expert_memory')
  const view = await h.service.sessionViewForId(first.sessionId)
  assert.equal(view.isRoot, true)
  assert.equal(view.direct.expert.id, expert.id)
  assert.equal(view.direct.expert.handle, 'ada-lovelace')
  const reopened = await h.service.openDirectChat(expert.id, { mode: 'latest' })
  assert.equal(reopened.sessionId, first.sessionId)
  assert.equal(reopened.created, false)
  assert.equal(h.calls.agentCreate.length, 1)
  assert.equal(h.calls.agentResume.length, 0)
  const fresh = await h.service.openDirectChat(expert.id, { mode: 'new' })
  assert.notEqual(fresh.sessionId, first.sessionId)
  assert.equal(h.calls.agentCreate.length, 2)
  const latest = await h.service.openDirectChat(expert.id, { mode: 'latest' })
  assert.equal(latest.sessionId, fresh.sessionId)

  const handle = h.service.directHandles.get(fresh.sessionId)
  await handle.dispose()
  assert.equal(h.service.directHandles.has(fresh.sessionId), false)
  assert.equal(h.agents.get(fresh.sessionId), undefined)
  const resumed = await h.service.openDirectChat(expert.id, { mode: 'latest' })
  assert.equal(resumed.sessionId, fresh.sessionId)
  assert.equal(resumed.created, false)
  assert.equal(h.calls.agentResume.length, 1)
  const resumedAgent = h.agents.get(fresh.sessionId)
  assert.ok(sectionFor(resumedAgent, 'experts:direct'))
  assert.equal(resumedAgent.events.filter(event => event.type === 'tool-register').length, 1)
})

test('latest direct chat stays deterministic when several chats are created in the same millisecond', async () => {
  const h = await createHarness()
  const originalNow = Date.now
  Date.now = () => 1700000000000
  try {
    const expert = await h.service.saveExpert({ name: 'Ada Lovelace', role: 'Analyst', instructions: 'Design experiments.' })
    const first = await h.service.openDirectChat(expert.id, { mode: 'new' })
    const second = await h.service.openDirectChat(expert.id, { mode: 'new' })
    assert.notEqual(second.sessionId, first.sessionId)
    let mappings = h.store.snapshot().directSessions
    assert.equal(mappings[second.sessionId].lastUsedAt, mappings[first.sessionId].lastUsedAt + 1)
    assert.equal((await h.service.openDirectChat(expert.id, { mode: 'latest' })).sessionId, second.sessionId)
    const third = await h.service.openDirectChat(expert.id, { mode: 'new' })
    mappings = h.store.snapshot().directSessions
    assert.ok(mappings[third.sessionId].lastUsedAt > mappings[second.sessionId].lastUsedAt)
    assert.equal((await h.service.openDirectChat(expert.id, { mode: 'latest' })).sessionId, third.sessionId)
  } finally {
    Date.now = originalNow
    h.dispose()
  }
})

test('pinned models are applied to direct chats and default selection is inherited otherwise', async () => {
  const h = await createHarness({ defaultModel: { provider: 'p', model: 'm2', reasoningEffort: 'high' } })
  const pinned = await h.service.saveExpert({ name: 'Pinned', role: 'Analyst', instructions: 'Stick to the pinned model.', model: { provider: 'p', model: 'm2' } })
  const unpinned = await h.service.saveExpert({ name: 'Free', role: 'Writer', instructions: 'Use the default model.' })
  const pinnedChat = await h.service.openDirectChat(pinned.id, { mode: 'new' })
  assert.deepEqual(h.calls.agentCreate.at(-1).agentOptions, { provider: 'p', model: 'm2' })
  assert.deepEqual(h.calls.directModelSelect.at(-1).selection, { provider: 'p', model: 'm2' })
  await h.service.openDirectChat(unpinned.id, { mode: 'new' })
  assert.equal(pinnedChat.created, true)
  assert.deepEqual(h.calls.agentCreate.at(-1).agentOptions, { provider: 'p', model: 'm2', reasoningEffort: 'high' })
  await h.service.saveExpert({ id: pinned.id, model: { provider: 'p', model: 'm2' } })
  assert.ok(h.calls.directModelSelect.some(call => call.id === pinnedChat.sessionId))
})

test('private memory persists across direct chats and is changed only through the direct tool', async () => {
  const h = await createHarness()
  const expert = await h.service.saveExpert({ name: 'Ada Lovelace', role: 'Analyst', instructions: 'Design experiments.' })
  const first = await h.service.openDirectChat(expert.id, { mode: 'new' })
  const agent = h.agents.get(first.sessionId)
  const memoryTool = agent.events.find(event => event.type === 'tool-register').tool
  await assert.rejects(() => memoryTool.execute({ action: 'remember', text: 'Prefers concise answers.' }, { agent: h.root }), /only while an expert/)
  const reply = await memoryTool.execute({ action: 'remember', text: 'Prefers concise answers.' }, { agent })
  const remembered = JSON.parse(reply.text)
  assert.equal(remembered.remembered, true)
  assert.equal(remembered.notes.length, 1)
  assert.match(sectionFor(agent, 'experts:direct').text(), /Prefers concise answers/)
  const second = await h.service.openDirectChat(expert.id, { mode: 'new' })
  assert.notEqual(second.sessionId, first.sessionId)
  const secondAgent = h.agents.get(second.sessionId)
  assert.match(sectionFor(secondAgent, 'experts:direct').text(), /Prefers concise answers/)
  const updated = await h.service.updateMemory(expert.id, remembered.note.id, 'Prefers short answers with evidence.')
  assert.equal(updated.expert.memory[0].text, 'Prefers short answers with evidence.')
  assert.match(sectionFor(agent, 'experts:direct').text(), /short answers with evidence/)
  const list = await memoryTool.execute({ action: 'list' }, { agent })
  assert.equal(JSON.parse(list.text).notes.length, 1)
  await memoryTool.execute({ action: 'forget', note_id: remembered.note.id }, { agent })
  assert.equal((await h.service.expertDetail(expert.id)).memory.length, 0)
  assert.doesNotMatch(sectionFor(agent, 'experts:direct').text(), /short answers with evidence/)
})

test('memory notes are bounded and require non-empty text', async () => {
  const h = await createHarness()
  const expert = await h.service.saveExpert({ name: 'Ada', role: 'Analyst', instructions: 'Design experiments.' })
  await assert.rejects(() => h.service.rememberMemory(expert.id, '   '), /required/)
  await assert.rejects(() => h.service.rememberMemory(expert.id, 'x'.repeat(501)), /at most/)
  for (let index = 0; index < 50; index++) await h.service.rememberMemory(expert.id, `Note ${index}`)
  await assert.rejects(() => h.service.rememberMemory(expert.id, 'One too many'), /already has 50/)
  await assert.rejects(() => h.service.forgetMemory(expert.id, 'mem_missing'), /not found/)
})

test('deleting an expert detaches and stops its direct chats while leaving native history alone', async () => {
  const h = await createHarness()
  const expert = await h.service.saveExpert({ name: 'Ada', role: 'Analyst', instructions: 'Design experiments.' })
  const chat = await h.service.openDirectChat(expert.id, { mode: 'new' })
  await h.service.rememberMemory(expert.id, 'Keep this preference.')
  const result = await h.service.deleteExpert(expert.id)
  assert.equal(result.detachedDirectChats, 1)
  assert.equal(h.agents.get(chat.sessionId), undefined)
  const view = await h.service.sessionViewForId(chat.sessionId)
  assert.equal(view.direct, null)
  assert.equal(h.store.snapshot().directSessions[chat.sessionId], undefined)
  assert.equal(h.store.snapshot().experts[expert.id], undefined)
})

test('a direct expert chat cannot activate a team, receive a team command task or delegate', async () => {
  const h = await createHarness()
  try {
    const lead = await h.service.saveExpert({ name: 'Lead', role: 'Lead', instructions: 'Lead the team.' })
    const ada = await h.service.saveExpert({ name: 'Ada', role: 'Analyst', instructions: 'Analyze carefully.' })
    const team = await h.service.saveTeam({ name: 'Growth Studio', expertIds: [lead.id, ada.id], leaderId: lead.id })
    const chat = await h.service.openDirectChat(ada.id, { mode: 'new' })
    const agent = h.agents.get(chat.sessionId)
    assert.equal(h.service.promptRegistrations.get(agent.id).kind, 'direct')

    const result = await h.commands.get(team.command).handler({ agent, rawInput: 'Do the work', signal: undefined })
    assert.equal(result.kind, 'error')
    assert.match(result.text, /direct expert chat cannot activate/)
    assert.equal(h.service.promptRegistrations.get(agent.id).kind, 'direct')
    assert.equal(h.service.catalogSummary(agent).activeTeamId, null)
    assert.equal((await h.service.sessionView(agent)).activeTeamId, null)
    assert.deepEqual(h.calls.enabled, [])
    assert.equal(h.calls.steer.length, 0)
    await assert.rejects(() => h.service.activateTeam(agent, team.id), /direct expert chat cannot activate/)
    await assert.rejects(() => h.service.delegate(agent, { expertId: lead.id, task: 'Try to delegate.' }), /direct expert chat cannot delegate/)
    assert.equal(h.service.store.snapshot().sessions[agent.id], undefined)
  } finally {
    h.dispose()
    await rm(h.rootDir, { recursive: true, force: true })
  }
})

test('a corrupt session assignment is quarantined instead of breaking agent creation', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-experts-corrupt-'))
  try {
    const state = {
      version: 2,
      experts: { exp_aaaaaaaaaaaa: { id: 'exp_aaaaaaaaaaaa', name: 'Ada', role: 'Analyst', instructions: 'Think.' } },
      teams: {},
      sessions: { 'root-session': { teamId: null, instances: { exp_aaaaaaaaaaaa: null } } },
      directSessions: {},
    }
    assert.equal(sanitizeStoredState(structuredClone(state)), null)
    await writeFile(join(dir, 'store.json'), JSON.stringify(state))
    const warnings = []
    const store = new ExpertsStore({ rootDir: dir, logger: { warn: message => warnings.push(message) } })
    assert.deepEqual(store.snapshot().sessions, {})
    assert.equal(warnings.length, 1)
    assert.match(warnings[0], /unreadable store moved to/)
    assert.equal((await readdir(dir)).some(name => name.startsWith('store.json.corrupt-')), true)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('plugin disposal awaits direct-chat handle teardown before resolving', async () => {
  const h = await createHarness()
  try {
    const expert = await h.service.saveExpert({ name: 'Ada', role: 'Analyst', instructions: 'Think.' })
    const chat = await h.service.openDirectChat(expert.id, { mode: 'new' })
    let released = false
    h.service.directHandles.set(chat.sessionId, {
      async dispose() {
        await new Promise(resolve => setTimeout(resolve, 5))
        released = true
      },
    })
    const pending = h.service.dispose()
    assert.equal(typeof pending?.then, 'function')
    assert.equal(released, false)
    await pending
    assert.equal(released, true)
  } finally {
    await rm(h.rootDir, { recursive: true, force: true })
  }
})

test('routines are explicit, delivered to the expert direct chat, editable and removable', async () => {
  const h = await createHarness()
  const expert = await h.service.saveExpert({ name: 'Ada', role: 'Analyst', instructions: 'Design experiments.' })
  assert.deepEqual(await h.service.listRoutines(expert.id), [])
  const created = await h.service.createRoutine(expert.id, {
    title: 'Morning check', prompt: 'Give me a concise update on the watchlist.', frequency: 'daily', time: '09:00', timeZone: 'Europe/Rome',
  })
  assert.equal(created.kind, 'daily')
  assert.equal(created.time, '09:00')
  assert.equal(created.timeZone, 'Europe/Rome')
  assert.equal(created.status, 'active')
  const chatSessionId = Object.keys(h.store.snapshot().directSessions)[0]
  assert.deepEqual(h.scheduleCalls.create[0].request.target, { kind: 'session', sessionId: chatSessionId })
  assert.deepEqual(h.scheduleCalls.create[0].request.timing, { kind: 'daily', daily: { time: '09:00:00', time_zone: 'Europe/Rome' } })
  assert.equal((await h.service.listRoutines(expert.id)).length, 1)
  const paused = await h.service.updateRoutine(expert.id, created.id, { active: false, updatedAt: created.updatedAt })
  assert.equal(paused.status, 'paused')
  const resumed = await h.service.updateRoutine(expert.id, created.id, { active: true })
  assert.equal(resumed.status, 'active')
  const changed = await h.service.updateRoutine(expert.id, created.id, {
    title: 'Midweek check', prompt: 'Review the pipeline and list risks.', frequency: 'weekly', time: '08:30', timeZone: 'UTC', weekdays: [5, 1, 3],
  })
  assert.equal(changed.title, 'Midweek check')
  assert.equal(changed.kind, 'weekly')
  assert.deepEqual(changed.weekdays, [1, 3, 5])
  assert.equal(changed.time, '08:30')
  await assert.rejects(() => h.service.updateRoutine(expert.id, created.id, { active: false, updatedAt: created.updatedAt }), /changed elsewhere/)
  const ran = await h.service.runRoutine(expert.id, created.id)
  assert.equal(ran.executionActive, true)
  await assert.rejects(() => h.service.updateRoutine(expert.id, created.id, { active: 'yes' }), /boolean/)
  await assert.rejects(() => h.service.createRoutine(expert.id, { title: 'Bad', prompt: 'Bad', frequency: 'daily', time: '25:00', timeZone: 'UTC' }), /HH:mm/)
  await assert.rejects(() => h.service.createRoutine(expert.id, { title: 'Bad', prompt: 'Bad', frequency: 'weekly', time: '09:00', timeZone: 'UTC', weekdays: [] }), /weekday/)
  await assert.rejects(() => h.service.createRoutine(expert.id, { title: 'Bad', prompt: 'Bad', frequency: 'weekly', time: '09:00', timeZone: 'UTC', weekdays: [1, 1] }), /weekdays/)
  await assert.rejects(() => h.service.createRoutine(expert.id, { title: 'Bad', prompt: 'Bad', frequency: 'daily', time: '09:00', timeZone: 'Mars/Olympus' }), /IANA/)
  const deleted = await h.service.deleteRoutine(expert.id, created.id)
  assert.equal(deleted.deleted, true)
  assert.deepEqual(await h.service.listRoutines(expert.id), [])
})

test('deleting an expert removes its routines and unavailable schedule degrades cleanly', async () => {
  const h = await createHarness()
  const expert = await h.service.saveExpert({ name: 'Ada', role: 'Analyst', instructions: 'Design experiments.' })
  const routine = await h.service.createRoutine(expert.id, { title: 'Check', prompt: 'Check the data.', frequency: 'daily', time: '09:00', timeZone: 'UTC' })
  assert.equal(h.scheduleEntries.length, 1)
  const result = await h.service.deleteExpert(expert.id)
  assert.equal(result.detachedDirectChats, 1)
  assert.equal(h.scheduleEntries.length, 0)
  assert.equal((await h.scheduleCalls.edit).some(call => call.id === routine.id && call.action === 'delete'), true)

  const noSchedule = await createHarness({ schedule: false })
  const other = await noSchedule.service.saveExpert({ name: 'Grace', role: 'Engineer', instructions: 'Ship systems.' })
  assert.deepEqual(await noSchedule.service.listRoutines(other.id), [])
  await assert.rejects(() => noSchedule.service.createRoutine(other.id, { title: 'Check', prompt: 'Check.', frequency: 'daily', time: '09:00', timeZone: 'UTC' }), /not available/)
})

test('/experts forwards an explicit roster request to the lead agent and rejects direct expert chats', async () => {
  const h = await createHarness()
  const command = h.commands.get('experts')
  assert.ok(command)
  assert.equal(command.definitionId, 'dsh-experts:assistant')
  assert.equal(command.input.hint, '[request]')
  const empty = await command.handler({ agent: h.root, rawInput: '   ' })
  assert.equal(empty.kind, 'success')
  assert.match(empty.text, /Add a request after \/experts/)
  assert.equal(h.calls.steer.length, 0)
  const sent = await command.handler({ agent: h.root, rawInput: 'Create a data analyst named Ada and a team called Growth Studio.' })
  assert.equal(sent.kind, 'success')
  assert.match(sent.text, /sent to the lead/)
  assert.equal(h.calls.steer.length, 1)
  const text = h.calls.steer[0].content[0].text
  assert.match(text, /Use the `experts` tool to carry out this request/)
  assert.ok(text.length < 500, 'the /experts wrapper should stay small and not dominate the chat context')
  assert.match(text, /Create a data analyst named Ada and a team called Growth Studio\./)
  const expert = await h.service.saveExpert({ name: 'Ada', role: 'Analyst', instructions: 'Analyze data.' })
  const direct = await h.service.openDirectChat(expert.id, { mode: 'new' })
  const directReply = await command.handler({ agent: h.agents.get(direct.sessionId), rawInput: 'Create a team.' })
  assert.equal(directReply.kind, 'error')
  assert.match(directReply.text, /cannot change the roster/)
  await assert.rejects(() => h.service.saveTeam({ name: 'Conflict', command: 'experts', expertIds: [] }), /already in use|Command names|reserved|invalid/i)
})

test('AI generation drafts editable expert fields from the default chat model and avoids handle collisions', async () => {
  const h = await createHarness()
  const first = await h.service.saveExpert({ name: 'Maya Chen', role: 'Existing expert', instructions: 'Existing instructions.' })
  h.setGeneration('```json\n{"name":"Maya Chen","role":"Customer researcher","instructions":"Interview customers, separate evidence from guesses and return concise findings."}\n```')
  const result = await h.service.generateExpertDraft({ prompt: 'I need someone who understands customers before we design a feature.' })
  assert.deepEqual(result.draft, {
    name: 'Maya Chen', role: 'Customer researcher', handle: 'maya-chen-2',
    instructions: 'Interview customers, separate evidence from guesses and return concise findings.',
  })
  assert.deepEqual(result.generatedBy, { provider: 'p', model: 'm1' })
  assert.equal(h.generationCalls.length, 1)
  const request = h.generationCalls[0]
  assert.equal(request.provider, 'p')
  assert.equal(request.model, 'm1')
  assert.match(request.system, /Return exactly one JSON object/)
  assert.match(request.system, /instructions in English by default/)
  assert.match(request.system, /only when the user explicitly requests it/)
  assert.match(request.system, new RegExp(first.handle))
  assert.equal(request.messages[0].role, 'user')
  assert.equal(request.messages[0].content[0].text, 'I need someone who understands customers before we design a feature.')
  assert.equal(result.draft.instructions, 'Interview customers, separate evidence from guesses and return concise findings.')
  const saved = await h.service.saveExpert(result.draft)
  assert.equal(saved.handle, 'maya-chen-2')
  assert.equal(saved.role, 'Customer researcher')
  assert.equal(saved.instructions, result.draft.instructions)
})

test('AI generation reports provider, empty, truncated and invalid drafts without saving anything', async () => {
  const h = await createHarness()
  await assert.rejects(() => h.service.generateExpertDraft({ prompt: '   ' }), /description/i)
  h.setGeneration('')
  await assert.rejects(() => h.service.generateExpertDraft({ prompt: 'A careful editor.' }), /empty draft/)
  h.setGeneration('{"name":"No role","instructions":"Missing role."}')
  await assert.rejects(() => h.service.generateExpertDraft({ prompt: 'A careful editor.' }), /incomplete/)
  h.setGeneration('not json at all')
  await assert.rejects(() => h.service.generateExpertDraft({ prompt: 'A careful editor.' }), /unexpected draft/)
  h.setGeneration(JSON.stringify({ name: 'Maya Chen', role: 'Editor', instructions: 'Edit carefully.' }))
  h.setGenerationReason({ kind: 'max-tokens' })
  await assert.rejects(() => h.service.generateExpertDraft({ prompt: 'A careful editor.' }), /cut off/)
  h.setGenerationReason({ kind: 'error', failure: { code: 'AUTH', message: 'not allowed' } })
  await assert.rejects(() => h.service.generateExpertDraft({ prompt: 'A careful editor.' }), /AUTH/)
  h.setGenerationReason({ kind: 'stop' })
  h.setGeneration(() => new Error('network down'))
  await assert.rejects(() => h.service.generateExpertDraft({ prompt: 'A careful editor.' }), /could not generate/)
  assert.equal(Object.keys(h.store.snapshot().experts).length, 0)

  const noModel = await createHarness({ defaultModel: null })
  await assert.rejects(() => noModel.service.generateExpertDraft({ prompt: 'A careful editor.' }), /Choose a chat model/)
  const noLlm = await createHarness({ llm: false })
  await assert.rejects(() => noLlm.service.generateExpertDraft({ prompt: 'A careful editor.' }), /not available/)
})

test('direct chats resolve DSH 0.4 workspace environments and attach to the selected workspace', async () => {
  const mainA = join(tmpdir(), 'dsh-experts-ws-a-main')
  const extraA = join(tmpdir(), 'dsh-experts-ws-a-extra')
  const mainB = join(tmpdir(), 'dsh-experts-ws-b-main')
  const extraB = join(tmpdir(), 'dsh-experts-ws-b-extra')
  const h = await createHarness({
    workspaces: [
      { id: 'ws_a', title: 'Alpha', directories: [mainA, extraA], sessionIds: [] },
      { id: 'ws_b', title: 'Beta', directories: [mainB, extraB], sessionIds: ['existing', 'second'] },
    ],
  })
  try {
    const expert = await h.service.saveExpert({ name: 'Ada Lovelace', role: 'Analyst', instructions: 'Design experiments.' })

    const selected = await h.service.openDirectChat(expert.id, { mode: 'new', workspaceId: 'ws_a' })
    assert.equal(h.calls.agentCreate.at(-1).meta.cwd, mainA, 'workspace id starts in its environment main directory')
    assert.deepEqual(h.calls.workspaceAttach.at(-1), { workspaceId: 'ws_a', sessionId: selected.sessionId })

    const secondary = await h.service.openDirectChat(expert.id, { mode: 'new', cwd: extraB })
    assert.equal(h.calls.agentCreate.at(-1).meta.cwd, mainB, 'a secondary folder still resolves its workspace')
    assert.deepEqual(h.calls.workspaceAttach.at(-1), { workspaceId: 'ws_b', sessionId: secondary.sessionId })

    const preferred = await h.service.openDirectChat(expert.id, { mode: 'new', cwd: join(tmpdir(), 'unregistered') })
    assert.equal(h.calls.agentCreate.at(-1).meta.cwd, mainB, 'the workspace with the most sessions is preferred')
    assert.equal(h.calls.workspaceAttach.at(-1).workspaceId, 'ws_b')

    await assert.rejects(() => h.service.openDirectChat(expert.id, { mode: 'new', workspaceId: 'missing' }), error => error.status === 404 && /not found/.test(error.message))
  } finally {
    h.dispose()
  }
})

test('direct chats require a registered DSH 0.4 workspace when the workspace list is present', async () => {
  const h = await createHarness({ workspaces: [] })
  try {
    const expert = await h.service.saveExpert({ name: 'Ada Lovelace', role: 'Analyst', instructions: 'Design experiments.' })
    await assert.rejects(() => h.service.openDirectChat(expert.id, { mode: 'new' }), error => error.status === 409 && /Choose a DSH workspace/.test(error.message))
  } finally {
    h.dispose()
  }
})
