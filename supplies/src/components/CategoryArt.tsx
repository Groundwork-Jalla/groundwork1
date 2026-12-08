import type { SupplierCategory } from '@/lib/suppliers';

/** Architectural category artwork matching Groundwork Supplies design language. */
export function CategoryArt({ category, className = 'pointer-events-none absolute bottom-2 right-3 h-[74px] w-[92px] opacity-90' }: {
  category: SupplierCategory;
  className?: string;
}) {
  if (category === 'steel') {
    return (
      <svg className={className} viewBox="0 0 96 76" fill="none" aria-hidden="true">
        <line x1="12" y1="58" x2="84" y2="20" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
        <line x1="16" y1="64" x2="88" y2="26" stroke="#B9DDD7" strokeWidth="3.2" strokeLinecap="round" />
        <line x1="10" y1="48" x2="78" y2="12" stroke="#E6F3F1" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="76" cy="54" r="10" fill="#006B5E" stroke="#fff" strokeWidth="1.5" />
        <text x="76" y="57" fill="#fff" fontSize="7.5" fontWeight="800" textAnchor="middle">HA12</text>
      </svg>
    );
  }
  if (category === 'finishing') {
    return (
      <svg className={className} viewBox="0 0 96 76" fill="none" aria-hidden="true">
        <rect x="18" y="16" width="28" height="28" rx="3" fill="#fff" fillOpacity="0.22" stroke="#fff" strokeWidth="1.5" />
        <rect x="50" y="16" width="28" height="28" rx="3" fill="#006B5E" fillOpacity="0.55" stroke="#fff" strokeWidth="1.5" />
        <rect x="34" y="34" width="28" height="28" rx="3" fill="#E6F3F1" fillOpacity="0.32" stroke="#fff" strokeWidth="1.5" />
      </svg>
    );
  }
  if (category === 'roofing') {
    return (
      <svg className={className} viewBox="0 0 96 76" fill="none" aria-hidden="true">
        <path d="M10 52 L48 18 L86 52" stroke="#fff" strokeWidth="2.4" fill="rgba(255,255,255,0.14)" strokeLinejoin="round" />
        <path d="M22 52 L48 28 L74 52" stroke="#B9DDD7" strokeWidth="1.6" fill="none" />
        <line x1="16" y1="58" x2="80" y2="58" stroke="#fff" strokeWidth="1.8" />
      </svg>
    );
  }
  return (
    <svg className={className} viewBox="0 0 96 76" fill="none" aria-hidden="true">
      <rect x="14" y="24" width="32" height="42" rx="5" fill="#E6F3F1" fillOpacity="0.22" stroke="#fff" strokeWidth="1.6" />
      <rect x="40" y="16" width="34" height="46" rx="5" fill="#006B5E" fillOpacity="0.55" stroke="#fff" strokeWidth="1.6" />
      <line x1="47" y1="32" x2="67" y2="32" stroke="#fff" strokeWidth="1.6" />
      <line x1="47" y1="40" x2="62" y2="40" stroke="#B9DDD7" strokeWidth="1.4" />
      <text x="57" y="54" fill="#fff" fontSize="8" fontWeight="800" textAnchor="middle">42.5R</text>
    </svg>
  );
}
