import { Router } from 'express';
import { allowRoles, requireAuth } from '../auth.js';
import { pool, pointWkt } from '../db.js';
import { asyncRoute, HttpError } from '../errors.js';

const router = Router();
const coord = (value, min, max) => Number.isFinite(Number(value)) && Number(value) >= min && Number(value) <= max;
const pointExpression = "ST_GeomFromText(?, 4326, 'axis-order=long-lat')";
const decodeJson = (value, fallback) => value == null ? fallback : typeof value === 'string' ? JSON.parse(value) : value;
const profileIdFor = async (userId) => {
  const [rows] = await pool.execute('SELECT id FROM technician_profiles WHERE user_id = ?', [userId]);
  if (!rows.length) throw new HttpError(404, 'Profil teknisi tidak ditemukan.');
  return rows[0].id;
};

router.get('/', asyncRoute(async (req, res) => {
  const hasLocation = req.query.lat !== undefined || req.query.lng !== undefined;
  if (hasLocation && (!coord(req.query.lat, -90, 90) || !coord(req.query.lng, -180, 180))) {
    throw new HttpError(400, 'Koordinat pencarian tidak valid.');
  }
  const wkt = hasLocation ? pointWkt(req.query.lng, req.query.lat) : null;
  const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;
  if (categoryId !== null && (!Number.isInteger(categoryId) || categoryId < 1)) {
    throw new HttpError(400, 'Kategori tidak valid.');
  }

  const params = [];
  const distanceColumn = hasLocation
    ? `ST_Distance_Sphere(tp.lokasi, ${pointExpression}) AS distance_m`
    : 'NULL AS distance_m';
  if (hasLocation) params.push(wkt);
  let where = '';
  if (categoryId) {
    where += ' AND EXISTS (SELECT 1 FROM technician_services ts WHERE ts.technician_id = tp.id AND ts.category_id = ?)';
    params.push(categoryId);
  }
  if (hasLocation) {
    where += ` AND EXISTS (
      SELECT 1 FROM service_areas sa
      WHERE sa.technician_id = tp.id
        AND (
          ST_Intersects(sa.wilayah, ${pointExpression})
          OR ST_Distance_Sphere(tp.lokasi, ${pointExpression}) <= sa.radius_km * 1000
        )
    )`;
    params.push(wkt, wkt);
  }
  const rows = await pool.execute(
    `SELECT tp.id, u.nama, tp.alamat_service, tp.no_kontak,
      ST_Longitude(tp.lokasi) AS lng, ST_Latitude(tp.lokasi) AS lat,
      (SELECT ROUND(AVG(r.rating), 1) FROM reviews r WHERE r.technician_id = tp.id) AS rating,
      (SELECT COUNT(*) FROM reviews r WHERE r.technician_id = tp.id) AS review_count,
      (SELECT GROUP_CONCAT(sc.nama_kategori ORDER BY sc.nama_kategori SEPARATOR ', ')
         FROM technician_services ts JOIN service_categories sc ON sc.id = ts.category_id
        WHERE ts.technician_id = tp.id) AS categories,
      (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', sc.id, 'nama_kategori', sc.nama_kategori))
         FROM technician_services ts JOIN service_categories sc ON sc.id = ts.category_id
        WHERE ts.technician_id = tp.id) AS category_list,
      (SELECT JSON_ARRAYAGG(JSON_OBJECT(
          'id', sa.id, 'radius_km', sa.radius_km,
          'polygon', JSON_EXTRACT(ST_AsGeoJSON(sa.wilayah), '$')
        ))
         FROM service_areas sa WHERE sa.technician_id = tp.id) AS areas,
      ${distanceColumn}
     FROM technician_profiles tp JOIN users u ON u.id = tp.user_id
     WHERE u.role = 'teknisi' ${where}
     ORDER BY distance_m IS NULL, distance_m, u.nama`,
    params,
  );
  res.json(rows[0].map((row) => ({
    ...row,
    category_list: decodeJson(row.category_list, []),
    areas: decodeJson(row.areas, []),
  })));
}));

router.get('/me', requireAuth, allowRoles('teknisi'), asyncRoute(async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT tp.id, tp.alamat_service, tp.no_kontak,
      ST_Longitude(tp.lokasi) AS lng, ST_Latitude(tp.lokasi) AS lat
     FROM technician_profiles tp
     WHERE tp.user_id = ?`,
    [req.user.id],
  );
  if (!rows.length) throw new HttpError(404, 'Profil teknisi tidak ditemukan.');
  res.json(rows[0]);
}));

router.get('/me/areas', requireAuth, allowRoles('teknisi'), asyncRoute(async (req, res) => {
  const technicianId = await profileIdFor(req.user.id);
  const [rows] = await pool.execute(
    `SELECT id, nama_wilayah, radius_km, ST_AsGeoJSON(wilayah) AS polygon
       FROM service_areas WHERE technician_id = ? ORDER BY id`,
    [technicianId],
  );
  res.json(rows.map((area) => ({ ...area, polygon: decodeJson(area.polygon, null) })));
}));

router.get('/me/services', requireAuth, allowRoles('teknisi'), asyncRoute(async (req, res) => {
  const technicianId = await profileIdFor(req.user.id);
  const [rows] = await pool.execute(
    'SELECT category_id FROM technician_services WHERE technician_id = ? ORDER BY category_id',
    [technicianId],
  );
  res.json(rows.map((row) => row.category_id));
}));

router.post('/me/areas', requireAuth, allowRoles('teknisi'), asyncRoute(async (req, res) => {
  const { nama_wilayah, radius_km, coordinates } = req.body;
  const radius = Number(radius_km);
  if (!nama_wilayah?.trim() || !Number.isFinite(radius) || radius <= 0 || radius > 500) {
    throw new HttpError(400, 'Nama wilayah dan radius 0-500 km wajib diisi.');
  }
  if (!Array.isArray(coordinates) || coordinates.length < 3 || coordinates.length > 100) {
    throw new HttpError(400, 'Tandai setidaknya tiga titik batas wilayah pada peta.');
  }
  const points = coordinates.map((point) => {
    if (!Array.isArray(point) || !coord(point[0], -180, 180) || !coord(point[1], -90, 90)) {
      throw new HttpError(400, 'Titik polygon harus berupa koordinat [longitude, latitude] yang valid.');
    }
    return `${Number(point[0])} ${Number(point[1])}`;
  });
  if (points[0] !== points[points.length - 1]) points.push(points[0]);
  const wkt = `POLYGON((${points.join(', ')}))`;
  const technicianId = await profileIdFor(req.user.id);
  const [result] = await pool.execute(
    `INSERT INTO service_areas (technician_id, nama_wilayah, wilayah, radius_km)
     VALUES (?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'), ?)`,
    [technicianId, nama_wilayah.trim(), wkt, radius],
  );
  res.status(201).json({ id: result.insertId, nama_wilayah: nama_wilayah.trim(), radius_km: radius });
}));

router.delete('/me/areas/:id', requireAuth, allowRoles('teknisi'), asyncRoute(async (req, res) => {
  const technicianId = await profileIdFor(req.user.id);
  const [result] = await pool.execute(
    'DELETE FROM service_areas WHERE id = ? AND technician_id = ?',
    [req.params.id, technicianId],
  );
  if (!result.affectedRows) throw new HttpError(404, 'Area layanan tidak ditemukan.');
  res.status(204).end();
}));

router.patch('/me', requireAuth, allowRoles('teknisi'), asyncRoute(async (req, res) => {
  const { alamat_service, no_kontak, lat, lng } = req.body;
  if (!alamat_service?.trim() || !coord(lat, -90, 90) || !coord(lng, -180, 180)) {
    throw new HttpError(400, 'Alamat layanan dan koordinat yang valid wajib diisi.');
  }
  const technicianId = await profileIdFor(req.user.id);
  await pool.execute(
    `UPDATE technician_profiles
        SET alamat_service = ?, no_kontak = ?, lokasi = ${pointExpression}
      WHERE id = ?`,
    [alamat_service.trim(), no_kontak?.trim() || null, pointWkt(lng, lat), technicianId],
  );
  res.json({ message: 'Profil teknisi diperbarui.' });
}));

router.put('/me/services', requireAuth, allowRoles('teknisi'), asyncRoute(async (req, res) => {
  const { categoryIds } = req.body;
  if (!Array.isArray(categoryIds) || categoryIds.some((id) => !Number.isInteger(Number(id)))) {
    throw new HttpError(400, 'Pilih setidaknya satu kategori layanan yang valid.');
  }
  const ids = [...new Set(categoryIds.map(Number))];
  if (!ids.length) throw new HttpError(400, 'Pilih setidaknya satu kategori layanan.');
  const technicianId = await profileIdFor(req.user.id);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [categories] = await connection.query(
      `SELECT id FROM service_categories WHERE id IN (${ids.map(() => '?').join(',')})`,
      ids,
    );
    if (categories.length !== ids.length) throw new HttpError(400, 'Ada kategori layanan yang tidak ditemukan.');
    await connection.execute('DELETE FROM technician_services WHERE technician_id = ?', [technicianId]);
    for (const id of ids) {
      await connection.execute(
        'INSERT INTO technician_services (technician_id, category_id) VALUES (?, ?)',
        [technicianId, id],
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  res.json({ message: 'Kategori layanan diperbarui.' });
}));

// PUT /api/technician/account
router.put('/account', requireAuth, allowRoles('teknisi'), asyncRoute(async (req, res) => {
  const {
    nama,
    no_kontak,
    alamat_service,
    lat,
    lng,
    is_available,
    category_ids,
  } = req.body || {};

  const cleanName = typeof nama === 'string' ? nama.trim() : '';
  const cleanPhone = typeof no_kontak === 'string' ? no_kontak.trim() : '';
  const cleanAddress = typeof alamat_service === 'string' ? alamat_service.trim() : '';
  const hasLat = lat !== undefined && lat !== null && lat !== '';
  const hasLng = lng !== undefined && lng !== null && lng !== '';
  const validCoords = hasLat && hasLng && coord(lat, -90, 90) && coord(lng, -180, 180);
  const availableFlag = is_available === undefined ? 1 : is_available ? 1 : 0;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    if (cleanName || cleanPhone) {
      const userUpdates = [];
      const userParams = [];
      if (cleanName) {
        userUpdates.push('nama = ?');
        userParams.push(cleanName);
      }
      if (cleanPhone) {
        userUpdates.push('no_telepon = ?');
        userParams.push(cleanPhone);
      }
      userParams.push(req.user.id);
      await connection.execute(
        `UPDATE users SET ${userUpdates.join(', ')} WHERE id = ?`,
        userParams,
      );
    }

    const [existingProfile] = await connection.execute(
      'SELECT id FROM technician_profiles WHERE user_id = ? LIMIT 1',
      [req.user.id],
    );

    let technicianProfileId = existingProfile[0]?.id;

    if (technicianProfileId) {
      const updates = [
        'alamat_service = ?',
        'no_kontak = ?',
        'is_available = ?',
      ];
      const params = [cleanAddress || null, cleanPhone || null, availableFlag];

      if (validCoords) {
        updates.push(`lokasi = ${pointExpression}`);
        params.push(pointWkt(lng, lat));
      }

      params.push(technicianProfileId);
      await connection.execute(
        `UPDATE technician_profiles SET ${updates.join(', ')} WHERE id = ?`,
        params,
      );
    } else {
      const defaultLat = validCoords ? Number(lat) : -2.1316;
      const defaultLng = validCoords ? Number(lng) : 106.1169;
      const [inserted] = await connection.execute(
        `INSERT INTO technician_profiles
          (user_id, alamat_service, no_kontak, lokasi, is_available)
         VALUES (?, ?, ?, ${pointExpression}, ?)`,
        [
          req.user.id,
          cleanAddress || null,
          cleanPhone || null,
          pointWkt(defaultLng, defaultLat),
          availableFlag,
        ],
      );
      technicianProfileId = inserted.insertId;
    }

    if (Array.isArray(category_ids) && technicianProfileId) {
      const ids = [
        ...new Set(
          category_ids
            .map((id) => Number(id))
            .filter((id) => Number.isInteger(id) && id > 0),
        ),
      ];

      if (ids.length > 0) {
        const [validCats] = await connection.query(
          `SELECT id FROM service_categories WHERE id IN (${ids.map(() => '?').join(',')})`,
          ids,
        );
        if (validCats.length !== ids.length) {
          throw new HttpError(400, 'Ada kategori layanan yang tidak ditemukan.');
        }
      }

      await connection.execute(
        'DELETE FROM technician_services WHERE technician_id = ?',
        [technicianProfileId],
      );

      for (const catId of ids) {
        await connection.execute(
          'INSERT INTO technician_services (technician_id, category_id) VALUES (?, ?)',
          [technicianProfileId, catId],
        );
      }
    }

    await connection.commit();

    const [updatedRows] = await connection.execute(
      `SELECT tp.id, tp.user_id, u.nama, u.no_telepon, u.created_at AS user_created_at,
              tp.alamat_service, tp.no_kontak, tp.is_available, tp.tanggal_bergabung,
              ST_Longitude(tp.lokasi) AS lng, ST_Latitude(tp.lokasi) AS lat
         FROM technician_profiles tp
         JOIN users u ON u.id = tp.user_id
        WHERE tp.user_id = ?
        LIMIT 1`,
      [req.user.id],
    );

    res.json({
      message: 'Pengaturan akun teknisi berhasil diperbarui.',
      profile: updatedRows[0] || null,
      category_ids: Array.isArray(category_ids) ? category_ids : undefined,
    });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}));

// GET /api/technician/requests
router.get('/requests', requireAuth, allowRoles('teknisi'), asyncRoute(async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT id, technician_id, request_type, requested_changes, effective_date,
            reason, status, admin_note, created_at, updated_at
       FROM technician_admin_requests
      WHERE technician_id = ?
      ORDER BY created_at DESC, id DESC`,
    [req.user.id],
  );
  res.json({ requests: rows });
}));

// POST /api/technician/requests
router.post('/requests', requireAuth, allowRoles('teknisi'), asyncRoute(async (req, res) => {
  const { request_type, requested_changes, effective_date, reason } = req.body || {};
  const validType = request_type === 'pengunduran_diri' ? 'pengunduran_diri' : 'perubahan_data';
  const cleanReason = typeof reason === 'string' ? reason.trim() : '';

  if (!cleanReason) {
    throw new HttpError(400, 'Alasan pengajuan wajib diisi.');
  }

  const [result] = await pool.execute(
    `INSERT INTO technician_admin_requests
      (technician_id, request_type, requested_changes, effective_date, reason, status)
     VALUES (?, ?, ?, ?, ?, 'menunggu')`,
    [
      req.user.id,
      validType,
      typeof requested_changes === 'string' && requested_changes.trim()
        ? requested_changes.trim()
        : null,
      effective_date || null,
      cleanReason,
    ],
  );

  const [created] = await pool.execute(
    `SELECT id, technician_id, request_type, requested_changes, effective_date,
            reason, status, admin_note, created_at, updated_at
       FROM technician_admin_requests
      WHERE id = ?
      LIMIT 1`,
    [result.insertId],
  );

  res.status(201).json({
    message: 'Pengajuan berhasil dikirim ke admin.',
    request: created[0] || null,
  });
}));

router.get('/:id', asyncRoute(async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT tp.id, u.nama, tp.alamat_service, tp.no_kontak,
      ST_Longitude(tp.lokasi) AS lng, ST_Latitude(tp.lokasi) AS lat,
      (SELECT ROUND(AVG(r.rating), 1) FROM reviews r WHERE r.technician_id = tp.id) AS rating,
      (SELECT COUNT(*) FROM reviews r WHERE r.technician_id = tp.id) AS review_count
     FROM technician_profiles tp JOIN users u ON u.id = tp.user_id
     WHERE tp.id = ? AND u.role = 'teknisi'`,
    [req.params.id],
  );
  if (!rows.length) throw new HttpError(404, 'Teknisi tidak ditemukan.');
  const [categories] = await pool.execute(
    `SELECT sc.id, sc.nama_kategori FROM technician_services ts
      JOIN service_categories sc ON sc.id = ts.category_id
     WHERE ts.technician_id = ? ORDER BY sc.nama_kategori`,
    [req.params.id],
  );
  const [reviews] = await pool.execute(
    `SELECT r.rating, r.ulasan, r.created_at, u.nama AS nama_konsumen
       FROM reviews r JOIN users u ON u.id = r.customer_id
      WHERE r.technician_id = ? ORDER BY r.created_at DESC LIMIT 10`,
    [req.params.id],
  );
  res.json({ ...rows[0], categories, reviews });
}));

export default router;