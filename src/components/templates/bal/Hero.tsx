"use client";
import {useProductHero,useProductMode} from "@/components/public/HpProductPresentation";
import {OptionalContactLink} from '@/components/public/OptionalContactLink';
import { SampleLabel } from "@/components/demo/SampleLabel";
import { BalFillImage } from "@/components/templates/bal/ui/BalFillImage";
import { openTime, walkMinutes } from "@/components/templates/bal/nav";
import type { BalData } from "@/types/bal";
import {
  heroObjectPositionClass,
  normalizeHeroFit,
  normalizeHeroObjectPosition,
} from "@/types/hero-display";

type HeroProps = {
  data: Pick<
    BalData,
    | "store"
    | "heroImage"
    | "heroImageIsSample"
    | "heroImageFit"
    | "heroObjectPosition"
    | "heroWindows"
    | "happyHour"
    | "taglineIsSample"
  >;
};

export function Hero({ data }: HeroProps) {
  const { store, heroImage, heroImageIsSample, happyHour } = data;
    const activeHero=useProductHero(heroImage);
    const productMode=useProductMode();
  const fitClass = normalizeHeroFit(data.heroImageFit) === "contain" ? "object-contain" : "object-cover";
  const positionClass = heroObjectPositionClass(
    normalizeHeroObjectPosition(data.heroObjectPosition)
  );
  const walk = walkMinutes(store.access);
  const open = openTime(store.hours.dinner);
  const highlight = store.highlights[0];

  return (
    <section className="bal-hero" aria-labelledby="bal-hero-title">
      <div className="bal-shell bal-hero-stage">
        <div className="bal-hero-type"><p className="bal-hero-eyebrow">VINO · TAPAS · GOOD NIGHT.</p><h1 id="bal-hero-title" className="bal-hero-name">{store.name}</h1>{store.nameEn && store.nameEn.toLocaleLowerCase()!==store.name.toLocaleLowerCase() && <p>{store.nameEn}</p>}<p className="bal-hero-catch">{store.tagline}{data.taglineIsSample && <SampleLabel/>}</p>{store.heroMessage && <p className="bal-hero-msg">{store.heroMessage}</p>}<a href={productMode?"#hp-recommended":"#tapas"} className="bal-btn bal-btn--bordeaux">メニューを見る</a></div>
        <div className="bal-hero-arch" style={{ position: "relative" }}>
          <div className="bal-hero-arch-frame" style={{ position: "absolute", inset: 0 }}>
            <BalFillImage
              direct src={activeHero.url} objectPosition={activeHero.position}
              alt={activeHero.alt || `${store.name}のテーブル`}
              priority
              className={`bal-photo ${fitClass} ${positionClass}`}
              sizes="(min-width: 1024px) 26vw, 100vw"
            />
            {heroImageIsSample ? (
              <SampleLabel className="demo-sample-label--image demo-sample-label--hero" />
            ) : null}
          </div>
          {happyHour.time ? (
            <p className="bal-hero-stamp">
              <span>HAPPY</span>
              <span>HOUR</span>
              <strong>{happyHour.time.replace(/\s+/g, "")}</strong>
            </p>
          ) : null}
        </div>
      </div>

      <div className="bal-shell bal-hero-strip">

        <div className="bal-hero-side">
          <ul className="bal-hero-facts">
            <li>
              <span>OPEN</span>
              <strong>{open}</strong>
            </li>
            {walk ? (
              <li>
                <span>{store.location}</span>
                <strong>徒歩{walk}分</strong>
              </li>
            ) : null}
            {highlight ? (
              <li>
                <span>POINT</span>
                <strong>{highlight}</strong>
              </li>
            ) : null}
          </ul>
          <div className="bal-hero-actions">
            <OptionalContactLink href={store.reservationUrl} className="bal-btn bal-btn--bordeaux">
              席を予約する
            </OptionalContactLink>
            <a href={productMode?"#hp-recommended":"#tapas"} className="bal-btn bal-btn--line">
              メニューを見る
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
