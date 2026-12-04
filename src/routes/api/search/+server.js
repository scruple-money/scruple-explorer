import { json } from '@sveltejs/kit';
import { search, toExplorerError } from '$lib/server/explorer.js';

export async function GET({ url }) {
  try {
    const result = await search(url.searchParams.get('q') ?? '');
    return json(result);
  } catch (error) {
    const mapped = toExplorerError(error);
    return json({ error: mapped.message, code: mapped.code }, { status: mapped.status });
  }
}
