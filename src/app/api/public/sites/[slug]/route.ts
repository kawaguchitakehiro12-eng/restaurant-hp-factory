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

export async function GET(_request: Request, context: RouteContext) {
  const blocked = requireSupabaseAdmin();
  if (blocked) {blocked.headers.set("Cache-Control","no-store");return blocked;}

  const { slug } = await context.params;
  try {
    const started=performance.now();
    const site = await getDemoSiteRepository().findBySlug(slug);
    const siteMs=performance.now()-started;
    if (!site) {
      return publicJson({
        resolution: { status: "not_found" as const },
        visible: false,
      });
    }

    const published = await readPublicSite(site);
    const visibilityMs=performance.now()-started-siteMs;
    const visible = Boolean(published);
    const resolution = published ? resolvePublicStoreBySlug(slug, [published]) : {status:"unpublished" as const};
    return publicJson({
      resolution,
      visible,
    });
  } catch {
    console.error("[GET /api/public/sites/[slug]]");
    return publicJson({ error: "Failed to resolve public site" }, { status: 500 });
  }
}
