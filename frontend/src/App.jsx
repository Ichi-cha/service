import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight, ArrowRight, BadgeCheck, Bell, Check, ChevronDown, CircleUserRound,
  ClipboardList, Clock3, LocateFixed, LogOut, MapPin, Menu, Plus, Search, Shield,
  SlidersHorizontal, Star, Trash2, Users, Wrench, X,
} from 'lucide-react';
import { api, getCoordinates } from './api.js';
import AuthPanel from './AuthPanel.jsx';
import { ServiceMap } from './Maps.jsx';

const initialUser = () => {
  try { return JSON.parse(localStorage.getItem('service-user') || 'null'); } catch { return null; }
};
const initialToken = () => localStorage.getItem('service-token');
const statusNames = {
  menunggu: 'Menunggu', diterima: 'Diterima', diproses: 'Diproses',
  selesai: 'Selesai', dibatalkan: 'Dibatalkan',
};
const formatDate = (value) => new Date(value).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

function Notice({ notice, onClose }) {
  if (!notice) return null;
  return (
    <div className={`notice ${notice.type}`} role="status">
      {notice.type === 'success' ? <Check size={17} /> : <X size={17} />}
      <span>{notice.message}</span>
      <button onClick={onClose} aria-label="Tutup notifikasi"><X size={15} /></button>
    </div>
  );
}

function Topbar({ user, onLogout }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const roleLabel = { konsumen: 'Konsumen', teknisi: 'Teknisi', admin: 'Administrator' }[user.role];
  return (
    <header className="topbar">
      <a className="brand" href="#"><span className="brand-icon"><Wrench size={19} /></span>servisia</a>
      <div className="topbar-right">
        <div className="role-pill"><span />{roleLabel}</div>
        <button className="icon-button notification-button" aria-label="Notifikasi"><Bell size={18} /><i /></button>
        <div className="profile-wrap">
          <button className="profile-button" onClick={() => setMenuOpen((open) => !open)}>
            <span className="avatar">{user.nama?.charAt(0)?.toUpperCase() || 'S'}</span>
            <span className="profile-name">{user.nama}</span><ChevronDown size={15} />
          </button>
          {menuOpen && <div className="profile-menu"><button onClick={onLogout}><LogOut size={15} /> Keluar</button></div>}
        </div>
      </div>
    </header>
  );
}

function PageHeading({ eyebrow, title, description, action }) {
  return (
    <div className="page-heading">
      <div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1>{description && <p className="muted">{description}</p>}</div>
      {action}
    </div>
  );
}

function StatusBadge({ status }) {
  return <span className={`status-badge status-${status}`}>{statusNames[status] || status}</span>;
}

function OrderCard({ order, role, onStatus, onReview }) {
  const actions = role === 'teknisi'
    ? ({ menunggu: [['diterima', 'Terima pesanan'], ['dibatalkan', 'Tolak']], diterima: [['diproses', 'Mulai pengerjaan'], ['dibatalkan', 'Batalkan']], diproses: [['selesai', 'Tandai selesai']] }[order.status] || [])
    : role === 'admin' ? [['dibatalkan', 'Batalkan']] : order.status === 'menunggu' ? [['dibatalkan', 'Batalkan pesanan']] : [];
  return (
    <article className="order-card">
      <div className="order-top">
        <div><p className="eyebrow">PESANAN #{String(order.id).padStart(4, '0')}</p><h3>{role === 'teknisi' ? order.nama_konsumen : order.nama_teknisi}</h3></div>
        <StatusBadge status={order.status} />
      </div>
      <div className="order-meta">
        <span><Wrench size={14} />{order.nama_kategori}</span>
        <span><MapPin size={14} />{order.alamat}</span>
        <span><Clock3 size={14} />{formatDate(order.tanggal_pemesanan)}</span>
      </div>
      {order.deskripsi_kerusakan && <p className="order-description">{order.deskripsi_kerusakan}</p>}
      <div className="order-actions">
        {actions.map(([status, label]) => <button key={status} className={status === 'dibatalkan' ? 'button-subtle button-danger' : 'button-primary button-small'} onClick={() => onStatus(order.id, status)}>{label}</button>)}
        {role === 'konsumen' && order.status === 'selesai' && !order.reviewed && <button className="button-subtle" onClick={() => onReview(order.id)}><Star size={15} /> Tulis ulasan</button>}
      </div>
    </article>
  );
}

function ConsumerDashboard({ token, categories, notice, setNotice }) {
  const [technicians, setTechnicians] = useState([]);
  const [orders, setOrders] = useState([]);
  const [categoryId, setCategoryId] = useState('');
  const [location, setLocation] = useState(null);
  const [selected, setSelected] = useState(null);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [booking, setBooking] = useState({ metode_service: 'panggilan', alamat: '', deskripsi_kerusakan: '', category_id: '' });

  const loadOrders = useCallback(async () => {
    try { setOrders(await api('/orders', { token })); } catch (error) { setNotice({ type: 'error', message: error.message }); }
  }, [token, setNotice]);
  useEffect(() => { loadOrders(); }, [loadOrders]);

  const search = async () => {
    setSearching(true);
    try {
      const params = new URLSearchParams();
      if (categoryId) params.set('categoryId', categoryId);
      if (location) { params.set('lat', location.lat); params.set('lng', location.lng); }
      setTechnicians(await api(`/technicians?${params}`));
    } catch (error) { setNotice({ type: 'error', message: error.message }); }
    finally { setSearching(false); }
  };
  useEffect(() => { search(); }, []); // Initial directory; filters are applied by the explicit search action.

  const locate = async () => {
    try { setLocation(await getCoordinates()); }
    catch (error) { setNotice({ type: 'error', message: error.message }); }
  };
  const createOrder = async (event) => {
    event.preventDefault();
    if (!selected || !location) {
      setNotice({ type: 'error', message: 'Pilih teknisi dan tentukan titik lokasi service terlebih dahulu.' });
      return;
    }
    setBusy(true);
    try {
      await api('/orders', {
        token, method: 'POST',
        body: JSON.stringify({
          technician_id: selected.id, category_id: Number(booking.category_id || categoryId),
          metode_service: booking.metode_service, alamat: booking.alamat,
          lat: location.lat, lng: location.lng, deskripsi_kerusakan: booking.deskripsi_kerusakan,
        }),
      });
      setNotice({ type: 'success', message: 'Permintaan service berhasil dikirim ke teknisi.' });
      setSelected(null); setBooking({ metode_service: 'panggilan', alamat: '', deskripsi_kerusakan: '', category_id: '' });
      await loadOrders();
    } catch (error) { setNotice({ type: 'error', message: error.message }); }
    finally { setBusy(false); }
  };
  const updateStatus = async (id, status) => {
    try {
      await api(`/orders/${id}/status`, { token, method: 'PATCH', body: JSON.stringify({ status }) });
      setNotice({ type: 'success', message: 'Status pesanan berhasil diperbarui.' }); await loadOrders();
    } catch (error) { setNotice({ type: 'error', message: error.message }); }
  };
  const addReview = async (id) => {
    const rating = Number(window.prompt('Beri rating 1 sampai 5:'));
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return;
    const ulasan = window.prompt('Tulis ulasan singkat (opsional):') || '';
    try {
      await api(`/orders/${id}/reviews`, { token, method: 'POST', body: JSON.stringify({ rating, ulasan }) });
      setNotice({ type: 'success', message: 'Ulasan Anda berhasil dikirim.' }); await loadOrders();
    } catch (error) { setNotice({ type: 'error', message: error.message }); }
  };

  return (
    <>
      <PageHeading eyebrow="RUANG KONSUMEN" title="Service yang tepat, dekat dari Anda." description="Temukan teknisi tepercaya berdasarkan lokasi dan jenis perangkat." action={<div className="live-tag"><span />Layanan aktif</div>} />
      <section className="search-panel">
        <div className="search-panel-heading"><div><span className="round-icon"><Search size={18} /></span><div><h2>Temukan teknisi</h2><p className="muted">Pilih layanan dan lokasi untuk melihat teknisi di sekitar Anda.</p></div></div><SlidersHorizontal size={18} className="muted-icon" /></div>
        <div className="search-controls">
          <label className="search-field"><span>Kategori service</span><select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}><option value="">Semua kategori</option>{categories.map((category) => <option value={category.id} key={category.id}>{category.nama_kategori}</option>)}</select></label>
          <div className="search-field"><span>Lokasi Anda <small>— klik peta atau gunakan lokasi saat ini</small></span><button className="location-button" onClick={locate}><LocateFixed size={16} />{location ? `${location.lat.toFixed(4)}, ${location.lng.toFixed(4)}` : 'Gunakan lokasi saya'}</button></div>
          <button className="button-primary search-submit" onClick={search} disabled={searching}><Search size={17} />{searching ? 'Mencari...' : 'Cari teknisi'}</button>
        </div>
      </section>

      <div className="content-grid">
        <section className="map-panel">
          <div className="section-title"><div><h2>Teknisi di sekitar Anda</h2><p className="muted">{technicians.length} teknisi ditemukan</p></div><span className="map-legend"><i /> Teknisi</span></div>
          <ServiceMap technicians={technicians} position={location} onPick={setLocation} className="h-[380px]" />
          <p className="map-help"><MapPin size={14} /> Klik peta untuk memilih titik service</p>
        </section>
        <section className="technician-list">
          {technicians.length === 0 ? (
            <div className="empty-card"><span className="empty-icon"><Search size={22} /></span><h3>Belum ada teknisi</h3><p>Coba kategori lain atau pilih lokasi yang berbeda.</p></div>
          ) : technicians.map((technician) => (
            <article key={technician.id} className={`technician-card ${selected?.id === technician.id ? 'selected' : ''}`}>
              <div className="tech-card-top">
                <div className="tech-avatar">{technician.nama?.charAt(0)?.toUpperCase()}</div>
                <div className="tech-main"><div className="tech-name-line"><h3>{technician.nama}</h3><BadgeCheck size={16} className="verified-icon" /></div><p>{technician.categories || 'Kategori belum diatur'}</p></div>
                <button className={`select-tech ${selected?.id === technician.id ? 'chosen' : ''}`} onClick={() => { setSelected(technician); setBooking((current) => ({ ...current, category_id: categoryId || technician.category_list?.[0]?.id || '' })); }}>{selected?.id === technician.id ? <Check size={16} /> : <ArrowRight size={17} />}</button>
              </div>
              <div className="tech-card-meta"><span><Star size={14} className="star-icon" />{technician.rating || 'Baru'} <small>({technician.review_count || 0} ulasan)</small></span><span><MapPin size={14} />{technician.distance_m ? `${(technician.distance_m / 1000).toFixed(1)} km` : 'Lokasi teknisi'}</span></div>
              <p className="tech-address">{technician.alamat_service}</p>
              {selected?.id === technician.id && (
                <form className="booking-form" onSubmit={createOrder}>
                  <div className="booking-form-heading"><h4>Pesan service</h4><button type="button" className="plain-icon" aria-label="Tutup" onClick={() => setSelected(null)}><X size={16} /></button></div>
                  <label>Kategori service<select value={booking.category_id} onChange={(event) => setBooking({ ...booking, category_id: event.target.value })} required><option value="">Pilih kategori</option>{(technician.category_list || []).map((category) => <option value={category.id} key={category.id}>{category.nama_kategori}</option>)}</select></label>
                  <label>Alamat lokasi service<input value={booking.alamat} onChange={(event) => setBooking({ ...booking, alamat: event.target.value })} required placeholder="Alamat lengkap" /></label>
                  <label>Metode service<select value={booking.metode_service} onChange={(event) => setBooking({ ...booking, metode_service: event.target.value })}><option value="panggilan">Panggilan ke rumah</option><option value="datang_ke_tempat_teknisi">Datang ke tempat teknisi</option></select></label>
                  <label>Kerusakan yang dialami<textarea value={booking.deskripsi_kerusakan} onChange={(event) => setBooking({ ...booking, deskripsi_kerusakan: event.target.value })} rows="2" placeholder="Contoh: kulkas tidak dingin" /></label>
                  {!location && <p className="form-hint">Pilih lokasi di peta atau gunakan lokasi saat ini sebelum memesan.</p>}
                  <button className="button-primary w-full justify-center" disabled={busy}>{busy ? 'Mengirim...' : 'Kirim permintaan service'} <ArrowRight size={16} /></button>
                </form>
              )}
            </article>
          ))}
        </section>
      </div>
      <section className="section-block">
        <div className="section-title"><div><p className="eyebrow">AKTIVITAS ANDA</p><h2>Pesanan service</h2></div><span className="count-pill">{orders.length} total</span></div>
        {orders.length ? <div className="order-list">{orders.map((order) => <OrderCard key={order.id} order={order} role="konsumen" onStatus={updateStatus} onReview={addReview} />)}</div> : <div className="empty-strip">Belum ada pesanan. Temukan teknisi untuk memulai.</div>}
      </section>
    </>
  );
}

function TechnicianDashboard({ token, categories, notice, setNotice }) {
  const [orders, setOrders] = useState([]);
  const [areas, setAreas] = useState([]);
  const [services, setServices] = useState([]);
  const [profile, setProfile] = useState({ alamat_service: '', no_kontak: '', lat: '-6.2', lng: '106.816' });
  const [areaName, setAreaName] = useState('');
  const [radius, setRadius] = useState('10');
  const [polygon, setPolygon] = useState([]);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [nextOrders, nextAreas] = await Promise.all([
        api('/orders', { token }), api('/technicians/me/areas', { token }),
      ]);
      setOrders(nextOrders); setAreas(nextAreas);
    } catch (error) { setNotice({ type: 'error', message: error.message }); }
  }, [token, setNotice]);

  useEffect(() => {
    reload();
    api('/technicians/me/services', { token })
      .then(setServices)
      .catch((error) => setNotice({ type: 'error', message: error.message }));
    api('/technicians/me', { token })
      .then((data) => {
        if (data) {
          setProfile({
            alamat_service: data.alamat_service || '',
            no_kontak: data.no_kontak || '',
            lat: data.lat != null ? String(data.lat) : '-6.2',
            lng: data.lng != null ? String(data.lng) : '106.816',
          });
        }
      })
      .catch((error) => setNotice({ type: 'error', message: error.message }));
  }, [reload, token, setNotice]);

  const updateStatus = async (id, status) => {
    try { await api(`/orders/${id}/status`, { token, method: 'PATCH', body: JSON.stringify({ status }) }); setNotice({ type: 'success', message: 'Status pesanan diperbarui.' }); await reload(); }
    catch (error) { setNotice({ type: 'error', message: error.message }); }
  };
  const saveProfile = async (event) => {
    event.preventDefault(); setBusy(true);
    try {
      await api('/technicians/me', { token, method: 'PATCH', body: JSON.stringify(profile) });
      setNotice({ type: 'success', message: 'Profil layanan berhasil diperbarui.' });
    } catch (error) { setNotice({ type: 'error', message: error.message }); }
    finally { setBusy(false); }
  };
  const saveServices = async (event) => {
    event.preventDefault(); setBusy(true);
    try {
      await api('/technicians/me/services', { token, method: 'PUT', body: JSON.stringify({ categoryIds: services }) });
      setNotice({ type: 'success', message: 'Kategori layanan berhasil disimpan.' });
    } catch (error) { setNotice({ type: 'error', message: error.message }); }
    finally { setBusy(false); }
  };
  const saveArea = async (event) => {
    event.preventDefault();
    if (polygon.length < 3) { setNotice({ type: 'error', message: 'Tandai minimal tiga titik pada peta untuk menggambar polygon.' }); return; }
    setBusy(true);
    try {
      await api('/technicians/me/areas', { token, method: 'POST', body: JSON.stringify({ nama_wilayah: areaName, radius_km: radius, coordinates: polygon }) });
      setPolygon([]); setAreaName(''); await reload(); setNotice({ type: 'success', message: 'Area layanan berhasil ditambahkan.' });
    } catch (error) { setNotice({ type: 'error', message: error.message }); }
    finally { setBusy(false); }
  };
  const removeArea = async (id) => {
    try { await api(`/technicians/me/areas/${id}`, { token, method: 'DELETE' }); await reload(); setNotice({ type: 'success', message: 'Area layanan dihapus.' }); }
    catch (error) { setNotice({ type: 'error', message: error.message }); }
  };
  const toggleCategory = (id) => setServices((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);

  return (
    <>
      <PageHeading eyebrow="RUANG TEKNISI" title="Kelola layanan dan pesanan Anda." description="Atur kategori, area cakupan, dan proses service dari satu dashboard." action={<div className="live-tag"><span />Profil teknisi</div>} />
      <div className="stats-grid tech-stats"><Stat label="Pesanan aktif" value={orders.filter((item) => ['menunggu', 'diterima', 'diproses'].includes(item.status)).length} icon={<ClipboardList size={19} />} /><Stat label="Menunggu respons" value={orders.filter((item) => item.status === 'menunggu').length} icon={<Clock3 size={19} />} /><Stat label="Area layanan" value={areas.length} icon={<MapPin size={19} />} /></div>
      <section className="section-block">
        <div className="section-title"><div><p className="eyebrow">KOTAK MASUK</p><h2>Permintaan service</h2></div><span className="count-pill">{orders.length} pesanan</span></div>
        {orders.length ? <div className="order-list">{orders.map((order) => <OrderCard key={order.id} order={order} role="teknisi" onStatus={updateStatus} onReview={() => {}} />)}</div> : <div className="empty-strip">Belum ada pesanan masuk.</div>}
      </section>
      <div className="settings-grid">
        <section className="settings-card">
          <div className="section-title"><div><p className="eyebrow">PROFIL LAYANAN</p><h2>Informasi tempat service</h2></div><span className="round-icon"><Wrench size={17} /></span></div>
          <form className="stack-form" onSubmit={saveProfile}>
            <label>Alamat tempat service<input value={profile.alamat_service} onChange={(event) => setProfile({ ...profile, alamat_service: event.target.value })} required placeholder="Alamat lengkap tempat service" /></label>
            <label>Nomor kontak<input value={profile.no_kontak} onChange={(event) => setProfile({ ...profile, no_kontak: event.target.value })} placeholder="08xx xxxx xxxx" /></label>
            <div className="grid grid-cols-2 gap-3"><label>Latitude<input type="number" step="any" value={profile.lat} onChange={(event) => setProfile({ ...profile, lat: event.target.value })} required /></label><label>Longitude<input type="number" step="any" value={profile.lng} onChange={(event) => setProfile({ ...profile, lng: event.target.value })} required /></label></div>
            <button className="button-primary" disabled={busy}>Simpan profil</button>
          </form>
          <div className="category-editor">
            <h3>Kategori yang dilayani</h3>
            <div className="check-list">{categories.map((category) => <label key={category.id} className="check-option"><input type="checkbox" checked={services.includes(category.id)} onChange={() => toggleCategory(category.id)} /><span>{category.nama_kategori}</span></label>)}</div>
            <button className="button-subtle" onClick={saveServices} disabled={busy || services.length === 0}>Simpan kategori</button>
          </div>
        </section>
        <section className="settings-card">
          <div className="section-title"><div><p className="eyebrow">JANGKAUAN GEOSPASIAL</p><h2>Area pelayanan</h2></div><span className="round-icon"><MapPin size={17} /></span></div>
          <p className="muted small-copy">Klik peta untuk menambahkan titik batas polygon (minimal 3). Lokasi dalam polygon atau radius dapat menemukan layanan Anda.</p>
          <ServiceMap position={{ lat: Number(profile.lat) || -6.2, lng: Number(profile.lng) || 106.816 }} areas={areas} polygonPoints={polygon} onPick={(point) => setPolygon((current) => [...current, [point.lng, point.lat]])} className="h-[300px]" />
          <div className="draw-controls">
            <div className="grid grid-cols-2 gap-3"><label>Nama wilayah<input value={areaName} onChange={(event) => setAreaName(event.target.value)} placeholder="Contoh: Jakarta Selatan" /></label><label>Radius (km)<input type="number" min="0.1" max="500" step="0.1" value={radius} onChange={(event) => setRadius(event.target.value)} /></label></div>
            <div className="draw-actions"><span className="muted">{polygon.length} titik ditandai</span><button className="button-subtle" type="button" onClick={() => setPolygon([])}>Hapus titik</button><button className="button-primary button-small" onClick={saveArea} disabled={busy}>Simpan area</button></div>
          </div>
          <div className="area-list">{areas.map((area) => <div key={area.id} className="area-row"><span><MapPin size={15} /><strong>{area.nama_wilayah}</strong><small>radius {area.radius_km} km</small></span><button className="plain-icon danger-icon" onClick={() => removeArea(area.id)} aria-label={`Hapus ${area.nama_wilayah}`}><Trash2 size={15} /></button></div>)}{areas.length === 0 && <p className="muted empty-area">Belum ada area yang dibuat.</p>}</div>
        </section>
      </div>
    </>
  );
}

function Stat({ label, value, icon }) {
  return <div className="stat-card"><span className="stat-icon">{icon}</span><span className="stat-label">{label}</span><strong>{value}</strong><ArrowDownRight className="stat-arrow" size={16} /></div>;
}

function AdminDashboard({ token, categories, setCategories, setNotice }) {
  const [summary, setSummary] = useState(null);
  const [users, setUsers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [newCategory, setNewCategory] = useState({ nama_kategori: '', deskripsi: '' });
  const [busy, setBusy] = useState(false);
  const reload = useCallback(async () => {
    try {
      const [stats, people, list] = await Promise.all([
        api('/admin/summary', { token }), api('/admin/users', { token }), api('/admin/orders', { token }),
      ]);
      setSummary(stats); setUsers(people); setOrders(list);
    } catch (error) { setNotice({ type: 'error', message: error.message }); }
  }, [token, setNotice]);
  useEffect(() => { reload(); }, [reload]);
  const createCategory = async (event) => {
    event.preventDefault(); setBusy(true);
    try {
      await api('/admin/categories', { token, method: 'POST', body: JSON.stringify(newCategory) });
      setNewCategory({ nama_kategori: '', deskripsi: '' });
      setCategories(await api('/categories')); setNotice({ type: 'success', message: 'Kategori berhasil ditambahkan.' });
    } catch (error) { setNotice({ type: 'error', message: error.message }); }
    finally { setBusy(false); }
  };
  const deleteCategory = async (id) => {
    if (!window.confirm('Hapus kategori ini? Kategori yang sudah dipakai pesanan tidak dapat dihapus.')) return;
    try {
      await api(`/admin/categories/${id}`, { token, method: 'DELETE' });
      setCategories(await api('/categories')); setNotice({ type: 'success', message: 'Kategori berhasil dihapus.' });
    } catch (error) { setNotice({ type: 'error', message: error.message }); }
  };
  const changeRole = async (id, role) => {
    try {
      await api(`/admin/users/${id}/role`, { token, method: 'PATCH', body: JSON.stringify({ role }) });
      await reload(); setNotice({ type: 'success', message: 'Role pengguna diperbarui.' });
    } catch (error) { setNotice({ type: 'error', message: error.message }); }
  };
  const changeOrder = async (id, status) => {
    try {
      await api(`/orders/${id}/status`, { token, method: 'PATCH', body: JSON.stringify({ status }) });
      await reload(); setNotice({ type: 'success', message: 'Status pesanan diperbarui.' });
    } catch (error) { setNotice({ type: 'error', message: error.message }); }
  };
  const statuses = useMemo(() => summary?.orders_by_status || [], [summary]);

  return (
    <>
      <PageHeading eyebrow="PANEL ADMIN" title="Ringkasan operasional." description="Pantau aktivitas layanan dan kelola pengguna serta kategori." action={<div className="live-tag"><Shield size={15} />Akses administrator</div>} />
      <div className="stats-grid">
        <Stat label="Total pengguna" value={Object.values(summary?.users || {}).reduce((a, b) => a + b, 0)} icon={<Users size={19} />} />
        <Stat label="Teknisi aktif" value={summary?.users?.teknisi || 0} icon={<Wrench size={19} />} />
        <Stat label="Total pesanan" value={summary?.total_orders || 0} icon={<ClipboardList size={19} />} />
        <Stat label="Kategori layanan" value={summary?.total_categories || 0} icon={<SlidersHorizontal size={19} />} />
      </div>
      <div className="admin-grid">
        <section className="settings-card">
          <div className="section-title"><div><p className="eyebrow">MANAJEMEN KATALOG</p><h2>Kategori service</h2></div><span className="count-pill">{categories.length} kategori</span></div>
          <form className="category-create" onSubmit={createCategory}>
            <label>Nama kategori<input value={newCategory.nama_kategori} onChange={(event) => setNewCategory({ ...newCategory, nama_kategori: event.target.value })} required placeholder="Contoh: Mesin cuci" /></label>
            <label>Deskripsi<input value={newCategory.deskripsi} onChange={(event) => setNewCategory({ ...newCategory, deskripsi: event.target.value })} placeholder="Jenis service" /></label>
            <button className="button-primary" disabled={busy}><Plus size={16} /> Tambah</button>
          </form>
          <div className="admin-category-list">{categories.map((category) => <div className="admin-category-row" key={category.id}><div><strong>{category.nama_kategori}</strong><small>{category.deskripsi || 'Tanpa deskripsi'}</small></div><button className="plain-icon danger-icon" onClick={() => deleteCategory(category.id)} aria-label={`Hapus ${category.nama_kategori}`}><Trash2 size={16} /></button></div>)}</div>
        </section>
        <section className="settings-card status-overview">
          <div className="section-title"><div><p className="eyebrow">STATUS PESANAN</p><h2>Aktivitas layanan</h2></div><span className="round-icon"><ClipboardList size={17} /></span></div>
          {statuses.length ? statuses.map((item) => <div className="status-row" key={item.status}><span><i className={`status-dot dot-${item.status}`} />{statusNames[item.status]}</span><strong>{item.total}</strong></div>) : <div className="empty-strip">Belum ada aktivitas.</div>}
        </section>
      </div>
      <section className="section-block">
        <div className="section-title"><div><p className="eyebrow">AKUN TERDAFTAR</p><h2>Pengguna</h2></div><span className="count-pill">{users.length} pengguna</span></div>
        <div className="table-wrap"><table><thead><tr><th>Nama</th><th>Email</th><th>Telepon</th><th>Terdaftar</th><th>Role</th></tr></thead><tbody>
          {users.map((person) => <tr key={person.id}><td><div className="table-person"><span className="avatar">{person.nama?.charAt(0)?.toUpperCase()}</span>{person.nama}</div></td><td>{person.email}</td><td>{person.no_telepon}</td><td>{formatDate(person.created_at)}</td><td><select value={person.role} onChange={(event) => changeRole(person.id, event.target.value)}><option value="konsumen">Konsumen</option><option value="teknisi">Teknisi</option><option value="admin">Admin</option></select></td></tr>)}
          {!users.length && <tr><td colSpan="5" className="table-empty">Belum ada pengguna.</td></tr>}
        </tbody></table></div>
      </section>
      <section className="section-block">
        <div className="section-title"><div><p className="eyebrow">PENGAWASAN</p><h2>Pesanan terbaru</h2></div><span className="count-pill">{orders.length} pesanan</span></div>
        <div className="table-wrap"><table><thead><tr><th>ID</th><th>Konsumen</th><th>Teknisi</th><th>Kategori</th><th>Tanggal</th><th>Status</th><th>Aksi</th></tr></thead><tbody>
          {orders.map((order) => <tr key={order.id}><td>#{order.id}</td><td>{order.nama_konsumen}</td><td>{order.nama_teknisi}</td><td>{order.nama_kategori}</td><td>{formatDate(order.tanggal_pemesanan)}</td><td><StatusBadge status={order.status} /></td><td>{!['selesai', 'dibatalkan'].includes(order.status) && <select defaultValue="" onChange={(event) => event.target.value && changeOrder(order.id, event.target.value)}><option value="" disabled>Ubah status</option><option value="dibatalkan">Batalkan</option></select>}</td></tr>)}
          {!orders.length && <tr><td colSpan="7" className="table-empty">Belum ada pesanan.</td></tr>}
        </tbody></table></div>
      </section>
    </>
  );
}

export default function App() {
  const [token, setToken] = useState(initialToken);
  const [user, setUser] = useState(initialUser);
  const [categories, setCategories] = useState([]);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [notice, setNotice] = useState(null);
  const handleNotice = useCallback((value) => setNotice(value), []);

  useEffect(() => {
    api('/categories').then(setCategories).catch((error) => setNotice({ type: 'error', message: error.message }));
  }, []);

  useEffect(() => {
    if (!token) return;
    api('/auth/me', { token }).then((result) => {
      setUser(result.user); localStorage.setItem('service-user', JSON.stringify(result.user));
    }).catch(() => {
      localStorage.removeItem('service-token'); localStorage.removeItem('service-user');
      setToken(null); setUser(null);
    });
  }, [token]);

  const authenticate = async (mode, form) => {
    setAuthBusy(true); setAuthError('');
    try {
      const result = await api(`/auth/${mode === 'login' ? 'login' : 'register'}`, { method: 'POST', body: JSON.stringify(form) });
      localStorage.setItem('service-token', result.token);
      localStorage.setItem('service-user', JSON.stringify(result.user));
      setToken(result.token); setUser(result.user);
    } catch (error) { setAuthError(error.message); }
    finally { setAuthBusy(false); }
  };
  const logout = () => {
    localStorage.removeItem('service-token'); localStorage.removeItem('service-user');
    setToken(null); setUser(null); setNotice(null);
  };

  if (!user || !token) return <AuthPanel onSubmit={authenticate} busy={authBusy} error={authError} />;
  return (
    <div className="app-shell">
      <Topbar user={user} onLogout={logout} />
      <main className="dashboard">
        <Notice notice={notice} onClose={() => setNotice(null)} />
        {user.role === 'konsumen' && <ConsumerDashboard token={token} categories={categories} notice={notice} setNotice={handleNotice} />}
        {user.role === 'teknisi' && <TechnicianDashboard token={token} categories={categories} notice={notice} setNotice={handleNotice} />}
        {user.role === 'admin' && <AdminDashboard token={token} categories={categories} setCategories={setCategories} setNotice={handleNotice} />}
        <footer className="app-footer"><span>© 2026 Servisia</span><span>Service elektronik, lebih dekat dan terpercaya</span></footer>
      </main>
    </div>
  );
}