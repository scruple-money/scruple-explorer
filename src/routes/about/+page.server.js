import { getConfigSummary, getInfo, toExplorerError } from '$lib/server/explorer.js';

export async function load() {
  const config = getConfigSummary();
  try {
    return { config, info: await getInfo(), error: null };
  } catch (error) {
    return { config, info: null, error: toExplorerError(error).message };
  }
}
