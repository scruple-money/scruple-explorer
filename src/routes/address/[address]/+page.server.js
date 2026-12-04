import { getAddressDetail, toExplorerError } from '$lib/server/explorer.js';

export async function load({ params }) {
  try {
    return { address: await getAddressDetail(params.address), error: null, code: null };
  } catch (error) {
    const mapped = toExplorerError(error);
    return { address: null, error: mapped.message, code: mapped.code };
  }
}
