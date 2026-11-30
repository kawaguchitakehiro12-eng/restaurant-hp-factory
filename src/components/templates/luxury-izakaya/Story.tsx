import { FadeIn, StaggerContainer, StaggerItem } from "@/components/ui/FadeIn";
import { LuxurySection } from "./LuxurySection";
import { LuxurySectionHeading } from "./LuxurySectionHeading";
import type { StoreInfo } from "@/types/luxury-izakaya";

type StoryProps = {
  store: StoreInfo;
};

export function Story({ store }: StoryProps) {
  if(!store.story.some(p=>p.trim() && p!==store.concept))return null;
  return (
    <LuxurySection id="story" narrow className="luxury-section--washi">
      <LuxurySectionHeading
        label="Story"
        title="灯りのそばで紡ぐ物語"
        subtitle={`${store.name}のはじまり`}
        align="left"
      />

      <StaggerContainer className="luxury-story-list">
        {store.story.filter(p=>p!==store.concept).map((paragraph) => (
          <StaggerItem key={paragraph}>
            <p className="luxury-story-text">{paragraph}</p>
          </StaggerItem>
        ))}
      </StaggerContainer>

      <FadeIn delay={0.2} className="mt-16 flex justify-center sm:mt-24">
        <p
          className="font-mincho text-xl tracking-[0.45em] text-ink/15 sm:text-2xl"
          style={{ writingMode: "vertical-rl" }}
        >
          一期一会
        </p>
      </FadeIn>
    </LuxurySection>
  );
}
