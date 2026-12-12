import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { createUserLookupRateLimiter } from '../middleware/rateLimit.js';
import { findRegisteredUserByEmail } from '../services/shareService.js';

const lookupQuerySchema = z.object({
  email: z.string().trim().email('Valid email is required').max(254),
});

export function createUsersRouter(): Router {
  const router = Router();
  const lookupLimiter = createUserLookupRateLimiter();

  router.use(requireAuth);

  router.get('/lookup', lookupLimiter, async (req, res, next) => {
    try {
      const { email } = lookupQuerySchema.parse(req.query);
      const user = await findRegisteredUserByEmail(email);
      res.status(200).json({
        user: {
          name: user.name,
          email: user.email,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
