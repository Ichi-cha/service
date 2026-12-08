USE service_elektronik_app;

INSERT INTO service_categories (nama_kategori, deskripsi) VALUES
  ('AC', 'Perbaikan dan perawatan pendingin ruangan'),
  ('Kulkas', 'Perbaikan lemari es dan freezer'),
  ('Mesin cuci', 'Perbaikan mesin cuci dan pengering'),
  ('Televisi', 'Perbaikan televisi dan perangkat audio visual'),
  ('Peralatan dapur', 'Perbaikan microwave, oven, dan peralatan dapur elektronik')
ON DUPLICATE KEY UPDATE deskripsi = VALUES(deskripsi);
