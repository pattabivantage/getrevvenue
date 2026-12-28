import { LinkButton } from "@/components/app/link-button";
export default function NotFound() {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-xl border bg-card p-8 text-center">
      <h2 className="font-semibold">Not found</h2>
      <p className="mt-1 text-sm text-muted-foreground">This record does not exist, or it belongs to a business you are not a member of.</p>
      <LinkButton href="/dashboard" className="mt-5">Back to dashboard</LinkButton>
    </div>
  );
}
