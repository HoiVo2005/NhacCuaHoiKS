import Image from "next/image";

import { cn } from "@/lib/utils";

/**
 * Logo NhacCuaHoiKS dung chung trong giao dien.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="NhacCuaHoiKS"
      title="NhacCuaHoiKS"
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#070b16] shadow-lg",
        className,
      )}
    >
      <Image
        src="/images/default-song-cover.png"
        alt=""
        aria-hidden
        width={768}
        height={768}
        className="size-full object-contain"
      />
    </span>
  );
}

/** Logo kem ten thuong hieu */
export function BrandLockup({
  name,
  subtitle,
  className,
  markClassName,
}: {
  name: string;
  subtitle?: string;
  className?: string;
  markClassName?: string;
}) {
  return (
    <span className={cn("flex min-w-0 items-center gap-2", className)}>
      <BrandMark className={cn("size-9 rounded-xl shadow-lg", markClassName)} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold leading-tight">{name}</span>
        {subtitle ? (
          <span className="block truncate text-[11px] text-muted-foreground">{subtitle}</span>
        ) : null}
      </span>
    </span>
  );
}
