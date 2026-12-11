const {test}=require('node:test');
const assert=require('node:assert/strict');
const {renderToStaticMarkup}=require('react-dom/server');
const {load}=require('./load-ts.cjs');

test('mail monitor warns at projected daily or monthly test notification thresholds',async()=>{
 const keys=['SALES_MAIL_MONITOR_DAY_LIMIT','SALES_MAIL_MONITOR_MONTH_LIMIT'];
 const original=keys.map(key=>process.env[key]);
 for(const key of keys)delete process.env[key];
 try{
  for(const [today,month,pending,warning] of [[78,2398,1,false],[79,100,1,true],[1,2399,1,true]]){
   let index=0;
   const counts=[today,month,0,pending];
   const {MailReservationMonitor}=load('src/components/admin/MailReservationMonitor.tsx',{
    '@/lib/supabase/admin':{createAdminDbClient:()=>({from(table){
     const count=counts[index++];
     const filters=[];
     const chain={
      select(column,options){assert.equal(column,'id');assert.equal(options.head,true);return chain;},
      gte(){return chain;},lte(){return chain;},in(){return chain;},
      eq(field,value){filters.push([field,value]);return chain;},
      then(resolve){if(table==='sales_mail_outbox')assert.deepEqual(filters,[['state','pending'],['payload->>testOnly','true']]);return Promise.resolve({count,error:null}).then(resolve);},
     };
     return chain;
    }})},
   });
   assert.equal(renderToStaticMarkup(await MailReservationMonitor()).includes('role="alert"'),warning);
  }
 }finally{
  keys.forEach((key,index)=>{if(original[index]===undefined)delete process.env[key];else process.env[key]=original[index];});
 }
});
