import { json } from '@sveltejs/kit';
import { getBlocksPage, toExplorerError } from '$lib/server/explorer.js';

export async function GET({ url }) {
  try {
    const result = await getBlocksPage({
      before: url.searchParams.get('before'),
      after: url.searchParams.get('after'),
      count: url.searchParams.get('count') ?? 20
    });
    return json(result);
  } catch (error) {
    const mapped = toExplorerError(error);
    return json({ error: mapped.message, code: mapped.code }, { status: mapped.status });
  }
}
