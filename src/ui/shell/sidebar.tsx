import type { Section } from '@/modules/access';
import { Icon } from '../icon';
import { Logo } from '../logo';
import { NavLink } from './nav-link';

/** The menu on the left: every section this person may open, always visible, always with words. */
export function Sidebar({ menu }: { menu: Section[] }) {
  return (
    <div className="sidebar">
      <Logo />
      <nav aria-label="Main">
        {menu.map((section) => (
          <NavLink key={section.key} href={section.path}>
            <Icon name={section.icon} />
            <span>{section.label}</span>
          </NavLink>
        ))}
      </nav>
      <p className="sample">Demo, sample data</p>
    </div>
  );
}
