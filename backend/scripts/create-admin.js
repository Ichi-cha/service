import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { pool } from '../src/db.js';

const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PHONE, ADMIN_PASSWORD } = process.env;
if (!ADMIN_NAME || !ADMIN_EMAIL || !ADMIN_PHONE || !ADMIN_PASSWORD) {
  console.error('Isi ADMIN_NAME, ADMIN_EMAIL, ADMIN_PHONE, dan ADMIN_PASSWORD di backend/.env.');
  process.exit(1);
}
if (ADMIN_PASSWORD.length < 12) {
  console.error('ADMIN_PASSWORD harus memiliki minimal 12 karakter.');
  process.exit(1);
}

try {
  const password = await bcrypt.hash(ADMIN_PASSWORD, 12);
  const [existing] = await pool.execute('SELECT id FROM users WHERE email = ?', [ADMIN_EMAIL.toLowerCase()]);
  if (existing.length) {
    throw new Error('Email sudah digunakan. Pilih email baru; skrip ini tidak mengubah akun yang ada.');
  }
  await pool.execute(
    `INSERT INTO users (nama, no_telepon, email, password, role)
     VALUES (?, ?, ?, ?, 'admin')`,
    [ADMIN_NAME, ADMIN_PHONE, ADMIN_EMAIL.toLowerCase(), password],
  );
  console.log(`Akun admin siap: ${ADMIN_EMAIL}`);
} catch (error) {
  console.error('Gagal membuat akun Admin. Pastikan migrasi role Admin sudah dijalankan.', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
