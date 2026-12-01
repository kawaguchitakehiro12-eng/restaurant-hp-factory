import type {DemoSiteContent} from '@/types/demo-content';
/** Enable only after the customer JSON extension RPC and image-reference audit are approved. */
export function productWritesEnabled(){return process.env.NEXT_PUBLIC_HP_PRODUCT_EDITOR_ENABLED==='true'&&process.env.NEXT_PUBLIC_SUPABASE_URL==='https://mesexqltlpybptifwsox.supabase.co';}
export function productWriteBlocked(next:DemoSiteContent|undefined,previous?:DemoSiteContent){return !productWritesEnabled()&&JSON.stringify(next?.product)!==JSON.stringify(previous?.product);}
