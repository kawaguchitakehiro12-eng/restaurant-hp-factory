"use client";
import {galleryInDisplayOrder,moveGalleryPhoto} from '@/lib/stores/gallery-order';
import {ConfirmDeleteButton} from "@/components/ui/ConfirmDeleteButton";

import { useMemo } from "react";
import { DemoPhotoAssignmentPanel } from "@/components/admin/operator/DemoPhotoAssignmentPanel";
import { HeroDisplaySettings } from "@/components/admin/HeroDisplaySettings";
import { ImageUploadField } from "@/components/admin/ImageUploadField";
import { DirtyForm } from "@/components/admin/DirtyForm";
import { SaveBar } from "@/components/admin/SaveBar";
import {
  sanitizeAssignment,
  togglePhotoExcluded,
} from "@/lib/admin/demo-photo-exclusions";
import {
  ensureLibraryHasUrl,
  photosToAssignment,
  syncAssignment,
} from "@/lib/admin/demo-photo-library";
import { createEmptyGalleryPhoto } from "@/lib/stores/demo-samples";
import {
  normalizeHeroFit,
  normalizeHeroObjectPosition,
} from "@/types/hero-display";
import type { DemoGalleryPhoto, DemoPhotos } from "@/types/demo-content";
import type {
  DemoImportedPhoto,
  DemoPhotoAssignment,
} from "@/types/demo-url-import";

export type PhotoEditorPayload = {
  photos: DemoPhotos;
  importedPhotos: DemoImportedPhoto[];
};

type DemoPhotosEditorProps = {
  photos: DemoPhotos;
  importedPhotos: DemoImportedPhoto[];
  onChange: (payload: PhotoEditorPayload) => void;
  onSave?: (payload: PhotoEditorPayload) => void | Promise<void>;
  showAssignmentPanel?: boolean;
  showSaveBar?: boolean;
  galleryLimit?: number;
};

export function DemoPhotosEditor({
  photos,
  importedPhotos,
  onChange,
  onSave,
  showAssignmentPanel = true,
  showSaveBar = true,
  galleryLimit,
}: DemoPhotosEditorProps) {
  const assignment = useMemo(
    () => photosToAssignment(photos, importedPhotos),
    [photos, importedPhotos]
  );

  const orderedGallery=galleryInDisplayOrder(photos.gallery);
  const galleryFull=galleryLimit!==undefined&&orderedGallery.length>=galleryLimit;

  const emit = (next: PhotoEditorPayload) => onChange(next);

  const patchPhotos = (patch: Partial<DemoPhotos>) => {
    emit({
      photos: {
        ...photos,
        ...patch,
        heroFit: normalizeHeroFit(patch.heroFit ?? photos.heroFit),
        heroObjectPosition: normalizeHeroObjectPosition(
          patch.heroObjectPosition ?? photos.heroObjectPosition
        ),
      },
      importedPhotos,
    });
  };

  const patchSlot = (
    key: keyof Omit<DemoPhotos, "gallery" | "heroFit" | "heroObjectPosition">,
    value: string
  ) => {
    const nextLibrary = ensureLibraryHasUrl(importedPhotos, value, key);
    emit({
      photos: { ...photos, [key]: value },
      importedPhotos: nextLibrary,
    });
  };

  const handleAssignmentChange = (next: DemoPhotoAssignment) => {
    if(galleryLimit!==undefined&&next.gallery.length>Math.max(galleryLimit,orderedGallery.length))return;
    const synced = syncAssignment(next, importedPhotos, photos);
    emit(synced);
  };

  const handleToggleExclude = (photoId: string) => {
    const nextLibrary = togglePhotoExcluded(importedPhotos, photoId);
    const nextAssignment = sanitizeAssignment(assignment, nextLibrary);
    emit(syncAssignment(nextAssignment, nextLibrary, photos));
  };

  const updateGalleryPhoto = (id: string, patch: Partial<DemoGalleryPhoto>) => {
    const gallery = photos.gallery.map((g) => (g.id === id ? { ...g, ...patch } : g));
    let nextLibrary = importedPhotos;
    if (patch.url) {
      nextLibrary = ensureLibraryHasUrl(importedPhotos, patch.url, "ギャラリー");
    }
    emit({ photos: { ...photos, gallery }, importedPhotos: nextLibrary });
  };

  const removeGalleryPhoto = (id: string) => {
    emit({
      photos: { ...photos, gallery: photos.gallery.filter((g) => g.id !== id) },
      importedPhotos,
    });
  };

  const addGalleryPhoto = () => {
    if(galleryFull)return;
    emit({
      photos: {
        ...photos,
        gallery: [...orderedGallery.map((photo,sortOrder)=>({...photo,sortOrder})), createEmptyGalleryPhoto(orderedGallery.length)],
      },
      importedPhotos,
    });
  };

  const body = (
    <>
      {showAssignmentPanel && importedPhotos.length > 0 ? (
        <div className="mb-8">
          <DemoPhotoAssignmentPanel
            photos={importedPhotos}
            assignment={assignment}
            onChange={handleAssignmentChange}
            onToggleExclude={handleToggleExclude}
            libraryTitle="写真一覧"
          />
        </div>
      ) : null}

      <HeroDisplaySettings
        heroFit={normalizeHeroFit(photos.heroFit)}
        heroObjectPosition={normalizeHeroObjectPosition(photos.heroObjectPosition)}
        previewUrl={photos.hero}
        onChange={(patch) => patchPhotos(patch)}
      />

      <div className="admin-form-grid admin-form-grid--photos mt-8">
        {(
          [
            ["hero", "ファーストビュー画像"],
            ["interior", "店内写真"],
            ["food", "料理写真"],
            ["exterior", "外観写真"],
          ] as const
        ).map(([key, label]) => (
          <div key={key} className="admin-form-group admin-form-group--full">
            <ImageUploadField library={importedPhotos}

              label={label}
              value={photos[key]}
              onChange={(value) => patchSlot(key, value)}
            />
          </div>
        ))}
      </div>

      <div className="mt-6">
        <h3 className="admin-edit-subheading">ギャラリー写真</h3>
        {galleryLimit!==undefined&&<p>ギャラリー写真は最大{galleryLimit}枚です。</p>}
        <div className="admin-edit-list">
          {orderedGallery.map((photo,index) => (
            <div key={photo.id} className="admin-edit-list-item">
              <ImageUploadField library={importedPhotos}

                label={`ギャラリー ${index+1}`}
                value={photo.url}
                onChange={(value) => updateGalleryPhoto(photo.id, { url: value })}
              />
              <div className="admin-form-grid mt-2">
                <div className="admin-form-group">
                  <label className="admin-form-label">代替テキスト</label>
                  <input
                    className="admin-form-input"
                    value={photo.alt}
                    onChange={(e) =>
                      updateGalleryPhoto(photo.id, { alt: e.target.value })
                    }
                  />
                </div>
                <div className="admin-form-group">
                  <label className="admin-form-label">キャプション</label>
                  <input
                    className="admin-form-input"
                    value={photo.caption}
                    onChange={(e) =>
                      updateGalleryPhoto(photo.id, { caption: e.target.value })
                    }
                  />
                </div>
              </div>
              <button type="button" className="admin-btn" disabled={index===0} onClick={()=>patchPhotos({gallery:moveGalleryPhoto(orderedGallery,index,-1)})}>写真を上へ</button>
              <button type="button" className="admin-btn" disabled={index===orderedGallery.length-1} onClick={()=>patchPhotos({gallery:moveGalleryPhoto(orderedGallery,index,1)})}>写真を下へ</button>
              <ConfirmDeleteButton className="admin-btn admin-btn--ghost admin-btn--danger-text mt-2" onConfirm={()=>removeGalleryPhoto(photo.id)}>ギャラリーから削除</ConfirmDeleteButton>
            </div>
          ))}
        </div>
        <button
          type="button"
          className="admin-btn admin-btn--secondary mt-3"
          onClick={addGalleryPhoto}
          disabled={galleryFull}
        >
          + ギャラリー写真を追加
        </button>
      </div>

      {showSaveBar && onSave ? (
        <SaveBar
          saveLabel="写真を保存"
          toastTitle="写真を保存しました"
          toastMessage="公開サイトに反映されました。"
          onSave={() => onSave({ photos, importedPhotos })}
        />
      ) : null}
    </>
  );

  if (showSaveBar) {
    return <DirtyForm className="admin-photos-editor pb-24">{body}</DirtyForm>;
  }

  return <div className="admin-photos-editor">{body}</div>;
}
