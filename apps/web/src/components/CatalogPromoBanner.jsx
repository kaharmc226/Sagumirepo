import { useState } from 'react';
import { Sparkles } from 'lucide-react';

/**
 * Promo banner card for the catalog hero section (supports single slide now, extensible to carousel).
 */
export default function CatalogPromoBanner({ slides = [] }) {
  const [failedImageUrl, setFailedImageUrl] = useState(null);

  if (!slides.length) return null;

  const slide = slides[0];
  const showImage = Boolean(slide.imageUrl) && failedImageUrl !== slide.imageUrl;

  return (
    <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-sagumi-900 via-sagumi-800 to-sagumi-600 text-white shadow-sm">
      {showImage && (
        <>
          <img
            src={slide.imageUrl}
            alt={slide.imageAlt || slide.title}
            onError={() => setFailedImageUrl(slide.imageUrl)}
            className="pointer-events-none absolute inset-y-0 right-0 h-full w-4/5 object-cover object-[center_28%] sm:w-2/3 lg:w-3/5"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-sagumi-900 from-30% via-sagumi-900/80 via-60% to-sagumi-900/15 sm:from-35% sm:via-sagumi-900/75 sm:via-55% sm:to-sagumi-900/10"
          />
        </>
      )}

      <div className="relative z-10 flex min-h-[172px] flex-col justify-center p-5 sm:min-h-[212px] sm:p-8">
        <div className="max-w-[74%] sm:max-w-md lg:max-w-lg">
          {slide.badge && (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium text-sagumi-50 backdrop-blur-sm sm:px-3 sm:text-xs">
              <Sparkles className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              <span>{slide.badge}</span>
            </div>
          )}
          <h1 className="mt-2.5 text-xl font-bold leading-tight tracking-tight text-white sm:mt-3 sm:text-3xl">
            {slide.title}
          </h1>
          {slide.description && (
            <p className="mt-1.5 text-xs leading-relaxed text-sagumi-100 sm:mt-2 sm:text-sm">
              {slide.description}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
