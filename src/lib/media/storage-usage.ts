import {identifier} from './model';
export type StorageReservation={imageId:string;key:string;bytes:number};
/** Count reserved/review/unreferenced objects too. Physical deletion needs separate confirmation. */
export function summarizeImageStorage(site:string,objects:readonly StorageReservation[]){
 identifier(site);const keys=new Map<string,StorageReservation>(),images=new Set<string>();let bytes=0;
 for(const object of objects){
  if(typeof object.imageId!=='string'||!object.imageId||typeof object.key!=='string'||!object.key.startsWith('sites/'+site+'/')||object.key.includes('..')||!Number.isSafeInteger(object.bytes)||object.bytes<0)throw Error('PRODUCT_STORAGE_INVENTORY_INVALID');
  const old=keys.get(object.key);if(old){if(old.bytes!==object.bytes||old.imageId!==object.imageId)throw Error('PRODUCT_STORAGE_KEY_CONFLICT');continue;}
  keys.set(object.key,object);images.add(object.imageId);bytes+=object.bytes;if(!Number.isSafeInteger(bytes))throw Error('PRODUCT_STORAGE_SIZE_OVERFLOW');
 }
 return {bytes,images:images.size,objects:keys.size};
}
