import { z } from 'zod';

// Configure Zod before any app schema is constructed under the browser CSP.
z.config({ jitless: true });

export { z };
