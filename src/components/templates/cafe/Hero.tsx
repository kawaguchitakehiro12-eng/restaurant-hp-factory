"use client";
import {useProductHero} from "@/components/public/HpProductPresentation";
import { FlexibleImageFill } from "@/components/ui/FlexibleImageFill";
import { CafeLink } from "@/components/templates/cafe/ui/CafeLink";
import { SampleLabel } from "@/components/demo/SampleLabel";
import type { CafeData } from "@/types/cafe";
import { heroObjectPositionClass, normalizeHeroFit, normalizeHeroObjectPosition, } from "@/types/hero-display";
type HeroProps = {
    data: Pick<CafeData, "store" | "heroImage" | "heroImageIsSample" | "heroImageFit" | "heroObjectPosition">;
};
export function Hero({ data }: HeroProps) {
    const { store, heroImage, heroImageIsSample } = data;
    const activeHero=useProductHero(heroImage);
    const heroFit = normalizeHeroFit(data.heroImageFit);
    const heroObjectPosition = normalizeHeroObjectPosition(data.heroObjectPosition);
    const fitClass = heroFit === "contain" ? "object-contain" : "object-cover";
    const positionClass = heroObjectPositionClass(heroObjectPosition);
    const openHours = store.hours.weekday || store.hours.weekend;
    const enLine = store.heroMessage?.trim() || "";
    return (<section className="cafe-hero">
      <div className="cafe-hero-panel">
        <div className="cafe-hero-copy">
          <p className="cafe-hero-location">{store.location}</p>
          <h1 className="cafe-hero-name">{store.name}</h1>
          <p className="cafe-hero-name-en">{store.nameEn}</p>

          <p className="cafe-hero-en">{enLine}</p>
          <p className="cafe-hero-tagline">{store.tagline}</p>

          {openHours ? (<p className="cafe-hero-hours">
              <span>OPEN</span>
              <span aria-hidden>—</span>
              <span>{openHours}</span>
            </p>) : null}

          <div className="cafe-hero-actions">
            <CafeLink href={store.reservationUrl} variant="hero" label="ご予約"/>
            {store.instagramUrl ? (<CafeLink href={store.instagramUrl} variant="hero" label="Instagram" external/>) : null}
          </div>
        </div>
      </div>

      <div className="cafe-hero-media-wrap">
        <div className="cafe-hero-media">
          <FlexibleImageFill direct src={activeHero.url} objectPosition={activeHero.position} alt={activeHero.alt || `${store.name}の店内`} priority className={`cafe-image-fill cafe-image-fill--hero ${fitClass} ${positionClass}${heroFit === "contain" ? " bg-[var(--cafe-milk)]" : ""}`} sizes="(max-width: 1024px) 100vw, 58vw"/>
          {heroImageIsSample ? (<SampleLabel className="demo-sample-label--image demo-sample-label--hero"/>) : null}
          <div className="cafe-hero-media-grade" aria-hidden/>
          <div className="cafe-hero-media-grain" aria-hidden/>
        </div>
      </div>

      <div className="cafe-hero-scroll" aria-hidden>
        <span>Scroll</span>
        <div className="cafe-hero-scroll-line"/>
      </div>
    </section>);
}
