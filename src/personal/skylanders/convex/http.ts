import { httpRouter } from 'convex/server';

import { auth } from './auth';

/** Only the public keys of Convex Auth, which the deployment checks its own tokens with. */
const http = httpRouter();

auth.addHttpRoutes(http);

export default http;
