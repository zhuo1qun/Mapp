import { Marker, GeoJSON } from 'react-leaflet';
import L from 'leaflet';
import { MapCenterHandler } from './MapCenterHandler';
import type { MapViewOptions } from '../MapView';
import type { MapWorkspace } from './useMapWorkspace';

type Props = {
  options: MapViewOptions;
  session: MapWorkspace;
};

export function MapPositionLayers({ options, session }: Props) {
  const { themeColor, borderGeoJSON } = options;
  const { defaultCenter, initialMapPosition } = session;
  const { pendingPlaceNote, handleConvertPendingToNote } = session.borderSearchState;

  return (
    <>
      {pendingPlaceNote && (
        <Marker
          position={[pendingPlaceNote.lat, pendingPlaceNote.lng]}
          icon={L.divIcon({
            className: 'custom-pending-marker',
            html: `
              <div class="flex flex-col items-center">
                <div style="
                  background-color: white;
                  padding: 6px 12px;
                  border-radius: 12px;
                  box-shadow: 0 4px 15px rgba(0,0,0,0.15);
                  border: 2px solid ${themeColor};
                  white-space: nowrap;
                  font-size: 14px;
                  font-weight: 600;
                  color: #1f2937;
                  cursor: pointer;
                  animation: bounce-in 0.3s ease-out;
                ">
                  ${pendingPlaceNote.name}
                </div>
                <div style="
                  width: 0;
                  height: 0;
                  border-left: 6px solid transparent;
                  border-right: 6px solid transparent;
                  border-top: 6px solid ${themeColor};
                "></div>
              </div>
              <style>
                @keyframes bounce-in {
                  0% { transform: scale(0.3); opacity: 0; }
                  70% { transform: scale(1.05); opacity: 1; }
                  100% { transform: scale(1); }
                }
              </style>
            `,
            iconSize: [120, 40],
            iconAnchor: [60, 40]
          })}
          eventHandlers={{
            click: (e) => {
              L.DomEvent.stopPropagation(e);
              handleConvertPendingToNote();
            }
          }}
        />
      )}

      {borderGeoJSON && (
        <GeoJSON
          data={borderGeoJSON}
          style={{
            color: themeColor,
            weight: 3,
            opacity: 0.8,
            fill: false,
            fillOpacity: 0,
            dashArray: '5, 10'
          }}
        />
      )}

      <MapCenterHandler
        center={initialMapPosition?.center || defaultCenter}
        zoom={initialMapPosition?.zoom ?? 16}
        allowLateCenterUpdate={false}
        lateCenter={null}
        lateZoom={16}
      />

    </>
  );
}
