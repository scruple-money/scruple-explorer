import { getBlockDetail, toExplorerError } from '$lib/server/explorer.js';

export async function load({ params }) {
  try {
    return { detail: await getBlockDetail(params.id), error: null, code: null };
  } catch (error) {
    const mapped = toExplorerError(error);
    return { detail: null, error: mapped.message, code: mapped.code };
  }
}
