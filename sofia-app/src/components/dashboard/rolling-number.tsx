/** A figure whose characters roll into place, one after the other. Screen readers get the plain text. */
export function RollingNumber({ value, delay = 0 }: { value: string; delay?: number }) {
  return (
    <>
      <span className="sr-only">{value}</span>
      <span className="inline-flex overflow-hidden pb-[0.08em]" aria-hidden>
        {[...value].map((character, index) => (
          <span key={index} className="motion-roll inline-block whitespace-pre" style={{ animationDelay: `${delay + index * 45}ms` }}>
            {character}
          </span>
        ))}
      </span>
    </>
  );
}
