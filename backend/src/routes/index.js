import { Router } from 'express';
import authRoutes from './auth.js';
import catalogRoutes from './catalog.js';
import orderRoutes from './orders.js';
import technicianRoutes from './technicians.js';
import adminRoutes from './admin.js';

const router = Router();
router.use('/auth', authRoutes);
router.use('/categories', catalogRoutes);
router.use('/technicians', technicianRoutes);
router.use('/technician', technicianRoutes);
router.use('/orders', orderRoutes);
router.use('/admin', adminRoutes);
router.get('/health', (_req, res) => res.json({ status: 'ok' }));

export default router;