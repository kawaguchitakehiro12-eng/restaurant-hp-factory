import {formatMenuPrice} from './format-menu-price';
import { buildBalData } from "@/lib/stores/bal-data";
import { splitBarMenu } from "@/lib/stores/bar-menu-split";
import { splitCafeMenu } from "@/lib/stores/cafe-menu-split";
import { splitIzakayaCasualMenu } from "@/lib/stores/izakaya-casual-menu-split";
import { getPhotoById, getPhotoByRole, getGalleryPhotos } from "@/lib/stores/helpers";
import {
  buildLuxuryPhotoSections,
  resolveCommitmentItems,
} from "@/lib/stores/luxury-photo-layout";
import type { HeroImageFit, HeroObjectPosition } from "@/types/hero-display";
import type { BalData } from "@/types/bal";
import type { BarData } from "@/types/bar";
import type { CafeData } from "@/types/cafe";
import type { IzakayaCasualData } from "@/types/izakaya-casual";
import type { LuxuryIzakayaData, MenuItem, Topic } from "@/types/luxury-izakaya";
import type { DemoSampleFlags } from "@/types/demo-content";
import type {
  BarExtensions,
  CafeExtensions,
  IzakayaCasualExtensions,
  LuxuryIzakayaExtensions,
  StoreRecord,
} from "@/types/store";

function assertLuxuryExtensions(store: StoreRecord): LuxuryIzakayaExtensions {
  if (store.templateExtensions.templateType !== "luxury-izakaya") {
    throw new Error(`Store "${store.slug}" is not a luxury-izakaya template`);
  }
  return store.templateExtensions;
}

function assertCafeExtensions(store: StoreRecord): CafeExtensions {
  if (store.templateExtensions.templateType !== "cafe") {
    throw new Error(`Store "${store.slug}" is not a cafe template`);
  }
  return store.templateExtensions;
}

export function toLuxuryIzakayaDataWithSamples(
  store: StoreRecord,
  sampleFlags: DemoSampleFlags,
  heroDisplay?: { heroFit: HeroImageFit; heroObjectPosition: HeroObjectPosition }
): LuxuryIzakayaData {
  const ext = assertLuxuryExtensions(store);
  const hero = getPhotoByRole(store, "hero");
  const about = getPhotoByRole(store, "about");
  const subCopy = Array.isArray(store.subCopy) ? store.subCopy : [store.subCopy];
  const photoSections = buildLuxuryPhotoSections(store, sampleFlags);

  const recommendations: MenuItem[] = [...store.menu]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((item) => ({
      name: item.name,
      price: formatMenuPrice(item.price),
      image: item.imageUrl,
      description: item.description,
      isSample: sampleFlags.menuItemIds.includes(item.id),
    }));

  const topics: Topic[] = [...store.topics]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((item) => ({
      date: item.date,
      title: item.title,
      body: item.body,
      isSample: sampleFlags.topicIds.includes(item.id),
    }));

  return {
    store: {
      name: store.name,
      logoUrl: store.logoUrl,
      nameEn: store.nameEn,
      location: store.location,
      exclusivity: ext.exclusivity,
      tagline: store.catchCopy,
      heroCopy: subCopy,
      concept: store.concept,
      story: ext.story,
      address: store.address,
      phone: store.phone,
      hours: {
        dinner: store.businessHours.dinner ?? "",
        closed: store.closedDays,
      },
      seats: ext.seats,
      access: store.access,
      reservationUrl: store.reservationUrl,
      mapEmbedUrl: store.mapEmbedUrl,
      instagramUrl: store.instagramUrl,
    },
    heroImage: hero?.url ?? "",
    heroImageIsSample: Boolean(sampleFlags.photos.hero),
    heroImageFit: heroDisplay?.heroFit,
    heroObjectPosition: heroDisplay?.heroObjectPosition,
    aboutImage: about?.url ?? "",
    aboutImageIsSample: Boolean(sampleFlags.photos.interior),
    useCases: ext.useCases,
    commitments: resolveCommitmentItems(store, sampleFlags),
    recommendations,
    courses: [...store.courses]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((item) => ({
        name: item.name,
        price: formatMenuPrice(item.price),
        note: item.note,
        featured: item.isFeatured,
      })),
    galleryImages: getGalleryPhotos(store,!sampleFlags.photos.hero).map((photo) => ({
      src: photo.url,
      alt: photo.alt,
      caption: photo.caption,
      isSample: Boolean(sampleFlags.photos.gallery),
    })),
    interiorSpaceImages: photoSections.interiorSpaceImages,
    photoShowcaseImages: photoSections.photoShowcaseImages,
    showPhotoShowcase: photoSections.showPhotoShowcase,
    topics,
    taglineIsSample: Boolean(sampleFlags.basicInfo.catchCopy),
    conceptIsSample: Boolean(sampleFlags.basicInfo.concept),
  };
}

export function toCafeDataWithSamples(
  store: StoreRecord,
  sampleFlags: DemoSampleFlags,
  heroDisplay?: { heroFit: HeroImageFit; heroObjectPosition: HeroObjectPosition }
): CafeData {
  const ext = assertCafeExtensions(store);
  const hero = getPhotoByRole(store, "hero");
  const concept = getPhotoByRole(store, "concept");
  const interiorPhoto = getPhotoById(store, ext.interior.photoId);
  const subCopy = Array.isArray(store.subCopy) ? store.subCopy.join(" ") : store.subCopy;

  const menuItems = [...store.menu]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((item) => ({
      registered: store.managedContent,
      name: item.name,
      nameEn: item.nameEn,
      price: formatMenuPrice(item.price),
      description: item.description,
      image: item.imageUrl,
      badge: item.badge,
      isSample: sampleFlags.menuItemIds.includes(item.id),
    }));
  const { popularMenu, foodMenu, drinkMenu } = store.managedContent ? {popularMenu:[],foodMenu:menuItems,drinkMenu:[]} : splitCafeMenu(menuItems);

  return {
    store: {
      name: store.name,
      logoUrl: store.logoUrl,
      nameEn: store.nameEn,
      location: store.location,
      tagline: store.catchCopy,
      heroMessage: subCopy,
      concept: store.concept,
      conceptPoints: ext.conceptPoints,
      address: store.address,
      phone: store.phone,
      hours: {
        weekday: store.businessHours.weekday ?? "",
        weekend: store.businessHours.weekend ?? "",
        closed: store.closedDays,
      },
      access: store.access,
      reservationUrl: store.reservationUrl,
      instagramUrl: store.instagramUrl ?? "",
      instagramHandle: store.instagramHandle ?? "",
      mapEmbedUrl: store.mapEmbedUrl,
    },
    heroImage: hero?.url ?? "",
    heroImageIsSample: Boolean(sampleFlags.photos.hero),
    heroImageFit: heroDisplay?.heroFit,
    heroObjectPosition: heroDisplay?.heroObjectPosition,
    conceptImage: concept?.url ?? "",
    conceptImageIsSample: Boolean(sampleFlags.photos.interior),
    interior: {
      image: interiorPhoto?.url ?? "",
      title: ext.interior.title,
      description: ext.interior.description,
      features: ext.interior.features,
      isSample: Boolean(sampleFlags.photos.interior),
    },
    popularMenu,
    foodMenu,
    drinkMenu,
    galleryImages: getGalleryPhotos(store,!sampleFlags.photos.hero).map((photo) => ({
      src: photo.url,
      alt: photo.alt,
      caption: photo.caption,
      isSample: Boolean(sampleFlags.photos.gallery),
    })),
    topics: [...store.topics]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((item) => ({
        date: item.date,
        category: item.category ?? "",
        body: item.body,
        title: item.title,
        isSample: sampleFlags.topicIds.includes(item.id),
      })),
    taglineIsSample: Boolean(sampleFlags.basicInfo.catchCopy),
    conceptIsSample: Boolean(sampleFlags.basicInfo.concept),
  };
}

function assertBarExtensions(store: StoreRecord): BarExtensions {
  if (store.templateExtensions.templateType !== "bar") {
    throw new Error(`Store "${store.slug}" is not a bar template`);
  }
  return store.templateExtensions;
}

export function toBarDataWithSamples(
  store: StoreRecord,
  sampleFlags: DemoSampleFlags,
  heroDisplay?: { heroFit: HeroImageFit; heroObjectPosition: HeroObjectPosition }
): BarData {
  const ext = assertBarExtensions(store);
  const hero = getPhotoByRole(store, "hero");
  const concept = getPhotoByRole(store, "concept");
  const spacePhoto = getPhotoById(store, ext.space.photoId);
  const subCopy = Array.isArray(store.subCopy) ? store.subCopy : [store.subCopy];

  const menuItems = [...store.menu]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((item) => ({
      registered: store.managedContent,
      name: item.name,
      nameEn: item.nameEn,
      price: formatMenuPrice(item.price),
      description: item.description,
      image: item.imageUrl,
      badge: item.badge,
      isSample: sampleFlags.menuItemIds.includes(item.id),
    }));
  const { signatureDrinks, foodSnacks } = store.managedContent ? {signatureDrinks:menuItems,foodSnacks:[]} : splitBarMenu(menuItems);

  return {
    store: {
      name: store.name,
      logoUrl: store.logoUrl,
      nameEn: store.nameEn,
      location: store.location,
      tagline: store.catchCopy,
      heroCopy: subCopy,
      concept: store.concept,
      conceptPoints: ext.conceptPoints,
      address: store.address,
      phone: store.phone,
      hours: {
        dinner: store.businessHours.dinner ?? "",
        closed: store.closedDays,
      },
      access: store.access,
      reservationUrl: store.reservationUrl,
      instagramUrl: store.instagramUrl ?? "",
      mapEmbedUrl: store.mapEmbedUrl,
    },
    heroImage: hero?.url ?? "",
    heroImageIsSample: Boolean(sampleFlags.photos.hero),
    heroImageFit: heroDisplay?.heroFit,
    heroObjectPosition: heroDisplay?.heroObjectPosition,
    conceptImage: concept?.url ?? "",
    conceptImageIsSample: Boolean(sampleFlags.photos.interior),
    space: {
      image: spacePhoto?.url ?? "",
      title: ext.space.title,
      description: ext.space.description,
      features: ext.space.features,
      isSample: Boolean(sampleFlags.photos.interior),
    },
    signatureDrinks,
    foodSnacks,
    galleryImages: getGalleryPhotos(store,!sampleFlags.photos.hero).map((photo) => ({
      src: photo.url,
      alt: photo.alt,
      caption: photo.caption,
      isSample: Boolean(sampleFlags.photos.gallery),
    })),
    topics: [...store.topics]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((item) => ({
        date: item.date,
        category: item.category ?? "",
        body: item.body,
        title: item.title,
        isSample: sampleFlags.topicIds.includes(item.id),
      })),
    taglineIsSample: Boolean(sampleFlags.basicInfo.catchCopy),
    conceptIsSample: Boolean(sampleFlags.basicInfo.concept),
  };
}

function assertIzakayaCasualExtensions(
  store: StoreRecord
): IzakayaCasualExtensions {
  if (store.templateExtensions.templateType !== "izakaya-casual") {
    throw new Error(`Store "${store.slug}" is not an izakaya-casual template`);
  }
  return store.templateExtensions;
}

export function toBalDataWithSamples(
  store: StoreRecord,
  sampleFlags: DemoSampleFlags,
  heroDisplay?: { heroFit: HeroImageFit; heroObjectPosition: HeroObjectPosition }
): BalData {
  return buildBalData(store, { heroDisplay, sampleFlags });
}

export function toIzakayaCasualDataWithSamples(
  store: StoreRecord,
  sampleFlags: DemoSampleFlags,
  heroDisplay?: { heroFit: HeroImageFit; heroObjectPosition: HeroObjectPosition }
): IzakayaCasualData {
  const ext = assertIzakayaCasualExtensions(store);
  const hero = getPhotoByRole(store, "hero");
  const food = getPhotoByRole(store, "food");
  const spacePhoto = getPhotoById(store, ext.space.photoId);
  const subCopy = Array.isArray(store.subCopy)
    ? store.subCopy.join(" ")
    : store.subCopy;

  const mappedMenu = [...store.menu]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((item) => ({
      registered: store.managedContent,
      name: item.name,
      nameEn: item.nameEn,
      price: formatMenuPrice(item.price),
      description: item.description,
      image: item.imageUrl,
      badge: item.badge,
      isSample: sampleFlags.menuItemIds.includes(item.id),
    }));
  const { specialtyDishes, todaysSpecials, menuItems } =
    (store.managedContent?{specialtyDishes:[],todaysSpecials:[],menuItems:mappedMenu}:splitIzakayaCasualMenu(mappedMenu));

  return {
    store: {
      name: store.name,
      logoUrl: store.logoUrl,
      nameEn: store.nameEn,
      location: store.location,
      tagline: store.catchCopy,
      heroMessage: subCopy,
      concept: store.concept,
      highlights: ext.highlights,
      address: store.address,
      phone: store.phone,
      hours: {
        dinner: store.businessHours.dinner ?? "",
        closed: store.closedDays,
      },
      access: store.access,
      reservationUrl: store.reservationUrl,
      instagramUrl: store.instagramUrl ?? "",
      mapEmbedUrl: store.mapEmbedUrl,
    },
    heroImage: hero?.url ?? food?.url ?? "",
    heroImageIsSample: Boolean(sampleFlags.photos.hero),
    heroImageFit: heroDisplay?.heroFit,
    heroObjectPosition: heroDisplay?.heroObjectPosition,
    specialtyDishes,
    todaysSpecials,
    menuItems,
    courses: [...store.courses]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((item) => ({
        name: item.name,
        price: formatMenuPrice(item.price),
        note: item.note,
        featured: item.isFeatured,
      })),
    space: {
      image: spacePhoto?.url ?? "",
      title: ext.space.title,
      description: ext.space.description,
      features: ext.space.features,
      isSample: Boolean(sampleFlags.photos.interior),
    },
    galleryImages: getGalleryPhotos(store,!sampleFlags.photos.hero).map((photo) => ({
      src: photo.url,
      alt: photo.alt,
      caption: photo.caption,
      isSample: Boolean(sampleFlags.photos.gallery),
    })),
    topics: [...store.topics]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((item) => ({
        date: item.date,
        category: item.category ?? "",
        body: item.body,
        title: item.title,
        isSample: sampleFlags.topicIds.includes(item.id),
      })),
    taglineIsSample: Boolean(sampleFlags.basicInfo.catchCopy),
    conceptIsSample: Boolean(sampleFlags.basicInfo.concept),
  };
}

