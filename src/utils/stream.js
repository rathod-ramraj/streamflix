import { API_PREFIX } from './config';

/** Build stream provider URLs (mirrors backend logic) */
export function getStreamUrls(movie, season, episode) {
  const { imdbId, tmdbId, type } = movie;
  if (type === 'tv' && season && episode) {
    return [
      { name: '111movies', label: '111movies — Default • Ads free', url: `https://111movies.net/tv/${imdbId}/${season}/${episode}` },
      { name: 'vidup', label: 'VidUp — Auto play', url: `https://vidup.to/tv/${imdbId}/${season}/${episode}?autoPlay=true` },
      { name: 'vidlink', label: 'VidLink Pro', url: `https://vidlink.pro/tv/${tmdbId}/${season}/${episode}` },
      { name: 'videasy', label: 'Videasy Player', url: `https://player.videasy.net/tv/${tmdbId}/${season}/${episode}` },
    ];
  }
  return [
    { name: '111movies', label: '111movies — Default • Ads free', url: `https://111movies.net/movie/${imdbId}` },
    { name: 'vidup', label: 'VidUp — Auto play', url: `https://vidup.to/movie/${imdbId}?autoPlay=true` },
    { name: 'vidlink', label: 'VidLink Pro', url: `https://vidlink.pro/movie/${tmdbId}` },
    { name: 'videasy', label: 'Videasy Player', url: `https://player.videasy.net/movie/${tmdbId}` },
  ];
}

/** Proxy embed through backend for restricted networks */
export function proxiedEmbedUrl(providerUrl) {
  return `${API_PREFIX}/embed?url=${encodeURIComponent(providerUrl)}`;
}
