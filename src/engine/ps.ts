// Single place that loads the vendored Showdown simulator. Its build ships no types.
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
export const PS: any = require('../../vendor/pokemon-showdown/dist/sim/index.js');
export const {State}: any = require('../../vendor/pokemon-showdown/dist/sim/state.js');

/** Change this when the regulation rotates. */
export const FORMAT = 'gen9championsvgc2026regmd';
