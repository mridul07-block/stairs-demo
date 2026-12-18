'use client';

import { Menu } from '@base-ui/react/menu';
import { useTransition } from 'react';
import { signOut, stopViewingAs, viewAs } from '@/modules/access/actions';
import { Face } from '../face';
import { Icon } from '../icon';

interface Choice {
  id: string;
  fullName: string;
  roleLabel: string;
}

export interface PersonMenuProps {
  /** The person the screens are showing. */
  name: string;
  roleLabel: string;
  /** Set while the owner is viewing as someone else. */
  viewingAsId?: string;
  /** The people the owner can view as; empty for everyone else. */
  choices: Choice[];
}

/** Top right: who is signed in, "View as" for the owner, and Sign out. */
export function PersonMenu({ name, roleLabel, viewingAsId, choices }: PersonMenuProps) {
  const [, startTransition] = useTransition();
  const run = (action: () => Promise<void>) => () => {
    startTransition(action);
  };
  return (
    <Menu.Root>
      <Menu.Trigger className="person" aria-label={`${name}, ${roleLabel}. Open your menu`}>
        <Face name={name} />
        <span className="who">
          <strong>{name}</strong>
          <span>{roleLabel}</span>
        </span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className="menu-pos" side="bottom" align="end" sideOffset={6}>
          <Menu.Popup className="menu">
            {choices.length > 0 ? (
              <Menu.Group>
                <Menu.GroupLabel className="menu-label">See the app as</Menu.GroupLabel>
                {choices.map((choice) => (
                  <Menu.Item
                    key={choice.id}
                    className="menu-item"
                    aria-checked={choice.id === viewingAsId}
                    onClick={run(() => viewAs(choice.id))}
                  >
                    <Icon name="eye" />
                    <span className="who">
                      <strong>{choice.roleLabel}</strong>
                      <span>{choice.fullName}</span>
                    </span>
                  </Menu.Item>
                ))}
                {viewingAsId ? (
                  <Menu.Item className="menu-item" onClick={run(stopViewingAs)}>
                    <Icon name="close" />
                    Back to your own view
                  </Menu.Item>
                ) : null}
                <Menu.Separator className="menu-line" />
              </Menu.Group>
            ) : null}
            <Menu.Item className="menu-item" onClick={run(signOut)}>
              <Icon name="signout" />
              Sign out
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
