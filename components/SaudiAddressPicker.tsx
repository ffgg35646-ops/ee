'use client';

import { useEffect, useRef, useState } from 'react';

type Props = {
  initialAddress: string;
  onClose: () => void;
  onSave: (address: string, city: string) => void;
};

type GeoResult = {
  lat: string;
  lon: string;
  display_name: string;
  address?: Record<string, string>;
};

const SAUDI_BOUNDS = [[16, 34], [33, 56]];
const RIYADH: [number, number] = [24.7136, 46.6753];

const SAUDI_CITIES = [
  { name: 'الرياض', coords: [24.7136, 46.6753], info: 'عاصمة المملكة وأكبر مراكزها الإدارية والاقتصادية' },
  { name: 'جدة', coords: [21.4858, 39.1925], info: 'مدينة ساحلية رئيسية على البحر الأحمر وبوابة الحرمين' },
  { name: 'مكة المكرمة', coords: [21.3891, 39.8579], info: 'تضم المسجد الحرام والكعبة المشرفة' },
  { name: 'المدينة المنورة', coords: [24.5247, 39.5692], info: 'تضم المسجد النبوي' },
  { name: 'الدمام', coords: [26.4207, 50.0888], info: 'مركز رئيسي في المنطقة الشرقية على الخليج العربي' },
  { name: 'الخبر', coords: [26.2172, 50.1971], info: 'مدينة ساحلية في المنطقة الشرقية' },
  { name: 'الظهران', coords: [26.2361, 50.0393], info: 'مدينة بالمنطقة الشرقية تضم مراكز جامعية وصناعية' },
  { name: 'الطائف', coords: [21.2703, 40.4158], info: 'مدينة مرتفعة غرب المملكة تشتهر بأجوائها المعتدلة' },
  { name: 'تبوك', coords: [28.3838, 36.5550], info: 'مدينة رئيسية في شمال غرب المملكة' },
  { name: 'بريدة', coords: [26.3592, 43.9818], info: 'مدينة رئيسية في منطقة القصيم' },
  { name: 'حائل', coords: [27.5114, 41.7208], info: 'مدينة رئيسية في شمال المملكة' },
  { name: 'أبها', coords: [18.2164, 42.5053], info: 'مدينة رئيسية في منطقة عسير جنوب غرب المملكة' },
  { name: 'جازان', coords: [16.8892, 42.5511], info: 'مدينة ساحلية في جنوب غرب المملكة' },
  { name: 'نجران', coords: [17.5650, 44.2289], info: 'مدينة رئيسية في جنوب المملكة' },
];


function formatSaudiAddress(address?: Record<string, string>, fallback = '') {
  if (!address) return fallback;
  const parts = [
    address.country,
    address.state,
    address.city || address.town || address.village || address.municipality,
    address.suburb || address.neighbourhood || address.city_district || address.district,
    address.road || address.pedestrian || address.residential,
    address.house_number ? `مبنى ${address.house_number}` : '',
    address.postcode ? `الرمز البريدي ${address.postcode}` : ''
  ].filter((part): part is string => Boolean(part?.trim()));
  return [...new Set(parts)].join('، ') || fallback;
}

function cityFromAddress(address?: Record<string, string>) {
  if (!address) return '';
  return address.city || address.town || address.village || address.municipality || address.state_district || address.state || '';
}

let leafletLoader: Promise<any> | null = null;
function loadLeaflet() {
  if (typeof window === 'undefined') return Promise.reject(new Error('Map unavailable'));
  const w = window as Window & { L?: any };
  if (w.L) return Promise.resolve(w.L);
  if (!leafletLoader) {
    leafletLoader = new Promise((resolve, reject) => {
      if (!document.querySelector('link[data-saudi-leaflet]')) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        link.dataset.saudiLeaflet = 'true';
        document.head.appendChild(link);
      }
      const existing = document.querySelector('script[data-saudi-leaflet]') as HTMLScriptElement | null;
      if (existing) {
        existing.addEventListener('load', () => resolve(w.L), { once: true });
        existing.addEventListener('error', () => reject(new Error('Map library failed')), { once: true });
        if (w.L) resolve(w.L);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      script.async = true;
      script.dataset.saudiLeaflet = 'true';
      script.onload = () => w.L ? resolve(w.L) : reject(new Error('Map library failed'));
      script.onerror = () => reject(new Error('Map library failed'));
      document.head.appendChild(script);
    });
  }
  return leafletLoader;
}

export default function SaudiAddressPicker({ initialAddress, onClose, onSave }: Props) {
  const mapElement = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState('');
  const [search, setSearch] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [searching, setSearching] = useState(false);
  const [savingLocation, setSavingLocation] = useState(false);
  const [results, setResults] = useState<GeoResult[]>([]);

  async function reverseLookup(lat: number, lon: number) {
    setSavingLocation(true);
    setMapError('');
    try {
      const params = new URLSearchParams({ format: 'jsonv2', lat: String(lat), lon: String(lon), zoom: '18', addressdetails: '1', 'accept-language': 'ar' });
      const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`);
      const data = await response.json() as GeoResult;
      if (!response.ok || !data.display_name) throw new Error('تعذر قراءة تفاصيل العنوان لهذا الموقع.');
      if (data.address?.country_code !== 'sa') throw new Error('النقطة المحددة خارج حدود المملكة العربية السعودية.');
      setAddress(formatSaudiAddress(data.address, data.display_name));
      setCity(cityFromAddress(data.address));
    } catch (error) {
      setMapError(error instanceof Error ? error.message : 'تعذر قراءة العنوان.');
    } finally {
      setSavingLocation(false);
    }
  }

  function moveMarker(lat: number, lon: number, label?: string) {
    if (lat < SAUDI_BOUNDS[0][0] || lat > SAUDI_BOUNDS[1][0] || lon < SAUDI_BOUNDS[0][1] || lon > SAUDI_BOUNDS[1][1]) {
      setMapError('اختر موقعًا داخل المملكة العربية السعودية.');
      return;
    }
    const map = mapRef.current;
    const L = (window as Window & { L?: any }).L;
    if (!map || !L) return;
    if (!markerRef.current) {
      markerRef.current = L.marker([lat, lon], { draggable: true }).addTo(map);
      markerRef.current.on('dragend', () => {
        const point = markerRef.current.getLatLng();
        void reverseLookup(point.lat, point.lng);
      });
    } else {
      markerRef.current.setLatLng([lat, lon]);
    }
    map.setView([lat, lon], Math.max(map.getZoom(), 15));
    void reverseLookup(lat, lon);
  }

  useEffect(() => {
    let active = true;
    loadLeaflet().then((L) => {
      if (!active || !mapElement.current || mapRef.current) return;
      const map = L.map(mapElement.current, {
        center: RIYADH,
        zoom: 6,
        minZoom: 5,
        maxZoom: 19,
        maxBounds: SAUDI_BOUNDS,
        maxBoundsViscosity: 1,
        scrollWheelZoom: true
      });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap',
        keepBuffer: 5,
        updateWhenIdle: false,
        updateWhenZooming: false,
        crossOrigin: true
      }).addTo(map);

      // Permanent city pins are lightweight and remain visible while the user pans.
      const cityIcon = (name: string) => L.divIcon({
        className: 'saudi-city-marker',
        html: '<span class="saudi-city-pin"><i></i><b>' + name + '</b></span>',
        iconSize: [name.length * 9 + 24, 34],
        iconAnchor: [Math.max(18, (name.length * 9 + 24) / 2), 30]
      });
      SAUDI_CITIES.forEach((city) => {
        const marker = L.marker(city.coords, { icon: cityIcon(city.name), keyboard: true }).addTo(map);
        marker.bindPopup('<div dir="rtl" class="saudi-city-popup"><strong>' + city.name + '</strong><p>' + city.info + '</p><small>اضغط على الخريطة بجوار العلامة لتحديد عنوانك بدقة</small></div>');
        marker.on('click', () => {
          map.setView(city.coords, Math.max(map.getZoom(), 9), { animate: true, duration: 0.35 });
        });
      });
      map.on('click', (event: any) => moveMarker(event.latlng.lat, event.latlng.lng));
      mapRef.current = map;
      setMapReady(true);
      window.setTimeout(() => map.invalidateSize(), 100);
    }).catch(() => { if (active) setMapError('تعذر تحميل الخريطة. تحقق من اتصال الإنترنت ثم أعد المحاولة.'); });
    return () => {
      active = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markerRef.current = null;
      }
    };
  }, []);

  async function searchPlaces(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = search.trim();
    if (!term) return;
    setSearching(true);
    setMapError('');
    setResults([]);
    try {
      const params = new URLSearchParams({
        q: term,
        format: 'jsonv2',
        addressdetails: '1',
        limit: '6',
        countrycodes: 'sa',
        viewbox: '34,33,56,16',
        bounded: '1',
        'accept-language': 'ar'
      });
      const response = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`);
      const data = await response.json() as GeoResult[];
      if (!response.ok) throw new Error('تعذر البحث عن الموقع.');
      setResults(data);
      if (!data.length) setMapError('لم نعثر على نتيجة داخل السعودية. جرّب كتابة اسم الحي أو المدينة.');
    } catch (error) {
      setMapError(error instanceof Error ? error.message : 'تعذر البحث عن الموقع.');
    } finally {
      setSearching(false);
    }
  }

  return (
    <div className="checkout-location-backdrop checkout-map-backdrop" role="presentation" onClick={onClose}>
      <section className="checkout-map-dialog" role="dialog" aria-modal="true" aria-labelledby="checkout-map-title" onClick={(event) => event.stopPropagation()}>
        <header className="checkout-map-header">
          <div><h3 id="checkout-map-title">حدد موقع التوصيل</h3><p>الخريطة محددة داخل المملكة العربية السعودية</p></div>
          <button type="button" className="checkout-location-close" aria-label="إغلاق" onClick={onClose}>×</button>
        </header>
        <form className="checkout-map-search" onSubmit={searchPlaces}>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث عن مدينة أو حي أو عنوان..." aria-label="البحث عن موقع" />
          <button type="submit" disabled={searching}>{searching ? 'بحث...' : 'بحث'}</button>
        </form>
        {results.length ? <div className="checkout-map-results">{results.map((result, index) => <button type="button" key={`${result.lat}-${result.lon}-${index}`} onClick={() => { moveMarker(Number(result.lat), Number(result.lon)); setResults([]); }}>{result.display_name}</button>)}</div> : null}
        <div className="checkout-map-canvas-wrap">
          <div ref={mapElement} className="checkout-map-canvas" aria-label="خريطة تفاعلية لتحديد العنوان" />
          {!mapReady && !mapError ? <div className="checkout-map-loading">جارٍ تحميل الخريطة...</div> : null}
        </div>
        {mapError ? <p className="checkout-location-error" role="alert">{mapError}</p> : null}
        <div className="checkout-map-selected"><strong>العنوان المحدد</strong><span>{savingLocation ? 'جارٍ قراءة العنوان...' : address || initialAddress || 'اضغط على الخريطة أو ابحث عن عنوان'}</span></div>
        <footer className="checkout-map-footer">
          <button type="button" className="outline-button" onClick={onClose}>إلغاء</button>
          <button type="button" className="primary-button checkout-submit" disabled={!address || savingLocation} onClick={() => onSave(address, city)}>حفظ العنوان</button>
        </footer>
      </section>
    </div>
  );
}
