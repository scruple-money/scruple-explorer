import { getBlocksPage, toExplorerError } from '$lib/server/explorer.js';

export async function load({ url }) {
  const before = url.searchParams.get('before');
  const after = url.searchParams.get('after');
  const count = url.searchParams.get('count') ?? 20;
  try {
    const result = await getBlocksPage({ before, after, count });
    return {
      ...result,
      count: 20,
      autoRefresh: !before && !after,
      error: null,
      code: null
    };
  } catch (error) {
    const mapped = toExplorerError(error);
    return {
      blocks: [],
      tip: null,
      start: 0,
      end: 0,
      olderBefore: null,
      newerAfter: null,
      count: 20,
      autoRefresh: false,
      error: mapped.message,
      code: mapped.code
    };
  }
}
