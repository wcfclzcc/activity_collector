"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

interface ScreenshotThumbnailProps {
  src: string;
  alt?: string;
  className?: string;
  onClick?: () => void;
}

export function ScreenshotThumbnail({
  src,
  alt = "截图",
  className,
  onClick,
}: ScreenshotThumbnailProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  return (
    <button
      type="button"
      className={cn(
        "relative overflow-hidden rounded-md border cursor-pointer hover:ring-2 hover:ring-primary transition-all",
        className,
      )}
      onClick={onClick}
      disabled={!onClick}
    >
      {isLoading && (
        <div className="absolute inset-0 flex items-center justify-center bg-muted">
          <div className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      )}
      {hasError ? (
        <div className="flex items-center justify-center h-20 bg-muted text-xs text-muted-foreground">
          加载失败
        </div>
      ) : (
        <img
          src={src}
          alt={alt}
          className={cn(
            "w-full h-auto object-cover transition-opacity",
            isLoading ? "opacity-0" : "opacity-100",
          )}
          onLoad={() => setIsLoading(false)}
          onError={() => {
            setIsLoading(false);
            setHasError(true);
          }}
        />
      )}
    </button>
  );
}
