import { getDashboard, toExplorerError } from '$lib/server/explorer.js';

export async function load() {
  try {
    return { dashboard: await getDashboard(), error: null, code: null };
  } catch (error) {
    const mapped = toExplorerError(error);
    return { dashboard: null, error: mapped.message, code: mapped.code };
  }
}
