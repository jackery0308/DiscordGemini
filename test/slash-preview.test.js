'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const path = require('node:path');
const { config, createAskHandler } = require('../lib/ask');
const { createProvider } = require('../lib/provider');

const base = { DISCORD_GUILD_ID: '111111111111111111', DISCORD_CHANNEL_ID: '222222222222222222',
  DISCORD_PILOT_USER_ID: '333333333333333333', DISCORD_ASK_MODE: 'fixture' };
const enabled = { ...base, DISCORD_PREVIEW_ENABLED: 'yes',
  DISCORD_TOKEN: 'FAKE-TOKEN', CLIENT_ID: '444444444444444444' };
const cfg = config(base);
function interaction(overrides={}) {
  const calls=[];
  return {
    calls,
    isChatInputCommand: () => true, commandName: 'ask',
    guildId: '111111111111111111', channelId: '222222222222222222', user: { id: '333333333333333333', username: 'DoNotSendName' },
    options: { getBoolean: () => true, getString: () => '  sample question  ' },
    reply: async o => calls.push(['reply',o]),
    deferReply: async o => calls.push(['defer',o]),
    editReply: async o => calls.push(['edit',o]),
    ...overrides
  };
}
function isPrivateReply(i) {
  assert.equal(i.calls[0][1].flags,64);
  for (const [kind, opts] of i.calls)
    if(kind!=='defer') assert.deepEqual(opts.allowedMentions,{parse:[],repliedUser:false});
}
test('rejects elsewhere, other identity, DM, unconfigured scope and unconsented input',async()=>{
  let count=0;const answer=async()=>{count++;return 'answer'};
  const handler=createAskHandler(cfg,answer);
  for(const override of [
    {guildId:'guildB'}, {channelId:'channelB'}, {user:{id:'other'}},
    {guildId:null}, {options:{getBoolean:()=>false,getString:()=>{throw Error('must not read')}}},
    {options:{getBoolean:()=>null,getString:()=>{throw Error('must not read')}}}
  ]) { const i=interaction(override);await handler(i);isPrivateReply(i);assert.equal(i.calls.length,1); }
  const unset=interaction();
  await createAskHandler(config({}),answer)(unset);
  isPrivateReply(unset);assert.equal(count,0);
});
test('ordinary messages are not commands; old /remember never reads note',async()=>{
  let count=0;const h=createAskHandler(cfg,async()=>{count++});
  const ordinary=interaction({isChatInputCommand:()=>false});
  await h(ordinary);assert.deepEqual(ordinary.calls,[]);
  const legacy=interaction({commandName:'remember',options:{getString:()=>{throw Error('legacy note must not be read')}}});
  await h(legacy);isPrivateReply(legacy);assert.match(legacy.calls[0][1].content,/disabled/);
  assert.equal(count,0);
});
test('one private reply and only explicitly entered question sent to provider',async()=>{
  const prompts=[];const h=createAskHandler(cfg,async p=>{prompts.push(p);return '@everyone hello'});
  const i=interaction();await h(i);
  assert.deepEqual(prompts,['sample question']);
  assert.deepEqual(i.calls.map(c=>c[0]),['defer','edit']);isPrivateReply(i);
  assert.equal(i.calls[1][1].content,'@everyone hello');
  const second=interaction({options:{getBoolean:()=>true,getString:()=> 'second'}});
  await h(second);assert.deepEqual(prompts,['sample question','second']);
});
test('disabled and unset provider require no question and no call',async()=>{
  for(const [mode,answer] of [['disabled',async()=>{throw Error('not called')}],['gemini',null]]){
    const i=interaction({options:{getBoolean:()=>{throw Error('not read')}}});
    await createAskHandler({...cfg,mode},answer)(i);isPrivateReply(i);
    assert.match(i.calls[0][1].content,/disabled/);
  }
});
test('rejects missing, blank and oversized input; bounded output does not split emoji',async()=>{
  let count=0; const h=createAskHandler(cfg,async()=>{count++;return 'x'.repeat(1963)+'😀'.repeat(100)});
  for(const value of [null,' ','x'.repeat(1001)]){
    const i=interaction({options:{getBoolean:()=>true,getString:()=>value}});
    await h(i);isPrivateReply(i);assert.equal(i.calls.length,1);
  }
  assert.equal(count,0);
  const i=interaction();await h(i);
  const out=i.calls[1][1].content;assert.ok(out.length<=2000);
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(out));
  assert.match(out,/shortened/);
});
test('failed private defer, model failure and response failure never trigger automatic retry',async()=>{
  let count=0; const h=createAskHandler(cfg,async()=>{count++;throw Error('SYNTHETIC_SECRET')});
  await assert.rejects(h(interaction({deferReply:async()=>{throw Error('defer failed')}})));
  assert.equal(count,0);
  const i=interaction();await h(i);isPrivateReply(i);
  assert.equal(count,1);assert.doesNotMatch(i.calls[1][1].content,/SECRET/);
  await assert.rejects(h(interaction({editReply:async()=>{throw Error('send failure')}})));
  assert.equal(count,2);
  await h(interaction());assert.equal(count,3);
});
test('only one concurrent provider call, no silent queued requests',async()=>{
  let finish;let count=0;
  const h=createAskHandler(cfg,()=>{count++;return new Promise(r=>{finish=r})});
  const first=interaction();const pending=h(first);
  await Promise.resolve();const second=interaction();await h(second);
  assert.match(second.calls[0][1].content,/already/);assert.equal(count,1);
  finish('answer');await pending;
});
test('fixture mode is deterministic and no network request is attempted',async()=>{
  const request=()=>{throw Error('network forbidden')};
  const fn=createProvider({DISCORD_ASK_MODE:'fixture',Gemini_API_KEY:'fake'},request);
  assert.match(await fn('fictional'),/fixed sample answer/);
  assert.equal(createProvider({},request),null);
  assert.equal(createProvider({DISCORD_ASK_MODE:'gemini',Gemini_API_KEY:'fake',GEMINI_MODEL:'model'},request),null);
  assert.equal(createProvider({DISCORD_ASK_MODE:'gemini',DISCORD_GEMINI_REVIEWED:'yes',Gemini_API_KEY:'fake',GEMINI_MODEL:'../bad'},request),null);
});
const providerEnv={DISCORD_ASK_MODE:'gemini',DISCORD_GEMINI_REVIEWED:'yes',Gemini_API_KEY:'FAKE KEY',GEMINI_MODEL:'fixture-model'};
function res(data,ok=true){return {ok,json:async()=>data}}
const result=(text,reason='STOP')=>({candidates:[{finishReason:reason,content:{parts:[{text:'private thought',thought:true},{text}]}}]});
test('approved adapter sends a single stateless request to exact official origin and header',async()=>{
  const calls=[]; const fn=createProvider(providerEnv,async (url,opts)=>{
    calls.push([url,opts]);return res(result('hello'));
  });
  assert.equal(await fn('fictional text'),'hello');
  assert.equal(calls.length,1);
  assert.equal(calls[0][0],'https://generativelanguage.googleapis.com/v1beta/models/fixture-model:generateContent');
  const o=calls[0][1];assert.equal(o.headers['x-goog-api-key'],'FAKE KEY');
  assert.equal(o.method,'POST');assert.equal(o.redirect,'error');
  assert.ok(o.signal instanceof AbortSignal);
  assert.deepEqual(JSON.parse(o.body),{contents:[{role:'user',parts:[{text:'fictional text'}]}],generationConfig:{maxOutputTokens:512}});
});
test('adapter respects safety blocks and candidate status; no error body shown',async()=>{
  for(const response of [
    res({promptFeedback:{blockReason:'SAFETY'},...result('do not return')}),
    res(result('do not return','SAFETY')),
    res(result('do not return','RECITATION')),res({}),res({error:{message:'SECRET'}},false)
  ]) { const fn=createProvider(providerEnv,async()=>response);assert.match(await fn('test'),/^No answer/); }
  const max=createProvider(providerEnv,async()=>res(result('partial','MAX_TOKENS')));
  assert.match(await max('test'),/output limit reached/);
});
test('actual startup uses Guilds only, not legacy listeners, nor registration; safe default no login',async t=>{
  const clients=[], restCalls=[];
  class Client {
    constructor(opts){this.opts=opts;this.handlers={};this.logins=[];clients.push(this);}
    on(event,fn){this.handlers[event]=fn;}
    async login(token){this.logins.push(token);}
  }
  class Builder {
    constructor(){this.json={options:[]}}
    setName(n){this.json.name=n;return this}
    setDescription(d){this.json.description=d;return this}
    addStringOption(fn){return this.add('string',fn)}
    addBooleanOption(fn){return this.add('boolean',fn)}
    add(type,fn){const o={type};const b={setName:n=>(o.name=n,b),setDescription:d=>(o.description=d,b),setRequired:r=>(o.required=r,b),setMaxLength:l=>(o.maxLength=l,b)};fn(b);this.json.options.push(o);return this}
    toJSON(){return this.json}
  }
  class REST {setToken(token){this.token=token;return this}async put(route,data){restCalls.push({route,data})}}
  const oldLoad=Module._load;
  Module._load=function(n,...args){
    if(n==='dotenv')return {config(){}};
    if(n==='discord.js')return {Client,Events:{InteractionCreate:'interactionCreate'},GatewayIntentBits:{Guilds:1},
      SlashCommandBuilder:Builder,REST,Routes:{applicationGuildCommands:(app,guild)=>'/guilds/'+guild+'/apps/'+app+'/commands'}};
    if(n==='@google/generative-ai')throw Error('legacy SDK imported');
    return oldLoad.call(this,n,...args);
  };
  t.after(()=>{Module._load=oldLoad});
  t.mock.method(console,'log',()=>{});t.mock.method(console,'error',()=>{});
  const {start}=require('../index.js');
  const {deploy}=require('../deploy-commands.js');
  assert.equal(start({DISCORD_TOKEN:'legacy-token'}),null);
  assert.equal(start({...enabled,DISCORD_PILOT_USER_ID:''}),null);
  assert.equal(start({...enabled,DISCORD_GUILD_ID:'../invalid'}),null);
  assert.equal(clients.length,0);
  const client=start(enabled);
  assert.deepEqual(client.opts,{intents:[1]});
  assert.deepEqual(Object.keys(client.handlers),['interactionCreate']);
  assert.deepEqual(client.logins,['FAKE-TOKEN']);
  const i=interaction();await client.handlers.interactionCreate(i);
  isPrivateReply(i);assert.match(i.calls[1][1].content,/Offline demo/);
  assert.equal(restCalls.length,0);
  assert.equal(await deploy(enabled,[]),false);
  assert.equal(await deploy({...enabled,DISCORD_PREVIEW_ENABLED:'no'},['--apply']),false);
  assert.equal(restCalls.length,0);
  assert.equal(await deploy(enabled,['--apply']),true);
  assert.equal(restCalls.length,1);assert.match(restCalls[0].route,/guilds\/111111111111111111/);
  const [command]=restCalls[0].data.body;
  assert.equal(command.name,'ask');assert.deepEqual(command.options.map(o=>[o.name,o.required]),[['question',true],['consent',true]]);
  assert.equal(command.options[0].maxLength,1000);
});
