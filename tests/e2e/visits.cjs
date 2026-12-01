// Exercise the dashboard's complete sync scenarios against the local platform sites.
process.env.E2E_SYNC_ONLY = '1';
require('../../scripts/e2e-frames.cjs');
