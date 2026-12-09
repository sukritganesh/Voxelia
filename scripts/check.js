import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
for (const dir of ['src', 'scripts', 'tests']) {
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.js'))) {
    const { status } = spawnSync(process.execPath, ['--check', `${dir}/${file}`], {
      stdio: 'inherit',
    });
    if (status !== 0) process.exit(status || 1);
  }
}
console.log('JavaScript syntax checks passed.');
