import { useLanguage } from '@/i18n';

export function NicknameField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useLanguage();
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm text-muted">{t.nickname}</span>
      <input
        className="field"
        dir="auto"
        required
        maxLength={20}
        autoComplete="nickname"
        aria-describedby="nickname-hint"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <span id="nickname-hint" className="mt-1.5 block text-sm text-muted">
        {t.nicknameHint}
      </span>
    </label>
  );
}
