import 'server-only';
import postgres from 'postgres';

const project='mesexqltlpybptifwsox';
const login='sakupage_stage5_backup_login';
const qaLogin='sakupage_stage5_qa_backup_login';
const qaProjectId='prj_0gYnSB9xPMExdtPuthfykVE95GF3';
// Supabase Root 2021 CA from the dedicated Preview DB SSL settings.
const supabasePreviewCa = `-----BEGIN CERTIFICATE-----
MIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL
BQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l
dyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh
c2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow
azELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD
YXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug
Um9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW
QyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q
DmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2
GtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi
cvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4
O4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt
NaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX
uXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt
aUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU
tVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b
VW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6
jB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx
Cea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2
CMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P
o/bKiIz+Fq8=
-----END CERTIFICATE-----`;

async function readFixture(connection:string,query:string){
 const url=new URL(connection);
 const expectedLogin=process.env.VERCEL_PROJECT_ID===qaProjectId&&process.env.VERCEL_ENV==='preview'&&
  process.env.VERCEL_GIT_COMMIT_REF==='verify/integrated-service-20261206'?qaLogin:login;
 if(url.protocol!=='postgresql:'||url.pathname!=='/postgres'||url.search||url.hash||
  url.username!==expectedLogin+'.'+project||!url.password||url.port!=='5432'||
  !/^aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname)){
  throw Error('BACKUP_READER_CONFIGURATION');
 }
 const sql=postgres(connection,{ssl:{ca:supabasePreviewCa,rejectUnauthorized:true},max:1,connect_timeout:5,prepare:false});
 try{
  return await sql.begin('read only',async tx=>{
   await tx.unsafe('set local role sakupage_stage5_backup_reader');
   await tx.unsafe("set local statement_timeout = '10s'");
   const [row]=await tx.unsafe(query);
   if(!row?.snapshot)throw Error('BACKUP_READER_EMPTY');
   return row.snapshot;
  });
 }finally{
  await sql.end({timeout:2});
 }
}

export function readStage5BackupFixture(connection:string){
 return readFixture(connection,'select stage5_backup_reader.capture_fixture() as snapshot');
}

export function readStage5RestoreSafety(connection:string){
 return readFixture(connection,'select stage5_backup_reader.restore_safety() as snapshot');
}

export async function readStage5DatabaseBytes(connection:string):Promise<number>{
 const bytes=Number(await readFixture(connection,'select pg_catalog.pg_database_size(pg_catalog.current_database()) as snapshot'));
 if(!Number.isSafeInteger(bytes)||bytes<=0)throw Error('BACKUP_READER_INVALID_SIZE');
 return bytes;
}
