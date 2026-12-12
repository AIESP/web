import {Marked} from './vendor/marked-18.4.1/marked.esm.js';

const lexer = new Marked({gfm: true, breaks: true});
const MAX_MESSAGE_CHARS = 32_000;
const MAX_RENDER_NODES = 4_096;
const MAX_RENDER_DEPTH = 24;
const MAX_HIGHLIGHT_CHARS = 20_000;
const MAX_HIGHLIGHT_SPANS = 2_000;
const sessions = new WeakMap();
const installedStyles = new WeakSet();
let grammarsLoading;

const translations = {
  zh: {code:'代码', copy:'复制代码', copied:'已复制', selected:'已选中，请手动复制', table:'表格', checked:'已完成', unchecked:'未完成'},
  en: {code:'Code', copy:'Copy code', copied:'Copied', selected:'Selected for manual copy', table:'Table', checked:'Done', unchecked:'Open'},
};
const wraps = new Set(['paragraph','blockquote','strong','em','del']);
const escapes = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",'#39':"'"};
const cppAliases = new Set(['c','cpp','c++','cxx','cc','h','hpp','arduino','ino']);
const cppKeywords = new Set(('alignas alignof asm auto break case catch class concept const consteval constexpr constinit ' +
  'continue decltype default delete do else enum explicit export extern for friend goto if inline mutable namespace new ' +
  'noexcept operator override private protected public register requires return sizeof static static_assert struct switch ' +
  'template this thread_local throw try typedef typename union using virtual volatile while').split(' '));
const highlights = new Map([
  ['LineComment','comment'], ['BlockComment','comment'], ['String','string'], ['RawString','string'],
  ['SystemLibString','string'], ['CharLiteral','string'], ['PropertyName','property'], ['Number','number'],
  ['True','literal'], ['False','literal'], ['Null','literal'], ['nullptr','literal'], ['PrimitiveType','type'],
  ['TypeIdentifier','type'],
]);

function visibleText(value) {
  return value.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_match, name) => escapes[name]);
}

function installStyle(document) {
  if (installedStyles.has(document)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./chat-markdown.css', import.meta.url).href;
  document.head.append(link);
  installedStyles.add(document);
}

function allowedLink(document, destination) {
  const value = visibleText(destination);
  if (value.length > 2_048 || /[\x00-\x1f\x7f]/u.test(value)) return null;
  try {
    const url = new URL(value, document.baseURI);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

function reserveNode(context, depth) {
  if (depth > MAX_RENDER_DEPTH || context.remaining-- <= 0) {
    throw new RangeError('Chat formatting limit reached.');
  }
}

function appendTokens(parent, tokens, context, depth) {
  for (const token of tokens ?? []) {
    const child = renderToken(token, context, depth);
    if (child) parent.append(child);
  }
  return parent;
}

function renderTable(token, context, depth) {
  const {document, labels} = context;
  const scroller = document.createElement('div');
  scroller.className = 'v3-chat-table-scroll';
  scroller.tabIndex = 0;
  scroller.setAttribute('role', 'region');
  scroller.setAttribute('aria-label', labels.table);
  const table = document.createElement('table');
  const head = table.createTHead();
  const body = table.createTBody();
  function insertRow(section, cells, header) {
    reserveNode(context, depth);
    const row = section.insertRow();
    for (const cell of cells) {
      reserveNode(context, depth);
      const item = document.createElement(header ? 'th' : 'td');
      if (header) item.scope = 'col';
      if (['left','center','right'].includes(cell.align)) item.dataset.align = cell.align;
      row.append(appendTokens(item, cell.tokens, context, depth + 1));
    }
  }
  insertRow(head, token.header, true);
  for (const row of token.rows) insertRow(body, row, false);
  scroller.append(table);
  return scroller;
}

function fenceStillOpen(raw) {
  const opening = /^ {0,3}(\x60{3,}|~{3,})/u.exec(raw);
  if (!opening) return false;
  const firstBreak = raw.indexOf('\n');
  if (firstBreak < 0) return true;
  const tail = raw.trimEnd();
  const closing = /^ {0,3}(\x60{3,}|~{3,})$/u.exec(tail.slice(tail.lastIndexOf('\n') + 1));
  return tail.lastIndexOf('\n') < firstBreak || !closing || closing[1][0] !== opening[1][0] || closing[1].length < opening[1].length;
}

function appendSyntax(code, source, parser) {
  const document = code.ownerDocument;
  const fragment = document.createDocumentFragment();
  let position = 0;
  let spans = 0;
  parser.parse(source).iterate({
    enter({name, from, to}) {
      if (from === to || from < position) return;
      const kind = highlights.get(name) ?? (cppKeywords.has(name) || name.startsWith('#') ? 'keyword' : null);
      if (!kind) return;
      if (++spans > MAX_HIGHLIGHT_SPANS) throw new RangeError('Chat syntax highlighting limit reached.');
      fragment.append(source.slice(position, from));
      const span = document.createElement('span');
      span.className = 'v3-chat-token-' + kind;
      span.textContent = source.slice(from, to);
      fragment.append(span);
      position = to;
      return false;
    },
  });
  if (spans) {
    fragment.append(source.slice(position));
    code.replaceChildren(fragment);
  }
}

function highlightCode(code, source, language, context) {
  const grammar = cppAliases.has(language) ? 'cpp' : language === 'json' ? 'json' : null;
  if (!grammar || source.length > MAX_HIGHLIGHT_CHARS) return;
  grammarsLoading ??= import('../firmware/vendor/codemirror6.js?v=2').then(({cpp,json}) => ({
    cpp: cpp().language.parser, json: json().language.parser,
  }));
  void grammarsLoading.then(grammars => {
    if (context.container.contains(code)) appendSyntax(code, source, grammars[grammar]);
  }).catch(() => { /* The exact code stays visible and copyable. */ });
}

async function copyCode(button, code, source, labels) {
  const document = code.ownerDocument;
  try {
    await document.defaultView.navigator.clipboard.writeText(source);
    button.textContent = labels.copied;
  } catch {
    const selection = document.getSelection();
    if (selection) {
      const range = document.createRange();
      range.selectNodeContents(code);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    button.textContent = labels.selected;
  }
}

function renderCode(token, context) {
  const {document, labels} = context;
  const block = document.createElement('div');
  block.className = 'v3-chat-code-block';
  const toolbar = document.createElement('div');
  toolbar.className = 'v3-chat-code-toolbar';
  const languageLabel = document.createElement('span');
  const language = /^[a-z0-9_+#.-]{1,24}/i.exec(token.lang ?? '')?.[0].toLowerCase();
  languageLabel.textContent = language || labels.code;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'v3-chat-code-copy';
  button.textContent = labels.copy;
  button.setAttribute('aria-live', 'polite');
  toolbar.append(languageLabel, button);
  const pre = document.createElement('pre');
  pre.tabIndex = 0;
  const code = document.createElement('code');
  code.textContent = token.text;
  if (language) code.dataset.language = language;
  pre.append(code);
  block.append(toolbar, pre);
  button.addEventListener('click', () => { void copyCode(button, code, token.text, labels); });
  if (!context.streaming || !fenceStillOpen(token.raw)) highlightCode(code, token.text, language, context);
  return block;
}

function renderToken(token, context, depth) {
  const {document, labels} = context;
  reserveNode(context, depth);
  if (wraps.has(token.type)) {
    return appendTokens(document.createElement(token.type === 'paragraph' ? 'p' : token.type), token.tokens, context, depth + 1);
  }
  switch (token.type) {
    case 'space':
    case 'def':
      return null;
    case 'heading': {
      const level = Math.min(6, Math.max(1, token.depth));
      return appendTokens(document.createElement('h' + level), token.tokens, context, depth + 1);
    }
    case 'list': {
      const list = document.createElement(token.ordered ? 'ol' : 'ul');
      if (token.ordered && Number.isSafeInteger(token.start)) list.start = token.start;
      return appendTokens(list, token.items, context, depth + 1);
    }
    case 'list_item': {
      const item = document.createElement('li');
      if (token.task) item.className = 'v3-chat-task';
      return appendTokens(item, token.tokens, context, depth + 1);
    }
    case 'checkbox': {
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = token.checked;
      box.disabled = true;
      box.setAttribute('aria-label', token.checked ? labels.checked : labels.unchecked);
      return box;
    }
    case 'table':
      return renderTable(token, context, depth + 1);
    case 'code':
      return renderCode(token, context);
    case 'codespan': {
      const code = document.createElement('code');
      code.textContent = token.text;
      return code;
    }
    case 'link': {
      const url = allowedLink(document, token.href);
      const link = document.createElement(url ? 'a' : 'span');
      if (url) {
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        if (token.title) link.title = visibleText(token.title).slice(0, 512);
      }
      return appendTokens(link, token.tokens, context, depth + 1);
    }
    case 'image': {
      const alt = document.createElement('span');
      alt.className = 'v3-chat-image-alt';
      alt.textContent = visibleText(token.text);
      return alt;
    }
    case 'html': {
      const raw = document.createElement(token.block ? 'div' : 'span');
      raw.className = 'v3-chat-raw';
      raw.textContent = token.raw;
      return raw;
    }
    case 'br':
    case 'hr':
      return document.createElement(token.type);
    case 'text':
    case 'escape':
      return token.tokens
        ? appendTokens(document.createElement('span'), token.tokens, context, depth + 1)
        : document.createTextNode(visibleText(token.text));
    default:
      return document.createTextNode(token.raw ?? '');
  }
}

export function renderChatMarkdown(container, value, {locale, streaming = false} = {}) {
  const document = container?.ownerDocument;
  if (!document || typeof container.replaceChildren !== 'function') throw new TypeError('Chat Markdown requires a DOM container.');
  const text = String(value ?? '');
  const source = text.length > MAX_MESSAGE_CHARS ? text.slice(0, MAX_MESSAGE_CHARS) + '\n…' : text;
  const language = /^zh\b/i.test(locale ?? document.documentElement.lang) ? 'zh' : 'en';
  installStyle(document);
  container.classList.add('v3-chat-markdown');

  const previous = sessions.get(container);
  const owned = previous?.entries.length === container.childNodes.length &&
    previous.entries.every((entry, index) => entry.node === container.childNodes[index]);
  const samePresentation = owned && previous.language === language && previous.streaming === streaming;
  if (samePresentation && previous.source === source) return;

  try {
    const tokens = lexer.lexer(source);
    const links = JSON.stringify(tokens.links);
    const context = {document, container, labels:translations[language], streaming, remaining:MAX_RENDER_NODES};
    const entries = [];
    let index = 0;
    const reuse = samePresentation && previous.links === links;
    for (const token of tokens) {
      if (token.type === 'space' || token.type === 'def') continue;
      const entry = previous?.entries[index];
      if (!reuse || entry?.type !== token.type || entry.raw !== token.raw) break;
      context.remaining -= entry.cost;
      entries.push(entry);
      index++;
    }
    const retained = index;
    const next = document.createDocumentFragment();
    for (const token of tokens.filter(token => token.type !== 'space' && token.type !== 'def').slice(retained)) {
      const before = context.remaining;
      const node = renderToken(token, context, 0);
      if (!node) continue;
      entries.push({node,type:token.type,raw:token.raw,cost:before - context.remaining});
      next.append(node);
    }

    if (owned) {
      for (const entry of previous.entries.slice(retained)) entry.node.remove();
      container.append(next);
    } else {
      container.replaceChildren(next);
    }
    sessions.set(container, {source, language, streaming, links, entries});
  } catch {
    // Keep the original message readable if an input hits a parser or DOM budget.
    const node = document.createTextNode(source);
    container.replaceChildren(node);
    sessions.set(container, {source, language, streaming, entries:[{node}]});
  }
}
