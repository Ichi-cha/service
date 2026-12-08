import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { allowRoles, requireAuth } from '../auth.js';
import { pool, pointWkt } from '../db.js';
import { asyncRoute, HttpError } from '../errors.js';

const router = Router();
const validCoordinate = (value, min, max) =>
  Number.isFinite(Number(value)) && Number(value) >= min && Number(value) <= max;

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

router.post('/technicians', asyncRoute(async (req, res) => {
  const {
    nama,
    email,
    password,
    no_telepon,
    alamat_service,
    lat,
    lng,
    categoryIds = [],
    radius_km = 10,
  } = req.body;

  if (!nama?.trim() || !email?.trim() || !password || !no_telepon?.trim() || !alamat_service?.trim()) {
    throw new HttpError(400, 'Nama, email, kata sandi, nomor telepon, dan alamat service wajib diisi.');
  }
  if (password.length < 8) {
    throw new HttpError(400, 'Kata sandi teknisi minimal 8 karakter.');
  }
  if (!validCoordinate(lat, -90, 90) || !validCoordinate(lng, -180, 180)) {
    throw new HttpError(400, 'Koordinat lokasi service teknisi tidak valid.');
  }

  const radius = Number(radius_km);
  if (!Number.isFinite(radius) || radius <= 0 || radius > 500) {
    throw new HttpError(400, 'Radius layanan harus antara 1 sampai 500 km.');
  }

  const cleanCategoryIds = [...new Set((Array.isArray(categoryIds) ? categoryIds : []).map(Number).filter((id) => Number.isInteger(id) && id > 0))];
  const numLat = Number(lat);
  const numLng = Number(lng);
  const delta = Math.max(0.01, radius * 0.009);
  const polygonWkt = `POLYGON((${numLng - delta} ${numLat - delta}, ${numLng + delta} ${numLat - delta}, ${numLng + delta} ${numLat + delta}, ${numLng - delta} ${numLat + delta}, ${numLng - delta} ${numLat - delta}))`;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [existing] = await connection.execute('SELECT id FROM users WHERE email = ?', [
      email.trim().toLowerCase(),
    ]);
    if (existing.length) throw new HttpError(409, 'Email teknisi sudah terdaftar.');

    const hash = await bcrypt.hash(password, 12);
    const [userResult] = await connection.execute(
      'INSERT INTO users (nama, no_telepon, email, password, role) VALUES (?, ?, ?, ?, ?)',
      [nama.trim(), no_telepon.trim(), email.trim().toLowerCase(), hash, 'teknisi'],
    );

    const [profileResult] = await connection.execute(
      `INSERT INTO technician_profiles (user_id, alamat_service, no_kontak, lokasi)
       VALUES (?, ?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'))`,
      [userResult.insertId, alamat_service.trim(), no_telepon.trim(), pointWkt(numLng, numLat)],
    );

    for (const catId of cleanCategoryIds) {
      await connection.execute(
        'INSERT INTO technician_services (technician_id, category_id) VALUES (?, ?)',
        [profileResult.insertId, catId],
      );
    }

    await connection.execute(
      `INSERT INTO service_areas (technician_id, nama_wilayah, wilayah, radius_km)
       VALUES (?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'), ?)`,
      [profileResult.insertId, `Area ${alamat_service.trim().slice(0, 60)}`, polygonWkt, radius],
    );

    await connection.commit();
    res.status(201).json({
      message: 'Akun teknisi berhasil ditambahkan.',
      user: {
        id: userResult.insertId,
        nama: nama.trim(),
        email: email.trim().toLowerCase(),
        role: 'teknisi',
      },
    });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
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

// --- PENGAJUAN TEKNISI (PERUBAHAN DATA / PENGUNDURAN DIRI) ---
router.get('/technician-requests', asyncRoute(async (req, res) => {
  const statusFilter = req.query.status?.trim();
  const params = [];
  let where = '';
  if (statusFilter && ['menunggu', 'disetujui', 'ditolak'].includes(statusFilter)) {
    where = ' WHERE tar.status = ?';
    params.push(statusFilter);
  }

  const [rows] = await pool.execute(
    `SELECT tar.id, tar.technician_id, tar.request_type, tar.requested_changes,
            tar.effective_date, tar.reason, tar.status, tar.admin_note,
            tar.created_at, tar.updated_at,
            u.nama AS nama_teknisi, u.email AS email_teknisi,
            COALESCE(tp.no_kontak, u.no_telepon) AS no_kontak,
            tp.alamat_service, tp.is_available
       FROM technician_admin_requests tar
       LEFT JOIN users u ON u.id = tar.technician_id
       LEFT JOIN technician_profiles tp ON tp.user_id = tar.technician_id
       ${where}
      ORDER BY CASE tar.status WHEN 'menunggu' THEN 0 ELSE 1 END, tar.created_at DESC, tar.id DESC`,
    params,
  );
  res.json({ requests: rows });
}));

router.patch('/technician-requests/:id', asyncRoute(async (req, res) => {
  const requestId = Number(req.params.id);
  if (!Number.isInteger(requestId) || requestId <= 0) {
    throw new HttpError(400, 'ID pengajuan tidak valid.');
  }

  const nextStatus = req.body?.status;
  if (!['disetujui', 'ditolak'].includes(nextStatus)) {
    throw new HttpError(400, 'Status pengajuan harus disetujui atau ditolak.');
  }

  const adminNote =
    typeof req.body?.admin_note === 'string' && req.body.admin_note.trim()
      ? req.body.admin_note.trim()
      : null;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute(
      `SELECT id, technician_id, request_type, status
         FROM technician_admin_requests
        WHERE id = ?
        LIMIT 1`,
      [requestId],
    );
    const current = rows[0];
    if (!current) {
      throw new HttpError(404, 'Pengajuan teknisi tidak ditemukan.');
    }

    await connection.execute(
      `UPDATE technician_admin_requests
          SET status = ?, admin_note = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?`,
      [nextStatus, adminNote, requestId],
    );

    if (nextStatus === 'disetujui' && current.request_type === 'pengunduran_diri') {
      await connection.execute(
        'UPDATE technician_profiles SET is_available = 0 WHERE user_id = ?',
        [current.technician_id],
      );
    }

    await connection.commit();

    const [updatedRows] = await connection.execute(
      `SELECT tar.id, tar.technician_id, tar.request_type, tar.requested_changes,
              tar.effective_date, tar.reason, tar.status, tar.admin_note,
              tar.created_at, tar.updated_at,
              u.nama AS nama_teknisi, u.email AS email_teknisi,
              COALESCE(tp.no_kontak, u.no_telepon) AS no_kontak,
              tp.alamat_service, tp.is_available
         FROM technician_admin_requests tar
         LEFT JOIN users u ON u.id = tar.technician_id
         LEFT JOIN technician_profiles tp ON tp.user_id = tar.technician_id
        WHERE tar.id = ?
        LIMIT 1`,
      [requestId],
    );

    res.json({
      message:
        nextStatus === 'disetujui'
          ? 'Pengajuan teknisi telah disetujui.'
          : 'Pengajuan teknisi telah ditolak.',
      request: updatedRows[0] || null,
    });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}));

export default router;