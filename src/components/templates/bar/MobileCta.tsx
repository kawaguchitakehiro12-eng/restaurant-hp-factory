"use client";

import {OptionalContactLink} from '@/components/public/OptionalContactLink';
import type { BarStore } from "@/types/bar";

type MobileCtaProps = {
  store: BarStore;
};

export function MobileCta({ store }: MobileCtaProps) {
  const phoneHref = `tel:${store.phone.replace(/[^\d+-]/g, "")}`;


  return (
    <nav
      className="bar-mobile-cta"
      aria-label="モバイルクイックアクション"
    >
      <OptionalContactLink href={phoneHref} phone className="bar-mobile-cta-link">
        <span className="bar-mobile-cta-kicker">Call</span>
        <span>電話</span>
      </OptionalContactLink>
      <OptionalContactLink
        href={store.reservationUrl}
        className="bar-mobile-cta-link bar-mobile-cta-link--primary"
      >
        <span className="bar-mobile-cta-kicker">Reserve</span>
        <span>予約</span>
      </OptionalContactLink>
      <OptionalContactLink href={store.mapEmbedUrl?"#access":undefined} className="bar-mobile-cta-link">
        <span className="bar-mobile-cta-kicker">Access</span>
        <span>案内</span>
      </OptionalContactLink>
    </nav>
  );
}
