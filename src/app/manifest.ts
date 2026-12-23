import type { MetadataRoute } from 'next';
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Pinpoint', short_name: 'Pinpoint', description: 'Golf shot dispersion and course strategy.', start_url: '/', display: 'standalone',
    background_color: '#f3eddf', theme_color: '#123324', icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}
