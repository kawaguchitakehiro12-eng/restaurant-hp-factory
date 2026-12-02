import 'server-only';
import type {R2Binding} from '@/lib/media/r2';
import type {PrivateDocumentStoreV1} from './document-archive-v1';
type PrivateBucket={put:R2Binding['put'];get(key:string):Promise<{size:number;arrayBuffer():Promise<ArrayBuffer>}|null>};
/** A separate private binding is required; this is never an image-publication Worker route. */
export class PrivateDocumentObjectsV1 implements PrivateDocumentStoreV1{
 readonly kind='private-documents' as const;
 constructor(private bucket:PrivateBucket,confirmation:{visibility:'private';purpose:'financial-documents'}){if(confirmation.visibility!=='private'||confirmation.purpose!=='financial-documents')throw Error('DOCUMENT_PRIVATE_STORE_REQUIRED');}
 private key(key:string){if(!/^private-documents\/[a-f0-9]{64}\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/[a-f0-9]{64}\.pdf$/i.test(key))throw Error('DOCUMENT_OBJECT_KEY');return key;}
 async get(key:string){const value=await this.bucket.get(this.key(key));if(!value)return null;if(!Number.isSafeInteger(value.size)||value.size<10||value.size>10000000)throw Error('DOCUMENT_OBJECT_SIZE');const bytes=new Uint8Array(await value.arrayBuffer());if(bytes.length!==value.size)throw Error('DOCUMENT_OBJECT_SIZE');return bytes;}
 async putIfAbsent(key:string,bytes:Uint8Array){if(bytes.length<10||bytes.length>10000000)throw Error('DOCUMENT_OBJECT_SIZE');return Boolean(await this.bucket.put(this.key(key),bytes,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'application/pdf'}}));}
}
