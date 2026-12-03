/**
 * Render budget for the 3D view. Phones / tablets (touch or narrow screens) get a cheaper
 * profile: lower pixel ratio, no MSAA and small shadow maps, so the WebView stays smooth.
 */
export interface RenderProfile {
  isMobile: boolean;
  antialias: boolean;
  /** Upper limit for renderer.setPixelRatio */
  maxPixelRatio: number;
  /** Key-light shadow map edge length in pixels */
  shadowMapSize: number;
}

export function isMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 768 || 'ontouchstart' in window;
}

export function getRenderProfile(): RenderProfile {
  const isMobile = isMobileDevice();
  return {
    isMobile,
    antialias: !isMobile,
    maxPixelRatio: isMobile ? 1.25 : 2,
    shadowMapSize: isMobile ? 512 : 2048,
  };
}
