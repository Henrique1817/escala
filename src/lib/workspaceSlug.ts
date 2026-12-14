/** Slug padrão da empresa Interativa (workspace = empresa). */
export const DEFAULT_WORKSPACE_SLUG = 'default';

const STORAGE_SLUG_KEY = 'escala_workspace_slug';

/** Resolve slug: ?workspace= → localStorage → default. */
export function resolveWorkspaceSlug(
  search: string = typeof window !== 'undefined' ? window.location.search : ''
): string {
  try {
    const params = new URLSearchParams(search);
    const fromQuery = params.get('workspace')?.trim();
    if (fromQuery) {
      localStorage.setItem(STORAGE_SLUG_KEY, fromQuery);
      return fromQuery;
    }
  } catch {
    /* ignore */
  }
  try {
    const stored = localStorage.getItem(STORAGE_SLUG_KEY)?.trim();
    if (stored) return stored;
  } catch {
    /* ignore */
  }
  return DEFAULT_WORKSPACE_SLUG;
}

export function setWorkspaceSlug(slug: string): void {
  const clean = slug.trim() || DEFAULT_WORKSPACE_SLUG;
  try {
    localStorage.setItem(STORAGE_SLUG_KEY, clean);
  } catch {
    /* ignore */
  }
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  url.searchParams.set('workspace', clean);
  window.history.replaceState({}, '', url.toString());
}
