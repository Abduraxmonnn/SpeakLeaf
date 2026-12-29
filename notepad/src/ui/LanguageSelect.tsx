import { Select } from "@cloudflare/kumo/components/select";
import { useTexts } from "../i18n";
import { type Language, LANGUAGES } from "../speech/files";

interface Props {
  language: Language;
  disabled: boolean;
  onChange: (code: string) => void;
}

export function LanguageSelect({ language, disabled, onChange }: Props) {
  const t = useTexts();
  return (
    <Select
      aria-label={t.spokenLanguage}
      value={language.code}
      disabled={disabled}
      onValueChange={(code) => code && onChange(String(code))}
      renderValue={() => language.label}
    >
      {LANGUAGES.map(({ code, label }) => (
        <Select.Option key={code} value={code}>
          {label}
        </Select.Option>
      ))}
    </Select>
  );
}
