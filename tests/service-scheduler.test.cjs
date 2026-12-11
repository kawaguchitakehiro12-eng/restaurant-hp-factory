const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{load}=require('./load-ts.cjs');
const owner='11111111-1111-4111-8111-111111111111',runId='22222222-2222-4222-8222-222222222222',key='b'.repeat(64),time=1796180000000,body=JSON.stringify({runId}),sign=(v=body,t=String(time))=>crypto.createHmac('sha256',Buffer.from(key,'hex')).update('SAKUPAGE_LEDGER_JOBS_V1\n'+t+'\n'+v).digest('hex');
test('scheduler dedicated signature binds exact body and timestamp, rejects absent/invalid/expired credentials',()=>{const {verifySchedulerSignatureV1:v}=load('src/lib/service-ledger/scheduler-v1.ts');assert.equal(v(body,String(time),sign(),key,time),true);for(const args of [[body+' ',String(time),sign(),key,time],[body,String(time),sign(),key,time+60001],[body,String(time),sign(),undefined,time],[body,String(time),'0'.repeat(64),key,time],[body,String(time),sign(),key,NaN]])assert.equal(v(...args),false);});
function fixture({claimReplay=false,claimState='running',hasMore=false,items=['synthetic-a'],job='complete',readError=false,finishLost=false}={}){const calls=[],processed=[],db={rpc:async(name,args)=>{calls.push({name,args});if(name==='sales_job_run_v1'&&args.p_action==='claim')return{data:{runId,state:claimState,after:null,replayed:claimReplay},error:null};if(name==='sales_due_sites_v1')return{data:{items,hasMore},error:readError?{code:'READ'}:null};return{data:finishLost?null:{runId,saved:true,state:args.p_action==='complete'?'completed':'unknown'},error:null};}},m=load('src/lib/service-ledger/scheduler-v1.ts',{'./hp-jobs-v1':{runHpJobsV1:async(...args)=>{processed.push(args);return{outcome:job,results:[]};}}});return{db,m,calls,processed};}
test('scheduler claims before work, pins actor/limit and stores completion cursor without provider calls',async()=>{const f=fixture({hasMore:true,items:['a','b','c','d','e']});const r=await f.m.runScheduledLedgerPageV1(f.db,owner,runId);assert.equal(r.outcome,'complete');assert.equal(r.sites,5);assert.equal(f.calls[0].args.p_action,'claim');assert.equal(f.calls[1].args.p_limit,5);assert.equal(f.calls.at(-1).args.p_data.nextAfter,'e');assert.ok(f.processed.every(args=>args[1]===owner&&args[3]===3));});
test('scheduler never reexecutes a replay and records unknown or lost completion without retrying writes',async()=>{const replay=fixture({claimReplay:true});assert.equal((await replay.m.runScheduledLedgerPageV1(replay.db,owner,runId)).outcome,'already_claimed');assert.equal(replay.processed.length,0);for(const options of [{job:'unknown'},{readError:true},{finishLost:true}]){const f=fixture(options);assert.equal((await f.m.runScheduledLedgerPageV1(f.db,owner,runId)).outcome,'unknown');assert.equal(f.calls.filter(c=>c.args.p_action==='claim').length,1);}});
test('scheduler rejects unordered/oversized pages and preserves a durable unknown barrier',async()=>{for(const items of [['b','a'],['a','a'],['a','b','c','d','e','f']]){const f=fixture({items});assert.equal((await f.m.runScheduledLedgerPageV1(f.db,owner,runId)).outcome,'unknown');assert.equal(f.processed.length,0);assert.equal(f.calls.at(-1).args.p_action,'unknown');}});
test('scheduler records follow-up and review counts without automatically approving billing conflicts',async()=>{for(const [job,k]of [['limit_reached','followUp'],['needs_owner_review','review']]){const f=fixture({job});assert.equal((await f.m.runScheduledLedgerPageV1(f.db,owner,runId))[k],1);}});
test('replayed unresolved run remains explicitly running/unknown, never reported as completed',async()=>{for(const state of ['running','unknown','completed']){const f=fixture({claimReplay:true,claimState:state}),r=await f.m.runScheduledLedgerPageV1(f.db,owner,runId);assert.equal(r.state,state);assert.equal(r.outcome,'already_claimed');assert.equal(f.processed.length,0);}});
test('machine route is disabled by default, requires signed bounded body and never accepts actor/provider actions',async()=>{const names=['SERVICE_LEDGER_SCHEDULER_ENABLED','SERVICE_LEDGER_SCHEDULER_KEY','SERVICE_LEDGER_SCHEDULER_OWNER_ID'],old=names.map(k=>process.env[k]);let writes=0,replayState=null;try{const route=load('src/app/api/internal/service-jobs/route.ts',{'@/lib/service-ledger/config':{ledgerPreviewEnabled:()=>true,schedulerRecoveryEnabled:()=>false},'@/lib/supabase/admin':{createAdminDbClient:()=>({})},'@/lib/service-ledger/scheduler-v1':{...load('src/lib/service-ledger/scheduler-v1.ts'),runScheduledLedgerPageV1:async(_db,actor,id,_receipt,recoveryEnabled)=>{assert.equal(recoveryEnabled,false);assert.equal(actor,owner);assert.equal(id,runId);writes++;return replayState?{outcome:'already_claimed',state:replayState,runId}:{outcome:'complete',runId};}}});
 const request=(payload,valid=true)=>{const t=String(Date.now()),signature=crypto.createHmac('sha256',Buffer.from(key,'hex')).update('SAKUPAGE_LEDGER_JOBS_V1\n'+t+'\n'+payload).digest('hex');return new Request('https://preview.invalid/api/internal/service-jobs',{method:'POST',headers:{'content-type':'application/json','x-sakupage-time':t,'x-sakupage-signature':valid?signature:'f'.repeat(64)},body:payload});};
 delete process.env.SERVICE_LEDGER_SCHEDULER_ENABLED;assert.equal((await route.POST(request(body))).status,503);process.env.SERVICE_LEDGER_SCHEDULER_ENABLED='true';process.env.SERVICE_LEDGER_SCHEDULER_KEY=key;process.env.SERVICE_LEDGER_SCHEDULER_OWNER_ID=owner;
 assert.equal((await route.POST(request(body,false))).status,401);assert.equal(writes,0);assert.equal((await route.POST(request(JSON.stringify({runId,actor:'foreign',action:'charge'})))).status,400);assert.equal((await route.POST(request('a'.repeat(301)))).status,400);assert.equal((await route.POST(request(body))).status,200);assert.equal(writes,1);for(const [state,status]of [['unknown',503],['running',409],['completed',200]]){replayState=state;assert.equal((await route.POST(request(body))).status,status);}
 }finally{names.forEach((name,i)=>{if(old[i]===undefined)delete process.env[name];else process.env[name]=old[i];});}});
test('ledger health uses a separate signature and distinguishes missing, stale, unresolved and recovery',async()=>{
 const env={SALES_LEDGER_MONITOR_ENABLED:'true',SALES_LEDGER_MONITOR_KEY:key,SERVICE_LEDGER_SCHEDULER_OWNER_ID:owner,SALES_LEDGER_MONITOR_MAX_AGE_MINUTES:'15'};
 const previous=Object.fromEntries(Object.keys(env).map(name=>[name,process.env[name]]));
 try{
  Object.assign(process.env,env);
  let unresolved=[],completed=[];
  const db={from(table){
   const query={select:()=>query,eq:()=>query,in:()=>query,is:()=>query,order:()=>query,
    maybeSingle:async()=>({data:{role:'owner'}}),
    limit:async()=>({data:table==='sales_job_runs'?(query.checkingUnresolved?unresolved:completed):[]})};
   query.in=()=>{query.checkingUnresolved=true;return query;};
   return query;
  }};
  const route=load('src/app/api/internal/service-jobs/health/route.ts',{
   '@/lib/service-ledger/config':{ledgerPreviewEnabled:()=>true,schedulerRecoveryEnabled:()=>false},
   '@/lib/supabase/admin':{createAdminDbClient:()=>db},
  });
  const probe=async(scope='SAKUPAGE_LEDGER_HEALTH_V1')=>{
   const ts=String(Date.now()), signature=crypto.createHmac('sha256',Buffer.from(key,'hex')).update(scope+'\n'+ts+'\n').digest('hex');
   const response=await route.GET(new Request('https://preview.invalid/api/internal/service-jobs/health',{headers:{'x-sakupage-time':ts,'x-sakupage-signature':signature}}));
   return [response.status,(await response.json()).state];
  };
  assert.deepEqual(await probe('SAKUPAGE_LEDGER_JOBS_V1'),[401,'unauthorized']);
  assert.deepEqual(await probe(),[503,'missing']);
  completed=[{finished_at:new Date(Date.now()-16*60_000).toISOString()}];
  assert.deepEqual(await probe(),[503,'stale']);
  unresolved=[{state:'unknown'}];
  assert.deepEqual(await probe(),[503,'unresolved']);
  unresolved=[];
  completed=[{finished_at:new Date(Date.now()-1000).toISOString()}];
  assert.deepEqual(await probe(),[200,'healthy']);
 }finally{
  for(const [name,value]of Object.entries(previous))if(value===undefined)delete process.env[name];else process.env[name]=value;
 }
});
