import { json } from '@sveltejs/kit';
import { getDashboard, toExplorerError } from '$lib/server/explorer.js';

export async function GET() {
  try {
    return json(await getDashboard());
  } catch (error) {
    const mapped = toExplorerError(error);
    return json({ error: mapped.message, code: mapped.code }, { status: mapped.status });
  }
}
