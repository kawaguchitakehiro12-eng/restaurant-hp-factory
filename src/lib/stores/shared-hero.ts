import type {ContractTemplateId} from '@/types/demo';

const names:Record<ContractTemplateId,readonly [string,string,string]>={
 'luxury-japanese':['黒木と器','和紙と木肌','季節の葉と酒器'],
 cafe:['朝のコーヒー','豆とソーサー','お茶と本'],
 bar:['琥珀色のグラス','氷とバーツール','夕色のカクテル'],
 bal:['ワインとオリーブ','オイルとハーブ','コルクと木目'],
 'izakaya-casual':['酒器と箸','灯りと器','小皿と布'],
};
export const sharedHeroCaption='共通イメージ画像（店舗写真ではありません）';
export function sharedHeroChoices(template:ContractTemplateId){
 return (names[template]??[]).map((name,index)=>({name,id:'shared-'+template+'-'+(index+1),
  url:'/shared-fv/'+template+'-'+(index+1)+'.webp'}));
}
const sharedUrls=new Set(Object.keys(names).flatMap(template=>sharedHeroChoices(template as ContractTemplateId).map(photo=>photo.url)));
export function isSharedHero(url:string){
 return sharedUrls.has(url);
}
