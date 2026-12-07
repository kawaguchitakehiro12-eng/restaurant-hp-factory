import {ProductSlot} from "@/components/public/HpProductPresentation";
import { Concept } from "./Concept";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { Hero } from "./Hero";
import { DrinkMenu, FoodMenu } from "./MenuSections";
import { Map } from "./Map";
import { MobileCta } from "./MobileCta";
import { News } from "./News";
import { PhotoGallery } from "./PhotoGallery";
import { PopularMenu } from "./PopularMenu";
import { StoreInfo } from "./StoreInfo";
import type { CafeData } from "@/types/cafe";
import "./cafe.css";

type CafePageProps = {
  data: CafeData;
};

export function CafePage({ data }: CafePageProps) {
  const {
    store,
    heroImage,
    conceptImage,
    interior,
    popularMenu,
    foodMenu,
    drinkMenu,
    galleryImages,
    topics,
  } = data;

  return (
    <div className="cafe-template">
      <ProductSlot name="header"><Header store={store} /></ProductSlot>
      <ProductSlot name="hero"><Hero
        data={{
          store,
          heroImage,
          heroImageIsSample: data.heroImageIsSample,
          heroImageFit: data.heroImageFit,
          heroObjectPosition: data.heroObjectPosition,
        }}
      /></ProductSlot>
      <main>

        {/* milk — editorial story */}
        <ProductSlot name="concept"><Concept
          store={store}
          conceptImage={conceptImage}
          conceptImageIsSample={data.conceptImageIsSample}
          conceptIsSample={data.conceptIsSample}
        /></ProductSlot>
        {/* ivory — numbered favorites */}
        <ProductSlot name="chef"/><ProductSlot name="recommended"><PopularMenu popularMenu={popularMenu} /></ProductSlot>
        {/* mist — food ledger + aside photo */}
        <ProductSlot name="menu"><FoodMenu items={foodMenu} /></ProductSlot>
        {/* sand — drink board */}
        <ProductSlot name="legacy-menu"><DrinkMenu items={drinkMenu} /></ProductSlot>
        {/* ivory — asymmetric gallery */}
        <ProductSlot name="space" />
        <ProductSlot name="gallery"><PhotoGallery galleryImages={galleryImages} interior={interior} /></ProductSlot>
        {/* milk — journal */}
        <ProductSlot name="news"><News topics={topics} /></ProductSlot>
        {/* mist — visit info */}
        <ProductSlot name="legacy-menu"><StoreInfo store={store} /></ProductSlot>
        {/* sand — map bridge */}
        <ProductSlot name="access"><Map store={store} /></ProductSlot>
        <ProductSlot name="footer"><Footer store={store} /></ProductSlot>
      </main>
      <ProductSlot name="contacts"><MobileCta store={store} /></ProductSlot>
    </div>
  );
}
