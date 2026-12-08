import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import cors from 'cors';
import express from 'express';
import { pool } from './db.js';
import { HttpError } from './errors.js';
import routes from './routes/index.js';

const uploadDir = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

const app = express();
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '1mb' }));
app.use('/uploads', express.static(uploadDir));
app.use('/api', routes);
app.use((err, _req, res, _next) => {
  const status = err instanceof HttpError ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({
    error: status === 500 ? 'Terjadi kesalahan pada server.' : err.message,
  });
});

const port = Number(process.env.PORT || 4000);
try {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET harus diatur dan memiliki minimal 32 karakter.');
  }
  await pool.query('SELECT 1');
  app.listen(port, () => console.log(`API berjalan di http://localhost:${port}`));
} catch (error) {
  console.error('Gagal terhubung ke MySQL. Periksa konfigurasi DB di backend/.env.', error);
  process.exitCode = 1;
}