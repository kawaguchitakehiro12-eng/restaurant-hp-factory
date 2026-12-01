import {ProductSlot} from "@/components/public/HpProductPresentation";
import { Access } from "./Access";
import { BanquetCourses } from "./BanquetCourses";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { Hero } from "./Hero";
import { MenuBoard } from "./MenuBoard";
import { MobileCta } from "./MobileCta";
import { News } from "./News";
import { PhotoGallery } from "./PhotoGallery";
import { Space } from "./Space";
import { SpecialtyDishes } from "./SpecialtyDishes";
import { TodaysSpecials } from "./TodaysSpecials";
import type { IzakayaCasualData } from "@/types/izakaya-casual";
import "./izakaya-casual.css";

type IzakayaCasualPageProps = {
  data: IzakayaCasualData;
};

export function IzakayaCasualPage({ data }: IzakayaCasualPageProps) {
  const {
    store,
    heroImage,
    specialtyDishes,
    todaysSpecials,
    menuItems,
    courses,
    space,
    galleryImages,
    topics,
  } = data;

  return (
    <div className="izakaya-casual-template">
      <ProductSlot name="header"><Header store={store} hasCourses={courses.length>0} /></ProductSlot>
      <ProductSlot name="hero"><Hero
        data={{
          store,
          heroImage,
          heroImageIsSample: data.heroImageIsSample,
          heroImageFit: data.heroImageFit,
          heroObjectPosition: data.heroObjectPosition,
          specialtyDishes,
          menuItems,
        }}
      /></ProductSlot>
      <main>

        <ProductSlot name="concept">{store.concept&&<section className="izk-section registered-concept"><h2>お店について</h2><p>{store.concept}</p></section>}</ProductSlot>
        <ProductSlot name="chef"/><ProductSlot name="recommended"><SpecialtyDishes specialtyDishes={specialtyDishes} /></ProductSlot>
        <ProductSlot name="legacy-menu"><TodaysSpecials todaysSpecials={todaysSpecials} /></ProductSlot>
        <ProductSlot name="menu"><MenuBoard menuItems={menuItems} /></ProductSlot>
        <ProductSlot name="legacy-menu"><BanquetCourses
          courses={courses}
          reservationUrl={store.reservationUrl}
        /></ProductSlot>
        <ProductSlot name="space"><Space space={space} galleryImages={galleryImages} /></ProductSlot>
        <ProductSlot name="gallery"><PhotoGallery galleryImages={galleryImages} /></ProductSlot>
        <ProductSlot name="news"><News topics={topics} /></ProductSlot>
        <ProductSlot name="access"><Access store={store} /></ProductSlot>
        <ProductSlot name="footer"><Footer store={store} hasCourses={courses.length>0} /></ProductSlot>
      </main>
      <ProductSlot name="contacts"><MobileCta store={store} /></ProductSlot>
    </div>
  );
}
