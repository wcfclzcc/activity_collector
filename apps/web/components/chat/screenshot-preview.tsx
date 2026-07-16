"use client";

import { X, ZoomIn, ZoomOut } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ScreenshotPreviewProps {
  src: string;
  alt?: string;
  isOpen: boolean;
  onClose: () => void;
  className?: string;
}

export function ScreenshotPreview({
  src,
  alt = "截图",
  isOpen,
  onClose,
  className,
}: ScreenshotPreviewProps) {
  const [zoom, setZoom] = useState(1);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <div className={cn("relative max-w-[90vw] max-h-[90vh]", className)}>
        <div className="absolute top-2 right-2 flex gap-2 z-10">
          <Button
            variant="secondary"
            size="icon"
            onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
          >
            <ZoomOut className="size-4" />
          </Button>
          <Button
            variant="secondary"
            size="icon"
            onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
          >
            <ZoomIn className="size-4" />
          </Button>
          <Button variant="secondary" size="icon" onClick={onClose}>
            <X className="size-4" />
          </Button>
        </div>
        <img
          src={src}
          alt={alt}
          className="rounded-lg object-contain"
          style={{ transform: `scale(${zoom})`, maxHeight: "85vh" }}
        />
      </div>
    </div>
  );
}
