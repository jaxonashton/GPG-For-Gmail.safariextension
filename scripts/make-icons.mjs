// Resizes assets/icon.png (the same icon the project site uses) into extension/icons/.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

mkdirSync('extension/icons', { recursive: true });
for (const size of [48, 96, 128, 256, 512]) {
  execFileSync('sips', ['-z', String(size), String(size), 'assets/icon.png', '--out', `extension/icons/icon-${size}.png`], { stdio: 'ignore' });
}
console.log('Wrote extension/icons/icon-{48,96,128,256,512}.png');
