import { Router } from 'express';
import routeController from '../controllers/routeController.js';
import { authenticateToken } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const router = Router();
const routeLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'Too many route calculation requests. Please try again later.'
});

router.use(authenticateToken);
router.post('/calculate', routeLimiter, routeController.calculate);
router.get('/suggest', routeLimiter, routeController.suggest);
router.get('/destinations', routeLimiter, routeController.destinations);

export default router;
