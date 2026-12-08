import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import multer from 'multer';
import { allowRoles, requireAuth } from '../auth.js';
import { pool, pointWkt } from '../db.js';
import { asyncRoute, HttpError } from '../errors.js';

const router = Router();
const uploadDir = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const safeName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname || '')}`;
    cb(null, safeName);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
});

const reviewMediaUpload = upload.fields([
  { name: 'images', maxCount: 8 },
  { name: 'video', maxCount: 1 },
]);

const coord = (value, min, max) =>
  Number.isFinite(Number(value)) && Number(value) >= min && Number(value) <= max;

const orderSelect = `SELECT so.id, so.customer_id, so.technician_id, so.category_id, so.location_id,
  so.metode_service, so.deskripsi_kerusakan, so.status, so.tanggal_pemesanan,
  cu.nama AS nama_konsumen, cu.no_telepon AS no_telepon_konsumen,
  tu.nama AS nama_teknisi, sc.nama_kategori,
  COALESCE(op.amount, 0) AS tagihan_amount,
  COALESCE(op.status, 'belum_dibayar') AS payment_status,
  EXISTS (SELECT 1 FROM reviews r WHERE r.order_id = so.id) AS reviewed,
  cl.alamat,
  ST_Longitude(cl.lokasi) AS lng,
  ST_Latitude(cl.lokasi) AS lat,
  ST_Longitude(cl.lokasi) AS consumer_lng,
  ST_Latitude(cl.lokasi) AS consumer_lat
  FROM service_orders so
  JOIN users cu ON cu.id = so.customer_id
  JOIN technician_profiles tp ON tp.id = so.technician_id
  JOIN users tu ON tu.id = tp.user_id
  JOIN service_categories sc ON sc.id = so.category_id
  JOIN customer_locations cl ON cl.id = so.location_id
  LEFT JOIN order_payments op ON op.order_id = so.id`;

router.use(requireAuth);

async function getTechnicianId(userId) {
  const [rows] = await pool.execute(
    'SELECT id FROM technician_profiles WHERE user_id = ?',
    [userId],
  );
  return rows[0]?.id;
}

async function getAuthorizedOrder(orderId, user) {
  const id = Number(orderId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, 'ID pesanan tidak valid.');
  }
  const [rows] = await pool.execute(`${orderSelect} WHERE so.id = ?`, [id]);
  const order = rows[0];
  if (!order) {
    throw new HttpError(404, 'Pesanan tidak ditemukan.');
  }
  if (user.role === 'admin') return order;
  if (user.role === 'konsumen' && order.customer_id === user.id) return order;
  if (user.role === 'teknisi') {
    const techId = await getTechnicianId(user.id);
    if (techId && order.technician_id === techId) return order;
  }
  throw new HttpError(403, 'Anda tidak memiliki akses ke pesanan ini.');
}

router.get(
  '/',
  asyncRoute(async (req, res) => {
    let where = '';
    const params = [];
    if (req.user.role === 'konsumen') {
      where = ' WHERE so.customer_id = ?';
      params.push(req.user.id);
    } else if (req.user.role === 'teknisi') {
      where = ' WHERE tp.user_id = ?';
      params.push(req.user.id);
    }
    const [rows] = await pool.execute(
      `${orderSelect}${where} ORDER BY so.tanggal_pemesanan DESC`,
      params,
    );
    res.json(rows);
  }),
);

router.post(
  '/',
  allowRoles('konsumen'),
  asyncRoute(async (req, res) => {
    const {
      technician_id,
      category_id,
      metode_service,
      deskripsi_kerusakan,
      alamat,
      lat,
      lng,
    } = req.body;
    const technicianId = Number(technician_id);
    const categoryId = Number(category_id);
    if (
      !Number.isInteger(technicianId) ||
      !Number.isInteger(categoryId) ||
      !['panggilan', 'datang_ke_tempat_teknisi'].includes(metode_service) ||
      !alamat?.trim() ||
      !coord(lat, -90, 90) ||
      !coord(lng, -180, 180)
    ) {
      throw new HttpError(
        400,
        'Lengkapi teknisi, kategori, metode service, alamat, dan lokasi yang valid.',
      );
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
      throw new HttpError(
        400,
        'Teknisi tidak menyediakan kategori tersebut atau lokasi berada di luar area layanannya.',
      );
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
        [
          req.user.id,
          technicianId,
          categoryId,
          location.insertId,
          metode_service,
          deskripsi_kerusakan?.trim() || null,
        ],
      );
      await connection.execute(
        `INSERT IGNORE INTO order_payments (order_id, amount, method, status)
         VALUES (?, 0, 'tunai', 'belum_dibayar')`,
        [order.insertId],
      );
      await connection.commit();
      res
        .status(201)
        .json({ id: order.insertId, status: 'menunggu', message: 'Pesanan berhasil dibuat.' });
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }),
);

router.patch(
  '/:id/status',
  asyncRoute(async (req, res) => {
    const { status } = req.body;
    if (!['diterima', 'diproses', 'selesai', 'dibatalkan'].includes(status)) {
      throw new HttpError(400, 'Status pesanan tidak valid.');
    }
    const [rows] = await pool.execute(`${orderSelect} WHERE so.id = ?`, [req.params.id]);
    const order = rows[0];
    if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan.');
    const transitions = {
      menunggu: ['diterima', 'dibatalkan'],
      diterima: ['diproses', 'selesai', 'dibatalkan'],
      diproses: ['selesai'],
      selesai: [],
      dibatalkan: [],
    };
    const isTechnician =
      req.user.role === 'teknisi' && order.technician_id === (await getTechnicianId(req.user.id));
    const isCustomerCancel =
      req.user.role === 'konsumen' &&
      order.customer_id === req.user.id &&
      status === 'dibatalkan' &&
      order.status === 'menunggu';
    const isAdmin = req.user.role === 'admin';
    if (!isAdmin && !isCustomerCancel && !isTechnician) {
      throw new HttpError(403, 'Anda tidak dapat mengubah pesanan ini.');
    }
    if (!isAdmin && !transitions[order.status]?.includes(status)) {
      throw new HttpError(409, `Perubahan status ${order.status} ke ${status} tidak diizinkan.`);
    }
    await pool.execute('UPDATE service_orders SET status = ? WHERE id = ?', [status, req.params.id]);
    res.json({ message: 'Status pesanan diperbarui.', status });
  }),
);

// --- CHAT PESANAN ---
router.get(
  '/:id/messages',
  asyncRoute(async (req, res) => {
    const order = await getAuthorizedOrder(req.params.id, req.user);
    const [messages] = await pool.execute(
      `SELECT om.id, om.order_id, om.sender_id, om.sender_role, om.message, om.created_at,
              u.nama AS sender_name
         FROM order_messages om
         JOIN users u ON u.id = om.sender_id
        WHERE om.order_id = ?
        ORDER BY om.created_at ASC, om.id ASC`,
      [order.id],
    );
    res.json({ messages });
  }),
);

router.post(
  '/:id/messages',
  asyncRoute(async (req, res) => {
    const order = await getAuthorizedOrder(req.params.id, req.user);
    const text = String(req.body?.message || '').trim();
    if (!text) {
      throw new HttpError(400, 'Pesan tidak boleh kosong.');
    }
    const senderRole = req.user.role === 'teknisi' ? 'teknisi' : 'konsumen';
    const [result] = await pool.execute(
      `INSERT INTO order_messages (order_id, sender_id, sender_role, message)
       VALUES (?, ?, ?, ?)`,
      [order.id, req.user.id, senderRole, text],
    );
    const [rows] = await pool.execute(
      `SELECT om.id, om.order_id, om.sender_id, om.sender_role, om.message, om.created_at,
              u.nama AS sender_name
         FROM order_messages om
         JOIN users u ON u.id = om.sender_id
        WHERE om.id = ?`,
      [result.insertId],
    );
    res.status(201).json({ message: rows[0] });
  }),
);

// --- PEMBAYARAN PESANAN ---
router.get(
  '/:id/payment',
  asyncRoute(async (req, res) => {
    const order = await getAuthorizedOrder(req.params.id, req.user);
    await pool.execute(
      `INSERT IGNORE INTO order_payments (order_id, amount, method, status)
       VALUES (?, 0, 'tunai', 'belum_dibayar')`,
      [order.id],
    );
    const [rows] = await pool.execute(
      'SELECT * FROM order_payments WHERE order_id = ?',
      [order.id],
    );
    res.json({ payment: rows[0] });
  }),
);

router.post(
  '/:id/payment',
  upload.single('proof'),
  asyncRoute(async (req, res) => {
    const order = await getAuthorizedOrder(req.params.id, req.user);
    await pool.execute(
      `INSERT IGNORE INTO order_payments (order_id, amount, method, status)
       VALUES (?, 0, 'tunai', 'belum_dibayar')`,
      [order.id],
    );
    const [currentRows] = await pool.execute(
      'SELECT * FROM order_payments WHERE order_id = ?',
      [order.id],
    );
    const current = currentRows[0];

    const allowedMethods = ['tunai', 'transfer_bank', 'qris', 'ewallet'];
    const method = allowedMethods.includes(req.body?.method)
      ? req.body.method
      : current?.method || 'tunai';
    const proofUrl = req.file ? `/uploads/${req.file.filename}` : current?.proof_url || null;

    if (req.user.role === 'teknisi') {
      const amount =
        req.body?.amount !== undefined && req.body?.amount !== ''
          ? Number(req.body.amount)
          : Number(current?.amount || 0);
      if (!Number.isFinite(amount) || amount < 0) {
        throw new HttpError(400, 'Nominal pembayaran tidak valid.');
      }
      await pool.execute(
        `UPDATE order_payments
            SET amount = ?, method = ?
          WHERE order_id = ?`,
        [amount, method, order.id],
      );
    } else {
      const nextStatus = current?.status === 'lunas' ? 'lunas' : 'menunggu_konfirmasi';
      await pool.execute(
        `UPDATE order_payments
            SET method = ?, proof_url = ?, status = ?
          WHERE order_id = ?`,
        [method, proofUrl, nextStatus, order.id],
      );
    }

    const [updated] = await pool.execute(
      'SELECT * FROM order_payments WHERE order_id = ?',
      [order.id],
    );
    res.json({ payment: updated[0] });
  }),
);

router.patch(
  '/:id/payment/confirm',
  allowRoles('teknisi', 'admin'),
  asyncRoute(async (req, res) => {
    const order = await getAuthorizedOrder(req.params.id, req.user);
    await pool.execute(
      `UPDATE order_payments
          SET status = 'lunas', paid_at = COALESCE(paid_at, CURRENT_TIMESTAMP)
        WHERE order_id = ?`,
      [order.id],
    );
    const [updated] = await pool.execute(
      'SELECT * FROM order_payments WHERE order_id = ?',
      [order.id],
    );
    res.json({ payment: updated[0] });
  }),
);

// --- RATING & ULASAN ---
router.get(
  '/:id/reviews',
  asyncRoute(async (req, res) => {
    const order = await getAuthorizedOrder(req.params.id, req.user);
    const [reviews] = await pool.execute(
      `SELECT id, order_id, customer_id, technician_id, rating, ulasan, ulasan AS comment,
              image_urls, video_url, created_at
         FROM reviews
        WHERE order_id = ?
        ORDER BY id DESC`,
      [order.id],
    );
    res.json({ reviews });
  }),
);

router.post(
  '/:id/reviews',
  allowRoles('konsumen'),
  reviewMediaUpload,
  asyncRoute(async (req, res) => {
    const rating = Number(req.body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new HttpError(400, 'Rating harus 1 sampai 5.');
    }
    const [orders] = await pool.execute(
      `SELECT id, customer_id, technician_id, status FROM service_orders
        WHERE id = ? AND customer_id = ?`,
      [req.params.id, req.user.id],
    );
    const order = orders[0];
    if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan.');
    if (order.status === 'dibatalkan') {
      throw new HttpError(409, 'Pesanan yang dibatalkan tidak dapat diulas.');
    }

    const [payments] = await pool.execute(
      'SELECT amount, status FROM order_payments WHERE order_id = ? LIMIT 1',
      [order.id],
    );
    const payment = payments[0] || null;
    const hasBillOrPayment =
      Number(payment?.amount || 0) > 0 ||
      payment?.status === 'menunggu_konfirmasi' ||
      payment?.status === 'lunas';

    if (order.status !== 'selesai' && !hasBillOrPayment) {
      throw new HttpError(
        409,
        'Ulasan dapat diberikan setelah tagihan masuk atau service selesai.',
      );
    }

    const [existing] = await pool.execute('SELECT id FROM reviews WHERE order_id = ?', [order.id]);
    if (existing.length) throw new HttpError(409, 'Pesanan ini sudah memiliki ulasan.');

    const commentText =
      String(req.body?.comment ?? req.body?.ulasan ?? '').trim() || null;
    const imageFiles = req.files?.images || [];
    const videoFile = req.files?.video?.[0] || null;
    const imageUrls = imageFiles.map((f) => `/uploads/${f.filename}`);
    const videoUrl = videoFile ? `/uploads/${videoFile.filename}` : null;

    const [insertRes] = await pool.execute(
      `INSERT INTO reviews
         (order_id, customer_id, technician_id, rating, ulasan, image_urls, video_url)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        order.id,
        req.user.id,
        order.technician_id,
        rating,
        commentText,
        imageUrls.length ? JSON.stringify(imageUrls) : null,
        videoUrl,
      ],
    );

    res.status(201).json({
      id: insertRes.insertId,
      rating,
      comment: commentText,
      image_urls: imageUrls,
      video_url: videoUrl,
      message: 'Terima kasih atas ulasan Anda.',
    });
  }),
);

export default router;