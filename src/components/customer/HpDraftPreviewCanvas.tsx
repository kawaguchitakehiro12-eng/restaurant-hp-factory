'use client';
import type {DemoSiteContent} from '@/types/demo-content';
import type {ContractTemplateId} from '@/types/demo';
import {createDemoSiteFromForm} from '@/lib/admin/demo-create';
import {resolveDemoStore} from '@/lib/stores/demo-content-resolver';
import {PublicStoreView} from '@/components/public/PublicStoreView';
export default function Canvas({content,name,templateId}:{content:DemoSiteContent;name:string;templateId:ContractTemplateId}){const site=createDemoSiteFromForm({storeName:name,storeSlug:'draft-preview',businessType:'other',sourceUrl:'',address:content.basicInfo.address,templateId,prospectName:'',contactPersonName:'',phone:'',email:'',salesStatus:'not_approached',salesMemo:'',content}).demoSite;return <PublicStoreView resolution={{status:'found',...resolveDemoStore(site)}} canonicalPath="/draft-preview"/>;}
