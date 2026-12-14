'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  type MapMouseEvent,
} from '@vis.gl/react-google-maps';
import { Crosshair, Loader2, MapPin, Globe } from 'lucide-react';

export interface DetectedLocationPayload {
  countryCode: string;
  countryName: string;
  region: string;
}

export interface GoogleMapsLocationPickerProps {
  countryCode: string;
  region: string;
  onLocationDetected: (loc: DetectedLocationPayload) => void;
  compact?: boolean;
}

const COUNTRY_DEFAULT_CENTERS: Record<string, { lat: number; lng: number; zoom: number }> = {
  US: { lat: 39.8283, lng: -98.5795, zoom: 3 },
  GB: { lat: 54.5, lng: -2.5, zoom: 5 },
  DE: { lat: 51.1657, lng: 10.4515, zoom: 5 },
  FR: { lat: 46.2276, lng: 2.2137, zoom: 5 },
  ES: { lat: 40.4637, lng: -3.7492, zoom: 5 },
  IT: { lat: 41.8719, lng: 12.5674, zoom: 5 },
  PL: { lat: 51.9194, lng: 19.1451, zoom: 5 },
  UA: { lat: 48.3794, lng: 31.1656, zoom: 5 },
  RU: { lat: 55.7558, lng: 37.6173, zoom: 4 },
  KZ: { lat: 48.0196, lng: 66.9237, zoom: 4 },
  CA: { lat: 56.1304, lng: -106.3468, zoom: 3 },
  JP: { lat: 36.2048, lng: 138.2529, zoom: 5 },
  KR: { lat: 35.9078, lng: 127.7669, zoom: 6 },
  BR: { lat: -14.235, lng: -51.9253, zoom: 4 },
  AU: { lat: -25.2744, lng: 133.7751, zoom: 4 },
};

const DEFAULT_WORLD_CENTER = { lat: 48.8566, lng: 10.3522 };

function CameraController({
  target,
  zoom,
}: {
  target: { lat: number; lng: number } | null;
  zoom: number;
}) {
  const map = useMap();
  const targetLat = target?.lat ?? null;
  const targetLng = target?.lng ?? null;

  useEffect(() => {
    if (!map || targetLat === null || targetLng === null) return;
    map.panTo({ lat: targetLat, lng: targetLng });
    map.setZoom(zoom);
  }, [map, targetLat, targetLng, zoom]);

  return null;
}

export function GoogleMapsLocationPicker({
  countryCode,
  region,
  onLocationDetected,
  compact = false,
}: GoogleMapsLocationPickerProps) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '';
  const [pinPos, setPinPos] = useState<{ lat: number; lng: number } | null>(null);
  const [cameraTarget, setCameraTarget] = useState<{ lat: number; lng: number } | null>(null);
  const [cameraZoom, setCameraZoom] = useState<number>(4);
  const [isLocating, setIsLocating] = useState(false);
  const [isResolving, setIsResolving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Gently pan map when user manually picks a country from the dropdown
  useEffect(() => {
    if (!countryCode || pinPos) return;
    const preset = COUNTRY_DEFAULT_CENTERS[countryCode.toUpperCase()];
    if (preset) {
      setCameraTarget({ lat: preset.lat, lng: preset.lng });
      setCameraZoom(preset.zoom);
    }
  }, [countryCode, pinPos]);

  const reverseGeocodeCoords = useCallback(
    async (lat: number, lng: number) => {
      setIsResolving(true);
      setErrorMessage(null);
      setStatusMessage('Resolving country & region via Google Maps...');

      try {
        const res = await fetch(
          `/api/maps/reverse-geocode?lat=${encodeURIComponent(lat.toFixed(5))}&lng=${encodeURIComponent(lng.toFixed(5))}`,
          { credentials: 'same-origin' }
        );
        const json = await res.json().catch(() => null);

        if (res.status === 429 || json?.quotaExceeded) {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setErrorMessage('Google Maps daily quota reached. You can still select your country manually.');
          setStatusMessage(null);
          return;
        }

        if (!res.ok || !json?.data) {
          setErrorMessage(json?.error || 'Could not detect country for this spot. Try clicking on land.');
          setStatusMessage(null);
          return;
        }

        const { countryCode: code, countryName, region: detectedRegion, formattedArea } = json.data as {
          countryCode: string;
          countryName: string;
          region: string;
          formattedArea: string;
        };

        onLocationDetected({
          countryCode: code || '',
          countryName: countryName || '',
          region: detectedRegion || '',
        });
        setStatusMessage(
          formattedArea ? `Detected: ${formattedArea}` : 'Location updated.'
        );
      } catch {
        setErrorMessage('Unable to reach Google Maps right now. Select your country manually below.');
        setStatusMessage(null);
      } finally {
        setIsResolving(false);
      }
    },
    [onLocationDetected]
  );

  const handleDetectMyLocation = () => {
    setErrorMessage(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrorMessage('Browser geolocation is unavailable. Click anywhere on the map or pick a country below.');
      return;
    }

    setIsLocating(true);
    setStatusMessage('Requesting device location...');

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const coords = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };
        setIsLocating(false);
        setPinPos(coords);
        setCameraTarget(coords);
        setCameraZoom(8);
        void reverseGeocodeCoords(coords.lat, coords.lng);
      },
      (geoErr) => {
        setIsLocating(false);
        setStatusMessage(null);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setErrorMessage('Location permission was declined. Click any region on the map or select manually.');
        } else {
          setErrorMessage('Could not get GPS signal. Click any region on the map or select manually.');
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  };

  const handleMapClick = (ev: MapMouseEvent) => {
    const latLng = ev.detail?.latLng;
    if (!latLng) return;
    const coords = { lat: latLng.lat, lng: latLng.lng };
    setPinPos(coords);
    setCameraTarget(coords);
    setCameraZoom((prev) => (prev < 6 ? 6 : prev));
    void reverseGeocodeCoords(coords.lat, coords.lng);
  };

  const busy = isLocating || isResolving;

  return (
    <div className="space-y-3">
      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-muted min-w-0">
          <Globe size={14} className="text-accent shrink-0" />
          <span className="truncate">
            {region && countryCode
              ? `${region} · ${countryCode}`
              : countryCode
              ? `Country: ${countryCode}`
              : 'Tap the map or detect your approximate area'}
          </span>
        </div>

        <button
          type="button"
          onClick={handleDetectMyLocation}
          disabled={busy}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-surface-2 hover:bg-line border border-line-strong text-xs font-semibold text-ink transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {busy ? (
            <Loader2 size={13} className="animate-spin text-accent" />
          ) : (
            <Crosshair size={13} className="text-accent" />
          )}
          <span>{isLocating ? 'Locating...' : isResolving ? 'Detecting...' : 'Detect with Google Maps'}</span>
        </button>
      </div>

      {/* Interactive Google Map Canvas (explicit height prevents CF2 collapse) */}
      {apiKey ? (
        <div
          className={`relative w-full ${
            compact ? 'h-44' : 'h-48 sm:h-52'
          } rounded-xl overflow-hidden border border-line bg-surface-2`}
        >
          <APIProvider apiKey={apiKey} language="en">
            <GoogleMap
              mapId="DEMO_MAP_ID"
              defaultCenter={DEFAULT_WORLD_CENTER}
              defaultZoom={3}
              gestureHandling="greedy"
              disableDefaultUI={true}
              zoomControl={true}
              colorScheme="DARK"
              onClick={handleMapClick}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              className="w-full h-full"
            >
              <CameraController target={cameraTarget} zoom={cameraZoom} />
              {pinPos && (
                <AdvancedMarker position={pinPos} title="Selected approximate region">
                  <Pin
                    background="#c4a574"
                    borderColor="#2a1f0c"
                    glyphColor="#2a1f0c"
                  />
                </AdvancedMarker>
              )}
            </GoogleMap>
          </APIProvider>

          {!pinPos && (
            <div className="pointer-events-none absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-md bg-bg/85 backdrop-blur-xs border border-line text-[11px] text-muted flex items-center gap-1.5">
              <MapPin size={12} className="text-accent shrink-0" />
              <span>Click anywhere on the map to pick your country</span>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-line bg-surface-2 px-4 py-3 text-xs text-muted">
          Interactive map preview unavailable — select your country and region manually below.
        </div>
      )}

      {/* Status / Error feedback */}
      {statusMessage && !errorMessage && (
        <p className="text-xs text-accent-soft font-medium">{statusMessage}</p>
      )}
      {errorMessage && (
        <p className="text-xs text-danger font-medium">{errorMessage}</p>
      )}
    </div>
  );
}

export default GoogleMapsLocationPicker;
