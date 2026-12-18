/**
 * Their logo in a black band, as on their own signs. The picture is theirs and is loaded from
 * their site without telling it which page asked; if it cannot load, the word shows instead.
 */
export function Logo() {
  return (
    <div className="logo">
      {/* eslint-disable-next-line @next/next/no-img-element -- a small file from another site; nothing for the image optimiser to do */}
      <img
        src="https://www.stairsphysiotherapy.in/logo.png"
        alt="STAIRS"
        referrerPolicy="no-referrer"
      />
    </div>
  );
}
