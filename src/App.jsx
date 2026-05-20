import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { AnimatePresence } from 'framer-motion';
import './index.css';

import Navbar from './components/Navbar';
import Hero from './components/Hero';
import MovieRow from './components/MovieRow';
import Modal from './components/Modal';
import Player from './components/Player';
import SearchPage from './components/SearchPage';
import Footer from './components/Footer';
import ImdbIdWatch from './components/ImdbIdWatch';
import Toast from './components/Toast';

import { fetchRows, fetchMovie, getContinueWatching } from './utils/api';
import { proxiedEmbedUrl } from './utils/stream';
import { fetchStreamProviders } from './utils/api';

const PAGE = { HOME: 'home', SEARCH: 'search' };

export default function App() {
  const [page, setPage] = useState(PAGE.HOME);
  const [navActive, setNavActive] = useState('home');
  const [rows, setRows] = useState([]);
  const [loadingRows, setLoadingRows] = useState(true);
  const [heroMovie, setHeroMovie] = useState(null);
  const [modal, setModal] = useState(null);
  const [playerMovie, setPlayerMovie] = useState(null);
  const [playerSeason, setPlayerSeason] = useState(1);
  const [playerEpisode, setPlayerEpisode] = useState(1);
  const [toastMsg, setToastMsg] = useState('');
  const [filteredMovies, setFilteredMovies] = useState(null);
  const [continueWatching, setContinueWatching] = useState([]);
  const preloadRef = useRef(null);
  const toastTimer = useRef(null);

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(''), 2800);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const data = await fetchRows();
        setRows(data);
        if (data[0]?.movies?.[0]) setHeroMovie(data[0].movies[0]);
      } catch (e) {
        console.error(e);
        showToast('Could not load catalog — is the backend running?');
      }
      setLoadingRows(false);
    })();
    setContinueWatching(getContinueWatching());
  }, [showToast]);

  const handleNavigate = useCallback((id) => {
    setNavActive(id);
    setPage(PAGE.HOME);
    if (id === 'home') setFilteredMovies(null);
    else if (id === 'movies') setFilteredMovies('movie');
    else if (id === 'tv') setFilteredMovies('tv');
  }, []);

  const handleSearchNav = useCallback(() => {
    setPage(PAGE.SEARCH);
    setNavActive('search');
  }, []);

  const handlePlay = useCallback((movie, opts = {}) => {
    setModal(null);
    setPlayerMovie(movie);
    setPlayerSeason(opts.season || 1);
    setPlayerEpisode(opts.episode || 1);
    document.body.style.overflow = 'hidden';
    showToast(`Now playing: ${movie.title}`);
  }, [showToast]);

  const closePlayer = useCallback(() => {
    setPlayerMovie(null);
    document.body.style.overflow = '';
    setContinueWatching(getContinueWatching());
  }, []);

  const handleEpisodeChange = useCallback(({ season, episode }) => {
    setPlayerSeason(season);
    setPlayerEpisode(episode);
    showToast(`S${season} E${episode}`);
  }, [showToast]);

  const handleInfo = useCallback(async (movie) => {
    setModal(movie);
    document.body.style.overflow = 'hidden';
    try {
      const full = await fetchMovie(movie.imdbId);
      if (full) setModal(full);
    } catch { /* keep partial */ }
  }, []);

  const closeModal = useCallback(() => {
    setModal(null);
    if (!playerMovie) document.body.style.overflow = '';
  }, [playerMovie]);

  const handleHoverPreload = useCallback(async (movie) => {
    try {
      const data = await fetchStreamProviders(movie.imdbId);
      const url = data.providers?.[0]?.url;
      if (!url || preloadRef.current) return;
      const iframe = document.createElement('iframe');
      iframe.src = proxiedEmbedUrl(url);
      iframe.style.cssText = 'position:absolute;width:0;height:0;opacity:0;pointer-events:none';
      document.body.appendChild(iframe);
      preloadRef.current = iframe;
      setTimeout(() => {
        iframe.remove();
        preloadRef.current = null;
      }, 8000);
    } catch { /* ignore */ }
  }, []);

  const displayRows = useMemo(() => {
    if (!filteredMovies) return rows;

    const filtered = rows
      .map((row) => ({
        ...row,
        movies: row.movies.filter((m) => m.type === filteredMovies),
      }))
      .filter((row) => row.movies.length > 0);

    if (filteredMovies === 'tv') {
      return [...filtered].sort((a, b) => {
        if (a.id === 'tv') return -1;
        if (b.id === 'tv') return 1;
        return 0;
      });
    }

    if (filteredMovies === 'movie') {
      return [...filtered].sort((a, b) => {
        if (a.id === 'movies') return -1;
        if (b.id === 'movies') return 1;
        return 0;
      });
    }

    return filtered;
  }, [rows, filteredMovies]);

  useEffect(() => {
    if (!rows.length) return;

    const pool = displayRows.flatMap((r) => r.movies);
    if (!pool.length) return;

    const pick =
      filteredMovies === 'movie'
        ? pool.find((m) => m.type === 'movie')
        : filteredMovies === 'tv'
          ? pool.find((m) => m.type === 'tv')
          : rows[0]?.movies?.[0];

    if (pick) setHeroMovie(pick);
  }, [filteredMovies, rows, displayRows]);

  const browseContent = (
    <>
      <Navbar active={navActive} onNavigate={handleNavigate} onSearch={handleSearchNav} />
      {page === PAGE.SEARCH ? (
        <>
          <SearchPage onPlay={handlePlay} onInfo={handleInfo} onHoverPreload={handleHoverPreload} />
          <Footer />
        </>
      ) : (
        <>
          <Hero movie={heroMovie} onPlay={handlePlay} onInfo={handleInfo} />
          <main className="main-content">
            {continueWatching.length > 0 && !filteredMovies && (
              <MovieRow
                title="Continue Watching"
                movies={continueWatching}
                loading={false}
                onPlay={(m) => handlePlay(m, { season: m.season, episode: m.episode })}
                onInfo={handleInfo}
                onHoverPreload={handleHoverPreload}
              />
            )}
            {displayRows.map((row) => (
              <MovieRow
                key={row.id}
                title={row.title}
                movies={row.movies}
                loading={loadingRows}
                onPlay={handlePlay}
                onInfo={handleInfo}
                onHoverPreload={handleHoverPreload}
              />
            ))}
          </main>
          <Footer />
        </>
      )}
    </>
  );

  return (
    <>
      {!playerMovie && browseContent}

      <AnimatePresence>
        {playerMovie && (
          <Player
            key={playerMovie.imdbId}
            movie={playerMovie}
            season={playerSeason}
            episode={playerEpisode}
            onClose={closePlayer}
            onEpisodeChange={handleEpisodeChange}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {modal && !playerMovie && (
          <Modal
            movie={modal}
            onClose={closeModal}
            onPlay={handlePlay}
          />
        )}
      </AnimatePresence>

      {!playerMovie && (
        <ImdbIdWatch onPlay={handlePlay} onInfo={handleInfo} showToast={showToast} />
      )}

      <Toast message={toastMsg} />
    </>
  );
}
