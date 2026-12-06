'use strict';

const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {writeFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {strict:assert}=require('node:assert');

const commit=process.argv[2],output=process.argv[3];
if(!commit||!/^[a-f0-9]{40}$/.test(commit)||!output)throw Error('STRIPE_PIN_EXACT_COMMIT_AND_OUTPUT_REQUIRED');
const root=execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim();
const git=(args,options={})=>execFileSync('git',['-C',root,...args],options);
const entries=git(['ls-tree','-rz','--full-tree',commit],{encoding:'utf8',maxBuffer:4*1024*1024})
 .split('\0').filter(Boolean).map(line=>{
  const match=/^(100644|100755) blob ([a-f0-9]{40})\t(.+)$/.exec(line);
  if(!match)throw Error('STRIPE_PIN_FILE_TYPE');
  const [,mode,object,path]=match;
  if(path.split('/').some(part=>!part||part==='.'||part==='..'||/^\.env(?:\.|$)/i.test(part))
   ||/[\\:\r\n]/.test(path)||/\.(pem|pfx|key)$/i.test(path))throw Error('STRIPE_PIN_PATH_DENIED');
  return{mode,object,path};
 });
if(!entries.length||entries.length>5000)throw Error('STRIPE_PIN_FILE_COUNT');
const blobs=git(['cat-file','--batch'],{input:entries.map(entry=>entry.object).join('\n')+'\n',maxBuffer:64*1024*1024});
let index=0;
const files=entries.map(entry=>{
 const lineEnd=blobs.indexOf(10,index);
 const header=/^([a-f0-9]{40}) blob (\d+)$/.exec(blobs.subarray(index,lineEnd).toString('ascii'));
 if(!header||header[1]!==entry.object)throw Error('STRIPE_PIN_BLOB_HEADER');
 const size=Number(header[2]);
 index=lineEnd+1;
 const data=blobs.subarray(index,index+size);
 index+=size+1;
 if(data.byteLength!==size||blobs[index-1]!==10)throw Error('STRIPE_PIN_BLOB_SIZE');
 return{path:entry.path,mode:entry.mode,bytes:size,sha256:createHash('sha256').update(data).digest('hex')};
});
assert.equal(index,blobs.length);
writeFileSync(resolve(output),JSON.stringify({branch:'verify/stripe-payments-sandbox-20261202',sourceCommit:commit,files},null,2)+'\n',{flag:'wx'});
console.log('Pinned '+files.length+' committed files from '+commit);
