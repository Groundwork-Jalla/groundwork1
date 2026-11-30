import { Label } from '@/components/ui/label';
import { useLanguage } from '@/lib/i18n';
import type { SignupGender } from '@/lib/auth/signup-account';

interface Props {
  value: SignupGender | '';
  onChange: (next: SignupGender) => void;
  id?: string;
}

const OPTIONS: readonly { value: SignupGender; en: string; fr: string }[] = [
  { value: 'male', en: 'Male', fr: 'Homme' },
  { value: 'female', en: 'Female', fr: 'Femme' },
  { value: 'prefer_not_to_say', en: 'Prefer not to say', fr: 'Non précisé' },
];

export function GenderField({ value, onChange, id = 'signup-gender' }: Props) {
  const { lang } = useLanguage();
  return (
    <div className="space-y-1.5" data-gender-field>
      <Label htmlFor={id}>
        {lang === 'fr' ? 'Genre' : 'Gender'}
      </Label>
      <div
        id={id}
        role="radiogroup"
        aria-label={lang === 'fr' ? 'Genre' : 'Gender'}
        className="grid grid-cols-3 gap-2"
      >
        {OPTIONS.map(opt => {
          const selected = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={selected}
              data-gender-option={opt.value}
              onClick={() => onChange(opt.value)}
              className={`min-h-10 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
                selected
                  ? 'border-brand-green bg-brand-green text-white'
                  : 'border-brand-border-grey bg-white text-brand-near-black hover:border-brand-mid-grey dark:border-[#2c2c2c] dark:bg-[#1e1e1e] dark:text-white'
              }`}
            >
              {lang === 'fr' ? opt.fr : opt.en}
            </button>
          );
        })}
      </div>
    </div>
  );
}
