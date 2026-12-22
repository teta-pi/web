import { notFound } from "next/navigation";
import { apiGet, isApiNotFound, okBody } from "@/lib/entityStatus";
import EntityPage, { type PublicProfile } from "./EntityPage";

// 3.29 (6.8 QA #9): a missing or private entity is a real HTTP 404. The
// public by-slug read answers 404 "Entity not found" for both (published +
// public only). On success the profile is handed to the client page, which
// then skips its own fetch; on any other answer the page renders as before.
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const answer = await apiGet(`/businesses/by-slug/${encodeURIComponent(slug)}/public`);
  if (isApiNotFound(answer, "Entity not found")) notFound();
  return <EntityPage initialProfile={okBody<PublicProfile>(answer)} />;
}
