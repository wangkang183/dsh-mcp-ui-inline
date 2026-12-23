/* MCP-UI inline renderer — Client half.
 *
 * Registers a keyed tool view for each covered MCP wire tool. The Host half
 * stores the extracted MCP-UI resources in tool/result.meta.mcpUi, so this
 * view can render them from the logged event without re-calling the server.
 * Everything remote executes inside a sandboxed iframe.
 */
window.__ModuleLoader__.load({
  id: '@local/mcp-ui-inline',
  factory(require) {
    'use strict';

    const React = require('react');
    const h = React.createElement;
    const ROUTE = '/mcp-ui-inline/tools';
    const TOOL_ROUTE = '/mcp-ui-inline/tool';

    const STRINGS = {
      zh: {
        brand: 'MCP-UI',
        pending: '运行中…',
        ready: '内嵌预览',
        failed: '调用失败',
        empty: '这条工具结果没有可渲染的 MCP-UI 资源（历史记录请重新调用该工具）。',
        pending_note: '等待工具返回 MCP-UI 资源…',
        open: '新标签打开',
        collapse: '收起',
        expand: '展开',
        preview_title: 'MCP-UI 内嵌预览',
        unsupported: '不支持的 MCP-UI 资源类型',
        bad_url: '无法安全打开这个外链',
        no_script: '资源内容为空',
        blocked_origin: '该外链来源未在插件配置的 externalOrigins 允许列表中，未内嵌渲染；可用右上角「新标签打开」。',
        ui_request: 'MCP-UI 请求操作',
        allow: '允许',
        deny: '拒绝',
        action_tool: '调用工具',
        action_prompt: '向当前对话发送消息',
        action_intent: '把意图发送给当前对话',
        action_params: '参数',
        action_link: '打开链接',
        action_link_invalid: '链接不是安全的 http/https 地址',
        action_link_blocked: '浏览器阻止了打开新标签',
        action_notify: 'UI 通知',
        action_running: '正在执行…',
        action_done: '已执行',
        action_denied: '已拒绝',
        action_failed: '执行失败',
        action_busy: '上一条 UI 请求还在等待确认',
        action_prompt_sent: '消息已发送到当前对话',
        action_prompt_failed: '当前没有可用的对话上下文，消息未发送',
        action_prompt_empty: '消息内容为空',
        action_prompt_too_long: '消息过长（上限 4000 字符）',
        action_intent_empty: '意图内容为空',
        action_tool_empty: '工具名为空',
        action_tool_params: '工具参数必须是 JSON 对象',
        action_tool_not_allowed: '只允许调用发起这个 UI 的 MCP 服务下的工具',
        action_tool_result: '工具返回',
        action_tool_failed: '工具调用失败',
        action_session_missing: '找不到当前会话，无法执行',
        action_too_fast: '操作过于频繁，请稍后再试',
      },
      en: {
        brand: 'MCP-UI',
        pending: 'Running…',
        ready: 'Inline preview',
        failed: 'Call failed',
        empty: 'This tool result has no renderable MCP-UI resource. Re-run the tool for a fresh preview.',
        pending_note: 'Waiting for the tool to return MCP-UI resources…',
        open: 'Open in new tab',
        collapse: 'Collapse',
        expand: 'Expand',
        preview_title: 'MCP-UI inline preview',
        unsupported: 'Unsupported MCP-UI resource type',
        bad_url: 'This external URL cannot be opened safely',
        no_script: 'The resource content is empty',
        blocked_origin: "This external origin is not listed in the plugin's externalOrigins allowlist, so it is not embedded. Use \"Open in new tab\" instead.",
        ui_request: 'MCP-UI action request',
        allow: 'Allow',
        deny: 'Deny',
        action_tool: 'Call tool',
        action_prompt: 'Send a message to the conversation',
        action_intent: 'Send intent to the conversation',
        action_params: 'params',
        action_link: 'Open link',
        action_link_invalid: 'The link is not a safe http/https URL',
        action_link_blocked: 'The browser blocked opening a new tab',
        action_notify: 'UI notice',
        action_running: 'Running…',
        action_done: 'Done',
        action_denied: 'Denied',
        action_failed: 'Failed',
        action_busy: 'Another UI action is still waiting for confirmation',
        action_prompt_sent: 'Message sent to the current conversation',
        action_prompt_failed: 'No conversation context is available; the message was not sent',
        action_prompt_empty: 'The message is empty',
        action_prompt_too_long: 'The message is too long (max 4000 characters)',
        action_intent_empty: 'The intent is empty',
        action_tool_empty: 'The tool name is empty',
        action_tool_params: 'Tool params must be a JSON object',
        action_tool_not_allowed: 'Only tools on the MCP server that produced this UI may be called',
        action_tool_result: 'Tool result',
        action_tool_failed: 'Tool call failed',
        action_session_missing: 'The current session could not be resolved',
        action_too_fast: 'Too many actions; please retry shortly',
      },
    };

    const CARD_CSS = `
.mcpu-root { display:flex; flex-direction:column; margin:1px 0 4px; min-width:0; }
.mcpu-head { display:flex; align-items:center; gap:6px; min-height:24px; min-width:0; font-size: var(--dsh-content-font-size-secondary, 13px); line-height: calc(24px + var(--dsh-content-font-delta, 0px)); color: var(--dsw-alias-label-secondary); }
.mcpu-glyph { display:inline-flex; align-items:center; justify-content:center; width:16px; height:16px; flex:none; color: var(--dsw-alias-label-secondary); }
.mcpu-title { font-weight:500; white-space:nowrap; color: var(--dsw-alias-label-secondary); }
.mcpu-dot { width:2px; height:2px; border-radius:1px; background: var(--dsw-alias-label-secondary); opacity:.65; flex:none; margin:0 2px; }
.mcpu-tool { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color: var(--dsw-alias-label-secondary); }
.mcpu-status { flex:none; font-size:12px; opacity:.8; color: var(--dsw-alias-label-secondary); margin-left:2px; }
.mcpu-status[data-state='error'] { color: var(--dsw-alias-state-error-primary); opacity:1; }
.mcpu-grow { flex:1 1 auto; }
.mcpu-action { flex:none; border:none; background:transparent; color: var(--dsw-alias-label-secondary); font:inherit; font-size:12px; line-height:20px; padding:0 4px; border-radius:4px; cursor:pointer; text-decoration:none; opacity:.85; }
.mcpu-action:hover { opacity:1; color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-2); }
.mcpu-action:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:1px; }
.mcpu-body { margin-top:4px; padding-left:22px; display:flex; flex-direction:column; gap:8px; min-width:0; }
.mcpu-frame-box { position:relative; height:420px; min-height:160px; max-height:80vh; resize:vertical; overflow:hidden; border:1px solid var(--dsw-alias-border-l1); border-radius:12px; background: var(--dsw-alias-bg-layer-1); box-sizing:border-box; }
.mcpu-frame { position:absolute; inset:0; width:100%; height:100%; border:0; display:block; background: transparent; }
.mcpu-note { margin-top:4px; padding-left:22px; font-size:13px; line-height:20px; color: var(--dsw-alias-label-secondary); }
.mcpu-error { margin-top:4px; padding-left:22px; font-size:13px; line-height:20px; color: var(--dsw-alias-state-error-primary); white-space:pre-wrap; word-break:break-word; }
.mcpu-action-bar { margin:6px 0 4px 22px; padding:10px 12px; border:1px solid var(--dsw-alias-border-l2); border-radius:10px; background: var(--dsw-alias-bg-layer-2); display:flex; flex-direction:column; gap:8px; min-width:0; }
.mcpu-action-label { font-size:12px; font-weight:600; color: var(--dsw-alias-label-secondary); }
.mcpu-action-text { font-size:13px; line-height:20px; color: var(--dsw-alias-label-primary); white-space:pre-wrap; word-break:break-word; max-height:140px; overflow:auto; }
.mcpu-action-buttons { display:flex; gap:8px; justify-content:flex-end; }
.mcpu-confirm-btn { appearance:none; border:1px solid var(--dsw-alias-border-l2); border-radius:8px; padding:4px 14px; font:inherit; font-size:13px; line-height:20px; cursor:pointer; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
.mcpu-confirm-btn:hover { background: var(--dsw-alias-bg-layer-2); }
.mcpu-confirm-btn[data-primary='true'] { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-bg-base); }
.mcpu-confirm-btn:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:1px; }
.mcpu-action-status { margin-top:2px; padding-left:22px; font-size:12px; line-height:20px; color: var(--dsw-alias-label-secondary); white-space:pre-wrap; word-break:break-word; }
.mcpu-action-status[data-state='success'] { color: var(--dsw-alias-state-success-primary); }
.mcpu-action-status[data-state='error'] { color: var(--dsw-alias-state-error-primary); }
.mcpu-action-status[data-state='running'] { color: var(--dsw-alias-label-secondary); }
@media (max-width: 560px) {
  .mcpu-frame-box { height: 320px; min-height:140px; }
  .mcpu-body, .mcpu-note, .mcpu-error { padding-left:0; }
  .mcpu-action-bar { margin-left:0; }
  .mcpu-action-status { padding-left:0; }
}
`;

    /* ------------------------------------------------------------ helpers */

    function warn(message, error) {
      try { console.warn(`[mcp-ui-inline] ${message}`, error || ''); } catch { /* no console */ }
    }

    function isRecord(value) {
      return typeof value === 'object' && value !== null && !Array.isArray(value);
    }

    function shortToolName(name) {
      const text = String(name || '');
      const index = text.lastIndexOf('__');
      return index >= 0 && index + 2 < text.length ? text.slice(index + 2) : text;
    }

    function resultText(block) {
      if (!isRecord(block) || !Array.isArray(block.content)) return '';
      const parts = [];
      for (const item of block.content) {
        if (isRecord(item) && item.type === 'text' && typeof item.text === 'string') parts.push(item.text);
      }
      return parts.join('\n').trim();
    }

    function mcpServerPrefix(name) {
      if (typeof name !== 'string' || !name.startsWith('mcp__')) return null;
      const rest = name.slice(5);
      const index = rest.indexOf('__');
      if (index <= 0 || index + 2 >= rest.length) return null;
      return 'mcp__' + rest.slice(0, index) + '__';
    }

    function jsonPreview(value, max) {
      let text;
      try { text = JSON.stringify(value); } catch { text = String(value); }
      if (typeof text !== 'string') text = String(value);
      const limit = max || 400;
      return text.length > limit ? text.slice(0, limit) + '…' : text;
    }

    function summarizeToolPayload(payload) {
      if (!isRecord(payload)) return 'ok';
      if (Array.isArray(payload.content)) {
        const texts = [];
        for (const item of payload.content) {
          if (isRecord(item) && item.type === 'text' && typeof item.text === 'string') texts.push(item.text);
        }
        if (texts.length > 0) {
          const joined = texts.join('\n').trim();
          return joined.length > 600 ? joined.slice(0, 600) + '…' : joined;
        }
      }
      if (payload.structuredContent !== undefined) return jsonPreview(payload.structuredContent, 600);
      return 'ok';
    }

    async function dispatchToConversation(ctx, text) {
      try {
        const uiSession = typeof ctx.get === 'function' ? ctx.get('uiSession') : null;
        const source = uiSession && uiSession.adapter && uiSession.adapter.current;
        const binding = source && typeof source.getSnapshot === 'function' ? source.getSnapshot() : null;
        if (!binding || !binding.key) return false;
        const sessions = typeof ctx.get === 'function' ? ctx.get('sessions') : null;
        const scoped = (sessions && typeof sessions.scope === 'function' ? sessions.scope(binding.key) : null) || binding.ctx;
        let conversation = null;
        for (const candidate of [scoped, binding.ctx]) {
          if (!candidate || typeof candidate.get !== 'function') continue;
          const service = candidate.get('conversation');
          if (service && typeof service.send === 'function') { conversation = service; break; }
        }
        if (!conversation) return false;
        await conversation.send(String(text || ''));
        return true;
      } catch (error) {
        warn('conversation dispatch unavailable', error);
        return false;
      }
    }

    function currentSessionId(ctx) {
      try {
        const uiSession = typeof ctx.get === 'function' ? ctx.get('uiSession') : null;
        const source = uiSession && uiSession.adapter && uiSession.adapter.current;
        const binding = source && typeof source.getSnapshot === 'function' ? source.getSnapshot() : null;
        return binding && typeof binding.key === 'string' ? binding.key : null;
      } catch {
        return null;
      }
    }

    function inspectExternalUrl(raw) {
      if (typeof raw !== 'string') return null;
      let url;
      try { url = new URL(raw, window.location.href); } catch { return null; }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
      if (url.username || url.password) return null;
      // Never frame the DSH page itself; normal cross-origin pages require an
      // explicit allowlist match in ResourceFrame.
      if (url.origin === window.location.origin) return null;
      return { href: url.href, origin: url.origin };
    }

    function safeCssColor(value, fallback) {
      const text = String(value == null ? '' : value).replace(/[<>{};]/g, '').trim();
      return text || fallback;
    }

    function readPalette(node) {
      const fallback = {
        text: 'CanvasText', muted: '#6b7280', bg: 'transparent', border: 'rgba(127,127,127,.32)',
      };
      if (!node) return fallback;
      try {
        const style = window.getComputedStyle(node);
        const pick = (name, fallbackValue) => (style.getPropertyValue(name) || '').trim() || fallbackValue;
        return {
          text: pick('--dsw-alias-label-primary', fallback.text),
          muted: pick('--dsw-alias-label-secondary', fallback.muted),
          bg: pick('--dsw-alias-bg-layer-1', fallback.bg),
          border: pick('--dsw-alias-border-l1', fallback.border),
        };
      } catch {
        return fallback;
      }
    }

    function usePalette(ref) {
      const [palette, setPalette] = React.useState(() => readPalette(typeof document !== 'undefined' ? document.body : null));
      React.useEffect(() => {
        const node = ref.current;
        if (!node) return undefined;
        // Read the actual card palette once after mount when the initial
        // document-level lookup fell back. Later theme changes intentionally
        // do not rebuild srcDoc, which would reset interactive widget state.
        const actual = readPalette(node);
        setPalette(previous => (JSON.stringify(previous) === JSON.stringify(actual) ? previous : actual));
        return undefined;
      }, []);
      return palette;
    }

    /* ------------------------------------------------------- Remote DOM */

    function buildRemoteDomDocument(script, palette) {
      const p = palette || { text: 'CanvasText', muted: '#6b7280', bg: 'transparent', border: 'rgba(127,127,127,.32)' };
      const data = JSON.stringify(String(script == null ? '' : script))
        .replace(/</g, '\\u003c')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
      const css = [
        ':root { --mcpu-text: ' + safeCssColor(p.text, 'CanvasText') + '; --mcpu-muted: ' + safeCssColor(p.muted, '#6b7280') + '; --mcpu-bg: ' + safeCssColor(p.bg, 'transparent') + '; --mcpu-border: ' + safeCssColor(p.border, 'rgba(127,127,127,.32)') + '; }',
        'html, body { margin: 0; padding: 0; background: var(--mcpu-bg); }',
        'body { padding: 24px 20px; color: var(--mcpu-text); font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif; }',
        '#root { display: flex; flex-direction: column; min-height: 100%; }',
        '#root > * { max-width: 100%; }',
        '.mcpu-rd-btn { appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: 1px solid var(--mcpu-border); background: transparent; color: inherit; border-radius: 8px; padding: 7px 14px; font: inherit; font-size: 13px; line-height: 20px; cursor: pointer; }',
        '.mcpu-rd-btn:hover { background: rgba(127,127,127,.12); }',
        '.mcpu-rd-btn:active { background: rgba(127,127,127,.2); }',
        '.mcpu-rd-btn:disabled { opacity: .5; cursor: default; }',
        '.mcpu-rd-link { color: inherit; text-decoration: underline; text-underline-offset: 2px; }',
        'img { max-width: 100%; height: auto; }',
      ].join('\n');
      return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
        + '<style>' + css + '</style></head><body><div id="root"></div><script>'
        + 'window.__MCPU_SCRIPT__=' + data + ';(' + remoteDomRuntime.toString() + ')();'
        + '</scr' + 'ipt></body></html>';
    }

    /* This function is serialized into the sandboxed Remote DOM iframe. Keep it
     * self-contained. It provides the tiny subset of DOM APIs that MCP-UI
     * Remote DOM snippets use and maps the basic `ui-*` elements to DOM. */
    function remoteDomRuntime() {
      'use strict';
      var host = document.getElementById('root');
      var code = String(window.__MCPU_SCRIPT__ || '');
      var frameQueued = false;

      function schedule() {
        if (frameQueued) return;
        frameQueued = true;
        Promise.resolve().then(function () { frameQueued = false; render(); });
      }

      function FakeText(text) {
        this.nodeType = 3;
        this._text = String(text == null ? '' : text);
        this.parentNode = null;
      }
      Object.defineProperty(FakeText.prototype, 'textContent', {
        get: function () { return this._text; },
        set: function (value) { this._text = String(value == null ? '' : value); schedule(); },
      });

      function FakeElement(tag) {
        this.nodeType = 1;
        this.tagName = String(tag || 'div').toLowerCase();
        this.attributes = Object.create(null);
        this.childNodes = [];
        this.parentNode = null;
        this.listeners = Object.create(null);
        this.style = {};
        this._text = null;
        this.value = '';
      }
      FakeElement.prototype.setAttribute = function (name, value) {
        this.attributes[String(name).toLowerCase()] = String(value);
        schedule();
      };
      FakeElement.prototype.getAttribute = function (name) {
        var key = String(name).toLowerCase();
        return Object.prototype.hasOwnProperty.call(this.attributes, key) ? this.attributes[key] : null;
      };
      FakeElement.prototype.hasAttribute = function (name) {
        return Object.prototype.hasOwnProperty.call(this.attributes, String(name).toLowerCase());
      };
      FakeElement.prototype.removeAttribute = function (name) {
        delete this.attributes[String(name).toLowerCase()];
        schedule();
      };
      FakeElement.prototype.appendChild = function (child) {
        if (child == null) return child;
        if (child.tagName === '#fragment') {
          var moved = child.childNodes.slice();
          for (var i = 0; i < moved.length; i++) this.appendChild(moved[i]);
          return child;
        }
        if (child.parentNode && typeof child.parentNode.removeChild === 'function') child.parentNode.removeChild(child);
        child.parentNode = this;
        this._text = null;
        this.childNodes.push(child);
        schedule();
        return child;
      };
      FakeElement.prototype.removeChild = function (child) {
        var index = this.childNodes.indexOf(child);
        if (index >= 0) {
          this.childNodes.splice(index, 1);
          child.parentNode = null;
          schedule();
        }
        return child;
      };
      FakeElement.prototype.insertBefore = function (child, reference) {
        if (reference == null) return this.appendChild(child);
        var index = this.childNodes.indexOf(reference);
        if (index < 0) return this.appendChild(child);
        if (child.parentNode && typeof child.parentNode.removeChild === 'function') child.parentNode.removeChild(child);
        child.parentNode = this;
        this._text = null;
        this.childNodes.splice(index, 0, child);
        schedule();
        return child;
      };
      FakeElement.prototype.replaceChildren = function () {
        this.childNodes = [];
        this._text = null;
        for (var i = 0; i < arguments.length; i++) this.appendChild(arguments[i]);
        schedule();
      };
      FakeElement.prototype.remove = function () {
        if (this.parentNode) this.parentNode.removeChild(this);
      };
      FakeElement.prototype.addEventListener = function (type, listener) {
        if (typeof listener !== 'function') return;
        var key = String(type);
        if (!this.listeners[key]) this.listeners[key] = [];
        this.listeners[key].push(listener);
      };
      FakeElement.prototype.removeEventListener = function (type, listener) {
        var list = this.listeners[String(type)];
        if (!list) return;
        var index = list.indexOf(listener);
        if (index >= 0) list.splice(index, 1);
      };
      FakeElement.prototype.focus = function () {};
      FakeElement.prototype.blur = function () {};
      Object.defineProperties(FakeElement.prototype, {
        children: {
          get: function () {
            return this.childNodes.filter(function (node) { return node.nodeType === 1; });
          },
        },
        firstChild: { get: function () { return this.childNodes[0] || null; } },
        lastChild: { get: function () { return this.childNodes[this.childNodes.length - 1] || null; } },
        textContent: {
          get: function () {
            if (this._text !== null) return this._text;
            return this.childNodes.map(function (node) { return node.textContent; }).join('');
          },
          set: function (value) {
            this.childNodes = [];
            this._text = String(value == null ? '' : value);
            schedule();
          },
        },
        innerHTML: {
          get: function () { return this.textContent; },
          set: function (value) {
            this.childNodes = [];
            this._text = String(value == null ? '' : value);
            schedule();
          },
        },
        className: {
          get: function () { return this.attributes['class'] || ''; },
          set: function (value) { this.setAttribute('class', value); },
        },
        id: {
          get: function () { return this.attributes['id'] || ''; },
          set: function (value) { this.setAttribute('id', value); },
        },
      });

      function fire(node, type, event) {
        var list = node.listeners[type];
        if (!list || list.length === 0) return;
        var snapshot = list.slice();
        for (var i = 0; i < snapshot.length; i++) {
          try { snapshot[i].call(node, event); } catch (error) {
            if (window.console && window.console.error) window.console.error(error);
          }
        }
      }

      function nodeText(node) {
        if (!node) return '';
        if (node.nodeType === 3) return node._text;
        if (node._text !== null) return node._text;
        return node.childNodes.map(nodeText).join('');
      }

      function sizeValue(value) {
        if (value == null) return '';
        var text = String(value).trim();
        if (/^[0-9]+(\.[0-9]+)?$/.test(text)) return text + 'px';
        return text;
      }

      function applyCommon(real, node) {
        var attrs = node.attributes || {};
        if (attrs.id) real.id = attrs.id;
        if (attrs.title) real.title = attrs.title;
        if (attrs['aria-label']) real.setAttribute('aria-label', attrs['aria-label']);
        if (attrs.role) real.setAttribute('role', attrs.role);
        var style = node.style || {};
        Object.keys(style).forEach(function (key) {
          try { real.style[key] = style[key]; } catch (error) { /* ignore an invalid CSS assignment */ }
        });
      }

      function appendChildren(real, node) {
        for (var i = 0; i < node.childNodes.length; i++) real.appendChild(toDom(node.childNodes[i]));
      }

      function toDom(node) {
        if (node.nodeType === 3) return document.createTextNode(node._text);
        var tag = node.tagName;
        var attrs = node.attributes || {};
        var real;
        if (tag === 'root' || tag === '#fragment') {
          real = document.createDocumentFragment();
          appendChildren(real, node);
          return real;
        }
        if (tag === 'ui-stack') {
          real = document.createElement('div');
          real.style.display = 'flex';
          var direction = String(attrs.direction || '').toLowerCase();
          real.style.flexDirection = direction === 'horizontal' || direction === 'row' ? 'row' : 'column';
          var spacing = parseFloat(attrs.spacing);
          if (isFinite(spacing)) real.style.gap = spacing + 'px';
          var alignMap = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch', baseline: 'baseline' };
          var justifyMap = { start: 'flex-start', center: 'center', end: 'flex-end', between: 'space-between', around: 'space-around', evenly: 'space-evenly' };
          real.style.alignItems = alignMap[String(attrs.align || 'stretch').toLowerCase()] || 'stretch';
          real.style.justifyContent = justifyMap[String(attrs.justify || attrs['justify-content'] || 'start').toLowerCase()] || 'flex-start';
          if (attrs.wrap === 'wrap' || attrs.wrap === 'true') real.style.flexWrap = 'wrap';
          appendChildren(real, node);
        } else if (tag === 'ui-text') {
          real = document.createElement('div');
          real.style.whiteSpace = 'pre-wrap';
          real.style.wordBreak = 'break-word';
          if (attrs['font-size'] || attrs.fontSize) real.style.fontSize = sizeValue(attrs['font-size'] || attrs.fontSize);
          if (attrs['font-weight'] || attrs.fontWeight) real.style.fontWeight = attrs['font-weight'] || attrs.fontWeight;
          if (attrs.color) real.style.color = attrs.color;
          if (attrs.align) {
            real.style.textAlign = attrs.align === 'center' ? 'center' : (attrs.align === 'right' || attrs.align === 'end' ? 'right' : 'left');
          }
          real.textContent = Object.prototype.hasOwnProperty.call(attrs, 'content') ? attrs.content : nodeText(node);
        } else if (tag === 'ui-image') {
          real = document.createElement('img');
          real.src = attrs.src || '';
          real.alt = attrs.alt || '';
          real.decoding = 'async';
          real.style.display = 'block';
          if (attrs.width) real.style.width = sizeValue(attrs.width);
          if (attrs.height) real.style.height = sizeValue(attrs.height);
          if (attrs.fit || attrs.objectFit) real.style.objectFit = attrs.fit || attrs.objectFit;
          if (attrs['border-radius'] || attrs.borderRadius) real.style.borderRadius = sizeValue(attrs['border-radius'] || attrs.borderRadius);
        } else if (tag === 'ui-button') {
          real = document.createElement('button');
          real.type = 'button';
          real.className = 'mcpu-rd-btn';
          if (attrs.disabled === 'true' || attrs.disabled === '') real.disabled = true;
          real.textContent = Object.prototype.hasOwnProperty.call(attrs, 'label') ? attrs.label : nodeText(node);
          real.addEventListener('click', function (event) {
            event.preventDefault();
            var synthetic = {
              type: 'press',
              target: node,
              currentTarget: node,
              preventDefault: function () { event.preventDefault(); },
              stopPropagation: function () { event.stopPropagation(); },
            };
            fire(node, 'press', synthetic);
            fire(node, 'click', synthetic);
            schedule();
          });
        } else if (tag === 'ui-link') {
          real = document.createElement('a');
          real.className = 'mcpu-rd-link';
          real.target = '_blank';
          real.rel = 'noopener noreferrer';
          real.href = attrs.href || attrs.url || '#';
          real.textContent = Object.prototype.hasOwnProperty.call(attrs, 'label')
            ? attrs.label
            : (nodeText(node) || attrs.href || attrs.url || '');
        } else {
          real = document.createElement('div');
          if (node._text !== null) real.textContent = node._text;
          else if (node.childNodes.length > 0) appendChildren(real, node);
          else if (attrs.label) real.textContent = attrs.label;
          else if (attrs.content) real.textContent = attrs.content;
        }
        applyCommon(real, node);
        return real;
      }

      var root = null;

      function render() {
        try {
          while (host.firstChild) host.removeChild(host.firstChild);
          host.appendChild(toDom(root));
        } catch (error) {
          host.textContent = 'Remote DOM render error: ' + (error && error.message ? error.message : String(error));
        }
      }

      var documentShim = {
        createElement: function (tag) { return new FakeElement(tag); },
        createTextNode: function (text) { return new FakeText(text); },
        createDocumentFragment: function () { return new FakeElement('#fragment'); },
      };

      try {
        root = new FakeElement('root');
        var runner = new Function('document', 'root', code);
        runner(documentShim, root);
        schedule();
      } catch (error) {
        host.textContent = 'Remote DOM script error: ' + (error && error.message ? error.message : String(error));
      }
    }

    /* ---------------------------------------------------------- rendering */

    function Glyph() {
      return h('svg', {
        viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', 'aria-hidden': true,
        style: { display: 'block' },
      },
      h('rect', { x: 1.6, y: 2.6, width: 12.8, height: 10.8, rx: 2.5, stroke: 'currentColor', strokeWidth: 1.25 }),
      h('path', {
        d: 'M4.6 10.6V6.1L8 8.6l3.4-2.5v4.5', stroke: 'currentColor', strokeWidth: 1.25,
        strokeLinecap: 'round', strokeLinejoin: 'round',
      }));
    }

    function ResourceFrame({ resource, index, toolName, palette, allowedOrigins, t, onAction }) {
      const frameRef = React.useRef(null);
      const onActionRef = React.useRef(onAction);
      onActionRef.current = onAction;
      const title = `${t('preview_title')} · ${shortToolName(toolName)}${index > 0 ? ` #${index + 1}` : ''}`;

      const record = isRecord(resource) ? resource : null;
      const kind = record ? record.kind : 'unsupported';
      const externalInfo = kind === 'external-url' ? inspectExternalUrl(record.url) : null;
      const externalOrigin = externalInfo ? externalInfo.origin : null;
      const externalAllowed = externalInfo !== null
        && Array.isArray(allowedOrigins) && allowedOrigins.includes(externalInfo.origin);
      const frameRenderable = kind === 'external-url'
        ? externalAllowed
        : kind === 'html'
          ? (typeof record.html === 'string' && record.html.length > 0)
          : kind === 'remote-dom'
            ? (typeof record.script === 'string' && record.script.length > 0)
            : false;

      React.useEffect(() => {
        const frame = frameRef.current;
        if (!frame || !frameRenderable) return undefined;
        const targetOrigin = externalOrigin || '*';
        const handleMessage = async (event) => {
          if (!frame.contentWindow || event.source !== frame.contentWindow) return;
          if (externalOrigin && event.origin !== externalOrigin) return;
          const data = event.data;
          if (!isRecord(data) || typeof data.type !== 'string') return;
          if (data.type !== 'tool' && data.type !== 'prompt' && data.type !== 'intent' && data.type !== 'link' && data.type !== 'notify') return;
          const messageId = typeof data.messageId === 'string' && data.messageId.length > 0 && data.messageId.length <= 200
            ? data.messageId
            : null;
          const post = payload => {
            try { frame.contentWindow && frame.contentWindow.postMessage(payload, targetOrigin); } catch { /* frame closed */ }
          };
          if (messageId) post({ type: 'ui-message-received', messageId });
          let result;
          let failure = null;
          try {
            if (typeof onActionRef.current !== 'function') throw new Error('no action handler');
            result = await onActionRef.current({
              type: data.type,
              payload: isRecord(data.payload) ? data.payload : {},
            });
          } catch (error) {
            failure = { message: String((error && error.message) || error) };
          }
          if (messageId) {
            post({
              type: 'ui-message-response',
              messageId,
              payload: failure ? { error: failure } : { response: result },
            });
          }
        };
        window.addEventListener('message', handleMessage);
        return () => window.removeEventListener('message', handleMessage);
      }, [resource, frameRenderable, externalOrigin]);

      if (!record) return h('div', { className: 'mcpu-note' }, t('unsupported'));
      if (kind === 'external-url') {
        if (!externalInfo) return h('div', { className: 'mcpu-note' }, t('bad_url'));
        if (!externalAllowed) return h('div', { className: 'mcpu-note' }, t('blocked_origin'));
        return h('iframe', {
          ref: frameRef,
          className: 'mcpu-frame',
          src: externalInfo.href,
          title,
          sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups',
          referrerPolicy: 'no-referrer',
          loading: 'lazy',
        });
      }
      if (kind === 'html') {
        if (typeof record.html !== 'string' || record.html.length === 0) {
          return h('div', { className: 'mcpu-note' }, t('no_script'));
        }
        return h('iframe', {
          ref: frameRef,
          className: 'mcpu-frame',
          srcDoc: record.html,
          title,
          sandbox: 'allow-scripts allow-forms allow-popups allow-modals',
          referrerPolicy: 'no-referrer',
        });
      }
      if (kind === 'remote-dom') {
        if (typeof record.script !== 'string' || record.script.length === 0) {
          return h('div', { className: 'mcpu-note' }, t('no_script'));
        }
        const doc = buildRemoteDomDocument(record.script, palette);
        return h('iframe', {
          ref: frameRef,
          className: 'mcpu-frame',
          srcDoc: doc,
          title,
          sandbox: 'allow-scripts allow-popups',
          referrerPolicy: 'no-referrer',
        });
      }
      return h('div', { className: 'mcpu-note' }, `${t('unsupported')}${record.mimeType ? `: ${record.mimeType}` : ''}`);
    }

    function createToolView(t, getAllowedOrigins, sendPrompt, getSessionId) {
      return function McpUiToolView(props) {
        const { phase, block, toolName } = props;
        const rootRef = React.useRef(null);
        const palette = usePalette(rootRef);
        const [collapsed, setCollapsed] = React.useState(false);
        const [pendingAction, setPendingAction] = React.useState(null);
        const [actionStatus, setActionStatus] = React.useState(null);
        const pendingRef = React.useRef(null);
        const recentRef = React.useRef([]);

        React.useEffect(() => () => {
          const pending = pendingRef.current;
          if (pending) {
            pendingRef.current = null;
            pending.resolve(false);
          }
        }, []);

        const finishConfirmation = allow => {
          const pending = pendingRef.current;
          if (!pending) return;
          pendingRef.current = null;
          setPendingAction(null);
          pending.resolve(allow === true);
        };

        const confirmAction = request => new Promise(resolve => {
          const entry = { ...request, resolve };
          pendingRef.current = entry;
          setPendingAction(request);
        });

        const handleUiAction = async action => {
          const type = action && action.type;
          const payload = isRecord(action && action.payload) ? action.payload : {};
          const now = Date.now();
          const recent = recentRef.current.filter(stamp => now - stamp < 60000);
          if (recent.length >= 30) throw new Error(t('action_too_fast'));
          recent.push(now);
          recentRef.current = recent;

          if (type === 'notify') {
            const message = typeof payload.message === 'string' ? payload.message.slice(0, 500) : '';
            setActionStatus({ state: 'info', text: t('action_notify') + (message ? ': ' + message : '') });
            return { ok: true };
          }
          if (type === 'link') {
            const info = inspectExternalUrl(payload.url);
            if (!info) throw new Error(t('action_link_invalid'));
            // Anchor activation carries the user gesture and keeps the new
            // tab isolated from DSH. window.open(..., 'noopener') always
            // returns null, so it cannot be used to detect popup blocking.
            const anchor = document.createElement('a');
            anchor.href = info.href;
            anchor.target = '_blank';
            anchor.rel = 'noopener noreferrer';
            anchor.style.display = 'none';
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            setActionStatus({ state: 'info', text: t('action_link') + ': ' + info.href });
            return { ok: true, opened: info.href };
          }
          if (type === 'prompt' || type === 'intent') {
            let text;
            if (type === 'prompt') {
              text = typeof payload.prompt === 'string' ? payload.prompt.trim() : '';
              if (!text) throw new Error(t('action_prompt_empty'));
              if (text.length > 4000) throw new Error(t('action_prompt_too_long'));
            } else {
              const intent = typeof payload.intent === 'string' ? payload.intent.trim() : '';
              if (!intent) throw new Error(t('action_intent_empty'));
              text = '[MCP-UI intent] ' + intent;
              if (payload.params !== undefined) text += '\n' + t('action_params') + ': ' + jsonPreview(payload.params, 1200);
              if (text.length > 6000) text = text.slice(0, 6000) + '…';
            }
            if (pendingRef.current) throw new Error(t('action_busy'));
            const description = (type === 'prompt' ? t('action_prompt') : t('action_intent')) + ':\n' + (text.length > 700 ? text.slice(0, 700) + '…' : text);
            const approved = await confirmAction({ kind: type, description });
            if (!approved) {
              setActionStatus({ state: 'info', text: t('action_denied') });
              throw new Error(t('action_denied'));
            }
            setActionStatus({ state: 'running', text: t('action_running') });
            const sent = await sendPrompt(text);
            if (!sent) {
              setActionStatus({ state: 'error', text: t('action_prompt_failed') });
              throw new Error(t('action_prompt_failed'));
            }
            setActionStatus({ state: 'success', text: t('action_prompt_sent') });
            return { ok: true, sent: true };
          }
          if (type === 'tool') {
            const requested = typeof payload.toolName === 'string' ? payload.toolName.trim() : '';
            if (!requested) throw new Error(t('action_tool_empty'));
            const sourcePrefix = mcpServerPrefix(toolName);
            if (!sourcePrefix) throw new Error(t('action_tool_not_allowed'));
            const wireName = requested.startsWith('mcp__') ? requested : sourcePrefix + requested;
            if (!wireName.startsWith(sourcePrefix)) throw new Error(t('action_tool_not_allowed'));
            if (payload.params !== undefined && !isRecord(payload.params)) throw new Error(t('action_tool_params'));
            const params = isRecord(payload.params) ? payload.params : {};
            if (pendingRef.current) throw new Error(t('action_busy'));
            const description = t('action_tool') + ': ' + wireName + '\n' + t('action_params') + ': ' + jsonPreview(params, 500);
            const approved = await confirmAction({ kind: 'tool', description });
            if (!approved) {
              setActionStatus({ state: 'info', text: t('action_denied') });
              throw new Error(t('action_denied'));
            }
            const sessionId = (typeof props.sessionId === 'string' && props.sessionId)
              || (typeof getSessionId === 'function' ? getSessionId() : null);
            if (!sessionId) {
              setActionStatus({ state: 'error', text: t('action_session_missing') });
              throw new Error(t('action_session_missing'));
            }
            setActionStatus({ state: 'running', text: t('action_running') });
            const response = await fetch(TOOL_ROUTE, {
              method: 'POST',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: JSON.stringify({ sessionId, sourceTool: toolName, toolName: wireName, arguments: params }),
            });
            let data = null;
            try { data = await response.json(); } catch { /* non-JSON error response */ }
            if (!response.ok || !isRecord(data) || data.ok !== true) {
              const message = isRecord(data) && typeof data.error === 'string' ? data.error : ('HTTP ' + response.status);
              setActionStatus({ state: 'error', text: t('action_tool_failed') + ': ' + message });
              throw new Error(message);
            }
            const summary = summarizeToolPayload(data);
            setActionStatus({ state: 'success', text: t('action_tool_result') + ': ' + summary });
            return data;
          }
          throw new Error(t('action_failed'));
        };

        const isResult = phase === 'result' && isRecord(block) && block.kind === 'tool-result';
        const meta = isResult && isRecord(block.meta) ? block.meta : null;
        const mcpUi = meta && isRecord(meta.mcpUi) ? meta.mcpUi : null;
        const resources = mcpUi && Array.isArray(mcpUi.resources)
          ? mcpUi.resources.filter(resource => isRecord(resource))
          : [];
        const isError = isResult && block.isError === true;
        const rawName = shortToolName(toolName);
        const state = !isResult ? 'pending' : (isError ? 'error' : (resources.length > 0 ? 'ready' : 'empty'));
        const statusText = state === 'pending' ? t('pending')
          : state === 'error' ? t('failed')
            : state === 'ready' ? t('ready') : '';
        const firstExternal = resources.find(resource => resource.kind === 'external-url' && inspectExternalUrl(resource.url) !== null);
        const externalHref = firstExternal ? inspectExternalUrl(firstExternal.url).href : null;
        const allowedOrigins = typeof getAllowedOrigins === 'function' ? getAllowedOrigins() : [];

        return h('div', { className: 'mcpu-root', ref: rootRef, 'data-mcp-ui-inline': rawName },
          h('div', { className: 'mcpu-head' },
            h('span', { className: 'mcpu-glyph' }, h(Glyph)),
            h('span', { className: 'mcpu-title' }, t('brand')),
            h('span', { className: 'mcpu-dot', 'aria-hidden': true }),
            h('span', { className: 'mcpu-tool', title: toolName }, rawName),
            statusText ? h('span', { className: 'mcpu-status', 'data-state': state, role: 'status', 'aria-live': 'polite' }, statusText) : null,
            h('span', { className: 'mcpu-grow' }),
            externalHref ? h('a', {
              className: 'mcpu-action', href: externalHref, target: '_blank', rel: 'noopener noreferrer',
            }, t('open')) : null,
            resources.length > 0 && !isError ? h('button', {
              type: 'button', className: 'mcpu-action', 'aria-expanded': !collapsed,
              onClick: () => setCollapsed(value => !value),
            }, collapsed ? t('expand') : t('collapse')) : null),
          pendingAction ? h('div', { className: 'mcpu-action-bar', role: 'group', 'aria-label': t('ui_request') },
            h('div', { className: 'mcpu-action-label' }, t('ui_request')),
            h('div', { className: 'mcpu-action-text' }, pendingAction.description),
            h('div', { className: 'mcpu-action-buttons' },
              h('button', {
                type: 'button', className: 'mcpu-confirm-btn', 'data-primary': 'false',
                onClick: () => finishConfirmation(false),
              }, t('deny')),
              h('button', {
                type: 'button', className: 'mcpu-confirm-btn', 'data-primary': 'true',
                onClick: () => finishConfirmation(true),
              }, t('allow')))) : null,
          actionStatus ? h('div', {
            className: 'mcpu-action-status', 'data-state': actionStatus.state, role: 'status', 'aria-live': 'polite',
          }, actionStatus.text) : null,
          state === 'pending' ? h('div', { className: 'mcpu-note' }, t('pending_note')) : null,
          state === 'ready' && !collapsed ? h('div', { className: 'mcpu-body' },
            resources.map((resource, index) => h('div', { className: 'mcpu-frame-box', key: index },
              h(ResourceFrame, {
                resource, index, toolName, palette, allowedOrigins, t,
                onAction: handleUiAction,
              })))) : null,
          state === 'empty' ? h('div', { className: 'mcpu-note' }, t('empty')) : null,
          state === 'error' ? h('div', { className: 'mcpu-error' }, resultText(block).slice(0, 600) || t('failed')) : null);
      };
    }

    /* ------------------------------------------------------------- mount */

    function apply(ctx) {
      const language = String((typeof navigator !== 'undefined' && navigator.language) || 'zh').toLowerCase();
      const dictionary = STRINGS[language.startsWith('zh') ? 'zh' : 'en'];
      let t = key => dictionary[key] || STRINGS.zh[key] || key;
      try {
        const locale = typeof ctx.get === 'function' ? ctx.get('locale') : null;
        if (locale && typeof locale.register === 'function' && typeof locale.bind === 'function') {
          ctx.effect(() => locale.register('mcp-ui-inline', STRINGS));
          const bound = locale.bind('mcp-ui-inline');
          if (typeof bound === 'function') t = bound;
        }
      } catch (error) {
        warn('locale unavailable', error);
      }

      ctx.effect(() => {
        try {
          const existing = document.getElementById('mcp-ui-inline-style');
          if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
          const style = document.createElement('style');
          style.id = 'mcp-ui-inline-style';
          style.textContent = CARD_CSS;
          document.head.appendChild(style);
          return () => { try { style.remove(); } catch { /* removed */ } };
        } catch (error) {
          warn('style injection failed', error);
          return undefined;
        }
      });

      let allowedOrigins = [];
      const view = createToolView(
        t,
        () => allowedOrigins,
        text => dispatchToConversation(ctx, text),
        () => currentSessionId(ctx),
      );
      const registered = new Set();
      const registerView = name => {
        if (typeof name !== 'string' || name.length === 0 || registered.has(name)) return;
        registered.add(name);
        try {
          ctx.effect(() => ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
            name: 'tool.call.toolview',
            key: name,
          }, view)));
        } catch (error) {
          registered.delete(name);
          warn(`tool view registration failed for ${name}`, error);
        }
      };

      ctx.effect(() => {
        let disposed = false;
        let inFlight = false;
        const refresh = async () => {
          if (disposed || inFlight) return;
          inFlight = true;
          try {
            const response = await fetch(ROUTE, { headers: { accept: 'application/json' }, cache: 'no-store' });
            if (!response.ok) return;
            const payload = await response.json();
            if (!disposed && payload && Array.isArray(payload.tools)) {
              if (Array.isArray(payload.externalOrigins)) allowedOrigins = payload.externalOrigins;
              for (const name of payload.tools) registerView(name);
            }
          } catch {
            /* The host route or the MCP server may not be ready yet. */
          } finally {
            inFlight = false;
          }
        };
        refresh();
        const kick1 = setTimeout(refresh, 800);
        const kick2 = setTimeout(refresh, 3200);
        const timer = setInterval(refresh, 10000);
        return () => {
          disposed = true;
          clearTimeout(kick1);
          clearTimeout(kick2);
          clearInterval(timer);
        };
      });
    }

    return {
      inject: ['slots'],
      apply,
    };
  },
});
