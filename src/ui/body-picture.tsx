import type { BodyArea } from '@/modules/care';

type View = 'front' | 'back';

/**
 * Where each area sits on each drawing, in the drawing's own units (120 wide, 250 tall). On the
 * front the person faces you, so their right side is on the left of the picture; on the back it
 * is the other way round. An area with no place on a drawing is simply not on it.
 */
const SPOTS: Record<string, Partial<Record<View, readonly [number, number]>>> = {
  head: { front: [60, 21] },
  neck: { front: [60, 42], back: [60, 42] },
  right_shoulder: { front: [33, 54], back: [87, 54] },
  left_shoulder: { front: [87, 54], back: [33, 54] },
  upper_back: { back: [60, 72] },
  lower_back: { back: [60, 106] },
  right_elbow: { front: [21, 94], back: [99, 94] },
  left_elbow: { front: [99, 94], back: [21, 94] },
  right_wrist: { front: [21, 138], back: [99, 138] },
  left_wrist: { front: [99, 138], back: [21, 138] },
  right_hip: { front: [46, 130], back: [74, 130] },
  left_hip: { front: [74, 130], back: [46, 130] },
  right_knee: { front: [46, 182], back: [74, 182] },
  left_knee: { front: [74, 182], back: [46, 182] },
  right_ankle: { front: [46, 230], back: [74, 230] },
  left_ankle: { front: [74, 230], back: [46, 230] },
};

const VIEWS: readonly { view: View; name: string; sides: readonly [string, string] }[] = [
  { view: 'front', name: 'Front', sides: ['Your right', 'Your left'] },
  { view: 'back', name: 'Back', sides: ['Your left', 'Your right'] },
];

/** A plain outline of a person, our own drawing: simple rounded shapes, no detail. */
function Outline() {
  return (
    <g className="bp-body">
      <circle cx="60" cy="21" r="14" />
      <rect x="54" y="33" width="12" height="14" rx="4" />
      <rect x="34" y="45" width="52" height="92" rx="12" />
      <rect x="14" y="47" width="15" height="88" rx="7.5" />
      <rect x="91" y="47" width="15" height="88" rx="7.5" />
      <circle cx="21" cy="141" r="8" />
      <circle cx="99" cy="141" r="8" />
      <rect x="35" y="124" width="23" height="106" rx="10" />
      <rect x="62" y="124" width="23" height="106" rx="10" />
      <ellipse cx="45" cy="237" rx="12" ry="7" />
      <ellipse cx="75" cy="237" rx="12" ry="7" />
    </g>
  );
}

/**
 * The body, front and back, with the areas that hurt marked on it.
 *
 * With `onToggle` it is something to tap: every area is a round target. Tapping is for fingers
 * and mice only, so always put a plain list of the same areas beside it for anyone who cannot
 * use the picture. Without `onToggle` it only shows what was marked, with the areas named for
 * screen readers. Colour is not the only clue: a marked area also carries a tick.
 *
 * No state of its own, so it works in server and browser code alike. Hand it the area list
 * (`BODY_AREAS` from the care module) as a value; it must not import that module itself.
 */
export function BodyPicture({
  areas,
  selected,
  onToggle,
}: {
  areas: readonly BodyArea[];
  selected: readonly string[];
  onToggle?: (key: string) => void;
}) {
  return (
    <div className={onToggle ? 'bodypic pick' : 'bodypic'}>
      {VIEWS.map(({ view, name, sides }) => {
        const here = areas.filter((area) => SPOTS[area.key]?.[view]);
        const marked = here.filter((area) => selected.includes(area.key));
        const label =
          marked.length > 0
            ? `${name} of the body. Marked: ${marked.map((area) => area.label).join(', ')}.`
            : `${name} of the body. Nothing marked.`;
        return (
          <figure key={view}>
            <div className="bp-sides" aria-hidden="true">
              <span>{sides[0]}</span>
              <span>{sides[1]}</span>
            </div>
            <svg
              viewBox="0 0 120 250"
              role={onToggle ? undefined : 'img'}
              aria-label={onToggle ? undefined : label}
              aria-hidden={onToggle ? true : undefined}
            >
              <Outline />
              {(onToggle ? here : marked).map((area) => {
                const [x, y] = SPOTS[area.key]?.[view] ?? [0, 0];
                const on = selected.includes(area.key);
                return (
                  <g
                    key={area.key}
                    className={on ? 'bp-spot on' : 'bp-spot'}
                    onClick={
                      onToggle
                        ? () => {
                            onToggle(area.key);
                          }
                        : undefined
                    }
                  >
                    <title>{area.label}</title>
                    {onToggle ? <circle className="bp-hit" cx={x} cy={y} r="11" /> : null}
                    <circle className="bp-dot" cx={x} cy={y} r={on ? 7.5 : 4.5} />
                    {on ? (
                      <path className="bp-tick" d={`M${x - 3.4} ${y + 0.2} l2.4 2.5 l4.4 -5`} />
                    ) : null}
                  </g>
                );
              })}
            </svg>
            <figcaption>{name}</figcaption>
          </figure>
        );
      })}
    </div>
  );
}
