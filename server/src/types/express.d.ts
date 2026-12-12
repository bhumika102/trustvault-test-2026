import type { SessionContext } from '../services/sessionService.js';

declare global {
  namespace Express {
    interface Request {
      auth?: SessionContext;
    }
  }
}

export {};
