import styles from "./Logo.module.css";

interface LogoProps {
  size?: "nav" | "lg" | "display";
  className?: string;
}

/** Logo "LPhoton" en Faster One. No se estira, rota ni cambia de fuente. */
export function Logo({ size = "nav", className }: LogoProps) {
  return (
    <span className={[styles.logo, styles[size], className].filter(Boolean).join(" ")} role="img" aria-label="LPhoton">
      LPhoton
    </span>
  );
}
