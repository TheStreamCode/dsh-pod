import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  decodeCssEscapes, generateAvatarSvg, readAvatarFromWorkspace, sniffImage, validateImageBytes,
} from '../lib/avatars.js'
import { DEFAULTS } from '../lib/constants.js'
import { ExpertsStore } from '../lib/store.js'
import { fileURLToPath } from 'node:url'

const gazeDir = fileURLToPath(new URL('../assets/gaze-3d', import.meta.url))

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0])
const WEBP = Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'ascii')

test('default portraits are deterministic, self-contained SVG', () => {
  const first = generateAvatarSvg({ id: 'exp_123456789012', name: 'Ada Lovelace' })
  const again = generateAvatarSvg({ id: 'exp_123456789012', name: 'Ada Lovelace' })
  assert.equal(first, again)
  assert.match(first, /^<svg /)
  assert.match(first, />AL<\/text>/)
  assert.doesNotMatch(first, /<script|href=|foreignObject|onload=/i)
  assert.equal(sniffImage(Buffer.from(first)), 'image/svg+xml')
})

test('image detection relies on bytes and rejects active SVG content', () => {
  assert.equal(sniffImage(PNG), 'image/png')
  assert.equal(sniffImage(JPEG), 'image/jpeg')
  assert.equal(sniffImage(WEBP), 'image/webp')
  assert.equal(sniffImage(Buffer.from('not an image')), undefined)
  assert.equal(sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), 'image/svg+xml')
  assert.equal(sniffImage(Buffer.from('<html></html>')), undefined)
  assert.throws(() => validateImageBytes(Buffer.from('<svg><script>alert(1)</script></svg>'), DEFAULTS), /active content/)
  assert.throws(() => validateImageBytes(Buffer.from('<svg><image href="https://example.test/a.png"/></svg>'), DEFAULTS), /external resources/)
})

test('SVG styles cannot reference external resources or imports', () => {
  assert.throws(
    () => validateImageBytes(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><style>@import url(https://example.test/x.css);</style><rect width="10" height="10"/></svg>'), DEFAULTS),
    /external resources/,
  )
  assert.throws(
    () => validateImageBytes(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><style>rect{fill:url(https://example.test/x.svg#g)}</style><rect width="10" height="10"/></svg>'), DEFAULTS),
    /external resources/,
  )
  assert.equal(
    validateImageBytes(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><style>rect{fill:url(#gradient)}</style><rect width="10" height="10"/></svg>'), DEFAULTS),
    'image/svg+xml',
  )
})

test('CSS escape obfuscation cannot hide external imports or URLs', () => {
  const svg = css => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg"><style>${css}</style><rect width="10" height="10"/></svg>`)
  // Raw forms stay rejected.
  assert.throws(() => validateImageBytes(svg('@import url(https://example.test/x.css);'), DEFAULTS), /external resources/)
  assert.throws(() => validateImageBytes(svg('rect{fill:url(https://example.test/x.svg#g)}'), DEFAULTS), /external resources/)
  // The same references spelled with CSS hex escapes.
  assert.throws(() => validateImageBytes(svg(String.raw`@\69 mport url(https://example.test/x.css);`), DEFAULTS), /external resources/)
  assert.throws(() => validateImageBytes(svg(String.raw`@\69 mport "https://example.test/x.css";`), DEFAULTS), /external resources/)
  assert.throws(() => validateImageBytes(svg(String.raw`@\49 MPORT url(//example.test/x.css);`), DEFAULTS), /external resources/)
  assert.throws(() => validateImageBytes(svg(String.raw`rect{fill:url(\68 ttps://example.test/x.svg#g)}`), DEFAULTS), /external resources/)
  assert.throws(() => validateImageBytes(svg(String.raw`rect{fill:url(\2f \2f example.test/x.svg#g)}`), DEFAULTS), /external resources/)

  // Decoding must not reject an escaped local fragment reference.
  assert.equal(validateImageBytes(svg(String.raw`rect{fill:url(\23 gradient)}`), DEFAULTS), 'image/svg+xml')

  assert.equal(decodeCssEscapes(String.raw`@\69 mport`), '@import')
  assert.equal(decodeCssEscapes(String.raw`url(\68 ttps://evil.test/x)`), 'url(https://evil.test/x)')
  assert.equal(decodeCssEscapes(String.raw`\2f \2f evil.test`), '//evil.test')
  assert.equal(decodeCssEscapes('a\\\nb'), 'ab')
})

test('stored avatar lookups reject path-like extensions', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-experts-asset-'))
  try {
    const store = new ExpertsStore({ rootDir: root, logger: { warn() {} } })
    const assetId = 'a'.repeat(64)
    await writeFile(join(root, 'assets', `${assetId}.svg`), '<svg/>')
    assert.deepEqual(await store.readAsset({ assetId, ext: 'svg' }), Buffer.from('<svg/>'))
    assert.equal(await store.readAsset({ assetId, ext: '..\\..\\secret' }), undefined)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('workspace import follows real paths and refuses escapes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-experts-avatar-'))
  const outside = await mkdtemp(join(tmpdir(), 'dsh-experts-outside-'))
  try {
    await writeFile(join(root, 'portrait.png'), PNG)
    await writeFile(join(outside, 'secret.png'), PNG)
    const bytes = await readAvatarFromWorkspace('portrait.png', root, DEFAULTS.maxRasterBytes)
    assert.deepEqual(bytes, PNG)
    await assert.rejects(() => readAvatarFromWorkspace('../' + outside.split(/[\\/]/).pop() + '/secret.png', root, DEFAULTS.maxRasterBytes), /inside the current workspace/)
    await assert.rejects(() => readAvatarFromWorkspace(join(outside, 'secret.png'), root, DEFAULTS.maxRasterBytes), /inside the current workspace/)
  } finally {
    await rm(root, { recursive: true, force: true })
    await rm(outside, { recursive: true, force: true })
  }
})

test('bundled Gaze 3D pack is animated, transparent, local and CC0', async () => {
  const manifest = JSON.parse(await readFile(join(gazeDir, 'manifest.json'), 'utf8'))
  assert.equal(manifest.style, 'Gaze 3D')
  assert.equal(manifest.license, 'CC0 1.0')
  assert.equal(manifest.animated, true)
  assert.equal(manifest.background, 'transparent')
  assert.equal(manifest.frames, 0)
  assert.equal(manifest.items.length, 32)
  for (const item of manifest.items) {
    const bytes = await readFile(join(gazeDir, item.file))
    assert.equal(validateImageBytes(bytes, DEFAULTS), 'image/svg+xml')
    const svg = bytes.toString('utf8')
    assert.match(svg, /@keyframes/)
    assert.match(svg, /prefers-reduced-motion/)
    assert.match(svg, /Gaze 3D/)
    assert.doesNotMatch(svg, /<rect[^>]+width="100"[^>]+height="100"[^>]+fill="(?!none)/)
    assert.doesNotMatch(svg, /<image\b|<script\b|foreignObject/)
  }
})
