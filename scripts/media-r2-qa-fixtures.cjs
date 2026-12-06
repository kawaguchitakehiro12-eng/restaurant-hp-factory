'use strict';

const {createHash}=require('node:crypto');
const {mkdir,writeFile}=require('node:fs/promises');
const {resolve,join}=require('node:path');
const sharp=require('sharp');

async function main(){
 const output=process.argv[2];
 if(!output)throw Error('OUTPUT_DIRECTORY_REQUIRED');
 const directory=resolve(output);
 const scope='sakupage-preview-media-qa-20261204';
 const imageKey='sites/synthetic-r2-qa/fixture.webp';
 const bytes=await sharp({create:{width:16,height:16,channels:3,background:'#426581'}}).webp().toBuffer();
 const digest=createHash('sha256').update(bytes).digest('hex');
 await mkdir(directory);
 const entries=['images','policies','backups'].map(role=>[
  role,'readiness/'+scope+'.json',JSON.stringify({scope,role,testOnly:true})+'\n',
 ]);
 entries.push(['images',imageKey,bytes],['backups','restore-fixtures/'+scope+'/'+imageKey,bytes]);
 for(const [role,key,data] of entries){
  const parts=key.split('/');
  const file=parts.pop();
  const parent=join(directory,role,...parts);
  await mkdir(parent,{recursive:true});
  await writeFile(join(parent,file),data,{flag:'wx'});
 }
 console.log('/internal/r2-restore-proof/synthetic-r2-qa/fixture/'+digest);
}

main().catch(error=>{console.error(error.code??error.message);process.exitCode=1;});
