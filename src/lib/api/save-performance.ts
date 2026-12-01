/** Numeric timing and sizes only. Never records content, identifiers, cookies or credentials. */
export class SavePerformance{
 private start=performance.now();private phases:Record<string,number>={};private requestBytes=0;private failedPhase:string|null=null;
 async time<T>(name:string,work:()=>Promise<T>):Promise<T>{const t=performance.now();try{return await work();}catch(error){this.failedPhase??=name;throw error;}finally{this.record(name,performance.now()-t);}}
 record=(name:string,ms:number)=>{if(/^[a-z_]+$/.test(name)&&Number.isFinite(ms))this.phases[name]=ms;};
 input(v:unknown){this.requestBytes=new TextEncoder().encode(JSON.stringify(v)).byteLength;}
 private databaseBytes:Record<string,number>={};
 transfer=(requestBytes:number,responseBytes:number)=>{if(Number.isSafeInteger(requestBytes)&&requestBytes>=0&&Number.isSafeInteger(responseBytes)&&responseBytes>=0)this.databaseBytes={requestBytes,responseBytes};};
 response(body:unknown,status=200){const t=performance.now(),text=JSON.stringify(body),bytes=new TextEncoder().encode(text).byteLength;this.record('serialize',performance.now()-t);this.record('total',performance.now()-this.start);
 if(process.env.NEXT_PUBLIC_SAKUPAGE_PREVIEW_ONLY==='true')console.info('[operator-save-server-performance]',{status,requestBytes:this.requestBytes,responseBytes:bytes,databaseBytes:this.databaseBytes,failedPhase:this.failedPhase,phases:{...this.phases}});
 return new Response(text,{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','Server-Timing':Object.entries(this.phases).map(([name,ms])=>name+';dur='+ms.toFixed(1)).join(', '),'X-SAKUPAGE-Request-Bytes':String(this.requestBytes),'X-SAKUPAGE-Response-Bytes':String(bytes)}});}
}
