import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (file) => readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n')
const pkg = JSON.parse(read('package.json'))
const REPO = 'TheStreamCode/dsh-pod'

assert.equal(pkg.name, '@thestreamcode/dsh-pod')
assert.match(pkg.version, /^\d+\.\d+\.\d+$/, 'package version is semver')
assert.ok(read('CHANGELOG.md').includes(`## [${pkg.version}]`), 'the changelog documents this version')
assert.equal(pkg.type, 'module')
assert.equal(pkg.license, 'MIT')
assert.equal(pkg.author, 'Michael Gasperini')
assert.equal('private' in pkg, false, 'publishable package')
assert.match(pkg.description, /^Pod: Experts for DeepSeek Harness\./)
assert.equal(pkg.engines?.node, '>=24')
assert.equal(pkg.engines?.dsh, '^0.4.0-rc.1')
assert.equal(pkg.publishConfig?.access, 'public')
assert.equal(pkg.repository?.url, `git+https://github.com/${REPO}.git`)
assert.equal(pkg.bugs?.url, `https://github.com/${REPO}/issues`)
assert.equal(pkg.homepage, `https://github.com/${REPO}#readme`)
assert.equal(pkg.scripts?.test, 'node --test')
assert.equal(pkg.scripts?.check, 'node scripts/check.mjs')
assert.equal(pkg.scripts?.validate, 'node scripts/check.mjs && node --test')
assert.equal('dependencies' in pkg, false, 'no runtime dependencies')
assert.equal('optionalDependencies' in pkg, false)
assert.equal('peerDependencies' in pkg, false)
assert.equal('devDependencies' in pkg, false)
for (const keyword of ['deepseek-harness', 'dsh', 'dsh-plugin', 'pod', 'experts', 'agent-teams']) {
  assert.ok(pkg.keywords?.includes(keyword), `keyword ${keyword}`)
}

assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml')
assert.equal(pkg.dsh?.client?.platform, 'web')
assert.equal(pkg.dsh?.client?.immediately, undefined, 'client bundle is not stage-one prefetched')
assert.deepEqual(pkg.dsh?.client?.inject, [
  '@deepseek-ai/dsh-client-ui-renderer',
  '@deepseek-ai/dsh-client-ui-layout',
  '@deepseek-ai/dsh-client-ui-sidebar',
  '@deepseek-ai/dsh-client-ui-conversation',
  '@deepseek-ai/dsh-client-ui-chat',
  '@deepseek-ai/dsh-client-ui-workspace',
  '@deepseek-ai/dsh-client-locale',
], 'Pod client inject list is preserved')

assert.deepEqual(pkg.exports, {
  '.': './index.js',
  './client': './client.js',
  './locale/*.json': './locale/*.json',
  './icon': './icon.svg',
  './package.json': './package.json',
})
for (const [subpath, target] of Object.entries(pkg.exports)) {
  if (subpath.includes('*')) {
    const dir = path.dirname(target)
    assert.ok(existsSync(path.join(ROOT, dir)), `export directory ${dir}`)
    assert.ok(readdirSync(path.join(ROOT, dir)).some((name) => name.endsWith(path.extname(target))), `export files for ${subpath}`)
  } else {
    assert.ok(existsSync(path.join(ROOT, target)), `export ${subpath} -> ${target}`)
  }
}

const requiredFiles = [
  'index.js', 'client.js', 'icon.svg', 'package.json', 'cordis.patch.yml',
  'lib/avatars.js', 'lib/constants.js', 'lib/errors.js', 'lib/gaze-3d.js', 'lib/models.js', 'lib/prompts.js',
  'lib/routes.js', 'lib/service.js', 'lib/store.js', 'lib/tools.js', 'lib/validation.js',
  'locale/en.json', 'docs/DETAIL.md', 'assets/cover.webp', 'assets/gaze-3d/manifest.json',
  'README.md', 'LICENSE', 'CONTRIBUTING.md', 'SECURITY.md', 'CHANGELOG.md',
  'scripts/check.mjs', 'tests/helpers.mjs', 'tests/avatars.test.mjs', 'tests/client.test.mjs',
  'tests/direct.test.mjs', 'tests/service.test.mjs',
  '.github/workflows/ci.yml', '.github/workflows/publish.yml',
  '.github/ISSUE_TEMPLATE/bug_report.yml', '.github/PULL_REQUEST_TEMPLATE.md',
]
for (const file of requiredFiles) assert.ok(existsSync(path.join(ROOT, file)), `required file ${file}`)
assert.equal(existsSync(path.join(ROOT, 'test')), false, 'old test directory is gone')

for (const entry of [
  'index.js', 'client.js', 'lib/*.js', 'cordis.patch.yml', 'locale/*.json', 'docs', 'icon.svg',
  'assets/cover.webp', 'assets/gaze-3d', 'scripts', 'tests', '.github',
  'CONTRIBUTING.md', 'CHANGELOG.md', 'SECURITY.md', 'LICENSE', 'README.md',
]) {
  assert.ok(pkg.files.includes(entry), `npm tarball includes ${entry}`)
}
assert.equal(pkg.files.includes('test'), false, 'no stale test path in package files')
assert.equal(pkg.files.some((entry) => entry === 'test' || entry.startsWith('test/')), false, 'no stale test/ path in package files')
for (const entry of pkg.files) {
  if (entry.includes('*')) {
    const dir = path.dirname(entry)
    const ext = path.extname(entry)
    assert.ok(existsSync(path.join(ROOT, dir)), `packaged directory ${dir}`)
    assert.ok(readdirSync(path.join(ROOT, dir)).some((name) => name.endsWith(ext)), `packaged files in ${dir}`)
  } else {
    const target = path.join(ROOT, entry)
    assert.ok(existsSync(target), `packaged entry ${entry}`)
    if (statSync(target).isDirectory()) assert.ok(readdirSync(target).length > 0, `packaged directory ${entry} is not empty`)
  }
}

function walk(relative) {
  const out = []
  for (const item of readdirSync(path.join(ROOT, relative), { withFileTypes: true })) {
    const next = `${relative}/${item.name}`
    if (item.isDirectory()) out.push(...walk(next))
    else if (item.name.endsWith('.js') || item.name.endsWith('.mjs')) out.push(next)
  }
  return out
}

assert.deepEqual(readdirSync(path.join(ROOT, 'tests')).sort(), [
  'avatars.test.mjs', 'client.test.mjs', 'direct.test.mjs', 'helpers.mjs', 'service.test.mjs',
], 'standard tests layout')
for (const file of ['index.js', 'client.js', 'scripts/check.mjs', ...walk('lib'), ...walk('tests')]) {
  const check = spawnSync(process.execPath, ['--check', path.join(ROOT, file)], { encoding: 'utf8' })
  assert.equal(check.status, 0, `${file} syntax: ${check.stderr}`)
}

const constants = await import(pathToFileURL(path.join(ROOT, 'lib/constants.js')).href)
assert.equal(constants.ROUTE_PREFIX, '/api/dsh-experts')
assert.equal(constants.TOOL_ADMIN, 'experts')
assert.equal(constants.TOOL_DELEGATE, 'expert_delegate')
assert.equal(constants.TOOL_MEMORY, 'expert_memory')
assert.equal(constants.DEFAULTS.storageDirectory, 'dsh-experts')
assert.equal(constants.DEFAULTS.spawnProvider, 'spawn')
assert.equal('maxExperts' in constants.DEFAULTS, false, 'expert library size is not configurable')
assert.equal('maxTeams' in constants.DEFAULTS, false, 'team library size is not configurable')
assert.equal('maxTeamMembers' in constants.DEFAULTS, false, 'team size is not configurable')
assert.deepEqual(constants.HARD_LIMITS, { maxExperts: 30, maxTeams: 5, maxTeamMembers: 6, maxActiveExperts: 1 })
assert.equal(constants.DEFAULTS.maxInstructionsChars, 12000)
assert.equal(constants.DEFAULTS.maxMemoryNotes, 50)
assert.equal(constants.DEFAULTS.maxMemoryChars, 500)
assert.equal(constants.DEFAULTS.maxSvgBytes, 256 * 1024)
assert.equal(constants.DEFAULTS.maxRasterBytes, 2 * 1024 * 1024)
assert.equal(constants.DEFAULTS.maxJsonBytes, 256 * 1024)
assert.equal(constants.RESERVED_COMMANDS.has('experts'), true)

const gaze = await import(pathToFileURL(path.join(ROOT, 'lib/gaze-3d.js')).href)
assert.equal(gaze.GAZE_PACK_SIZE, 32)
assert.equal(gaze.GAZE_PACK_SOURCE, 'https://www.dicebear.com/styles/gaze-3d/')
assert.equal(gaze.GAZE_PACK_LICENSE, 'CC0 1.0')
const manifest = JSON.parse(read('assets/gaze-3d/manifest.json'))
assert.equal(manifest.style, 'Gaze 3D')
assert.equal(manifest.creator, 'DiceBear')
assert.equal(manifest.source, gaze.GAZE_PACK_SOURCE)
assert.equal(manifest.license, 'CC0 1.0')
assert.equal(manifest.licenseUrl, 'https://creativecommons.org/publicdomain/zero/1.0/')
assert.equal(manifest.animated, true)
assert.equal(manifest.background, 'transparent')
assert.equal(manifest.api, 'https://api.dicebear.com/11.x/gaze-3d/svg')
assert.equal(manifest.query?.animation, 'true')
assert.equal(manifest.items.length, gaze.GAZE_PACK_SIZE)
const gazeFiles = readdirSync(path.join(ROOT, 'assets/gaze-3d')).filter((name) => name.endsWith('.svg')).sort()
assert.equal(gazeFiles.length, gaze.GAZE_PACK_SIZE, '32 Gaze 3D SVGs are bundled')
manifest.items.forEach((item, index) => {
  assert.equal(item.index, index)
  assert.equal(item.seed, `crew-${String(index + 1).padStart(2, '0')}`)
  assert.equal(item.file, `gaze-3d-${String(index + 1).padStart(2, '0')}.svg`)
  assert.equal(statSync(path.join(ROOT, 'assets/gaze-3d', item.file)).size, item.bytes, `manifest bytes for ${item.file}`)
})

const patch = read('cordis.patch.yml')
assert.match(patch, /^- insert:\s*$/m)
assert.match(patch, /^\s+- id: dsh-experts\s*$/m)
assert.match(patch, /^\s+name: '@thestreamcode\/dsh-pod'\s*$/m)
assert.match(patch, /^\s+config: \{\}\s*$/m)

const locale = JSON.parse(read('locale/en.json'))
assert.equal(locale.meta?.title, 'Pod')
assert.match(locale.meta.description, /^Pod: Experts for DeepSeek Harness\./)
assert.equal(locale.meta.detail, 'docs/DETAIL.md')
assert.ok(existsSync(path.join(ROOT, locale.meta.detail)), 'locale detail document exists')

const indexSource = read('index.js')
assert.match(indexSource, /export const inject = \['tools', 'systemPrompt', 'webServer', 'llm', 'commands'\]/)
assert.ok(indexSource.includes("join(resolveHome(), 'storages', limits.storageDirectory)"), 'store stays under DSH_HOME/storages')
assert.ok(indexSource.includes('...HARD_LIMITS'), 'hard limits are applied by the host')
assert.equal(indexSource.includes('maxTeamMembers: positiveInt'), false, 'team size cannot be overridden by config')
assert.equal(indexSource.includes('maxExperts: positiveInt'), false, 'expert library size cannot be overridden by config')
assert.equal(indexSource.includes('maxTeams: positiveInt'), false, 'team library size cannot be overridden by config')

const toolsSource = read('lib/tools.js')
assert.ok(toolsSource.includes('name: TOOL_ADMIN'))
assert.ok(toolsSource.includes('name: TOOL_DELEGATE'))
assert.ok(toolsSource.includes('name: TOOL_MEMORY'))
assert.ok(toolsSource.includes('fresh conversation with only the brief'))

const serviceSource = read('lib/service.js')
assert.ok(serviceSource.includes('startActivation'), 'delegation uses native subagent activation')
assert.ok(serviceSource.includes('provider: this.limits.spawnProvider'), 'delegation uses the fresh spawn provider')
assert.ok(serviceSource.includes("delivery: 'parent'"))
assert.ok(serviceSource.includes("deny: [TOOL_ADMIN, TOOL_DELEGATE]"), 'experts cannot manage the roster or delegate')
assert.ok(serviceSource.includes('schedule.create'), 'routines use the native schedule service')
assert.ok(serviceSource.includes('environments.mainDirectory') && serviceSource.includes('environments.get'), 'workspace resolution uses DSH 0.4 environments')
assert.equal(serviceSource.includes('workspace.path'), false, 'workspace resolution does not read removed Workspace.path')

const promptsSource = read('lib/prompts.js')
assert.ok(promptsSource.includes('fresh context and cannot see this chat or its transcript'))
assert.ok(promptsSource.includes('Never quote, paraphrase, translate or echo an expert reply'))
assert.ok(promptsSource.includes('minimal acknowledgement'))
assert.ok(promptsSource.includes('expert_memory'))

const storeSource = read('lib/store.js')
assert.ok(storeSource.includes("'store.json'"))
assert.ok(storeSource.includes('.corrupt-'))
assert.ok(storeSource.includes('writeFile(temp, body'))

const routesSource = read('lib/routes.js')
assert.ok(routesSource.includes("peer?.principal?.kind !== 'owner'"), 'all routes are owner-only')
assert.ok(routesSource.includes("'owner-only'"))
assert.ok(routesSource.includes("'Cache-Control': 'no-store'"))
assert.ok(routesSource.includes('Content-Security-Policy'))
assert.ok(routesSource.includes('x-content-type-options') || routesSource.includes('X-Content-Type-Options'))

const avatarsSource = read('lib/avatars.js')
assert.ok(avatarsSource.includes('unsafe-svg'))
assert.ok(avatarsSource.includes('external resources'))
const modelsSource = read('lib/models.js')
assert.ok(modelsSource.includes('isModelInCatalog'))
assert.ok(modelsSource.includes('allowedRoutes'))

const client = read('client.js')
assert.equal((client.match(/window\.__ModuleLoader__\.load\(/g) ?? []).length, 1)
assert.ok(client.includes("ctx.inject(['inputTriggers']"), 'mention sources wait for the optional input trigger service')
assert.ok(client.includes("id: '@thestreamcode/dsh-pod'"))
assert.ok(client.includes("const API_BASE = 'api/dsh-experts'"))
assert.ok(client.includes("'page.nav': 'Pod'"))
assert.ok(client.includes("'page.title': 'Pod'"))
for (const slot of ['sidebar.panellist', 'main', 'conversation.input.dock', 'conversation.chat.node', 'conversation.chat.assistant-actions']) {
  assert.ok(client.includes(`'${slot}'`), `client registers ${slot}`)
}
assert.ok(client.includes("id: 'experts'"))
assert.ok(client.includes("key: 'experts'"))
assert.ok(client.includes("id: 'experts-team'"))
assert.ok(client.includes("key: 'expert-message'"))
assert.ok(client.includes("prompt: '/experts '"))
assert.ok(client.includes('expert-'))
assert.equal(client.includes('function TeamPicker'), false, 'dock picker is removed')
assert.ok(client.includes('function createTeamMentionSource()'), 'teams are selected through @ mentions')
assert.equal(/from ['"]@deepseek-ai\//.test(client), false, 'no direct Harness package imports')
assert.equal(/require\(['"]@deepseek-ai\//.test(client), false, 'no direct Harness package requires')
assert.equal((client.match(/\bfetch\s*\(/g) ?? []).length, 2, 'only same-origin API and avatar fetches')
assert.ok(client.includes('fetch(apiUrl(path), init)'))
assert.ok(client.includes("fetch(resolveUrl(url), { credentials: 'same-origin' })"))
assert.equal(/fetch\(\s*['"`]https?:/.test(client), false, 'no external fetch')

const serverSource = ['index.js', ...walk('lib')].map(read).join('\n')
assert.equal(/\bfetch\s*\(/.test(serverSource), false, 'Host has no built-in network client')
assert.equal(/from ['"]node:(?:https?|net|tls|dns|dgram|child_process)['"]/.test(serverSource), false, 'Host imports no network or process modules')
assert.equal(/\b(?:axios|undici|node-fetch|got)['"]/.test(serverSource), false, 'Host uses no HTTP client package')
assert.equal(/\brequire\s*\(/.test(serverSource), false, 'Host is plain ESM')
assert.equal(/from ['"](?!\.\/|node:)/.test(serverSource), false, 'Host imports only local files and node: built-ins')

const readme = read('README.md')
assert.match(readme, /^# Pod: Experts for DeepSeek Harness$/m)
for (const badge of [
  '[![CI](https://github.com/TheStreamCode/dsh-pod/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/TheStreamCode/dsh-pod/actions/workflows/ci.yml)',
  '[![npm](https://img.shields.io/npm/v/@thestreamcode/dsh-pod)](https://www.npmjs.com/package/@thestreamcode/dsh-pod)',
  '[![License: MIT](https://img.shields.io/badge/license-MIT-4d6bfe.svg)](LICENSE)',
]) {
  assert.ok(readme.includes(badge), `README badge: ${badge}`)
}
assert.ok(readme.includes('![Pod cover: a pixel-art whale carrying three Gaze 3D Pod members in lilac, peach and green](assets/cover.webp)'), 'README cover image')
for (const link of ['CONTRIBUTING.md', 'CHANGELOG.md', 'SECURITY.md', 'LICENSE', 'docs/DETAIL.md', 'assets/cover.webp', 'assets/gaze-3d/manifest.json']) {
  assert.ok(readme.includes(link), `README links ${link}`)
}
assert.match(readme, /unofficial community plugin/i)
for (const heading of ['Install', 'Quick start', 'Features', 'Requirements and compatibility', 'Configuration', 'Privacy and security', 'Troubleshooting', 'Development', 'Support', 'Contributing', 'License']) {
  assert.ok(readme.includes(`## ${heading}`), `README section: ${heading}`)
}
assert.ok(readme.includes('Maintained by Michael Gasperini (Mikesoft).'), 'README maintainer footer')
const readmeWords = readme.replace(/```[\s\S]*?```/g, ' ').split(/\s+/).filter(Boolean).length
assert.ok(readmeWords <= 1200, `README length ${readmeWords} words within the 1200-word plugin limit`)
assert.equal(read('.github/CODEOWNERS').trim(), '* @TheStreamCode')
const docs = readme + '\n' + read('docs/DETAIL.md')
for (const phrase of [
  'DSH `0.4.0-rc.1` Web, Windows 11',
  '$DSH_HOME/storages/dsh-experts/',
  'Node.js 24',
  '^0.4.0-rc.1',
  'no built-in network client',
  'fresh `spawn`',
  'expert_delegate',
  'expert_memory',
  '/experts',
  '/growth-team',
  'Generate another',
  'CC0 1.0',
  'live npm reinstall',
  'on-demand registry check, not a background auto-install',
  '**Versions**',
  'https://github.com/TheStreamCode/dsh-translator',
  'https://github.com/TheStreamCode/dsh-search',
  'https://github.com/TheStreamCode/dsh-memory',
  'https://github.com/TheStreamCode/dsh-prompt-enhancer',
  'https://github.com/TheStreamCode/dsh-muse-code',
  'https://github.com/TheStreamCode/deepseek-harness-theme-abyssal-whale',
  'at most 6 experts',
  'five specialists plus one leader',
  'at most 30 experts',
  '5 teams',
  'only one expert can be active at a time',
  'choose the team leader',
  'crown icon',
]) {
  assert.ok(docs.includes(phrase), `README or DETAIL covers: ${phrase}`)
}
for (const file of ['CODE_OF_CONDUCT.md', 'SUPPORT.md', 'AGENTS.md', 'TRADEMARKS.md', '.editorconfig', '.github/FUNDING.yml', '.github/ISSUE_TEMPLATE/feature_request.yml']) {
  assert.ok(existsSync(path.join(ROOT, file)), `standard file ${file}`)
}

const changelog = read('CHANGELOG.md')
assert.match(changelog, /^# Changelog\n/)
assert.ok(changelog.includes('[Keep a Changelog](https://keepachangelog.com/en/1.1.0/)'))
assert.ok(changelog.includes('[Semantic Versioning](https://semver.org/)'))
assert.match(changelog, /^## \[1\.2\.0\] - 2026-12-20$/m)
assert.match(changelog, /^## \[1\.4\.0\] - 2026-12-20$/m)
assert.match(changelog, /^## \[1\.4\.1\] - 2026-12-20$/m)
assert.match(changelog, /^## \[1\.3\.0\] - 2026-12-20$/m)
assert.match(changelog, /^## \[1\.1\.0\] - 2026-12-20$/m)
assert.match(changelog, /^## \[1\.0\.1\] - 2026-12-20$/m)
assert.match(changelog, /^## \[1\.0\.0\] - 2026-12-19$/m)
assert.ok(changelog.includes(`## [${pkg.version}]`), 'changelog has the current version')

const detail = read('docs/DETAIL.md')
assert.match(detail, /^# Pod: Experts for DeepSeek Harness$/m)
assert.ok(detail.includes('$DSH_HOME/storages/dsh-experts/'))

const contributing = read('CONTRIBUTING.md')
for (const phrase of [
  'no runtime dependencies', 'fresh `spawn`', 'private memory belongs to direct expert chats only',
  'AI drafts are returned to the editor and saved only when the user confirms', 'only fire while DSH is running',
  '$DSH_HOME/storages/dsh-experts/', 'assets/gaze-3d/manifest.json',
]) {
  assert.ok(contributing.includes(phrase), `CONTRIBUTING covers: ${phrase}`)
}
const security = read('SECURITY.md')
for (const phrase of [
  'no runtime dependencies', 'no built-in network client', 'owner principal', 'CC0 DiceBear pack',
  '$DSH_HOME/storages/dsh-experts/', 'saved only when you confirm the form', 'unencrypted',
]) {
  assert.ok(security.includes(phrase), `SECURITY covers: ${phrase}`)
}

const workflow = read('.github/workflows/ci.yml')
assert.match(workflow, /permissions:\s*\n\s+contents: read/)
assert.match(workflow, /node-version: '24'/)
assert.match(workflow, /node scripts\/check\.mjs/)
assert.match(workflow, /node --test/)
const publishWorkflow = read('.github/workflows/publish.yml')
assert.match(publishWorkflow, /permissions:\s*\n\s+contents: read\n\s+id-token: write/)
assert.match(publishWorkflow, /node-version: '24'/)
assert.ok(publishWorkflow.includes('npm@12.2.3'))
assert.ok(publishWorkflow.includes('expected="v"+pkg.version'))
assert.ok(publishWorkflow.includes('npm view "@thestreamcode/dsh-pod@${VERSION}"'))
assert.ok(publishWorkflow.includes('npm publish --access public --provenance'))
assert.ok(publishWorkflow.includes('node scripts/check.mjs'))
assert.ok(publishWorkflow.includes('node --test'))
assert.equal(/NODE_AUTH_TOKEN|NPM_TOKEN|_authToken|registry-url/.test(publishWorkflow), false, 'trusted publishing only, no npm token')

const prTemplate = read('.github/PULL_REQUEST_TEMPLATE.md')
assert.ok(prTemplate.includes('npm run validate'))
assert.ok(prTemplate.includes('CHANGELOG.md'))
assert.ok(prTemplate.includes('memory notes'))
const issueTemplate = read('.github/ISSUE_TEMPLATE/bug_report.yml')
assert.ok(issueTemplate.includes('Pod'))
assert.ok(issueTemplate.includes('synthetic'))

const license = read('LICENSE')
assert.match(license, /^MIT License\n\nCopyright \(c\) 2026 Michael Gasperini \(Mikesoft\)\n/)
// These two scaffolding files stay in the repository but npm does not pack them,
// so the same checks must still pass from an unpacked release tarball without them.
if (existsSync(path.join(ROOT, '.gitattributes'))) {
  assert.equal(read('.gitattributes'), '* text=auto eol=lf\n')
}
if (existsSync(path.join(ROOT, '.gitignore'))) {
  assert.ok(read('.gitignore').includes('node_modules/'))
  assert.ok(read('.gitignore').includes('*.tgz'))
}

const secretPatterns = [
  new RegExp(['npm', '_[A-Za-z0-9]{20,}'].join('')),
  new RegExp(['ghp', '_[A-Za-z0-9]{20,}'].join('')),
  new RegExp(['github', '_pat_[A-Za-z0-9_]{20,}'].join('')),
  new RegExp(['sk', '-[A-Za-z0-9_-]{20,}'].join('')),
  new RegExp(['BEGIN ', '(?:RSA |EC |OPENSSH )?PRIVATE KEY'].join('')),
  new RegExp(['NODE', '_AUTH_TOKEN'].join('')),
  new RegExp(['NPM', '_TOKEN'].join('')),
  new RegExp(['_auth', 'Token'].join('')),
]
// The checker itself is excluded from the scan because it contains the detector patterns above.
const scanFiles = [
  'package.json', 'index.js', 'client.js', 'cordis.patch.yml', 'locale/en.json',
  'README.md', 'CONTRIBUTING.md', 'SECURITY.md', 'CHANGELOG.md', 'docs/DETAIL.md',
  '.gitignore', '.gitattributes', '.github/workflows/ci.yml', '.github/workflows/publish.yml',
  '.github/ISSUE_TEMPLATE/bug_report.yml', '.github/PULL_REQUEST_TEMPLATE.md',
  ...walk('lib'), ...walk('tests'),
]
for (const file of scanFiles.filter((entry) => existsSync(path.join(ROOT, entry)))) {
  const text = read(file)
  for (const pattern of secretPatterns) {
    assert.equal(pattern.test(text), false, `no credential-like value in ${file}`)
  }
}

console.log(`Manifest OK: ${pkg.name}@${pkg.version}, DSH ${pkg.engines.dsh}`)
console.log(`Checked ${requiredFiles.length} required files, ${pkg.files.length} package entries and ${gazeFiles.length} Gaze 3D assets.`)
