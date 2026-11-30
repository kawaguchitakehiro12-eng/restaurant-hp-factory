/** Preserve the registered embed URL; never geocode or substitute a sample location. */
export function isTrustedMapUrl(value:string):boolean{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['www.google.com','maps.google.com','www.google.co.jp'].includes(u.hostname)&&(u.pathname==='/maps'||u.pathname.startsWith('/maps/'));}catch{return false;}}
export function mapLocationHint(value:string):string{if(!isTrustedMapUrl(value))return '';const u=new URL(value);return u.searchParams.get('q')||u.searchParams.get('query')||'埋め込み地点指定（登録住所との目視照合が必要）';}
