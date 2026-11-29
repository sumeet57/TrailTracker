import { forwardRef } from 'react';

/** Bottom sheet that floats over the map. */
const Sheet = forwardRef(function Sheet({ children, onHandleClick, className = '' }, ref) {
  return (
    <section ref={ref} className={`sheet ${className}`}>
      <button type="button" className="sheet__handle" onClick={onHandleClick} aria-label="Toggle details">
        <span />
      </button>
      {children}
    </section>
  );
});

export default Sheet;
