import { notFound } from "next/navigation";
import { apiGet, isApiInvalidParam, isApiNotFound, okBody } from "@/lib/entityStatus";
import BlockPage, { type PublicBlock } from "./BlockPage";

// 3.29 (6.8 QA #9): a real HTTP 404 when the entity is missing or private,
// when the block is missing, private or on a private entity (GET /blocks/{id}
// answers 404 "Block not found" to an anonymous caller, S-17), when the id
// isn't a uuid (422), or when the block belongs to a different entity than
// the slug in the address.
export default async function Page({ params }: { params: Promise<{ slug: string; blockId: string }> }) {
  const { slug, blockId } = await params;
  const [entity, block] = await Promise.all([
    apiGet(`/businesses/by-slug/${encodeURIComponent(slug)}/public`),
    apiGet(`/blocks/${encodeURIComponent(blockId)}`),
  ]);
  if (isApiNotFound(entity, "Entity not found")) notFound();
  if (isApiNotFound(block, "Block not found") || isApiInvalidParam(block, "block_id")) notFound();
  const profile = okBody<{ id: string }>(entity);
  const initialBlock = okBody<PublicBlock>(block);
  if (profile && initialBlock && initialBlock.business_id !== profile.id) notFound();
  return <BlockPage initialBlock={initialBlock} />;
}
