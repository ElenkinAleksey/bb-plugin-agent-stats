import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakePluginHost } from '@get-bb/plugin-sdk/testing';
import plugin from './dist/server.js';
test('loads bounded history once, then requests only newer events', async () => {
  const calls = [];
  const first = {seq: 4, type: 'turn/started', createdAt: 1000, scope: {kind:'turn',turnId:'one'}, data:{}, id:'e1', threadId:'t'};
  const {bb,harness} = createFakePluginHost({ pluginId:'agent-stats', sdk: {threads: {get: async () => ({providerId:'codex'}), events: {list: async args => { calls.push(args); return args.order === 'desc' ? [first] : []; }}}} });
  try {
    await plugin(bb);
    const result = await harness.behavior.callRpc('stats', {threadId:'t'});
    assert.equal(result.turn, 1);
    await harness.behavior.callRpc('stats', {threadId:'t'});
    assert.equal(calls.length, 1);
    await new Promise(resolve => setTimeout(resolve, 2600));
    await harness.behavior.callRpc('stats', {threadId:'t'});
    assert.equal(calls.length, 2);
    assert.equal(calls[1].afterSeq, 4);
    assert.equal(calls[1].order, 'asc');
  } finally { await harness.lifecycle.dispose(); }
});
test('projects first text delta and returns only the estimated speed', async () => {
  const item = {id:'m',type:'agentMessage'};
  const rows = [
    ['turn/started',{}],
    ['item/started',{item}],
    ['item/agentMessage/delta',{itemId:'m',delta:'private text'}],
    ['item/agentMessage/delta',{itemId:'m',delta:'more'}],
    ['item/completed',{item}],
    ['thread/tokenUsage/updated',{tokenUsage:{last:{outputTokens:80}}}],
  ].map(([type,data],i)=>({type,data,seq:i+1,createdAt:i*1000,scope:{kind:'turn',turnId:'one'}}));
  const {bb,harness} = createFakePluginHost({pluginId:'agent-stats',sdk:{threads:{
    get: async () => ({providerId:'codex'}),
    events: {list: async args => rows.filter(row=>args.types.includes(row.type)).reverse()}
  }}});
  try {
    await plugin(bb);
    const result = await harness.behavior.callRpc('stats',{threadId:'t'});
    assert.equal(result.generationSpeed,40);
    assert.ok(!JSON.stringify(result).includes('private text'));
  } finally { await harness.lifecycle.dispose(); }
});
