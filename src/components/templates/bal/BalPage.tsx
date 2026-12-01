import {ProductSlot} from "@/components/public/HpProductPresentation";
import { Access } from "./Access";
import { Footer } from "./Footer";
import { Gallery } from "./Gallery";
import { HappyHour } from "./HappyHour";
import { Header } from "./Header";
import { Hero } from "./Hero";
import { MobileCta } from "./MobileCta";
import { News } from "./News";
import { OurTable } from "./OurTable";
import { Tapas } from "./Tapas";
import { TodaysBoard } from "./TodaysBoard";
import { Wine } from "./Wine";
import type { BalData } from "@/types/bal";
import "./bal.css";

type BalPageProps = {
  data: BalData;
};

export function BalPage({ data }: BalPageProps) {
  const { store } = data;

  return (
    <div className="bal-template">
      <ProductSlot name="header"><Header store={store} /></ProductSlot>
      <main>

        <ProductSlot name="hero"><Hero data={data} /></ProductSlot>
        <ProductSlot name="chef"/><ProductSlot name="recommended"><Tapas tapas={data.tapas} /></ProductSlot>
        <ProductSlot name="menu"><Wine wines={data.wines} /></ProductSlot>
        <ProductSlot name="legacy-menu"><TodaysBoard boardItems={data.boardItems} courses={data.courses} /></ProductSlot>
        <ProductSlot name="legacy-menu"><HappyHour happyHour={data.happyHour} /></ProductSlot>
        <ProductSlot name="concept"><OurTable
          table={data.table}
          storeName={store.name}
          concept={store.concept}
          conceptIsSample={data.conceptIsSample}
        /></ProductSlot>
        <ProductSlot name="space"/><ProductSlot name="gallery"><Gallery
          galleryImages={data.galleryImages}
          instagramUrl={store.instagramUrl}
          instagramHandle={store.instagramHandle}
        /></ProductSlot>
        <ProductSlot name="news"><News topics={data.topics} /></ProductSlot>
        <ProductSlot name="access"><Access store={store} /></ProductSlot>
      </main>
      <ProductSlot name="footer"><Footer store={store} /></ProductSlot>
      <ProductSlot name="contacts"><MobileCta store={store} /></ProductSlot>
    </div>
  );
}
