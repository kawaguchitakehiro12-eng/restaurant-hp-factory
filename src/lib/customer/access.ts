import type {CustomerSite} from '@/types/customer-site';
/** Independent contract/publication axes. Unknown contracts fail closed. */
export function customerAccess(site:Pick<CustomerSite,'contractStatus'|'publishStatus'|'editHeld'>){
 const active=site.contractStatus==='contracted';
 return {edit:active&&!site.editHeld,preview:active,external:active&&site.publishStatus==='published',ended:site.contractStatus==='suspended'||site.contractStatus==='ended',paused:active&&site.publishStatus==='suspended'};
}
export function customerSitePath(slug:string,section=''){return '/customer/sites/'+encodeURIComponent(slug)+(section?'/'+section:'');}
export function customerNavigationSection(section:string){
 return section==='preview'||section==='edit'?'website':section==='support'?'help':section;
}
export function customerSwitchPath(currentSlug:string,pathname:string,nextSlug:string){
 const section=customerNavigationSection(pathname.slice(customerSitePath(currentSlug).length).split('/')[1]??'');
 return customerSitePath(nextSlug,customerSections.some(([key])=>key===section)?section:'');
}
export const customerSections=[['','ホーム'],['website','店舗・HP管理'],['photos','写真'],['contract','契約'],['payments','お支払い'],['account','アカウント'],['help','ヘルプ']] as const;
