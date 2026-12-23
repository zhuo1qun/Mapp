import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';

export function useMapDisplayControls() {
  const [showTextLabels, setShowTextLabels] = useState(false);
  const [showMapMedia, setShowMapMedia] = useState(true);
  const [showMapScale, setShowMapScale] = useState(true);
  // Pin size control
  const [pinSize, setPinSize] = useState(1.0); // Scale factor for pin size
  // 媒体型点位独立于普通泪滴图钉，默认以更易辨识的 96px 缩略图呈现。
  const [imageSize, setImageSize] = useState(1.0);
  // Label size control (independent)
  const [labelSize, setLabelSize] = useState(1.0);

  // Cluster threshold control
  const [clusterThreshold, setClusterThreshold] = useState(40); // Distance threshold for clustering

  return {
    showTextLabels, setShowTextLabels, showMapMedia, setShowMapMedia, showMapScale, setShowMapScale,
    pinSize, setPinSize, imageSize, setImageSize, labelSize, setLabelSize, clusterThreshold, setClusterThreshold
  };
}

export function useMapLabelShortcut(isEditorOpen: boolean, setShowTextLabels: Dispatch<SetStateAction<boolean>>) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't toggle if user is typing in an input or textarea
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target as HTMLElement).isContentEditable
      ) {
        return;
      }

      if (e.key.toLowerCase() === 't' && !isEditorOpen) {
        setShowTextLabels(prev => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isEditorOpen, setShowTextLabels]);
}
