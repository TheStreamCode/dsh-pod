window.__ModuleLoader__.load({
  id: '@thestreamcode/dsh-pod',
  factory(require) {
    const React = require('react')
    const { useCallback, useEffect, useMemo, useRef, useState } = React
    const h = React.createElement
    const NS = 'experts'
    const API_BASE = 'api/dsh-experts'
    const GAZE_PACK_SIZE = 32
    const runtime = { locale: undefined, layout: undefined, uiWorkspace: undefined }
    const clientEvents = new Set()
    const sessionViewCache = new Map()
    const sessionViewListeners = new Set()

    function emitClientEvent(event) {
      for (const listener of [...clientEvents]) {
        try { listener(event) } catch { /* an isolated listener cannot break the picker */ }
      }
    }

    function subscribeClientEvents(listener) {
      clientEvents.add(listener)
      return () => clientEvents.delete(listener)
    }

    function publishSessionView(sessionId, view) {
      if (!sessionId) return
      const previous = sessionViewCache.get(sessionId)
      sessionViewCache.set(sessionId, view)
      const previousLeader = previous?.leader ? `${previous.leader.id}:${previous.leader.name}:${previous.leader.role}` : ''
      const nextLeader = view?.leader ? `${view.leader.id}:${view.leader.name}:${view.leader.role}` : ''
      if (previous?.activeTeamId === view?.activeTeamId && previous?.isRoot === view?.isRoot
        && previousLeader === nextLeader
        && Boolean(previous?.direct?.expert) === Boolean(view?.direct?.expert)) return
      for (const listener of [...sessionViewListeners]) {
        try { listener(sessionId) } catch { /* a leader badge cannot break the chat */ }
      }
    }

    function useSessionSnapshot(sessionId) {
      const [, setRevision] = useState(0)
      useEffect(() => {
        const listener = changed => { if (!changed || changed === sessionId) setRevision(value => value + 1) }
        sessionViewListeners.add(listener)
        return () => sessionViewListeners.delete(listener)
      }, [sessionId])
      return sessionViewCache.get(sessionId) ?? null
    }

    const EN = {
      'page.nav': 'Pod',
      'page.title': 'Pod',
      'page.lede': 'Experts for DeepSeek Harness. Build a roster of specialists, talk to each one directly, or compose them into a team for shared work.',
      'page.newExpert': 'New expert',
      'page.newTeam': 'New team',
      'page.askAgent': 'Ask the agent',
      'page.askAgentHint': 'Open a new chat with /experts ready to ask the lead to create or update experts and teams.',
      'page.askAgentFailed': 'A new chat with /experts could not be opened.',
      'page.teams': 'Teams',
      'page.experts': 'Experts',
      'page.loading': 'Loading the Pod roster…',
      'page.retry': 'Retry',
      'page.emptyTeamsTitle': 'No teams yet',
      'page.emptyTeamsText': 'Create a team to group experts and give it a slash command.',
      'page.emptyExpertsTitle': 'No experts yet',
      'page.emptyExpertsText': 'Start with one expert: give it a name, a role and instructions. You can chat with it right away.',
      'page.emptyTeamsAfterExpertsText': 'Now compose a team to bring your experts into a group chat with a slash command.',
      'page.startExpert': 'Create your first expert',
      'page.emptySearchTitle': 'No matching experts',
      'page.emptySearchText': 'Try a different name, handle or role.',
      'page.chat': 'Chat',
      'page.newChat': 'New chat',
      'page.openingChat': 'Opening…',
      'page.more': 'More',
      'page.pin': 'Pin expert',
      'page.unpin': 'Unpin expert',
      'page.searchPlaceholder': 'Search experts…',
      'page.filterAll': 'All',
      'page.filterPinned': 'Pinned',
      'page.pinned': 'Pinned',
      'page.pinFailed': 'The pin could not be changed.',
      'page.chatFailed': 'The direct chat could not be opened.',
      'page.edit': 'Edit',
      'page.delete': 'Delete',
      'page.deleteExpertConfirm': 'Delete the expert "{name}"? Its private memory and direct-chat links will be removed. Existing DSH conversations stay in history without the persona. This cannot be undone.',
      'page.deleteTeamConfirm': 'Delete the team "{name}"? Its slash command will stop working. Active chats keep their expert teammates.',
      'page.deleteExpertConfirmTitle': 'Delete expert?',
      'page.deleteTeamConfirmTitle': 'Delete team?',
      'page.cancel': 'Cancel',
      'page.deleting': 'Deleting…',
      'page.noMembers': 'No experts in this team yet.',
      'page.members': '{count} experts',
      'page.membersOne': '1 expert',
      'page.saved': 'Saved.',
      'page.deleted': 'Deleted.',
      'page.loadError': 'The Pod library could not be loaded.',
      'page.expertLimitHint': 'The Pod library can hold up to {limit} experts.',
      'page.expertLimitReached': 'The Pod library is full ({limit} experts). Delete an expert to add another.',
      'page.teamLimitHint': 'The Pod library can hold up to {limit} teams.',
      'page.teamLimitReached': 'The Pod library has reached its {limit}-team limit. Delete a team to add another.',
      'page.modelsFailed': 'Some providers did not report their models. Existing pinned choices are preserved.',
      'page.avatarGenerated': 'Gaze 3D portrait',
      'page.chatModel': 'Chat model',
      'page.commandUnavailable': 'Command unavailable',
      'editor.expertNew': 'New expert',
      'editor.aiTitle': 'Create with AI',
      'editor.aiHint': 'Describe the kind of expert you need. The model drafts a name, role and instructions in English by default; you can edit every field before saving. Ask for another language if you prefer.',
      'editor.aiLabel': 'What kind of expert do you want?',
      'editor.aiPlaceholder': 'A patient data analyst who explains assumptions and keeps answers concise…',
      'editor.aiGenerate': 'Generate draft',
      'editor.aiGenerating': 'Generating…',
      'editor.aiReady': 'Draft ready. Review and adjust the fields below before saving.',
      'editor.aiFailed': 'The expert draft could not be generated. Try again or fill in the fields manually.',
      'editor.aiPrivacy': 'Uses the current default chat model. Your description is sent to that model provider.',
      'editor.aiOrManual': 'Or fill in the fields manually below.',
      'editor.expertEdit': 'Edit expert',
      'editor.teamNew': 'New team',
      'editor.teamEdit': 'Edit team',
      'editor.name': 'Name',
      'editor.handle': '@ Mention handle',
      'editor.handlePlaceholder': 'ada',
      'editor.handleHint': 'Used for @mentions in team chats. Lowercase letters, digits and hyphens; leave empty to derive it from the name.',
      'editor.role': 'Role',
      'editor.rolePlaceholder': 'Growth strategist',
      'editor.namePlaceholder': 'Ada',
      'editor.instructions': 'Instructions',
      'editor.instructionsPlaceholder': 'What this expert knows, how it works, and what it should deliver.',
      'editor.model': 'Model',
      'editor.modelHint': 'By default the expert follows the model selected in chat. A pinned model is used only by this expert and keeps the model\'s default reasoning effort.',
      'editor.modelChat': 'Same model as the chat (default)',
      'editor.modelUnavailable': 'not available right now',
      'editor.avatar': 'Portrait',
      'editor.avatarHint': 'The default is an animated Gaze 3D character on a transparent background (CC0). You can also choose an SVG, PNG, JPEG or WebP image.',
      'editor.chooseImage': 'Choose image',
      'editor.pasteSvg': 'Paste SVG',
      'editor.svgPlaceholder': '<svg viewBox="0 0 160 160">…</svg>',
      'editor.useSvg': 'Use this SVG',
      'editor.resetAvatar': 'Use Gaze 3D portrait',
      'editor.generateAnother': 'Generate another',
      'editor.pendingAvatar': 'New portrait will be applied when you save.',
      'editor.cancel': 'Cancel',
      'editor.save': 'Save changes',
      'editor.create': 'Create',
      'editor.saving': 'Saving…',
      'editor.description': 'Description',
      'editor.descriptionPlaceholder': 'When to call this team and what it is for.',
      'editor.command': 'Slash command',
      'editor.commandHint': 'Lowercase letters, digits, underscore or hyphen. Leave empty on a new team to derive it from the name.',
      'editor.commandPreview': 'Call it in chat with /{command} [task]',
      'editor.members': 'Experts in this team',
      'editor.membersHint': 'A balanced team is five specialists plus one leader, director or reviewer. Select up to {limit} experts.',
      'editor.membersCount': '{count}/{limit} selected',
      'editor.membersLimit': 'A team can contain at most {limit} experts.',
      'editor.leader': 'Leader',
      'editor.leaderHint': 'The leader answers plain messages in the team chat and can consult the other members before replying. Choose one team member as leader, director or reviewer.',
      'editor.leaderRequired': 'Choose a leader for this team.',
      'editor.noExperts': 'Create an expert first, then add it to the team.',
      'editor.close': 'Close',
      'editor.required': 'Name, role and instructions are required.',
      'editor.saveFailed': 'The changes could not be saved.',
      'editor.memory': 'Memory',
      'editor.memoryHint': 'Private notes this expert keeps only in direct chats. Memory is never added to team chats.',
      'editor.memoryEmpty': 'No saved notes yet. Ask the expert to remember something in a direct chat.',
      'editor.memoryPlaceholder': 'Add a preference, boundary or fact to remember…',
      'editor.memoryAdd': 'Add note',
      'editor.memorySave': 'Save note',
      'editor.memoryEdit': 'Edit note',
      'editor.memoryDelete': 'Forget note',
      'editor.memoryWorking': 'Updating…',
      'editor.memoryFailed': 'The memory note could not be updated.',
      'editor.routines': 'Routines',
      'editor.routinesHint': 'Opt-in scheduled prompts delivered to this expert\'s direct chat. DSH must be running for a routine to fire.',
      'editor.routinesUnavailable': 'Scheduled routines are not available in this DSH profile.',
      'editor.routineNew': 'New routine',
      'editor.routineEditTitle': 'Edit routine',
      'editor.routineTitle': 'Routine name',
      'editor.routineTitlePlaceholder': 'Morning market check',
      'editor.routinePrompt': 'Instruction for the expert',
      'editor.routinePromptPlaceholder': 'Give me a concise update on the watchlist and flag anything unusual.',
      'editor.routineFrequency': 'Repeat',
      'editor.routineDaily': 'Every day',
      'editor.routineWeekly': 'Selected weekdays',
      'editor.routineTime': 'Time',
      'editor.routineTimeZone': 'Time zone',
      'editor.routineWeekdays': 'Days',
      'editor.routineAdd': 'Add routine',
      'editor.routineSave': 'Save routine',
      'editor.routineEmpty': 'No routines yet.',
      'editor.routineEdit': 'Edit',
      'editor.routinePause': 'Pause',
      'editor.routineResume': 'Resume',
      'editor.routineRun': 'Run now',
      'editor.routineDelete': 'Delete',
      'editor.routineNext': 'Next',
      'editor.routineActive': 'Active',
      'editor.routinePaused': 'Paused',
      'editor.routineEnded': 'Ended',
      'editor.routineWorking': 'Working…',
      'editor.routineDeleteConfirm': 'Delete this routine?',
      'editor.routineFailed': 'The routine could not be updated.',
      'editor.routineSaved': 'Routine saved.',
      'editor.routineStarted': 'Routine started.',
      'editor.routineDeleted': 'Routine deleted.',
      'editor.routineEveryWeek': 'every week',
      'editor.routineEveryDay': 'every day',
      'editor.lockedWhileSaving': 'Please wait until the save completes.',
      'editor.discardTitle': 'Discard unsaved changes?',
      'editor.discardText': 'Your changes to this {kind} have not been saved.',
      'editor.discard': 'Discard changes',
      'editor.keepEditing': 'Keep editing',
      'model.chat': 'Chat model',
      'dock.manage': 'Manage',
      'dock.disable': 'Disable',
      'dock.enableTeamwork': 'Enable Agent teamwork',
      'dock.teamworkOff': 'Agent teamwork is off. Experts cannot be delegated until it is enabled.',
      'dock.working': '{count} working',
      'dock.direct': 'Direct chat',
      'dock.directHint': 'You are talking directly with this expert. Its private memory is available here.',
      'dock.newChat': 'New chat',
      'dock.editExpert': 'Edit expert',
      'dock.openingChat': 'Opening…',
      'dock.memory': 'Memory',
      'dock.pinnedModel': 'Pinned model',
      'dock.ready': 'Ready',
      'dock.capacity': '{used}/{limit} active',
      'dock.loadError': 'The expert team status is unavailable.',
      'leader.title': 'Team leader: {name}, {role}. This leader answers plain messages and can consult the other members before replying; mention a member with @ to ask them directly.',
      'mention.teamsGroup': 'Teams',
      'mention.teamDescription': '{count}/{limit} experts',
      'mention.teamActive': 'active',
      'mention.teamFailed': 'The expert team could not be activated.',
      'chat.fallbackRole': 'Expert',
      'chat.concludedAfterMessage': 'Finished after sending a message.',
      'chat.noClosing': 'Finished without a closing message.',
      'chat.empty': 'Finished without a reply.',
      'chat.stopped': 'Stopped before finishing.',
      'chat.failed': 'The run failed before finishing.',
      'chat.maxTokens': 'Reached the model output limit before finishing.',
      'chat.refused': 'Declined the task.',
      'chat.unknown': 'The run ended before finishing.',
      'chat.workingStatus': 'Working…',
      'chat.copy': 'Copy message',
      'chat.copyCode': 'Copy code',
      'chat.copied': 'Copied',
      'chat.copyFailed': 'Copy failed',
      'chat.openTranscript': 'Open transcript',
      'chat.timeUnknown': 'Time unavailable',
    }

    function format(template, params) {
      if (!params) return template
      return String(template).replace(/\{(\w+)\}/g, (_, key) => params[key] === undefined ? `{${key}}` : String(params[key]))
    }

    function translateNow(key, params) {
      return format(EN[key] ?? key, params)
    }

    function useT() {
      return useCallback((key, params) => format(EN[key] ?? key, params), [])
    }

    function apiUrl(path) {
      return new URL(`${API_BASE}/${String(path).replace(/^\/+/, '')}`, document.baseURI).toString()
    }

    function resolveUrl(path) {
      if (!path) return ''
      if (/^(?:https?:|blob:|data:)/i.test(path)) return path
      return new URL(path, document.baseURI).toString()
    }

    async function api(path, options = {}) {
      const headers = { Accept: 'application/json', ...(options.headers ?? {}) }
      const init = { method: options.method ?? 'GET', headers, credentials: 'same-origin' }
      if (options.body !== undefined) {
        headers['Content-Type'] = 'application/json'
        init.body = JSON.stringify(options.body)
      } else if (options.rawBody !== undefined) {
        init.body = options.rawBody
      }
      let response
      try { response = await fetch(apiUrl(path), init) }
      catch { throw new Error(translateNow('page.loadError')) }
      let payload = null
      try { payload = await response.json() } catch { /* status fallback below */ }
      if (!response.ok || !payload || payload.ok !== true) {
        throw new Error(payload?.message || `HTTP ${response.status}`)
      }
      return payload
    }

    function initials(name) {
      const words = String(name ?? '').trim().split(/\s+/).filter(Boolean)
      if (words.length === 0) return 'EX'
      if (words.length === 1) return [...words[0]].slice(0, 2).join('').toUpperCase()
      return ([...words[0]][0] + [...words[words.length - 1]][0]).toUpperCase()
    }

    function humanNameFromAgent(agentName) {
      const raw = String(agentName ?? '').replace(/^expert-/, '').replace(/-+/g, ' ').trim()
      if (!raw) return 'Expert'
      return raw.charAt(0).toUpperCase() + raw.slice(1)
    }

    function Avatar({ avatar, name, size = 40, className = '', title }) {
      const [src, setSrc] = useState('')
      const [failed, setFailed] = useState(false)
      const mime = avatar?.mime
      const url = avatar?.url
      useEffect(() => {
        let alive = true
        let blobUrl = ''
        setFailed(false)
        setSrc('')
        if (!url) return () => { alive = false }
        if (mime === 'image/svg+xml') {
          fetch(resolveUrl(url), { credentials: 'same-origin' })
            .then(response => {
              if (!response.ok) throw new Error('avatar')
              return response.text()
            })
            .then(text => {
              if (!alive) return
              blobUrl = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }))
              setSrc(blobUrl)
            })
            .catch(() => { if (alive) setFailed(true) })
        } else {
          setSrc(resolveUrl(url))
        }
        return () => {
          alive = false
          if (blobUrl) URL.revokeObjectURL(blobUrl)
        }
      }, [url, mime])
      const label = name || 'Expert'
      const gaze = avatar?.source === 'gaze-3d'
      if (src && !failed) {
        return h('img', {
          className: `dx-avatar${gaze ? ' dx-avatar-gaze' : ''} ${className}`,
          src,
          alt: label,
          width: size,
          height: size,
          title,
          style: { width: size, height: size },
          onError: () => setFailed(true),
        })
      }
      return h('span', {
        className: `dx-avatar dx-avatar-fallback ${className}`,
        role: 'img',
        'aria-label': label,
        title,
        style: { width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.34)) },
      }, initials(label))
    }

    function renderInline(text, keyPrefix) {
      const nodes = []
      const re = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|\[([^\]\n]+)\]\(([^)\s]+)\)/g
      let last = 0
      let index = 0
      let match
      while ((match = re.exec(text)) !== null) {
        if (match.index > last) nodes.push(text.slice(last, match.index))
        const key = `${keyPrefix}-i${index++}`
        if (match[1] !== undefined) nodes.push(h('code', { key }, match[1]))
        else if (match[2] !== undefined) nodes.push(h('strong', { key }, match[2]))
        else if (match[3] !== undefined) nodes.push(h('em', { key }, match[3]))
        else {
          const href = match[5]
          if (/^(?:https?:|mailto:)/i.test(href)) {
            nodes.push(h('a', { key, href, target: '_blank', rel: 'noreferrer noopener' }, match[4]))
          } else {
            nodes.push(match[4])
          }
        }
        last = re.lastIndex
      }
      if (last < text.length) nodes.push(text.slice(last))
      return nodes.length > 0 ? nodes : [text]
    }

    function isBlockStart(line) {
      return /^\s*```/.test(line) || /^#{1,4}\s+/.test(line) || /^\s*[-*+]\s+/.test(line)
        || /^\s*\d+[.)]\s+/.test(line) || /^\s*>\s?/.test(line) || /^\s*(?:---+|\*\*\*+)\s*$/.test(line)
        || /^\s*\|.*\|\s*$/.test(line)
    }

    function eventTime(value) {
      if (value === undefined || value === null || value === '') return { short: '', long: '' }
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return { short: '', long: '' }
      return { short: date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), long: date.toLocaleString() }
    }

    function CodeBlock({ code, lang }) {
      const t = useT()
      const [state, setState] = useState('idle')
      async function copy() {
        try {
          await navigator.clipboard.writeText(code)
          setState('copied')
          setTimeout(() => setState('idle'), 1600)
        } catch {
          setState('failed')
          setTimeout(() => setState('idle'), 1800)
        }
      }
      return h('div', { className: 'dx-code' },
        h('div', { className: 'dx-code-head' },
          h('span', { className: 'dx-code-lang' }, lang || 'code'),
          h('button', { type: 'button', className: 'dx-code-copy', onClick: copy }, state === 'copied' ? t('chat.copied') : state === 'failed' ? t('chat.copyFailed') : t('chat.copyCode')),
        ),
        h('pre', null, h('code', { 'data-lang': lang || undefined }, code)),
      )
    }

    function TaskItem({ text, checked }) {
      return h('span', { className: 'dx-task' }, h('span', { className: 'dx-task-box', 'aria-hidden': true }, checked ? '☑' : '☐'), h('span', null, text))
    }

    function Markdown({ text }) {
      const source = String(text ?? '').replace(/\r\n?/g, '\n')
      const lines = source.split('\n')
      const blocks = []
      let i = 0
      let key = 0
      while (i < lines.length) {
        const line = lines[i]
        if (line.trim() === '') { i++; continue }
        if (/^\s*```/.test(line)) {
          const lang = line.trim().replace(/^```/, '').trim()
          i++
          const code = []
          while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++])
          if (i < lines.length) i++
          blocks.push(h(CodeBlock, { key: `b${key++}`, code: code.join('\n'), lang }))
          continue
        }
        const heading = /^(#{1,4})\s+(.*)$/.exec(line)
        if (heading) {
          const level = Math.min(4, heading[1].length + 1)
          blocks.push(h(`h${level}`, { key: `b${key++}` }, renderInline(heading[2], `b${key}`)))
          i++
          continue
        }
        if (/^\s*(?:---+|\*\*\*+)\s*$/.test(line)) {
          blocks.push(h('hr', { key: `b${key++}` }))
          i++
          continue
        }
        if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
          const cells = row => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell.trim())
          const head = cells(lines[i])
          i += 2
          const rows = []
          while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(cells(lines[i++]))
          blocks.push(h('div', { key: `b${key++}`, className: 'dx-table-wrap' }, h('table', null,
            h('thead', null, h('tr', null, head.map((cell, idx) => h('th', { key: idx }, renderInline(cell, `b${key}-h${idx}`))))),
            h('tbody', null, rows.map((row, r) => h('tr', { key: r }, row.map((cell, idx) => h('td', { key: idx }, renderInline(cell, `b${key}-${r}-${idx}`)))))),
          )))
          continue
        }
        if (/^\s*[-*+]\s+/.test(line)) {
          const items = []
          while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*+]\s+/, ''))
          blocks.push(h('ul', { key: `b${key++}` }, items.map((item, idx) => {
            const task = /^\[([ xX])\]\s+(.*)$/.exec(item)
            return h('li', { key: idx }, task ? h(TaskItem, { checked: task[1].toLowerCase() === 'x', text: task[2] }) : renderInline(item, `b${key}-${idx}`))
          })))
          continue
        }
        if (/^\s*\d+[.)]\s+/.test(line)) {
          const items = []
          while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+[.)]\s+/, ''))
          blocks.push(h('ol', { key: `b${key++}` }, items.map((item, idx) => h('li', { key: idx }, renderInline(item, `b${key}-${idx}`)))))
          continue
        }
        if (/^\s*>\s?/.test(line)) {
          const quoted = []
          while (i < lines.length && /^\s*>\s?/.test(lines[i])) quoted.push(lines[i++].replace(/^\s*>\s?/, ''))
          blocks.push(h('blockquote', { key: `b${key++}` }, renderInline(quoted.join('\n'), `b${key}`)))
          continue
        }
        const paragraph = []
        while (i < lines.length && lines[i].trim() !== '' && !isBlockStart(lines[i])) paragraph.push(lines[i++])
        blocks.push(h('p', { key: `b${key++}` }, renderInline(paragraph.join('\n'), `b${key}`)))
      }
      return h('div', { className: 'dx-md' }, blocks.length > 0 ? blocks : null)
    }

    function parseAgentMessage(event) {
      const content = Array.isArray(event.data.content) ? event.data.content : []
      const first = content[0]
      if (!first || first.type !== 'text' || typeof first.text !== 'string') return null
      const match = /^Agent (expert-[a-z0-9-]+) sent a message:\s?/.exec(first.text)
      if (!match) return null
      const blocks = []
      const remainder = first.text.slice(match[0].length)
      if (remainder) blocks.push({ type: 'text', text: remainder })
      for (const block of content.slice(1)) blocks.push(block)
      const body = blocks.filter(block => block.type === 'text').map(block => block.text).join('\n\n').trim()
      return {
        variant: body ? 'message' : 'status',
        statusKey: body ? undefined : 'empty',
        senderSessionId: String(event.data.source.senderSessionId ?? ''),
        agentName: match[1],
        body,
        seq: event.seq,
        time: event.time,
      }
    }

    function parseSettledNotice(event) {
      const source = event.data.source ?? {}
      const summary = typeof source.summary === 'string' ? source.summary : ''
      const match = /^Background subagent (expert-[a-z0-9-]+)\b/.exec(summary)
      if (!match) return null
      const content = Array.isArray(event.data.content) ? event.data.content : []
      const texts = content.filter(block => block.type === 'text' && typeof block.text === 'string').map(block => block.text)
      const marker = texts.findIndex(text => text.trim() === 'Its closing message:')
      let body = ''
      if (marker >= 0) {
        const collected = []
        for (const text of texts.slice(marker + 1)) {
          if (/^Structured result:\s/.test(text)) break
          collected.push(text)
        }
        body = collected.join('\n\n').trim()
      }
      const stopReason = typeof source.stopReason === 'string' ? source.stopReason : ''
      let variant = 'reply'
      let statusKey
      if (!body) {
        variant = 'status'
        if (texts.some(text => /closing message is omitted/i.test(text))) statusKey = 'concludedAfterMessage'
        else if (texts.some(text => /left no closing message/i.test(text))) statusKey = 'noClosing'
        else if (stopReason === 'aborted') statusKey = 'stopped'
        else if (stopReason === 'error') statusKey = 'failed'
        else if (stopReason === 'max-tokens') statusKey = 'maxTokens'
        else if (stopReason === 'refusal') statusKey = 'refused'
        else if (stopReason === 'completed') statusKey = 'noClosing'
        else statusKey = 'unknown'
      }
      return {
        variant,
        statusKey,
        senderSessionId: String(source.senderSessionId ?? ''),
        agentName: match[1],
        body,
        stopReason: stopReason || undefined,
        seq: event.seq,
        time: event.time,
      }
    }

    function expertEventData(event) {
      if (!event || event.type !== 'user/message' || event.surfaceOp !== 'append') return null
      const source = event.data?.source
      if (!source || typeof source !== 'object') return null
      if (source.kind === 'agent-message') return parseAgentMessage(event)
      if (source.kind === 'subagent-settled') return parseSettledNotice(event)
      return null
    }

    const expertsMessageDefinition = {
      kind: 'expert-message',
      target: 'chat',
      match(event) {
        const data = expertEventData(event)
        return data ? { id: String(event.data.id), role: 'start', exclusive: true } : null
      },
      start(_context, match) {
        const data = expertEventData(match.event)
        if (!data) throw new Error('expert-message start requires an expert message')
        return data
      },
      update(context) {
        return context.state
      },
      buildViewNode(context) {
        if (!context.state || !context.start) return null
        return {
          key: context.key,
          kind: 'expert-message',
          id: context.id,
          target: 'chat',
          anchorSeq: context.start.event.seq,
          location: context.start.location,
          visibility: 'visible',
          groupTree: 'turn',
          data: context.state,
        }
      },
    }

    function useSessionView(sessionId, { poll = false } = {}) {
      const [view, setView] = useState(null)
      const [error, setError] = useState('')
      const reload = useCallback(async () => {
        if (!sessionId) return
        try {
          const payload = await api(`sessions/${encodeURIComponent(sessionId)}`)
          setView(payload.session)
          publishSessionView(sessionId, payload.session)
          setError('')
        } catch (err) {
          setError(err?.message || translateNow('dock.loadError'))
        }
      }, [sessionId])
      useEffect(() => {
        let alive = true
        let timer
        const tick = async () => {
          if (!alive) return
          if (document.visibilityState !== 'hidden') await reload()
          if (alive && poll) timer = setTimeout(tick, 2800)
        }
        tick()
        return () => { alive = false; if (timer) clearTimeout(timer) }
      }, [reload, poll])
      useEffect(() => subscribeClientEvents(event => {
        if (event?.type === 'session-changed' && event.sessionId === sessionId) void reload()
      }), [reload, sessionId])
      return { view, setView, error, reload }
    }

    function modelText(model, t) {
      return model ? `${model.provider} / ${model.model}` : t('model.chat')
    }

    function modelValue(model) {
      return model ? `${model.provider}::${model.model}` : 'inherit'
    }

    function parseModelValue(value) {
      if (!value || value === 'inherit') return null
      const at = value.indexOf('::')
      if (at <= 0) return null
      return { provider: value.slice(0, at), model: value.slice(at + 2) }
    }

    function modelExists(models, model) {
      if (!model) return true
      return Boolean(models?.groups?.some(group => group.id === model.provider && group.models.some(item => item.id === model.model)))
    }

    const CSS = `
.dx-page { height:100%; overflow-y:auto; overflow-x:hidden; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); font-family:inherit; }
.dx-page *,.dx-dock *,.dx-msg * { box-sizing:border-box; }
.dx-shell { width:100%; max-width:1040px; margin:0 auto; padding:44px 32px 92px; }
.dx-head { display:flex; align-items:flex-end; justify-content:space-between; gap:28px; padding-bottom:24px; border-bottom:1px solid var(--dsw-alias-border-l1); margin-bottom:30px; }
.dx-title { margin:0 0 8px; font-size:36px; line-height:1.05; letter-spacing:-.035em; font-weight:560; }
.dx-lede { margin:0; max-width:620px; color:var(--dsw-alias-label-secondary); font-size:14px; line-height:1.6; }
.dx-actions { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
.dx-btn { display:inline-flex; align-items:center; justify-content:center; gap:6px; border:1px solid var(--dsw-alias-border-l2); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); border-radius:999px; min-height:34px; padding:0 15px; font:inherit; font-size:13px; font-weight:550; line-height:1; text-align:center; white-space:nowrap; cursor:pointer; }
.dx-btn:hover { background:var(--dsw-alias-interactive-bg-hover); }
.dx-btn.primary { background:var(--dsw-alias-button-info-fill); border-color:transparent; color:var(--dsw-alias-label-on-color); }
.dx-btn.primary:hover { background:var(--dsw-alias-button-info-hover); }
.dx-btn.ghost { background:transparent; border-color:transparent; color:var(--dsw-alias-label-secondary); }
.dx-btn.ghost:hover { color:var(--dsw-alias-label-primary); background:var(--dsw-alias-interactive-bg-hover); }
.dx-btn.danger { color:var(--dsw-alias-state-error-primary); }
.dx-btn.danger-solid { background:var(--dsw-alias-state-error-primary); border-color:transparent; color:var(--dsw-alias-label-on-color,#fff); }
.dx-btn.active { background:var(--dsw-alias-bg-layer-2); border-color:var(--dsw-alias-border-l2); }
.dx-btn.small { min-height:29px; padding:0 11px; font-size:12px; }
.dx-btn:disabled { opacity:.55; cursor:default; }
.dx-page button:focus-visible,.dx-dock button:focus-visible,.dx-dock select:focus-visible,.dx-page input:focus-visible,.dx-page select:focus-visible,.dx-page textarea:focus-visible,.dx-msg a:focus-visible { outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary)); outline-offset:2px; }
.dx-notice { margin:0 0 20px; padding:11px 14px; border-radius:12px; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-secondary); font-size:13px; }
.dx-notice.error { color:var(--dsw-alias-state-error-primary); border-color:var(--dsw-alias-state-error-primary); }
.dx-notice.warn { color:var(--dsw-alias-state-warn-label,var(--dsw-alias-state-warn-primary)); }
.dx-section { margin-top:36px; }
.dx-section:first-of-type { margin-top:0; }
.dx-section-head { display:flex; align-items:center; justify-content:space-between; gap:14px; margin-bottom:15px; flex-wrap:wrap; }
.dx-section-title-wrap { display:flex; align-items:center; gap:10px; }
.dx-section-title { margin:0; font-size:13px; letter-spacing:.01em; font-weight:650; color:var(--dsw-alias-label-secondary); }
.dx-count { display:inline-flex; min-width:21px; height:21px; align-items:center; justify-content:center; border-radius:999px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-tertiary); font-size:11px; font-variant-numeric:tabular-nums; padding:0 6px; }
.dx-team-list { display:flex; flex-direction:column; gap:12px; }
.dx-team { position:relative; display:grid; grid-template-columns:minmax(0,1fr) auto; gap:18px; padding:20px 22px 18px 26px; border:1px solid var(--dsw-alias-border-l1); border-radius:18px; background:var(--dsw-alias-bg-layer-1); overflow:hidden; }
.dx-team::before { content:""; position:absolute; left:0; top:0; bottom:0; width:4px; background:var(--dsw-alias-brand-primary); opacity:.9; }
.dx-team-top { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
.dx-team-name { margin:0; font-size:20px; line-height:1.2; letter-spacing:-.015em; font-weight:600; }
.dx-command { display:inline-flex; align-items:center; min-height:24px; padding:0 9px; border-radius:7px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); font:600 12px ui-monospace,SFMono-Regular,Consolas,monospace; }
.dx-team-desc { margin:8px 0 15px; max-width:650px; color:var(--dsw-alias-label-secondary); font-size:13px; line-height:1.55; }
.dx-team-body { min-width:0; }
.dx-team-members { display:flex; flex-wrap:wrap; gap:8px 14px; align-items:center; }
.dx-member { display:inline-flex; align-items:center; gap:7px; min-width:0; color:var(--dsw-alias-label-secondary); font-size:12px; }
.dx-member-name { max-width:150px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dx-member-leader { color:var(--dsw-alias-label-primary); font-weight:600; }
.dx-member-leader svg { flex:none; color:var(--dsw-alias-brand-primary); }
.dx-team-side { display:flex; flex-direction:column; align-items:flex-end; justify-content:space-between; gap:14px; }
.dx-team-avatars { display:flex; padding-right:2px; }
.dx-team-avatars .dx-avatar { margin-right:-9px; box-shadow:0 0 0 2px var(--dsw-alias-bg-layer-1); background:var(--dsw-alias-bg-layer-2); }
.dx-team-avatars .dx-avatar.dx-avatar-gaze { margin-right:3px; box-shadow:none; background:transparent; }
.dx-card-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
.dx-card { display:flex; align-items:flex-start; gap:14px; min-width:0; padding:18px; border:1px solid var(--dsw-alias-border-l1); border-radius:18px; background:var(--dsw-alias-bg-layer-1); transition:border-color .16s ease,background .16s ease; }
.dx-card:hover { border-color:var(--dsw-alias-border-l2); }
.dx-card-pinned { border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 28%,var(--dsw-alias-border-l1)); }
.dx-card-main { flex:1; min-width:0; }
.dx-card-title-row { display:flex; align-items:center; gap:6px; min-width:0; }
.dx-handle { margin:1px 0 0; font:500 11.5px ui-monospace,SFMono-Regular,Consolas,monospace; color:var(--dsw-alias-label-tertiary); overflow-wrap:anywhere; }
.dx-pin-badge { color:var(--dsw-alias-brand-text,var(--dsw-alias-brand-primary)); font-size:12px; line-height:1; }
.dx-card-meta { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
.dx-memory-count { display:inline-flex; margin-top:8px; padding:3px 7px; border-radius:6px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-tertiary); font-size:10.5px; }
.dx-name { margin:0; font-size:15px; line-height:1.3; font-weight:620; overflow-wrap:anywhere; }
.dx-role { margin:3px 0 0; font-size:12.5px; line-height:1.45; color:var(--dsw-alias-label-secondary); overflow-wrap:anywhere; }
.dx-model { display:inline-flex; margin-top:8px; max-width:100%; padding:3px 7px; border-radius:6px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-tertiary); font-size:10.5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dx-card-actions { display:flex; flex-direction:column; gap:4px; align-items:flex-end; flex:none; }
.dx-menu-wrap { position:relative; display:inline-flex; }
.dx-menu { position:absolute; right:0; top:calc(100% + 5px); z-index:30; min-width:148px; display:flex; flex-direction:column; gap:1px; padding:5px; border:1px solid var(--dsw-alias-border-l2); border-radius:12px; background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-layer-1)); box-shadow:0 12px 34px var(--dsw-alias-bg-mask-drop,rgba(0,0,0,.28)); }
.dx-menu button { display:flex; align-items:center; width:100%; border:0; border-radius:7px; background:transparent; color:var(--dsw-alias-label-primary); padding:8px 10px; font:inherit; font-size:12px; text-align:left; cursor:pointer; }
.dx-menu button:hover { background:var(--dsw-alias-interactive-bg-hover); }
.dx-menu button.danger { color:var(--dsw-alias-state-error-primary); }
.dx-menu button:disabled { opacity:.55; cursor:default; }
.dx-empty { padding:26px 22px; border:1px dashed var(--dsw-alias-border-l2); border-radius:16px; color:var(--dsw-alias-label-secondary); background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 55%,transparent); }
.dx-empty strong { display:block; color:var(--dsw-alias-label-primary); font-size:14px; margin-bottom:4px; }
.dx-empty p { margin:0; max-width:540px; font-size:13px; line-height:1.55; }
.dx-empty-onboard { padding:32px 26px; border-style:solid; border-color:var(--dsw-alias-border-l1); background:linear-gradient(135deg,color-mix(in srgb,var(--dsw-alias-brand-primary) 7%,var(--dsw-alias-bg-layer-1)),var(--dsw-alias-bg-layer-1)); }
.dx-empty-onboard strong { font-size:18px; letter-spacing:-.01em; margin-bottom:6px; }
.dx-empty-onboard p { font-size:13.5px; }
.dx-empty-onboard .dx-btn { margin-top:16px; }
.dx-error-state .dx-btn { margin-top:13px; }
.dx-roster-tools { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.dx-filter { display:flex; align-items:center; gap:2px; }
.dx-search { width:200px; min-height:32px; padding:6px 10px; font-size:12px; }
.dx-skeleton-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
.dx-skeleton-card { height:146px; border:1px solid var(--dsw-alias-border-l1); border-radius:18px; background:linear-gradient(100deg,var(--dsw-alias-bg-layer-1) 30%,var(--dsw-alias-bg-layer-2) 50%,var(--dsw-alias-bg-layer-1) 70%); background-size:200% 100%; animation:dx-shimmer 1.6s ease-in-out infinite; }
@keyframes dx-shimmer { from { background-position:180% 0; } to { background-position:-20% 0; } }
.dx-toast-wrap { position:fixed; z-index:1200; right:24px; top:46px; display:flex; flex-direction:column; align-items:flex-end; pointer-events:none; }
.dx-toast { pointer-events:auto; display:flex; align-items:center; gap:12px; max-width:min(420px,calc(100vw - 32px)); padding:10px 10px 10px 14px; border:1px solid var(--dsw-alias-border-l2); border-radius:12px; background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-layer-1)); color:var(--dsw-alias-label-primary); font-size:13px; box-shadow:0 10px 32px var(--dsw-alias-bg-mask-drop,rgba(0,0,0,.25)); }
.dx-toast.error { border-color:var(--dsw-alias-state-error-primary); color:var(--dsw-alias-state-error-primary); }
.dx-toast-close { display:inline-flex; align-items:center; justify-content:center; width:24px; height:24px; border:0; border-radius:999px; background:transparent; color:inherit; cursor:pointer; font-size:17px; line-height:1; }
.dx-toast-close:hover { background:var(--dsw-alias-interactive-bg-hover); }
.dx-avatar { display:inline-block; flex:none; border-radius:50%; object-fit:cover; background:var(--dsw-alias-bg-layer-2); vertical-align:middle; }
.dx-avatar-gaze { border-radius:50%; object-fit:cover; background:transparent; box-shadow:none; }
.dx-avatar-fallback { display:inline-flex; align-items:center; justify-content:center; font-weight:700; letter-spacing:-.03em; color:var(--dsw-alias-label-primary); background:linear-gradient(135deg,var(--dsw-alias-bg-layer-2),var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2))); }
.dx-overlay { position:fixed; inset:0; z-index:1000; display:flex; align-items:center; justify-content:center; padding:24px; background:var(--dsw-alias-bg-mask-2,rgba(0,0,0,.5)); }
.dx-overlay,.dx-overlay * { box-sizing:border-box; }
.dx-modal { width:min(680px,100%); max-height:min(86vh,820px); display:flex; flex-direction:column; border:1px solid var(--dsw-alias-border-l2); border-radius:20px; background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-layer-1)); color:var(--dsw-alias-label-primary); box-shadow:0 24px 80px var(--dsw-alias-bg-mask-drop,rgba(0,0,0,.25)); overflow:hidden; }
.dx-modal-head { display:flex; align-items:center; justify-content:space-between; gap:16px; padding:20px 24px 16px; border-bottom:1px solid var(--dsw-alias-border-l1); }
.dx-modal-head h2 { margin:0; font-size:19px; letter-spacing:-.015em; font-weight:620; }
.dx-modal-body { padding:20px 24px 8px; overflow-y:auto; display:flex; flex-direction:column; gap:15px; }
.dx-confirm { width:min(480px,100%); }
.dx-confirm-text { margin:0; font-size:13.5px; line-height:1.62; color:var(--dsw-alias-label-secondary); }
.dx-confirm .dx-modal-body { padding-bottom:20px; }
.dx-modal-foot { display:flex; justify-content:flex-end; gap:8px; padding:16px 24px 20px; border-top:1px solid var(--dsw-alias-border-l1); }
.dx-field { display:flex; flex-direction:column; gap:6px; min-width:0; }
.dx-handle-input { position:relative; display:flex; align-items:center; }
.dx-handle-input > span { position:absolute; left:12px; color:var(--dsw-alias-label-tertiary); font-size:13px; pointer-events:none; }
.dx-handle-input .dx-input { padding-left:25px; }
.dx-memory { display:flex; flex-direction:column; gap:9px; padding:14px; border:1px solid var(--dsw-alias-border-l1); border-radius:14px; background:var(--dsw-alias-bg-layer-1); }
.dx-memory-head { display:flex; align-items:center; justify-content:space-between; gap:10px; }
.dx-memory-empty { margin:0; color:var(--dsw-alias-label-tertiary); font-size:12px; line-height:1.5; }
.dx-memory-list { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:6px; max-height:200px; overflow-y:auto; }
.dx-memory-note { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; padding:8px 9px 8px 11px; border-radius:9px; background:var(--dsw-alias-bg-layer-2); font-size:12px; line-height:1.5; }
.dx-memory-note > span:first-child { min-width:0; overflow-wrap:anywhere; }
.dx-memory-note-actions { display:flex; align-items:center; gap:2px; flex:none; flex-wrap:wrap; justify-content:flex-end; }
.dx-memory-add { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
.dx-memory-add .dx-input { flex:1; min-width:190px; padding:7px 10px; font-size:12px; }
.dx-memory .dx-notice { margin:0; padding:8px 10px; font-size:12px; }
.dx-routines { display:flex; flex-direction:column; gap:9px; padding:14px; border:1px solid var(--dsw-alias-border-l1); border-radius:14px; background:var(--dsw-alias-bg-layer-1); }
.dx-routine-list { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:7px; }
.dx-routine { display:flex; flex-wrap:wrap; align-items:flex-start; justify-content:space-between; gap:8px 12px; padding:10px 11px; border-radius:10px; background:var(--dsw-alias-bg-layer-2); }
.dx-routine-info { display:flex; flex-direction:column; gap:3px; min-width:200px; flex:1; }
.dx-routine-title-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.dx-routine-title-row strong { font-size:12.5px; font-weight:650; overflow-wrap:anywhere; }
.dx-routine-status { display:inline-flex; align-items:center; min-height:18px; padding:0 6px; border-radius:999px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-secondary); font-size:10px; font-weight:600; text-transform:uppercase; letter-spacing:.03em; }
.dx-routine-status.active { color:var(--dsw-alias-state-success-primary); }
.dx-routine-status.paused { color:var(--dsw-alias-state-warn-label,var(--dsw-alias-state-warn-primary)); }
.dx-routine-when { color:var(--dsw-alias-label-secondary); font-size:11.5px; line-height:1.45; overflow-wrap:anywhere; }
.dx-routine-prompt { color:var(--dsw-alias-label-tertiary); font-size:11.5px; line-height:1.45; overflow-wrap:anywhere; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
.dx-routine-actions { display:flex; flex-wrap:wrap; gap:2px; }
.dx-inline-confirm { flex-basis:100%; display:flex; flex-wrap:wrap; align-items:center; gap:6px; padding-top:6px; border-top:1px solid var(--dsw-alias-border-l1); color:var(--dsw-alias-label-secondary); font-size:11.5px; }
.dx-inline-confirm > span { margin-right:auto; }
.dx-routine-form { display:flex; flex-direction:column; gap:9px; padding-top:4px; border-top:1px solid var(--dsw-alias-border-l1); }
.dx-routine-form-title { font-size:12px; font-weight:620; color:var(--dsw-alias-label-secondary); }
.dx-routine-form .dx-input,.dx-routine-form .dx-select { padding:7px 10px; font-size:12px; }
.dx-routine-prompt-input { min-height:66px; font-size:12px; }
.dx-routine-fields { display:grid; grid-template-columns:1fr 120px 1fr; gap:8px; }
.dx-weekdays { display:flex; flex-wrap:wrap; gap:4px; margin:0; padding:0; border:0; }
.dx-weekdays legend { margin-bottom:5px; font-size:11.5px; font-weight:600; color:var(--dsw-alias-label-secondary); }
.dx-weekday { display:inline-flex; align-items:center; gap:4px; padding:4px 7px; border:1px solid var(--dsw-alias-border-l1); border-radius:7px; color:var(--dsw-alias-label-secondary); font-size:11px; cursor:pointer; }
.dx-weekday.checked { border-color:var(--dsw-alias-border-l2); background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); }
.dx-weekday input { margin:0; accent-color:var(--dsw-alias-brand-primary); }
.dx-routine-message { margin:0; color:var(--dsw-alias-state-success-primary); font-size:11.5px; }
.dx-routines .dx-notice { margin:0; padding:8px 10px; font-size:12px; }
.dx-field > label,.dx-field-label { font-size:12px; font-weight:620; color:var(--dsw-alias-label-secondary); }
.dx-input,.dx-textarea,.dx-select { width:100%; border:1px solid var(--dsw-alias-border-l2); border-radius:10px; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); font:inherit; font-size:13px; line-height:1.5; padding:9px 11px; }
.dx-textarea { resize:vertical; min-height:90px; }
.dx-textarea.instructions { min-height:170px; }
.dx-input::placeholder,.dx-textarea::placeholder { color:var(--dsw-alias-label-tertiary); }
.dx-hint { margin:0; color:var(--dsw-alias-label-tertiary); font-size:11.5px; line-height:1.5; }
.dx-warning { margin:0; color:var(--dsw-alias-state-warn-label,var(--dsw-alias-state-warn-primary)); font-size:12px; line-height:1.5; }
.dx-row { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
.dx-ai-card { display:flex; flex-direction:column; gap:10px; padding:14px; border:1px solid var(--dsw-alias-border-l1); border-radius:14px; background:var(--dsw-alias-bg-layer-2); }
.dx-ai-head { display:flex; align-items:flex-start; gap:10px; }
.dx-ai-icon { display:inline-flex; align-items:center; justify-content:center; flex:none; width:25px; height:25px; border-radius:50%; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-brand-primary); font-size:14px; line-height:1; }
.dx-ai-copy { min-width:0; }
.dx-ai-title { margin:1px 0 3px; font-size:13.5px; font-weight:650; line-height:1.3; }
.dx-ai-copy .dx-hint { margin:0; }
.dx-ai-brief { min-height:70px; resize:vertical; font-size:12.5px; line-height:1.5; }
.dx-ai-actions { display:flex; flex-wrap:wrap; align-items:center; gap:9px; }
.dx-ai-actions .dx-hint { flex:1; min-width:170px; margin:0; font-size:11px; line-height:1.4; }
.dx-ai-ready { margin:0; color:var(--dsw-alias-state-success-primary); font-size:12px; line-height:1.45; overflow-wrap:anywhere; }
.dx-ai-manual { margin:0; font-size:11.5px; }
.dx-avatar-editor { display:flex; gap:16px; align-items:flex-start; padding:14px; border:1px solid var(--dsw-alias-border-l1); border-radius:14px; background:var(--dsw-alias-bg-layer-1); }
.dx-avatar-editor-main { flex:1; min-width:0; display:flex; flex-direction:column; gap:9px; }
.dx-avatar-actions { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
.dx-file { position:relative; overflow:hidden; display:inline-flex; align-items:center; justify-content:center; }
.dx-file input { position:absolute; inset:0; opacity:0; cursor:pointer; width:100%; height:100%; }
.dx-checks { display:flex; flex-direction:column; gap:6px; max-height:220px; overflow-y:auto; padding:5px; border:1px solid var(--dsw-alias-border-l1); border-radius:12px; background:var(--dsw-alias-bg-layer-1); }
.dx-check { display:flex; align-items:center; gap:10px; padding:8px 9px; border-radius:9px; }
.dx-check:hover { background:var(--dsw-alias-interactive-bg-hover); }
.dx-check input { accent-color:var(--dsw-alias-brand-primary); width:15px; height:15px; flex:none; }
.dx-check-select { display:flex; align-items:center; gap:10px; flex:1; min-width:0; cursor:pointer; }
.dx-check-leader { background:color-mix(in srgb,var(--dsw-alias-brand-primary) 7%,transparent); }
.dx-leader-choice { display:inline-flex; align-items:center; gap:4px; flex:none; padding:3px 6px; border:1px solid transparent; border-radius:999px; cursor:pointer; color:var(--dsw-alias-label-secondary); font-size:11px; line-height:1; white-space:nowrap; }
.dx-leader-choice svg { color:var(--dsw-alias-brand-primary); }
.dx-check-leader .dx-leader-choice { border-color:var(--dsw-alias-border-l1); color:var(--dsw-alias-label-primary); }
.dx-leader-hint { margin-top:2px; }
.dx-check-copy { min-width:0; display:flex; flex-direction:column; }
.dx-check-name { font-size:13px; font-weight:560; }
.dx-check-role { font-size:11.5px; color:var(--dsw-alias-label-secondary); }
.dx-dock { box-sizing:border-box; flex:none; width:calc(100% - var(--dsh-composer-side-clearance,16px) - var(--dsh-composer-side-clearance,16px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px)); max-width:calc(var(--dsh-composer-card-max-width,720px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px)); margin:0 auto 4px; padding:0; background:transparent; color:var(--dsw-alias-label-primary); font-family:inherit; }
.dx-dock-inner { display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding:0 2px; border:0; border-radius:0; background:transparent; box-shadow:none; }
.dx-dock-label { display:flex; align-items:center; gap:5px; min-width:0; color:var(--dsw-alias-label-secondary); }
.dx-dock-label > svg { flex:none; opacity:.75; }
.dx-dock-name { font-size:12px; line-height:20px; font-weight:600; color:var(--dsw-alias-label-primary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:190px; }
.dx-dock-command { font:500 10.5px ui-monospace,SFMono-Regular,Consolas,monospace; color:var(--dsw-alias-label-tertiary); white-space:nowrap; }
.dx-dock-leader { display:inline-flex; align-items:center; gap:4px; height:20px; padding:0 6px; border-radius:999px; color:var(--dsw-alias-label-secondary); font-size:10.5px; font-weight:600; line-height:1; white-space:nowrap; }
.dx-dock-leader svg { flex:none; color:var(--dsw-alias-brand-primary); }
.dx-lead-tag { box-sizing:border-box; display:inline-flex; align-items:center; gap:5px; height:22px; padding:0 8px 0 5px; border:1px solid var(--dsw-alias-border-l1); border-radius:999px; background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,transparent); color:var(--dsw-alias-label-secondary); font:inherit; font-size:11px; line-height:1; white-space:nowrap; user-select:none; }
.dx-lead-tag svg { flex:none; color:var(--dsw-alias-brand-primary); }
.dx-dock-people { display:flex; align-items:center; gap:5px; min-width:0; }
.dx-dock-avatars { display:flex; align-items:center; padding-left:1px; }
.dx-dock-avatar-wrap { position:relative; display:inline-flex; margin-left:-5px; }
.dx-dock-avatar-wrap:first-child { margin-left:0; }
.dx-dock-avatar-wrap .dx-avatar { box-shadow:none; background:transparent; }
.dx-dock-dot { position:absolute; right:-1px; bottom:-1px; width:6px; height:6px; border-radius:50%; background:var(--dsw-alias-state-success-primary); box-shadow:0 0 0 1.5px var(--dsw-alias-bg-base); }
.dx-dock-meta { font-size:11px; line-height:1.35; color:var(--dsw-alias-label-tertiary); white-space:nowrap; }
.dx-dock-direct-id { display:flex; align-items:center; gap:7px; min-width:0; }
.dx-dock-direct-copy { display:flex; align-items:baseline; gap:6px; flex-wrap:wrap; min-width:0; }
.dx-dock-actions { display:flex; align-items:center; gap:1px; margin-left:auto; flex-wrap:wrap; }
.dx-dock-btn { height:24px; border:0; border-radius:6px; background:transparent; color:var(--dsw-alias-label-tertiary); font:inherit; font-size:11.5px; font-weight:500; padding:0 6px; cursor:pointer; }
.dx-dock-btn:hover { background:var(--dsw-alias-interactive-bg-hover); color:var(--dsw-alias-label-primary); }
.dx-dock-btn:disabled { opacity:.55; cursor:default; }
.dx-dock-btn.primary { color:var(--dsw-alias-label-primary); }
.dx-dock-warning { flex-basis:100%; width:100%; display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding:1px 2px 0; color:var(--dsw-alias-state-warn-label,var(--dsw-alias-state-warn-primary)); font-size:11px; }
.dx-dock-error { flex-basis:100%; width:100%; padding:0 2px; color:var(--dsw-alias-state-error-primary); font-size:11px; }
.dx-msg { display:flex; flex-direction:column; align-items:stretch; gap:5px; width:100%; max-width:100%; margin:14px 0 16px; color:var(--dsw-alias-label-primary); font-family:inherit; }
.dx-msg-main { min-width:0; width:100%; max-width:100%; }
.dx-msg-head { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin:0; min-width:0; }
.dx-msg-who { display:flex; align-items:baseline; gap:7px; flex-wrap:wrap; min-width:0; }
.dx-msg-name { font-size:13.5px; line-height:1.3; font-weight:650; }
.dx-msg-role { font-size:12px; line-height:1.35; color:var(--dsw-alias-label-secondary); }
.dx-msg-time { margin-left:auto; color:var(--dsw-alias-label-tertiary); font-size:11px; line-height:1.35; font-variant-numeric:tabular-nums; }
.dx-msg-bubble { display:block; width:100%; max-width:100%; padding:0; border:0; border-radius:0; background:transparent; font-size:14px; line-height:1.65; overflow-wrap:anywhere; }
.dx-msg-actions { display:flex; align-items:center; gap:2px; flex-wrap:wrap; margin-top:5px; }
.dx-msg-btn { border:0; border-radius:6px; background:transparent; color:var(--dsw-alias-label-tertiary); padding:4px 7px; font:inherit; font-size:11.5px; line-height:1.4; cursor:pointer; }
.dx-msg-btn:hover { background:var(--dsw-alias-interactive-bg-hover); color:var(--dsw-alias-label-primary); }
.dx-msg-status { display:inline-flex; align-items:center; gap:7px; padding:6px 11px; border-radius:999px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-secondary); font-size:11.5px; line-height:1.4; }
.dx-msg-status::before { content:""; width:6px; height:6px; border-radius:50%; background:var(--dsw-alias-state-idle-primary); }
.dx-msg-status.running::before { background:var(--dsw-alias-state-success-primary); }
.dx-md p { margin:0 0 8px; white-space:pre-wrap; }
.dx-md p:last-child { margin-bottom:0; }
.dx-md h2,.dx-md h3,.dx-md h4,.dx-md h5 { margin:2px 0 8px; font-weight:650; line-height:1.3; }
.dx-md h2 { font-size:17px; } .dx-md h3 { font-size:15px; } .dx-md h4,.dx-md h5 { font-size:13.5px; }
.dx-md ul,.dx-md ol { margin:4px 0 8px; padding-left:21px; }
.dx-md li { margin:2px 0; }
.dx-md code { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:.9em; padding:1px 4px; border-radius:4px; background:var(--dsw-alias-markdown-inline-code,var(--dsw-alias-bg-layer-2)); }
.dx-md pre { margin:7px 0; padding:10px 12px; border-radius:9px; background:var(--dsw-alias-markdown-code-block,var(--dsw-alias-bg-base)); overflow-x:auto; }
.dx-md pre code { padding:0; background:transparent; font-size:12px; white-space:pre; }
.dx-code { margin:8px 0; border:1px solid var(--dsw-alias-border-l1); border-radius:10px; overflow:hidden; background:var(--dsw-alias-markdown-code-block,var(--dsw-alias-bg-base)); }
.dx-code-head { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:4px 6px 4px 10px; border-bottom:1px solid var(--dsw-alias-border-l1); }
.dx-code-lang { color:var(--dsw-alias-label-tertiary); font:500 10.5px ui-monospace,SFMono-Regular,Consolas,monospace; }
.dx-code-copy { border:0; border-radius:5px; background:transparent; color:var(--dsw-alias-label-secondary); padding:3px 6px; font:inherit; font-size:10.5px; cursor:pointer; }
.dx-code-copy:hover { color:var(--dsw-alias-label-primary); background:var(--dsw-alias-interactive-bg-hover); }
.dx-code pre { margin:0; border-radius:0; }
.dx-table-wrap { margin:7px 0; overflow-x:auto; }
.dx-md table { width:100%; border-collapse:collapse; font-size:12.5px; line-height:1.45; }
.dx-md th,.dx-md td { padding:6px 9px; border:1px solid var(--dsw-alias-border-l1); text-align:left; vertical-align:top; }
.dx-md th { background:var(--dsw-alias-bg-layer-2); font-weight:620; }
.dx-task { display:inline-flex; align-items:flex-start; gap:6px; }
.dx-task-box { color:var(--dsw-alias-label-secondary); }
.dx-md blockquote { margin:6px 0; padding:2px 0 2px 10px; border-left:2px solid var(--dsw-alias-border-l2); color:var(--dsw-alias-label-secondary); white-space:pre-wrap; }
.dx-md a { color:var(--dsw-alias-link,var(--dsw-alias-brand-primary)); text-decoration:underline; text-underline-offset:2px; }
.dx-md hr { border:0; border-top:1px solid var(--dsw-alias-border-l1); margin:10px 0; }
@media (max-width:760px) {
  .dx-shell { padding:28px 18px 72px; }
  .dx-head { align-items:flex-start; flex-direction:column; gap:18px; }
  .dx-title { font-size:31px; }
  .dx-card-grid { grid-template-columns:1fr; }
  .dx-skeleton-grid { grid-template-columns:1fr; }
  .dx-roster-tools { width:100%; }
  .dx-search { flex:1; min-width:160px; }
  .dx-card { padding:16px; gap:12px; }
  .dx-card-actions .dx-btn.ghost { padding-left:8px; padding-right:8px; }
  .dx-team { grid-template-columns:1fr; padding:18px 16px 16px 21px; }
  .dx-team-side { flex-direction:row; align-items:center; justify-content:space-between; }
  .dx-row { grid-template-columns:1fr; }
  .dx-overlay { padding:10px; align-items:flex-end; }
  .dx-modal { max-height:92vh; border-radius:18px; }
  .dx-modal-body { padding:16px 18px 6px; }
  .dx-modal-head,.dx-modal-foot { padding-left:18px; padding-right:18px; }
  .dx-routine-fields { grid-template-columns:1fr; }
  .dx-dock-inner { gap:4px 7px; }
  .dx-dock-actions { margin-left:auto; }
  .dx-msg { gap:4px; }
  .dx-msg-bubble { padding:0; }
}
@media (max-width:460px) {
  .dx-card { flex-wrap:wrap; }
  .dx-card-actions { flex-direction:row; width:100%; justify-content:flex-start; padding-left:70px; flex-wrap:wrap; }
  .dx-team-side { align-items:flex-start; flex-direction:column; }
  .dx-toast-wrap { left:12px; right:12px; top:12px; align-items:stretch; }
  .dx-toast { max-width:none; }
}
@media (prefers-reduced-motion:reduce) {
  .dx-card,.dx-skeleton-card { transition:none; animation:none; }
}
`

    function ExpertsIcon({ size = 20 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true, style: { display: 'block' } },
        h('circle', { cx: 8.5, cy: 8, r: 3, stroke: 'currentColor', strokeWidth: 1.5 }),
        h('path', { d: 'M3 19c.4-3.1 2.3-4.7 5.5-4.7S13.6 15.9 14 19', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }),
        h('circle', { cx: 16.3, cy: 10.3, r: 2.4, stroke: 'currentColor', strokeWidth: 1.5 }),
        h('path', { d: 'M15.3 15.2c2.9-.4 5.1 1 5.7 3.8', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }),
      )
    }

    function LeaderIcon({ size = 14 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true, style: { display: 'block' } },
        h('path', { d: 'M4 17h16M5 17l-1-9 5 4 3-6 3 6 5-4-1 9', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      )
    }

    const EXPERT_COMMAND_ICON = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.5" stroke-linecap="round"><circle cx="8.5" cy="8" r="3"/><path d="M3 19c.4-3.1 2.3-4.7 5.5-4.7S13.6 15.9 14 19"/><circle cx="16.3" cy="10.3" r="2.4"/><path d="M15.3 15.2c2.9-.4 5.1 1 5.7 3.8"/></svg>')
    const EXPERT_COMMAND_ICON_CSS = `button.dx-command-experts-icon::before { content:""; display:block; flex:none; width:14px; height:14px; background-color:var(--dsw-alias-menu-icon); -webkit-mask:url("${EXPERT_COMMAND_ICON}") center/contain no-repeat; mask:url("${EXPERT_COMMAND_ICON}") center/contain no-repeat; }`

    function isExpertCommandButton(button) {
      return Boolean(button && typeof button.id === 'string' && button.id.startsWith('dsh-slash-option-command-') && typeof button.textContent === 'string' && button.textContent.trim().startsWith('experts'))
    }

    function installExpertCommandIcon() {
      if (typeof document === 'undefined' || typeof MutationObserver === 'undefined' || typeof document.createElement !== 'function') return () => {}
      const root = document.body ?? document.documentElement
      if (!root) return () => {}
      const style = document.createElement('style')
      style.setAttribute('data-dsh-experts-command-icon', '')
      style.textContent = EXPERT_COMMAND_ICON_CSS
      ;(document.head ?? root).appendChild(style)
      const decorate = () => {
        for (const button of document.querySelectorAll('button[id^="dsh-slash-option-command-"]')) {
          if (isExpertCommandButton(button) && !button.classList.contains('dx-command-experts-icon')) button.classList.add('dx-command-experts-icon')
        }
      }
      const observer = new MutationObserver(decorate)
      observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'id'] })
      decorate()
      return () => {
        observer.disconnect()
        style.remove?.()
      }
    }

    function useCatalogState() {
      const [catalog, setCatalog] = useState(null)
      const [models, setModels] = useState({ groups: [], failures: [] })
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState('')
      const reload = useCallback(async () => {
        try {
          const [catalogPayload, modelsPayload] = await Promise.all([api('catalog'), api('models')])
          setCatalog({ experts: catalogPayload.experts, teams: catalogPayload.teams })
          setModels({ groups: modelsPayload.groups, failures: modelsPayload.failures })
          setError('')
        } catch (err) {
          setError(err?.message || translateNow('page.loadError'))
        } finally {
          setLoading(false)
        }
      }, [])
      useEffect(() => { reload() }, [reload])
      return { catalog, models, loading, error, reload, setCatalog }
    }

    function MemoryPanel({ expert }) {
      const t = useT()
      const [notes, setNotes] = useState(expert?.memory ?? [])
      const [draft, setDraft] = useState('')
      const [editingId, setEditingId] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      useEffect(() => { setNotes(expert?.memory ?? []) }, [expert?.id])
      async function run(task) {
        if (busy) return
        setBusy(true)
        setError('')
        try { await task() } catch (err) { setError(err?.message || t('editor.memoryFailed')) } finally { setBusy(false) }
      }
      async function saveNote(event) {
        event?.preventDefault?.()
        const text = draft.trim()
        if (!text) return
        await run(async () => {
          const response = editingId
            ? await api(`experts/${encodeURIComponent(expert.id)}/memory/${encodeURIComponent(editingId)}`, { method: 'PATCH', body: { text } })
            : await api(`experts/${encodeURIComponent(expert.id)}/memory`, { method: 'POST', body: { text } })
          setNotes(response.expert.memory ?? [])
          setDraft('')
          setEditingId('')
        })
      }
      async function forget(noteId) {
        await run(async () => {
          const response = await api(`experts/${encodeURIComponent(expert.id)}/memory/${encodeURIComponent(noteId)}`, { method: 'DELETE' })
          setNotes(response.expert.memory ?? [])
          if (editingId === noteId) { setEditingId(''); setDraft('') }
        })
      }
      return h('section', { className: 'dx-memory', 'aria-label': t('editor.memory') },
        h('div', { className: 'dx-memory-head' },
          h('span', { className: 'dx-field-label' }, t('editor.memory')),
          h('span', { className: 'dx-count' }, notes.length),
        ),
        h('p', { className: 'dx-hint' }, t('editor.memoryHint')),
        notes.length === 0 ? h('p', { className: 'dx-memory-empty' }, t('editor.memoryEmpty')) : h('ul', { className: 'dx-memory-list' },
          notes.map(note => h('li', { key: note.id, className: 'dx-memory-note' },
            h('span', null, note.text),
            h('span', { className: 'dx-memory-note-actions' },
              h('button', { type: 'button', className: 'dx-btn small ghost', disabled: busy, onClick: () => { setEditingId(note.id); setDraft(note.text) } }, t('editor.memoryEdit')),
              h('button', { type: 'button', className: 'dx-btn small ghost danger', disabled: busy, onClick: () => forget(note.id) }, t('editor.memoryDelete')),
            ),
          )),
        ),
        h('div', { className: 'dx-memory-add' },
          h('input', { className: 'dx-input', value: draft, onChange: event => setDraft(event.target.value), onKeyDown: event => { if (event.key === 'Enter') { event.preventDefault(); saveNote(event) } }, placeholder: t('editor.memoryPlaceholder'), maxLength: 500, disabled: busy, 'aria-label': t('editor.memoryPlaceholder') }),
          h('button', { type: 'button', onClick: saveNote, className: 'dx-btn small primary', disabled: busy || !draft.trim() }, editingId ? t('editor.memorySave') : t('editor.memoryAdd')),
          editingId ? h('button', { type: 'button', className: 'dx-btn small ghost', disabled: busy, onClick: () => { setEditingId(''); setDraft('') } }, t('page.cancel')) : null,
        ),
        error ? h('p', { className: 'dx-notice error', role: 'alert' }, error) : null,
      )
    }

    function RoutinePanel({ expert }) {
      const t = useT()
      const defaultZone = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch { return 'UTC' } })()
      const emptyForm = () => ({ title: '', prompt: '', frequency: 'daily', time: '09:00', timeZone: defaultZone, weekdays: [1, 2, 3, 4, 5] })
      const [routines, setRoutines] = useState([])
      const [available, setAvailable] = useState(true)
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState('')
      const [message, setMessage] = useState('')
      const [busy, setBusy] = useState('')
      const [editingId, setEditingId] = useState('')
      const [confirming, setConfirming] = useState('')
      const [form, setForm] = useState(emptyForm)
      useEffect(() => {
        let alive = true
        setLoading(true)
        api(`experts/${encodeURIComponent(expert.id)}/routines`).then(payload => {
          if (!alive) return
          setRoutines(payload.routines ?? [])
          setAvailable(payload.available !== false)
          setLoading(false)
        }).catch(err => { if (alive) { setError(err?.message || t('editor.routineFailed')); setLoading(false) } })
        return () => { alive = false }
      }, [expert.id])
      function setField(key, value) { setForm(previous => ({ ...previous, [key]: value })) }
      function resetForm() { setForm(emptyForm()); setEditingId('') }
      function replaceRoutine(routine) { setRoutines(previous => previous.some(item => item.id === routine.id) ? previous.map(item => item.id === routine.id ? routine : item) : [...previous, routine]) }
      async function run(task, key) {
        if (busy) return
        setBusy(key); setError(''); setMessage('')
        try { await task() } catch (err) { setError(err?.message || t('editor.routineFailed')) } finally { setBusy('') }
      }
      async function saveRoutine(event) {
        event?.preventDefault?.()
        await run(async () => {
          const payload = { title: form.title, prompt: form.prompt, frequency: form.frequency, time: form.time, timeZone: form.timeZone }
          if (form.frequency === 'weekly') payload.weekdays = form.weekdays
          if (editingId) {
            const existing = routines.find(item => item.id === editingId)
            if (existing?.updatedAt) payload.updatedAt = existing.updatedAt
          }
          const response = await api(editingId ? `experts/${encodeURIComponent(expert.id)}/routines/${encodeURIComponent(editingId)}` : `experts/${encodeURIComponent(expert.id)}/routines`, { method: editingId ? 'PATCH' : 'POST', body: payload })
          replaceRoutine(response.routine)
          setMessage(t('editor.routineSaved'))
          resetForm()
        }, 'save')
      }
      async function toggle(routine) {
        await run(async () => {
          const response = await api(`experts/${encodeURIComponent(expert.id)}/routines/${encodeURIComponent(routine.id)}`, { method: 'PATCH', body: { active: routine.status !== 'active', ...(routine.updatedAt ? { updatedAt: routine.updatedAt } : {}) } })
          replaceRoutine(response.routine)
        }, `toggle:${routine.id}`)
      }
      async function runNow(routine) {
        await run(async () => {
          const response = await api(`experts/${encodeURIComponent(expert.id)}/routines/${encodeURIComponent(routine.id)}/run`, { method: 'POST' })
          replaceRoutine(response.routine)
          setMessage(t('editor.routineStarted'))
        }, `run:${routine.id}`)
      }
      async function remove(routine) {
        await run(async () => {
          await api(`experts/${encodeURIComponent(expert.id)}/routines/${encodeURIComponent(routine.id)}`, { method: 'DELETE' })
          setRoutines(previous => previous.filter(item => item.id !== routine.id))
          if (editingId === routine.id) resetForm()
          setConfirming('')
          setMessage(t('editor.routineDeleted'))
        }, `delete:${routine.id}`)
      }
      function edit(routine) {
        setEditingId(routine.id)
        setConfirming('')
        setMessage('')
        setForm({ title: routine.title, prompt: routine.prompt, frequency: routine.kind === 'weekly' ? 'weekly' : 'daily', time: routine.time || '09:00', timeZone: routine.timeZone || defaultZone, weekdays: routine.weekdays?.length ? [...routine.weekdays] : [1, 2, 3, 4, 5] })
      }
      function toggleDay(day) {
        setForm(previous => ({ ...previous, weekdays: previous.weekdays.includes(day) ? previous.weekdays.filter(item => item !== day) : [...previous.weekdays, day].sort((a, b) => a - b) }))
      }
      const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
      const scheduleText = routine => routine.kind === 'daily'
        ? `${t('editor.routineEveryDay')} · ${routine.time} · ${routine.timeZone}`
        : routine.kind === 'weekly'
          ? `${t('editor.routineEveryWeek')} · ${(routine.weekdays ?? []).map(day => dayNames[day - 1]).join(', ')} · ${routine.time} · ${routine.timeZone}`
          : routine.kind || 'schedule'
      return h('section', { className: 'dx-routines', 'aria-label': t('editor.routines') },
        h('div', { className: 'dx-memory-head' }, h('span', { className: 'dx-field-label' }, t('editor.routines')), h('span', { className: 'dx-count' }, routines.length)),
        h('p', { className: 'dx-hint' }, t('editor.routinesHint')),
        !available ? h('p', { className: 'dx-notice warn' }, t('editor.routinesUnavailable')) : loading
          ? h('p', { className: 'dx-hint' }, t('page.loading'))
          : h(React.Fragment, null,
              routines.length === 0 ? h('p', { className: 'dx-memory-empty' }, t('editor.routineEmpty')) : h('ul', { className: 'dx-routine-list' }, routines.map(routine => h('li', { key: routine.id, className: 'dx-routine' },
                h('div', { className: 'dx-routine-info' },
                  h('div', { className: 'dx-routine-title-row' }, h('strong', null, routine.title), h('span', { className: `dx-routine-status ${routine.status}` }, t(`editor.routine${routine.status === 'active' ? 'Active' : routine.status === 'paused' ? 'Paused' : 'Ended'}`))),
                  h('span', { className: 'dx-routine-when' }, scheduleText(routine)),
                  routine.status === 'active' && routine.scheduledAt ? h('span', { className: 'dx-routine-when' }, `${t('editor.routineNext')}: ${new Date(routine.scheduledAt).toLocaleString()}`) : null,
                  h('span', { className: 'dx-routine-prompt' }, routine.prompt),
                ),
                h('div', { className: 'dx-routine-actions' },
                  h('button', { type: 'button', className: 'dx-btn small ghost', disabled: Boolean(busy), onClick: () => edit(routine) }, t('editor.routineEdit')),
                  routine.status !== 'ended' ? h('button', { type: 'button', className: 'dx-btn small ghost', disabled: Boolean(busy), onClick: () => toggle(routine) }, routine.status === 'active' ? t('editor.routinePause') : t('editor.routineResume')) : null,
                  h('button', { type: 'button', className: 'dx-btn small ghost', disabled: Boolean(busy) || routine.executionActive, onClick: () => runNow(routine) }, busy === `run:${routine.id}` ? t('editor.routineWorking') : t('editor.routineRun')),
                  h('button', { type: 'button', className: 'dx-btn small ghost danger', disabled: Boolean(busy), onClick: () => setConfirming(routine.id) }, t('editor.routineDelete')),
                ),
                confirming === routine.id ? h('div', { className: 'dx-inline-confirm', role: 'group', 'aria-label': t('editor.routineDeleteConfirm') },
                  h('span', null, t('editor.routineDeleteConfirm')),
                  h('button', { type: 'button', className: 'dx-btn small ghost', disabled: Boolean(busy), onClick: () => setConfirming('') }, t('page.cancel')),
                  h('button', { type: 'button', className: 'dx-btn small danger-solid', disabled: Boolean(busy), onClick: () => remove(routine) }, busy === `delete:${routine.id}` ? t('editor.routineWorking') : t('editor.routineDelete')),
                ) : null,
              ))),
              h('div', { className: 'dx-routine-form' },
                h('div', { className: 'dx-routine-form-title' }, editingId ? t('editor.routineEditTitle') : t('editor.routineNew')),
                h('div', { className: 'dx-field' }, h('label', { htmlFor: 'dx-routine-title' }, t('editor.routineTitle')), h('input', { id: 'dx-routine-title', className: 'dx-input', value: form.title, onChange: event => setField('title', event.target.value), onKeyDown: event => { if (event.key === 'Enter') { event.preventDefault(); saveRoutine(event) } }, placeholder: t('editor.routineTitlePlaceholder'), maxLength: 120, required: true, disabled: Boolean(busy) })),
                h('div', { className: 'dx-field' }, h('label', { htmlFor: 'dx-routine-prompt' }, t('editor.routinePrompt')), h('textarea', { id: 'dx-routine-prompt', className: 'dx-textarea dx-routine-prompt-input', value: form.prompt, onChange: event => setField('prompt', event.target.value), placeholder: t('editor.routinePromptPlaceholder'), required: true, disabled: Boolean(busy) })),
                h('div', { className: 'dx-routine-fields' },
                  h('div', { className: 'dx-field' }, h('label', { htmlFor: 'dx-routine-frequency' }, t('editor.routineFrequency')), h('select', { id: 'dx-routine-frequency', className: 'dx-select', value: form.frequency, onChange: event => setField('frequency', event.target.value), disabled: Boolean(busy) }, h('option', { value: 'daily' }, t('editor.routineDaily')), h('option', { value: 'weekly' }, t('editor.routineWeekly')))),
                  h('div', { className: 'dx-field' }, h('label', { htmlFor: 'dx-routine-time' }, t('editor.routineTime')), h('input', { id: 'dx-routine-time', type: 'time', className: 'dx-input', value: form.time, onChange: event => setField('time', event.target.value), required: true, disabled: Boolean(busy) })),
                  h('div', { className: 'dx-field' }, h('label', { htmlFor: 'dx-routine-zone' }, t('editor.routineTimeZone')), h('input', { id: 'dx-routine-zone', className: 'dx-input', value: form.timeZone, onChange: event => setField('timeZone', event.target.value), placeholder: 'Europe/Rome', required: true, disabled: Boolean(busy) })),
                ),
                form.frequency === 'weekly' ? h('fieldset', { className: 'dx-weekdays' }, h('legend', null, t('editor.routineWeekdays')), dayNames.map((name, index) => h('label', { key: name, className: `dx-weekday${form.weekdays.includes(index + 1) ? ' checked' : ''}` }, h('input', { type: 'checkbox', checked: form.weekdays.includes(index + 1), onChange: () => toggleDay(index + 1), disabled: Boolean(busy) }), h('span', null, name)))) : null,
                h('div', { className: 'dx-actions' },
                  h('button', { type: 'button', className: 'dx-btn small primary', disabled: Boolean(busy), onClick: saveRoutine }, busy === 'save' ? t('editor.routineWorking') : editingId ? t('editor.routineSave') : t('editor.routineAdd')),
                  editingId ? h('button', { type: 'button', className: 'dx-btn small ghost', disabled: Boolean(busy), onClick: resetForm }, t('page.cancel')) : null,
                ),
              ),
            ),
        message ? h('p', { className: 'dx-routine-message', role: 'status' }, message) : null,
        error ? h('p', { className: 'dx-notice error', role: 'alert' }, error) : null,
      )
    }

    function ExpertEditor({ item, models, onClose, onSaved, Portal }) {
      const t = useT()
      const editing = Boolean(item?.id)
      const [name, setName] = useState(item?.name ?? '')
      const [handle, setHandle] = useState(item?.handle ?? '')
      const [role, setRole] = useState(item?.role ?? '')
      const [instructions, setInstructions] = useState(item?.instructions ?? '')
      const [model, setModel] = useState(modelValue(item?.model ?? null))
      const [gazeVariant, setGazeVariant] = useState(() => Number.isInteger(item?.gazeVariant) ? item.gazeVariant : Math.floor(Math.random() * GAZE_PACK_SIZE))
      const [avatarChange, setAvatarChange] = useState(null)
      const [svgOpen, setSvgOpen] = useState(false)
      const [svgText, setSvgText] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [savedId, setSavedId] = useState(item?.id ?? '')
      const [brief, setBrief] = useState('')
      const [generating, setGenerating] = useState(false)
      const [generationNote, setGenerationNote] = useState('')
      const [generationError, setGenerationError] = useState('')
      const previousFocusRef = useRef(null)
      const busyRef = useRef(false)
      busyRef.current = busy || generating
      const firstRef = useRef(null)
      const dialogRef = useRef(null)
      const preview = useMemo(() => {
        if (!avatarChange) return ''
        if (avatarChange.kind === 'file') return URL.createObjectURL(new Blob([avatarChange.bytes], { type: avatarChange.type || 'application/octet-stream' }))
        if (avatarChange.kind === 'svg') return URL.createObjectURL(new Blob([avatarChange.text], { type: 'image/svg+xml' }))
        return ''
      }, [avatarChange])
      useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
      useEffect(() => {
        previousFocusRef.current = document.activeElement
        const previousOverflow = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        if (firstRef.current) firstRef.current.focus()
        const onKey = event => {
          if (event.key === 'Escape') { event.preventDefault(); if (!busyRef.current) onClose() }
          if (event.key === 'Tab' && dialogRef.current) {
            const focusable = [...dialogRef.current.querySelectorAll('button,input,textarea,select,a[href]')].filter(el => !el.disabled && el.offsetParent !== null)
            if (focusable.length === 0) return
            const first = focusable[0]
            const last = focusable[focusable.length - 1]
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
          }
        }
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('keydown', onKey)
          document.body.style.overflow = previousOverflow
          const previous = previousFocusRef.current
          if (previous && typeof previous.focus === 'function' && document.contains(previous)) previous.focus()
        }
      }, [onClose])
      const currentModel = parseModelValue(model)
      const missingModel = currentModel && !modelExists(models, currentModel)
      const gazePreviewFor = variant => ({
        url: `api/dsh-experts/gaze-3d/${variant}?v=${variant}`,
        mime: 'image/svg+xml',
        source: 'gaze-3d',
        animated: true,
        transparent: true,
        gazeVariant: variant,
      })
      let previewAvatar
      if (avatarChange?.kind === 'file') previewAvatar = { url: preview, mime: avatarChange.type }
      else if (avatarChange?.kind === 'svg') previewAvatar = { url: preview, mime: 'image/svg+xml' }
      else if (avatarChange?.kind === 'gaze') previewAvatar = gazePreviewFor(avatarChange.variant)
      else if (item?.avatar && item.avatar.source !== 'gaze-3d' && item.avatar.source !== 'generated') previewAvatar = item.avatar
      else previewAvatar = gazePreviewFor(gazeVariant)
      function generateAnother() {
        const next = (gazeVariant + 1) % GAZE_PACK_SIZE
        setGazeVariant(next)
        setAvatarChange({ kind: 'gaze', variant: next })
        setSvgOpen(false)
      }
      function useGazePortrait() {
        setAvatarChange({ kind: 'gaze', variant: gazeVariant })
        setSvgOpen(false)
      }
      async function chooseFile(event) {
        const file = event.target.files?.[0]
        if (!file) return
        const bytes = await file.arrayBuffer()
        setAvatarChange({ kind: 'file', bytes, type: file.type, name: file.name })
        event.target.value = ''
      }
      function applySvg() {
        if (!svgText.trim()) return
        setAvatarChange({ kind: 'svg', text: svgText.trim() })
        setSvgOpen(false)
      }
      async function save(event) {
        event.preventDefault()
        if (busy || generating) return
        setBusy(true)
        setError('')
        try {
          const payload = { name, role, instructions, model: parseModelValue(model), gazeVariant }
          if (handle.trim()) payload.handle = handle.trim().toLowerCase()
          const response = await api(savedId ? `experts/${encodeURIComponent(savedId)}` : 'experts', {
            method: savedId ? 'PATCH' : 'POST',
            body: payload,
          })
          const id = response.expert.id
          setSavedId(id)
          let finalExpert = response.expert
          if (avatarChange?.kind === 'file') {
            finalExpert = (await api(`experts/${encodeURIComponent(id)}/avatar`, { method: 'PUT', rawBody: avatarChange.bytes, headers: { 'Content-Type': avatarChange.type || 'application/octet-stream' } })).expert
          } else if (avatarChange?.kind === 'svg') {
            finalExpert = (await api(`experts/${encodeURIComponent(id)}/avatar`, { method: 'PUT', rawBody: new Blob([avatarChange.text], { type: 'image/svg+xml' }) })).expert
          } else if (avatarChange?.kind === 'gaze') {
            finalExpert = (await api(`experts/${encodeURIComponent(id)}/avatar`, { method: 'DELETE' })).expert
          }
          onSaved(finalExpert)
        } catch (err) {
          setError(err?.message || t('editor.saveFailed'))
        } finally {
          setBusy(false)
        }
      }
      async function generateDraft(event) {
        event?.preventDefault?.()
        if (busy || generating) return
        if (!brief.trim()) { setGenerationError(t('editor.aiFailed')); return }
        setGenerating(true)
        setGenerationNote('')
        setGenerationError('')
        try {
          const response = await api('experts/generate', { method: 'POST', body: { prompt: brief.trim() } })
          const draft = response.draft ?? {}
          setName(draft.name ?? '')
          setRole(draft.role ?? '')
          setInstructions(draft.instructions ?? '')
          setHandle(draft.handle ?? '')
          setAvatarChange(null)
          setError('')
          setGenerationNote(response.generatedBy?.model ? `${t('editor.aiReady')} ${response.generatedBy.provider} / ${response.generatedBy.model}.` : t('editor.aiReady'))
        } catch (err) {
          setGenerationError(err?.message || t('editor.aiFailed'))
        } finally {
          setGenerating(false)
        }
      }
      function requestClose() { if (!busy && !generating) onClose() }
      const content = h('div', { className: 'dx-overlay', onMouseDown: event => { if (event.target === event.currentTarget) requestClose() } },
        h('form', { className: 'dx-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': editing ? t('editor.expertEdit') : t('editor.expertNew'), onSubmit: save, ref: dialogRef },
          h('div', { className: 'dx-modal-head' },
            h('h2', null, editing ? t('editor.expertEdit') : t('editor.expertNew')),
            h('button', { type: 'button', className: 'dx-btn ghost small', onClick: requestClose, 'aria-label': t('editor.close'), disabled: busy || generating }, '×'),
          ),
          h('div', { className: 'dx-modal-body' },
            !editing ? h('section', { className: 'dx-ai-card', 'aria-labelledby': 'dx-ai-title', 'aria-busy': generating },
              h('div', { className: 'dx-ai-head' },
                h('span', { className: 'dx-ai-icon', 'aria-hidden': true }, '✦'),
                h('div', { className: 'dx-ai-copy' },
                  h('h3', { id: 'dx-ai-title', className: 'dx-ai-title' }, t('editor.aiTitle')),
                  h('p', { className: 'dx-hint' }, t('editor.aiHint')),
                ),
              ),
              h('div', { className: 'dx-field' },
                h('label', { htmlFor: 'dx-expert-brief' }, t('editor.aiLabel')),
                h('textarea', { id: 'dx-expert-brief', className: 'dx-textarea dx-ai-brief', value: brief, onChange: event => setBrief(event.target.value), placeholder: t('editor.aiPlaceholder'), maxLength: 2000, disabled: busy || generating, 'aria-describedby': 'dx-ai-privacy' }),
              ),
              h('div', { className: 'dx-ai-actions' },
                h('button', { type: 'button', className: 'dx-btn primary', onClick: generateDraft, disabled: busy || generating || !brief.trim() }, generating ? t('editor.aiGenerating') : t('editor.aiGenerate')),
                h('span', { id: 'dx-ai-privacy', className: 'dx-hint' }, t('editor.aiPrivacy')),
              ),
              generationError ? h('p', { className: 'dx-notice error', role: 'alert' }, generationError) : null,
              generationNote ? h('p', { className: 'dx-ai-ready', role: 'status' }, generationNote) : null,
              h('p', { className: 'dx-hint dx-ai-manual' }, t('editor.aiOrManual')),
            ) : null,
            h('div', { className: 'dx-row' },
              h('div', { className: 'dx-field' }, h('label', { htmlFor: 'dx-expert-name' }, t('editor.name')), h('input', { id: 'dx-expert-name', ref: firstRef, className: 'dx-input', value: name, onChange: e => setName(e.target.value), placeholder: t('editor.namePlaceholder'), maxLength: 60, required: true, autoComplete: 'off' })),
              h('div', { className: 'dx-field' }, h('label', { htmlFor: 'dx-expert-role' }, t('editor.role')), h('input', { id: 'dx-expert-role', className: 'dx-input', value: role, onChange: e => setRole(e.target.value), placeholder: t('editor.rolePlaceholder'), maxLength: 120, required: true, autoComplete: 'off' })),
            ),
            h('div', { className: 'dx-field' },
              h('label', { htmlFor: 'dx-expert-handle' }, t('editor.handle')),
              h('div', { className: 'dx-handle-input' }, h('span', { 'aria-hidden': true }, '@'), h('input', { id: 'dx-expert-handle', className: 'dx-input', value: handle, onChange: e => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '')), placeholder: t('editor.handlePlaceholder'), maxLength: 32, autoComplete: 'off', spellCheck: false })),
              h('p', { className: 'dx-hint' }, t('editor.handleHint')),
            ),
            h('div', { className: 'dx-field' }, h('label', { htmlFor: 'dx-expert-instructions' }, t('editor.instructions')), h('textarea', { id: 'dx-expert-instructions', className: 'dx-textarea instructions', value: instructions, onChange: e => setInstructions(e.target.value), placeholder: t('editor.instructionsPlaceholder'), maxLength: 12000, required: true })),
            h('div', { className: 'dx-field' },
              h('label', { htmlFor: 'dx-expert-model' }, t('editor.model')),
              h('select', { id: 'dx-expert-model', className: 'dx-select', value: model, onChange: e => setModel(e.target.value) },
                h('option', { value: 'inherit' }, t('editor.modelChat')),
                missingModel ? h('option', { value: model }, `${currentModel.provider} / ${currentModel.model} (${t('editor.modelUnavailable')})`) : null,
                ...(models?.groups ?? []).map(group => h('optgroup', { key: group.id, label: group.name }, group.models.map(entry => h('option', { key: entry.id, value: `${group.id}::${entry.id}` }, entry.name)))),
              ),
              h('p', { className: 'dx-hint' }, t('editor.modelHint')),
              missingModel ? h('p', { className: 'dx-warning' }, `${currentModel.provider} / ${currentModel.model}: ${t('editor.modelUnavailable')}`) : null,
              (models?.failures?.length ?? 0) > 0 ? h('p', { className: 'dx-warning' }, t('page.modelsFailed')) : null,
            ),
            h('div', { className: 'dx-field' },
              h('span', { className: 'dx-field-label' }, t('editor.avatar')),
              h('div', { className: 'dx-avatar-editor' },
                h(Avatar, { avatar: previewAvatar, name: name || 'Expert', size: 78 }),
                h('div', { className: 'dx-avatar-editor-main' },
                  h('p', { className: 'dx-hint' }, t('editor.avatarHint')),
                  avatarChange ? h('p', { className: 'dx-hint' }, t('editor.pendingAvatar')) : null,
                  h('div', { className: 'dx-avatar-actions' },
                    h('label', { className: 'dx-btn small dx-file' }, t('editor.chooseImage'), h('input', { type: 'file', accept: 'image/svg+xml,image/png,image/jpeg,image/webp', onChange: chooseFile, 'aria-label': t('editor.chooseImage') })),
                    h('button', { type: 'button', className: 'dx-btn small', onClick: () => setSvgOpen(!svgOpen) }, t('editor.pasteSvg')),
                    h('button', { type: 'button', className: 'dx-btn small', onClick: generateAnother }, t('editor.generateAnother')),
                    h('button', { type: 'button', className: 'dx-btn small ghost', onClick: useGazePortrait }, t('editor.resetAvatar')),
                  ),
                  svgOpen ? h('div', { className: 'dx-field' },
                    h('textarea', { className: 'dx-textarea', value: svgText, onChange: e => setSvgText(e.target.value), placeholder: t('editor.svgPlaceholder'), 'aria-label': t('editor.svgPlaceholder'), spellCheck: false }),
                    h('div', { className: 'dx-actions' }, h('button', { type: 'button', className: 'dx-btn small primary', onClick: applySvg, disabled: !svgText.trim() }, t('editor.useSvg'))),
                  ) : null,
                ),
              ),
            ),
            editing && item?.id ? h(MemoryPanel, { expert: item }) : null,
            editing && item?.id ? h(RoutinePanel, { expert: item }) : null,
            error ? h('p', { className: 'dx-notice error', role: 'alert' }, error) : null,
          ),
          h('div', { className: 'dx-modal-foot' },
            h('button', { type: 'button', className: 'dx-btn', onClick: requestClose, disabled: busy || generating }, t('editor.cancel')),
            h('button', { type: 'submit', className: 'dx-btn primary', disabled: busy || generating }, busy ? t('editor.saving') : (editing ? t('editor.save') : t('editor.create'))),
          ),
        ),
      )
      return Portal ? h(Portal, null, content) : content
    }

    function TeamEditor({ item, catalog, onClose, onSaved, Portal }) {
      const t = useT()
      const editing = Boolean(item?.id)
      const maxMembers = catalog?.limits?.maxTeamMembers ?? 6
      const [name, setName] = useState(item?.name ?? '')
      const [description, setDescription] = useState(item?.description ?? '')
      const [command, setCommand] = useState(item?.command ?? '')
      const [memberIds, setMemberIds] = useState(item?.expertIds ?? [])
      const [leaderId, setLeaderId] = useState(() => {
        const ids = item?.expertIds ?? []
        return ids.includes(item?.leaderId) ? item.leaderId : (ids[0] ?? '')
      })
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const firstRef = useRef(null)
      const dialogRef = useRef(null)
      const previousFocusRef = useRef(null)
      const busyRef = useRef(false)
      busyRef.current = busy
      useEffect(() => {
        previousFocusRef.current = document.activeElement
        const previousOverflow = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        if (firstRef.current) firstRef.current.focus()
        const onKey = event => {
          if (event.key === 'Escape') { event.preventDefault(); if (!busyRef.current) onClose() }
          if (event.key === 'Tab' && dialogRef.current) {
            const focusable = [...dialogRef.current.querySelectorAll('button,input,textarea,select,a[href]')].filter(el => !el.disabled && el.offsetParent !== null)
            if (focusable.length === 0) return
            const first = focusable[0]
            const last = focusable[focusable.length - 1]
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
          }
        }
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('keydown', onKey)
          document.body.style.overflow = previousOverflow
          const previous = previousFocusRef.current
          if (previous && typeof previous.focus === 'function' && document.contains(previous)) previous.focus()
        }
      }, [onClose])
      function toggle(id) {
        const included = memberIds.includes(id)
        if (!included && memberIds.length >= maxMembers) return
        const next = included ? memberIds.filter(value => value !== id) : [...memberIds, id]
        setMemberIds(next)
        if (included && leaderId === id) setLeaderId(next[0] ?? '')
        else if (!included && !leaderId) setLeaderId(id)
      }
      const derived = command.trim().toLowerCase() || (name.trim() ? name.trim().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28) : 'team')
      async function save(event) {
        event.preventDefault()
        if (busy) return
        if (memberIds.length > maxMembers) {
          setError(t('editor.membersLimit', { limit: maxMembers }))
          return
        }
        if (memberIds.length > 0 && !memberIds.includes(leaderId)) {
          setError(t('editor.leaderRequired'))
          return
        }
        setBusy(true)
        setError('')
        try {
          const payload = { name, description, expertIds: memberIds, leaderId: memberIds.length > 0 ? leaderId : null }
          if (command.trim()) payload.command = command.trim().toLowerCase()
          const response = await api(editing ? `teams/${encodeURIComponent(item.id)}` : 'teams', { method: editing ? 'PATCH' : 'POST', body: payload })
          onSaved(response.team)
        } catch (err) {
          setError(err?.message || t('editor.saveFailed'))
        } finally {
          setBusy(false)
        }
      }
      function requestClose() { if (!busy) onClose() }
      const content = h('div', { className: 'dx-overlay', onMouseDown: event => { if (event.target === event.currentTarget) requestClose() } },
        h('form', { className: 'dx-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': editing ? t('editor.teamEdit') : t('editor.teamNew'), onSubmit: save, ref: dialogRef },
          h('div', { className: 'dx-modal-head' },
            h('h2', null, editing ? t('editor.teamEdit') : t('editor.teamNew')),
            h('button', { type: 'button', className: 'dx-btn ghost small', onClick: requestClose, 'aria-label': t('editor.close'), disabled: busy }, '×'),
          ),
          h('div', { className: 'dx-modal-body' },
            h('div', { className: 'dx-row' },
              h('div', { className: 'dx-field' }, h('label', { htmlFor: 'dx-team-name' }, t('editor.name')), h('input', { id: 'dx-team-name', ref: firstRef, className: 'dx-input', value: name, onChange: e => setName(e.target.value), maxLength: 60, required: true, autoComplete: 'off' })),
              h('div', { className: 'dx-field' }, h('label', { htmlFor: 'dx-team-command' }, t('editor.command')), h('input', { id: 'dx-team-command', className: 'dx-input', value: command, onChange: e => setCommand(e.target.value.toLowerCase()), placeholder: derived, maxLength: 32, autoComplete: 'off', spellCheck: false })),
            ),
            h('p', { className: 'dx-hint' }, `${t('editor.commandHint')} ${t('editor.commandPreview', { command: derived })}`),
            h('div', { className: 'dx-field' }, h('label', { htmlFor: 'dx-team-description' }, t('editor.description')), h('textarea', { id: 'dx-team-description', className: 'dx-textarea', value: description, onChange: e => setDescription(e.target.value), placeholder: t('editor.descriptionPlaceholder'), maxLength: 500 })),
            h('div', { className: 'dx-field' },
              h('span', { className: 'dx-field-label' }, t('editor.members'), h('span', { className: 'dx-count' }, t('editor.membersCount', { count: memberIds.length, limit: maxMembers }))),
              h('p', { className: 'dx-hint' }, t('editor.membersHint', { limit: maxMembers })),
              (catalog?.experts?.length ?? 0) === 0
                ? h('div', { className: 'dx-empty' }, h('p', null, t('editor.noExperts')))
                : h('div', { className: 'dx-checks' }, catalog.experts.map(expert => {
                    const member = memberIds.includes(expert.id)
                    const isLeader = member && leaderId === expert.id
                    const blocked = !member && memberIds.length >= maxMembers
                    return h('div', { key: expert.id, className: `dx-check${isLeader ? ' dx-check-leader' : ''}` },
                      h('label', { className: 'dx-check-select' },
                        h('input', { type: 'checkbox', checked: member, disabled: blocked, title: blocked ? t('editor.membersLimit', { limit: maxMembers }) : undefined, onChange: () => toggle(expert.id) }),
                        h(Avatar, { avatar: expert.avatar, name: expert.name, size: 30 }),
                        h('span', { className: 'dx-check-copy' }, h('span', { className: 'dx-check-name' }, expert.name), h('span', { className: 'dx-check-role' }, expert.role)),
                      ),
                      member ? h('label', { className: 'dx-leader-choice', title: t('editor.leaderHint') },
                        h('input', { type: 'radio', name: 'dx-team-leader', checked: isLeader, 'aria-label': `${t('editor.leader')}: ${expert.name}`, onChange: () => setLeaderId(expert.id) }),
                        h(LeaderIcon, { size: 13 }),
                        h('span', null, t('editor.leader')),
                      ) : null,
                    )
                  })),
              memberIds.length > 0 ? h('p', { className: 'dx-hint dx-leader-hint' }, t('editor.leaderHint')) : null,
            ),
            error ? h('p', { className: 'dx-notice error', role: 'alert' }, error) : null,
          ),
          h('div', { className: 'dx-modal-foot' },
            h('button', { type: 'button', className: 'dx-btn', onClick: requestClose, disabled: busy }, t('editor.cancel')),
            h('button', { type: 'submit', className: 'dx-btn primary', disabled: busy }, busy ? t('editor.saving') : (editing ? t('editor.save') : t('editor.create'))),
          ),
        ),
      )
      return Portal ? h(Portal, null, content) : content
    }

    function ConfirmDialog({ title, text, confirmLabel, busyLabel, busy, onCancel, onConfirm, Portal }) {
      const t = useT()
      const cancelRef = useRef(null)
      const previousFocusRef = useRef(null)
      const busyRef = useRef(busy)
      busyRef.current = busy
      const cancelRefFn = useRef(onCancel)
      cancelRefFn.current = onCancel
      useEffect(() => {
        previousFocusRef.current = document.activeElement
        if (cancelRef.current) cancelRef.current.focus()
        const onKey = event => { if (event.key === 'Escape' && !busyRef.current) { event.preventDefault(); cancelRefFn.current() } }
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('keydown', onKey)
          const previous = previousFocusRef.current
          if (previous && document.contains(previous) && typeof previous.focus === 'function') previous.focus()
        }
      }, [])
      const content = h('div', { className: 'dx-overlay', onMouseDown: event => { if (event.target === event.currentTarget && !busy) onCancel() } },
        h('div', { className: 'dx-modal dx-confirm', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title },
          h('div', { className: 'dx-modal-head' }, h('h2', null, title)),
          h('div', { className: 'dx-modal-body' }, h('p', { className: 'dx-confirm-text' }, text)),
          h('div', { className: 'dx-modal-foot' },
            h('button', { type: 'button', className: 'dx-btn', onClick: onCancel, disabled: busy, ref: cancelRef }, t('page.cancel')),
            h('button', { type: 'button', className: 'dx-btn danger-solid', onClick: onConfirm, disabled: busy }, busy ? busyLabel : confirmLabel),
          ),
        ),
      )
      return Portal ? h(Portal, null, content) : content
    }

    function ExpertsPage(props) {
      const t = useT()
      const { catalog, models, loading, error, reload } = useCatalogState()
      const [editor, setEditor] = useState(null)
      const [confirm, setConfirm] = useState(null)
      const [toast, setToast] = useState(null)
      const [query, setQuery] = useState('')
      const [filter, setFilter] = useState('all')
      const [menuFor, setMenuFor] = useState('')
      const [chatBusy, setChatBusy] = useState('')
      const [pinBusy, setPinBusy] = useState('')
      const Portal = typeof props?.useDocumentPortal === 'function' ? props.useDocumentPortal() : undefined
      function notify(text, kind = 'ok') { setToast({ text, kind, key: Date.now() }) }
      useEffect(() => {
        if (!toast) return undefined
        const timer = setTimeout(() => setToast(null), toast.kind === 'error' ? 8000 : 4200)
        return () => clearTimeout(timer)
      }, [toast])
      useEffect(() => {
        if (!menuFor) return undefined
        const close = () => setMenuFor('')
        const key = event => { if (event.key === 'Escape') setMenuFor('') }
        document.addEventListener('click', close)
        document.addEventListener('keydown', key)
        return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', key) }
      }, [menuFor])
      useEffect(() => {
        if (!runtime.requestedEditor || !catalog?.experts) return
        const requested = catalog.experts.find(expert => expert.id === runtime.requestedEditor)
        if (!requested) return
        runtime.requestedEditor = ''
        setEditor({ kind: 'expert', item: requested })
      }, [catalog])
      async function removeCurrent() {
        if (!confirm || confirm.busy) return
        setConfirm(previous => ({ ...previous, busy: true }))
        const target = confirm.item
        try {
          await api(`${confirm.kind === 'expert' ? 'experts' : 'teams'}/${encodeURIComponent(target.id)}`, { method: 'DELETE' })
          setConfirm(null)
          notify(t('page.deleted'))
          await reload()
        } catch (err) {
          setConfirm(null)
          notify(err?.message || t('editor.saveFailed'), 'error')
        }
      }
      async function saved() {
        setEditor(null)
        notify(t('page.saved'))
        await reload()
      }
      async function openChat(expert, mode) {
        const key = `${expert.id}:${mode}`
        if (chatBusy) return
        setChatBusy(key)
        try {
          const response = await api(`experts/${encodeURIComponent(expert.id)}/chat`, { method: 'POST', body: { mode } })
          if (!runtime.uiWorkspace || typeof runtime.uiWorkspace.openSession !== 'function') throw new Error(t('page.chatFailed'))
          runtime.uiWorkspace.openSession(response.sessionId)
        } catch (err) {
          notify(err?.message || t('page.chatFailed'), 'error')
        } finally {
          setChatBusy('')
        }
      }
      function askAgent() {
        try {
          if (!runtime.uiWorkspace || typeof runtime.uiWorkspace.startSession !== 'function') throw new Error(t('page.askAgentFailed'))
          runtime.uiWorkspace.startSession(undefined, { prompt: '/experts ', whenDraftExists: 'replace' })
        } catch (err) {
          notify(err?.message || t('page.askAgentFailed'), 'error')
        }
      }
      async function togglePin(expert) {
        if (pinBusy) return
        setPinBusy(expert.id)
        setMenuFor('')
        try {
          await api(`experts/${encodeURIComponent(expert.id)}`, { method: 'PATCH', body: { pinned: !expert.pinned } })
          await reload()
        } catch (err) {
          notify(err?.message || t('page.pinFailed'), 'error')
        } finally {
          setPinBusy('')
        }
      }
      const experts = catalog?.experts ?? []
      const teams = catalog?.teams ?? []
      const maxExperts = catalog?.limits?.maxExperts ?? 30
      const maxTeams = catalog?.limits?.maxTeams ?? 5
      const expertLimitReached = experts.length >= maxExperts
      const teamLimitReached = teams.length >= maxTeams
      const expertById = new Map(experts.map(expert => [expert.id, expert]))
      const normalizedQuery = query.trim().toLowerCase()
      const visibleExperts = experts
        .filter(expert => filter === 'all' || expert.pinned === true)
        .filter(expert => !normalizedQuery || [expert.name, expert.role, expert.handle].some(value => String(value ?? '').toLowerCase().includes(normalizedQuery)))
        .slice().sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || a.createdAt - b.createdAt || a.id.localeCompare(b.id))
      let body
      if (loading) {
        body = h('div', { className: 'dx-skeleton-grid', 'aria-hidden': true }, [0, 1, 2, 3].map(index => h('div', { key: index, className: 'dx-skeleton-card' })))
      } else if (error) {
        body = h('div', { className: 'dx-empty dx-error-state' }, h('strong', null, t('page.loadError')), h('p', null, error), h('button', { className: 'dx-btn', type: 'button', onClick: reload }, t('page.retry')))
      } else body = h(React.Fragment, null,
        h('section', { className: 'dx-section', 'aria-labelledby': 'dx-experts-heading' },
          h('div', { className: 'dx-section-head' },
            h('div', { className: 'dx-section-title-wrap' }, h('h2', { id: 'dx-experts-heading', className: 'dx-section-title' }, t('page.experts')), h('span', { className: 'dx-count', title: t('page.expertLimitHint', { limit: maxExperts }) }, `${experts.length}/${maxExperts}`)),
            experts.length > 2 ? h('div', { className: 'dx-roster-tools' },
              h('input', { type: 'search', className: 'dx-input dx-search', value: query, onChange: event => setQuery(event.target.value), placeholder: t('page.searchPlaceholder'), 'aria-label': t('page.searchPlaceholder') }),
              h('div', { className: 'dx-filter', role: 'group', 'aria-label': t('page.experts') },
                h('button', { type: 'button', className: `dx-btn small ${filter === 'all' ? 'active' : 'ghost'}`, 'aria-pressed': filter === 'all', onClick: () => setFilter('all') }, t('page.filterAll')),
                h('button', { type: 'button', className: `dx-btn small ${filter === 'pinned' ? 'active' : 'ghost'}`, 'aria-pressed': filter === 'pinned', onClick: () => setFilter('pinned') }, t('page.filterPinned')),
              ),
            ) : null,
          ),
          experts.length === 0
            ? h('div', { className: 'dx-empty dx-empty-onboard' },
                h('strong', null, t('page.emptyExpertsTitle')),
                h('p', null, t('page.emptyExpertsText')),
                h('button', { type: 'button', className: 'dx-btn primary', onClick: () => setEditor({ kind: 'expert', item: null }) }, t('page.startExpert')),
              )
            : visibleExperts.length === 0
              ? h('div', { className: 'dx-empty' }, h('strong', null, t('page.emptySearchTitle')), h('p', null, t('page.emptySearchText')))
              : h('div', { className: 'dx-card-grid' }, visibleExperts.map(expert => h('article', { key: expert.id, className: `dx-card${expert.pinned ? ' dx-card-pinned' : ''}` },
                  h(Avatar, { avatar: expert.avatar, name: expert.name, size: 58 }),
                  h('div', { className: 'dx-card-main' },
                    h('div', { className: 'dx-card-title-row' },
                      h('h3', { className: 'dx-name' }, expert.name),
                      expert.pinned ? h('span', { className: 'dx-pin-badge', title: t('page.pinned'), 'aria-label': t('page.pinned') }, '★') : null,
                    ),
                    h('p', { className: 'dx-handle' }, `@${expert.handle}`),
                    h('p', { className: 'dx-role' }, expert.role),
                    h('div', { className: 'dx-card-meta' },
                      h('span', { className: 'dx-model', title: modelText(expert.model, t) }, modelText(expert.model, t)),
                      (expert.memory?.length ?? 0) > 0 ? h('span', { className: 'dx-memory-count', title: t('editor.memory') }, `${t('editor.memory')} ${expert.memory.length}`) : null,
                    ),
                  ),
                  h('div', { className: 'dx-card-actions' },
                    h('button', { type: 'button', className: 'dx-btn small primary', disabled: Boolean(chatBusy), onClick: () => openChat(expert, 'latest') }, chatBusy === `${expert.id}:latest` ? t('page.openingChat') : t('page.chat')),
                    h('button', { type: 'button', className: 'dx-btn small ghost', onClick: () => setEditor({ kind: 'expert', item: expert }) }, t('page.edit')),
                    h('div', { className: 'dx-menu-wrap' },
                      h('button', { type: 'button', className: 'dx-btn small ghost', 'aria-haspopup': 'menu', 'aria-expanded': menuFor === expert.id, 'aria-label': `${t('page.more')}: ${expert.name}`, onClick: event => { event.stopPropagation(); setMenuFor(menuFor === expert.id ? '' : expert.id) } }, '⋯'),
                      menuFor === expert.id ? h('div', { className: 'dx-menu', role: 'menu', onClick: event => event.stopPropagation() },
                        h('button', { type: 'button', role: 'menuitem', disabled: Boolean(chatBusy), onClick: () => openChat(expert, 'new') }, t('page.newChat')),
                        h('button', { type: 'button', role: 'menuitem', disabled: pinBusy === expert.id, onClick: () => togglePin(expert) }, expert.pinned ? t('page.unpin') : t('page.pin')),
                        h('button', { type: 'button', role: 'menuitem', className: 'danger', onClick: () => { setMenuFor(''); setConfirm({ kind: 'expert', item: expert, busy: false }) } }, t('page.delete')),
                      ) : null,
                    ),
                  ),
                ))),
        ),
        h('section', { className: 'dx-section', 'aria-labelledby': 'dx-teams-heading' },
          h('div', { className: 'dx-section-head' }, h('div', { className: 'dx-section-title-wrap' }, h('h2', { id: 'dx-teams-heading', className: 'dx-section-title' }, t('page.teams')), h('span', { className: 'dx-count', title: t('page.teamLimitHint', { limit: maxTeams }) }, `${teams.length}/${maxTeams}`))),
          teams.length === 0
            ? h('div', { className: 'dx-empty' }, h('strong', null, t('page.emptyTeamsTitle')), h('p', null, experts.length > 0 ? t('page.emptyTeamsAfterExpertsText') : t('page.emptyTeamsText')))
            : h('div', { className: 'dx-team-list' }, teams.map(team => {
                const members = team.expertIds.map(id => expertById.get(id)).filter(Boolean)
                return h('article', { key: team.id, className: 'dx-team' },
                  h('div', { className: 'dx-team-body' },
                    h('div', { className: 'dx-team-top' }, h('h3', { className: 'dx-team-name' }, team.name), h('span', { className: 'dx-command' }, `/${team.command}`)),
                    team.description ? h('p', { className: 'dx-team-desc' }, team.description) : null,
                    members.length === 0
                      ? h('p', { className: 'dx-hint' }, t('page.noMembers'))
                      : h('div', { className: 'dx-team-members' }, members.map(expert => {
                          const isLeader = expert.id === team.leaderId
                          return h('span', { key: expert.id, className: `dx-member${isLeader ? ' dx-member-leader' : ''}`, title: isLeader ? t('leader.title', { name: expert.name, role: expert.role }) : expert.role },
                            h(Avatar, { avatar: expert.avatar, name: expert.name, size: 24 }),
                            h('span', { className: 'dx-member-name' }, expert.name),
                            isLeader ? h(LeaderIcon, { size: 13 }) : null,
                          )
                        })),
                  ),
                  h('div', { className: 'dx-team-side' },
                    members.length > 0 ? h('div', { className: 'dx-team-avatars', 'aria-hidden': true }, members.slice(0, 5).map(expert => h(Avatar, { key: expert.id, avatar: expert.avatar, name: expert.name, size: 34 }))) : h('span'),
                    h('div', { className: 'dx-actions' },
                      h('button', { type: 'button', className: 'dx-btn small', onClick: () => setEditor({ kind: 'team', item: team }) }, t('page.edit')),
                      h('button', { type: 'button', className: 'dx-btn small ghost danger', onClick: () => setConfirm({ kind: 'team', item: team, busy: false }) }, t('page.delete')),
                    ),
                  ),
                )
              })),
        ),
      )
      return h('div', { className: 'dx-page' },
        h('style', null, CSS),
        h('div', { className: 'dx-shell' },
          h('header', { className: 'dx-head' },
            h('div', null, h('h1', { className: 'dx-title' }, t('page.title')), h('p', { className: 'dx-lede' }, t('page.lede'))),
            h('div', { className: 'dx-actions' },
              h('button', { type: 'button', className: 'dx-btn', title: t('page.askAgentHint'), onClick: askAgent }, t('page.askAgent')),
              h('button', { type: 'button', className: 'dx-btn primary', disabled: expertLimitReached, title: expertLimitReached ? t('page.expertLimitReached', { limit: maxExperts }) : undefined, onClick: () => setEditor({ kind: 'expert', item: null }) }, t('page.newExpert')),
              h('button', { type: 'button', className: 'dx-btn', disabled: experts.length === 0 || teamLimitReached, title: teamLimitReached ? t('page.teamLimitReached', { limit: maxTeams }) : experts.length === 0 ? t('page.emptyExpertsText') : undefined, onClick: () => setEditor({ kind: 'team', item: null }) }, t('page.newTeam')),
            ),
          ),
          (models?.failures?.length ?? 0) > 0 ? h('p', { className: 'dx-notice warn' }, t('page.modelsFailed')) : null,
          body,
        ),
        h('div', { className: 'dx-toast-wrap', 'aria-live': 'polite' }, toast ? h('div', { key: toast.key, className: `dx-toast ${toast.kind}`, role: toast.kind === 'error' ? 'alert' : 'status' }, h('span', null, toast.text), h('button', { type: 'button', className: 'dx-toast-close', onClick: () => setToast(null), 'aria-label': t('editor.close') }, '×')) : null),
        editor?.kind === 'expert' ? h(ExpertEditor, { Portal, item: editor.item, models, onClose: () => setEditor(null), onSaved: saved }) : null,
        editor?.kind === 'team' ? h(TeamEditor, { Portal, item: editor.item, catalog, onClose: () => setEditor(null), onSaved: saved }) : null,
        confirm ? h(ConfirmDialog, {
          Portal,
          title: t(confirm.kind === 'expert' ? 'page.deleteExpertConfirmTitle' : 'page.deleteTeamConfirmTitle'),
          text: t(confirm.kind === 'expert' ? 'page.deleteExpertConfirm' : 'page.deleteTeamConfirm', { name: confirm.item.name }),
          confirmLabel: t('page.delete'), busyLabel: t('page.deleting'), busy: confirm.busy,
          onCancel: () => { if (!confirm.busy) setConfirm(null) }, onConfirm: removeCurrent,
        }) : null,
      )
    }

    function ExpertsDock({ sessionId }) {
      const t = useT()
      const { view, setView, error, reload } = useSessionView(sessionId, { poll: true })
      const { catalog, reload: reloadCatalog } = useCatalogState()
      const [busy, setBusy] = useState(false)
      const [actionError, setActionError] = useState('')
      const [notice, setNotice] = useState('')
      useEffect(() => { reloadCatalog() }, [reloadCatalog])
      useEffect(() => subscribeClientEvents(event => {
        if (event?.sessionId !== sessionId) return
        if (event.type === 'notice') setNotice(event.text)
        else if (event.type === 'notice-clear') setNotice('')
      }), [sessionId])
      if (!view) return error ? h('div', { className: 'dx-dock' }, h('style', null, CSS), h('div', { className: 'dx-dock-inner' }, h('span', { className: 'dx-dock-error' }, error))) : null
      if (view.direct?.expert) {
        const expert = view.direct.expert
        async function newDirectChat() {
          if (busy) return
          setBusy(true)
          setActionError('')
          try {
            const response = await api(`experts/${encodeURIComponent(expert.id)}/chat`, { method: 'POST', body: { mode: 'new' } })
            if (typeof runtime.uiWorkspace?.openSession === 'function') runtime.uiWorkspace.openSession(response.sessionId)
          } catch (err) {
            setActionError(err?.message || t('page.chatFailed'))
          } finally {
            setBusy(false)
          }
        }
        function editExpert() {
          runtime.requestedEditor = expert.id
          runtime.layout?.selectPanel?.('experts')
        }
        return h('div', { className: 'dx-dock dx-dock-direct', role: 'group', 'aria-label': `${t('dock.direct')}: ${expert.name}, ${expert.role}` },
          h('style', null, CSS),
          h('div', { className: 'dx-dock-inner' },
            h('div', { className: 'dx-dock-direct-id' },
              h(Avatar, { avatar: expert.avatar, name: expert.name, size: 24 }),
              h('div', { className: 'dx-dock-direct-copy' },
                h('span', { className: 'dx-dock-name', title: expert.name }, expert.name),
                h('span', { className: 'dx-dock-meta' }, `${expert.role} · @${expert.handle}`),
              ),
            ),
            (expert.memory?.length ?? 0) > 0 ? h('span', { className: 'dx-dock-meta' }, `${t('editor.memory')} ${expert.memory.length}`) : null,
            h('div', { className: 'dx-dock-actions' },
              h('button', { type: 'button', className: 'dx-dock-btn', onClick: editExpert }, t('dock.editExpert')),
              h('button', { type: 'button', className: 'dx-dock-btn primary', disabled: busy, onClick: newDirectChat }, busy ? t('dock.openingChat') : t('dock.newChat')),
            ),
            actionError ? h('div', { className: 'dx-dock-error', role: 'alert' }, actionError) : null,
          ),
        )
      }
      if (!view.rootSessionId || !view.isRoot) return null
      const teams = catalog?.teams ?? []
      async function changeTeam(teamId) {
        if (busy) return
        setBusy(true)
        setActionError('')
        try {
          const response = await api(`sessions/${encodeURIComponent(sessionId)}/team`, { method: 'PUT', body: { teamId: teamId || null } })
          setView(response.session)
          publishSessionView(sessionId, response.session)
          setActionError('')
          setNotice('')
          await reloadCatalog()
        } catch (err) {
          setActionError(err?.message || t('dock.loadError'))
        } finally {
          setBusy(false)
        }
      }
      if (!view.activeTeamId) {
        if (!notice) return null
        return h('div', { className: 'dx-dock dx-dock-idle' },
          h('style', null, CSS),
          h('div', { className: 'dx-dock-inner' },
            h('span', { className: 'dx-dock-error', role: 'alert' }, notice),
            h('button', { type: 'button', className: 'dx-dock-btn', onClick: () => setNotice('') }, t('page.cancel')),
          ),
        )
      }
      const team = view.team ?? teams.find(candidate => candidate.id === view.activeTeamId)
      if (!team) return null
      const experts = team.expertIds.map(id => catalog?.experts?.find(expert => expert.id === id)).filter(Boolean)
      const leader = view.leader ?? experts.find(expert => expert.id === team.leaderId) ?? null
      const instanceByExpert = new Map((view.instances ?? []).map(instance => [instance.expertId, instance]))
      const running = (view.instances ?? []).filter(instance => instance.activity === 'running').length
      const peopleLabel = experts.length > 0
        ? `${experts.map(expert => `${expert.name}, ${expert.role}`).join('; ')}. ${running > 0 ? t('dock.working', { count: running }) : t('dock.ready')}${view.capacity ? ` · ${t('dock.capacity', { used: view.capacity.used ?? view.capacity.running, limit: view.capacity.limit })}` : ''}`
        : t('dock.ready')
      return h('div', { className: 'dx-dock dx-dock-team' },
        h('style', null, CSS),
        h('div', { className: 'dx-dock-inner' },
          h('div', { className: 'dx-dock-label' },
            h(ExpertsIcon, { size: 14 }),
            h('span', { className: 'dx-dock-name', title: team.name }, team.name),
            h('span', { className: 'dx-dock-command' }, `/${team.command}`),
            leader ? h('span', { className: 'dx-dock-leader', title: t('leader.title', { name: leader.name, role: leader.role }) },
              h(LeaderIcon, { size: 12 }),
              leader.name,
            ) : null,
          ),
          experts.length > 0 ? h('div', { className: 'dx-dock-people', role: 'group', 'aria-label': peopleLabel, title: peopleLabel },
            h('div', { className: 'dx-dock-avatars' },
              experts.slice(0, 7).map(expert => {
                const instance = instanceByExpert.get(expert.id)
                const isRunning = instance?.activity === 'running'
                return h('span', { key: expert.id, className: 'dx-dock-avatar-wrap', title: `${expert.name} — ${expert.role}${isRunning ? ` · ${t('chat.workingStatus')}` : ''}` },
                  h(Avatar, { avatar: expert.avatar, name: expert.name, size: 22 }),
                  isRunning ? h('span', { className: 'dx-dock-dot', 'aria-hidden': true }) : null,
                )
              }),
              experts.length > 7 ? h('span', { className: 'dx-dock-meta' }, `+${experts.length - 7}`) : null,
            ),
            running > 0 ? h('span', { className: 'dx-dock-meta' }, t('dock.working', { count: running })) : null,
          ) : null,
          h('div', { className: 'dx-dock-actions' },
            h('button', { type: 'button', className: 'dx-dock-btn', onClick: () => runtime.layout?.selectPanel?.('experts') }, t('dock.manage')),
            h('button', { type: 'button', className: 'dx-dock-btn', disabled: busy, onClick: () => changeTeam(null) }, t('dock.disable')),
          ),
          !view.teamworkEnabled ? h('div', { className: 'dx-dock-warning' },
            h('span', null, t('dock.teamworkOff')),
            h('button', { type: 'button', className: 'dx-dock-btn primary', disabled: busy, onClick: () => changeTeam(team.id) }, t('dock.enableTeamwork')),
          ) : null,
          actionError || notice || error ? h('div', { className: 'dx-dock-error', role: 'alert' }, actionError || notice || error) : null,
        ),
      )
    }

    function ExpertMessageNodeView(props) {
      const t = useT()
      const node = props.node
      const data = node?.data ?? {}
      const [instance, setInstance] = useState(null)
      useEffect(() => {
        let alive = true
        if (!props.sessionId || !data.senderSessionId) return () => { alive = false }
        api(`sessions/${encodeURIComponent(props.sessionId)}`).then(payload => {
          if (!alive) return
          const found = (payload.session?.instances ?? []).find(item => item.childSessionId === data.senderSessionId)
          setInstance(found ?? null)
        }).catch(() => { /* fallback identity remains available */ })
        return () => { alive = false }
      }, [props.sessionId, data.senderSessionId])
      const snapshot = instance?.snapshot ?? {}
      const name = snapshot.name || humanNameFromAgent(data.agentName)
      const role = snapshot.role || t('chat.fallbackRole')
      const avatar = instance?.avatar ?? null
      const statusKey = data.statusKey || 'unknown'
      const time = eventTime(data.time)
      const [copyState, setCopyState] = useState('idle')
      async function copyMessage() {
        try {
          await navigator.clipboard.writeText(data.body ?? '')
          setCopyState('copied')
          setTimeout(() => setCopyState('idle'), 1600)
        } catch {
          setCopyState('failed')
          setTimeout(() => setCopyState('idle'), 1800)
        }
      }
      function openTranscript() {
        if (data.senderSessionId && typeof runtime.uiWorkspace?.openSession === 'function') runtime.uiWorkspace.openSession(data.senderSessionId)
      }
      return h(React.Fragment, null,
        h('style', null, CSS),
        h('article', { className: 'dx-msg', 'data-expert-message': data.variant, 'data-expert-name': name },
          h('div', { className: 'dx-msg-head' },
            h(Avatar, { avatar, name, size: 31, title: snapshot.model ? `${name} · ${snapshot.model.provider}/${snapshot.model.model}` : name }),
            h('div', { className: 'dx-msg-who' },
              h('span', { className: 'dx-msg-name' }, name),
              h('span', { className: 'dx-msg-role', title: snapshot.model ? `${snapshot.model.provider} / ${snapshot.model.model}` : undefined }, role),
            ),
            time.short ? h('time', { className: 'dx-msg-time', dateTime: new Date(data.time).toISOString(), title: time.long }, time.short) : null,
          ),
          h('div', { className: 'dx-msg-main' },
            data.variant === 'status'
              ? h('div', { className: 'dx-msg-status', role: 'status' }, t(`chat.${statusKey}`))
              : h('div', { className: 'dx-msg-bubble' }, h(Markdown, { text: data.body })),
            h('div', { className: 'dx-msg-actions' },
              data.body ? h('button', { type: 'button', className: 'dx-msg-btn', onClick: copyMessage }, copyState === 'copied' ? t('chat.copied') : copyState === 'failed' ? t('chat.copyFailed') : t('chat.copy')) : null,
              data.senderSessionId ? h('button', { type: 'button', className: 'dx-msg-btn', onClick: openTranscript }, t('chat.openTranscript')) : null,
            ),
          ),
        ),
      )
    }

    function TeamLeaderAction({ sessionId }) {
      const t = useT()
      const view = useSessionSnapshot(sessionId)
      const leader = view?.leader
      if (!view?.activeTeamId || !view?.isRoot || view?.direct?.expert || !leader) return null
      return h('span', { className: 'dx-lead-tag', title: t('leader.title', { name: leader.name, role: leader.role }) },
        h(LeaderIcon, { size: 12 }),
        leader.name,
      )
    }

    async function activateTeamFromMention(sessionId, teamId) {
      emitClientEvent({ type: 'notice-clear', sessionId })
      try {
        await api(`sessions/${encodeURIComponent(sessionId)}/team`, { method: 'PUT', body: { teamId } })
        emitClientEvent({ type: 'session-changed', sessionId })
      } catch (err) {
        emitClientEvent({ type: 'notice', sessionId, text: err?.message || translateNow('mention.teamFailed') })
      }
    }

    function createTeamMentionSource() {
      return {
        trigger: '@',
        name: translateNow('mention.teamsGroup'),
        order: -11,
        async candidates(session, request) {
          try {
            const [catalog, view] = await Promise.all([
              api('catalog'),
              api(`sessions/${encodeURIComponent(session.sessionId)}`),
            ])
            if (view?.session?.isRoot !== true || view?.session?.direct) return []
            const query = String(request?.query ?? '').trim().toLowerCase()
            const limit = catalog?.limits?.maxTeamMembers ?? 6
            const activeTeamId = view.session.activeTeamId ?? null
            return (catalog?.teams ?? [])
              .filter(team => !query || team.name.toLowerCase().includes(query) || team.command.includes(query) || String(team.description ?? '').toLowerCase().includes(query))
              .map(team => ({
                name: team.command,
                label: team.name,
                description: `${translateNow('mention.teamDescription', { count: team.expertIds.length, limit })}${team.id === activeTeamId ? ` · ${translateNow('mention.teamActive')}` : ''}`,
                value: team.id,
              }))
          } catch {
            return []
          }
        },
        onPick(pick) {
          if (pick.action === 'pick') {
            const sessionId = pick.session?.sessionId
            if (sessionId && pick.candidate?.value) void activateTeamFromMention(sessionId, pick.candidate.value)
          }
          return { text: '', continue: false }
        },
      }
    }

    function createExpertMentionSource() {
      return {
        trigger: '@',
        name: 'Experts',
        order: -10,
        async candidates(session, request) {
          try {
            const [catalog, view] = await Promise.all([
              api('catalog'),
              api(`sessions/${encodeURIComponent(session.sessionId)}`),
            ])
            const team = view?.session?.team
            if (!team) return []
            const query = String(request?.query ?? '').trim().toLowerCase()
            return team.expertIds
              .map(id => catalog?.experts?.find(expert => expert.id === id))
              .filter(Boolean)
              .filter(expert => !query || expert.handle.includes(query) || expert.name.toLowerCase().includes(query) || expert.role.toLowerCase().includes(query))
              .map(expert => ({
                name: expert.handle,
                label: `${expert.name} · @${expert.handle}`,
                description: `${expert.role}${expert.id === team.leaderId ? ` · ${translateNow('editor.leader')}` : ''}`,
                value: expert.id,
              }))
          } catch {
            return []
          }
        },
        onPick(pick) {
          return { text: `@${pick.candidate.name} `, continue: false }
        },
      }
    }

    return {
      inject: ['slots', 'uiConversation', 'locale', 'layout', 'uiWorkspace'],
      apply(ctx) {
        runtime.locale = ctx.locale
        runtime.layout = ctx.layout
        runtime.uiWorkspace = ctx.uiWorkspace
        ctx.effect(() => ctx.locale.register(NS, 'en', EN), 'dsh-experts: English dictionary')
        ctx.effect(() => installExpertCommandIcon(), 'dsh-experts: command icon')
        ctx.effect(() => ctx.uiConversation.events.register(expertsMessageDefinition), 'dsh-experts: expert message definition')
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: 'experts', order: 29, label: () => translateNow('page.nav') }, ExpertsIcon))
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'experts' }, ExpertsPage))
        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({ name: 'conversation.input.dock', id: 'experts-team', order: 15 }, ExpertsDock))
        ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({ name: 'conversation.chat.node', key: 'expert-message' }, ExpertMessageNodeView))
        ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({ name: 'conversation.chat.assistant-actions', id: 'pod-team-leader', order: 5 }, TeamLeaderAction))
        const attachMentionSources = (owner, triggers) => {
          if (!triggers || typeof triggers.registerSource !== 'function') return
          owner.effect(() => triggers.registerSource(createTeamMentionSource()), 'dsh-experts: @team mentions')
          owner.effect(() => triggers.registerSource(createExpertMentionSource()), 'dsh-experts: @mentions')
        }
        if (typeof ctx.inject === 'function') {
          ctx.inject(['inputTriggers'], scope => {
            attachMentionSources(scope, scope.inputTriggers ?? scope.get?.('inputTriggers'))
          })
        } else {
          attachMentionSources(ctx, ctx.get?.('inputTriggers') ?? ctx.inputTriggers)
        }
      },
    }
  },
})
