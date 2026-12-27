import { Marker } from 'react-leaflet';
import L from 'leaflet';
import { MapLocationErrorBanner } from './overlays/MapLocationErrorBanner';
import { MapLocationEnableBanner } from './overlays/MapLocationEnableBanner';
import type { MapViewOptions } from '../MapView';
import type { MapWorkspace } from './useMapWorkspace';

type Props = {
  options: MapViewOptions;
  session: MapWorkspace;
};

export function MapLocationLayers({ options, session }: Props) {
  const { themeColor } = options;
  const { mapChromeTone, mapChromeContentSurface, mapInstance } = session;
  const { currentLocation, deviceHeading, hasLocationPermission, permissionStatus, isRequestingLocation,
    isSecureContext, locationError } = session.location;
  const { locatingActive, locationEnableDismissed, setLocationEnableDismissed, handleEnableLocation,
    dismissLocationError } = session.locationControls;

  return (
    <>
      {/* User Location Indicator - visual only; must not block long-press / map gestures */}
      {hasLocationPermission && currentLocation && mapInstance && (
        <Marker
          position={[currentLocation.lat, currentLocation.lng]}
          interactive={false}
          keyboard={false}
          icon={L.divIcon({
            className: 'user-location-marker',
            html: `<div style="
              position: relative;
              width: 48px;
              height: 48px;
            ">
              <!-- Rounded direction triangle; rotates around the location dot. -->
              <div style="
                position: absolute;
                top: 0;
                left: 0;
                width: 48px;
                height: 48px;
                transform: rotate(${deviceHeading || 0}deg);
                transform-origin: 24px 24px;
                transition: transform 0.15s ease-out;
              ">
                <svg
                  width="16"
                  height="17"
                  viewBox="0 0 16 17"
                  aria-hidden="true"
                  style="position:absolute;left:16px;top:1px;overflow:visible;filter:drop-shadow(0 1px 1.5px rgba(0,0,0,0.2));"
                >
                  <path
                    fill="${themeColor}"
                    d="M7.02 2.08C7.45 1.16 8.55 1.16 8.98 2.08L15.06 14.08C15.58 15.12 14.65 16.25 13.54 15.9L8.42 14.3C8.15 14.22 7.85 14.22 7.58 14.3L2.46 15.9C1.35 16.25.42 15.12.94 14.08L7.02 2.08Z"
                  />
                </svg>
              </div>

              <!-- Center dot (12px radius) -->
              <div style="
                position: absolute;
                top: 18px;
                left: 18px;
                width: 12px;
                height: 12px;
                background-color: ${themeColor};
                border: 2px solid white;
                border-radius: 50%;
                box-shadow: 0 2px 4px rgba(0,0,0,0.3);
              "></div>
            </div>`,
            iconSize: [48, 48],
            iconAnchor: [24, 24]
          })}
          zIndexOffset={1000}
        />
      )}

      <MapLocationEnableBanner
        // `unknown` / `prompt` 时不抢在浏览器原生权限框前弹应用内窗口；
        // 用户点定位、新建或拍照时会直接触发浏览器授权。仅明确拒绝或不安全环境才提示原因。
        visible={(permissionStatus === 'denied' || !isSecureContext) && !locationEnableDismissed && !locationError}
        isRequesting={isRequestingLocation || locatingActive}
        insecureContext={!isSecureContext}
        themeColor={themeColor}
        chromeSurfaceStyle={mapChromeContentSurface}
        chromeAppearance={mapChromeTone}
        onEnable={handleEnableLocation}
        onDismiss={() => setLocationEnableDismissed(true)}
      />

      <MapLocationErrorBanner
        locationError={locationError}
        isLocating={locatingActive || isRequestingLocation}
        themeColor={themeColor}
        chromeSurfaceStyle={mapChromeContentSurface}
        chromeAppearance={mapChromeTone}
        onRetry={handleEnableLocation}
        onClose={dismissLocationError}
      />

    </>
  );
}
