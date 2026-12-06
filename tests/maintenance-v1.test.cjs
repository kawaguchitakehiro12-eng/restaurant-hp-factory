const {test}=require('node:test'),assert=require('node:assert/strict'),{load}=require('./load-ts.cjs');
const {maintenanceStartBlocked:blocked,readMaintenanceWindow}=load('src/lib/service-ledger/maintenance-v1.ts');
const env={VERCEL_ENV:'preview',SALES_LEDGER_V2_ENABLED:'true',NEXT_PUBLIC_SUPABASE_URL:'https://mesexqltlpybptifwsox.supabase.co',
 SALES_MAINTENANCE_ENABLED:'true',SALES_MAINTENANCE_START_AT:'2026-12-04T17:00:00Z',SALES_MAINTENANCE_END_AT:'2026-12-04T20:00:00Z'};
test('Preview maintenance is start-inclusive, end-exclusive, and off outside the configured Preview',()=>{
 const from=Date.parse(env.SALES_MAINTENANCE_START_AT),until=Date.parse(env.SALES_MAINTENANCE_END_AT);
 assert.equal(blocked(env,from-1),false);
 assert.equal(blocked(env,from),true);
 assert.equal(blocked(env,until-1),true);
 assert.equal(blocked(env,until),false);
 assert.equal(blocked({...env,VERCEL_ENV:'production'},from),false);
 assert.equal(blocked({...env,SALES_MAINTENANCE_ENABLED:'false'},from),false);
});
test('a malformed explicitly enabled maintenance schedule blocks new starts',()=>{
 for(const start of ['', '2026-02-30T17:00:00Z','2026-12-04T20:00:00Z']){
  assert.equal(blocked({...env,SALES_MAINTENANCE_START_AT:start}),true);
 }
});
test('the operator display derives its schedule and status from the same policy used at admission',()=>{
 const from=Date.parse(env.SALES_MAINTENANCE_START_AT),until=Date.parse(env.SALES_MAINTENANCE_END_AT);
 for(const [when,state] of [[from-1,'scheduled'],[from,'active'],[until,'ended']]){
  assert.deepEqual(readMaintenanceWindow(env,when),{state,start:env.SALES_MAINTENANCE_START_AT,end:env.SALES_MAINTENANCE_END_AT});
 }
 assert.deepEqual(readMaintenanceWindow({...env,SALES_MAINTENANCE_END_AT:'invalid'}),{state:'invalid'});
});

test('customer notice shows the Preview schedule in JST and clears when the window ends',async()=>{
 const {renderToStaticMarkup}=require('react-dom/server');
 const from=Date.parse(env.SALES_MAINTENANCE_START_AT),until=Date.parse(env.SALES_MAINTENANCE_END_AT);
 const render=(when,settings=env)=>{
  const {PaymentMaintenanceNotice}=load('src/components/customer/PaymentMaintenanceNotice.tsx',{
   '@/lib/service-ledger/maintenance-v1':{readMaintenanceWindow:()=>readMaintenanceWindow(settings,when)},
  });
  return renderToStaticMarkup(PaymentMaintenanceNotice({operation:'新規支払い'}));
 };
 assert.match(render(from-1),/予定時間中.*2:00.*5:00/);
 assert.match(render(from),/role="alert".*メンテナンス中/);
 assert.equal(render(until),'');
 assert.equal(render(from,{...env,VERCEL_ENV:'production'}),'');
});
