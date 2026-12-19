import type { Env } from './env';
import { handle } from './handler';

export default {
  fetch: (request: Request, env: Env) => handle(request, env),
};
