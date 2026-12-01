import 'server-only';
import {isDeepStrictEqual} from 'node:util';
import type {ProductLibraryCatalog,ProductLibraryState} from './product-library';
type CatalogRpc=(args:{p_actor:string;p_site:string;p_expected?:number;p_next?:ProductLibraryState})=>Promise<{data:unknown;error:unknown}>;
/** Inject only hp_image_catalog_v2. No automatic retries: a CAS conflict must restart the operation. */
export class DurableProductCatalog implements ProductLibraryCatalog{
 constructor(private actor:string,private rpc:CatalogRpc){}
 async transaction<T>(site:string,fn:(state:ProductLibraryState)=>T):Promise<T>{
  const read=await this.rpc({p_actor:this.actor,p_site:site});if(read.error)throw Error('PRODUCT_CATALOG_UNAVAILABLE');
  const state=structuredClone(read.data) as ProductLibraryState;
  if(!state||!Number.isSafeInteger(state.revision)||!Array.isArray(state.images))throw Error('PRODUCT_CATALOG_INVALID');
  const revision=state.revision,result=fn(state);
  if(state.revision===revision)return result;
  if(state.revision!==revision+1)throw Error('PRODUCT_CATALOG_REVISION');
  const saved=await this.rpc({p_actor:this.actor,p_site:site,p_expected:revision,p_next:state});
  if(saved.error)throw Error('PRODUCT_CATALOG_RESULT_REQUIRES_RECONCILIATION');
  if(!isDeepStrictEqual(saved.data,state))throw Error('PRODUCT_CATALOG_RESULT_REQUIRES_RECONCILIATION');
  return result;
 }
}
