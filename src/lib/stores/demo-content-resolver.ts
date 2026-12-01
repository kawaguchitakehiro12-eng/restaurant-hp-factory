import {publicProductContent} from './hp-product';
import { amberStore } from "@/data/stores/amber";
import { mesaStore } from "@/data/stores/mesa";
import { nueeStore } from "@/data/stores/nuee";
import { shogetsuStore } from "@/data/stores/shogetsu";
import { yakitoriDaidokoroStore } from "@/data/stores/yakitori-daidokoro";
import type { DemoSite } from "@/types/demo";
import type {
  DemoBasicInfo,
  DemoMenuItem,
  DemoSampleFlags,
  DemoTopicItem,
} from "@/types/demo-content";
import { ensureDemoContent } from "@/types/demo-content";
import { normalizeDemoTemplateType } from "@/lib/admin/contract-templates";
import { getExcludedPhotoUrls, urlIfUsable } from "@/lib/admin/demo-photo-exclusions";
import { getTemplateSamples } from "@/lib/stores/demo-samples";
import { getHeroDisplayFromPhotos } from "@/lib/stores/store-photo-overrides";
import type { HeroImageFit, HeroObjectPosition } from "@/types/hero-display";
import type {
  StoreCourseItem,
  StoreMenuItem,
  StorePhoto,
  StoreRecord,
  StoreTopic,
} from "@/types/store";

function instagramHandle(value:string):string|null {try{const u=new URL(value);if(!/(^|\.)instagram\.com$/.test(u.hostname))return null;const name=u.pathname.split('/').filter(Boolean)[0];return name&&!['p','reel','reels','stories','explore'].includes(name)?'@'+name:null;}catch{return null;}}

function cloneStore(store: StoreRecord): StoreRecord {
  return structuredClone(store);
}

function isFilled(value: string | undefined): boolean {
  return Boolean(value?.trim());
}

function pickString(
  user: string | undefined,
  sample: string,
  flagKey: keyof DemoBasicInfo,
  flags: DemoSampleFlags
): string {
  if (isFilled(user)) return user!.trim();
  flags.basicInfo[flagKey] = true;
  return sample;
}

function locationFromAddress(address: string): string {
  const match = address.match(/(?:東京都|大阪府|京都府|[^\s]+県)([^\d]+?[市区町村])/);
  if (match?.[1]) return match[1].trim();
  if (address.length > 12) return `${address.slice(0, 12)}…`;
  return address || "東京";
}

function toNameEn(name: string, user?: string): string {
  if (isFilled(user)) return user!.trim();
  return name.replace(/\s+/g, " ").trim().toUpperCase() || "DEMO STORE";
}

function resolveMenus(
  userMenus: DemoMenuItem[],
  templateId: DemoSite["templateId"],
  flags: DemoSampleFlags
): StoreMenuItem[] {
  const filled = userMenus
    .filter((m) => m.visible && isFilled(m.name))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  if (filled.length > 0) {
    return filled.map((m, i) => ({
      id: m.id,
      sortOrder: i + 1,
      name: m.name.trim(),
      price: m.price.trim() || "¥—",
      description: m.description.trim() || undefined,
      imageUrl: m.imageUrl.trim() || "",
    }));
  }

  const samples = getTemplateSamples(templateId).menus;
  return samples.map((m, i) => {
    flags.menuItemIds.push(`sample-menu-${i}`);
    return {
      id: `sample-menu-${i}`,
      sortOrder: i + 1,
      name: m.name,
      price: m.price,
      description: m.description,
      imageUrl: m.imageUrl,
    };
  });
}

function resolveTopics(
  userTopics: DemoTopicItem[],
  templateId: DemoSite["templateId"],
  flags: DemoSampleFlags
): StoreTopic[] {
  const filled = userTopics
    .filter((t) => t.visible && isFilled(t.title))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (filled.length > 0) {
    return filled.map((t, i) => ({
      id: t.id,
      sortOrder: i + 1,
      date: t.date.trim(),
      title: t.title.trim(),
      body: t.body.trim() || undefined,
    }));
  }

  const samples = getTemplateSamples(templateId).topics;
  return samples.map((t, i) => {
    flags.topicIds.push(`sample-topic-${i}`);
    return {
      id: `sample-topic-${i}`,
      sortOrder: i + 1,
      date: t.date,
      title: t.title,
      body: t.body,
    };
  });
}

function resolvePhotoUrl(
  user: string | undefined,
  sample: string,
  slot: keyof DemoSampleFlags["photos"],
  flags: DemoSampleFlags
): string {
  if (isFilled(user)) return user!.trim();
  flags.photos[slot] = true;
  return sample;
}

export type ResolvedDemoStore = {
  store: StoreRecord;
  sampleFlags: DemoSampleFlags;
  heroFit: HeroImageFit;
  heroObjectPosition: HeroObjectPosition;
};

export function resolveDemoStore(rawDemo: DemoSite): ResolvedDemoStore {
  const demo: DemoSite = {
    ...rawDemo,
    templateType: normalizeDemoTemplateType(rawDemo.templateId, rawDemo.templateType),
  };
  const content = ensureDemoContent(demo.content);
  const excludedUrls = getExcludedPhotoUrls(content.importedPhotos ?? []);
  const samples = getTemplateSamples(demo.templateId);
  const flags: DemoSampleFlags = {
    basicInfo: {},
    photos: {},
    menuItemIds: [],
    topicIds: [],
  };

  const base =
    demo.templateType === "cafe"
      ? cloneStore(nueeStore)
      : demo.templateType === "bar"
        ? cloneStore(amberStore)
        : demo.templateType === "izakaya-casual"
          ? cloneStore(yakitoriDaidokoroStore)
          : demo.templateType === "bal"
            ? cloneStore(mesaStore)
            : cloneStore(shogetsuStore);
  const bi = content.basicInfo;

  const catchCopy = pickString(bi.catchCopy, samples.catchCopy, "catchCopy", flags);
  const concept = pickString(bi.concept, samples.concept, "concept", flags);
  const address = pickString(
    bi.address || demo.address,
    base.address,
    "address",
    flags
  );
  const phone = pickString(bi.phone, base.phone, "phone", flags);
  const closedDays = pickString(bi.closedDays, samples.closedDays, "closedDays", flags);
  const access = pickString(bi.access, base.access, "access", flags);
  const mapEmbedUrl = pickString(bi.mapEmbedUrl, base.mapEmbedUrl, "mapEmbedUrl", flags);
  const instagramUrl = pickString(
    bi.instagramUrl,
    base.instagramUrl ?? "",
    "instagramUrl",
    flags
  );
  const reservationUrl = pickString(
    bi.reservationUrl,
    base.reservationUrl,
    "reservationUrl",
    flags
  );

  const nameEn = toNameEn(demo.storeName, bi.nameEn);
  if (!isFilled(bi.nameEn)) flags.basicInfo.nameEn = true;

  let subCopy: string | string[];
  if (demo.templateType === "cafe") {
    const sub = pickString(bi.subCopy, samples.subCopy, "subCopy", flags);
    subCopy = sub;
  } else {
    const lines =
      bi.subCopyLines.filter((l) => l.trim()).length > 0
        ? bi.subCopyLines.filter((l) => l.trim())
        : null;
    if (lines) {
      subCopy = lines;
    } else {
      flags.basicInfo.subCopyLines = true;
      subCopy = samples.subCopyLines;
    }
  }

  const heroUrl = resolvePhotoUrl(
    urlIfUsable(content.photos.hero, excludedUrls),
    samples.hero,
    "hero",
    flags
  );
  const interiorUrl = resolvePhotoUrl(
    urlIfUsable(content.photos.interior, excludedUrls),
    samples.interior,
    "interior",
    flags
  );
  const foodUrl = resolvePhotoUrl(
    urlIfUsable(content.photos.food, excludedUrls),
    samples.food,
    "food",
    flags
  );
  const exteriorUrl = resolvePhotoUrl(
    urlIfUsable(content.photos.exterior, excludedUrls),
    samples.exterior,
    "exterior",
    flags
  );

  const galleryUser = content.photos.gallery.filter(
    (g) => isFilled(g.url) && !excludedUrls.has(g.url.trim())
  );
  let galleryPhotos: StorePhoto[];
  if (galleryUser.length > 0) {
    galleryPhotos = galleryUser.map((g, i) => ({
      id: g.id,
      sortOrder: i + 1,
      role: "gallery" as const,
      url: g.url.trim(),
      alt: g.alt.trim() || `${demo.storeName} ギャラリー`,
      caption: g.caption.trim() || undefined,
    }));
  } else {
    flags.photos.gallery = true;
    galleryPhotos = [
      {
        id: "sample-gallery-1",
        sortOrder: 1,
        role: "gallery",
        url: samples.hero,
        alt: `${demo.storeName} 店内`,
      },
      {
        id: "sample-gallery-2",
        sortOrder: 2,
        role: "gallery",
        url: samples.interior,
        alt: `${demo.storeName} 料理`,
      },
    ];
  }

  const menu = resolveMenus(content.menus, demo.templateId, flags);
  const topics = resolveTopics(content.topics, demo.templateId, flags);

  const businessHours =
    demo.templateType === "cafe"
      ? {
          weekday: pickString(bi.weekdayHours, samples.weekdayHours, "weekdayHours", flags),
          weekend: pickString(bi.weekendHours, samples.weekendHours, "weekendHours", flags),
        }
      : {
          dinner: pickString(bi.businessHours, samples.businessHours, "businessHours", flags),
        };

  const photos: StorePhoto[] = [
    {
      id: "photo-hero",
      sortOrder: 1,
      role: "hero",
      url: heroUrl,
      alt: `${demo.storeName} ファーストビュー`,
    },
    {
      id: "photo-about",
      sortOrder: 2,
      role: demo.templateType === "cafe" || demo.templateType === "bar" ? "concept" : "about",
      url: demo.templateType === "cafe" ? interiorUrl : interiorUrl,
      alt: `${demo.storeName} 店内`,
    },
    {
      id: "photo-interior",
      sortOrder: 3,
      role: "interior",
      url: interiorUrl,
      alt: `${demo.storeName} 店内`,
    },
    {
      id: "photo-food",
      sortOrder: 4,
      role: "food",
      url: foodUrl,
      alt: `${demo.storeName} 料理`,
    },
    {
      id: "photo-exterior",
      sortOrder: 5,
      role: "exterior",
      url: exteriorUrl,
      alt: `${demo.storeName} 外観`,
    },
    ...galleryPhotos.map((p, i) => ({ ...p, sortOrder: 6 + i })),
  ];

  const courses: StoreCourseItem[] = base.courses.map((c) => ({ ...c }));

  const store: StoreRecord = {
    ...base,
    managedContent: true,
    id: demo.storeId,
    slug: demo.storeSlug,
    templateType: demo.templateType,
    publishStatus: "published",
    name: demo.storeName,
    logoUrl: content.photos.logo || "",
    nameEn,
    location: locationFromAddress(address),
    catchCopy,
    subCopy,
    concept,
    address,
    phone,
    access,
    mapEmbedUrl,
    instagramUrl: instagramUrl || null,
    instagramHandle: bi.instagramUrl ? instagramHandle(bi.instagramUrl) : null,
    reservationUrl,
    businessHours,
    closedDays,
    menu,
    courses,
    topics,
    photos,
  };

  if (store.templateExtensions.templateType === "luxury-izakaya") {
    store.templateExtensions = {
      ...store.templateExtensions,
      story: isFilled(concept)
        ? [concept]
        : [
            `${demo.storeName}向けにSAKUPAGEが作成したデモサイトです。`,
            "実際の掲載写真やメニューは、ご契約後に管理画面より自由に編集できます。",
          ],
    };
  }

  if (store.templateExtensions.templateType === "cafe") {
    store.templateExtensions = {
      ...store.templateExtensions,
      conceptPoints: [],
      interior: {
        ...store.templateExtensions.interior,
        photoId: "photo-interior",
      },
    };
  }

  if (store.templateExtensions.templateType === "bar") {
    store.templateExtensions = {
      ...store.templateExtensions,
      conceptPoints: [],
      space: {
        ...store.templateExtensions.space,
        photoId: "photo-interior",
      },
    };
  }

  if (store.templateExtensions.templateType === "izakaya-casual") {
    store.templateExtensions = {
      ...store.templateExtensions,
      highlights: [],
      space: {
        ...store.templateExtensions.space,
        photoId: "photo-interior",
      },
    };
  }

  if (store.templateExtensions.templateType === "bal") {
    store.templateExtensions = {
      ...store.templateExtensions,
      highlights: [],
      table: {
        ...store.templateExtensions.table,
        photoId: "photo-interior",
      },
    };
  }

  // 契約後のサイトに、別店舗の住所・電話・価格やサンプルメニューを混ぜない。
  // 顧客が全件削除／非表示にした項目も、サンプルへ差し戻さない。
  const registered = Boolean(content.product) || (demo.siteContractStatus !== "demo" && Boolean(demo.siteContractStatus)) || Object.values(bi).some(v=>Array.isArray(v)?v.some(Boolean):Boolean(v?.trim())) || content.menus.length>0 || content.topics.length>0 || Object.entries(content.photos).some(([k,v])=>!["heroFit","heroObjectPosition"].includes(k)&&(Array.isArray(v)?v.length>0:typeof v==="string"&&Boolean(v)));
  if (registered) {
    Object.assign(store, {
      nameEn: bi.nameEn || toNameEn(demo.storeName),
      catchCopy: bi.catchCopy, subCopy: bi.subCopyLines.filter(Boolean).length ? bi.subCopyLines : bi.subCopy,
      concept: bi.concept, address: bi.address, phone: bi.phone, closedDays: bi.closedDays,
      access: bi.access, mapEmbedUrl: bi.mapEmbedUrl, instagramUrl: bi.instagramUrl || null,
      instagramHandle: instagramHandle(bi.instagramUrl), reservationUrl: bi.reservationUrl,
      location: bi.address ? locationFromAddress(bi.address) : "",
      businessHours: { dinner: bi.businessHours, weekday: bi.weekdayHours || bi.businessHours, weekend: bi.weekendHours },
      menu: content.menus.filter(m=>m.visible && m.name.trim()).map(m=>({id:m.id,sortOrder:m.sortOrder,name:m.name,price:m.price,description:m.description,imageUrl:m.imageUrl || ""})),
      topics: content.topics.filter(t=>t.visible && t.title.trim()).map((t,i)=>({id:t.id,sortOrder:i,date:t.date,title:t.title,body:t.body})),
      courses: [],
    });
    store.photos = photos.filter(p=>p.role!=="gallery" || galleryUser.some(g=>g.id===p.id)).map(p=>{
      const slot = p.role === "hero" ? "hero" : p.role === "food" ? "food" : p.role === "exterior" ? "exterior" : "interior";
      const url = p.role === "gallery" ? p.url : urlIfUsable(content.photos[slot], excludedUrls);
      return {...p,url:url || "/branding/site-placeholder.svg"};
    }).filter(p=>p.role==="hero" || p.url!=="/branding/site-placeholder.svg");
    const ext=store.templateExtensions;
    if(ext.templateType === "luxury-izakaya")store.templateExtensions={...ext,exclusivity:"",seats:"",story:bi.concept?[bi.concept]:[],useCases:[],commitments:[]};
    if(ext.templateType === "cafe")store.templateExtensions={...ext,conceptPoints:[],interior:{title:"店内",description:bi.concept,features:[],photoId:"photo-interior"}};
    if(ext.templateType === "bar")store.templateExtensions={...ext,conceptPoints:[],space:{title:"店内",description:bi.concept,features:[],photoId:"photo-interior"}};
    if(ext.templateType === "izakaya-casual")store.templateExtensions={...ext,highlights:[],space:{title:"店内",description:bi.concept,features:[],photoId:"photo-interior"}};
    if(ext.templateType === "bal")store.templateExtensions={...ext,highlights:[],happyHour:{time:"",offer:""},table:{title:"店内",description:bi.concept,features:[],photoId:"photo-interior"}};
    Object.assign(flags,{basicInfo:{},photos:{},menuItemIds:[],topicIds:[]});
  }

  store.courses=[];
  const ext=store.templateExtensions;
  if(ext.templateType==='luxury-izakaya')store.templateExtensions={...ext,exclusivity:'',seats:'',useCases:[],commitments:[]};
  if(ext.templateType==='cafe')store.templateExtensions={...ext,interior:{title:'店内',description:'',features:[],photoId:'photo-interior'}};
  if(ext.templateType==='bar')store.templateExtensions={...ext,space:{title:'店内',description:'',features:[],photoId:'photo-interior'}};
  if(ext.templateType==='izakaya-casual')store.templateExtensions={...ext,space:{title:'店内',description:'',features:[],photoId:'photo-interior'}};
  if(ext.templateType==='bal')store.templateExtensions={...ext,happyHour:{time:'',offer:''},table:{title:'店内',description:'',features:[],photoId:'photo-interior'}};

  // Demo samples may illustrate layout, but must never dial or navigate to fictional contacts.
  if(flags.basicInfo.phone)store.phone='';
  if(flags.basicInfo.mapEmbedUrl)store.mapEmbedUrl='';
  if(flags.basicInfo.reservationUrl)store.reservationUrl='';
  if(flags.basicInfo.instagramUrl){store.instagramUrl=null;store.instagramHandle=null;}
  if(content.product){const view=publicProductContent(content);store.productView={name:demo.storeName,content:view};
    if(!content.product.visibility.concept){store.concept='';const ext=store.templateExtensions;if(ext.templateType==='luxury-izakaya')store.templateExtensions={...ext,story:[]};}
    if(!content.product.visibility.menu)store.menu=store.menu.filter(m=>content.product!.recommendedIds.includes(m.id));
    if(!content.product.visibility.news)store.topics=[];
    if(!content.product.visibility.social){store.instagramUrl=null;store.instagramHandle=null;}
    if(!content.product.visibility.reservation)store.reservationUrl='';
    if(!content.product.visibility.space)store.photos=store.photos.filter(p=>p.role!=='interior');
    if(!content.product.visibility.gallery)store.photos=store.photos.filter(p=>p.role!=='gallery');
  }
  const heroDisplay = getHeroDisplayFromPhotos(content.photos);

  return {
    store,
    sampleFlags: flags,
    heroFit: heroDisplay.heroFit,
    heroObjectPosition: heroDisplay.heroObjectPosition,
  };
}
