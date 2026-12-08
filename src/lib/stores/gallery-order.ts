import type {DemoGalleryPhoto,DemoSiteContent} from '@/types/demo-content';

export const PRODUCT_GALLERY_LIMIT=30;

export function exceedsProductGalleryLimit(next:DemoSiteContent,previous?:DemoSiteContent){
 const previousCount=previous?.product?previous.photos.gallery.length:0;
 return Boolean(next.product&&next.photos.gallery.length>Math.max(PRODUCT_GALLERY_LIMIT,previousCount));
}

export function galleryInDisplayOrder(gallery:DemoGalleryPhoto[]){
 return [...gallery].sort((a,b)=>a.sortOrder-b.sortOrder);
}

export function moveGalleryPhoto(ordered:DemoGalleryPhoto[],index:number,direction:-1|1){
 const target=index+direction;
 if(index<0||index>=ordered.length||target<0||target>=ordered.length)return ordered;
 const next=[...ordered];
 [next[target],next[index]]=[next[index],next[target]];
 return next.map((photo,sortOrder)=>({...photo,sortOrder}));
}
