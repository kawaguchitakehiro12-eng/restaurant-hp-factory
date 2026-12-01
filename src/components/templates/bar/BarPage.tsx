import {ProductSlot} from "@/components/public/HpProductPresentation";
import { Access } from "./Access";
import { Concept } from "./Concept";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { Hero } from "./Hero";
import { MobileCta } from "./MobileCta";
import { News } from "./News";
import { PhotoGallery } from "./PhotoGallery";
import { SignatureDrinks } from "./SignatureDrinks";
import { FoodSnacks } from "./FoodSnacks";
import { Space } from "./Space";
import type { BarData } from "@/types/bar";
import "./bar.css";

type BarPageProps = {
  data: BarData;
};

export function BarPage({ data }: BarPageProps) {
  const {
    store,
    heroImage,
    conceptImage,
    space,
    signatureDrinks,
    foodSnacks,
    galleryImages,
    topics,
  } = data;

  return (
    <div className="bar-template">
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

        <ProductSlot name="concept"><Concept
          store={store}
          conceptImage={conceptImage}
          conceptImageIsSample={data.conceptImageIsSample}
          conceptIsSample={data.conceptIsSample}
        /></ProductSlot>
        <ProductSlot name="chef"/><ProductSlot name="recommended"><SignatureDrinks signatureDrinks={signatureDrinks} /></ProductSlot>
        <ProductSlot name="menu"><FoodSnacks foodSnacks={foodSnacks} /></ProductSlot>
        <ProductSlot name="space"><Space space={space} detailImages={galleryImages} /></ProductSlot>
        <ProductSlot name="gallery"><PhotoGallery galleryImages={galleryImages} /></ProductSlot>
        <ProductSlot name="news"><News topics={topics} /></ProductSlot>
        <ProductSlot name="access"><Access store={store} /></ProductSlot>
        <ProductSlot name="footer"><Footer store={store} /></ProductSlot>
      </main>
      <ProductSlot name="contacts"><MobileCta store={store} /></ProductSlot>
    </div>
  );
}
