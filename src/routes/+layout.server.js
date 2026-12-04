import { getInfo, toExplorerError } from '$lib/server/explorer.js';

export async function load() {
  try {
    const info = await getInfo();
    return { info, offline: false, error: null };
  } catch (error) {
    return {
      info: null,
      offline: true,
      error: toExplorerError(error).message
    };
  }
}
