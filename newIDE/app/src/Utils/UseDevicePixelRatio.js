// @flow
import * as React from 'react';

const getDevicePixelRatio = (): number =>
  typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

/**
 * Return the number of screen pixels for a CSS pixel, kept up to date when
 * it changes (the page is zoomed, or the window is moved to another screen).
 */
const useDevicePixelRatio = (): number => {
  const [devicePixelRatio, setDevicePixelRatio] = React.useState<number>(
    getDevicePixelRatio
  );

  React.useEffect(
    () => {
      if (typeof window === 'undefined') return;
      const updateDevicePixelRatio = () =>
        setDevicePixelRatio(getDevicePixelRatio());
      // This query only matches the current ratio: it changes as soon as the
      // ratio changes, and is then replaced by a query for the new ratio.
      const mediaQueryList = window.matchMedia
        ? window.matchMedia(`(resolution: ${devicePixelRatio}dppx)`)
        : null;
      if (mediaQueryList)
        mediaQueryList.addEventListener('change', updateDevicePixelRatio);
      // Zooming or moving the window to another screen also resizes the
      // window (in CSS pixels): listen to it too, in case the query is not
      // notified (like when the ratio is emulated by the browser developer tools).
      window.addEventListener('resize', updateDevicePixelRatio);
      // In case the ratio changed before the query was made.
      updateDevicePixelRatio();
      return () => {
        if (mediaQueryList)
          mediaQueryList.removeEventListener('change', updateDevicePixelRatio);
        window.removeEventListener('resize', updateDevicePixelRatio);
      };
    },
    [devicePixelRatio]
  );

  return devicePixelRatio;
};

export default useDevicePixelRatio;
