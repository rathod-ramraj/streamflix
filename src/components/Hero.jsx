import { motion } from 'framer-motion';
import { getBackdrop } from '../utils/api';

export default function Hero({ movie, onPlay, onInfo }) {
  if (!movie) {
    return (
      <section className="hero">
        <div className="hero-bg skeleton" />
        <div className="hero-gradient" />
      </section>
    );
  }

  const bg = getBackdrop(movie);
  const title = movie.title || movie.Title || '';

  return (
    <section className="hero">
      <motion.div
        className="hero-bg"
        style={{ backgroundImage: `url('${bg}')` }}
        key={movie.imdbId}
        initial={{ scale: 1.08, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 1 }}
      />
      <div className="hero-gradient" />
      <motion.div
        className="hero-content"
        initial={{ opacity: 0, y: 28 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.15 }}
      >
        <h1 className="hero-title">{title.toUpperCase()}</h1>
        <div className="hero-meta">
          {movie.year && <span>{movie.year}</span>}
          {movie.rating && <span>⭐ {movie.rating}</span>}
          {movie.runtime && <span>{movie.runtime}</span>}
          {movie.genre && <span>{movie.genre.split(',')[0]}</span>}
        </div>
        {movie.plot && <p className="hero-plot">{movie.plot}</p>}
        <div className="hero-actions">
          <motion.button
            type="button"
            className="btn-play"
            onClick={() => onPlay(movie)}
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.97 }}
          >
            <PlayIcon /> Play
          </motion.button>
          <motion.button
            type="button"
            className="btn-info"
            onClick={() => onInfo(movie)}
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.97 }}
          >
            <InfoIcon /> Info
          </motion.button>
        </div>
      </motion.div>
    </section>
  );
}

function PlayIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
      <path d="M5 3l14 9-14 9V3z" />
    </svg>
  );
}

function InfoIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4M12 8h.01" />
    </svg>
  );
}
