import { Link } from "react-router-dom";
import { websiteLogo, websiteLogoDark } from "../assets/logo";
import { useWorkspace } from "../stores/workspace";

type BrandProps = {
  variant?: "auto" | "light" | "dark";
  className?: string;
};

export function Brand({ variant = "auto", className }: BrandProps) {
  const theme = useWorkspace((state) => state.theme);
  const useDark =
    variant === "dark" || (variant === "auto" && theme === "dark");

  return (
    <Link
      to="/"
      className={className ? `brand ${className}` : "brand"}
      aria-label="YieldLab Cambodia home"
    >
      <span
        className={useDark ? "brand-wordmark is-dark" : "brand-wordmark"}
        aria-hidden="true"
      >
        <img
          src={websiteLogo}
          alt=""
          width={2169}
          height={725}
          decoding="sync"
          className="brand-img-light"
        />
        <img
          src={websiteLogoDark}
          alt=""
          width={2169}
          height={725}
          decoding="sync"
          className="brand-img-dark"
        />
      </span>
    </Link>
  );
}
