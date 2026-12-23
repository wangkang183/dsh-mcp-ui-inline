import { randomUUID } from 'node:crypto';

/**
 * MCP-UI inline renderer — Host half.
 *
 * MCP tool results already carry the complete canonical MCP value inside the
 * tool runtime, but `dsh-mcp-client` projects embedded `resource` blocks to a
 * short placeholder before the result is written to the Session log. This
 * plugin decorates eligible MCP tool definitions with a pure
 * `output.presentationMeta(args, value)` projection that extracts the UI
 * resources from that canonical value. The projection is persisted as
 * `tool/result.meta.mcpUi`, which the Client half reads from the logged event.
 *
 * It also exposes the list of covered wire tool names so the Client half can
 * register the matching `tool.call.toolview` entries. No model-facing content
 * is added, and non-UI MCP tools are unaffected unless `auto` is enabled.
 */

const ROUTE = '/mcp-ui-inline/tools';
const TOOL_ROUTE = '/mcp-ui-inline/tool';
const MAX_TEXT_BYTES = 512 * 1024;
const MAX_TOTAL_TEXT_BYTES = 1024 * 1024;
const MAX_RESOURCES = 8;
/** Shared across HMR reloads so the same output is never wrapped twice. */
const WRAPPED = Symbol.for('@local/mcp-ui-inline/presentationMeta');

function warn(message, error) {
  try {
    console.warn(`[mcp-ui-inline] ${message}`, error || '');
  } catch {
    /* no console */
  }
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function decodeResourceText(resource) {
  if (typeof resource.text === 'string') return resource.text;
  if (typeof resource.blob === 'string') {
    try {
      return Buffer.from(resource.blob, 'base64').toString('utf8');
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function firstHttpUrl(text) {
  if (typeof text !== 'string') return undefined;
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
  for (const line of lines) {
    try {
      const url = new URL(line);
      if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
    } catch {
      /* skip a malformed URI-list line */
    }
  }
  return undefined;
}

function remoteDomFramework(mimeType) {
  const match = /(?:^|;)\s*framework\s*=\s*([^;\s]+)/i.exec(mimeType || '');
  return match ? match[1].trim().toLowerCase() : 'webcomponents';
}

/**
 * Extract MCP-UI resources from a canonical MCP tool value.
 * @param {unknown} value - canonical MCP result `{ content, structuredContent? }`.
 * @returns {{ version: number, resources: object[] } | undefined}
 */
export function extractMcpUi(value) {
  if (!isRecord(value) || !Array.isArray(value.content)) return undefined;
  const resources = [];
  let totalBytes = 0;
  for (const block of value.content) {
    if (resources.length >= MAX_RESOURCES) break;
    if (!isRecord(block) || block.type !== 'resource') continue;
    const resource = block.resource;
    if (!isRecord(resource)) continue;
    const rawMime = typeof resource.mimeType === 'string' ? resource.mimeType : '';
    const mime = rawMime.split(';')[0].trim().toLowerCase();
    const common = {
      ...(typeof resource.uri === 'string' && resource.uri ? { uri: resource.uri } : {}),
      ...(rawMime ? { mimeType: rawMime } : {}),
    };
    if (mime === 'text/uri-list') {
      const url = firstHttpUrl(decodeResourceText(resource));
      if (url) resources.push({ kind: 'external-url', ...common, url });
      continue;
    }
    if (mime === 'text/html') {
      const html = decodeResourceText(resource);
      const bytes = typeof html === 'string' ? Buffer.byteLength(html, 'utf8') : 0;
      if (bytes > 0 && bytes <= MAX_TEXT_BYTES && totalBytes + bytes <= MAX_TOTAL_TEXT_BYTES) {
        resources.push({ kind: 'html', ...common, html });
        totalBytes += bytes;
      }
      continue;
    }
    if (mime === 'application/vnd.mcp-ui.remote-dom+javascript') {
      const script = decodeResourceText(resource);
      const bytes = typeof script === 'string' ? Buffer.byteLength(script, 'utf8') : 0;
      if (bytes > 0 && bytes <= MAX_TEXT_BYTES && totalBytes + bytes <= MAX_TOTAL_TEXT_BYTES) {
        resources.push({
          kind: 'remote-dom',
          ...common,
          framework: remoteDomFramework(rawMime),
          script,
        });
        totalBytes += bytes;
      }
    }
  }
  return resources.length > 0 ? { version: 1, resources } : undefined;
}

function normalizeOrigins(value) {
  const origins = [];
  for (const raw of Array.isArray(value) ? value : []) {
    if (typeof raw !== 'string' || raw.trim() === '') continue;
    try {
      const url = new URL(raw.trim());
      if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== 'null') origins.push(url.origin);
    } catch {
      /* skip a malformed origin */
    }
  }
  return [...new Set(origins)];
}

function mcpServerPrefix(name) {
  if (typeof name !== 'string' || !name.startsWith('mcp__')) return undefined;
  const rest = name.slice(5);
  const index = rest.indexOf('__');
  if (index <= 0 || index + 2 >= rest.length) return undefined;
  return 'mcp__' + rest.slice(0, index) + '__';
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) {
        const error = new Error('request too large');
        error.status = 413;
        reject(error);
        try { req.destroy(); } catch { /* already closed */ }
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function handleToolAction(webCtx, req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'method not allowed' });
    return;
  }
  let body;
  try {
    const raw = await readBody(req, 128 * 1024);
    body = raw.trim() ? JSON.parse(raw) : null;
  } catch (error) {
    sendJson(res, error && error.status === 413 ? 413 : 400, {
      ok: false,
      error: error && error.status === 413 ? 'request too large' : 'invalid JSON body',
    });
    return;
  }
  if (!isRecord(body)) {
    sendJson(res, 400, { ok: false, error: 'body must be a JSON object' });
    return;
  }
  const { sessionId, toolName, sourceTool } = body;
  const args = body.arguments;
  if (typeof sessionId !== 'string' || sessionId.length === 0) {
    sendJson(res, 400, { ok: false, error: 'missing sessionId' });
    return;
  }
  if (typeof toolName !== 'string' || !toolName.startsWith('mcp__')) {
    sendJson(res, 400, { ok: false, error: 'only mcp__* tools can be called from MCP-UI' });
    return;
  }
  if (args !== undefined && !isRecord(args)) {
    sendJson(res, 400, { ok: false, error: 'arguments must be a JSON object' });
    return;
  }
  const sourcePrefix = mcpServerPrefix(sourceTool);
  if (!sourcePrefix || !toolName.startsWith(sourcePrefix)) {
    sendJson(res, 403, { ok: false, error: 'tool does not belong to the MCP server that produced this UI' });
    return;
  }
  const agents = webCtx.get('agents');
  const agent = agents && typeof agents.get === 'function' ? agents.get(sessionId) : undefined;
  if (!agent) {
    sendJson(res, 409, { ok: false, error: 'session is not active' });
    return;
  }
  const tools = webCtx.get('tools');
  if (!tools || typeof tools.execute !== 'function' || typeof tools.get !== 'function') {
    sendJson(res, 503, { ok: false, error: 'tool runtime unavailable' });
    return;
  }
  let definition;
  try {
    definition = tools.get(toolName, agent);
  } catch (error) {
    warn('could not resolve UI tool', error);
    sendJson(res, 500, { ok: false, error: 'could not resolve tool in this session' });
    return;
  }
  if (!definition) {
    sendJson(res, 404, { ok: false, error: 'tool is not available in this session' });
    return;
  }
  const callId = 'call_mcpui_' + randomUUID().replace(/-/g, '').slice(0, 24);
  let batch;
  try {
    batch = await tools.execute({
      calls: [{
        type: 'tool-call',
        id: callId,
        name: toolName,
        arguments: JSON.stringify(isRecord(args) ? args : {}),
      }],
      signal: AbortSignal.timeout(60000),
      agent,
    });
  } catch (error) {
    const message = error && error.message ? error.message : 'tool execution failed';
    sendJson(res, 500, { ok: false, error: message });
    return;
  }
  const first = Array.isArray(batch.results) ? batch.results[0] : undefined;
  const result = first && first.result;
  if (!result) {
    sendJson(res, 500, { ok: false, error: 'tool returned no result' });
    return;
  }
  if (result.isError) {
    sendJson(res, 200, {
      ok: false,
      error: result.error && result.error.message ? result.error.message : 'tool call failed',
      ...(result.error && result.error.code ? { code: result.error.code } : {}),
    });
    return;
  }
  let total = 0;
  const content = [];
  for (const block of Array.isArray(result.content) ? result.content : []) {
    if (!isRecord(block) || block.type !== 'text' || typeof block.text !== 'string') continue;
    const remaining = 64 * 1024 - total;
    if (remaining <= 0) break;
    const text = block.text.slice(0, remaining);
    content.push({ type: 'text', text });
    total += text.length;
  }
  let structuredContent;
  try {
    if (isRecord(result.value) && result.value.structuredContent !== undefined) {
      structuredContent = result.value.structuredContent;
    }
  } catch {
    /* structured content is optional */
  }
  sendJson(res, 200, {
    ok: true,
    content,
    ...(structuredContent !== undefined ? { structuredContent } : {}),
  });
}

function sendJson(res, status, value) {
  try {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(JSON.stringify(value));
  } catch {
    try { res.destroy(); } catch { /* already closed */ }
  }
}

/**
 * Mount the host projection decoration and tool-name discovery route.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {{ tools?: string[], auto?: boolean }} [config]
 */
export function apply(ctx, config) {
  const options = config && typeof config === 'object' ? config : {};
  const configured = new Set(
    Array.isArray(options.tools)
      ? options.tools.filter(name => typeof name === 'string' && name.length > 0)
      : [],
  );
  const auto = options.auto === true;
  const eligible = name => typeof name === 'string' && (configured.has(name) || (auto && name.startsWith('mcp__')));
  /** Outputs that received our projection, so the route can list covered tools. */
  const decoratedOutputs = new WeakSet();
  const externalOrigins = normalizeOrigins(options.externalOrigins);

  const decorateDefinition = definition => {
    if (!isRecord(definition) || typeof definition.name !== 'string' || !eligible(definition.name)) return;
    const output = definition.output;
    if (!isRecord(output) || decoratedOutputs.has(output)) return;
    if (output[WRAPPED]) {
      // Already decorated by an earlier instance (HMR reload); never nest wrappers.
      decoratedOutputs.add(output);
      return;
    }
    const previous = typeof output.presentationMeta === 'function' ? output.presentationMeta : undefined;
    const presentationMeta = function (args, value) {
      const base = previous === undefined ? undefined : previous.call(output, args, value);
      const mcpUi = extractMcpUi(value);
      if (mcpUi === undefined) return base;
      if (base === undefined) return { mcpUi };
      if (isRecord(base)) return { ...base, mcpUi };
      return base;
    };
    try {
      Object.defineProperty(output, 'presentationMeta', {
        value: presentationMeta,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(output, WRAPPED, {
        value: { previous, wrapper: presentationMeta },
        configurable: true,
      });
    } catch (error) {
      // A frozen output object cannot carry presentation metadata.
      warn(`could not decorate tool "${definition.name}": output is not writable`, error);
      return;
    }
    decoratedOutputs.add(output);
  };

  ctx.inject(['tools'], toolsCtx => {
    const tools = toolsCtx.get('tools');
    if (!tools || typeof tools.getAll !== 'function') return;
    const refresh = () => {
      try {
        for (const definition of tools.getAll()) decorateDefinition(definition);
      } catch (error) {
        // tools/change can fire while a registry is mid-recomposition.
        warn('tool registry scan skipped', error);
      }
    };
    toolsCtx.on('tools/change', refresh);
    refresh();
  });

  ctx.inject(['webServer'], webCtx => {
    const server = webCtx.get('webServer');
    if (!server || typeof server.register !== 'function') return;
    try {
      webCtx.effect(() => server.register({
        kind: 'exact',
        path: ROUTE,
        auth: 'required',
        handler: (req, res) => {
          try {
            if (req.method !== 'GET' && req.method !== 'HEAD') {
              sendJson(res, 405, { ok: false, error: 'method not allowed' });
              return;
            }
            const tools = webCtx.get('tools');
            const all = tools && typeof tools.getAll === 'function' ? tools.getAll() : [];
            const names = all
              .filter(definition => isRecord(definition) && typeof definition.name === 'string'
                && eligible(definition.name) && isRecord(definition.output) && decoratedOutputs.has(definition.output))
              .map(definition => definition.name);
            if (req.method === 'HEAD') {
              res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
              res.end();
              return;
            }
            sendJson(res, 200, { ok: true, tools: names, externalOrigins });
          } catch (error) {
            warn('tool list route failed', error);
            sendJson(res, 500, { ok: false, error: 'internal error' });
          }
        },
      }));
    } catch (error) {
      warn('could not register the tool list route', error);
    }
    try {
      webCtx.effect(() => server.register({
        kind: 'exact',
        path: TOOL_ROUTE,
        auth: 'required',
        handler: (req, res) => {
          Promise.resolve(handleToolAction(webCtx, req, res)).catch(error => {
            warn('tool action route failed', error);
            sendJson(res, 500, { ok: false, error: 'internal error' });
          });
        },
      }));
    } catch (error) {
      warn('could not register the tool action route', error);
    }
  });
}

export const inject = ['tools'];
