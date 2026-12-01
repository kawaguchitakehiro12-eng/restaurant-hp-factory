import {ProductSlot} from "@/components/public/HpProductPresentation";
import { About } from "./About";
import { Commitment } from "./Commitment";
import { Courses } from "./Courses";
import { FixedReserveButton, MobileReserveBar } from "./FixedReserveButton";
import { Footer } from "./Footer";
import { Gallery } from "./Gallery";
import { Header } from "./Header";
import { Hero } from "./Hero";
import { Map } from "./Map";
import { PhotoShowcase } from "./PhotoShowcase";
import { Recommendations } from "./Recommendations";
import { StoreInfo } from "./StoreInfo";
import { Story } from "./Story";
import { Topics } from "./Topics";
import { UseCases } from "./UseCases";
import type { LuxuryIzakayaData } from "@/types/luxury-izakaya";
import "./luxury-izakaya.css";

type LuxuryIzakayaPageProps = {
  data: LuxuryIzakayaData;
};

export function LuxuryIzakayaPage({ data }: LuxuryIzakayaPageProps) {
  const {
    store,
    heroImage,
    aboutImage,
    useCases,
    commitments,
    recommendations,
    courses,
    interiorSpaceImages,
    photoShowcaseImages,
    showPhotoShowcase,
    topics,
  } = data;

  return (
    <div className="luxury-template">
      <ProductSlot name="header"><Header store={store} showPhotoShowcase={showPhotoShowcase} /></ProductSlot>
      <ProductSlot name="hero"><Hero
        data={{
          store,
          heroImage,
          heroImageIsSample: data.heroImageIsSample,
          heroImageFit: data.heroImageFit,
          heroObjectPosition: data.heroObjectPosition,
        }}
      /></ProductSlot>
      <div className="relative z-10">
        <div className="bg-washi atm-surface atm-surface--warm">
          <main>

            {/* 白っぽい和紙 */}
            <ProductSlot name="concept"><About store={store} aboutImage={aboutImage} /></ProductSlot>
            {/* 少し深い和紙 */}
            <ProductSlot name="legacy-menu"><Story store={store} /></ProductSlot>
            {/* 淡い紙の余白（旧・黒帯を廃止） */}
            <ProductSlot name="legacy-menu"><UseCases useCases={useCases} /></ProductSlot>
            {/* 唯一の深い墨 — 技の章 */}
            <ProductSlot name="legacy-menu"><Commitment commitments={commitments} /></ProductSlot>
            {/* 白い紙 — 料理主役 */}
            <ProductSlot name="chef"/><ProductSlot name="recommended"><Recommendations recommendations={recommendations} /></ProductSlot>
            {/* 和紙 — 献立表 */}
            <ProductSlot name="menu"><Courses courses={courses} /></ProductSlot>
            {/* 白 */}
            <ProductSlot name="space"><Gallery interiorSpaceImages={interiorSpaceImages} /></ProductSlot>
            <ProductSlot name="gallery">{showPhotoShowcase ? <PhotoShowcase photoShowcaseImages={photoShowcaseImages} /> : null}</ProductSlot>
            {/* 浅い霧の紙 */}
            <ProductSlot name="news"><Topics topics={topics} /></ProductSlot>
            {/* 和紙 */}
            <ProductSlot name="legacy-menu"><StoreInfo store={store} /></ProductSlot>
            {/* 締めの墨 */}
            <ProductSlot name="access"><Map store={store} /></ProductSlot>
          </main>
          <ProductSlot name="footer"><Footer store={store} /></ProductSlot>
        </div>
      </div>
      <ProductSlot name="contacts"><FixedReserveButton store={store} /></ProductSlot>
      <ProductSlot name="legacy-menu"><MobileReserveBar store={store} /></ProductSlot>
    </div>
  );
}
