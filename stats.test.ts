import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { summarize } from './stats.ts';
const turn = (seq: number, type: string, time: number, id = 'a') => ({ seq, type, createdAt: time, scope: { kind: 'turn', turnId: id }, data: {} });
const usage = (seq: number, n: number) => ({ seq, type: 'thread/tokenUsage/updated', createdAt: seq * 1000, scope: { kind: 'thread' }, data: { tokenUsage: { total: { outputTokens: n } } } });
const tool = (seq: number, id: string, kind = 'toolCall') => ({ seq, type: 'item/started', createdAt: seq * 1000, scope: { kind: 'turn', turnId: 'a' }, data: { item: { id, type: kind } } });
test('calculates current turn from cumulative output, deduplicates tools', () => {
 const rows = [turn(1,'turn/started',1000,'old'), usage(2, 20), turn(3,'turn/completed',3000,'old'), turn(4,'turn/started',4000), tool(5,'t'), tool(6,'t'), tool(7,'reply','agentMessage'), usage(8,70), turn(9,'turn/completed',9000)];
 const result = summarize(rows,true); assert.equal(result.turn,2); assert.equal(result.start,4000); assert.equal(result.end,9000); assert.equal(result.output,50); assert.equal(result.tools,1);
});
test('does not invent output or turn number when history is truncated', () => {
 const result = summarize([turn(4,'turn/started',4000),usage(5,70)],false);
 assert.equal(result.output,null); assert.equal(result.turn,null); assert.equal(result.end,null);
});
test('first turn starts at zero only when history is complete', () => {
 assert.equal(summarize([turn(1,'turn/started',1000),usage(2,9)],true).output,9);
 assert.equal(summarize([turn(1,'turn/started',1000)],true).output,null);
});
test('reset cumulative counters never produces a negative speed', () => {
 assert.equal(summarize([usage(1,100),turn(2,'turn/started',2000),usage(3,10)],true).output,null);
});
test('does not treat a nested turn as a root turn', () => {
 const nested = {...turn(2,'turn/started',2000,'child'),data:{parentToolCallId:'tool'}};
 assert.equal(summarize([turn(1,'turn/started',1000),nested],true).turn,1);
});

test('Claude-like scoped per-turn usage fills a missing baseline', () => {
 const scoped = { ...usage(5, 12558), scope: {kind:'turn', turnId:'a'}, data: {tokenUsage: {total: {outputTokens: 12558}, last: {outputTokens: 12558}}} };
 const rows = [turn(1,'turn/started',1000,'old'), turn(2,'turn/completed',2000,'old'), turn(4,'turn/started',4000), scoped];
 assert.equal(summarize(rows,true).output,null);
 assert.equal(summarize(rows,true,true).output,12558);
 assert.equal(summarize([...rows.slice(0,3), {...scoped, scope: {kind:'thread'}}],true,true).output,null);
});

test('Claude-like fallback never assigns another turn’s usage', () => {
 const wrong = { ...usage(5, 800), scope: { kind: 'turn', turnId: 'old' }, data: {tokenUsage: {total: {outputTokens: 800}, last: {outputTokens: 800}}} };
 assert.equal(summarize([turn(1,'turn/started',1000,'old'), turn(2,'turn/completed',2000,'old'), turn(4,'turn/started',4000), wrong],true,true).output,null);
});

test('reports ACP context independently of token usage', () => {
 const context = {seq:2, type:'thread/contextWindowUsage/updated', createdAt:2000, scope:{kind:'thread'}, data:{used:115615,limit:1048576,estimated:false}};
 const result = summarize([turn(1,'turn/started',1000),context],true);
 assert.equal(result.contextUsed,115615); assert.equal(result.contextLimit,1048576); assert.equal(result.output,null);
});
test('session cost distinguishes estimate, billed, and pending', () => {
 const cost = (data: object) => ({seq:2,type:'thread/extensionState/updated',createdAt:2000,scope:{kind:'thread'},data:{kind:'polza/cost',...data}});
 assert.equal(summarize([turn(1,'turn/started',1000),cost({rub:3,unpriced:false,billed:{rub:2,pending:1}})],true).costEstimated,true);
 assert.equal(summarize([turn(1,'turn/started',1000),cost({rub:3,unpriced:false,billed:{rub:2,pending:0}})],true).costRub,2);
 assert.equal(summarize([turn(1,'turn/started',1000),cost({rub:3,unpriced:true})],true).costRub,null);
});

test('ambiguous zero cached or reasoning is not asserted as measured', () => {
 const event = {...usage(2, 10), data:{tokenUsage:{total:{outputTokens:10,inputTokens:20,cachedInputTokens:0,reasoningOutputTokens:0}}}};
 const result = summarize([turn(1,'turn/started',1000),event],true);
 assert.equal(result.cached,null); assert.equal(result.reasoning,null); assert.equal(result.input,20);
});
const reply = (seq: number, duration: number, outputTokens: number, id = 'a') => {
 const start = {...tool(seq,'m','agentMessage'), scope:{kind:'turn',turnId:id}};
 const first = seq * 1000 + 500;
 return [
  start,
  {...turn(seq+1,'item/agentMessage/delta',first,id),data:{itemId:'m'}},
  {...start,seq:seq+2,type:'item/completed',createdAt:first+duration},
  {...turn(seq+3,'thread/tokenUsage/updated',first+duration+100,id),data:{tokenUsage:{last:{outputTokens}}}},
 ];
};
const speed = (rows: Parameters<typeof summarize>[0], provider = 'codex') => summarize(rows,true,false,provider).generationSpeed;
const root = turn(1,'turn/started',0);
test('weights timed steps by duration and excludes waiting and overlapping tools', () => {
 const rows = [root,...reply(2,1000,100),tool(6,'x'),tool(7,'y'),
  {...tool(8,'x'),type:'item/completed'}, {...tool(9,'y'),type:'item/completed'},
  turn(10,'turn/completed',10000),turn(11,'turn/started',11000,'b'),...reply(20,3000,60,'b')];
 assert.equal(speed(rows),40);
 assert.equal(speed(rows,'claude-code'),40);
});
test('requires a matching positive interval and usage, ignoring nested steps', () => {
 const [start,delta,end,count] = reply(2,1000,100);
 assert.equal(speed([root,start,end,count]),null);
 assert.equal(speed([root,start,delta,end]),null);
 assert.equal(speed([root,...reply(2,0,100)]),null);
 assert.equal(speed([root,start,{...delta,data:{itemId:'other'}},end,count]),null);
 assert.equal(speed([root,...reply(2,1000,100,'child')]),null);
 assert.equal(speed([root,start,delta,end,{...count,data:{tokenUsage:{last:{outputTokens:100,reasoningOutputTokens:50}}}}]),null);
 assert.equal(speed([root,...reply(2,1000,100)],'acp'),null);
});
test('turn totals cannot be assigned to a single reply after tools', () => {
 const rows = [root,tool(2,'x'),{...tool(3,'x'),type:'item/completed'},...reply(4,1000,100)];
 assert.equal(speed(rows,'claude-code'),null);
 assert.equal(speed(rows),100);
});
