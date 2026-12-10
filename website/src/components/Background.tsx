/**
 * Brasa is paper on a warm grey frame: the page itself is the frame (`bg-rail`,
 * set on <body>), and every section floats on it as a sheet. The only
 * atmosphere is a faint dot grid at the top, fading out — fixed,
 * pointer-events-none, behind everything.
 */
export function Background() {
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-rail">
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: 'radial-gradient(#d9d9d4 1px, transparent 1px)',
          backgroundSize: '22px 22px',
          maskImage: 'radial-gradient(110% 70% at 50% 0%, black 15%, transparent 70%)',
          WebkitMaskImage: 'radial-gradient(110% 70% at 50% 0%, black 15%, transparent 70%)',
        }}
      />
    </div>
  );
}
