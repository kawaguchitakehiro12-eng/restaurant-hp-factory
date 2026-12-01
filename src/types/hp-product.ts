/** Optional JSON extension. Absence preserves legacy presentation and data. */
export const OPTIONAL_SECTIONS = ['concept','menu','chef','space','gallery','news','reservation','social'] as const;
export type OptionalSection = typeof OPTIONAL_SECTIONS[number];
export const SECTION_LABELS: Record<OptionalSection,string> = {concept:'店舗コンセプト',menu:'通常メニュー一覧',chef:'店長・シェフ紹介',space:'店内・空間紹介',gallery:'写真ギャラリー',news:'お知らせ',reservation:'予約ボタン',social:'SNSリンク'};
export const NEWS_CATEGORIES = ['','お知らせ','営業情報','イベント','新メニュー','その他'] as const;
export type MenuPrice = { kind:'normal'|'from'|'range'|'market'|'contact'|'free'|'hidden'; amount?:number; maximum?:number };
export type ProductPhoto = {id:string;url:string;alt:string;position:string};
export type HpProduct = {
 version:1;
 visibility: Record<OptionalSection,boolean>;
 chef:{heading:string;name:string;role:string;imageUrl:string;message:string;career:string};
 categories:{id:string;name:string}[];
 recommendedIds:string[];
 menuDetails:Record<string,{categoryId?:string;price?:MenuPrice}>;
 newsDetails:Record<string,{category:typeof NEWS_CATEGORIES[number];imageUrl:string;pinned:boolean}>;
 heroPhotos:ProductPhoto[];
 conceptPhotos:ProductPhoto[];
 spacePhotos:ProductPhoto[];
};
export function emptyHpProduct():HpProduct {return {version:1,visibility:{concept:true,menu:true,chef:false,space:true,gallery:true,news:true,reservation:true,social:true},chef:{heading:'',name:'',role:'',imageUrl:'',message:'',career:''},categories:[],recommendedIds:[],menuDetails:{},newsDetails:{},heroPhotos:[],conceptPhotos:[],spacePhotos:[]};}
