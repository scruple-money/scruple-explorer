import { json } from '@sveltejs/kit';
import { getEcosystemData } from '$lib/server/ecosystem.js';

export async function GET({ url }) {
  const force = url.searchParams.get('refresh') === '1';
  const data = await getEcosystemData({ force });
  return json(data, {
    headers: {
      'Cache-Control': 'no-store'
    }
  });
}
