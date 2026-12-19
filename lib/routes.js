import { createHash } from 'node:crypto'
import { ROUTE_PREFIX } from './constants.js'
import { ExpertsError } from './errors.js'
import { listModelCatalog } from './models.js'

function sendJson(res, status, payload, extraHeaders = {}) {
  if (res.writableEnded) return
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  })
  res.end(body)
}

function sendError(res, status, code, message, extraHeaders = {}) {
  sendJson(res, status, { ok: false, error: code, message }, extraHeaders)
}

function readBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'])
    if (Number.isFinite(declared) && declared > maxBytes) {
      req.resume()
      reject(new ExpertsError('body-too-large', 'The request body is too large.', 413))
      return
    }
    let size = 0
    let tooLarge = false
    const chunks = []
    req.on('data', chunk => {
      size += chunk.length
      if (size > maxBytes) {
        tooLarge = true
        chunks.length = 0
        return
      }
      if (!tooLarge) chunks.push(chunk)
    })
    req.on('end', () => {
      if (tooLarge) reject(new ExpertsError('body-too-large', 'The request body is too large.', 413))
      else resolve(Buffer.concat(chunks))
    })
    req.on('error', () => reject(new ExpertsError('body-read-failed', 'The request body could not be read.')))
  })
}

async function readJson(req, maxBytes) {
  const bytes = await readBody(req, maxBytes)
  if (bytes.length === 0) return {}
  try {
    return JSON.parse(bytes.toString('utf8'))
  } catch {
    throw new ExpertsError('invalid-json', 'The request body must be valid JSON.')
  }
}

function decodeSegments(rest) {
  return rest.split('/').filter(Boolean).map(part => {
    try { return decodeURIComponent(part) } catch { return part }
  })
}

export function createRoutes({ ctx, service, limits }) {
  function sendAvatar(req, res, bytes, mime) {
    const etag = `"${createHash('sha1').update(bytes).digest('hex')}"`
    const common = {
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'ETag': etag,
    }
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, common)
      res.end()
      return
    }
    if (mime === 'image/svg+xml') {
      // The browser fetches these bytes and builds an image-only Blob URL.
      // Serving SVG as text keeps direct navigation from executing it.
      res.writeHead(200, {
        ...common,
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': 'inline; filename="avatar.svg.txt"',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      })
      res.end(bytes)
      return
    }
    res.writeHead(200, {
      ...common,
      'Content-Type': mime,
      'Content-Length': bytes.length,
      'Content-Disposition': 'inline; filename="avatar"',
    })
    res.end(bytes)
  }

  return async function handle(req, res, peer) {
    if (peer?.principal?.kind !== 'owner') {
      sendError(res, 403, 'owner-only', 'The Experts library is available only to the owner of this DSH Host.')
      return
    }
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (!url.pathname.startsWith(ROUTE_PREFIX)) {
      sendError(res, 404, 'not-found', 'Not found.')
      return
    }
    const parts = decodeSegments(url.pathname.slice(ROUTE_PREFIX.length).replace(/^\/+|\/+$/g, ''))
    const method = req.method ?? 'GET'
    try {
      if (parts.length === 1 && parts[0] === 'catalog' && method === 'GET') {
        sendJson(res, 200, { ok: true, ...service.catalog() })
        return
      }
      if (parts.length === 1 && parts[0] === 'models' && method === 'GET') {
        const llm = ctx.get('llm')
        if (!llm) {
          sendJson(res, 200, { ok: true, groups: [], failures: [{ provider: '*', name: 'Models', message: 'Model listing is not available in this DSH composition.' }] })
          return
        }
        sendJson(res, 200, { ok: true, ...(await listModelCatalog(llm)) })
        return
      }
      if (parts.length === 2 && parts[0] === 'gaze-3d' && method === 'GET') {
        const variant = Number(parts[1])
        const avatar = await service.gazeAvatarBytes(variant)
        sendAvatar(req, res, avatar.bytes, avatar.mime)
        return
      }
      if (parts[0] === 'experts') {
        if (parts.length === 1 && method === 'POST') {
          const body = await readJson(req, limits.maxJsonBytes)
          const expert = await service.saveExpert(body)
          sendJson(res, 200, { ok: true, expert })
          return
        }
        if (parts.length === 2 && parts[1] === 'generate' && method === 'POST') {
          const body = await readJson(req, limits.maxJsonBytes)
          if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ExpertsError('invalid-body', 'Request body must be a JSON object.')
          sendJson(res, 200, { ok: true, ...(await service.generateExpertDraft(body)) })
          return
        }
        if (parts.length === 2 && parts[1]) {
          const id = parts[1]
          if (method === 'PATCH') {
            const body = await readJson(req, limits.maxJsonBytes)
            if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ExpertsError('invalid-body', 'Request body must be a JSON object.')
            const expert = await service.saveExpert({ ...body, id })
            sendJson(res, 200, { ok: true, expert })
            return
          }
          if (method === 'DELETE') {
            sendJson(res, 200, { ok: true, ...(await service.deleteExpert(id)) })
            return
          }
          if (method === 'GET') {
            sendJson(res, 200, { ok: true, expert: await service.expertDetail(id) })
            return
          }
        }
        if (parts.length === 3 && parts[1] && parts[2] === 'avatar') {
          const id = parts[1]
          if (method === 'GET') {
            const avatar = await service.expertAvatarBytes(id)
            sendAvatar(req, res, avatar.bytes, avatar.mime)
            return
          }
          if (method === 'PUT') {
            const bytes = await readBody(req, limits.maxRasterBytes)
            const expert = await service.setExpertAvatar(id, bytes, 'upload')
            sendJson(res, 200, { ok: true, expert })
            return
          }
          if (method === 'DELETE') {
            const expert = await service.resetExpertAvatar(id)
            sendJson(res, 200, { ok: true, expert })
            return
          }
        }
        if (parts.length === 3 && parts[1] && parts[2] === 'chat' && method === 'POST') {
          const body = await readJson(req, limits.maxJsonBytes)
          if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ExpertsError('invalid-body', 'Request body must be a JSON object.')
          const result = await service.openDirectChat(parts[1], body)
          sendJson(res, 200, { ok: true, ...result })
          return
        }
        if (parts.length >= 3 && parts[1] && parts[2] === 'routines') {
          const id = parts[1]
          if (parts.length === 3 && method === 'GET') {
            sendJson(res, 200, { ok: true, routines: await service.listRoutines(id), available: typeof ctx.get?.('schedule')?.create === 'function' })
            return
          }
          if (parts.length === 3 && method === 'POST') {
            const body = await readJson(req, limits.maxJsonBytes)
            if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ExpertsError('invalid-body', 'Request body must be a JSON object.')
            sendJson(res, 200, { ok: true, routine: await service.createRoutine(id, body) })
            return
          }
          if (parts.length === 4 && parts[3]) {
            const routineId = parts[3]
            if (method === 'PATCH') {
              const body = await readJson(req, limits.maxJsonBytes)
              if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ExpertsError('invalid-body', 'Request body must be a JSON object.')
              sendJson(res, 200, { ok: true, routine: await service.updateRoutine(id, routineId, body) })
              return
            }
            if (method === 'DELETE') {
              sendJson(res, 200, { ok: true, ...(await service.deleteRoutine(id, routineId)) })
              return
            }
          }
          if (parts.length === 5 && parts[3] && parts[4] === 'run' && method === 'POST') {
            sendJson(res, 200, { ok: true, routine: await service.runRoutine(id, parts[3]) })
            return
          }
        }
        if (parts.length >= 3 && parts[1] && parts[2] === 'memory') {
          const id = parts[1]
          if (parts.length === 3 && method === 'GET') {
            sendJson(res, 200, { ok: true, notes: await service.listMemory(id) })
            return
          }
          if (parts.length === 3 && method === 'POST') {
            const body = await readJson(req, limits.maxJsonBytes)
            if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ExpertsError('invalid-body', 'Request body must be a JSON object.')
            const result = await service.rememberMemory(id, body.text)
            sendJson(res, 200, { ok: true, ...result })
            return
          }
          if (parts.length === 4 && parts[3]) {
            if (method === 'PATCH') {
              const body = await readJson(req, limits.maxJsonBytes)
              if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ExpertsError('invalid-body', 'Request body must be a JSON object.')
              const result = await service.updateMemory(id, parts[3], body.text)
              sendJson(res, 200, { ok: true, ...result })
              return
            }
            if (method === 'DELETE') {
              const result = await service.forgetMemory(id, parts[3])
              sendJson(res, 200, { ok: true, ...result })
              return
            }
          }
        }
      }
      if (parts[0] === 'teams') {
        if (parts.length === 1 && method === 'POST') {
          const body = await readJson(req, limits.maxJsonBytes)
          const team = await service.saveTeam(body)
          sendJson(res, 200, { ok: true, team })
          return
        }
        if (parts.length === 2 && parts[1]) {
          const id = parts[1]
          if (method === 'PATCH') {
            const body = await readJson(req, limits.maxJsonBytes)
            if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ExpertsError('invalid-body', 'Request body must be a JSON object.')
            const team = await service.saveTeam({ ...body, id })
            sendJson(res, 200, { ok: true, team })
            return
          }
          if (method === 'DELETE') {
            sendJson(res, 200, { ok: true, ...(await service.deleteTeam(id)) })
            return
          }
        }
      }
      if (parts[0] === 'sessions' && parts[1]) {
        const sessionId = parts[1]
        if (parts.length === 2 && method === 'GET') {
          sendJson(res, 200, { ok: true, session: await service.sessionViewForId(sessionId) })
          return
        }
        if (parts.length === 3 && parts[2] === 'team' && method === 'PUT') {
          const body = await readJson(req, limits.maxJsonBytes)
          if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ExpertsError('invalid-body', 'Request body must be a JSON object.')
          const agent = ctx.get('agents')?.get?.(sessionId)
          if (!agent) throw new ExpertsError('session-not-live', 'Open the chat before changing its expert team.', 409)
          const root = service.rootOf(agent)
          if (root.id !== agent.id) throw new ExpertsError('lead-only', 'An expert team can only be changed from the main chat.', 409)
          if (body.teamId === null || body.teamId === '') {
            await service.deactivateTeam(agent)
          } else if (typeof body.teamId === 'string') {
            await service.activateTeam(agent, body.teamId)
          } else {
            throw new ExpertsError('invalid-body', 'teamId must be a team id or null.')
          }
          sendJson(res, 200, { ok: true, session: await service.sessionView(agent, sessionId) })
          return
        }
      }
      sendError(res, 404, 'not-found', 'Not found.')
    } catch (error) {
      if (error instanceof ExpertsError) {
        sendError(res, error.status, error.code, error.message)
        return
      }
      const code = typeof error?.code === 'string' ? error.code : 'error'
      ctx.logger?.warn?.(`dsh-experts: request failed (${code})`)
      sendError(res, 500, 'internal-error', 'The Experts service could not complete the request.')
    }
  }
}
