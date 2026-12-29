import { hapTasks } from '@ohos/hvigor-ohos-plugin';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

// ArkTS modules cannot import relative paths outside entry/. Stage only the
// platform-independent reader sources. No Metro, npm install or generated code in git.
const sources = [
  'lib/harmonyBook.ts', 'lib/library.ts', 'lib/projectFormat.ts', 'lib/panelNavigation.ts',
  'shared/types.ts', 'shared/format.ts', 'shared/migrations.ts', 'shared/panelOrder.ts',
  'types/project.ts', 'lib/compareImage.ts', 'shared/noteAnchors.ts',
];
for (const source of sources) {
  const target = resolve(__dirname, 'src/main/ets/generated', source);
  const text = readFileSync(resolve(__dirname, '../../src', source), 'utf8')
    .replace(/(from '\.\.?\/[^']+)\.ts'/g, "$1'");
  if (!existsSync(target) || readFileSync(target, 'utf8') !== text) {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text);
  }
}

export default { system: hapTasks, plugins: [] };
