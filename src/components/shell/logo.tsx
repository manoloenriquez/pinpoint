/** A pin standing in the middle of a dispersion ellipse. */
export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <ellipse cx="16" cy="22.5" rx="12.5" ry="6" transform="rotate(-9 16 22.5)" fill="#8fb552" fillOpacity=".28" stroke="#a9cb6c" strokeWidth="1.2" />
      <ellipse cx="16" cy="22.5" rx="6.6" ry="3.1" transform="rotate(-9 16 22.5)" fill="#a9cb6c" fillOpacity=".55" />
      <path d="M16 23V4.5" stroke="#fbf8f0" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M16.8 4.6c3.4-1 5.4 1.6 9 .5l-2 3.4 1.6 3.3c-3.2 1.2-5.4-1.3-8.6-.3z" fill="#dfc38a" />
    </svg>
  );
}
