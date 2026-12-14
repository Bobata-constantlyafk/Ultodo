// The mark: angular, short left arm, steep long right arm. Not a letter U.
// Two stroke weights, because a thin stroke falls apart below about 20px.

export const brandGreen = '#2f6b4f';

const light = 2.6;
const heavy = 4.2;
const heavyBelowPx = 20;

export function Check({ size = 24, color = brandGreen }: { size?: number; color?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke={color}
      strokeWidth={size < heavyBelowPx ? heavy : light}
      strokeLinecap="butt"
      strokeLinejoin="miter"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3 13 L9 20.5 L21 2.5" />
    </svg>
  );
}
