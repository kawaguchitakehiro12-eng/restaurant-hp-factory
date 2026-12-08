"use client";
import {useProductHero} from "@/components/public/HpProductPresentation";
import { FlexibleImageFill } from "@/components/ui/FlexibleImageFill";
import { BarLink } from "@/components/templates/bar/ui/BarLink";
import { SampleLabel } from "@/components/demo/SampleLabel";
import type { BarData } from "@/types/bar";
import { heroObjectPositionClass, normalizeHeroFit, normalizeHeroObjectPosition, } from "@/types/hero-display";
type HeroProps = {
    data: Pick<BarData, "store" | "heroImage" | "heroImageIsSample" | "heroImageFit" | "heroObjectPosition">;
};
export function Hero({ data }: HeroProps) {
    const { store, heroImage, heroImageIsSample } = data;
    const activeHero=useProductHero(heroImage);
    const heroFit = normalizeHeroFit(data.heroImageFit);
    const heroObjectPosition = normalizeHeroObjectPosition(data.heroObjectPosition);
    const fitClass = heroFit === "contain" ? "object-contain" : "object-cover";
    const positionClass = heroObjectPositionClass(heroObjectPosition);
    const hours = store.hours.dinner;
    return (<section className="bar-hero">
      <div className="bar-hero-panel">
        <div className="bar-hero-copy-block">
          <p className="bar-hero-location">{store.location}</p>
          <h1 className="bar-hero-name">{store.name}</h1>
          <p className="bar-hero-name-en">{store.nameEn}</p>

          {store.heroCopy.length > 0 ? (<div className="bar-hero-copy">
              {store.heroCopy.map((line) => (<p key={line} className="bar-hero-copy-line">
                  {line}
                </p>))}
            </div>) : null}

          <p className="bar-hero-tagline">{store.tagline}</p>

          {hours ? (<p className="bar-hero-hours">
              <span>OPEN</span>
              <span aria-hidden>—</span>
              <span>{hours}</span>
            </p>) : null}

          <div className="bar-hero-actions">
            <BarLink href={store.reservationUrl} variant="gold" label="席のご予約"/>
            {store.instagramUrl ? (<BarLink href={store.instagramUrl} variant="hero" label="Instagram" external/>) : null}
          </div>
        </div>
      </div>

      <div className="bar-hero-media-wrap">
        <div className="bar-hero-media">
          <FlexibleImageFill direct src={activeHero.url} objectPosition={activeHero.position} alt={activeHero.alt || `${store.name}のバー`} priority className={`bar-image-fill bar-image-fill--hero ${fitClass} ${positionClass}${heroFit === "contain" ? " bg-[var(--bar-brown)]" : ""}`} sizes="(max-width: 1024px) 100vw, 58vw"/>
          {heroImageIsSample ? (<SampleLabel className="demo-sample-label--image demo-sample-label--hero"/>) : null}
          <div className="bar-hero-media-grade" aria-hidden/>
          <div className="bar-hero-media-grain" aria-hidden/>
          <div className="bar-hero-media-glow" aria-hidden/>
        </div>
      </div>

      <div className="bar-hero-scroll" aria-hidden>
        <span>Scroll</span>
        <div className="bar-hero-scroll-line"/>
      </div>
    </section>);
}
