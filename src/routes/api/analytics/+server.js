import { json } from '@sveltejs/kit';
import { getAnalytics } from '$lib/server/analytics.js';
import { toExplorerError } from '$lib/server/explorer.js';

export async function GET({ url }) {
  const range = url.searchParams.get('range') || 'all';
  const refresh = url.searchParams.get('refresh') === '1';
  try {
    const data = await getAnalytics({ range, refresh });
    return json(data, {
      headers: {
        'Cache-Control': 'no-store'
      }
    });
  } catch (error) {
    const err = toExplorerError(error);
    return json({ error: err.message, code: err.code }, { status: err.status });
  }
}
