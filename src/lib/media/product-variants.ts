import 'server-only';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {PRODUCT_MEDIA_LIMITS} from './product-limits';
export {PRODUCT_MEDIA_LIMITS} from './product-limits';
export type VariantName='pc'|'mobile'|'thumb';
export type ImageVariant={name:VariantName;bytes:Uint8Array;width:number;height:number;hash:string};
export type Crop={left:number;top:number;width:number;height:number};
/** Optional local decoder must remove unsupported HEVC encoding; no external API fallback. */
export type HeifDecoder=(input:Uint8Array)=>Promise<Uint8Array>;
const allowed=['image/jpeg','image/png','image/webp','image/heic','image/heif'];
export async function createProductVariants(input:Uint8Array,mime:string,options:{crop?:Crop;heifDecoder?:HeifDecoder;logo?:boolean}={}):Promise<ImageVariant[]>{
 if(!allowed.includes(mime)||!input.length||input.length>PRODUCT_MEDIA_LIMITS.inputBytes)throw Error('PRODUCT_IMAGE_INPUT');
 const heif=mime==='image/heic'||mime==='image/heif';let source=input;
 // HEIC/HEIF is fail-closed until a locally packaged decoder is validated on the deployment runtime.
 if(heif){if(input.length<16||String.fromCharCode(...input.subarray(4,8))!=='ftyp'||!['heic','heix','hevc','hevx','mif1','msf1'].includes(String.fromCharCode(...input.subarray(8,12))))throw Error('PRODUCT_IMAGE_SIGNATURE');try{source=await (options.heifDecoder??(bytes=>sharp(bytes,{limitInputPixels:PRODUCT_MEDIA_LIMITS.maxPixels,failOn:'error'}).rotate().png().toBuffer()))(input);}catch{throw Error('PRODUCT_HEIF_DECODER_REQUIRED');}if(!source.length||source.length>40_000_000)throw Error('PRODUCT_IMAGE_DECODE_LIMIT');}
 try{
 const config={limitInputPixels:PRODUCT_MEDIA_LIMITS.maxPixels,animated:false,failOn:'error' as const},meta=await sharp(source,config).metadata();
 if(!meta.width||!meta.height||(meta.pages??1)!==1||(!heif&&'image/'+meta.format!==mime))throw Error('PRODUCT_IMAGE_SIGNATURE');
 const crop=options.crop;if(crop&&(!Object.values(crop).every(Number.isSafeInteger)||crop.left<0||crop.top<0||crop.width<1||crop.height<1||crop.left+crop.width>meta.width||crop.top+crop.height>meta.height))throw Error('PRODUCT_IMAGE_CROP');
 const results:ImageVariant[]=[];
 // Sequential generation bounds decoder memory and avoids request-time paid transformations.
 for(const[name,size]of [['pc',2560],['mobile',1280],['thumb',400]] as const){let image=sharp(source,config);if(crop)image=image.extract(crop);image=image.rotate().resize(options.logo?Math.min(size,512):size,options.logo?Math.min(size,512):size,{fit:'inside',withoutEnlargement:true});let result=await image.clone().webp({quality:78,effort:4}).toBuffer({resolveWithObject:true});if(result.data.length>PRODUCT_MEDIA_LIMITS.variantBytes)result=await image.webp({quality:60,effort:5}).toBuffer({resolveWithObject:true});if(result.data.length>PRODUCT_MEDIA_LIMITS.variantBytes)throw Error('PRODUCT_VARIANT_TOO_LARGE');results.push({name,bytes:new Uint8Array(result.data),width:result.info.width,height:result.info.height,hash:createHash('sha256').update(result.data).digest('hex')});}
 return results;
 }catch(error){if(error instanceof Error&&/^PRODUCT_/.test(error.message))throw error;throw Error('PRODUCT_IMAGE_INVALID');}
}
