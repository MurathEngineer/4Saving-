import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  MapMouseEvent,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Car,
  Compass,
  ExternalLink,
  Footprints,
  Bike,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
} from 'lucide-react';
import { DiscoveredStoreBranch, RegionConfig, StoreAllocationGroup } from '../types';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string) || '';

type TravelModeOption = 'DRIVING' | 'WALKING' | 'BICYCLING';

interface RouteSummary {
  distanceMeters: number;
  durationMillis: number;
  legs: Array<{
    from: string;
    to: string;
    distanceMeters: number;
    durationMillis: number;
  }>;
}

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

function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function formatDuration(millis: number): string {
  const mins = Math.max(1, Math.round(millis / 60000));
  if (mins < 60) return `${mins} dk`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h} sa ${m} dk`;
}

// Places API (New) Autocomplete input with session token and debouncing
const LocationSearchInput: React.FC<{
  regionCode: string;
  language: string;
  userLocation: { lat: number; lng: number };
  onLocationPicked: (loc: { lat: number; lng: number }, label: string) => void;
}> = ({ regionCode, language, userLocation, onLocationPicked }) => {
  const placesLib = useMapsLibrary('places');
  const [inputValue, setInputValue] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastKeyRef = useRef<string | null>(null);

  const trimmed = inputValue.trim();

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
          center: userLocation,
          radius: 25000,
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
          setError('Adres araması şu an yapılamadı.');
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, trimmed, regionCode, language, userLocation.lat, userLocation.lng]);

  const handleSelect = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    if (!placesLib || !suggestion.placePrediction) return;
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({ fields: ['location', 'formattedAddress', 'displayName'] });
      const loc = place.location;
      if (loc) {
        onLocationPicked(
          { lat: loc.lat(), lng: loc.lng() },
          place.formattedAddress || place.displayName || suggestion.placePrediction.text.text
        );
      }
      setInputValue('');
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
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          placeholder="Adres, mahalle veya şehir ara..."
          className="w-full h-11 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-[#141619]"
        />
        {loading && (
          <Loader2 className="w-4 h-4 text-amber-600 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
        )}
      </div>

      {error && <p className="text-xs text-rose-600 mt-1">{error}</p>}

      {suggestions.length > 0 && (
        <ul className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-56 overflow-y-auto divide-y divide-slate-100">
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
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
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

// Inner map controller handling Places branch search + Routes API computation
const MapRouteEngine: React.FC<{
  region: RegionConfig;
  userLocation: { lat: number; lng: number };
  searchRadiusKm: number;
  storeGroups: StoreAllocationGroup[];
  travelMode: TravelModeOption;
  searchTrigger: number;
  onBranchesChange: (branches: DiscoveredStoreBranch[]) => void;
  onRouteSummaryChange: (summary: RouteSummary | null) => void;
  onStatusChange: (status: { loading: boolean; error: string | null }) => void;
}> = ({
  region,
  userLocation,
  searchRadiusKm,
  storeGroups,
  travelMode,
  searchTrigger,
  onBranchesChange,
  onRouteSummaryChange,
  onStatusChange,
}) => {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const routesLib = useMapsLibrary('routes');

  const [branches, setBranches] = useState<DiscoveredStoreBranch[]>([]);
  const [selectedBranch, setSelectedBranch] = useState<DiscoveredStoreBranch | null>(null);

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastBranchSearchKeyRef = useRef<string | null>(null);
  const lastRouteKeyRef = useRef<string | null>(null);

  const onBranchesRef = useRef(onBranchesChange);
  const onRouteSummaryRef = useRef(onRouteSummaryChange);
  const onStatusRef = useRef(onStatusChange);
  const storeGroupsRef = useRef(storeGroups);

  useEffect(() => {
    onBranchesRef.current = onBranchesChange;
    onRouteSummaryRef.current = onRouteSummaryChange;
    onStatusRef.current = onStatusChange;
    storeGroupsRef.current = storeGroups;
  });

  // Primitive keys to guarantee zero infinite useEffect loops
  const storesKey = storeGroups.map((g) => `${g.platformName}:${g.subtotal}`).join('|');
  const originKey = `${userLocation.lat.toFixed(4)},${userLocation.lng.toFixed(4)}`;

  // Step 1: Discover real nearest physical branches using Places API (New) searchByText
  useEffect(() => {
    if (!placesLib || storeGroupsRef.current.length === 0) {
      setBranches([]);
      onBranchesRef.current([]);
      return;
    }

    const searchKey = `${region.code}::${originKey}::${searchRadiusKm}::${storesKey}::${searchTrigger}`;
    if (lastBranchSearchKeyRef.current === searchKey) return;

    let cancelled = false;
    lastBranchSearchKeyRef.current = searchKey;
    onStatusRef.current({ loading: true, error: null });

    const { Place } = placesLib;
    const groupsSnapshot = storeGroupsRef.current.slice(0, 6);
    const radiusMeters = Math.max(2000, Math.min(50000, searchRadiusKm * 1000));

    Promise.all(
      groupsSnapshot.map(async (group): Promise<DiscoveredStoreBranch | null> => {
        try {
          const { places } = await Place.searchByText({
            textQuery: `${group.platformName} market`,
            fields: ['id', 'displayName', 'formattedAddress', 'location'],
            locationBias: {
              center: userLocation,
              radius: radiusMeters,
            },
            maxResultCount: 1,
            language: region.language,
            region: region.code.toLowerCase(),
          });

          const first = places?.[0];
          if (!first || !first.location) return null;
          return {
            platformName: group.platformName,
            placeId: first.id || `${group.platformName}_${Date.now()}`,
            displayName: first.displayName || group.platformName,
            formattedAddress: first.formattedAddress || region.defaultCity,
            location: {
              lat: first.location.lat(),
              lng: first.location.lng(),
            },
            subtotal: group.subtotal,
            itemCount: group.items.length,
          };
        } catch (err) {
          checkQuotaError(err);
          console.error(`Place search failed for ${group.platformName}:`, err);
          return null;
        }
      })
    )
      .then((found) => {
        if (cancelled) return;
        const valid = found.filter((b): b is DiscoveredStoreBranch => b !== null);
        // Sort branches by rough proximity to user so multi-stop route starts nearest first
        valid.sort((a, b) => {
          const da = Math.hypot(a.location.lat - userLocation.lat, a.location.lng - userLocation.lng);
          const db = Math.hypot(b.location.lat - userLocation.lat, b.location.lng - userLocation.lng);
          return da - db;
        });
        setBranches(valid);
        onBranchesRef.current(valid);
        if (valid.length === 0) {
          onStatusRef.current({
            loading: false,
            error: 'Seçili konum yakınında market şubesi bulunamadı. Konumu değiştirip tekrar deneyin.',
          });
        }
      })
      .catch((err) => {
        if (cancelled) return;
        checkQuotaError(err);
        onStatusRef.current({ loading: false, error: 'Yakındaki marketler aranırken hata oluştu.' });
      });

    return () => {
      cancelled = true;
    };
  }, [placesLib, region.code, region.language, region.defaultCity, originKey, searchRadiusKm, storesKey, searchTrigger]);

  // Step 2: Compute real multi-stop route using modern Routes API (Route.computeRoutes)
  const branchesKey = branches
    .map((b) => `${b.placeId}@${b.location.lat.toFixed(4)},${b.location.lng.toFixed(4)}`)
    .join('|');

  useEffect(() => {
    if (!routesLib || !map || branches.length === 0) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      onRouteSummaryRef.current(null);
      if (branches.length === 0) {
        onStatusRef.current({ loading: false, error: null });
      }
      return;
    }

    const routeKey = `${originKey}->${branchesKey}:${travelMode}`;
    if (lastRouteKeyRef.current === routeKey) return;

    let cancelled = false;
    lastRouteKeyRef.current = routeKey;
    onStatusRef.current({ loading: true, error: null });

    // Clear previous polylines
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    const destinationBranch = branches[branches.length - 1];
    const intermediateBranches = branches.slice(0, -1);

    const request: google.maps.routes.ComputeRoutesRequest = {
      origin: userLocation,
      destination: destinationBranch.location,
      ...(intermediateBranches.length > 0
        ? {
            intermediates: intermediateBranches.map((b) => ({ location: b.location })),
          }
        : {}),
      travelMode,
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
    };

    routesLib.Route.computeRoutes(request)
      .then(({ routes }: { routes?: google.maps.routes.RouteResult[] }) => {
        if (cancelled) return;
        const primaryRoute = routes?.[0];
        if (!primaryRoute) {
          onRouteSummaryRef.current(null);
          onStatusRef.current({ loading: false, error: 'Bu duraklar için rota hesaplanamadı.' });
          return;
        }

        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#059669',
            strokeWeight: 5,
            strokeOpacity: 0.92,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, 56);
        }

        const stopNames = ['Konumunuz', ...branches.map((b) => b.displayName)];
        const legs = (primaryRoute.legs ?? []).map(
          (leg: google.maps.routes.RouteLeg, idx: number) => ({
            from: stopNames[idx] || `Durak ${idx}`,
            to: stopNames[idx + 1] || `Durak ${idx + 1}`,
            distanceMeters: leg.distanceMeters ?? 0,
            durationMillis: leg.durationMillis ?? 0,
          })
        );

        onRouteSummaryRef.current({
          distanceMeters: primaryRoute.distanceMeters ?? 0,
          durationMillis: primaryRoute.durationMillis ?? 0,
          legs,
        });
        onStatusRef.current({ loading: false, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        checkQuotaError(err);
        onRouteSummaryRef.current(null);
        onStatusRef.current({
          loading: false,
          error: 'Rota hesaplanamadı. Seyahat modunu veya konumu kontrol edin.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, branchesKey, travelMode]);

  // Recenter map when user location updates and no route yet
  useEffect(() => {
    if (map && branches.length === 0) {
      map.panTo(userLocation);
    }
  }, [map, originKey, branches.length]);

  // Cleanup polylines on unmount
  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return (
    <>
      <AdvancedMarker position={userLocation} title="Başlangıç Konumunuz">
        <Pin background="#141619" borderColor="#ffffff" glyphColor="#F59E0B" scale={1.15} />
      </AdvancedMarker>

      {branches.map((branch, index) => (
        <AdvancedMarker
          key={branch.placeId}
          position={branch.location}
          title={`${index + 1}. ${branch.displayName}`}
          onClick={() => setSelectedBranch(branch)}
        >
          <Pin
            background="#059669"
            borderColor="#ffffff"
            glyphColor="#ffffff"
            glyphText={String(index + 1)}
            scale={1.15}
          />
        </AdvancedMarker>
      ))}

      {selectedBranch && (
        <InfoWindow
          position={selectedBranch.location}
          onCloseClick={() => setSelectedBranch(null)}
        >
          <div className="p-1 max-w-[220px]">
            <p className="text-sm font-bold text-[#141619]">{selectedBranch.displayName}</p>
            <p className="text-xs text-slate-600 mt-0.5">{selectedBranch.formattedAddress}</p>
            <p className="text-xs font-mono-num font-semibold text-emerald-700 mt-1.5">
              {selectedBranch.itemCount} ürün · {region.currencySymbol}
              {selectedBranch.subtotal.toFixed(2)}
            </p>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

export const RouteMapPanel: React.FC<{
  region: RegionConfig;
  storeGroups: StoreAllocationGroup[];
  userLocation: { lat: number; lng: number };
  locationLabel: string;
  searchRadiusKm: number;
  onUserLocationChange: (loc: { lat: number; lng: number }, label: string) => void;
  onOpenLocationPicker: () => void;
}> = ({
  region,
  storeGroups,
  userLocation,
  locationLabel,
  searchRadiusKm,
  onUserLocationChange,
  onOpenLocationPicker,
}) => {
  const [travelMode, setTravelMode] = useState<TravelModeOption>('DRIVING');
  const [branches, setBranches] = useState<DiscoveredStoreBranch[]>([]);
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [status, setStatus] = useState<{ loading: boolean; error: string | null }>({
    loading: false,
    error: null,
  });
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [searchTrigger, setSearchTrigger] = useState(0);

  const handleUseGps = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsError('Tarayıcınız konum servisini desteklemiyor.');
      return;
    }
    setGpsLoading(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false);
        onUserLocationChange(
          { lat: pos.coords.latitude, lng: pos.coords.longitude },
          `GPS (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`
        );
      },
      () => {
        setGpsLoading(false);
        setGpsError('Konum izni alınamadı. Adres arama kutusundan konum seçebilirsiniz.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [onUserLocationChange]);

  const googleMapsNavUrl = (() => {
    if (branches.length === 0) return '';
    const origin = `${userLocation.lat},${userLocation.lng}`;
    const dest = `${branches[branches.length - 1].location.lat},${branches[branches.length - 1].location.lng}`;
    const waypoints = branches
      .slice(0, -1)
      .map((b) => `${b.location.lat},${b.location.lng}`)
      .join('|');
    const modeMap: Record<TravelModeOption, string> = {
      DRIVING: 'driving',
      WALKING: 'walking',
      BICYCLING: 'bicycling',
    };
    const params = new URLSearchParams({
      api: '1',
      origin,
      destination: dest,
      travelmode: modeMap[travelMode],
    });
    if (waypoints) params.set('waypoints', waypoints);
    return `https://www.google.com/maps/dir/?${params.toString()}`;
  })();

  if (!MAPS_API_KEY) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 text-sm text-slate-600">
        Google Maps API anahtarı yapılandırılmamış. Lütfen Google Haritalar kurulumunu tamamlayın.
      </div>
    );
  }

  return (
    <APIProvider apiKey={MAPS_API_KEY} language={region.language} region={region.code.toLowerCase()}>
      <div className="space-y-4">
        {/* Location & Travel Mode Control Bar */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center">
            <LocationSearchInput
              regionCode={region.code}
              language={region.language}
              userLocation={userLocation}
              onLocationPicked={onUserLocationChange}
            />
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleUseGps}
                disabled={gpsLoading}
                className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-[#141619] text-white text-xs font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {gpsLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Compass className="w-4 h-4 text-amber-400" />
                )}
                Konumumu Kullan
              </button>
              <button
                type="button"
                onClick={() => setSearchTrigger((c) => c + 1)}
                className="inline-flex items-center justify-center h-11 w-11 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
                title="Rotayı Yenile"
                aria-label="Rotayı Yenile"
              >
                <RefreshCw className={`w-4 h-4 ${status.loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="text-xs text-slate-600 flex items-center gap-2 min-w-0">
              <span className="font-semibold text-[#141619] shrink-0">Başlangıç:</span>
              <span className="truncate">{locationLabel}</span>
              <span className="text-slate-400 font-mono-num shrink-0">({searchRadiusKm} km)</span>
              <button
                type="button"
                onClick={onOpenLocationPicker}
                className="text-amber-800 hover:text-[#141619] font-semibold underline decoration-dotted whitespace-nowrap shrink-0"
              >
                Konumu Değiştir
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              {(
                [
                  { id: 'DRIVING', label: 'Araç', icon: Car },
                  { id: 'WALKING', label: 'Yürüyüş', icon: Footprints },
                  { id: 'BICYCLING', label: 'Bisiklet', icon: Bike },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTravelMode(id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    travelMode === id
                      ? 'bg-white text-[#141619] shadow-xs'
                      : 'text-slate-600 hover:text-[#141619]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {gpsError && <p className="text-xs text-amber-700">{gpsError}</p>}
          {status.error && <p className="text-xs text-rose-600">{status.error}</p>}
        </div>

        {/* 2-Column Map + Stop Checklist Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl overflow-hidden relative">
            <div className="h-[420px] lg:h-[540px] w-full">
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={userLocation}
                defaultZoom={13}
                gestureHandling="greedy"
                streetViewControl={false}
                mapTypeControl={false}
                onClick={(ev: MapMouseEvent) => {
                  const latLng = ev.detail?.latLng;
                  if (!latLng) return;
                  onUserLocationChange(
                    { lat: latLng.lat, lng: latLng.lng },
                    `Harita Konumu (${latLng.lat.toFixed(4)}, ${latLng.lng.toFixed(4)})`
                  );
                }}
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                className="w-full h-full"
              >
                <MapRouteEngine
                  region={region}
                  userLocation={userLocation}
                  searchRadiusKm={searchRadiusKm}
                  storeGroups={storeGroups}
                  travelMode={travelMode}
                  searchTrigger={searchTrigger}
                  onBranchesChange={setBranches}
                  onRouteSummaryChange={setRouteSummary}
                  onStatusChange={setStatus}
                />
              </GoogleMap>
            </div>

            {status.loading && (
              <div className="absolute top-3 left-3 bg-white/95 backdrop-blur-xs border border-slate-200 rounded-xl px-3.5 py-2 flex items-center gap-2 text-xs font-semibold text-[#141619]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                En yakın şubeler ve rota hesaplanıyor...
              </div>
            )}
          </div>

          {/* Right Panel: Route Metrics & Ordered Store Stops */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div>
                <h3 className="text-base font-bold text-[#141619]">Alışveriş Rotası</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {branches.length > 0
                    ? `${branches.length} market durağı · En yakından uzağa sıralı`
                    : 'Sepetinizdeki en ucuz marketler burada rotalanır.'}
                </p>
              </div>

              {routeSummary && (
                <div className="grid grid-cols-2 gap-3 py-3 border-y border-slate-100">
                  <div>
                    <div className="text-xs text-slate-500">Toplam Mesafe</div>
                    <div className="text-xl font-bold font-mono-num text-[#141619] mt-0.5">
                      {formatDistance(routeSummary.distanceMeters)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Tahmini Süre</div>
                    <div className="text-xl font-bold font-mono-num text-emerald-700 mt-0.5">
                      {formatDuration(routeSummary.durationMillis)}
                    </div>
                  </div>
                </div>
              )}

              {branches.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500">
                  Sepette fiyat eşleşmesi olan market bulunduğunda en yakın şubeler otomatik haritada
                  işaretlenecektir.
                </div>
              ) : (
                <ol className="space-y-3">
                  {branches.map((branch, idx) => {
                    const leg = routeSummary?.legs[idx];
                    return (
                      <li
                        key={branch.placeId}
                        className="pb-3 border-b border-slate-100 last:border-b-0 last:pb-0"
                      >
                        <div className="flex items-start gap-3">
                          <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-mono-num font-bold flex items-center justify-center shrink-0 mt-0.5">
                            {idx + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-sm font-semibold text-[#141619] truncate">
                                {branch.displayName}
                              </span>
                              <span className="text-xs font-mono-num font-semibold text-[#141619] shrink-0">
                                {region.currencySymbol}
                                {branch.subtotal.toFixed(2)}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 truncate mt-0.5">
                              {branch.formattedAddress}
                            </p>
                            <div className="text-xs text-slate-500 mt-1 font-mono-num">
                              {branch.itemCount} ürün
                              {leg ? ` · ${formatDistance(leg.distanceMeters)} / ${formatDuration(leg.durationMillis)}` : ''}
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>

            {googleMapsNavUrl && (
              <a
                href={googleMapsNavUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Navigation className="w-4 h-4" />
                Google Haritalar&apos;da Başlat
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>
    </APIProvider>
  );
};
