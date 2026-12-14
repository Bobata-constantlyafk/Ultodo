import { Check } from './Check';
import './brand.css';

// Three lines, and the green runs as a zig-zag: the mark, the O of TO, the D of DO.
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <span className="logo" style={{ fontSize: `${size}px` }} role="img" aria-label="ULTODO">
      <span className="logo-line">
        <Check size={size * 1.12} />
        <span>L</span>
      </span>
      <span className="logo-line">
        <span>T</span>
        <span className="logo-green">O</span>
      </span>
      <span className="logo-line">
        <span className="logo-green">D</span>
        <span>O</span>
      </span>
    </span>
  );
}
