import { cronJobs } from 'convex/server';

import { internal } from './_generated/api';

const crons = cronJobs();

crons.interval('clean up sign-ins', { hours: 24 }, internal.auth.cleanUp, { cursor: null });

export default crons;
