import { getMempool, toExplorerError } from '$lib/server/explorer.js';

export async function load() {
  try {
    return { mempool: await getMempool(), error: null, code: null };
  } catch (error) {
    const mapped = toExplorerError(error);
    return { mempool: null, error: mapped.message, code: mapped.code };
  }
}
