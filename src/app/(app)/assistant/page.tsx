import { requireTenant, localeOf } from "@/lib/context";
import { redirect } from "next/navigation";
import { aiConfigured } from "@/lib/ai/client";
import { Chat } from "./chat";

export const metadata = { title: "AI Assistant" };

export default async function AssistantPage({ searchParams }: PageProps<"/assistant">) {
  const ctx = await requireTenant();
  if (ctx.tenant.is_demo) redirect("/dashboard"); // AI is off in demo businesses
  const sp = await searchParams;
  const cid = typeof sp.c === "string" ? sp.c : null;
  const [{ data: convs }, msgs] = await Promise.all([
    ctx.supabase.from("ai_conversations").select("id, title, updated_at").eq("tenant_id", ctx.tenant.id).eq("user_id", ctx.user.id).order("updated_at", { ascending: false }).limit(30),
    cid ? ctx.supabase.from("ai_messages").select("id, role, content, proposal, proposal_status, created_at").eq("conversation_id", cid).eq("tenant_id", ctx.tenant.id).order("created_at").then((r) => r.data ?? [])
      : Promise.resolve([]),
  ]);
  return <Chat key={cid ?? "new"} conversations={convs ?? []} conversationId={cid} initial={msgs as never} loc={localeOf(ctx.tenant)} aiReady={aiConfigured()}
    tax={{ components: ctx.tenant.tax_components, inclusive: ctx.tenant.prices_include_tax }} />;
}
