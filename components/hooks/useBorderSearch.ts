import { useMessages } from '../../utils/i18n';
import { mapMotionOptions } from '../../utils/map/mapMotion';
import { useState, useCallback } from 'react';
import type { Map as LeafletMap } from 'leaflet';
import L from 'leaflet';
import type { Note } from '../../types';
import {
  fetchBoundaryGeoJSON,
  searchNominatim,
  type NominatimResult
} from '../../utils/map/overpass';
import { generateId } from '../../utils';
import { moveNoteToBoardUnplaced } from '../../utils/note/notePlacement';

interface UseBorderSearchProps {
  mapInstance: LeafletMap | null;
  notes: Note[];
  onAddNote: (note: Note) => void;
  setBorderGeoJSON: ((data: any) => void) | undefined;
  setShowBorderPanel: ((show: boolean) => void) | undefined;
}

function mapViewbox(mapInstance: LeafletMap | null): string | undefined {
  if (!mapInstance) return undefined;
  try {
    const b = mapInstance.getBounds();
    // Nominatim: left,top,right,bottom = west,north,east,south
    return `${b.getWest()},${b.getNorth()},${b.getEast()},${b.getSouth()}`;
  } catch {
    return undefined;
  }
}

export function useBorderSearch({
  mapInstance,
  notes,
  onAddNote,
  setBorderGeoJSON,
  setShowBorderPanel
}: UseBorderSearchProps) {
  const msg = useMessages();
  const [borderSearchQuery, setBorderSearchQuery] = useState('');
  const [borderSearchResults, setBorderSearchResults] = useState<NominatimResult[]>([]);
  const [isSearchingBorder, setIsSearchingBorder] = useState(false);
  const [borderSearchError, setBorderSearchError] = useState<string | null>(null);
  const [borderSearchMode, setBorderSearchMode] = useState<'region' | 'place'>('region');
  const [pendingPlaceNote, setPendingPlaceNote] = useState<{
    lat: number;
    lng: number;
    name: string;
  } | null>(null);

  const handleBorderSearch = useCallback(async () => {
    if (!borderSearchQuery.trim()) return;

    setIsSearchingBorder(true);
    setBorderSearchError(null);
    setBorderSearchResults([]);

    try {
      const results = await searchNominatim({
        q: borderSearchQuery.trim(),
        mode: borderSearchMode,
        limit: 15,
        viewbox: mapViewbox(mapInstance),
        // 不强制 bounded：当前视野优先，仍允许全球结果
        bounded: false
      });

      // “画边界”只能使用能返回几何轮廓的 relation / way。Nominatim 的
      // settlement 结果里仍可能混入 node；不能让它在此模式下变成建点操作。
      const drawableResults =
        borderSearchMode === 'region'
          ? results.filter((result) => result.osm_type !== 'node')
          : results;

      if (drawableResults.length === 0) {
        setBorderSearchError(
          borderSearchMode === 'region'
            ? '未找到可绘制边界的结果；请选择区域、道路或行政区。'
            : '未找到匹配结果'
        );
      } else {
        setBorderSearchResults(drawableResults);
      }
    } catch (err) {
      console.error('Search failed:', err);
      setBorderSearchError('检索失败，请重试');
    } finally {
      setIsSearchingBorder(false);
    }
  }, [borderSearchQuery, borderSearchMode, mapInstance]);

  const handleSelectBorder = useCallback(
    async (result: NominatimResult) => {
      setIsSearchingBorder(true);
      setBorderSearchError(null);
      try {
        if (borderSearchMode === 'place') {
          const lat = parseFloat(result.lat);
          const lon = parseFloat(result.lon);
          const placeName = result.display_name.split(',')[0];

          if (mapInstance) {
            mapInstance.flyTo([lat, lon], 17, mapMotionOptions(1.5));
          }

          const isDuplicate = notes.some(
            (n) =>
              Math.abs(n.coords.lat - lat) < 0.0001 && Math.abs(n.coords.lng - lon) < 0.0001
          );

          if (!isDuplicate) {
            setPendingPlaceNote({ lat, lng: lon, name: placeName });
          }
          if (setShowBorderPanel) setShowBorderPanel(false);
          setBorderSearchResults([]);
          setBorderSearchQuery('');
          return;
        }

        // 结果列表已过滤 node；这里保留保护，避免异步状态或未来调用方误把点位传入。
        if (result.osm_type === 'node') {
          setBorderSearchError('该结果是地点点位，不能绘制边界。请改用“找地点”。');
          return;
        }

        const geojson = await fetchBoundaryGeoJSON(result.osm_id, result.osm_type);
        if (!geojson) {
          setBorderSearchError('无法获取详情');
          return;
        }
        if (setBorderGeoJSON) {
          setBorderGeoJSON(geojson);
        }

        if (mapInstance) {
          const layer = L.geoJSON(geojson as any);
          mapInstance.fitBounds(layer.getBounds(), { padding: [20, 20], ...mapMotionOptions(1.5) });
        }

        if (setShowBorderPanel) setShowBorderPanel(false);
        setBorderSearchResults([]);
        setBorderSearchQuery('');
      } catch (err) {
        console.error('Search interaction failed:', err);
        setBorderSearchError('无法获取详情');
      } finally {
        setIsSearchingBorder(false);
      }
    },
    [borderSearchMode, mapInstance, notes, setBorderGeoJSON, setShowBorderPanel]
  );

  const handleConvertPendingToNote = useCallback(() => {
    if (!pendingPlaceNote) return;

    const newNote = moveNoteToBoardUnplaced({
      id: generateId(),
      coords: { lat: pendingPlaceNote.lat, lng: pendingPlaceNote.lng },
      text: pendingPlaceNote.name,
      emoji: '📍',
      fontSize: 3,
      images: [],
      tags: [],
      variant: 'standard',
      createdAt: Date.now(),
      boardX: 0,
      boardY: 0
    } as Note, Date.now());

    onAddNote(newNote);
    setPendingPlaceNote(null);
  }, [pendingPlaceNote, onAddNote]);

  const handleCopyBorder = useCallback(async (borderGeoJSON: any) => {
    if (!borderGeoJSON) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(borderGeoJSON));
      alert(msg('已复制边界 GeoJSON'));
    } catch (err) {
      console.error('Failed to copy border:', err);
      alert(msg('复制边界失败'));
    }
  }, [msg]);

  return {
    borderSearchQuery,
    setBorderSearchQuery,
    borderSearchResults,
    borderSearchError: borderSearchError && msg(borderSearchError),
    isSearchingBorder,
    borderSearchMode,
    setBorderSearchMode,
    pendingPlaceNote,
    setPendingPlaceNote,
    handleBorderSearch,
    handleSelectBorder,
    handleConvertPendingToNote,
    handleCopyBorder
  };
}
