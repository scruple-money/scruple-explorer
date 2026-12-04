import { json } from '@sveltejs/kit';
import { getMempool, toExplorerError } from '$lib/server/explorer.js';

export async function GET() {
  try {
    return json(await getMempool());
  } catch (error) {
    const mapped = toExplorerError(error);
    return json({ error: mapped.message, code: mapped.code }, { status: mapped.status });
  }
}
