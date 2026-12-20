import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import test from 'node:test'

const clientPath = fileURLToPath(new URL('../client.js', import.meta.url))

async function loadClient(fetchImpl = async () => { throw new Error('not used') }, extraGlobals = {}) {
  const source = await readFile(clientPath, 'utf8')
  const captured = { definitions: [], slots: [], dictionaries: [], languages: [], mentionSources: [] }
  const React = {
    Fragment: 'Fragment',
    createElement() { return null },
    useCallback: fn => fn,
    useEffect() {},
    useMemo: fn => fn(),
    useRef: value => ({ current: value }),
    useState: value => [typeof value === 'function' ? value() : value, () => {}],
  }
  const window = {
    __ModuleLoader__: {
      load(entry) {
        captured.clientId = entry.id
        const plugin = entry.factory(name => {
          if (name === 'react') return React
          throw new Error(`unexpected module ${name}`)
        })
        const ctx = {
          locale: {
            register(ns, locale, dict) { captured.dictionaries.push({ ns, locale, dict }); return () => {} },
            addLanguage(language) { captured.languages.push(language); return () => {} },
            getLocale() { return { active: 'en', locales: [], revision: 0 } },
            subscribe() { return () => {} },
          },
          layout: { selectPanel() {} },
          uiConversation: { events: { register(definition) { captured.definitions.push(definition); return () => {} } } },
          slots: {
            inject(_key, callback) { callback() },
            register(registration) { captured.slots.push(registration); return () => {} },
          },
          effect(fn) { return fn() },
          get(name) {
            if (name === 'inputTriggers') return {
              registerSource(source) {
                captured.mentionSources.push(source)
                captured.mentionSource = source
                return () => {}
              },
            }
            return undefined
          },
        }
        plugin.apply(ctx)
        captured.plugin = plugin
      },
    },
  }
  vm.runInNewContext(source, { window, URL, Blob, fetch: fetchImpl, document: { baseURI: 'http://127.0.0.1/' }, ...extraGlobals }, { filename: clientPath })
  return captured
}

function messageEvent(source, content, id = 'msg-1') {
  return {
    type: 'user/message', seq: 10, time: 1234, surfaceOp: 'append',
    data: { id, content, source },
  }
}

test('client registers English-only copy, page, dock and expert chat renderer', async () => {
  const captured = await loadClient()
  assert.deepEqual(captured.dictionaries.map(item => item.locale), ['en'])
  assert.equal(captured.languages.length, 0)
  assert.deepEqual(captured.slots.map(item => `${item.name}:${item.key ?? item.id}`), [
    'sidebar.panellist:experts',
    'main:experts',
    'conversation.input.dock:experts-team',
    'conversation.chat.node:expert-message',
    'conversation.chat.assistant-actions:pod-team-leader',
  ])
  assert.equal(captured.definitions.length, 1)
  assert.equal(captured.definitions[0].kind, 'expert-message')
  assert.equal(captured.definitions[0].target, 'chat')
})

test('public Pod branding is aligned while legacy experts commands and tools stay intact', async () => {
  const captured = await loadClient()
  const copy = captured.dictionaries.find(item => item.locale === 'en').dict
  assert.equal(captured.clientId, '@thestreamcode/dsh-pod')
  assert.equal(copy['page.nav'], 'Pod')
  assert.equal(copy['page.title'], 'Pod')
  assert.equal(copy['page.lede'], 'Experts for DeepSeek Harness. Build a roster of specialists, talk to each one directly, or compose them into a team for shared work.')
  assert.match(copy['page.askAgentHint'], /\/experts/)
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.name, '@thestreamcode/dsh-pod')
  assert.equal(pkg.private, undefined)
  assert.equal(pkg.publishConfig.access, 'public')
  assert.equal(pkg.license, 'MIT')
  assert.equal(pkg.dependencies, undefined)
  const patch = await readFile(new URL('../cordis.patch.yml', import.meta.url), 'utf8')
  assert.match(patch, /id: dsh-experts/)
  assert.match(patch, /name: '@thestreamcode\/dsh-pod'/)
  const locale = JSON.parse(await readFile(new URL('../locale/en.json', import.meta.url), 'utf8'))
  assert.equal(locale.meta.title, 'Pod')
  assert.match(locale.meta.description, /^Pod: Experts for DeepSeek Harness\./)
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8')
  assert.match(readme, /^# Pod: Experts for DeepSeek Harness/m)
  assert.ok(readme.includes('![Pod cover: a pixel-art whale carrying three Gaze 3D Pod members in lilac, peach and green](assets/cover.webp)'))
})

test('portaled modal controls use border-box sizing and cannot overlap grid columns', async () => {
  const source = await readFile(clientPath, 'utf8')
  assert.match(source, /\.dx-overlay,\.dx-overlay \* \{ box-sizing:border-box; \}/)
  assert.match(source, /\.dx-row \{ display:grid; grid-template-columns:repeat\(2,minmax\(0,1fr\)\); gap:12px; \}/)
})

test('Gaze 3D avatars keep the circular mask without a background or ring', async () => {
  const source = await readFile(clientPath, 'utf8')
  assert.match(source, /\.dx-avatar-gaze \{ border-radius:50%; object-fit:cover; background:transparent; box-shadow:none; \}/)
  assert.match(source, /\.dx-team-avatars \.dx-avatar\.dx-avatar-gaze \{[^}]*box-shadow:none; background:transparent;/)
  assert.match(source, /\.dx-dock-avatar-wrap \.dx-avatar \{ box-shadow:none; background:transparent; \}/)
  assert.match(source, /'editor\.generateAnother': 'Generate another'/)
  assert.match(source, /avatar\?\.source === 'gaze-3d'/)
})

test('the Choose image label aligns with native buttons', async () => {
  const source = await readFile(clientPath, 'utf8')
  assert.match(source, /\.dx-btn \{ display:inline-flex; align-items:center; justify-content:center;[^}]*line-height:1;[^}]*white-space:nowrap;/)
  assert.match(source, /\.dx-file \{ position:relative; overflow:hidden; display:inline-flex; align-items:center; justify-content:center; \}/)
  assert.match(source, /\.dx-file input \{[^}]*height:100%;/)
})

test('@mention sources expose teams and active-team experts while inserting a stable handle', async () => {
  const ok = payload => ({ ok: true, async json() { return { ok: true, ...payload } } })
  const captured = await loadClient(async url => {
    if (String(url).endsWith('/catalog')) return ok({
      experts: [
        { id: 'exp_a', name: 'Ada Lovelace', role: 'Analyst', handle: 'ada-lovelace' },
        { id: 'exp_b', name: 'Grace Hopper', role: 'Engineer', handle: 'grace' },
      ],
      teams: [],
      limits: { maxExperts: 30, maxTeams: 5, maxTeamMembers: 6, maxActiveExperts: 1 },
    })
    if (String(url).includes('/sessions/')) return ok({ session: { team: { expertIds: ['exp_a'] }, instances: [], isRoot: true } })
    throw new Error(`unexpected fetch ${url}`)
  })
  assert.deepEqual(captured.mentionSources.map(item => item.name), ['Teams', 'Experts'])
  const source = captured.mentionSources.find(item => item.name === 'Experts')
  assert.equal(source.trigger, '@')
  assert.equal(source.name, 'Experts')
  assert.equal(source.order, -10)
  const candidates = await source.candidates({ sessionId: 'session-main' }, { query: 'ada' })
  assert.equal(candidates.length, 1)
  assert.equal(candidates[0].name, 'ada-lovelace')
  assert.equal(candidates[0].value, 'exp_a')
  assert.match(candidates[0].label, /Ada Lovelace/)
  const picked = source.onPick({ candidate: candidates[0] })
  assert.equal(picked.text, '@ada-lovelace ')
  assert.equal(picked.continue, false)
})

test('the Teams @ source activates a team from the composer and filters out direct chats', async () => {
  const ok = payload => ({ ok: true, async json() { return { ok: true, ...payload } } })
  const requests = []
  let direct = false
  const captured = await loadClient(async (url, init = {}) => {
    const target = String(url)
    requests.push({ target, method: init.method ?? 'GET', body: init.body })
    if (target.endsWith('/catalog')) return ok({
      experts: [{ id: 'exp_a', name: 'Ada Lovelace', role: 'Analyst', handle: 'ada' }],
      teams: [{ id: 'team_lab', name: 'Lab Team', description: 'Research crew', command: 'lab', expertIds: ['exp_a'] }],
      limits: { maxExperts: 30, maxTeams: 5, maxTeamMembers: 6, maxActiveExperts: 1 },
    })
    if (target.includes('/sessions/session-main/team') && init.method === 'PUT') {
      return ok({ session: { isRoot: true, activeTeamId: 'team_lab', instances: [], team: null } })
    }
    if (target.includes('/sessions/session-main')) {
      return ok({ session: direct
        ? { isRoot: true, direct: { expertId: 'exp_a' }, activeTeamId: null, instances: [] }
        : { isRoot: true, direct: null, activeTeamId: null, team: null, instances: [] } })
    }
    throw new Error(`unexpected fetch ${url}`)
  })
  const teams = captured.mentionSources.find(item => item.name === 'Teams')
  assert.ok(teams)
  assert.equal(teams.order, -11)
  const candidates = await teams.candidates({ sessionId: 'session-main' }, { query: 'lab' })
  assert.equal(candidates.length, 1)
  assert.equal(candidates[0].name, 'lab')
  assert.equal(candidates[0].label, 'Lab Team')
  assert.equal(candidates[0].value, 'team_lab')
  assert.match(candidates[0].description, /1\/6 experts/)
  const outcome = teams.onPick({ action: 'pick', session: { sessionId: 'session-main' }, candidate: candidates[0] })
  assert.equal(outcome.text, '')
  assert.equal(outcome.continue, false)
  await new Promise(resolve => setTimeout(resolve, 0))
  const put = requests.find(request => request.method === 'PUT')
  assert.ok(put)
  assert.equal(JSON.parse(put.body).teamId, 'team_lab')
  direct = true
  assert.equal((await teams.candidates({ sessionId: 'session-main' }, { query: '' })).length, 0)
})

test('@ expert suggestions keep every team member available and mark the selected leader', async () => {
  const ok = payload => ({ ok: true, async json() { return { ok: true, ...payload } } })
  const captured = await loadClient(async url => {
    if (String(url).endsWith('/catalog')) return ok({
      experts: [
        { id: 'exp_a', name: 'Ada Lovelace', role: 'Analyst', handle: 'ada' },
        { id: 'exp_b', name: 'Grace Hopper', role: 'Engineer', handle: 'grace' },
      ],
      teams: [],
      limits: { maxExperts: 30, maxTeams: 5, maxTeamMembers: 6, maxActiveExperts: 1 },
    })
    if (String(url).includes('/sessions/')) return ok({ session: { team: { expertIds: ['exp_a', 'exp_b'], leaderId: 'exp_a' }, instances: [{ expertId: 'exp_a' }] } })
    throw new Error(`unexpected fetch ${url}`)
  })
  const source = captured.mentionSources.find(item => item.name === 'Experts')
  const candidates = await source.candidates({ sessionId: 'session-main' }, { query: '' })
  assert.deepEqual(candidates.map(candidate => candidate.name), ['ada', 'grace'])
  assert.match(candidates[0].description, /Analyst · Leader/)
  assert.doesNotMatch(candidates[1].description, /Leader/)
})

test('Experts 2.0 UI exposes direct chat, memory, accessible confirms and chat actions', async () => {
  const source = await readFile(clientPath, 'utf8')
  assert.match(source, /'page\.chat': 'Chat'/)
  assert.match(source, /'page\.newChat': 'New chat'/)
  assert.match(source, /'page\.deleteExpertConfirmTitle': 'Delete expert\?'/)
  assert.match(source, /role: 'alertdialog'/)
  assert.doesNotMatch(source, /window\.confirm\(/)
  assert.match(source, /function MemoryPanel/)
  assert.match(source, /'editor\.memoryHint': 'Private notes/)
  assert.match(source, /function CodeBlock/)
  assert.match(source, /className: 'dx-msg-actions'/)
  assert.match(source, /runtime\.uiWorkspace\.openSession\(response\.sessionId\)/)
  assert.match(source, /document\.body\.style\.overflow = 'hidden'/)
  assert.match(source, /prefers-reduced-motion:reduce/)
  assert.match(source, /'page\.pinFailed'/)
})

test('expert chat messages are borderless full-width replies with identity above the body', async () => {
  const source = await readFile(clientPath, 'utf8')
  assert.match(source, /\.dx-msg \{ display:flex; flex-direction:column; align-items:stretch; gap:5px; width:100%; max-width:100%;/)
  assert.match(source, /\.dx-msg-bubble \{ display:block; width:100%; max-width:100%; padding:0; border:0; border-radius:0; background:transparent;/)
  assert.match(source, /className: 'dx-msg-who'/)
  assert.match(source, /h\(Avatar, \{ avatar, name, size: 31, title:/)
  assert.match(source, /className: 'dx-msg-role'[^\n]*role\)/s)
})

test('team dock is a transparent, composer-width strip without duplicated team controls', async () => {
  const source = await readFile(clientPath, 'utf8')
  assert.match(source, /\.dx-dock \{ box-sizing:border-box; flex:none; width:calc\(100% - var\(--dsh-composer-side-clearance,16px\)/)
  assert.match(source, /max-width:calc\(var\(--dsh-composer-card-max-width,720px\)/)
  assert.match(source, /\.dx-dock-inner \{[^}]*padding:0 2px; border:0; border-radius:0; background:transparent; box-shadow:none;/)
  assert.match(source, /className: 'dx-dock-people'/)
  assert.doesNotMatch(source, /function TeamPicker\(/)
  assert.doesNotMatch(source, /dx-team-picker|dx-team-menu|dx-team-option/)
  assert.doesNotMatch(source, /Choose an expert team/)
  assert.doesNotMatch(source, /'dock\.choose'|'dock\.switchLabel'|'dock\.teamMenuTitle'/)
  assert.match(source, /if \(!view\.activeTeamId\) \{\s+if \(!notice\) return null/)
  assert.match(source, /h\('span', \{ className: 'dx-dock-name', title: team\.name \}, team\.name\)/)
  assert.match(source, /className: 'dx-dock-btn', onClick: \(\) => runtime\.layout\?\.selectPanel\?\.\('experts'\)/)
  assert.doesNotMatch(source, /dx-dock-select/)
  assert.doesNotMatch(source, /dx-dock-pill/)
  assert.doesNotMatch(source, /background:var\(--dsw-alias-bg-layer-1\); box-shadow:0 4px 18px/)
})

test('the team editor enforces the fixed six-member cap in its controls', async () => {
  const source = await readFile(clientPath, 'utf8')
  assert.match(source, /const maxMembers = catalog\?\.limits\?\.maxTeamMembers \?\? 6/)
  assert.match(source, /if \(!included && memberIds\.length >= maxMembers\) return/)
  assert.match(source, /const blocked = !member && memberIds\.length >= maxMembers/)
  assert.match(source, /disabled: blocked/)
  assert.match(source, /'editor\.membersCount': '\{count\}\/\{limit\} selected'/)
  assert.match(source, /'editor\.membersLimit': 'A team can contain at most \{limit\} experts\.'/)
  assert.match(source, /'editor\.leader': 'Leader'/)
  assert.match(source, /'editor\.membersHint': 'A balanced team is five specialists plus one leader, director or reviewer\./)
  assert.match(source, /'editor\.leaderHint': '[^']*leader, director or reviewer\./)
  assert.match(source, /type: 'radio', name: 'dx-team-leader', checked: isLeader/)
  assert.match(source, /setLeaderId\(next\[0\] \?\? ''\)/)
  assert.match(source, /payload = \{ name, description, expertIds: memberIds, leaderId: memberIds\.length > 0 \? leaderId : null \}/)
})

test('the Pod dashboard exposes the fixed 30-expert and 5-team caps', async () => {
  const source = await readFile(clientPath, 'utf8')
  assert.match(source, /'page\.expertLimitHint': 'The Pod library can hold up to \{limit\} experts\.'/)
  assert.match(source, /'page\.expertLimitReached': 'The Pod library is full \(\{limit\} experts\)\. Delete an expert to add another\.'/)
  assert.match(source, /'page\.teamLimitHint': 'The Pod library can hold up to \{limit\} teams\.'/)
  assert.match(source, /'page\.teamLimitReached': 'The Pod library has reached its \{limit\}-team limit\. Delete a team to add another\.'/)
  assert.match(source, /const maxExperts = catalog\?\.limits\?\.maxExperts \?\? 30/)
  assert.match(source, /const maxTeams = catalog\?\.limits\?\.maxTeams \?\? 5/)
  assert.match(source, /const expertLimitReached = experts\.length >= maxExperts/)
  assert.match(source, /const teamLimitReached = teams\.length >= maxTeams/)
  assert.match(source, /experts\.length\}\/\$\{maxExperts\}/)
  assert.match(source, /teams\.length\}\/\$\{maxTeams\}/)
  assert.match(source, /disabled: expertLimitReached, title: expertLimitReached \? t\('page\.expertLimitReached'/)
  assert.match(source, /disabled: experts\.length === 0 \|\| teamLimitReached, title: teamLimitReached \? t\('page\.teamLimitReached'/)
})

test('the chosen expert is identified as the team leader in the dock, dashboard and replies', async () => {
  const source = await readFile(clientPath, 'utf8')
  assert.match(source, /'leader\.title': 'Team leader: \{name\}, \{role\}\. This leader answers plain messages and can consult the other members before replying; mention a member with @ to ask them directly\.'/)
  assert.match(source, /function LeaderIcon\(/)
  assert.match(source, /function useSessionSnapshot\(sessionId\)/)
  assert.match(source, /function TeamLeaderAction\(\{ sessionId \}\)/)
  assert.match(source, /if \(!view\?\.activeTeamId \|\| !view\?\.isRoot \|\| view\?\.direct\?\.expert \|\| !leader\) return null/)
  assert.match(source, /className: 'dx-dock-leader', title: t\('leader\.title', \{ name: leader\.name, role: leader\.role \}\)/)
  assert.match(source, /className: 'dx-lead-tag', title: t\('leader\.title', \{ name: leader\.name, role: leader\.role \}\)/)
  assert.match(source, /h\(LeaderIcon, \{ size: 12 \}\),\s+leader\.name/)
  assert.match(source, /const isLeader = expert\.id === team\.leaderId/)
  assert.match(source, /className: `dx-member\$\{isLeader \? ' dx-member-leader' : ''\}`/)
  assert.match(source, /isLeader \? h\(LeaderIcon, \{ size: 13 \}\) : null/)
  assert.match(source, /id: 'pod-team-leader', order: 5/)
  assert.match(source, /publishSessionView\(sessionId, payload\.session\)/)
  assert.match(source, /publishSessionView\(sessionId, response\.session\)/)
  assert.match(source, /const previousLeader = previous\?\.leader \?/)
  assert.match(source, /\.dx-lead-tag \{[^}]*border-radius:999px/)
  assert.doesNotMatch(source, /Team leader · Lead agent|Team leader: Lead agent|dx-lead-glyph/)
})

test('the /experts slash-menu row receives the Experts glyph in both themes', async () => {
  const source = await readFile(clientPath, 'utf8')
  assert.match(source, /function isExpertCommandButton\(button\)/)
  assert.match(source, /button\.id\.startsWith\('dsh-slash-option-command-'\)/)
  assert.match(source, /button\.textContent\.trim\(\)\.startsWith\('experts'\)/)
  assert.match(source, /button\.dx-command-experts-icon::before/)
  assert.match(source, /background-color:var\(--dsw-alias-menu-icon\)/)
  assert.match(source, /new MutationObserver\(decorate\)/)
  assert.match(source, /ctx\.effect\(\(\) => installExpertCommandIcon\(\), 'dsh-experts: command icon'\)/)
})

test('the command-icon decorator styles only the experts row and survives class rewrites', async () => {
  function makeButton(id, textContent) {
    const classes = new Set()
    return { id, textContent, classes, classList: { contains: name => classes.has(name), add: name => classes.add(name) } }
  }
  const other = makeButton('dsh-slash-option-command-0', 'goalSet a goal')
  const experts = makeButton('dsh-slash-option-command-3', 'expertsAsk the lead to create or update experts and teams')
  const menu = makeButton('dsh-slash-option-Experts-0', 'Ada · @adaData Analyst')
  const appended = []
  const style = { attrs: {}, textContent: '', setAttribute(name, value) { this.attrs[name] = value }, remove() {} }
  const document = {
    baseURI: 'http://127.0.0.1/', body: {},
    head: { appendChild(node) { appended.push(node) } },
    createElement(tag) { assert.equal(tag, 'style'); return style },
    querySelectorAll(selector) { assert.equal(selector, 'button[id^="dsh-slash-option-command-"]'); return [other, experts, menu] },
  }
  const observers = []
  class MutationObserver {
    constructor(callback) { this.callback = callback; observers.push(this) }
    observe() {}
    disconnect() {}
  }
  await loadClient(undefined, { document, MutationObserver })
  assert.equal(observers.length, 1)
  assert.equal(appended.length, 1)
  assert.equal(style.attrs['data-dsh-experts-command-icon'], '')
  assert.match(style.textContent, /button\.dx-command-experts-icon::before/)
  assert.equal(experts.classes.has('dx-command-experts-icon'), true)
  assert.equal(other.classes.has('dx-command-experts-icon'), false)
  assert.equal(menu.classes.has('dx-command-experts-icon'), false)
  experts.classes.clear()
  observers[0].callback()
  assert.equal(experts.classes.has('dx-command-experts-icon'), true)
})

test('routine editor exposes native schedule controls and explicit run, pause and delete actions', async () => {
  const source = await readFile(clientPath, 'utf8')
  assert.match(source, /function RoutinePanel/)
  assert.match(source, /'editor\.routinesHint': 'Opt-in scheduled prompts/)
  assert.match(source, /experts\/\$\{encodeURIComponent\(expert\.id\)\}\/routines/)
  assert.match(source, /'editor\.routinePause': 'Pause'/)
  assert.match(source, /'editor\.routineResume': 'Resume'/)
  assert.match(source, /'editor\.routineRun': 'Run now'/)
})

test('memory and routine panels never nest forms inside the expert editor form', async () => {
  const source = await readFile(clientPath, 'utf8')
  assert.match(source, /h\('div', \{ className: 'dx-memory-add' \}/)
  assert.match(source, /h\('div', \{ className: 'dx-routine-form' \}/)
  assert.doesNotMatch(source, /onSubmit: saveNote/)
  assert.doesNotMatch(source, /onSubmit: saveRoutine/)
})

test('Ask the agent opens a new chat with /experts prefilled', async () => {
  const source = await readFile(clientPath, 'utf8')
  assert.match(source, /'page\.askAgent': 'Ask the agent'/)
  assert.match(source, /'page\.askAgentHint': 'Open a new chat with \/experts ready/)
  assert.match(source, /title: t\('page\.askAgentHint'\), onClick: askAgent/)
  assert.match(source, /runtime\.uiWorkspace\.startSession\(undefined, \{ prompt: '\/experts ', whenDraftExists: 'replace' \}\)/)
})

test('new expert editor offers an AI brief that fills editable name, role, handle and instructions', async () => {
  const source = await readFile(clientPath, 'utf8')
  assert.match(source, /'editor\.aiTitle': 'Create with AI'/)
  assert.match(source, /'editor\.aiGenerate': 'Generate draft'/)
  assert.match(source, /'editor\.aiHint': 'Describe the kind of expert you need\. The model drafts a name, role and instructions in English by default;/)
  assert.match(source, /!editing \? h\('section', \{ className: 'dx-ai-card'/)
  assert.match(source, /api\('experts\/generate', \{ method: 'POST', body: \{ prompt: brief\.trim\(\) \} \}\)/)
  assert.match(source, /setName\(draft\.name \?\? ''\)/)
  assert.match(source, /setRole\(draft\.role \?\? ''\)/)
  assert.match(source, /setInstructions\(draft\.instructions \?\? ''\)/)
  assert.match(source, /setHandle\(draft\.handle \?\? ''\)/)
  assert.match(source, /'editor\.aiPrivacy': 'Uses the current default chat model\. Your description is sent to that model provider\.'/)
})

test('expert chat definition claims only expert-authored native notices', async () => {
  const captured = await loadClient()
  const definition = captured.definitions[0]
  const relay = messageEvent(
    { kind: 'agent-message', form: 'relay', senderSessionId: 'child-ada' },
    [{ type: 'text', text: 'Agent expert-ada sent a message: ' }, { type: 'text', text: 'The **first** finding is ready.' }],
  )
  const match = definition.match(relay)
  assert.equal(match.id, 'msg-1')
  assert.equal(match.role, 'start')
  assert.equal(match.exclusive, true)
  const state = definition.start({}, { event: relay, location: { kind: 'session' } })
  assert.equal(state.variant, 'message')
  assert.equal(state.agentName, 'expert-ada')
  assert.equal(state.senderSessionId, 'child-ada')
  assert.equal(state.body, 'The **first** finding is ready.')
  const node = definition.buildViewNode({
    key: 'ctx-1', id: 'msg-1', state, start: { event: relay, location: { kind: 'session' } },
  })
  assert.equal(node.kind, 'expert-message')
  assert.equal(node.anchorSeq, 10)
  assert.equal(node.visibility, 'visible')
  assert.equal(node.groupTree, 'turn')

  const settled = messageEvent(
    { kind: 'subagent-settled', form: 'notice', summary: 'Background subagent expert-ada finished and will do no further work unless you send it more.', stopReason: 'completed', senderSessionId: 'child-ada' },
    [{ type: 'text', text: 'Background subagent expert-ada finished.' }, { type: 'text', text: 'Its closing message:' }, { type: 'text', text: 'Final answer with evidence.' }],
    'msg-2',
  )
  const reply = definition.start({}, { event: settled, location: { kind: 'session' } })
  assert.equal(reply.variant, 'reply')
  assert.equal(reply.body, 'Final answer with evidence.')

  const afterMessage = messageEvent(
    { kind: 'subagent-settled', form: 'notice', summary: 'Background subagent expert-ada finished.', stopReason: 'completed', senderSessionId: 'child-ada' },
    [{ type: 'text', text: 'Background subagent expert-ada finished.' }, { type: 'text', text: 'It sent you a message just before finishing, so its closing message is omitted.' }],
    'msg-3',
  )
  const status = definition.start({}, { event: afterMessage, location: { kind: 'session' } })
  assert.equal(status.variant, 'status')
  assert.equal(status.statusKey, 'concludedAfterMessage')
  assert.equal(status.body, '')
})

test('ordinary subagent notices and replacements stay with the native chat', async () => {
  const captured = await loadClient()
  const definition = captured.definitions[0]
  const ordinary = messageEvent(
    { kind: 'agent-message', form: 'relay', senderSessionId: 'child-reviewer' },
    [{ type: 'text', text: 'Agent reviewer sent a message: ' }, { type: 'text', text: 'Review complete.' }],
  )
  assert.equal(definition.match(ordinary), null)
  const settledOrdinary = messageEvent(
    { kind: 'subagent-settled', form: 'notice', summary: 'Background subagent reviewer finished.', senderSessionId: 'child-reviewer' },
    [{ type: 'text', text: 'Background subagent reviewer finished.' }],
  )
  assert.equal(definition.match(settledOrdinary), null)
  const expert = messageEvent(
    { kind: 'agent-message', form: 'relay', senderSessionId: 'child-ada' },
    [{ type: 'text', text: 'Agent expert-ada sent a message: ' }, { type: 'text', text: 'Replacement copy.' }],
  )
  expert.surfaceOp = { op: 'replace', startSeq: 1, endSeq: 2 }
  assert.equal(definition.match(expert), null)
})
