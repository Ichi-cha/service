const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';

export async function api(path, { token, ...options } = {}) {
  const headers = { 'Content-Type': 'application/json', ...options.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${API_URL}${path}`, { ...options, headers });
  if (response.status === 204) return null;
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Permintaan gagal. Silakan coba kembali.');
  return body;
}

export function getCoordinates() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Browser tidak mendukung akses lokasi.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      () => reject(new Error('Lokasi tidak dapat diakses. Periksa izin lokasi browser.')),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  });
}
