import React from 'react';

const dots = [
  { x: 31, y: 7, r: 2.2, opacity: 0.28 },
  { x: 38, y: 16, r: 2.8, opacity: 0.38 },
  { x: 35, y: 28, r: 3.5, opacity: 0.5 },
  { x: 25, y: 35, r: 4.2, opacity: 0.62 },
  { x: 13, y: 31, r: 4.9, opacity: 0.74 },
  { x: 7, y: 20, r: 5.6, opacity: 0.86 },
  { x: 15, y: 9, r: 6.2, opacity: 1 },
];

export function SpiralLoader({ label = 'Loading', small = false, decorative = false }) {
  const className = `spiral-loader${small ? ' spiral-loader--small' : ''}`;

  return (
    <span
      className={className}
      role={decorative ? undefined : 'status'}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative ? 'true' : undefined}
    >
      <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
        <g className="spiral-loader__dots">
          {dots.map((dot, index) => (
            <circle key={index} cx={dot.x} cy={dot.y} r={dot.r} opacity={dot.opacity} />
          ))}
        </g>
      </svg>
      {!decorative ? <span className="sr-only">{label}</span> : null}
    </span>
  );
}
