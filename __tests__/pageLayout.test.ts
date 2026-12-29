import { pageListMetrics, pageRows } from '../src/lib/pageLayout';

test.each([1, 220, 288, 328, 400, 704, 1024, 1328])('page layouts fit %i points', width => {
  const grid = pageListMetrics(width, 8, 'grid');
  const compact = pageListMetrics(width, 8, 'compact');
  expect(compact.columns).toBeGreaterThanOrEqual(grid.columns);
  expect(pageListMetrics(width, 8, 'list')).toEqual({ columns: 1, itemWidth: width });
  for (const { columns, itemWidth } of [grid, compact]) {
    expect(columns).toBeGreaterThan(0);
    expect(itemWidth).toBeGreaterThan(0);
    expect(columns * itemWidth + (columns - 1) * 8).toBeLessThanOrEqual(width);
  }
});

test('phones and tablets have distinct grid densities', () => {
  expect(pageListMetrics(288, 8, 'grid').columns).toBe(2);
  expect(pageListMetrics(360, 8, 'grid').columns).toBe(3);
  expect(pageListMetrics(1024, 8, 'grid').columns).toBe(6);
  expect(pageListMetrics(1024, 8, 'compact').columns).toBe(10);
});

test('note filter preserves reader positions across excluded and reordered pages', () => {
  const pages = [4, 8, 1].map(index => ({
    index, excluded: index === 8, files: {}, filenames: {}, annotated: false, warnings: [],
  }));
  const rows = pageRows(pages, new Set([8, 1])).filter(row => row.annotated);
  expect(rows).toEqual([{ page: pages[2], position: 2, annotated: true }]);
});
