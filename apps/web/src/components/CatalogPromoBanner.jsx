import { useState } from 'react';
import { Sparkles } from 'lucide-react';

export const PROMO_BANNER_LIMITS = {
  badge: 28,
  title: 40,
  description: 90,
};

/**
 * Promo banner card for the catalog hero section (supports single slide now, extensible to carousel).
 */
export default function CatalogPromoBanner({ slides = [] }) {
  const [failedImageUrl, setFailedImageUrl] = useState(null);

  if (!slides.length) return null;

  const slide = slides[0];
  const showImage = Boolean(slide.imageUrl) && failedImageUrl !== slide.imageUrl;

  return (
    <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-sagumi-900 via-sagumi-800 to-sagumi-700 text-white shadow-sm">
      {showImage && (
        <>
          <img
            src={slide.imageUrl}
            alt={slide.imageAlt || slide.title}
            onError={() => setFailedImageUrl(slide.imageUrl)}
            className="pointer-events-none absolute inset-y-0 right-0 h-full w-[62%] object-cover object-[center_28%] sm:w-[58%] lg:w-[52%]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-sagumi-900 from-[38%] via-sagumi-900/75 via-[54%] to-transparent to-[82%] sm:from-[42%] sm:via-[56%] sm:to-[84%] lg:from-[48%] lg:via-[60%] lg:to-[85%]"
          />
        </>
      )}

      <div className="relative z-10 flex min-h-[168px] flex-col justify-center p-4 sm:min-h-[216px] sm:p-7 lg:p-8">
        <div className={showImage ? 'max-w-[62%] sm:max-w-[54%] lg:max-w-lg' : 'max-w-xl'}>
          {slide.badge && (
            <div className="inline-flex max-w-full items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-medium text-sagumi-50 backdrop-blur-sm sm:gap-1.5 sm:px-3 sm:py-1 sm:text-xs">
              <Sparkles className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
              <span className="truncate">{slide.badge}</span>
            </div>
          )}
          <h1 className="mt-2 line-clamp-2 text-lg font-bold leading-snug tracking-tight text-white drop-shadow-sm sm:mt-3 sm:text-3xl">
            {slide.title}
          </h1>
          {slide.description && (
            <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-sagumi-100/95 drop-shadow-sm sm:mt-2 sm:line-clamp-3 sm:text-sm">
              {slide.description}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
