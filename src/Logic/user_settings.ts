import { CsvType } from "./csv";
import { JsonType } from "./json";

export interface UserSettings {
  isAutoDetect: boolean;
  fromLang: string;
  toLang: string;
}

export const SerializeSettings = (settings: UserSettings): string => JSON.stringify(settings)

export const ParseSettings = (rawSettings: string): UserSettings => {
  const userSettings: UserSettings = {
    isAutoDetect: true,
    fromLang: JsonType.language,
    toLang: CsvType.language,
  };

  if (rawSettings.length === 0) return userSettings;

  try {
    const settings: UserSettings = JSON.parse(rawSettings);
    if (!settings) return userSettings;
    if (!!settings?.isAutoDetect)
      userSettings.isAutoDetect = Boolean(settings.isAutoDetect);
    if (!!settings?.fromLang) userSettings.fromLang = settings.fromLang;
    if (!!settings?.toLang) userSettings.toLang = settings.toLang;
  } catch (e) {
    console.warn("unable to load user settings, fallback to default:", String(e));
  }

  return userSettings;
};
