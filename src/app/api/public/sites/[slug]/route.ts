import {domainHostAllowsSite} from '@/lib/stores/domain-connection-preview';
import {publicEditingMediaLinks} from '@/lib/media/public-editor-media';
import { NextResponse } from "next/server";
import { requireSupabaseAdmin } from "@/lib/api/supabase-route";
import { getDemoSiteRepository } from "@/lib/repositories";
import { resolvePublicStoreBySlug } from "@/lib/stores/demo-to-store";
import { readPublicSite } from "@/lib/stores/public-contract-gate";

export const dynamic = "force-dynamic";

function publicJson(body:unknown,init:ResponseInit={}){
 const headers=new Headers(init.headers);
 headers.set("Cache-Control","no-store, max-age=0");
 headers.set("X-Robots-Tag","noindex, nofollow");
 return NextResponse.json(body,{...init,headers});
}

type RouteContext = { params: Promise<{ slug: string }> };

export async function GET(request: Request, context: RouteContext) {
  const blocked = requireSupabaseAdmin();
  if (blocked) {blocked.headers.set("Cache-Control","no-store");return blocked;}

  const { slug } = await context.params;
  try {
    const started=performance.now();
    const site = await getDemoSiteRepository().findBySlug(slug,{preferPublishedVersion:true});
    const siteReadAt=performance.now();
    if (!site||!await domainHostAllowsSite(new URL(request.url).hostname,site)) {
      return publicJson({
        resolution: { status: "not_found" as const },
        visible: false,
      });
    }

    const published = await readPublicSite(site);
    const publicationReadAt=performance.now();
    const visible = Boolean(published);
    const resolution = published ? publicEditingMediaLinks(resolvePublicStoreBySlug(slug, [published]),published.id,published.storeSlug) : {status:"unpublished" as const};
    const timings = published ? {headers:{"Server-Timing":[
      "site;dur="+(siteReadAt-started).toFixed(1),
      "publication;dur="+(publicationReadAt-siteReadAt).toFixed(1),
      "view;dur="+(performance.now()-publicationReadAt).toFixed(1),
    ].join(", ")}} : undefined;
    return publicJson({resolution,visible},timings);
  } catch {
    console.error("[GET /api/public/sites/[slug]]");
    return publicJson({ error: "Failed to resolve public site" }, { status: 500 });
  }
}
