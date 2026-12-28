import { testRoutes } from './helpers';
import { VercelServer } from './vercelServer';

await testRoutes(new VercelServer(1));
