import test from 'node:test';
import assert from 'node:assert/strict';
import {createModelConnectionStore} from '../web/platform/v3/agent/connection-store.js';

const direct={mode:'direct',protocol:'openai-compatible',baseURL:'https://example.invalid/v1',model:'fixture',apiKey:'test-credential-marker'};
const local={mode:'local',baseUrl:'http://127.0.0.1:17839',token:'a'.repeat(64)};

test('Remembering a connection requires explicit consent before opening storage',async()=>{
  let opens=0;
  const store=createModelConnectionStore({indexedDB:{open(){opens++;throw new Error('storage should not open');}}});
  for(const confirmed of [undefined,false,'true',1]){
    await assert.rejects(store.save(direct,{confirmed}),{code:'MODEL_CONNECTION_CONSENT_REQUIRED'});
  }
  assert.equal(opens,0);
  store.close();
});

test('Invalid or ambiguous connection data is refused before touching storage',async()=>{
  let opens=0;
  let getterCalls=0;
  const store=createModelConnectionStore({indexedDB:{open(){opens++;throw new Error('storage should not open');}}});
  const invalidConfigs=[
    {...direct,owner:'fixture'},
    {...direct,baseURL:'https://user:credential@example.invalid/v1'},
    {...direct,baseURL:'https://example.invalid/v1?'},
    {...direct,model:'line\nbreak'},
    {...direct,get apiKey(){getterCalls++;return direct.apiKey;}},
    {...local,baseUrl:'http://example.invalid:17839'},
    {...local,baseUrl:'http://localhost:17839/v1/llm'},
    {...local,token:'expired-format'},
  ];
  for(const config of invalidConfigs){
    await assert.rejects(store.save(config,{confirmed:true}),{code:'INVALID_MODEL_CONNECTION'});
  }
  assert.equal(opens,0);
  assert.equal(getterCalls,0);
  store.close();
});

test('Unavailable storage returns a controlled failure without native error text',async()=>{
  const storageError='private browser storage detail';
  const store=createModelConnectionStore({indexedDB:{open(){throw new Error(storageError);}}});
  for(const operation of [()=>store.load(),()=>store.save(direct,{confirmed:true}),()=>store.clear()]){
    await assert.rejects(operation(),error=>error.code==='MODEL_CONNECTION_STORAGE_UNAVAILABLE'&&
      !error.message.includes(storageError)&&!error.message.includes(direct.apiKey));
  }
  store.close();
});
