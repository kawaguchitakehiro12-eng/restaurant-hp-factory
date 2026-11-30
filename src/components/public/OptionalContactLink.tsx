import type {AnchorHTMLAttributes} from 'react';
/** Keep presentation but never activate absent contact information. */
export function OptionalContactLink({href,phone=false,children,...props}:Omit<AnchorHTMLAttributes<HTMLAnchorElement>,'href'>&{href?:string|null;phone?:boolean}){
 if(href?.startsWith('tel:'))href='tel:'+href.slice(4).replace(/[^\d+]/g,'');
 const valid=phone?/^tel:\+?\d[\d+-]*$/.test(href??''):Boolean(href?.trim())&&!/^(?:javascript:|data:|tel:$)/i.test(href??'');
 return valid?<a {...props} href={href!}>{children}</a>:<span className={props.className} aria-disabled="true">{children}</span>;
}
