import { motion } from 'framer-motion';
import { getPoster } from '../utils/api';

export default function MovieCard({ movie, onPlay, onInfo, onHoverPreload, index = 0 }) {
  const title = movie.title || movie.Title || 'Unknown';
  const poster = getPoster(movie);
  const match = movie.rating ? `${Math.round(parseFloat(movie.rating) * 10)}% match` : null;

  return (
    <motion.div
      className="movie-card-wrap"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.04, 0.35), duration: 0.4 }}
      whileHover={{ y: -6 }}
    >
      <article
        className="movie-card"
        onClick={() => onInfo(movie)}
        onMouseEnter={() => onHoverPreload?.(movie)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && onInfo(movie)}
      >
        <img
          src={poster}
          alt={title}
          loading="lazy"
          onError={(e) => {
            e.target.src = 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=640&q=80';
          }}
        />
        <div className="movie-card-hover-actions">
          <button
            type="button"
            className="btn-play-mini"
            onClick={(e) => { e.stopPropagation(); onPlay(movie); }}
            aria-label={`Play ${title}`}
          >
            ▶
          </button>
        </div>
      </article>
      <h3 className="movie-card-label">{title}</h3>
      <p className="movie-card-sublabel">
        {match && <span className="match">{match}</span>}
        {movie.year && <span>{movie.year}</span>}
        {movie.type === 'tv' && movie.seasons && <span>{movie.seasons} Seasons</span>}
      </p>
    </motion.div>
  );
}
