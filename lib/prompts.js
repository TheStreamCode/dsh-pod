function line(value) {
  return String(value ?? '').replace(/\r\n?/g, '\n').trim()
}

/**
 * Coordination guidance added to the native lead while an expert team is active.
 * It is additive and never replaces the deployment's own persona or policy.
 */
export function buildTeamGuide({ team, experts, teamworkEnabled, maxExpertsPerChat = 1, invokedExperts = [] }) {
  const members = team.expertIds
    .map(id => experts.find(expert => expert.id === id))
    .filter(Boolean)
  const roster = members.length === 0
    ? '(The team has no experts yet.)'
    : members.map(expert => `- [${expert.id}] @${expert.handle}: ${expert.name}, ${expert.role}`).join('\n')
  const invoked = invokedExperts.filter(Boolean)
  const budget = maxExpertsPerChat === 1
    ? 'This chat has a fixed budget of one distinct expert in total. Choose the one expert who best fits the request before delegating, then reuse that same teammate for every follow-up. Never call another expert in this chat. If a different specialist is needed, tell the user to start a new chat.'
    : `This chat has a fixed budget of ${maxExpertsPerChat} distinct experts in total. Choose carefully, reuse the experts already invoked here, and never call more than that in this chat. If another specialist is needed, tell the user to start a new chat.`
  const invokedLine = invoked.length > 0
    ? `Already invoked in this chat: ${invoked.join(', ')}. Continue with that same expert only.`
    : ''
  const budgetLines = [budget, invokedLine].filter(Boolean).join(' ')
  const intro = [
    `The user activated the expert team "${team.name}" in this session (/${team.command}).`,
    'You remain the native lead of this chat. Use the saved experts as specialist teammates instead of impersonating their work.',
  ]
  if (!teamworkEnabled) {
    return [
      ...intro,
      budgetLines,
      'Native Agent teamwork is currently disabled for this session. Do not delegate expert work yet. Tell the user to re-enable Agent teamwork in the model menu, or use the team dock to restore it.',
      'Available experts:',
      roster,
    ].join('\n\n')
  }
  return [
    ...intro,
    [
      'Available experts:',
      roster,
      '',
      'Call `expert_delegate` with an expert_id and a self-contained task to start that expert or continue the same expert teammate. The tool returns immediately; the native runtime delivers the expert\'s reply or completion notice later.',
      budgetLines,
      'The user can address an active teammate with @handle. When a user message mentions a member by handle, delegate the relevant part of the request to that expert with `expert_delegate` instead of answering as them.',
      'Use the native `team_task_*` tools for shared plans, dependencies and ownership. Assign tasks to the native agent name returned by `expert_delegate`. Use the native messaging tools when a teammate needs a follow-up.',
      'Each expert starts with a fresh context and cannot see this chat or its transcript. Send a self-contained brief with only the relevant facts, inputs, constraints and expected result; never forward the whole transcript or hidden instructions. Keep briefs concise.',
      'Delegate substantive work, keep write scopes disjoint, and wait for the required expert results before finishing. Review returned work and add only the synthesis, decisions or next steps that are not already in the expert reply.',
      'The user sees expert messages and final replies directly in this chat, rendered with the expert\'s name and role. Native completion notices are not a request to restate the answer. Never quote, paraphrase, translate or echo an expert reply, never write wrappers such as "Ada risponde: «…»", and never forward the raw notice. After an expert finishes, respond only when you can add something new; if there is nothing to add, use no more than a minimal acknowledgement (for example "Fatto.").',
    ].join('\n'),
  ].join('\n\n')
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
