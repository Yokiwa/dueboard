import { PURDUE } from './purdue';

export type { School } from './types';

/**
 * The school this build of DueBoard is for. Purdue is the only one for now; every school-specific address in the code
 * comes from here. Build-time safe: wxt.config.ts and content script `matches` read it too.
 */
export const SCHOOL = PURDUE;

/** The school's Brightspace host, e.g. "purdue.brightspace.com". */
export const BRIGHTSPACE_HOST = new URL(SCHOOL.brightspace).hostname;
/** Match pattern for the school's Brightspace site. */
export const BRIGHTSPACE_ORIGIN = `${SCHOOL.brightspace}/*`;
