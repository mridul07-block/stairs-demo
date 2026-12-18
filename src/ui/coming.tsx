/** A plain note on a screen that is not built yet, so nobody takes an empty page for a fault. */
export function Coming({ what, step }: { what: string; step: string }) {
  return (
    <section className="panel note-panel">
      <h2>Not built yet</h2>
      <p>{what}</p>
      <p>It arrives in build step {step}.</p>
    </section>
  );
}
