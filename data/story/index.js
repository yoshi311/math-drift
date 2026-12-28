// ストーリー（学年ごと）をまとめる
import * as g1 from './g1.js';
import * as g2 from './g2.js';
import * as g3 from './g3.js';

export const CHARS = { ...g1.CHARS, ...g2.CHARS, ...g3.CHARS };
export const SCENES = { ...g1.SCENES, ...g2.SCENES, ...g3.SCENES };
