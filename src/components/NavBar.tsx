import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { SearchGlyph } from "../assets/icons/icons";
import { useAppStore } from "../store/appStore";
import { NavButton } from "./Button";
import { Logo } from "./Logo";
import styles from "./NavBar.module.css";

export const NAV_ITEMS = [
  { id: "biblioteca", label: "Biblioteca", to: "/biblioteca" },
  { id: "foros", label: "Foros", to: "/foros" },
  { id: "configuraciones", label: "Configuraciones", to: "/configuraciones" },
  { id: "perfil", label: "Perfil", to: "/perfil" },
] as const;

/** Barra superior común (§6.0): logo, secciones y búsqueda. */
export function NavBar() {
  const navigate = useNavigate();
  const searchOpen = useAppStore((s) => s.searchOpen);
  const openSearch = useAppStore((s) => s.openSearch);
  const closeSearch = useAppStore((s) => s.closeSearch);

  const onSearch = () => {
    if (searchOpen) return closeSearch();
    openSearch();
    navigate("/biblioteca");
  };

  // Ctrl+K o Ctrl+F abren la búsqueda desde cualquier pantalla.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key !== "k" && key !== "f") return;
      e.preventDefault();
      if (document.querySelector("[aria-modal]")) return;
      openSearch();
      navigate("/biblioteca");
      // Si ya estaba abierta, se devuelve el foco al campo.
      requestAnimationFrame(() => document.getElementById("library-search")?.focus());
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [openSearch, navigate]);

  return (
    <header className={styles.bar}>
      <Link to="/biblioteca" className={styles.logo} aria-label="LPhoton, ir a la biblioteca">
        <Logo />
      </Link>
      <nav className={styles.items} aria-label="Secciones">
        {NAV_ITEMS.map((item) => (
          <NavButton key={item.id} to={item.to}>
            {item.label}
          </NavButton>
        ))}
      </nav>
      <button type="button" className={styles.search} aria-pressed={searchOpen} onClick={onSearch}>
        <SearchGlyph className={styles.lens} />
        Buscar
        <kbd className={styles.keys}>Ctrl K</kbd>
      </button>
    </header>
  );
}
