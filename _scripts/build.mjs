import { cp, mkdtemp, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'dist');
const staging = await mkdtemp(join(root, '.render-build-'));

try {
  for (const entry of ['index.html', 'html', 'css', 'js', 'assets', 'admin', 'p', 'public', 'docs/Organisational Profile.pdf']) {
    await cp(join(root, entry), join(staging, entry), { recursive: true });
  }
  await rm(output, { recursive: true, force: true });
  await rename(staging, output);
} finally {
  await rm(staging, { recursive: true, force: true });
}
