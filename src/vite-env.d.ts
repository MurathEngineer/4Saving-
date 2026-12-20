/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare namespace google {
  namespace maps {
    interface LatLngLiteral {
      lat: number;
      lng: number;
    }

    interface LatLng {
      lat(): number;
      lng(): number;
    }

    interface LatLngBounds {
      getNorthEast(): LatLng;
      getSouthWest(): LatLng;
    }

    interface PolylineOptions {
      strokeColor?: string;
      strokeWeight?: number;
      strokeOpacity?: number;
    }

    interface Polyline {
      setOptions(options: PolylineOptions): void;
      setMap(map: unknown | null): void;
      getMap(): unknown | null;
    }

    namespace places {
      class AutocompleteSessionToken {}

      interface PlacePrediction {
        placeId?: string;
        text: { text: string };
        toPlace(): Place;
      }

      interface AutocompleteSuggestion {
        placePrediction?: PlacePrediction;
      }

      interface Place {
        id?: string;
        displayName?: string;
        formattedAddress?: string;
        location?: LatLng;
        viewport?: LatLngBounds;
        fetchFields(options: { fields: string[] }): Promise<void>;
      }
    }

    namespace routes {
      interface ComputeRoutesRequest {
        origin: string | LatLngLiteral;
        destination: string | LatLngLiteral;
        intermediates?: Array<{ location: string | LatLngLiteral; via?: boolean }>;
        travelMode: 'DRIVING' | 'WALKING' | 'BICYCLING' | 'TRANSIT' | 'TWO_WHEELER';
        fields: string[];
      }

      interface RouteLeg {
        distanceMeters?: number;
        durationMillis?: number;
      }

      interface RouteResult {
        distanceMeters?: number;
        durationMillis?: number;
        viewport?: LatLngBounds;
        legs?: RouteLeg[];
        createPolylines(): Polyline[];
      }
    }
  }
}
