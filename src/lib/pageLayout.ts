import type { PageEntry } from '../types/project';

export type PageLayout = 'grid' | 'compact' | 'list';

export function pageListMetrics(availableWidth: number, gap: number, layout: PageLayout) {
  const width = Math.max(1, availableWidth);
  if (layout === 'list') return { columns: 1, itemWidth: width };
  const compact = layout === 'compact';
  const fitting = Math.floor((width + gap) / ((compact ? 72 : 108) + gap));
  const columns = Math.max(1, Math.min(compact ? 10 : 6, fitting));
  return { columns, itemWidth: Math.floor((width - gap * (columns - 1)) / columns) };
}

// The reader numbers visible pages. A filter must not renumber them or change their file indices.
export function pageRows(pages: PageEntry[], annotated: Set<number>) {
  return pages.filter(page => !page.excluded).map((page, index) => ({
    page, position: index + 1, annotated: annotated.has(page.index),
  }));
}
