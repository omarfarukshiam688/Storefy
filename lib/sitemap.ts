export const SITEMAP_SHARD_SIZE = 50000;

export function getShardIds(storeCount: number, productCount: number, shardSize: number = SITEMAP_SHARD_SIZE): number[] {
  const storeShards = Math.max(1, Math.ceil(storeCount / shardSize));
  const productShards = storeCount === 0 && productCount === 0
    ? 0
    : Math.max(productCount === 0 ? 0 : 1, Math.ceil(productCount / shardSize));
  const ids: number[] = [];
  for (let i = 0; i < storeShards; i++) ids.push(i);
  for (let i = 0; i < productShards; i++) ids.push(storeShards + i);
  if (ids.length === 0) ids.push(0);
  return ids;
}
