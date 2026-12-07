import {PRODUCT_MEDIA_LIMITS} from '@/lib/media/product-limits';

export const EDITOR_UPLOAD_BODY_LIMIT=4_000_000;
const supported=new Set(['image/jpeg','image/png','image/webp','image/heic','image/heif']);

function imageType(file:File){
 if(supported.has(file.type))return file.type;
 if(!file.type||file.type==='application/octet-stream'){
  if(/\.heic$/i.test(file.name))return 'image/heic';
  if(/\.heif$/i.test(file.name))return 'image/heif';
 }
 throw Error('画像の形式を確認してください。');
}

export type EditorCrop='square'|'landscape'|'portrait';
const cropRatios:Record<EditorCrop,number>={square:1,landscape:16/9,portrait:3/4};

export function editorCropRect(width:number,height:number,crop?:EditorCrop){
 if(!crop)return {left:0,top:0,width,height};
 const ratio=cropRatios[crop];
 const cropWidth=Math.min(width,Math.max(1,Math.round(height*ratio)));
 const cropHeight=Math.min(height,Math.max(1,Math.round(width/ratio)));
 return {left:Math.floor((width-cropWidth)/2),top:Math.floor((height-cropHeight)/2),width:cropWidth,height:cropHeight};
}

async function encodeForEditor(file:File,maxSide:number,crop?:EditorCrop){
 const canvas=document.createElement('canvas');
 let bitmap:ImageBitmap|undefined;
 let objectUrl:string|undefined;
 try{
  let image:ImageBitmap|HTMLImageElement;
  try{
   if(typeof createImageBitmap!=='function')throw Error();
   bitmap=await createImageBitmap(file);
   image=bitmap;
  }catch{
   objectUrl=URL.createObjectURL(file);
   const fallback=new Image();
   fallback.src=objectUrl;
   try{
    await fallback.decode();
    image=fallback;
   }catch(error){
    const mime=imageType(file);
    if(mime!=='image/heic'&&mime!=='image/heif')throw error;
    const {heicTo}=await import('heic-to/csp');
    bitmap=await heicTo({blob:file,type:'bitmap'});
    image=bitmap;
   }
  }
  const width=image instanceof HTMLImageElement?image.naturalWidth:image.width;
  const height=image instanceof HTMLImageElement?image.naturalHeight:image.height;
  if(!width||!height||width*height>PRODUCT_MEDIA_LIMITS.maxPixels)throw Error();
  const source=editorCropRect(width,height,crop);
  const scale=Math.min(1,maxSide/Math.max(source.width,source.height));
  canvas.width=Math.max(1,Math.round(source.width*scale));
  canvas.height=Math.max(1,Math.round(source.height*scale));
  const context=canvas.getContext('2d');
  if(!context)throw Error();
  context.drawImage(image,source.left,source.top,source.width,source.height,0,0,canvas.width,canvas.height);
  for(const quality of [0.9,0.78,0.65]){
   const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',quality));
   if(blob?.type==='image/webp'&&blob.size>0&&blob.size<=EDITOR_UPLOAD_BODY_LIMIT)return blob;
  }
  throw Error();
 }finally{
  bitmap?.close();
  if(objectUrl)URL.revokeObjectURL(objectUrl);
  canvas.width=0;
  canvas.height=0;
 }
}

/** Large originals stay on the device. The server still validates and encodes all three sizes. */
export async function prepareEditorImageUpload(file:File,logo=false,
 encode:typeof encodeForEditor=encodeForEditor,crop?:EditorCrop){
 if(file.size<1||file.size>PRODUCT_MEDIA_LIMITS.inputBytes)throw Error('画像は20MB以下にしてください。');
 const type=imageType(file);
 const fits=file.size<=EDITOR_UPLOAD_BODY_LIMIT;
 const heif=type==="image/heic"||type==="image/heif";
 if(fits&&!heif&&!crop)return {body:file,type};
 try{
  const body=await encode(file,logo?512:2560,crop);
  if(body.type!=='image/webp'||body.size<1||body.size>EDITOR_UPLOAD_BODY_LIMIT)throw Error();
  return {body,type:body.type};
 }catch{
  if(fits&&heif&&!crop)return {body:file,type};
  throw Error('この端末で画像を縮小できませんでした。元画像を保持し、対応端末または小さい画像でお試しください。');
 }
}
