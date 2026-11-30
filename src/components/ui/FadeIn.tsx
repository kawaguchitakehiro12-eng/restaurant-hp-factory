import type {ReactNode} from 'react';
/** Content is visible in server HTML. No hydration/IntersectionObserver/transform is required to paint photos or maps.
 * Keep the existing props so template layout callers remain compatible; only decorative entrance motion is removed.
 */
type FadeInProps={children:ReactNode;className?:string;delay?:number;direction?:'up'|'down'|'left'|'right'|'none';duration?:number;once?:boolean};
export function FadeIn({children,className=''}:FadeInProps){return <div className={className}>{children}</div>;}
export function StaggerContainer({children,className=''}:{children:ReactNode;className?:string;staggerDelay?:number}){return <div className={className}>{children}</div>;}
export function StaggerItem({children,className=''}:{children:ReactNode;className?:string}){return <div className={className}>{children}</div>;}
