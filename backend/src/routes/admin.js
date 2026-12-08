import { Router } from 'express';
import { allowRoles, requireAuth } from '../auth.js';
import { pool } from '../db.js';
import { asyncRoute, HttpError } from '../errors.js';

const router = Router();
router.use(requireAuth, allowRoles('admin'));

router.get('/summary', asyncRoute(async (_req, res) => {
  const [users, orders, categories, status] = await Promise.all([
    pool.execute('SELECT role, COUNT(*) AS total FROM users GROUP BY role'),
    pool.execute('SELECT COUNT(*) AS total FROM service_orders'),
    pool.execute('SELECT COUNT(*) AS total FROM service_categories'),
    pool.execute('SELECT status, COUNT(*) AS total FROM service_orders GROUP BY status'),
  ]);
  res.json({
    users: users[0].reduce((result, item) => ({ ...result, [item.role]: item.total }), {}),
    total_orders: orders[0][0].total,
    total_categories: categories[0][0].total,
    orders_by_status: status[0],
  });
}));

router.get('/users', asyncRoute(async (_req, res) => {
  const [rows] = await pool.execute(
    'SELECT id, nama, no_telepon, email, role, created_at FROM users ORDER BY created_at DESC',
  );
  res.json(rows);
}));

router.patch('/users/:id/role', asyncRoute(async (req, res) => {
  const role = req.body.role;
  if (!['konsumen', 'teknisi', 'admin'].includes(role)) throw new HttpError(400, 'Role tidak valid.');
  if (Number(req.params.id) === req.user.id && role !== 'admin') {
    throw new HttpError(409, 'Anda tidak dapat menghapus role Admin milik sendiri.');
  }
  if (role === 'teknisi') {
    const [profiles] = await pool.execute('SELECT id FROM technician_profiles WHERE user_id = ?', [req.params.id]);
    if (!profiles.length) throw new HttpError(409, 'Akun konsumen belum memiliki profil teknisi. Pengguna perlu mendaftar sebagai teknisi.');
  }
  const [result] = await pool.execute('UPDATE users SET role = ? WHERE id = ?', [role, req.params.id]);
  if (!result.affectedRows) throw new HttpError(404, 'Pengguna tidak ditemukan.');
  res.json({ message: 'Role pengguna diperbarui.' });
}));

router.get('/orders', asyncRoute(async (_req, res) => {
  const [rows] = await pool.execute(
    `SELECT so.id, so.status, so.metode_service, so.tanggal_pemesanan,
      cu.nama AS nama_konsumen, tu.nama AS nama_teknisi, sc.nama_kategori
       FROM service_orders so
       JOIN users cu ON cu.id = so.customer_id
       JOIN technician_profiles tp ON tp.id = so.technician_id
       JOIN users tu ON tu.id = tp.user_id
       JOIN service_categories sc ON sc.id = so.category_id
      ORDER BY so.tanggal_pemesanan DESC LIMIT 200`,
  );
  res.json(rows);
}));

router.post('/categories', asyncRoute(async (req, res) => {
  const name = req.body.nama_kategori?.trim();
  if (!name) throw new HttpError(400, 'Nama kategori wajib diisi.');
  try {
    const [result] = await pool.execute(
      'INSERT INTO service_categories (nama_kategori, deskripsi) VALUES (?, ?)',
      [name, req.body.deskripsi?.trim() || null],
    );
    res.status(201).json({ id: result.insertId, nama_kategori: name });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'Kategori dengan nama tersebut sudah ada.');
    throw error;
  }
}));

router.delete('/categories/:id', asyncRoute(async (req, res) => {
  try {
    const [result] = await pool.execute('DELETE FROM service_categories WHERE id = ?', [req.params.id]);
    if (!result.affectedRows) throw new HttpError(404, 'Kategori tidak ditemukan.');
    res.status(204).end();
  } catch (error) {
    if (error.code === 'ER_ROW_IS_REFERENCED_2') {
      throw new HttpError(409, 'Kategori sudah dipakai pada pesanan dan tidak dapat dihapus.');
    }
    throw error;
  }
}));

export default router;
