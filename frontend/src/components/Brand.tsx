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
  const src = useDark ? websiteLogoDark : websiteLogo;

  return (
    <Link
      to="/"
      className={className ? `brand ${className}` : "brand"}
      aria-label="YieldLab Cambodia home"
    >
      <span className="brand-wordmark">
        <img src={src} alt="" width={2169} height={725} />
      </span>
    </Link>
  );
}
