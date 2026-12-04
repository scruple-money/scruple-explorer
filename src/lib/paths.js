import { base } from '$app/paths';

/**
 * Prefix an app-absolute path with the SvelteKit base path configured at build
 * time. External URLs and fragments are returned unchanged.
 */
export function withBase(path) {
  if (!path) return base || '/';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path) || path.startsWith('#') || path.startsWith('//')) {
    return path;
  }
  if (path === '/') return base || '/';
  return `${base}${path}`;
}
