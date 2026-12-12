import {
  EditorState, EditorView, bracketMatching, cpp, HighlightStyle, tags, defaultKeymap,
  highlightActiveLine, highlightActiveLineGutter, history, historyKeymap, indentOnInput,
  json, keymap, lineNumbers, lintGutter, lintKeymap, openLintPanel, openSearchPanel,
  placeholder, search, searchKeymap, setDiagnostics, syntaxHighlighting, unifiedMergeView,
} from './vendor/codemirror6.js?v=2';

const english = {
  source: 'Firmware source', empty: 'Open a source file from this project.',
  diff: 'Source changes', closeDiff: 'Back to source', saveFailed: 'Source save failed.',
};
const chinese = {
  source: '固件源码', empty: '从当前项目打开源文件。',
  diff: '源码变更', closeDiff: '返回源码', saveFailed: '源码保存失败。',
};
const chinesePhrases = {
  Find: '查找', Replace: '替换', next: '下一个', previous: '上一个', all: '全部',
  'match case': '区分大小写', regexp: '正则表达式', 'by word': '全词',
  replace: '替换', 'replace all': '全部替换', close: '关闭',
  'Go to line': '跳至行', go: '前往',
  'No diagnostics': '没有诊断', 'close diagnostics': '关闭诊断',
  'Fold line': '折叠行', 'Unfold line': '展开行', 'folded code': '已折叠的代码',
};
const severityNames = new Set(['error', 'warning', 'info', 'hint']);
const maxDiagnostics = 1_000;

// Keep the same editor, history and selection while the interface changes theme.
// The chat code blocks use the same token colors.
const syntax = HighlightStyle.define([
  {tag:tags.meta,color:'var(--syntax-property,#404740)'},
  {tag:tags.keyword,color:'var(--syntax-keyword,#708)'},
  {tag:[tags.atom,tags.bool,tags.url,tags.labelName],color:'var(--syntax-literal,#219)'},
  {tag:[tags.literal,tags.inserted],color:'var(--syntax-number,#164)'},
  {tag:[tags.string,tags.deleted],color:'var(--syntax-string,#a11)'},
  {tag:[tags.regexp,tags.escape,tags.special(tags.string)],color:'var(--syntax-literal,#a04000)'},
  {tag:tags.definition(tags.variableName),color:'var(--syntax-function,#00f)'},
  {tag:tags.local(tags.variableName),color:'var(--syntax-property,#30a)'},
  {tag:[tags.typeName,tags.namespace,tags.className],color:'var(--syntax-type,#17654b)'},
  {tag:[tags.special(tags.variableName),tags.macroName],color:'var(--syntax-property,#256)'},
  {tag:tags.definition(tags.propertyName),color:'var(--syntax-property,#00c)'},
  {tag:tags.comment,color:'var(--syntax-comment,#86501e)'},
  {tag:tags.invalid,color:'var(--syntax-error,#b72727)'},
]);

const theme = EditorView.theme({
  '&': {
    backgroundColor: 'var(--editor-bg,#fcfdfc)',
    color: 'var(--editor-ink,#1b2924)',
    height: '100%',
    minHeight: '8rem',
    textAlign: 'left',
  },
  '&.cm-focused': {outline: '1px solid var(--editor-focus,#326a53)', outlineOffset: '-1px'},
  '.cm-scroller': {
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    fontSize: '13px',
    lineHeight: '1.6',
    overscrollBehavior: 'contain',
  },
  '.cm-content': {padding: '0.55rem 0', caretColor: 'var(--editor-focus,#204b35)'},
  '.cm-gutters': {color: 'var(--editor-muted,#52675c)', backgroundColor: 'var(--editor-bar,#f3f7f4)', borderRightColor: 'var(--line,#d8e5dc)'},
  '.cm-activeLineGutter, .cm-activeLine': {backgroundColor: 'var(--editor-active,#eaf4ec)'},
  '.cm-panel.cm-search': {backgroundColor: 'var(--editor-bar,#f3f7f4)', whiteSpace: 'normal'},
  '.cm-panel.cm-search input[type=text]': {maxWidth: 'min(13rem, 100%)'},
  '.cm-panel.cm-search button': {minHeight: '32px'},
});

function language(path) {
  if (/\.(?:c|cc|cpp|cxx|h|hh|hpp|hxx)$/i.test(path ?? '')) return cpp();
  if (/\.json$/i.test(path ?? '')) return json();
  return [];
}

function lineStart(state, line, column = 1) {
  if (!Number.isSafeInteger(line) || line < 1 || line > state.doc.lines ||
      !Number.isSafeInteger(column) || column < 1) return null;
  const row = state.doc.line(line);
  return Math.min(row.from + column - 1, row.to);
}

function normalizeDiagnostics(items) {
  if (!Array.isArray(items)) throw new TypeError('Diagnostics must be an array.');
  const result = [];
  for (const item of items.slice(0, maxDiagnostics)) {
    if (!item || typeof item.path !== 'string' || !item.path ||
        !Number.isSafeInteger(item.line) || item.line < 1 ||
        !severityNames.has(item.severity) || typeof item.message !== 'string') continue;
    const column = Number.isSafeInteger(item.column) && item.column > 0 ? item.column : 1;
    result.push({path:item.path, line:item.line, column, severity:item.severity, message:item.message.slice(0, 4_096)});
  }
  return result;
}

function nativeText(state) {
  return state.sliceDoc();
}

function lineSeparator(text) {
  return text.includes('\r\n') && !/(?<!\r)\n|\r(?!\n)/.test(text) ? '\r\n' : '\n';
}

/**
 * The workbench owns file selection and revision checks. This view keeps the
 * editor buffer available if the caller rejects a save.
 */
export function mountFirmwareEditor({
  container, locale = container?.ownerDocument.documentElement.lang,
  onChange = () => {}, onSave = () => {}, onOpenFile, onError,
} = {}) {
  if (!container?.ownerDocument) throw new TypeError('The source editor needs a DOM container.');
  const document = container.ownerDocument;
  const zh = /^zh\b/i.test(locale ?? '');
  const labels = zh ? chinese : english;
  const phrases = zh ? chinesePhrases : {};
  const shell = document.createElement('div');
  shell.className = 'aiesp-firmware-editor';
  shell.lang = zh ? 'zh-CN' : 'en';
  shell.setAttribute('data-i18n-skip', '');
  shell.setAttribute('translate', 'no');
  Object.assign(shell.style, {
    display:'flex', flexDirection:'column', flex:'1 1 auto', minHeight:'8rem', minWidth:'0',
    width:'100%', height:'100%', overflow:'hidden',
  });
  const editorHost = document.createElement('div');
  Object.assign(editorHost.style, {flex:'1 1 auto', minHeight:'0', minWidth:'0', overflow:'hidden'});
  const status = document.createElement('div');
  status.setAttribute('role', 'alert');
  status.hidden = true;
  shell.append(editorHost, status);
  container.append(shell);
  // Let CodeMirror handle shortcuts first. The document's device key mapping
  // must also ignore editable code and the focusable read-only review view.
  shell.addEventListener('keydown', event => event.stopPropagation());

  let activePath = null;
  let readOnly = true;
  let sourceSession = 0;
  let disposed = false;
  let diagnostics = [];
  let pendingSave = null;
  let diffView = null;
  let diffHost = null;
  let view;
  const buffers = new Map();

  function editorsExtensions(path, editable, label) {
    return [
      theme, EditorState.phrases.of(phrases), EditorState.readOnly.of(!editable),
      EditorView.editable.of(editable), EditorView.contentAttributes.of({
        'aria-label':label, 'aria-readonly':String(!editable), spellcheck:'false',
        autocorrect:'off', autocapitalize:'off', tabindex:'0',
      }),
      language(path), lineNumbers(), syntaxHighlighting(syntax),
      search(), keymap.of([...searchKeymap, ...lintKeymap, ...defaultKeymap]),
    ];
  }

  function makeSourceState(path, doc, editable) {
    return EditorState.create({
      doc,
      extensions:[
        editorsExtensions(path, editable, labels.source), EditorState.lineSeparator.of(lineSeparator(doc)),
        history(), highlightActiveLine(), highlightActiveLineGutter(), bracketMatching(), indentOnInput(),
        lintGutter(),
        keymap.of([{key:'Mod-s', run:() => {
          if (!readOnly) void flush().catch(() => {});
          return true;
        }}, ...historyKeymap]),
        placeholder(labels.empty),
        EditorView.updateListener.of(update => {
          if (update.docChanged && activePath) onChange(nativeText(update.state), {path:activePath});
        }),
      ],
    });
  }

  view = new EditorView({state:makeSourceState(null, '', false), parent:editorHost});

  function paintDiagnostics() {
    const marks = [];
    for (const item of diagnostics) {
      if (item.path !== activePath) continue;
      const from = lineStart(view.state, item.line, item.column);
      if (from === null) continue;
      const to = Math.min(view.state.doc.line(item.line).to, from + 1);
      marks.push({from, to, severity:item.severity, message:item.message});
    }
    view.dispatch(setDiagnostics(view.state, marks));
  }

  function clearStatus() {
    status.hidden = true;
    status.textContent = '';
  }

  function closeDiff({focus = true} = {}) {
    if (!diffView) return;
    diffView.destroy();
    diffHost.remove();
    diffView = diffHost = null;
    editorHost.hidden = false;
    view.requestMeasure();
    if (focus) view.focus();
  }

  function setSource(path, content, locked) {
    if (disposed) return;
    closeDiff({focus:false});
    if (activePath === path && readOnly === locked && nativeText(view.state) === content) return;
    if (path && activePath && activePath!==path && !readOnly) {
      buffers.set(activePath,{state:view.state,top:view.scrollDOM.scrollTop,left:view.scrollDOM.scrollLeft});
      if (buffers.size>8) buffers.delete(buffers.keys().next().value);
    }
    const previous=buffers.get(path);
    buffers.delete(path);
    const reuse=previous && !locked && nativeText(previous.state)===content;
    sourceSession++;
    activePath = path;
    readOnly = locked;
    clearStatus();
    view.setState(reuse?previous.state:makeSourceState(path, content, !locked));
    view.scrollDOM.scrollTop=reuse?previous.top:0;
    view.scrollDOM.scrollLeft=reuse?previous.left:0;
    paintDiagnostics();
  }

  function flush() {
    if (disposed || !activePath || readOnly) return Promise.resolve();
    const path = activePath;
    const text = nativeText(view.state);
    const session = sourceSession;
    if (pendingSave) {
      const earlier = pendingSave;
      if (earlier.session === session && earlier.text === text) return earlier.result;
      return earlier.result.then(() => {
        if (sourceSession === session) return flush();
      });
    }
    clearStatus();
    const result = Promise.resolve().then(() => onSave({path,text})).catch(error => {
      if (!disposed && sourceSession === session) {
        status.textContent = error instanceof Error && error.message ? error.message : labels.saveFailed;
        status.hidden = false;
      }
      onError?.(error);
      throw error;
    }).finally(() => { pendingSave = null; });
    pendingSave = {session,text,result};
    return result;
  }

  return {
    openFile(path, content, {readOnly = false} = {}) {
      if (typeof path !== 'string' || !path || typeof content !== 'string') {
        throw new TypeError('Opening a source file requires its project path and text.');
      }
      setSource(path, content, readOnly);
    },
    clearFile() { buffers.clear();setSource(null, '', true); },
    getValue() { return nativeText(view.state); },
    focus() { if (!disposed) (diffView ?? view).focus(); },
    flush,
    requestMeasure() { if (!disposed) (diffView ?? view).requestMeasure(); },
    showSearch() { if (!disposed) return openSearchPanel(diffView ?? view); },
    showDiagnostics() { if (!disposed && activePath && !diffView) return openLintPanel(view); },
    setDiagnostics(items) {
      if (disposed) return;
      diagnostics = normalizeDiagnostics(items);
      paintDiagnostics();
    },
    async goToLocation({path = activePath, line, column = 1} = {}) {
      if (disposed || !path) return false;
      if (path !== activePath) await onOpenFile?.(path);
      if (disposed || path !== activePath) return false;
      const anchor = lineStart(view.state, line, column);
      if (anchor === null) return false;
      closeDiff({focus:false});
      view.dispatch({selection:{anchor}, scrollIntoView:true});
      view.focus();
      return true;
    },
    openDiff({path, before, after} = {}) {
      if (disposed) return;
      if (typeof path !== 'string' || !path || (before !== null && typeof before !== 'string') ||
          (after !== null && typeof after !== 'string')) {
        throw new TypeError('A source review needs the file path and both text versions.');
      }
      const section = document.createElement('div');
      const back = document.createElement('button');
      back.type = 'button';
      back.textContent = labels.closeDiff;
      back.addEventListener('click', () => closeDiff());
      const content = document.createElement('div');
      Object.assign(section.style, {display:'flex', flexDirection:'column', flex:'1 1 auto', minHeight:'0'});
      Object.assign(content.style, {flex:'1 1 auto', minHeight:'0', minWidth:'0', overflow:'hidden'});
      back.style.alignSelf = 'start';
      section.append(back, content);
      const state = EditorState.create({
        doc:after ?? '',
        extensions:[
          editorsExtensions(path, false, `${labels.diff} · ${path}`),
          unifiedMergeView({original:before ?? '', mergeControls:false, collapseUnchanged:{margin:3,minSize:8}, diffConfig:{scanLimit:500,timeout:100}}),
        ],
      });
      const review = new EditorView({state, parent:content});
      closeDiff({focus:false});
      diffHost = section;
      diffView = review;
      editorHost.hidden = true;
      shell.insertBefore(section, status);
      review.focus();
    },
    closeDiff,
    dispose() {
      if (disposed) return;
      disposed = true;
      closeDiff({focus:false});
      view.destroy();
      shell.remove();
    },
  };
}
