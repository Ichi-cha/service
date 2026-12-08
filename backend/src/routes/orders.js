import { Router } from 'express';
import { allowRoles, requireAuth } from '../auth.js';
import { pool, pointWkt } from '../db.js';
import { asyncRoute, HttpError } from '../errors.js';

const router = Router();
const coord = (value, min, max) => Number.isFinite(Number(value)) && Number(value) >= min && Number(value) <= max;
const orderSelect = `SELECT so.id, so.customer_id, so.technician_id, so.category_id, so.location_id,
  so.metode_service, so.deskripsi_kerusakan, so.status, so.tanggal_pemesanan,
  cu.nama AS nama_konsumen, tu.nama AS nama_teknisi, sc.nama_kategori,
  EXISTS (SELECT 1 FROM reviews r WHERE r.order_id = so.id) AS reviewed,
  cl.alamat, ST_Longitude(cl.lokasi) AS lng, ST_Latitude(cl.lokasi) AS lat
  FROM service_orders so
  JOIN users cu ON cu.id = so.customer_id
  JOIN technician_profiles tp ON tp.id = so.technician_id
  JOIN users tu ON tu.id = tp.user_id
  JOIN service_categories sc ON sc.id = so.category_id
  JOIN customer_locations cl ON cl.id = so.location_id`;

router.use(requireAuth);

router.get('/', asyncRoute(async (req, res) => {
  let where = '';
  const params = [];
  if (req.user.role === 'konsumen') {
    where = ' WHERE so.customer_id = ?';
    params.push(req.user.id);
  } else if (req.user.role === 'teknisi') {
    where = ' WHERE tp.user_id = ?';
    params.push(req.user.id);
  }
  const [rows] = await pool.execute(`${orderSelect}${where} ORDER BY so.tanggal_pemesanan DESC`, params);
  res.json(rows);
}));

router.post('/', allowRoles('konsumen'), asyncRoute(async (req, res) => {
  const { technician_id, category_id, metode_service, deskripsi_kerusakan, alamat, lat, lng } = req.body;
  const technicianId = Number(technician_id);
  const categoryId = Number(category_id);
  if (!Number.isInteger(technicianId) || !Number.isInteger(categoryId) ||
      !['panggilan', 'datang_ke_tempat_teknisi'].includes(metode_service) ||
      !alamat?.trim() || !coord(lat, -90, 90) || !coord(lng, -180, 180)) {
    throw new HttpError(400, 'Lengkapi teknisi, kategori, metode service, alamat, dan lokasi yang valid.');
  }
  const [coverage] = await pool.execute(
    `SELECT tp.id FROM technician_profiles tp
      JOIN technician_services ts ON ts.technician_id = tp.id AND ts.category_id = ?
      WHERE tp.id = ? AND EXISTS (
        SELECT 1 FROM service_areas sa
         WHERE sa.technician_id = tp.id
           AND (
             ST_Intersects(sa.wilayah, ST_GeomFromText(?, 4326, 'axis-order=long-lat'))
             OR ST_Distance_Sphere(tp.lokasi, ST_GeomFromText(?, 4326, 'axis-order=long-lat')) <= sa.radius_km * 1000
           )
      )`,
    [categoryId, technicianId, pointWkt(lng, lat), pointWkt(lng, lat)],
  );
  if (!coverage.length) {
    throw new HttpError(400, 'Teknisi tidak menyediakan kategori tersebut atau lokasi berada di luar area layanannya.');
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [location] = await connection.execute(
      `INSERT INTO customer_locations (user_id, alamat, lokasi)
       VALUES (?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'))`,
      [req.user.id, alamat.trim(), pointWkt(lng, lat)],
    );
    const [order] = await connection.execute(
      `INSERT INTO service_orders
         (customer_id, technician_id, category_id, location_id, metode_service, deskripsi_kerusakan)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [req.user.id, technicianId, categoryId, location.insertId, metode_service, deskripsi_kerusakan?.trim() || null],
    );
    await connection.commit();
    res.status(201).json({ id: order.insertId, status: 'menunggu', message: 'Pesanan berhasil dibuat.' });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}));

router.patch('/:id/status', asyncRoute(async (req, res) => {
  const { status } = req.body;
  if (!['diterima', 'diproses', 'selesai', 'dibatalkan'].includes(status)) {
    throw new HttpError(400, 'Status pesanan tidak valid.');
  }
  const [rows] = await pool.execute(
    `${orderSelect} WHERE so.id = ?`,
    [req.params.id],
  );
  const order = rows[0];
  if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan.');
  const transitions = {
    menunggu: ['diterima', 'dibatalkan'],
    diterima: ['diproses', 'dibatalkan'],
    diproses: ['selesai'],
    selesai: [],
    dibatalkan: [],
  };
  const isTechnician = req.user.role === 'teknisi' && order.technician_id === await getTechnicianId(req.user.id);
  const isCustomerCancel = req.user.role === 'konsumen' && order.customer_id === req.user.id && status === 'dibatalkan' && order.status === 'menunggu';
  const isAdmin = req.user.role === 'admin';
  if (!isAdmin && !isCustomerCancel && !isTechnician) throw new HttpError(403, 'Anda tidak dapat mengubah pesanan ini.');
  if (!isAdmin && !transitions[order.status]?.includes(status)) {
    throw new HttpError(409, `Perubahan status ${order.status} ke ${status} tidak diizinkan.`);
  }
  await pool.execute('UPDATE service_orders SET status = ? WHERE id = ?', [status, req.params.id]);
  res.json({ message: 'Status pesanan diperbarui.', status });
}));

router.post('/:id/reviews', allowRoles('konsumen'), asyncRoute(async (req, res) => {
  const rating = Number(req.body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new HttpError(400, 'Rating harus 1 sampai 5.');
  const [orders] = await pool.execute(
    `SELECT id, customer_id, technician_id, status FROM service_orders
      WHERE id = ? AND customer_id = ?`,
    [req.params.id, req.user.id],
  );
  const order = orders[0];
  if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan.');
  if (order.status !== 'selesai') throw new HttpError(409, 'Ulasan hanya dapat diberikan setelah service selesai.');
  const [existing] = await pool.execute('SELECT id FROM reviews WHERE order_id = ?', [order.id]);
  if (existing.length) throw new HttpError(409, 'Pesanan ini sudah memiliki ulasan.');
  await pool.execute(
    'INSERT INTO reviews (order_id, customer_id, technician_id, rating, ulasan) VALUES (?, ?, ?, ?, ?)',
    [order.id, req.user.id, order.technician_id, rating, req.body.ulasan?.trim() || null],
  );
  res.status(201).json({ message: 'Terima kasih atas ulasan Anda.' });
}));

async function getTechnicianId(userId) {
  const [rows] = await pool.execute('SELECT id FROM technician_profiles WHERE user_id = ?', [userId]);
  return rows[0]?.id;
}

export default router;
