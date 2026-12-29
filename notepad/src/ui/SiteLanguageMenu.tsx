import { Button } from "@cloudflare/kumo/components/button";
import { DropdownMenu } from "@cloudflare/kumo/components/dropdown";
import { TranslateIcon } from "@phosphor-icons/react";
import { setSiteLanguage, useSiteLanguage, useTexts } from "../i18n";
import { SITE_LANGUAGES } from "../i18n/languages";

/** The language of the buttons and messages. The language a person speaks is chosen next to the Speak button. */
export function SiteLanguageMenu() {
  const t = useTexts();
  const language = useSiteLanguage();
  return (
    <DropdownMenu>
      <DropdownMenu.Trigger
        render={
          <Button icon={TranslateIcon} aria-label={t.siteLanguage}>
            {SITE_LANGUAGES.find(({ code }) => code === language)?.name}
          </Button>
        }
      />
      <DropdownMenu.Content>
        <DropdownMenu.RadioGroup value={language} onValueChange={setSiteLanguage}>
          {SITE_LANGUAGES.map(({ code, name }) => (
            <DropdownMenu.RadioItem key={code} value={code} lang={code} closeOnClick>
              {name}
              <DropdownMenu.RadioItemIndicator />
            </DropdownMenu.RadioItem>
          ))}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
}
