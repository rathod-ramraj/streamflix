import { useRef } from 'react';
import MovieCard from './MovieCard';

export default function MovieRow({ title, movies, loading, onPlay, onInfo, onHoverPreload }) {
  const trackRef = useRef(null);

  const scroll = (dir) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 320, behavior: 'smooth' });
  };

  return (
    <section className="row-section">
      <h2 className="row-title">{title}</h2>
      <div className="row-carousel">
        <button type="button" className="row-arrow left glass" onClick={() => scroll(-1)} aria-label="Previous">
          ‹
        </button>
        <div className="row-track" ref={trackRef}>
          {loading
            ? Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="movie-card skeleton" style={{ aspectRatio: '16/9' }} />
              ))
            : movies.map((movie, i) => (
                <MovieCard
                  key={movie.imdbId || movie.title}
                  movie={movie}
                  index={i}
                  onPlay={onPlay}
                  onInfo={onInfo}
                  onHoverPreload={onHoverPreload}
                />
              ))}
        </div>
        <button type="button" className="row-arrow right glass" onClick={() => scroll(1)} aria-label="Next">
          ›
        </button>
      </div>
    </section>
  );
}
