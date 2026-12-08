import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool, pointWkt } from '../db.js';
import { requireAuth } from '../auth.js';
import { asyncRoute, HttpError } from '../errors.js';

const router = Router();
const validCoordinate = (value, min, max) => Number.isFinite(Number(value)) && Number(value) >= min && Number(value) <= max;

router.post('/register', asyncRoute(async (req, res) => {
  const { nama, email, password, no_telepon, role = 'konsumen', alamat, lat, lng } = req.body;
  if (!nama?.trim() || !email?.trim() || !password || !no_telepon?.trim()) {
    throw new HttpError(400, 'Nama, email, kata sandi, dan nomor telepon wajib diisi.');
  }
  if (password.length < 8) throw new HttpError(400, 'Kata sandi harus memiliki minimal 8 karakter.');
  if (!['konsumen', 'teknisi'].includes(role)) throw new HttpError(400, 'Role pendaftaran tidak valid.');
  if (role === 'teknisi' && (!alamat?.trim() || !validCoordinate(lat, -90, 90) || !validCoordinate(lng, -180, 180))) {
    throw new HttpError(400, 'Teknisi perlu mengisi alamat layanan dan titik koordinat yang valid.');
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [existing] = await connection.execute('SELECT id FROM users WHERE email = ?', [email.trim().toLowerCase()]);
    if (existing.length) throw new HttpError(409, 'Email sudah terdaftar.');
    const hash = await bcrypt.hash(password, 12);
    const [userResult] = await connection.execute(
      'INSERT INTO users (nama, no_telepon, email, password, role) VALUES (?, ?, ?, ?, ?)',
      [nama.trim(), no_telepon.trim(), email.trim().toLowerCase(), hash, role],
    );

    if (role === 'teknisi') {
      await connection.execute(
        `INSERT INTO technician_profiles (user_id, alamat_service, no_kontak, lokasi)
         VALUES (?, ?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'))`,
        [userResult.insertId, alamat.trim(), no_telepon.trim(), pointWkt(lng, lat)],
      );
    } else if (alamat?.trim() && validCoordinate(lat, -90, 90) && validCoordinate(lng, -180, 180)) {
      await connection.execute(
        `INSERT INTO customer_locations (user_id, alamat, lokasi)
         VALUES (?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'))`,
        [userResult.insertId, alamat.trim(), pointWkt(lng, lat)],
      );
    }
    await connection.commit();
    const user = { id: userResult.insertId, nama: nama.trim(), email: email.trim().toLowerCase(), role };
    const token = jwt.sign(user, process.env.JWT_SECRET, { expiresIn: '12h' });
    res.status(201).json({ token, user });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}));

router.post('/login', asyncRoute(async (req, res) => {
  const email = req.body.email?.trim().toLowerCase();
  const { password } = req.body;
  if (!email || !password) throw new HttpError(400, 'Email dan kata sandi wajib diisi.');
  const [rows] = await pool.execute('SELECT id, nama, email, password, role FROM users WHERE email = ?', [email]);
  const userRow = rows[0];
  if (!userRow || !(await bcrypt.compare(password, userRow.password))) {
    throw new HttpError(401, 'Email atau kata sandi salah.');
  }
  const user = { id: userRow.id, nama: userRow.nama, email: userRow.email, role: userRow.role };
  const token = jwt.sign(user, process.env.JWT_SECRET, { expiresIn: '12h' });
  res.json({ token, user });
}));

router.get('/me', requireAuth, asyncRoute(async (req, res) => {
  const [rows] = await pool.execute(
    'SELECT id, nama, no_telepon, email, role FROM users WHERE id = ?',
    [req.user.id],
  );
  if (!rows.length) throw new HttpError(404, 'Akun tidak ditemukan.');
  res.json({ user: rows[0] });
}));

export default router;
