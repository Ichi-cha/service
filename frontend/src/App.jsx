import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight, ArrowRight, BadgeCheck, Bell, Check, ChevronDown,
  ClipboardList, Clock3, LocateFixed, LogOut, MapPin, Plus, Search, Shield,
  SlidersHorizontal, Star, Trash2, Users, Wrench, X,
} from 'lucide-react';
import { api, getCoordinates } from './api.js';
import AuthPanel from './AuthPanel.jsx';
import ConsumerDashboardView from './ConsumerDashboardView.jsx';
import TechnicianDashboardView from './TechnicianDashboardView.jsx';
import { ServiceMap } from './Maps.jsx';

const initialUser = () => {
  try { return JSON.parse(localStorage.getItem('service-user') || 'null'); } catch { return null; }
};
const initialToken = () => localStorage.getItem('service-token');
const statusNames = {
  menunggu: 'Menunggu', diterima: 'Diterima', diproses: 'Diproses',
  selesai: 'Selesai', dibatalkan: 'Dibatalkan',
};
const requestStatusNames = {
  menunggu: 'Menunggu',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
};
const requestTypeNames = {
  perubahan_data: 'Perubahan Data',
  pengunduran_diri: 'Pengunduran Diri',
};
const formatDate = (value) => new Date(value).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

function Notice({ notice, onClose }) {
  if (!notice) return null;
  return (
    <div className={`notice ${notice.type}`} role="status">
      {notice.type === 'success' ? <Check size={17} /> : <X size={15} />}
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
      <a className="brand" href="#"><span className="brand-icon"><Wrench size={19} /></span>CekTeknisi</a>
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

function RequestStatusBadge({ status }) {
  const badgeClass =
    status === 'disetujui'
      ? 'status-selesai'
      : status === 'ditolak'
        ? 'status-dibatalkan'
        : 'status-menunggu';
  return <span className={`status-badge ${badgeClass}`}>{requestStatusNames[status] || status}</span>;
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

function ConsumerDashboard({ user, token, categories, setNotice, onLogout }) {
  const getLockedLocation = useCallback(() => {
    if (user?.lat != null && user?.lng != null) {
      return {
        lat: Number(user.lat),
        lng: Number(user.lng),
        alamat: user.alamat || 'Lokasi terkunci akun pelanggan',
      };
    }
    try {
      if (user?.email) {
        const byEmail = JSON.parse(
          localStorage.getItem(`service-locked-location:${user.email.trim().toLowerCase()}`) || 'null'
        );
        if (byEmail?.lat != null && byEmail?.lng != null) {
          return { lat: Number(byEmail.lat), lng: Number(byEmail.lng), alamat: byEmail.alamat || '' };
        }
      }
      const lastLocked = JSON.parse(localStorage.getItem('service-last-locked-location') || 'null');
      if (lastLocked?.lat != null && lastLocked?.lng != null) {
        return { lat: Number(lastLocked.lat), lng: Number(lastLocked.lng), alamat: lastLocked.alamat || '' };
      }
    } catch {
      // abaikan error storage
    }
    return null;
  }, [user]);

  const [technicians, setTechnicians] = useState([]);
  const [orders, setOrders] = useState([]);
  const [categoryId, setCategoryId] = useState('');
  const [location, setLocation] = useState(() => getLockedLocation());
  const [selected, setSelected] = useState(null);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [booking, setBooking] = useState(() => ({
    metode_service: 'panggilan',
    alamat: getLockedLocation()?.alamat || '',
    deskripsi_kerusakan: '',
    category_id: '',
  }));

  useEffect(() => {
    const locked = getLockedLocation();
    if (locked) {
      setLocation({ lat: locked.lat, lng: locked.lng });
      if (locked.alamat) {
        setBooking((prev) => ({ ...prev, alamat: prev.alamat || locked.alamat }));
      }
      return;
    }
    getCoordinates()
      .then((coords) => {
        const next = { lat: Number(coords.lat), lng: Number(coords.lng) };
        setLocation(next);
        if (user?.email) {
          localStorage.setItem(
            `service-locked-location:${user.email.trim().toLowerCase()}`,
            JSON.stringify({ ...next, alamat: 'Lokasi otomatis pelanggan' })
          );
        }
      })
      .catch(() => {});
  }, [getLockedLocation, user?.email]);

  const loadOrders = useCallback(async () => {
    try { setOrders(await api('/orders', { token })); } catch (error) { setNotice({ type: 'error', message: error.message }); }
  }, [token, setNotice]);
  useEffect(() => { loadOrders(); }, [loadOrders]);

  const search = useCallback(async () => {
    setSearching(true);
    try {
      const params = new URLSearchParams();
      if (categoryId) params.set('categoryId', categoryId);
      if (location) { params.set('lat', location.lat); params.set('lng', location.lng); }
      setTechnicians(await api(`/technicians?${params}`));
    } catch (error) { setNotice({ type: 'error', message: error.message }); }
    finally { setSearching(false); }
  }, [categoryId, location, setNotice]);
  useEffect(() => { search(); }, [search]);

  const handleSearchClick = async () => {
    setHasSearched(true);
    await search();
  };

  const createOrder = async (event) => {
    event.preventDefault();
    if (!selected || !location) {
      setNotice({ type: 'error', message: 'Pilih teknisi terlebih dahulu.' });
      return;
    }
    setBusy(true);
    try {
      await api('/orders', {
        token, method: 'POST',
        body: JSON.stringify({
          technician_id: selected.id, category_id: Number(booking.category_id || categoryId),
          metode_service: booking.metode_service, alamat: booking.alamat || 'Lokasi pelanggan terkunci',
          lat: location.lat, lng: location.lng, deskripsi_kerusakan: booking.deskripsi_kerusakan,
        }),
      });
      setNotice({ type: 'success', message: 'Permintaan service berhasil dikirim ke teknisi.' });
      setSelected(null);
      setBooking({
        metode_service: 'panggilan',
        alamat: getLockedLocation()?.alamat || '',
        deskripsi_kerusakan: '',
        category_id: '',
      });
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
  const addReview = async (id, reviewPayload = {}) => {
    const rating = Number(reviewPayload?.rating);
    const ulasan = reviewPayload?.ulasan ?? reviewPayload?.comment ?? '';
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      setNotice({ type: 'error', message: 'Pilih rating bintang 1 sampai 5 terlebih dahulu.' });
      return;
    }
    try {
      await api(`/orders/${id}/reviews`, {
        token,
        method: 'POST',
        body: JSON.stringify({ rating, ulasan, comment: ulasan }),
      });
      setNotice({ type: 'success', message: 'Ulasan Anda berhasil dikirim.' });
      await loadOrders();
    } catch (error) {
      setNotice({ type: 'error', message: error.message });
    }
  };

  return (
    <ConsumerDashboardView
      user={user}
      categories={categories}
      technicians={technicians}
      orders={orders}
      categoryId={categoryId}
      onCategoryChange={setCategoryId}
      location={location}
      onPickLocation={setLocation}
      onSearch={handleSearchClick}
      searching={searching}
      hasSearched={hasSearched}
      selectedTechnician={selected}
      onSelectTechnician={(tech) => {
        setSelected(tech);
        setBooking((current) => ({
          ...current,
          category_id: categoryId || tech.category_list?.[0]?.id || '',
        }));
      }}
      onCloseTechnician={() => setSelected(null)}
      booking={booking}
      onBookingChange={setBooking}
      onCreateOrder={createOrder}
      submittingOrder={busy}
      onCancelOrder={(id) => updateStatus(id, 'dibatalkan')}
      onReviewOrder={addReview}
      onRefreshOrders={loadOrders}
      onLogout={onLogout}
    />
  );
}

function TechnicianDashboard({ user, token, categories, setNotice, onLogout }) {
  const [orders, setOrders] = useState([]);
  const [areas, setAreas] = useState([]);
  const [services, setServices] = useState([]);
  const [profile, setProfile] = useState({ alamat_service: '', no_kontak: '', lat: '-6.2', lng: '106.816' });
  const [, setAreaName] = useState('');
  const [polygon, setPolygon] = useState([]);
  const [, setBusy] = useState(false);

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
      .then((rows) => {
        const ids = Array.isArray(rows)
          ? rows.map((item) => (typeof item === 'object' ? item.id ?? item.category_id : item)).filter(Boolean)
          : [];
        setServices(ids);
      })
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
    try {
      await api(`/orders/${id}/status`, { token, method: 'PATCH', body: JSON.stringify({ status }) });
      setOrders((prev) =>
        Array.isArray(prev)
          ? prev.map((item) => (item.id === id ? { ...item, status } : item))
          : prev
      );
      setNotice({ type: 'success', message: 'Status pesanan diperbarui.' });
      await reload();
    } catch (error) { setNotice({ type: 'error', message: error.message }); }
  };

  const handleViewAcceptOrder = (order) => updateStatus(order.id, 'diterima');
  const handleViewRejectOrder = (order) => updateStatus(order.id, 'dibatalkan');
  const handleViewCompleteOrder = (order) => updateStatus(order.id, 'selesai');

  const handleViewSaveArea = async ({ nama_wilayah, radius_km, points }) => {
    const polygonCoords =
      points?.length >= 3
        ? points.map((pt) =>
            Array.isArray(pt)
              ? pt
              : [
                  Number(profile.lng) + (pt.x - 50) * 0.001,
                  Number(profile.lat) + (50 - pt.y) * 0.001,
                ]
          )
        : polygon;

    if (polygonCoords.length < 3) {
      setNotice({ type: 'error', message: 'Tandai minimal tiga titik pada peta untuk menyimpan area.' });
      return;
    }

    setBusy(true);
    try {
      await api('/technicians/me/areas', {
        token,
        method: 'POST',
        body: JSON.stringify({
          nama_wilayah,
          radius_km,
          coordinates: polygonCoords,
        }),
      });
      setPolygon([]);
      setAreaName('');
      await reload();
      setNotice({ type: 'success', message: 'Area layanan berhasil ditambahkan.' });
    } catch (error) { setNotice({ type: 'error', message: error.message }); }
    finally { setBusy(false); }
  };

  const handleViewDeleteArea = async (area) => {
    if (!area?.id) return;
    try {
      await api(`/technicians/me/areas/${area.id}`, { token, method: 'DELETE' });
      await reload();
      setNotice({ type: 'success', message: 'Area layanan dihapus.' });
    } catch (error) { setNotice({ type: 'error', message: error.message }); }
  };

  const handleSaveCategories = async (categoryIds) => {
    try {
      await api('/technicians/me/services', {
        token,
        method: 'PUT',
        body: JSON.stringify({ categoryIds }),
      });
      setServices(categoryIds);
      setNotice({ type: 'success', message: 'Kategori layanan teknisi diperbarui.' });
    } catch (error) {
      setNotice({ type: 'error', message: error.message });
    }
  };

  const activeCategoryNames = categories
    .filter((category) => services.includes(category.id))
    .map((category) => category.nama_kategori);

  return (
    <TechnicianDashboardView
      user={user}
      profile={{ ...profile, nama: user?.nama }}
      categories={activeCategoryNames}
      allCategories={categories}
      selectedCategoryIds={services}
      orders={orders}
      areas={areas}
      onAcceptOrder={handleViewAcceptOrder}
      onRejectOrder={handleViewRejectOrder}
      onCompleteOrder={handleViewCompleteOrder}
      onRefreshOrders={reload}
      onSaveArea={handleViewSaveArea}
      onDeleteArea={handleViewDeleteArea}
      onSaveCategories={handleSaveCategories}
      onLogout={onLogout}
    />
  );
}

function Stat({ label, value, icon }) {
  return <div className="stat-card"><span className="stat-icon">{icon}</span><span className="stat-label">{label}</span><strong>{value}</strong><ArrowDownRight className="stat-arrow" size={16} /></div>;
}

function AdminDashboard({ token, categories, setCategories, setNotice }) {
  const [summary, setSummary] = useState(null);
  const [users, setUsers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [techRequests, setTechRequests] = useState([]);
  const [requestNotes, setRequestNotes] = useState({});
  const [newCategory, setNewCategory] = useState({ nama_kategori: '', deskripsi: '' });
  const [techForm, setTechForm] = useState({
    nama: '',
    email: '',
    no_telepon: '',
    password: '',
    alamat_service: '',
    gmaps: '',
    lat: '',
    lng: '',
    radius_km: '10',
    categoryIds: [],
  });
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [stats, people, list, reqData] = await Promise.all([
        api('/admin/summary', { token }),
        api('/admin/users', { token }),
        api('/admin/orders', { token }),
        api('/admin/technician-requests', { token }),
      ]);
      setSummary(stats);
      setUsers(people);
      setOrders(list);
      setTechRequests(Array.isArray(reqData?.requests) ? reqData.requests : []);
    } catch (error) { setNotice({ type: 'error', message: error.message }); }
  }, [token, setNotice]);
  useEffect(() => { reload(); }, [reload]);

  const parseCoordsInput = (raw) => {
    const text = String(raw || '').trim();
    const match =
      text.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/) ||
      text.match(/[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/) ||
      text.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/) ||
      text.match(/^\s*(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)\s*$/);
    if (!match) return null;
    return { lat: match[1], lng: match[2] };
  };

  const handleTechGmapsChange = (value) => {
    const parsed = parseCoordsInput(value);
    setTechForm((prev) => ({
      ...prev,
      gmaps: value,
      lat: parsed ? parsed.lat : prev.lat,
      lng: parsed ? parsed.lng : prev.lng,
    }));
  };

  const toggleTechCategory = (catId) => {
    setTechForm((prev) => {
      const exists = prev.categoryIds.includes(catId);
      return {
        ...prev,
        categoryIds: exists
          ? prev.categoryIds.filter((id) => id !== catId)
          : [...prev.categoryIds, catId],
      };
    });
  };

  const createTechnician = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await api('/admin/technicians', {
        token,
        method: 'POST',
        body: JSON.stringify({
          nama: techForm.nama,
          email: techForm.email,
          no_telepon: techForm.no_telepon,
          password: techForm.password,
          alamat_service: techForm.alamat_service,
          lat: Number(techForm.lat),
          lng: Number(techForm.lng),
          radius_km: Number(techForm.radius_km || 10),
          categoryIds: techForm.categoryIds,
        }),
      });
      setTechForm({
        nama: '',
        email: '',
        no_telepon: '',
        password: '',
        alamat_service: '',
        gmaps: '',
        lat: '',
        lng: '',
        radius_km: '10',
        categoryIds: [],
      });
      await reload();
      setNotice({ type: 'success', message: 'Akun teknisi baru berhasil ditambahkan (terpisah dari Admin).' });
    } catch (error) {
      setNotice({ type: 'error', message: error.message });
    } finally {
      setBusy(false);
    }
  };

  const handleRequestDecision = async (requestId, status) => {
    setBusy(true);
    try {
      const note = requestNotes[requestId] || '';
      await api(`/admin/technician-requests/${requestId}`, {
        token,
        method: 'PATCH',
        body: JSON.stringify({
          status,
          admin_note: note.trim() || undefined,
        }),
      });
      await reload();
      setNotice({
        type: 'success',
        message: status === 'disetujui' ? 'Pengajuan teknisi disetujui.' : 'Pengajuan teknisi ditolak.',
      });
    } catch (error) {
      setNotice({ type: 'error', message: error.message });
    } finally {
      setBusy(false);
    }
  };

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
      <PageHeading eyebrow="PANEL ADMIN" title="Ringkasan operasional." description="Kelola akun teknisi terpisah dari admin, pengajuan teknisi, kategori layanan, dan pesanan." action={<div className="live-tag"><Shield size={15} />Akses administrator</div>} />
      <div className="stats-grid">
        <Stat label="Total pengguna" value={Object.values(summary?.users || {}).reduce((a, b) => a + b, 0)} icon={<Users size={19} />} />
        <Stat label="Teknisi aktif" value={summary?.users?.teknisi || 0} icon={<Wrench size={19} />} />
        <Stat label="Total pesanan" value={summary?.total_orders || 0} icon={<ClipboardList size={19} />} />
        <Stat label="Kategori layanan" value={summary?.total_categories || 0} icon={<SlidersHorizontal size={19} />} />
      </div>

      <section className="section-block settings-card">
        <div className="section-title">
          <div>
            <p className="eyebrow">PENGAJUAN TEKNISI</p>
            <h2>Perubahan data & pengunduran diri</h2>
          </div>
          <span className="count-pill">{techRequests.length} pengajuan</span>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Teknisi</th>
                <th>Jenis</th>
                <th>Alasan & Detail</th>
                <th>Tanggal Efektif</th>
                <th>Status</th>
                <th>Catatan & Aksi</th>
              </tr>
            </thead>
            <tbody>
              {techRequests.map((reqItem) => {
                const changesText =
                  reqItem.requested_changes && typeof reqItem.requested_changes === 'object'
                    ? Object.entries(reqItem.requested_changes)
                        .filter(([, v]) => v != null && String(v).trim() !== '')
                        .map(([k, v]) => `${k}: ${v}`)
                        .join(' · ')
                    : reqItem.requested_changes || '';
                return (
                  <tr key={reqItem.id}>
                    <td>
                      <div className="table-person">
                        <span className="avatar">{reqItem.nama_teknisi?.charAt(0)?.toUpperCase() || 'T'}</span>
                        <div>
                          <div>{reqItem.nama_teknisi || `Teknisi #${reqItem.technician_id}`}</div>
                          <small>{reqItem.email_teknisi || reqItem.no_kontak || '-'}</small>
                        </div>
                      </div>
                    </td>
                    <td>{requestTypeNames[reqItem.request_type] || reqItem.request_type}</td>
                    <td style={{ whiteSpace: 'normal', maxWidth: '300px' }}>
                      <div>{reqItem.reason || '-'}</div>
                      {changesText && <small style={{ display: 'block', color: '#64748b', marginTop: '4px' }}>{changesText}</small>}
                    </td>
                    <td>{reqItem.effective_date ? formatDate(reqItem.effective_date) : '-'}</td>
                    <td>
                      <RequestStatusBadge status={reqItem.status} />
                      {reqItem.admin_note && <small style={{ display: 'block', marginTop: '4px' }}>Catatan: {reqItem.admin_note}</small>}
                    </td>
                    <td>
                      {reqItem.status === 'menunggu' ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: '210px' }}>
                          <input
                            value={requestNotes[reqItem.id] ?? ''}
                            onChange={(e) => setRequestNotes((prev) => ({ ...prev, [reqItem.id]: e.target.value }))}
                            placeholder="Catatan admin (opsional)"
                          />
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <button
                              type="button"
                              className="button-primary button-small"
                              disabled={busy}
                              onClick={() => handleRequestDecision(reqItem.id, 'disetujui')}
                            >
                              Setujui
                            </button>
                            <button
                              type="button"
                              className="button-subtle button-danger button-small"
                              disabled={busy}
                              onClick={() => handleRequestDecision(reqItem.id, 'ditolak')}
                            >
                              Tolak
                            </button>
                          </div>
                        </div>
                      ) : (
                        <span>Diproses</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!techRequests.length && (
                <tr>
                  <td colSpan="6" className="table-empty">Belum ada pengajuan dari teknisi.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section-block settings-card">
        <div className="section-title">
          <div>
            <p className="eyebrow">AKUN TEKNISI TERPISAH</p>
            <h2>Tambah teknisi baru</h2>
          </div>
          <span className="count-pill">Role: Teknisi</span>
        </div>

        <form onSubmit={createTechnician} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block text-sm font-semibold text-slate-700">
              Nama Teknisi
              <input
                required
                value={techForm.nama}
                onChange={(e) => setTechForm({ ...techForm, nama: e.target.value })}
                placeholder="Contoh: Budi Teknik"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              No. Telepon / WhatsApp
              <input
                required
                value={techForm.no_telepon}
                onChange={(e) => setTechForm({ ...techForm, no_telepon: e.target.value })}
                placeholder="08xxxxxxxxxx"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              Email Akun Teknisi (berbeda dari Admin)
              <input
                type="email"
                required
                value={techForm.email}
                onChange={(e) => setTechForm({ ...techForm, email: e.target.value })}
                placeholder="teknisi.budi@gmail.com"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              Kata Sandi Akun Teknisi (min. 8 karakter)
              <input
                type="password"
                required
                minLength={8}
                value={techForm.password}
                onChange={(e) => setTechForm({ ...techForm, password: e.target.value })}
                placeholder="Minimal 8 karakter"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="block text-sm font-semibold text-slate-700 md:col-span-2">
              Alamat Bengkel / Lokasi Service
              <input
                required
                value={techForm.alamat_service}
                onChange={(e) => setTechForm({ ...techForm, alamat_service: e.target.value })}
                placeholder="Contoh: Jl. Sungai Selan, Pangkalan Baru"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              Radius Jangkauan (km)
              <input
                type="number"
                min="1"
                max="500"
                required
                value={techForm.radius_km}
                onChange={(e) => setTechForm({ ...techForm, radius_km: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="block text-sm font-semibold text-slate-700 md:col-span-1">
              Tempel Link / Koordinat Google Maps
              <input
                value={techForm.gmaps}
                onChange={(e) => handleTechGmapsChange(e.target.value)}
                placeholder="-2.1681727, 106.0877073"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              Latitude (lat)
              <input
                required
                value={techForm.lat}
                onChange={(e) => setTechForm({ ...techForm, lat: e.target.value })}
                placeholder="-2.1681727"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              Longitude (lng)
              <input
                required
                value={techForm.lng}
                onChange={(e) => setTechForm({ ...techForm, lng: e.target.value })}
                placeholder="106.0877073"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
          </div>

          <div>
            <span className="block text-sm font-semibold text-slate-700 mb-2">
              Kategori Keahlian Teknisi
            </span>
            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => {
                const active = techForm.categoryIds.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => toggleTechCategory(cat.id)}
                    className={`rounded-xl px-3.5 py-2 text-xs font-semibold border transition ${
                      active
                        ? 'bg-[#0b1f3a] text-white border-[#0b1f3a]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {cat.nama_kategori}
                  </button>
                );
              })}
            </div>
          </div>

          <button type="submit" className="button-primary" disabled={busy}>
            <Plus size={16} /> {busy ? 'Menyimpan...' : 'Simpan Akun Teknisi'}
          </button>
        </form>
      </section>

      <div className="admin-grid">
        <section className="settings-card">
          <div className="section-title"><div><p className="eyebrow">MANAJEMEN KATALOG</p><h2>Kategori service</h2></div><span className="count-pill">{categories.length} kategori</span></div>
          <form className="category-create" onSubmit={createCategory}>
            <label>Nama kategori<input value={newCategory.nama_kategori} onChange={(event) => setNewCategory({ ...newCategory, nama_kategori: event.target.value })} required placeholder="Contoh: Mesin cuci" /></label>
            <label>Deskripsi<input value={newCategory.deskripsi} onChange={(event) => setNewCategory({ ...newCategory, deskripsi: event.target.value })} placeholder="Jenis service" /></label>
            <button className="button-primary" disabled={busy}><Plus size={16} /> Tambah</button>
          </form>
          <div className="admin-category-list">{categories.map((category) => <div className="admin-category-row" key={category.id}><div><strong>{category.nama_kategori}</strong><small>{category.deskripsi || 'Tanpa deskripsi'}</small></div><button type="button" className="plain-icon danger-icon" onClick={() => deleteCategory(category.id)} aria-label={`Hapus ${category.nama_kategori}`}><Trash2 size={16} /></button></div>)}</div>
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
  }, [handleNotice]);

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

  if (user.role === 'konsumen') {
    return (
      <div className="app-shell">
        <Notice notice={notice} onClose={() => setNotice(null)} />
        <ConsumerDashboard
          user={user}
          token={token}
          categories={categories}
          setNotice={handleNotice}
          onLogout={logout}
        />
      </div>
    );
  }

  if (user.role === 'teknisi') {
    return (
      <div className="app-shell">
        <Notice notice={notice} onClose={() => setNotice(null)} />
        <TechnicianDashboard
          user={user}
          token={token}
          categories={categories}
          setNotice={handleNotice}
          onLogout={logout}
        />
      </div>
    );
  }

  return (
    <div className="app-shell admin-shell">
      <Topbar user={user} onLogout={logout} />
      <main className="dashboard admin-fullwidth">
        <Notice notice={notice} onClose={() => setNotice(null)} />
        {user.role === 'admin' && <AdminDashboard token={token} categories={categories} setCategories={setCategories} setNotice={handleNotice} />}
      </main>
    </div>
  );
}