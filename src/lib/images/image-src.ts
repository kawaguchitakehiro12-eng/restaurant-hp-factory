import { isNextImageRemoteAllowed } from "@/lib/images/remote-image-hosts";
import { isSharedHero } from "@/lib/stores/shared-hero";

/** next/image 非対応の data URL / blob URL */
export function isInlineImageSrc(src: string): boolean {
  return src.startsWith("data:") || src.startsWith("blob:");
}

export function isPublishedEditorImage(src: string): boolean {
  return /^\/api\/public\/sites\/[a-z0-9-]+\/images\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(src);
}

/**
 * next/image ではなく通常の img を使うべきか。
 * - data / blob URL
 * - remotePatterns 未登録の外部ドメイン（ページクラッシュ防止）
 */
export function shouldUseNativeImg(src: string): boolean {
  if (!src) return true;
  if (isInlineImageSrc(src) || isSharedHero(src) || isPublishedEditorImage(src)) return true;
  if (src.startsWith("/")) return false;
  return !isNextImageRemoteAllowed(src);
}
