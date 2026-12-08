"use client";
import {useState} from "react";
import Image from "next/image";
import { isPublishedEditorImage, shouldUseNativeImg } from "@/lib/images/image-src";
import { isSharedHero,sharedHeroCaption } from "@/lib/stores/shared-hero";

type FlexibleImageFillProps = {
  src: string;
  alt: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
  background?: boolean;
  direct?: boolean;
  objectPosition?: string;
};

/** data URL / 未許可ドメイン / 許可済みリモート URL に対応した fill 画像 */
export function FlexibleImageFill({
  src,
  alt,
  className = "object-cover",
  sizes = "100vw",
  priority = false,
  background = false,
  direct = false,
  objectPosition,
}: FlexibleImageFillProps) {
  const [failedSource,setFailedSource]=useState<string|null>(null);
  const fallback=background?"/branding/hero-placeholder.svg":"/branding/photo-unavailable.svg";
  const isPlaceholder=!src||failedSource===src||(background&&src==="/branding/site-placeholder.svg");
  const resolved=isPlaceholder?fallback:src;
  const displayAlt=background&&isPlaceholder?"":isSharedHero(resolved)?sharedHeroCaption:alt;
  const style = !isPlaceholder && objectPosition ? {objectPosition} : undefined;
  const handleError=()=>setFailedSource(src);

  const publishedEditorImage = isPublishedEditorImage(resolved);
  if (direct || shouldUseNativeImg(resolved)) {
    const image = (
      // eslint-disable-next-line @next/next/no-img-element
      <img loading={publishedEditorImage&&!priority?"lazy":"eager"} fetchPriority={priority?"high":"auto"} decoding={priority?"sync":"auto"} data-store-image="true" data-image-fallback={isPlaceholder?"true":undefined} onError={handleError} src={resolved} alt={displayAlt} style={style} className={`absolute inset-0 h-full w-full ${className}`} />
    );
    return publishedEditorImage ? (
      <picture>
        <source media="(max-width: 767px)" srcSet={resolved+"?size=mobile"} />
        {image}
      </picture>
    ) : image;
  }

  return (
    <Image
      data-store-image="true"
      onError={handleError}
      src={resolved}
      alt={displayAlt}
      style={style}
      fill
      priority={priority}
      className={className}
      sizes={sizes}
    />
  );
}
