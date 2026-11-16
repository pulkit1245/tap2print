import { ScanLine } from "lucide-react";

export function BrandMark({
  size = "md",
  className = ""
}: {
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  return (
    <span
      className={`brand-mark brand-mark--${size}${className ? ` ${className}` : ""}`}
      aria-hidden="true"
    >
      <span className="brand-mark__sheen" />
      <ScanLine className="brand-mark__icon" strokeWidth={2.2} />
      <span className="brand-mark__spark" />
    </span>
  );
}
