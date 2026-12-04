import { getSiteOrigin } from '$lib/server/config.js';
import { getInfo, toExplorerError } from '$lib/server/explorer.js';

export async function load() {
  const siteOrigin = getSiteOrigin();
  try {
    const info = await getInfo();
    return { info, offline: false, error: null, siteOrigin };
  } catch (error) {
    return {
      info: null,
      offline: true,
      error: toExplorerError(error).message,
      siteOrigin
    };
  }
}
