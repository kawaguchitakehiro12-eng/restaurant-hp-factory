import type { StorePhoto, StorePhotoRole, StoreRecord } from "@/types/store";

export function getPhotoByRole(
  store: StoreRecord,
  role: StorePhotoRole
): StorePhoto | undefined {
  return store.photos
    .filter((p) => p.role === role)
    .sort((a, b) => a.sortOrder - b.sortOrder)[0];
}

export function getPhotosByRole(
  store: StoreRecord,
  role: StorePhotoRole
): StorePhoto[] {
  return store.photos
    .filter((p) => p.role === role)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getPhotoById(
  store: StoreRecord,
  photoId: string
): StorePhoto | undefined {
  return store.photos.find((p) => p.id === photoId);
}

export function isPublished(store: StoreRecord): boolean {
  return store.publishStatus === "published";
}

/** Registered food/exterior photos must remain visible even without per-menu images. */
export function getGalleryPhotos(store:StoreRecord,includeRegisteredExtras=false):StorePhoto[]{
 const hero=getPhotoByRole(store,'hero')?.url,seen=new Set<string>();
 const photos=includeRegisteredExtras?[...getPhotosByRole(store,'gallery'),...getPhotosByRole(store,'food'),...getPhotosByRole(store,'exterior')]:getPhotosByRole(store,'gallery');
 return photos.filter(photo=>{if(!photo.url||photo.url===hero||seen.has(photo.url))return false;seen.add(photo.url);return true;});
}
