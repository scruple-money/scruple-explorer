import { base } from '$app/paths';
import { redirect } from '@sveltejs/kit';
import { search, toExplorerError } from '$lib/server/explorer.js';

export async function load({ url }) {
  const query = (url.searchParams.get('q') ?? '').trim();
  if (!query) throw redirect(303, base || '/');

  let result;
  try {
    result = await search(query);
  } catch (error) {
    const mapped = toExplorerError(error);
    return { query, message: null, error: mapped.message, code: mapped.code };
  }

  if (result.type && result.href) throw redirect(303, `${base}${result.href}`);
  return { query, message: result.message, error: null, code: null };
}
