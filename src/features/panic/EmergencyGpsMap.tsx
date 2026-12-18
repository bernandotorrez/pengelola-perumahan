import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ExternalLink, MapPin } from '@/components/icons';
import { Button } from '@/components/ui/button';

export function EmergencyGpsMap({ lat, lng }: { lat: number | null; lng: number | null }) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);

  if (lat == null || lng == null) {
    return <p className="text-sm text-text-muted">{t('panicResponder.no_gps')}</p>;
  }

  const point = `${lat},${lng}`;
  const mapsUrl = 'https://www.google.com/maps/search/?' + new URLSearchParams({
    api: '1',
    query: point,
  });
  const directionsUrl = 'https://www.google.com/maps/dir/?' + new URLSearchParams({
    api: '1',
    destination: point,
    dir_action: 'navigate',
  });

  return (
    <section className="space-y-2" aria-label={t('panicResponder.coordinates')}>
      <p className="text-sm">
        {t('panicResponder.coordinates_value', { latitude: lat, longitude: lng })}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <a href={directionsUrl} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="size-4" aria-hidden="true" />
            {t('panicResponder.navigate_to_gps')}
          </a>
        </Button>
        <Button variant="outline" onClick={() => setVisible(!visible)} aria-expanded={visible}>
          <MapPin className="size-4" aria-hidden="true" />
          {t(visible ? 'panicResponder.hide_gps_map' : 'panicResponder.show_gps_map')}
        </Button>
        <Button asChild variant="outline">
          <a href={mapsUrl} target="_blank" rel="noopener noreferrer">
            {t('panicResponder.open_gps_map')}
          </a>
        </Button>
      </div>
      {visible && <GpsTiles key={`${lat},${lng}`} lat={lat} lng={lng} />}
    </section>
  );
}

function GpsTiles({ lat, lng }: { lat: number; lng: number }) {
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const node = container.current;
    if (!node) return;
    let disposed = false;
    let map: import('leaflet').Map | undefined;

    void Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')])
      .then(([L]) => {
        if (disposed) return;
        const point: [number, number] = [lat, lng];
        map = L.map(node, { scrollWheelZoom: false, zoomControl: false, preferCanvas: true })
          .setView(point, 17);
        L.control.zoom({
          zoomInTitle: t('panicResponder.zoom_in'),
          zoomOutTitle: t('panicResponder.zoom_out'),
        }).addTo(map);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          referrerPolicy: 'origin',
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        }).on('load', () => setStatus((current) => current === 'loading' ? 'ready' : current))
          .on('tileerror', () => setStatus('error'))
          .addTo(map);
        L.circleMarker(point, { radius: 9, weight: 3, color: '#ffffff', fillColor: '#b91c1c', fillOpacity: 1 })
          .addTo(map);
      })
      .catch(() => {
        if (!disposed) setStatus('error');
      });

    return () => {
      disposed = true;
      map?.remove();
    };
  }, [lat, lng, t]);

  return (
    <>
      <div
        ref={container}
        role="region"
        aria-label={t('panicResponder.gps_map')}
        className="isolate h-64 w-full overflow-hidden rounded-xl border border-divider sm:h-80"
      />
      {status === 'loading' && <p role="status">{t('common.loading')}</p>}
      {status === 'error' && (
        <p role="status" className="text-sm text-text-muted">{t('panicResponder.gps_map_unavailable')}</p>
      )}
    </>
  );
}
