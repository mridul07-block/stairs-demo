import { stopViewingAs } from '@/modules/access/actions';

/** Shown across the top while the owner is seeing the app as someone else. */
export function ViewingBanner({ name, roleLabel }: { name: string; roleLabel: string }) {
  return (
    <form className="viewing" action={stopViewingAs}>
      <p>
        You are seeing the app as <strong>{name}</strong>, {roleLabel.toLowerCase()}. This is what
        they can open.
      </p>
      <button type="submit">Back to your own view</button>
    </form>
  );
}
