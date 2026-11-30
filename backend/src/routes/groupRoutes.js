import { Router } from 'express';
import groupController, { createGroupSchema, joinGroupSchema } from '../controllers/groupController.js';
import { authenticateToken } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const router = Router();
const joinLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 20, message: 'Too many invite code attempts. Please try again later.' });

router.use(authenticateToken);

router.get('/', groupController.getUserGroups);
router.post('/', validate(createGroupSchema), groupController.createGroup);
router.post('/join', joinLimiter, validate(joinGroupSchema), groupController.joinGroup);
router.get('/:groupId', groupController.getGroupDetails);
router.delete('/:groupId/members/:userId', groupController.removeMember);

export default router;
