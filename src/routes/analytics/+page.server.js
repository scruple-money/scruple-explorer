import { normalizeRange } from '$lib/analytics.js';
import { getAnalytics } from '$lib/server/analytics.js';
import { toExplorerError } from '$lib/server/explorer.js';

export async function load({ url }) {
  const range = normalizeRange(url.searchParams.get('range') || 'all');
  try {
    const analytics = await getAnalytics({ range });
    return {
      analytics,
      range,
      error: null,
      code: null
    };
  } catch (error) {
    const err = toExplorerError(error);
    return {
      analytics: null,
      range,
      error: err.message,
      code: err.code
    };
  }
}
