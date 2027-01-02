import { version } from '../../package.json';

/** Tells iNaturalist which app is calling. */
export const AGENT = { 'User-Agent': `Namely Wild/${version}` };
