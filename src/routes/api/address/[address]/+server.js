import { json } from '@sveltejs/kit';
import { getAddressDetail, toExplorerError } from '$lib/server/explorer.js';

export async function GET({ params }) {
  try {
    return json(await getAddressDetail(params.address));
  } catch (error) {
    const mapped = toExplorerError(error);
    return json({ error: mapped.message, code: mapped.code }, { status: mapped.status });
  }
}
