import { Router } from 'express';
import { query } from '../db.js';
import { asyncRoute } from '../errors.js';

const router = Router();
router.get('/', asyncRoute(async (_req, res) => {
  res.json(await query('SELECT id, nama_kategori, deskripsi FROM service_categories ORDER BY nama_kategori'));
}));

export default router;
