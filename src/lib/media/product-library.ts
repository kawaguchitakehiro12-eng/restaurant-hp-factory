import 'server-only';
import {randomUUID,createHash} from 'node:crypto';
import type {ObjectStore} from './model';
import {identifier,objectKey} from './model';
import {PRODUCT_MEDIA_LIMITS} from './product-limits';
import type {ImageVariant} from './product-variants';
import {summarizeImageStorage} from './storage-usage';
export type ProductImage={id:string;fingerprint:string;state:'reserved'|'ready'|'review';variants:{id:string;key:string;bytes:number;hash:string;width:number;height:number;name:ImageVariant['name']}[]};
export type ProductLibraryState={revision:number;images:ProductImage[]};
/** Adapter must implement a durable serializable transaction. Existing DB adapter is NOT compatible. */
export interface ProductLibraryCatalog{transaction<T>(site:string,fn:(state:ProductLibraryState)=>T):Promise<T>}
/** Not connected to production or existing upload routes; activation requires approved durable catalog. */
export class ProductImageLibrary {
 constructor(private catalog:ProductLibraryCatalog,private objects:ObjectStore,private authorize:(actor:string,site:string)=>Promise<boolean>){}
 async register(actor:string,site:string,variants:ImageVariant[]){identifier(site);if(!await this.authorize(actor,site))throw Error('PRODUCT_MEDIA_DENIED');if(variants.length!==3||new Set(variants.map(v=>v.name)).size!==3||variants.some(v=>!['pc','mobile','thumb'].includes(v.name)||!v.bytes.length||v.bytes.length>PRODUCT_MEDIA_LIMITS.variantBytes||createHash('sha256').update(v.bytes).digest('hex')!==v.hash))throw Error('PRODUCT_VARIANTS_INVALID');
 const fingerprint=createHash('sha256').update(variants.toSorted((a,b)=>a.name.localeCompare(b.name)).map(v=>v.hash).join(':')).digest('hex');
 const reservation=await this.catalog.transaction(site,state=>{const prior=state.images.find(i=>i.fingerprint===fingerprint);if(prior){if(prior.state!=='ready')throw Error('PRODUCT_IMAGE_PENDING_RECONCILIATION');return {image:prior,existing:true};}
 const bytes=variants.reduce((n,v)=>n+v.bytes.length,0),used=summarizeImageStorage(site,state.images.flatMap(i=>i.variants.map(v=>({imageId:i.id,key:v.key,bytes:v.bytes})))).bytes;if(state.images.length>=PRODUCT_MEDIA_LIMITS.libraryImages||used+bytes>PRODUCT_MEDIA_LIMITS.storeBytes)throw Error('PRODUCT_MEDIA_QUOTA');
 const image:ProductImage={id:randomUUID(),fingerprint,state:'reserved',variants:variants.map(v=>{const id=randomUUID();return{id,key:objectKey(site,id),bytes:v.bytes.length,width:v.width,height:v.height,hash:v.hash,name:v.name}})};state.images.push(image);state.revision++;return{image,existing:false};});
 if(reservation.existing)return reservation.image;
 const image=reservation.image;
 try{for(const v of image.variants){const bytes=variants.find(x=>x.name===v.name)!.bytes;await this.objects.put(v.key,bytes,'image/webp');const stored=await this.objects.get(v.key);if(!stored||stored.length!==v.bytes||createHash('sha256').update(stored).digest('hex')!==v.hash)throw Error('PRODUCT_IMAGE_VERIFY');}
 return await this.catalog.transaction(site,state=>{const current=state.images.find(i=>i.id===image.id);if(!current||current.state!=='reserved')throw Error('PRODUCT_IMAGE_CONFLICT');current.state='ready';state.revision++;return current;});
 }catch{await this.catalog.transaction(site,state=>{const current=state.images.find(i=>i.id===image.id);if(current)current.state='review';state.revision++;});throw Error('PRODUCT_UPLOAD_RESULT_REQUIRES_RECONCILIATION');}
 }
 /** Reference removal never deletes R2 bytes. Reuse and retention/backup policy stay independent. */
}
