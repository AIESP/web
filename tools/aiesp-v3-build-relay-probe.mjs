#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { createFirmwareClient, createLocalModelProviderOptions } from '../web/platform/v3/firmware/client.js';

const args = parseArgs({options:{
  'host-bin':{type:'string'}, config:{type:'string'}, provider:{type:'string'}, model:{type:'string'}, receipt:{type:'string'},
}}).values;
if (!args['host-bin']) throw new Error('Pass --host-bin <aiesp-tool-host> and optionally --config <authorized config>.');
const origin = 'http://127.0.0.1:8088';
const evidence = {version:1, mode:'loopback authenticated relay', checks:[]};
const passed = (name, details = true) => {
  evidence.checks.push({name, details});
  console.log('ok', name);
};

async function withHost(settings, test) {
  const child = spawn(resolve(args['host-bin']), ['--llm-only', '--port', '0', '--origin', origin], {
    stdio:['ignore', 'pipe', 'inherit'], env:{...process.env, ...settings},
  });
  const stopped = once(child, 'close');
  const lines = createInterface({input:child.stdout});
  try {
    const [line] = await Promise.race([
      once(lines, 'line'), stopped.then(() => { throw new Error('Relay host did not start.'); }),
    ]);
    const info = JSON.parse(line);
    const pairing = JSON.parse(await readFile(info.pairingFile, 'utf8'));
    assert.equal(info.event, 'listening');
    assert.equal(info.profile, null);
    assert.ok(!line.includes(pairing.token));
    if (settings.AIESP_LLM_API_KEY) assert.ok(!line.includes(settings.AIESP_LLM_API_KEY));
    await test(pairing);
  } finally {
    lines.close();
    child.kill('SIGTERM');
    await stopped;
  }
}

const model = 'fixture-model';
const fixtureKey = 'fixture-header-value-6ZkbdS1G61';
const fixtureCalls = [];
let disconnected;
const fixture = createServer(async (request, response) => {
  fixtureCalls.push({
    path: request.url, method: request.method, authorization: request.headers.authorization,
    anthropicKey: request.headers['x-api-key'], anthropicVersion: request.headers['anthropic-version'],
    cookie: request.headers.cookie,
  });
  if (request.url === '/provider/models') {
    response.writeHead(200, {'Content-Type':'application/json','Set-Cookie':'fixture=secret'});
    response.end(JSON.stringify({data:[{id:model}]}));
    return;
  }
  let body = '';
  for await (const chunk of request) body += chunk.toString();
  const input = JSON.parse(body);
  if(input.messages[0].content==='thinking')fixtureCalls.at(-1).parameters=input;
  if (input.messages[0].content === 'redirect') {
    response.writeHead(302, {Location:'/unexpected'});
    response.end(fixtureKey);
    return;
  }
  if (input.messages[0].content === 'upstream rejection') {
    response.writeHead(401, {'Content-Type':'application/json'});
    response.end(JSON.stringify({error:fixtureKey}));
    return;
  }
  if (input.messages[0].content === 'cancel stream') {
    response.writeHead(200, {'Content-Type':'text/event-stream'});
    response.write('data: {"content":"The controlled response will stay open until the client cancels."}\n\n');
    response.once('close', () => disconnected?.());
  } else if (input.stream) {
    response.writeHead(200, {'Content-Type':'text/event-stream'});
    response.write('data: {"content":"' + fixtureKey.slice(0, 12));
    setTimeout(() => response.end(fixtureKey.slice(12) + '"}\n\ndata: [DONE]\n\n'), 35);
  } else {
    response.writeHead(200, {'Content-Type':'application/json'});
    response.end(JSON.stringify({model:input.model, content:'fixture round trip'}));
  }
});
fixture.listen(0, '127.0.0.1');
await once(fixture, 'listening');
const fixtureBase = 'http://127.0.0.1:' + fixture.address().port + '/provider';

function payload(model, content, stream = false) {
  return {model, messages:[{role:'user', content}], stream, max_tokens:2048};
}

function pairedCompletion(pairing, protocol, model) {
  const options = createLocalModelProviderOptions({
    ...pairing, protocol, model,
    fetchImpl:(url, req) => fetch(url, {...req, headers:{...req.headers, Origin:origin}}),
  });
  const route = options.baseURL + (options.protocol === 'anthropic' ? '/messages' : '/chat/completions');
  return (body, extra) => options.fetchImpl(route, {
    method:'POST', headers:{'x-api-key':'browser-provided-header', Cookie:'browser=secret'},
    body:JSON.stringify(body), ...extra,
  });
}

try {
  for (const protocol of ['openai-compatible', 'anthropic']) {
    await withHost({
      AIESP_LLM_BASE_URL:fixtureBase, AIESP_LLM_PROTOCOL:protocol, AIESP_LLM_MODEL:model, AIESP_LLM_API_KEY:fixtureKey,
    }, async pairing => {
      const health = await createFirmwareClient(pairing).health();
      assert.equal(health.buildAvailable, false);
      assert.deepEqual(health.llm, {available:true, protocol, model});
      assert.ok(!JSON.stringify(health).includes(fixtureBase) && !JSON.stringify(health).includes(fixtureKey));
      const auth = {Authorization:'Bearer ' + pairing.token};
      const exposed = await fetch(pairing.baseUrl + '/v1/llm/models', {headers:{...auth, Origin:origin}});
      assert.equal(exposed.status, 200);
      assert.equal(exposed.headers.get('set-cookie'), null);
      assert.deepEqual(await exposed.json(), {data:[{id:model}]});
      const complete = pairedCompletion(pairing, protocol, model);
      const result = await complete(payload(model, 'ordinary'));
      assert.equal(result.status, 200);
      assert.equal(result.headers.get('access-control-allow-origin'), origin);
      assert.deepEqual(await result.json(), {model, content:'fixture round trip'});
      const last = fixtureCalls.at(-1);
      if (protocol === 'openai-compatible') {
        assert.equal(last.path, '/provider/chat/completions');
        assert.equal(last.authorization, 'Bearer ' + fixtureKey);
        assert.equal(last.anthropicKey, undefined);
      } else {
        assert.equal(last.path, '/provider/messages');
        assert.equal(last.authorization, undefined);
        assert.equal(last.anthropicKey, fixtureKey);
        assert.equal(last.anthropicVersion, '2023-06-01');
      }
      assert.equal(last.cookie, undefined);
      const common = {thinking:{type:'disabled'}};
      const compatible = [{reasoning_effort:'none'},{enable_thinking:false},{chat_template_kwargs:{enable_thinking:false}}];
      for(const option of [common,...(protocol==='anthropic'?[]:compatible)]){
        const input={...payload(model,'thinking'),...option};
        const response=await complete(input);
        assert.equal(response.status,200);
        await response.json();
        assert.deepEqual(fixtureCalls.at(-1).parameters,input);
      }
      const prior=fixtureCalls.length;
      for(const invalid of [
        {thinking:{type:'enabled'}},{thinking:{type:'disabled',extra:true}},{enable_thinking:true},
        {chat_template_kwargs:{enable_thinking:false,extra:'unrelated'}},{reasoning_effort:'high'},
        {...common,enable_thinking:false},...(protocol==='anthropic'?compatible:[]),
      ]){
        const response=await complete({...payload(model,'thinking'),...invalid});
        assert.equal(response.status,422);
        await response.text();
      }
      assert.equal(fixtureCalls.length,prior);
      passed(protocol+' accepts only one supported thinking opt-out');
      const stream = await complete(payload(model, 'streamed', true));
      assert.equal(stream.headers.get('content-type'), 'text/event-stream');
      assert.equal(await stream.text(), 'data: {"content":"[REDACTED]"}\n\ndata: [DONE]\n\n');

      let count = fixtureCalls.length;
      const wrongModel = await complete(payload('other-model', 'not allowed'));
      assert.equal(wrongModel.status, 422);
      const wrongPath = pairedCompletion(pairing, protocol === 'anthropic' ? 'openai-compatible' : 'anthropic', model);
      assert.equal((await wrongPath(payload(model, 'wrong protocol'))).status, 404);
      assert.equal((await fetch(pairing.baseUrl + '/v1/llm/models?next=x', {headers:auth})).status, 400);
      assert.equal((await fetch(pairing.baseUrl + '/v1/llm/models', {headers:{...auth, Origin:'https://other.example'}})).status, 403);
      assert.equal((await fetch(pairing.baseUrl + '/v1/llm/models')).status, 401);
      assert.equal(fixtureCalls.length, count);
      const redirect = await complete(payload(model, 'redirect'));
      assert.equal(redirect.status, 502);
      assert.equal(redirect.headers.get('location'), null);
      assert.equal((await redirect.json()).code, 'MODEL_REDIRECT');
      assert.equal(fixtureCalls.length, ++count);
      const rejection = await complete(payload(model, 'upstream rejection'));
      assert.equal(rejection.status, 401);
      assert.ok(!(await rejection.text()).includes(fixtureKey));
      assert.equal(fixtureCalls.length, ++count);
      passed(protocol + ' fixed route and headers, JSON/SSE, key redaction, origin and redirect refusal');
      if (protocol === 'openai-compatible') {
        const controller = new AbortController();
        const upstreamClosed = new Promise(resolve => { disconnected = resolve; });
        const active = await complete(payload(model, 'cancel stream', true), {signal:controller.signal});
        const reader = active.body.getReader();
        assert.ok((await reader.read()).value.length > 0);
        controller.abort();
        await assert.rejects(reader.read(), {name:'AbortError'});
        const deadline = setTimeout(() => disconnected(false), 4000);
        try {
          assert.notEqual(await upstreamClosed, false, 'Upstream stream stays alive after browser cancellation.');
        } finally {
          clearTimeout(deadline);
          reader.releaseLock();
        }
        passed('client cancellation closes an active upstream SSE connection');
      }
    });
  }
} finally {
  fixture.closeAllConnections();
  await new Promise(resolve => fixture.close(resolve));
}

if (args.config) {
  const config = JSON.parse(await readFile(resolve(args.config), 'utf8'));
  const selection = args.provider || 'strata';
  const provider = config.provider?.[selection];
  if (!provider) throw new Error('The authorized provider is missing from the supplied configuration.');
  const selectedModel = args.model || Object.keys(provider.models || {})[0];
  let key = provider.options?.apiKey || '';
  const reference = /^\{env:([A-Za-z_][A-Za-z0-9_]*)\}$/.exec(key);
  if (reference) key = process.env[reference[1]] || '';
  await withHost({
    AIESP_LLM_BASE_URL:provider.options?.baseURL,
    AIESP_LLM_PROTOCOL:'openai-compatible', AIESP_LLM_MODEL:selectedModel, AIESP_LLM_API_KEY:key,
  }, async pairing => {
    const complete = pairedCompletion(pairing, 'openai-compatible', selectedModel);
    const text = 'Answer with only the exact token AIESP_RELAY_READY.';
    const began = Date.now();
    const ordinary = await complete(payload(selectedModel, text), {signal:AbortSignal.timeout(75000)});
    assert.equal(ordinary.status, 200, 'Authorized LAN model JSON request failed');
    const raw = await ordinary.text();
    if (key) assert.ok(!raw.includes(key));
    const answer = JSON.parse(raw).choices?.[0]?.message?.content;
    assert.ok(answer?.includes('AIESP_RELAY_READY'), 'The LAN model did not produce the requested marker.');
    const streaming = await complete(payload(selectedModel, text, true), {signal:AbortSignal.timeout(75000)});
    assert.equal(streaming.status, 200, 'Authorized LAN model stream request failed');
    assert.equal(streaming.headers.get('content-type'), 'text/event-stream');
    const streamed = await streaming.text();
    if (key) assert.ok(!streamed.includes(key));
    const content = streamed.split(/\r?\n/).filter(line => line.startsWith('data: ')).map(line => line.slice(6))
      .filter(line => line !== '[DONE]').map(line => JSON.parse(line).choices?.[0]?.delta?.content || '').join('');
    assert.ok(content.includes('AIESP_RELAY_READY'), 'The LAN model stream did not contain the expected output.');
    passed('real authorized LAN model through native relay using JSON and SSE', {
      provider:selection, model:selectedModel, elapsedMs:Date.now()-began, authorizationForwardedPrivately:true,
    });
  });
}

if (args.receipt) await writeFile(resolve(args.receipt), JSON.stringify(evidence, null, 2) + '\n');
