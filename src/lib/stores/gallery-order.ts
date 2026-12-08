import type {DemoGalleryPhoto} from '@/types/demo-content';

export function galleryInDisplayOrder(gallery:DemoGalleryPhoto[]){
 return gallery.toSorted((a,b)=>a.sortOrder-b.sortOrder);
}

export function moveGalleryPhoto(ordered:DemoGalleryPhoto[],index:number,direction:-1|1){
 const target=index+direction;
 if(index<0||index>=ordered.length||target<0||target>=ordered.length)return ordered;
 const next=[...ordered];
 [next[target],next[index]]=[next[index],next[target]];
 return next.map((photo,sortOrder)=>({...photo,sortOrder}));
}
