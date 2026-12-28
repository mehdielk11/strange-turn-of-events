import { testRoutes } from './helpers';
import { VercelServer } from './vercelServer';

// Two friends may well talk to two copies of the server.
await testRoutes(new VercelServer(2));
