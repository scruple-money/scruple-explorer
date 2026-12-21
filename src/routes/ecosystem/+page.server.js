import { getEcosystemData } from '$lib/server/ecosystem.js';

export async function load() {
  const ecosystem = await getEcosystemData();
  return {
    ecosystem
  };
}
