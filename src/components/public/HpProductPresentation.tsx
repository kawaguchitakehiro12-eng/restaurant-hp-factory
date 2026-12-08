'use client';
import {galleryInDisplayOrder} from '@/lib/stores/gallery-order';
import {StoreMapEmbed} from './StoreMapEmbed';
import {createContext,useContext,useEffect,useState,useSyncExternalStore,type ReactNode} from 'react';
import type {DemoSiteContent} from '@/types/demo-content';
import {hasTaxedMenuPrice,productPrice,sortedNews} from '@/lib/stores/hp-product';
import {ResilientImage} from '@/components/ui/ResilientImage';
import {StoreLogo} from './StoreLogo';
import {isSharedHero,sharedHeroCaption} from '@/lib/stores/shared-hero';
import type {OptionalSection} from '@/types/hp-product';
import './hp-product.css';
export type ProductPresentation={name:string;content:DemoSiteContent};
const Context=createContext<ProductPresentation|null>(null);
const Playback=createContext({index:0,paused:false,setIndex:(i:number)=>{void i},toggle:()=>{}});
export function HpProductProvider({value,children}:{value?:ProductPresentation;children:ReactNode}){const[index,setIndex]=useState(0),[paused,setPaused]=useState(false),count=value?.content.product?.heroPhotos.filter(p=>p.url).length??0;useEffect(()=>{if(count<2||paused||matchMedia('(prefers-reduced-motion: reduce)').matches)return;const timer=setInterval(()=>setIndex(i=>(i+1)%count),6000);return()=>clearInterval(timer)},[count,paused]);return <Context.Provider value={value??null}><Playback.Provider value={{index,paused,setIndex,toggle:()=>setPaused(v=>!v)}}>{children}</Playback.Provider></Context.Provider>}
export function useProductMode(){return Boolean(useContext(Context));}
export function useProductHero(fallback:string){
 const presentation=useContext(Context);
 const {index}=useContext(Playback);
 const photos=presentation?.content.product?.heroPhotos.filter(photo=>photo.url)??[];
 const photo=photos.length?photos[index%photos.length]:undefined;
 return {url:presentation?(photo?.url??''):fallback,position:photo?.position,alt:photo?.alt?.trim()};
}
function Photo({url,alt,position='50% 50%'}:{url:string;alt:string;position?:string}){return url?<ResilientImage src={url} alt={alt} loading="lazy" style={{objectPosition:position}}/>:null;}
const anchors:[OptionalSection,string,string][]=[['concept','about','お店について'],['menu','hp-menu','メニュー'],['chef','hp-chef','店長・シェフ'],['space','hp-space','店内'],['gallery','hp-gallery','写真'],['news','hp-news','お知らせ']];
function Nav(){const v=useContext(Context);if(!v)return null;const {content:c}=v,p=c.product!;return <nav aria-label="ページ内ナビゲーション">{p.recommendedIds.some(id=>c.menus.some(m=>m.id===id&&m.visible&&m.name.trim()))&&<a href="#hp-recommended">おすすめ</a>}{anchors.filter(([k])=>p.visibility[k]&&sectionFilled(k,c)).map(([,id,label])=><a key={id} href={'#'+id}>{label}</a>)}<a href="#access">アクセス</a></nav>}
function sectionFilled(k:OptionalSection,c:DemoSiteContent){const p=c.product!;return k==='concept'?!!c.basicInfo.concept.trim()||p.conceptPhotos.some(f=>f.url):k==='menu'?c.menus.some(m=>m.visible&&m.name.trim()):k==='chef'?Object.values(p.chef).some(v=>v.trim()):k==='space'?p.spacePhotos.some(f=>f.url):k==='gallery'?c.photos.gallery.some(f=>f.url):k==='news'?c.topics.some(t=>t.visible&&t.title.trim()):true;}
function Contact(){const v=useContext(Context)!;const b=v.content.basicInfo,p=v.content.product!;const phone=b.phone.replace(/[^\d+]/g,'');return <div className="hp-product-contacts">{phone&&<a href={'tel:'+phone}>電話 {b.phone}</a>}{p.visibility.reservation&&b.reservationUrl&&<a href={b.reservationUrl} target="_blank" rel="noopener noreferrer">予約</a>}{p.visibility.social&&b.instagramUrl&&<a href={b.instagramUrl} target="_blank" rel="noopener noreferrer">Instagram</a>}</div>}
function Menus({recommended=false}:{recommended?:boolean}){const v=useContext(Context)!,c=v.content,p=c.product!;const visible=c.menus.filter(m=>m.visible&&m.name.trim()).toSorted((a,b)=>a.sortOrder-b.sortOrder);const menus=recommended?p.recommendedIds.flatMap(id=>visible.filter(m=>m.id===id)):visible;
 if(!menus.length||(!recommended&&!p.visibility.menu))return null;
 const groups=recommended||!p.categories.length?[{id:'',name:'',items:menus}]:[...p.categories,{id:'',name:'未分類'}].map(g=>({...g,items:menus.filter(m=>(p.menuDetails[m.id]?.categoryId??'')===g.id)})).filter(g=>g.items.length);
 return <section id={recommended?'hp-recommended':'hp-menu'} className="hp-product-section"><p className="hp-eyebrow">{recommended?'RECOMMENDATIONS':'MENU'}</p><h2>{recommended?'おすすめメニュー':'メニュー'}</h2>{menus.some(menu=>hasTaxedMenuPrice(p.menuDetails[menu.id]?.price,menu.price))&&<p className="hp-tax-note">価格はすべて税込です</p>}{groups.map(g=><div key={g.id}>{g.name&&<h3>{g.name}</h3>}<div className="hp-menu-grid">{g.items.map(m=><article key={m.id} className={'hp-menu-card'+(m.imageUrl?' has-photo':'')}><Photo url={m.imageUrl} alt={m.name}/><div><div className="hp-menu-heading"><h4>{m.name}</h4>{productPrice(p.menuDetails[m.id]?.price,m.price)&&<span>{productPrice(p.menuDetails[m.id]?.price,m.price)}</span>}</div>{m.description&&<p>{m.description}</p>}</div></article>)}</div></div>)}</section>
}
function subscribeNews(notify:()=>void){window.addEventListener('popstate',notify);return()=>window.removeEventListener('popstate',notify);}
function News(){const v=useContext(Context)!,c=v.content,p=c.product!,news=sortedNews(c);const all=useSyncExternalStore(subscribeNews,()=>new URLSearchParams(location.search).get('news')==='all',()=>false);if(!p.visibility.news||!news.length)return null;return <section id="hp-news" className="hp-product-section"><p className="hp-eyebrow">NEWS</p><h2>{all?'お知らせ一覧':'お知らせ'}</h2>{(all?news:news.slice(0,5)).map(t=>{const detail=p.newsDetails[t.id];return <article key={t.id} className="hp-news-card"><div><time>{t.date.replaceAll('-','.')}</time>{detail?.category&&<span>{detail.category}</span>}{detail?.pinned&&<span>固定</span>}<h3>{t.title}</h3>{t.body&&<p>{t.body}</p>}</div>{detail?.imageUrl&&<Photo url={detail.imageUrl} alt={t.title}/>}</article>})}{news.length>5&&<a href={all?'?news=latest#hp-news':'?news=all#hp-news'}>{all?'最新5件に戻る':'過去のお知らせをすべて見る'}</a>}</section>}
export function ProductSlot({name,children}:{name:'header'|'footer'|'recommended'|'menu'|'legacy-menu'|'chef'|'concept'|'space'|'gallery'|'news'|'contacts'|'hero'|'access';children?:ReactNode}){const v=useContext(Context);if(!v)return <>{children}</>;const c=v.content,p=c.product!,b=c.basicInfo;
 if(name==='legacy-menu')return null;
 if(name==='header')return <header className="hp-product-header"><a href="#"><StoreLogo src={c.photos.logo} name={v.name}/></a><Nav/></header>;
 if(name==='footer')return <footer className="hp-product-footer"><h2><StoreLogo src={c.photos.logo} name={v.name}/></h2>{b.address&&<p>{b.postalCode?b.postalCode+" ":""}{b.address}</p>}{(b.businessHours||b.weekdayHours)&&<p>{b.businessHours||b.weekdayHours}</p>}{b.weekendHours&&<p>{b.weekendHours}</p>}{b.closedDays&&<p>定休日：{b.closedDays}</p>}<Contact/><Nav/><p>© {new Date().getFullYear()} {v.name}</p><span>Powered by SAKUPAGE</span></footer>;
 if(name==='contacts')return <Contact/>;
 if(name==='recommended')return <Menus recommended/>;if(name==='menu')return <Menus/>;if(name==='news')return <News/>;
 if(name==='hero')return <HeroFrame>{children}</HeroFrame>;
 if(name==='access')return <section id="access" className="hp-product-section"><h2>店舗情報・アクセス</h2>{b.address&&<p>{b.postalCode?b.postalCode+" ":""}{b.address}</p>}{b.access&&<p>{b.access}</p>}{(b.businessHours||b.weekdayHours)&&<p>営業時間：{b.businessHours||b.weekdayHours}</p>}{b.weekendHours&&<p>{b.weekendHours}</p>}{b.closedDays&&<p>定休日：{b.closedDays}</p>}<Contact/>{b.mapEmbedUrl?<StoreMapEmbed url={b.mapEmbedUrl} title={v.name+'の地図'}/>:b.address&&<a href={'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(b.address)} target="_blank" rel="noopener noreferrer">住所を地図で見る</a>}</section>;
 if(!p.visibility[name]||!sectionFilled(name,c))return null;
 if(name==='chef'){const f=p.chef;return <section id="hp-chef" className="hp-product-section hp-chef"><div>{f.heading&&<h2>{f.heading}</h2>}{f.role&&<p>{f.role}</p>}{f.name&&<h3>{f.name}</h3>}{f.message&&<p>{f.message}</p>}{f.career&&<p>{f.career}</p>}</div><Photo url={f.imageUrl} alt={f.name||'紹介写真'}/></section>}
 if(name==='concept')return <section id="about" className="hp-product-section"><p className="hp-eyebrow">OUR STORY</p><h2>お店について</h2><p>{b.concept}</p>{p.conceptPhotos.some(f=>f.url)&&<div className="hp-product-photos">{p.conceptPhotos.filter(f=>f.url).map(f=><Photo key={f.id} {...f}/>)}</div>}</section>;
 if(name==='space'){const photos=p.spacePhotos.filter(f=>f.url);return <section id="hp-space" className="hp-product-section"><p className="hp-eyebrow">SPACE</p><h2>店内・空間</h2><div className="hp-product-photos">{photos.map(f=><Photo key={f.id} {...f}/>)}</div></section>}
 return <section id="hp-gallery" className="hp-product-section"><p className="hp-eyebrow">GALLERY</p><h2>写真ギャラリー</h2><div className="hp-product-photos">{galleryInDisplayOrder(c.photos.gallery).filter(f=>f.url).map(f=><figure key={f.id}><Photo url={f.url} alt={f.alt}/>{f.caption&&<figcaption>{f.caption}</figcaption>}</figure>)}</div></section>;
}
function HeroFrame({children}:{children:ReactNode}){const v=useContext(Context)!,play=useContext(Playback),photos=v.content.product!.heroPhotos.filter(p=>p.url);return <div className="hp-product-hero">{children}{isSharedHero(photos[play.index%photos.length]?.url??"")&&<p className="hp-shared-hero-caption">{sharedHeroCaption}</p>}{photos.length>1&&<div className="hp-hero-controls"><button type="button" onClick={play.toggle}>{play.paused?'スライドを再生':'スライドを停止'}</button>{photos.map((p,i)=><button type="button" key={p.id} aria-label={`写真${i+1}`} aria-pressed={play.index%photos.length===i} onClick={()=>play.setIndex(i)}>{i+1}</button>)}</div>}</div>}
