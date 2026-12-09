import { renameSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

const DIST = resolve(__dirname, 'dist');
const SINGLE_TMP = resolve(__dirname, 'dist-single');

/** After the single-file build: move dist-single/index.html to dist/force-majeure.html. */
function moveSingle(): Plugin {
  return {
    name: 'fm-move-single',
    apply: 'build',
    closeBundle() {
      renameSync(resolve(SINGLE_TMP, 'index.html'), resolve(DIST, 'force-majeure.html'));
      rmSync(SINGLE_TMP, { recursive: true, force: true });
    },
  };
}

// Two builds (TZ §2, task 1):
//  - default: static folder dist/ (index.html + assets) for hosting later;
//  - `--mode single`: one self-contained dist/force-majeure.html to send in a messenger.
export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  return {
    base: './',
    plugins: single ? [react(), viteSingleFile(), moveSingle()] : [react()],
    build: { target: 'es2022', outDir: single ? SINGLE_TMP : DIST, emptyOutDir: true },
  };
});
