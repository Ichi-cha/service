USE service_elektronik_app;

ALTER TABLE users
  MODIFY COLUMN role ENUM('teknisi', 'konsumen', 'admin') NOT NULL;
