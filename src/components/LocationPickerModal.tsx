import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  MapMouseEvent,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Check,
  Compass,
  Globe2,
  Loader2,
  MapPin,
  Search,
  X,
} from 'lucide-react';
import { GLOBAL_REGIONS } from '../data/regions';
import { RegionConfig } from '../types';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string) || '';

const RADIUS_OPTIONS = [2, 5, 10, 25] as const;

function checkQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  if (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('429') ||
    msg.includes('QuotaExceeded')
  ) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    return true;
  }
  return false;
}

interface LocationPickerModalProps {
  open: boolean;
  isFirstRun: boolean;
  region: RegionConfig;
  initialLocation: { lat: number; lng: number };
  initialLabel: string;
  initialRadiusKm: number;
  onRegionChange: (regionCode: string) => void;
  onConfirm: (selection: {
    location: { lat: number; lng: number };
    label: string;
    radiusKm: number;
  }) => void;
  onClose: () => void;
}

const PickerSearchInput: React.FC<{
  regionCode: string;
  language: string;
  biasCenter: { lat: number; lng: number };
  onPicked: (loc: { lat: number; lng: number }, label: string) => void;
}> = ({ regionCode, language, biasCenter, onPicked }) => {
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastKeyRef = useRef<string | null>(null);

  const trimmed = query.trim();

  useEffect(() => {
    if (!placesLib) return;
    if (trimmed.length < 3) {
      lastKeyRef.current = null;
      setSuggestions([]);
      setError(null);
      setLoading(false);
      return;
    }

    const requestKey = `${trimmed}::${regionCode}::${language}`;
    if (lastKeyRef.current === requestKey) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      lastKeyRef.current = requestKey;
      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }
      setLoading(true);
      setError(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
        region: regionCode.toLowerCase(),
        language,
        locationBias: {
          center: biasCenter,
          radius: 30000,
        },
      })
        .then((res: { suggestions?: google.maps.places.AutocompleteSuggestion[] }) => {
          if (cancelled) return;
          setSuggestions(res.suggestions ?? []);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          checkQuotaError(err);
          setSuggestions([]);
          setLoading(false);
          setError('Adres araması şu an yapılamadı. Haritaya tıklayarak seçebilirsiniz.');
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, trimmed, regionCode, language, biasCenter.lat, biasCenter.lng]);

  const handleSelect = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    if (!placesLib || !suggestion.placePrediction) return;
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({ fields: ['location', 'formattedAddress', 'displayName'] });
      if (place.location) {
        onPicked(
          { lat: place.location.lat(), lng: place.location.lng() },
          place.formattedAddress || place.displayName || suggestion.placePrediction.text.text
        );
      }
      setQuery('');
      setSuggestions([]);
      sessionTokenRef.current = null;
      lastKeyRef.current = null;
    } catch (err) {
      checkQuotaError(err);
      setError('Konum ayrıntısı alınamadı.');
    }
  };

  return (
    <div className="relative flex-1 min-w-0">
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="İl, ilçe, mahalle veya adres yazın..."
          className="w-full h-11 pl-9 pr-9 text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
        />
        {loading && (
          <Loader2 className="w-4 h-4 text-amber-600 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
        )}
      </div>

      {error && <p className="text-xs text-amber-700 mt-1">{error}</p>}

      {suggestions.length > 0 && (
        <ul className="absolute z-50 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-52 overflow-y-auto divide-y divide-slate-100">
          {suggestions.map((s) => {
            const pred = s.placePrediction;
            if (!pred) return null;
            return (
              <li key={pred.placeId || pred.text.text}>
                <button
                  type="button"
                  onClick={() => void handleSelect(s)}
                  className="w-full text-left px-3.5 py-2.5 text-sm text-[#141619] hover:bg-slate-50 transition-colors flex items-center gap-2"
                >
                  <MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span className="truncate">{pred.text.text}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

// Synchronizes map camera & resolves nearby human-readable place label via Places API (New)
const InteractivePinCanvas: React.FC<{
  draftLocation: { lat: number; lng: number };
  region: RegionConfig;
  shouldResolveLabel: boolean;
  onPinMoved: (loc: { lat: number; lng: number }) => void;
  onLabelResolved: (label: string) => void;
  onResolvingChange: (resolving: boolean) => void;
}> = ({
  draftLocation,
  region,
  shouldResolveLabel,
  onPinMoved,
  onLabelResolved,
  onResolvingChange,
}) => {
  const map = useMap();
  const placesLib = useMapsLibrary('places');

  const lastResolvedKeyRef = useRef<string | null>(null);
  const onLabelRef = useRef(onLabelResolved);
  const onResolvingRef = useRef(onResolvingChange);

  useEffect(() => {
    onLabelRef.current = onLabelResolved;
    onResolvingRef.current = onResolvingChange;
  });

  const coordKey = `${draftLocation.lat.toFixed(4)},${draftLocation.lng.toFixed(4)}`;

  useEffect(() => {
    if (map) {
      map.panTo(draftLocation);
    }
  }, [map, coordKey]);

  // Modern Places API (New) nearby lookup to turn a tapped map coordinate into a clean area label
  useEffect(() => {
    if (!shouldResolveLabel || !placesLib) return;
    const lookupKey = `${coordKey}::${region.language}`;
    if (lastResolvedKeyRef.current === lookupKey) return;

    let cancelled = false;
    lastResolvedKeyRef.current = lookupKey;
    onResolvingRef.current(true);

    const PlaceClass = placesLib.Place as unknown as {
      searchNearby?: (req: {
        fields: string[];
        locationRestriction: { center: { lat: number; lng: number }; radius: number };
        maxResultCount: number;
        language?: string;
      }) => Promise<{ places?: google.maps.places.Place[] }>;
    };

    if (typeof PlaceClass.searchNearby !== 'function') {
      onResolvingRef.current(false);
      onLabelRef.current(
        `${region.defaultCity} (${draftLocation.lat.toFixed(4)}, ${draftLocation.lng.toFixed(4)})`
      );
      return;
    }

    PlaceClass.searchNearby({
      fields: ['displayName', 'formattedAddress'],
      locationRestriction: {
        center: draftLocation,
        radius: 500,
      },
      maxResultCount: 1,
      language: region.language,
    })
      .then(({ places }) => {
        if (cancelled) return;
        const nearest = places?.[0];
        if (nearest?.formattedAddress) {
          onLabelRef.current(nearest.formattedAddress);
        } else if (nearest?.displayName) {
          onLabelRef.current(`${nearest.displayName}, ${region.defaultCity}`);
        } else {
          onLabelRef.current(
            `Harita Konumu (${draftLocation.lat.toFixed(4)}, ${draftLocation.lng.toFixed(4)})`
          );
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        checkQuotaError(err);
        onLabelRef.current(
          `Harita Konumu (${draftLocation.lat.toFixed(4)}, ${draftLocation.lng.toFixed(4)})`
        );
      })
      .finally(() => {
        if (!cancelled) {
          onResolvingRef.current(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [shouldResolveLabel, placesLib, coordKey, region.language, region.defaultCity]);

  return (
    <AdvancedMarker
      position={draftLocation}
      draggable
      title="Arama yapılacak konum — sürükleyebilirsiniz"
      onDragEnd={(e) => {
        const latLng = e.latLng;
        if (!latLng) return;
        onPinMoved({ lat: latLng.lat(), lng: latLng.lng() });
      }}
    >
      <Pin background="#141619" borderColor="#ffffff" glyphColor="#F59E0B" scale={1.25} />
    </AdvancedMarker>
  );
};

export const LocationPickerModal: React.FC<LocationPickerModalProps> = ({
  open,
  isFirstRun,
  region,
  initialLocation,
  initialLabel,
  initialRadiusKm,
  onRegionChange,
  onConfirm,
  onClose,
}) => {
  const [draftLocation, setDraftLocation] = useState(initialLocation);
  const [draftLabel, setDraftLabel] = useState(initialLabel);
  const [draftRadiusKm, setDraftRadiusKm] = useState(initialRadiusKm);
  const [shouldResolveLabel, setShouldResolveLabel] = useState(false);
  const [resolvingLabel, setResolvingLabel] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDraftLocation(initialLocation);
      setDraftLabel(initialLabel);
      setDraftRadiusKm(initialRadiusKm);
      setShouldResolveLabel(false);
      setGpsError(null);
    }
  }, [open, initialLocation.lat, initialLocation.lng, initialLabel, initialRadiusKm]);

  const handleMapClick = useCallback((ev: MapMouseEvent) => {
    const latLng = ev.detail?.latLng;
    if (!latLng) return;
    setDraftLocation({ lat: latLng.lat, lng: latLng.lng });
    setDraftLabel(`Harita Konumu (${latLng.lat.toFixed(4)}, ${latLng.lng.toFixed(4)})`);
    setShouldResolveLabel(true);
    setGpsError(null);
  }, []);

  const handlePinMoved = useCallback((loc: { lat: number; lng: number }) => {
    setDraftLocation(loc);
    setDraftLabel(`Harita Konumu (${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)})`);
    setShouldResolveLabel(true);
    setGpsError(null);
  }, []);

  const handleSearchPicked = useCallback((loc: { lat: number; lng: number }, label: string) => {
    setDraftLocation(loc);
    setDraftLabel(label);
    setShouldResolveLabel(false);
    setGpsError(null);
  }, []);

  const handleUseGps = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsError('Tarayıcınız GPS konum servisini desteklemiyor. Haritadan nokta seçebilirsiniz.');
      return;
    }
    setGpsLoading(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false);
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setDraftLocation(coords);
        setDraftLabel(`Mevcut Konum (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`);
        setShouldResolveLabel(true);
      },
      () => {
        setGpsLoading(false);
        setGpsError(
          'Konum izni alınamadı. Adres arayabilir veya doğrudan haritaya dokunarak konum seçebilirsiniz.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, []);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="location-picker-title"
    >
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-amber-700 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" />
              <span>{isFirstRun ? '4Sving Başlangıç Konumu' : 'Arama Konumunu Değiştir'}</span>
            </div>
            <h2 id="location-picker-title" className="text-lg sm:text-xl font-bold text-[#141619]">
              Hangi konumda market ve fiyat araması yapılsın?
            </h2>
            <p className="text-xs text-slate-500">
              GPS konumunuzu kullanın, adres yazın veya doğrudan haritaya dokunup pini sürükleyin.
            </p>
          </div>
          {!isFirstRun && (
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl border border-slate-200 flex items-center justify-center text-slate-500 hover:bg-slate-50 hover:text-[#141619] shrink-0"
              aria-label="Kapat"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Country + Search Radius Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-7">
              <label
                htmlFor="picker-region-select"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Ülke & Yerel Sürüm
              </label>
              <div className="relative">
                <Globe2 className="w-4 h-4 text-amber-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="picker-region-select"
                  value={region.code}
                  onChange={(e) => {
                    const next = GLOBAL_REGIONS.find((r) => r.code === e.target.value);
                    onRegionChange(e.target.value);
                    if (next) {
                      setDraftLocation(next.defaultCenter);
                      setDraftLabel(next.defaultCity);
                      setShouldResolveLabel(false);
                    }
                  }}
                  className="w-full h-10 pl-9 pr-3 text-xs font-bold text-[#141619] bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
                >
                  {GLOBAL_REGIONS.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.nativeCountryName} — {r.culturalEdition} ({r.currencySymbol})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="sm:col-span-5">
              <span className="block text-xs font-semibold text-slate-700 mb-1">
                Arama Çapı
              </span>
              <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-xl h-10">
                {RADIUS_OPTIONS.map((km) => (
                  <button
                    key={km}
                    type="button"
                    onClick={() => setDraftRadiusKm(km)}
                    className={`text-xs font-mono-num font-semibold rounded-lg transition-colors ${
                      draftRadiusKm === km
                        ? 'bg-white text-[#141619] shadow-xs'
                        : 'text-slate-600 hover:text-[#141619]'
                    }`}
                  >
                    {km} km
                  </button>
                ))}
              </div>
            </div>
          </div>

          {MAPS_API_KEY ? (
            <APIProvider
              apiKey={MAPS_API_KEY}
              language={region.language}
              region={region.code.toLowerCase()}
            >
              {/* Address Search + GPS Button */}
              <div className="flex flex-col sm:flex-row gap-2.5">
                <PickerSearchInput
                  regionCode={region.code}
                  language={region.language}
                  biasCenter={draftLocation}
                  onPicked={handleSearchPicked}
                />
                <button
                  type="button"
                  onClick={handleUseGps}
                  disabled={gpsLoading}
                  className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-[#141619] hover:bg-slate-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {gpsLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Compass className="w-4 h-4 text-amber-400" />
                  )}
                  Konumumu Bul (GPS)
                </button>
              </div>

              {gpsError && <p className="text-xs text-amber-700">{gpsError}</p>}

              {/* Interactive Google Map Canvas */}
              <div className="relative rounded-2xl overflow-hidden border border-slate-200">
                <div className="h-[260px] sm:h-[310px] w-full">
                  <GoogleMap
                    mapId="DEMO_MAP_ID"
                    defaultCenter={draftLocation}
                    defaultZoom={13}
                    gestureHandling="greedy"
                    streetViewControl={false}
                    mapTypeControl={false}
                    onClick={handleMapClick}
                    internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                    className="w-full h-full"
                  >
                    <InteractivePinCanvas
                      draftLocation={draftLocation}
                      region={region}
                      shouldResolveLabel={shouldResolveLabel}
                      onPinMoved={handlePinMoved}
                      onLabelResolved={setDraftLabel}
                      onResolvingChange={setResolvingLabel}
                    />
                  </GoogleMap>
                </div>

                <div className="pointer-events-none absolute top-2.5 left-2.5 bg-white/95 backdrop-blur-xs border border-slate-200 rounded-xl px-3 py-1.5 text-[11px] font-medium text-slate-700 shadow-xs">
                  Haritada istediğiniz noktaya tıklayın veya pini sürükleyin
                </div>
              </div>
            </APIProvider>
          ) : (
            <div className="space-y-2">
              <label htmlFor="manual-city-input" className="block text-xs font-semibold text-slate-700">
                Şehir / İlçe
              </label>
              <input
                id="manual-city-input"
                type="text"
                value={draftLabel}
                onChange={(e) => setDraftLabel(e.target.value)}
                placeholder="Örn: Kadıköy, İstanbul"
                className="w-full h-11 px-3 text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
              />
            </div>
          )}

          {/* Selected Location Summary */}
          <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-slate-200 flex items-center justify-between gap-3">
            <div className="min-w-0 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                {resolvingLabel ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <MapPin className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-slate-500">Seçili Arama Konumu</div>
                <div className="text-sm font-bold text-[#141619] truncate">{draftLabel}</div>
              </div>
            </div>
            <span className="text-xs font-mono-num text-slate-500 shrink-0">
              {draftRadiusKm} km çap
            </span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-4 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:text-[#141619] hover:bg-slate-50 transition-colors"
          >
            {isFirstRun ? `${region.defaultCity} ile Devam Et` : 'Vazgeç'}
          </button>

          <button
            type="button"
            onClick={() =>
              onConfirm({
                location: draftLocation,
                label: draftLabel.trim() || region.defaultCity,
                radiusKm: draftRadiusKm,
              })
            }
            className="inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#141619] text-sm font-bold transition-colors"
          >
            <Check className="w-4 h-4" />
            Bu Konumda Ara
          </button>
        </div>
      </div>
    </div>
  );
};
