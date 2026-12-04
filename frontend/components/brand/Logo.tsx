import React from "react";
import Image from "next/image";

interface LogoProps {
  className?: string;
  size?: "sm" | "md" | "lg";
  showText?: boolean;
  variant?: "full" | "icon" | "name";
}

export function Logo({
  className = "",
  size = "md",
  showText = true,
  variant,
}: LogoProps) {
  const isIconOnly = variant === "icon" || (!showText && variant !== "name");
  const isNameOnly = variant === "name";

  // Icon dimensions
  const iconDimensions = {
    sm: { width: 28, height: 26, className: "w-6 h-6" },
    md: { width: 36, height: 33, className: "w-8 h-8" },
    lg: { width: 46, height: 42, className: "w-11 h-10" },
  };

  // Name logo heights
  const nameHeights = {
    sm: "h-[18px]",
    md: "h-[22px]",
    lg: "h-[28px]",
  };

  return (
    <div className={`flex items-center gap-2.5 select-none ${className}`}>
      {/* 1. N Monogram Logo Icon (logo.png) */}
      {!isNameOnly && (
        <div
          className={`relative ${iconDimensions[size].className} flex-shrink-0 flex items-center justify-center`}
        >
          <Image
            src="/logo.png"
            alt="NeuroRoute Logo"
            width={iconDimensions[size].width}
            height={iconDimensions[size].height}
            className="w-full h-full object-contain drop-shadow-[0_2px_10px_rgba(255,122,0,0.45)]"
            priority
          />
        </div>
      )}

      {/* 2. NeuroRoute AI Brand Name Logo (namelogo.png in dark mode, high-contrast ink wordmark in light mode) */}
      {!isIconOnly && (
        <div
          className={`relative ${nameHeights[size]} flex items-center flex-shrink-0`}
        >
          <Image
            src="/namelogo.png"
            alt="NeuroRoute AI"
            width={130}
            height={24}
            className="hidden dark:block h-full w-auto object-contain"
            priority
          />
          <span
            className={`dark:hidden block font-extrabold tracking-tight text-[#171614] leading-none ${
              size === "lg" ? "text-2xl" : size === "sm" ? "text-sm" : "text-lg"
            }`}
          >
            NeuroRoute <span className="brand-gradient-text">AI</span>
          </span>
        </div>
      )}
    </div>
  );
}
