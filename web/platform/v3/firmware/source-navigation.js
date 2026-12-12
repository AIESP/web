import {isFirmwareSourcePath} from './client.js';

// Source scopes can outlive their last controller. Never bind a retained folder
// to the primary by accident. Shared sources keep the user's chosen controller.
export function sourceBinding(project, path, activeId = 'primary') {
  const scopes = project.controllers?.firmwareScopes ?? [{id:'primary',root:''}];
  const targets = project.controllers?.targets ?? [{id:'primary',firmwareScopeId:'primary'}];
  const scope = scopes.find(item => item.root && path.startsWith(item.root)) ??
    scopes.find(item => !item.root);
  const owners = targets.filter(item => item.firmwareScopeId === scope?.id).map(item => item.id);
  return {root:scope?.root, scopeId:scope?.id, owners, controllerId:owners.includes(activeId) ? activeId : owners[0]};
}

export function firmwareEntry(target) {
  const files = target.files;
  const paths = Object.keys(files).sort();
  const sources = paths.filter(path => /\.(?:c|cpp)$/i.test(path));
  const entry = sources.find(path => {
    const code = files[path].replace(/\/\*[^]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, ' ');
    return /\bapp_main\s*\(\s*(?:void\s*)?\)\s*\{/.test(code);
  });
  const path = entry ?? sources.find(path => /^main\/main\.(c|cpp)$/i.test(path)) ?? sources[0] ?? paths[0];
  return path && target.firmware.root + path;
}

export function newSourcePath(target, input) {
  const relative = input.trim();
  if (!isFirmwareSourcePath(relative)) return {error:'invalid'};
  if (Object.keys(target.files).some(path => path.toLowerCase() === relative.toLowerCase())) return {error:'exists'};
  return {path:target.firmware.root + relative};
}

export function defaultSourcePath(target) {
  if (!Object.keys(target.files).some(path => /\.(c|cpp)$/i.test(path))) return 'main/main.c';
  let index = 1;
  while (true) {
    const path = `main/module${index === 1 ? '' : index}.c`;
    if (newSourcePath(target,path).path) return path;
    index++;
  }
}

// Literal, bounded results. Keep UTF-16 line/column offsets compatible with
// CodeMirror, including for non-ASCII strings and CRLF documents.
export function findProjectSource(files, query, limit = 80) {
  const needle = query.trim().toLowerCase();
  const results = [];
  if (!needle || limit <= 0) return {results,truncated:false};
  for (const path of Object.keys(files).sort()) {
    if (path.toLowerCase().includes(needle)) {
      if (results.length >= limit) return {results,truncated:true};
      results.push({path,line:1,column:1,excerpt:''});
    }
    const rows = files[path].split(/\r\n?|\n/);
    for (let i=0; i<rows.length; i++) {
      const row = rows[i], index = row.toLowerCase().indexOf(needle);
      if (index < 0) continue;
      if (results.length >= limit) return {results,truncated:true};
      const start = Math.max(0,index-32);
      results.push({path,line:i+1,column:index+1,excerpt:(start?'…':'')+row.slice(start,start+140).trim()});
    }
  }
  return {results,truncated:false};
}
