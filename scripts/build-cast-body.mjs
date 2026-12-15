import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';

import { resolveBlender } from './lib/blender.mjs';
import { flag, valueArg } from './lib/args.mjs';

const root = resolve(import.meta.dirname, '..');
const body = valueArg('body', 'king');
const outDir = resolve(root, valueArg('out', `captures/cast-build/${body}`));
const rigged = resolve(outDir, `${body}.rigged.glb`);
mkdirSync(outDir, { recursive: true });

const run = (command, args) => {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  if (result.status !== 0) {
    console.error(result.stdout ?? '');
    console.error(result.stderr ?? '');
    process.exit(result.status ?? 1);
  }
  return result.stdout ?? '';
};

const built = run(resolveBlender(), [
  '--background', '--python', resolve(root, 'tools/blender/cast_body.py'), '--',
  `--body=${body}`, `--out=${rigged}`, `--blend=${resolve(outDir, `${body}.blend`)}`,
]);
const line = built.split('\n').find((l) => l.startsWith('CAST_BODY '));
if (line === undefined) {
  console.error(built);
  process.exit(1);
}
const report = JSON.parse(line.slice('CAST_BODY '.length));
console.log(`${body}: ${report.vertices} vertices, ${report.triangles} triangles, ${report.bones} bones`);
console.log(`  body top ${report.bodyTop} m of a ${report.top} m silhouette`
  + ` (bodyTopFraction ${(report.bodyTop / report.top).toFixed(5)})`);

process.stdout.write(run(process.execPath, [
  resolve(root, 'scripts/author-cast-clips.mjs'), `--body=${body}`, `--glb=${rigged}`, `--out=${outDir}`,
  '--replace',
]).split('\n').filter((l) => !l.includes('npm run cast:preview') && !l.includes('--clips=')).join('\n'));

if (flag('preview')) {
  run(process.execPath, [
    resolve(root, 'scripts/preview-cast-mesh.mjs'), `--file=${resolve(outDir, `${body}.glb`)}`,
    `--tag=${body}`, '--clips=idle,walk,attackHeavy,guard', '--frames=4', `--out=${resolve(outDir, 'preview')}`,
  ]);
  console.log(`  preview frames in ${resolve(outDir, 'preview').replace(`${root}/`, '')}`);
}
