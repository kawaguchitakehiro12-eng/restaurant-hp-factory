export const APPLICATION_FIELDS=['kind','legalName','tradeName','representative','applicant','address','phone','email','invoiceName','corporateNumber','storeName','storeAddress','storePhone','domain1','domain2','domain3','domain4','domain5'] as const;
export type ApplicationProfile=Record<typeof APPLICATION_FIELDS[number],string>;
export class ApplicationInputError extends Error{}
export function parseApplicationProfile(value:unknown,verifiedEmail:string,complete=false):ApplicationProfile{
 if(!value||typeof value!=='object'||Array.isArray(value))throw new ApplicationInputError('契約者情報の形式を確認してください。');
 const input=value as Record<string,unknown>;
 if(Object.keys(input).some(k=>!APPLICATION_FIELDS.includes(k as typeof APPLICATION_FIELDS[number])))throw new ApplicationInputError('登録できない項目が含まれています。');
 const profile=Object.fromEntries(APPLICATION_FIELDS.map(k=>{const v=input[k]??'';if(typeof v!=='string'||v.length>(['address','storeAddress'].includes(k)?1000:254)||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v))throw new ApplicationInputError('入力内容・文字数を確認してください。');return[k,v.trim()];})) as ApplicationProfile;
 if(profile.email&&profile.email.toLowerCase()!==verifiedEmail.toLowerCase())throw new ApplicationInputError('認証済みのメールアドレスと一致しません。');
 profile.email=verifiedEmail.toLowerCase();
 if(profile.kind&&!['sole','corporation'].includes(profile.kind))throw new ApplicationInputError('個人事業主・法人の区分を確認してください。');
 if(profile.corporateNumber&&!/^\d{13}$/.test(profile.corporateNumber))throw new ApplicationInputError('法人番号は13桁の数字で入力してください。');
 const domains:string[]=[];
 for(const k of ['domain1','domain2','domain3','domain4','domain5'] as const){const raw=profile[k].toLowerCase();if(!raw)continue;let v='';try{if(/[\s/\\?#:@%]/.test(raw))throw Error();v=new URL('https://'+raw).hostname;}catch{throw new ApplicationInputError('希望ドメインはURLではなく.comのドメイン名を入力してください。');}if(!/^(?!-)[a-z0-9-]{1,63}(?<!-)\.com$/.test(v))throw new ApplicationInputError('希望ドメインは.comのドメイン名を入力してください。');if(domains.includes(v))throw new ApplicationInputError('希望ドメインは異なる名前を入力してください。');profile[k]=v;domains.push(v);}
 if(complete){const required=['kind','representative','address','phone','invoiceName','storeName','storeAddress','storePhone','domain1','domain2','domain3',...(profile.kind==='corporation'?['legalName','applicant']:[])] as (keyof ApplicationProfile)[];if(required.some(k=>!profile[k]))throw new ApplicationInputError('必須項目を入力してください。');}
 return profile;
}
export function applicationToken(hash:string){const m=/^#application=([A-Za-z0-9_-]{43})$/.exec(hash);return m?.[1]??null;}
