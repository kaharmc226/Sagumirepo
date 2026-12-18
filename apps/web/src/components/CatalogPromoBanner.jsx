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
    <section className="overflow-hidden rounded-2xl bg-gradient-to-r from-sagumi-900 to-sagumi-800 text-white shadow-sm">
      <div className="grid grid-cols-12 items-stretch">
        <div
          className={
            showImage
              ? 'col-span-7 flex flex-col justify-center p-4 sm:p-7 lg:col-span-8 lg:p-8'
              : 'col-span-12 flex flex-col justify-center p-5 sm:p-8'
          }
        >
          {slide.badge && (
            <div className="inline-flex w-fit items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-medium text-sagumi-50 sm:gap-1.5 sm:px-3 sm:py-1 sm:text-xs">
              <Sparkles className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              <span>{slide.badge}</span>
            </div>
          )}
          <h1 className="mt-2 text-base font-bold leading-snug tracking-tight text-white sm:mt-3 sm:text-3xl">
            {slide.title}
          </h1>
          {slide.description && (
            <p className="mt-1.5 line-clamp-3 text-[11px] leading-relaxed text-sagumi-100 sm:mt-2 sm:line-clamp-none sm:max-w-lg sm:text-sm">
              {slide.description}
            </p>
          )}
        </div>

        {showImage && (
          <div className="relative col-span-5 min-h-[168px] overflow-hidden bg-sagumi-900 sm:min-h-[216px] lg:col-span-4">
            <img
              src={slide.imageUrl}
              alt={slide.imageAlt || slide.title}
              onError={() => setFailedImageUrl(slide.imageUrl)}
              className="absolute inset-0 h-full w-full object-cover object-center"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-5 bg-gradient-to-r from-sagumi-800 to-transparent sm:w-10"
            />
          </div>
        )}
      </div>
    </section>
  );
}
