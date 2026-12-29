import { NavLink, Outlet } from "react-router";

const LINKS = [
  { to: "/", label: "New analysis", end: true },
  { to: "/history", label: "History", end: false },
  { to: "/settings", label: "Settings", end: false },
] as const;

/**
 * The shell of every screen: a skip link, the bar on the side with the three places, and the screen in `main`. The place
 * that the person is in is said with `aria-current`, never with the color alone.
 */
export function Layout() {
  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to the content
      </a>
      <header className="rail">
        <p className="brand">FlawDot</p>
        <nav aria-label="Main">
          <ul className="rail-links">
            {LINKS.map((link) => (
              <li key={link.to}>
                <NavLink to={link.to} end={link.end} className="rail-link">
                  {link.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main id="main" className="screen" tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}
