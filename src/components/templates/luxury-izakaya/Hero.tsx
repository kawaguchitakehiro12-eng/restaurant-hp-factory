"use client";
import {useProductHero} from "@/components/public/HpProductPresentation";
import { OptionalContactLink } from '@/components/public/OptionalContactLink';
import { FlexibleImageFill } from "@/components/ui/FlexibleImageFill";
import { SampleLabel } from "@/components/demo/SampleLabel";
import type { LuxuryIzakayaData } from "@/types/luxury-izakaya";
import { heroObjectPositionClass, normalizeHeroFit, normalizeHeroObjectPosition, } from "@/types/hero-display";
type HeroProps = {
    data: Pick<LuxuryIzakayaData, "store" | "heroImage" | "heroImageIsSample" | "heroImageFit" | "heroObjectPosition">;
};
function pickHeroLines(store: LuxuryIzakayaData['store']) {
    const copies = (store.heroCopy ?? []).map(s => s.trim()).filter(Boolean);
    return { catchLine: store.tagline?.trim() || '', featureLine: store.exclusivity?.trim() || store.seats?.trim() || '', inviteLine: copies.filter(s => s !== store.tagline).join(' ') };
}
export function Hero({ data }: HeroProps) {
    const { store, heroImage, heroImageIsSample } = data;
    const activeHero=useProductHero(heroImage);
    const heroFit = normalizeHeroFit(data.heroImageFit);
    const heroObjectPosition = normalizeHeroObjectPosition(data.heroObjectPosition);
    const fitClass = heroFit === "contain" ? "object-contain" : "object-cover";
    const positionClass = heroObjectPositionClass(heroObjectPosition);
    const verticalLine = store.heroCopy[0] ?? "";
    const { catchLine, featureLine, inviteLine } = pickHeroLines(store);
    return (<section className="luxury-hero relative z-0 h-[100svh] w-full overflow-hidden">
      <div className="absolute inset-0">
        <div className="relative h-full w-full">
          <FlexibleImageFill background direct src={activeHero.url} objectPosition={activeHero.position} alt={activeHero.alt || `${store.name}の店内`} priority className={`luxury-hero-image ${fitClass} ${positionClass}${heroFit === "contain" ? " bg-ink" : ""}`} sizes="100vw"/>
          {heroImageIsSample ? (<SampleLabel className="demo-sample-label--image demo-sample-label--hero"/>) : null}
        </div>
      </div>

      <div className="hero-overlay absolute inset-0"/>
      <div className="hero-vignette absolute inset-0"/>

      {verticalLine ? (<div className="luxury-hero-vertical" aria-hidden>
          <p>{verticalLine}</p>
        </div>) : null}

      <div className="luxury-hero-inner">
        <div className={`luxury-hero-copy${store.name.length > 40 || (store.nameEn?.length ?? 0) > 80 ? " luxury-hero-copy--long" : ""}`}>
          <h1 className="luxury-hero-name">{store.name}</h1>
          <p className="luxury-hero-name-en">{store.nameEn}</p>

          <div className="luxury-hero-story">
            <p className="luxury-hero-catch">{catchLine}</p>
            <p className="luxury-hero-feature">{featureLine}</p>
            <p className="luxury-hero-invite">{inviteLine}</p>
          </div>

          <OptionalContactLink href={store.reservationUrl} className="luxury-hero-cta">
            御予約
          </OptionalContactLink>
        </div>
      </div>

      <div className="luxury-hero-scroll" aria-hidden>
        <span>Scroll</span>
        <span />
      </div>
    </section>);
}
