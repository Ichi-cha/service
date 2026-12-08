import { useEffect } from 'react';
import { Circle, MapContainer, Marker, Polygon, TileLayer, useMapEvents } from 'react-leaflet';
import L from 'leaflet';

const blueIcon = L.divIcon({
  className: 'technician-marker',
  html: '<span></span>',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

const homeIcon = L.divIcon({
  className: 'home-marker',
  html: '<span></span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

function ClickPicker({ onPick }) {
  useMapEvents({
    click(event) {
      onPick?.({ lat: event.latlng.lat, lng: event.latlng.lng });
    },
  });
  return null;
}

function MapReady({ center }) {
  const map = useMapEvents({});
  useEffect(() => {
    map.setView(center);
  }, [center, map]);
  return null;
}

export function ServiceMap({
  technicians = [],
  position,
  onPick,
  polygonPoints = [],
  areas = [],
  radiusKm,
  className = 'h-[360px]',
}) {
  const center = position ? [position.lat, position.lng] : [-6.2, 106.816];
  return (
    <MapContainer center={center} zoom={12} scrollWheelZoom className={`service-map ${className}`}>
      <MapReady center={center} />
      {onPick && <ClickPicker onPick={onPick} />}
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {technicians.map((technician) => (
        <Marker key={technician.id} position={[Number(technician.lat), Number(technician.lng)]} icon={blueIcon} />
      ))}
      {technicians.flatMap((technician) => (technician.areas || []).map((area) => {
        let geometry = area.polygon;
        if (typeof geometry === 'string') {
          try { geometry = JSON.parse(geometry); } catch { geometry = null; }
        }
        const rings = geometry?.coordinates?.[0] || [];
        return [
          Number(area.radius_km) > 0 && (
            <Circle
              key={`radius-${technician.id}-${area.id}`}
              center={[Number(technician.lat), Number(technician.lng)]}
              radius={Number(area.radius_km) * 1000}
              pathOptions={{ color: '#2563EB', fillColor: '#60A5FA', fillOpacity: 0.06, weight: 1 }}
            />
          ),
          rings.length > 0 && (
            <Polygon
              key={`polygon-${technician.id}-${area.id}`}
              positions={rings.map(([lng, lat]) => [lat, lng])}
              pathOptions={{ color: '#2563EB', fillColor: '#60A5FA', fillOpacity: 0.08 }}
            />
          ),
        ];
      }))}
      {position && <Marker position={[position.lat, position.lng]} icon={homeIcon} />}
      {position && radiusKm > 0 && (
        <Circle
          center={[position.lat, position.lng]}
          radius={Number(radiusKm) * 1000}
          pathOptions={{ color: '#2563EB', fillColor: '#60A5FA', fillOpacity: 0.08, weight: 1 }}
        />
      )}
      {areas.map((area) => {
        const rings = area.polygon?.coordinates?.[0] || [];
        return rings.length ? (
          <Polygon
            key={area.id}
            positions={rings.map(([lng, lat]) => [lat, lng])}
            pathOptions={{ color: '#2563EB', fillColor: '#60A5FA', fillOpacity: 0.1 }}
          />
        ) : null;
      })}
      {position && areas.map((area) => Number(area.radius_km) > 0 && (
        <Circle
          key={`area-radius-${area.id}`}
          center={[position.lat, position.lng]}
          radius={Number(area.radius_km) * 1000}
          pathOptions={{ color: '#2563EB', fillColor: '#60A5FA', fillOpacity: 0.06, weight: 1, dashArray: '4 5' }}
        />
      ))}
      {polygonPoints.length > 0 && (
        <Polygon positions={polygonPoints.map(([lng, lat]) => [lat, lng])} pathOptions={{ color: '#2563EB' }} />
      )}
    </MapContainer>
  );
}
