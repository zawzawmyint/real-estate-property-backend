export type EditorialLanguage = 'en' | 'ar';

const languageRange =
  /^(\*|[a-z]{1,8}(?:-[a-z0-9]{1,8})*)(?:[ \t]*;[ \t]*q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?$/i;

export function editorialLanguage(
  header: string | undefined,
): EditorialLanguage {
  if (!header || header.length > 512) return 'en';

  const ranges = header.split(',');
  if (ranges.length > 16) return 'en';

  let selected: EditorialLanguage = 'en';
  let selectedQuality = 0;

  for (const range of ranges) {
    const match = languageRange.exec(range.trim());
    if (!match) return 'en';

    const primary = match[1]!.toLowerCase().split('-')[0];
    const quality = Number(match[2] ?? 1);
    if ((primary === 'ar' || primary === 'en') && quality > selectedQuality) {
      selected = primary;
      selectedQuality = quality;
    }
  }

  return selected;
}
