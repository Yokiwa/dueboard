import type { School } from './types';

/**
 * Purdue University: West Lafayette, Indianapolis and Northwest sign in through Purdue's identity provider, Fort Wayne
 * through its own. The class schedule comes from Purdue's Timetabling (UniTime), signed in with MyPurdue.
 */
export const PURDUE = {
  id: 'purdue',
  name: 'Purdue University',
  domain: 'purdue.edu',
  brightspace: 'https://purdue.brightspace.com',
  // Public entries published in Purdue's campus chooser; these are not user credentials.
  sso: {
    purdue: 'https://idp.purdue.edu/idp/shibboleth',
    pfw: 'https://casprod.pfw.edu/idp/shibboleth',
  },
  identityHosts: ['login.purdue.edu', 'idp.purdue.edu', 'sso.purdue.edu', 'casprod.pfw.edu'],
  timetableHost: 'timetable.mypurdue.purdue.edu',
} as const satisfies School;
