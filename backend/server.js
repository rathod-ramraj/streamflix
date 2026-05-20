import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import {
  searchOmdbAll,
  fetchOmdbById,
  findTmdbByImdb,
  getTmdbTvSeasons,
  enrichMoviesPosters,
  enrichPoster,
  searchLocalCatalog,
  mergeSearchResults,
  PLACEHOLDER,
} from './omdbService.js';
import { searchImdbApi, fetchImdbApiById } from './imdbApiService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const app = express();
const PORT = process.env.PORT || 3001;
const TMDB_API_KEY = process.env.TMDB_API_KEY || '';
const OMDB_API_KEY = process.env.OMDB_API_KEY || '';

const moviesPath = path.join(__dirname, 'movies.json');
let movies = [];

function loadMovies() {
  movies = JSON.parse(fs.readFileSync(moviesPath, 'utf-8'));
}

loadMovies();

const FRONTEND_URL = (process.env.FRONTEND_URL || '').replace(/\/$/, '');
const allowedOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  FRONTEND_URL,
].filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      if (/^https:\/\/[\w-]+\.vercel\.app$/.test(origin)) return callback(null, true);
      callback(null, false);
    },
    credentials: true,
  }),
);
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'streamflix-api' });
});

const ALLOWED_HOSTS = [
  '111movies.net',
  'vidup.to',
  'vidlink.pro',
  'player.videasy.net',
];

function getStreamUrls(movie, season, episode) {
  const { imdbId, tmdbId, type } = movie;
  if (type === 'tv' && season && episode) {
    return [
      { name: '111movies', label: '111movies — Default • Ads free', url: `https://111movies.net/tv/${imdbId}/${season}/${episode}` },
      { name: 'vidup', label: 'VidUp — Auto play', url: `https://vidup.to/tv/${imdbId}/${season}/${episode}?autoPlay=true` },
      { name: 'vidlink', label: 'VidLink Pro', url: `https://vidlink.pro/tv/${tmdbId || imdbId}/${season}/${episode}` },
      { name: 'videasy', label: 'Videasy Player', url: `https://player.videasy.net/tv/${tmdbId || imdbId}/${season}/${episode}` },
    ];
  }
  return [
    { name: '111movies', label: '111movies — Default • Ads free', url: `https://111movies.net/movie/${imdbId}` },
    { name: 'vidup', label: 'VidUp — Auto play', url: `https://vidup.to/movie/${imdbId}?autoPlay=true` },
    { name: 'vidlink', label: 'VidLink Pro', url: `https://vidlink.pro/movie/${tmdbId || imdbId}` },
    { name: 'videasy', label: 'Videasy Player', url: `https://player.videasy.net/movie/${tmdbId || imdbId}` },
  ];
}

function findLocalMovie(id) {
  return movies.find(
    (m) =>
      m.imdbId === id ||
      String(m.tmdbId) === String(id) ||
      m.title.toLowerCase() === String(id).toLowerCase()
  );
}

/** Resolve movie from catalog, imdbapi, OMDb, or TMDB */
async function resolveMovie(id) {
  const local = findLocalMovie(id);
  if (local) return local;

  if (id?.startsWith('tt')) {
    const fromImdbApi = await fetchImdbApiById(id);
    if (fromImdbApi) {
      if (TMDB_API_KEY && fromImdbApi.type === 'tv' && !fromImdbApi.tmdbId) {
        const tmdb = await findTmdbByImdb(TMDB_API_KEY, id, 'tv');
        if (tmdb) {
          const tvInfo = await getTmdbTvSeasons(TMDB_API_KEY, tmdb.tmdbId);
          return {
            ...fromImdbApi,
            tmdbId: tmdb.tmdbId,
            seasons: tvInfo?.seasons || fromImdbApi.seasons,
            poster: fromImdbApi.poster || tmdb.poster,
          };
        }
      }
      return fromImdbApi;
    }
  }

  if (id?.startsWith('tt') && OMDB_API_KEY) {
    let movie = await fetchOmdbById(OMDB_API_KEY, id);
    if (!movie) return null;

    const tmdb = await findTmdbByImdb(TMDB_API_KEY, id);
    if (tmdb) {
      movie = { ...movie, tmdbId: tmdb.tmdbId, type: movie.type || tmdb.type };
      if (tmdb.type === 'tv') {
        const tvInfo = await getTmdbTvSeasons(TMDB_API_KEY, tmdb.tmdbId);
        if (tvInfo) movie = { ...movie, seasons: tvInfo.seasons, poster: movie.poster || tvInfo.poster };
      }
      if (!movie.poster || movie.poster === 'N/A') {
        movie = await enrichPoster(TMDB_API_KEY, movie);
      }
    }
    return movie;
  }

  return null;
}

/** Fast search: local + imdbapi.dev (+ OMDb fallback when relevance is low) */
app.get('/api/search', async (req, res) => {
  const q = (req.query.q || '').trim();
  const maxPages = Math.min(parseInt(req.query.pages, 10) || 10, 15);

  if (!q) return res.json({ results: [], total: 0 });

  try {
    const localHits = searchLocalCatalog(movies, q);

    const [imdbSettled, omdbSettled] = await Promise.allSettled([
      searchImdbApi(q),
      OMDB_API_KEY ? searchOmdbAll(OMDB_API_KEY, q, maxPages) : Promise.resolve([]),
    ]);

    const imdbHits =
      imdbSettled.status === 'fulfilled'
        ? imdbSettled.value.results || []
        : [];
    const omdbHits =
      omdbSettled.status === 'fulfilled' ? omdbSettled.value : [];

    if (imdbSettled.status === 'rejected') {
      console.warn('[search] imdbapi:', imdbSettled.reason?.message);
    }
    if (omdbSettled.status === 'rejected') {
      console.warn('[search] omdb:', omdbSettled.reason?.message);
    }

    const remoteHits = mergeSearchResults([], [...imdbHits, ...omdbHits], q);
    const merged = mergeSearchResults(localHits, remoteHits, q);
    res.json({
      results: merged,
      total: merged.length,
      source: 'all',
      counts: { local: localHits.length, imdbapi: imdbHits.length, omdb: omdbHits.length },
    });
  } catch (err) {
    console.error('[search]', err);
    res.status(500).json({ results: [], total: 0, error: 'Search failed' });
  }
});

/** Legacy array response for older clients */
app.get('/api/movies', (_req, res) => {
  res.json(movies);
});

app.get('/api/movie/:id', async (req, res) => {
  const movie = await resolveMovie(req.params.id);
  if (!movie) return res.status(404).json({ error: 'Movie not found' });
  res.json(movie);
});

app.get('/api/stream/:id', async (req, res) => {
  const movie = await resolveMovie(req.params.id);
  if (!movie) return res.status(404).json({ error: 'Movie not found' });
  const season = req.query.season ? parseInt(req.query.season, 10) : null;
  const episode = req.query.episode ? parseInt(req.query.episode, 10) : null;
  res.json({
    movie,
    providers: getStreamUrls(movie, season, episode),
  });
});

app.get('/api/rows', (_req, res) => {
  const byTitle = (titles) =>
    titles.map((t) => movies.find((m) => m.title === t)).filter(Boolean);

  const tvShows = movies.filter((m) => m.type === 'tv');
  const featureFilms = movies.filter((m) => m.type === 'movie');

  res.json([
    { id: 'trending', title: 'Trending Now', movies: movies.slice(0, 10) },
    { id: 'movies', title: 'Popular Movies', movies: featureFilms.slice(0, 12) },
    { id: 'tv', title: 'Binge-Worthy Series', movies: tvShows.slice(0, 12) },
    { id: 'action', title: 'Action & Thrillers', movies: byTitle(['John Wick: Chapter 4', 'Top Gun: Maverick', 'Mission: Impossible - Dead Reckoning', 'The Dark Knight', 'Gladiator']) },
    { id: 'drama', title: 'Award-Winning Drama', movies: byTitle(['Oppenheimer', 'Killers of the Flower Moon', 'Poor Things', 'The Shawshank Redemption', 'Parasite']) },
    { id: 'scifi', title: 'Sci-Fi Universe', movies: byTitle(['Dune: Part Two', 'Interstellar', 'Inception', 'Avatar: The Way of Water', 'The Creator', 'Nope']) },
    { id: 'comedy', title: 'Comedy Gold', movies: byTitle(['Barbie', 'Scary Movie', 'Everything Everywhere All at Once', 'The Menu']) },
    { id: 'international', title: 'World Cinema', movies: byTitle(['Parasite', 'RRR', 'Squid Game', 'Money Heist']) },
  ]);
});

function estimateEpisodeCount(fallbackMovie, seasonNum, seasonMeta) {
  if (seasonMeta?.episodeCount) return seasonMeta.episodeCount;
  if (fallbackMovie?.episodes && fallbackMovie?.seasons) {
    return Math.max(1, Math.ceil(fallbackMovie.episodes / fallbackMovie.seasons));
  }
  return fallbackMovie?.episodesPerSeason || 10;
}

async function fetchSeasonEpisodes(tmdbId, seasonNum, fallbackMovie, seasonMeta) {
  const defaultCount = estimateEpisodeCount(fallbackMovie, seasonNum, seasonMeta);

  const fallback = (count = defaultCount) =>
    Array.from({ length: count }, (_, i) => ({
      episode: i + 1,
      name: `S${seasonNum}E${i + 1}`,
      overview: fallbackMovie?.plot || `Season ${seasonNum}, episode ${i + 1}`,
      runtime: 45,
      still: fallbackMovie?.poster || PLACEHOLDER,
    }));

  if (!TMDB_API_KEY || !tmdbId) return fallback(defaultCount);

  try {
    const url = `https://api.themoviedb.org/3/tv/${tmdbId}/season/${seasonNum}?api_key=${TMDB_API_KEY}`;
    const response = await fetch(url);
    const data = await response.json();

    if (data.success === false || !data.episodes?.length) {
      return fallback(data.episodes?.length || 8);
    }

    return data.episodes.map((ep) => ({
      episode: ep.episode_number,
      name: ep.name || `Episode ${ep.episode_number}`,
      overview: ep.overview || '',
      runtime: ep.runtime || 45,
      still: ep.still_path
        ? `https://image.tmdb.org/t/p/w300${ep.still_path}`
        : fallbackMovie?.poster || PLACEHOLDER,
    }));
  } catch {
    return fallback(8);
  }
}

async function getSeasonMeta(tmdbId, seasonNum, movie) {
  if (!TMDB_API_KEY || !tmdbId) {
    return { episodeCount: estimateEpisodeCount(movie, seasonNum, null) };
  }
  try {
    const res = await fetch(`https://api.themoviedb.org/3/tv/${tmdbId}?api_key=${TMDB_API_KEY}`);
    const data = await res.json();
    const match = (data.seasons || []).find((s) => s.season_number === seasonNum);
    if (match?.episode_count) return { episodeCount: match.episode_count, name: match.name };
  } catch { /* use estimate */ }
  return { episodeCount: estimateEpisodeCount(movie, seasonNum, null) };
}

/** TV episodes by IMDb id — MUST be registered before /:tmdbId route */
app.get('/api/tv/imdb/:imdbId/season/:season/episodes', async (req, res) => {
  const { imdbId, season } = req.params;
  const seasonNum = parseInt(season, 10) || 1;

  let movie = await resolveMovie(imdbId);
  let tmdbId = movie?.tmdbId;

  if (!tmdbId && TMDB_API_KEY) {
    const tmdb = await findTmdbByImdb(TMDB_API_KEY, imdbId, 'tv');
    tmdbId = tmdb?.tmdbId;
    if (tmdb) {
      movie = movie
        ? { ...movie, tmdbId, type: tmdb.type === 'tv' ? 'tv' : movie.type }
        : {
            imdbId,
            tmdbId,
            type: tmdb.type || 'tv',
            title: 'TV Show',
            poster: tmdb.poster || PLACEHOLDER,
          };
      if (tmdb.type === 'tv' || movie.type === 'tv') {
        const tvInfo = await getTmdbTvSeasons(TMDB_API_KEY, tmdbId);
        if (tvInfo) movie = { ...movie, seasons: tvInfo.seasons, poster: movie.poster || tvInfo.poster };
      }
    }
  }

  const seasonMeta = await getSeasonMeta(tmdbId, seasonNum, movie);
  const episodes = await fetchSeasonEpisodes(tmdbId, seasonNum, movie, seasonMeta);
  if (!episodes.length) {
    return res.json({
      episodes: Array.from({ length: seasonMeta.episodeCount || 10 }, (_, i) => ({
        episode: i + 1,
        name: `S${seasonNum}E${i + 1}`,
        overview: '',
        runtime: 45,
        still: movie?.poster || PLACEHOLDER,
      })),
      movie,
      season: seasonNum,
    });
  }
  res.json({ episodes, movie, season: seasonNum });
});

/** TV episodes by TMDB numeric id */
app.get('/api/tv/:tmdbId/season/:season/episodes', async (req, res) => {
  const { tmdbId, season } = req.params;
  if (tmdbId === 'imdb') return res.status(404).json({ error: 'Use /api/tv/imdb/:imdbId/...' });
  const seasonNum = parseInt(season, 10) || 1;
  const movie = movies.find((m) => String(m.tmdbId) === String(tmdbId));
  const seasonMeta = await getSeasonMeta(tmdbId, seasonNum, movie);
  const episodes = await fetchSeasonEpisodes(tmdbId, seasonNum, movie, seasonMeta);
  res.json(episodes);
});

/** TV season list with episode counts */
app.get('/api/tv/:id/seasons', async (req, res) => {
  const id = req.params.id;
  let tmdbId = null;
  let movie = findLocalMovie(id) || (await resolveMovie(id));

  if (movie?.tmdbId) tmdbId = movie.tmdbId;
  else if (id.startsWith('tt') && TMDB_API_KEY) {
    const tmdb = await findTmdbByImdb(TMDB_API_KEY, id);
    tmdbId = tmdb?.tmdbId;
  } else if (!id.startsWith('tt')) {
    tmdbId = id;
  }

  if (!tmdbId || !TMDB_API_KEY) {
    const count = movie?.seasons || 1;
    return res.json({
      seasons: Array.from({ length: count }, (_, i) => ({
        season: i + 1,
        episodeCount: 10,
      })),
    });
  }

  try {
    const res2 = await fetch(`https://api.themoviedb.org/3/tv/${tmdbId}?api_key=${TMDB_API_KEY}`);
    const data = await res2.json();
    const seasons = (data.seasons || [])
      .filter((s) => s.season_number > 0)
      .map((s) => ({
        season: s.season_number,
        episodeCount: s.episode_count,
        name: s.name,
      }));
    res.json({ seasons, tmdbId });
  } catch {
    res.json({ seasons: [{ season: 1, episodeCount: 10 }], tmdbId });
  }
});

app.get('/api/enrich/:imdbId', async (req, res) => {
  const movie = await resolveMovie(req.params.imdbId);
  if (!movie) return res.status(404).json({ error: 'Not found' });
  res.json(movie);
});

app.get('/api/embed', (req, res) => {
  const target = req.query.url;
  if (!target) return res.status(400).send('Missing url');
  let parsed;
  try {
    parsed = new URL(target);
  } catch {
    return res.status(400).send('Invalid url');
  }
  if (!ALLOWED_HOSTS.some((h) => parsed.hostname.endsWith(h))) {
    return res.status(403).send('Provider not allowed');
  }
  const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>*{margin:0;padding:0}html,body,iframe{width:100%;height:100%;border:0;background:#000}</style>
</head><body>
<iframe src="${target.replace(/"/g, '&quot;')}" allow="autoplay; fullscreen; encrypted-media" allowfullscreen referrerpolicy="no-referrer-when-downgrade"></iframe>
</body></html>`;
  res.setHeader('Content-Type', 'text/html');
  res.send(html);
});

/** Optional: serve Vite build from same host (single-server deploy). Off when using Vercel + Render. */
const distPath = path.join(__dirname, '..', 'dist');
const serveStatic = process.env.SERVE_STATIC === 'true' && fs.existsSync(distPath);
if (serveStatic) {
  app.use(express.static(distPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`StreamFlix API on port ${PORT}`);
  console.log(`CORS: ${FRONTEND_URL || 'localhost + *.vercel.app'}`);
  console.log(`OMDb: ${OMDB_API_KEY ? 'enabled' : 'missing — set OMDB_API_KEY'}`);
  console.log(`TMDB: ${TMDB_API_KEY ? 'enabled' : 'optional'}`);
  console.log(`Static UI: ${serveStatic ? 'enabled' : 'disabled (API only)'}`);
});
