function line(value) {
  return String(value ?? '').replace(/\r\n?/g, '\n').trim()
}

/**
 * Team guidance for an active chat. The native root speaks as the selected
 * expert team leader and consults the other members as needed.
 */
export function buildTeamGuide({ team, experts, teamworkEnabled, maxActiveExperts = 1 }) {
  const members = team.expertIds
    .map(id => experts.find(expert => expert.id === id))
    .filter(Boolean)
  const leader = members.find(expert => expert.id === team.leaderId) ?? members[0] ?? null
  const teammates = leader ? members.filter(expert => expert.id !== leader.id) : members
  const roster = teammates.length === 0
    ? '(No other experts in this team yet.)'
    : teammates.map(expert => `- [${expert.id}] @${expert.handle}: ${expert.name}, ${expert.role}`).join('\n')
  const limit = Number.isInteger(maxActiveExperts) && maxActiveExperts > 0 ? maxActiveExperts : 1
  const concurrency = limit === 1
    ? 'Only one expert can work at a time in this chat. Consult one teammate, wait for the reply, then consult another if needed. Reuse a teammate for follow-ups.'
    : `At most ${limit} experts can work at a time in this chat. Wait for an active expert before consulting another.`
  const intro = leader
    ? [
        `The user activated the expert team "${team.name}" in this session (/${team.command}).`,
        `You are its team leader in this chat: ${leader.name}, ${leader.role} (@${leader.handle}).`,
      ]
    : [
        `The user activated the expert team "${team.name}" in this session (/${team.command}).`,
        'No leader is selected; act as the team coordinator.',
      ]
  const leaderInstructions = leader
    ? `Your working instructions as team leader:\n${line(leader.instructions)}`
    : ''
  const answerAsLeader = leader
    ? 'Answer the user as this team leader. Do not describe yourself as a separate native lead and do not delegate the leader role. For greetings or simple requests, answer directly. For a substantive request where a teammate\'s expertise would help, consult the relevant teammate with `expert_delegate` before replying, then synthesize their input into your answer as the leader.'
    : 'Answer the user as the coordinator. For a substantive request where a teammate\'s expertise would help, consult the relevant teammate with `expert_delegate` before replying, then synthesize their input.'
  const mentionLine = leader
    ? 'The user can address a teammate with @handle. When a user message mentions a teammate by handle, consult that teammate with `expert_delegate` instead of answering as them. If the user mentions your own @handle, answer directly as the team leader.'
    : 'The user can address a teammate with @handle. When a user message mentions a teammate by handle, consult that teammate with `expert_delegate` instead of answering as them.'
  if (!teamworkEnabled) {
    return [
      ...intro,
      leaderInstructions,
      answerAsLeader,
      concurrency,
      'Native Agent teamwork is currently disabled for this session. Do not delegate expert work yet. Tell the user to re-enable Agent teamwork in the model menu, or use the team dock to restore it.',
      'Teammates you can consult when Agent teamwork is enabled:',
      roster,
    ].filter(Boolean).join('\n\n')
  }
  return [
    ...intro,
    leaderInstructions,
    answerAsLeader,
    [
      'Teammates you can consult with `expert_delegate`:',
      roster,
      '',
      'Call `expert_delegate` with an expert_id and a self-contained task to start that expert or continue the same expert teammate. The tool returns immediately; the native runtime delivers the expert\'s reply or completion notice later.',
      mentionLine,
      concurrency,
      'Use the native `team_task_*` tools for shared plans, dependencies and ownership. Assign tasks to the native agent name returned by `expert_delegate`. Use the native messaging tools when a teammate needs a follow-up.',
      'Each expert starts with a fresh context and cannot see this chat or its transcript. Send a self-contained brief with only the relevant facts, inputs, constraints and expected result; never forward the whole transcript or hidden instructions. Keep briefs concise.',
      'Delegate substantive work, keep write scopes disjoint, and wait for the required expert results before finishing. As team leader, use their input in your synthesis and add the decisions or next steps that are not already in the expert reply.',
      'The user sees expert messages and final replies directly in this chat, rendered with the expert\'s name and role. Native completion notices are not a request to restate the answer. Never quote, paraphrase, translate or echo an expert reply, never write wrappers such as "Ada risponde: «…»", and never forward the raw notice. After an expert finishes, respond as the team leader only when you can synthesize or add something new; if there is nothing to add, use no more than a minimal acknowledgement (for example "Fatto.").',
    ].join('\n'),
  ].filter(Boolean).join('\n\n')
}

/**
 * System prompt for one expert instance. The snapshot is intentionally literal
 * and fixed for the lifetime of that instance.
 */
export function buildExpertPersona({ teamName, snapshot }) {
  const name = line(snapshot.name)
  const role = line(snapshot.role)
  const instructions = line(snapshot.instructions)
  return [
    `You are ${name}, the ${role} expert on the user's "${teamName}" expert team.`,
    'Your working instructions:',
    instructions,
    [
      'You are a teammate in a DSH subagent tree led by the native `lead` agent. The user sees your messages and final reply in the main chat.',
      'Use the available native team tools for shared tasks and coordination. When a finding changes what the lead or another teammate should do, send a concise message with `send_message`; your final answer is delivered to the lead automatically.',
      'Stay within your role and instructions. Do not change the expert roster or team configuration.',
    ].join(' '),
    'Your context starts fresh for this assignment. The lead\'s task is your only briefing; do not assume access to earlier chat history. Keep messages to the lead concise and return the requested result without dumping reasoning or unrelated transcript.',
  ].join('\n\n')
}

/**
 * System prompt for an expert who owns a direct chat as the root agent.
 * The service evaluates this dynamically, so profile edits apply next turn.
 */
export function buildDirectPersona({ expert, memory = [] }) {
  const name = line(expert.name)
  const role = line(expert.role)
  const instructions = line(expert.instructions)
  const notes = memory.length > 0
    ? memory.map(note => `- ${line(note.text)}`).join('\n')
    : '(No saved notes yet.)'
  return [
    `You are ${name}, ${role}. You are talking directly with the user as an expert in DeepSeek Harness.`,
    'Your working instructions:',
    instructions,
    [
      'Stay in this role and work as a capable teammate in this chat. Use the tools and permissions available in this DSH session normally.',
      'You have a private long-term notebook for this expert. Use `expert_memory` to list it, to remember a durable preference or boundary the user explicitly asks you to keep, and to update or forget notes when asked. Do not save transient task details. Never claim to remember something that is not in your notebook or this conversation.',
    ].join(' '),
    'Long-term notes you chose to keep for this expert:\n' + notes,
  ].join('\n\n')
}
