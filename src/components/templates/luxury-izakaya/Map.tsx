import {StoreMapEmbed} from '@/components/public/StoreMapEmbed';
import { FadeIn } from "@/components/ui/FadeIn";
import type { StoreInfo } from "@/types/luxury-izakaya";

type MapProps = {
  store: StoreInfo;
};

export function Map({ store }: MapProps) {
  if(!store.mapEmbedUrl)return null;
  return (
    <section id="map" className="luxury-map-section">
      <FadeIn>
        <div className="mx-auto max-w-7xl px-6 sm:px-10 md:px-14 lg:px-20 xl:px-24">
          <div className="luxury-map-header">
            <p className="font-en text-[10px] italic tracking-[0.4em] text-gold/50">
              Access
            </p>
            <h2 className="mt-3 font-mincho text-2xl tracking-[0.22em] text-washi/90 sm:text-3xl">
              足音が近づく道筋
            </h2>
            <p className="mt-4 font-mincho text-sm tracking-[0.12em] text-washi/40">
              {store.access}
            </p>
          </div>

          <StoreMapEmbed url={store.mapEmbedUrl} title={`${store.name}の地図`}/>
        </div>
      </FadeIn>
    </section>
  );
}
