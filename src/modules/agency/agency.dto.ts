import type { EditorialLanguage } from './agency-language.js';
import type { AgencyContent, AgentContent } from './agency.schema.js';

function editorialText(english: string, arabic?: string | null) {
  return {
    text: arabic ?? english,
    language: arabic != null ? 'ar' : 'en',
  } as const;
}

function editorialList<T>(english: T[], arabic?: T[] | null) {
  if (arabic?.length) return { items: arabic, language: 'ar' } as const;
  return { items: english, language: english.length ? 'en' : null } as const;
}

export function publicAgencyDto(
  agency: AgencyContent,
  language: EditorialLanguage = 'en',
) {
  const arabic = language === 'ar' ? agency.translations?.ar : undefined;
  const address = arabic?.address ?? agency.address;
  const officeHours = editorialList(agency.officeHours, arabic?.officeHours);

  return {
    name: agency.name,
    isDemo: agency.isDemo,
    phone: agency.phone,
    email: agency.email,
    address,
    officeHours: officeHours.items.map((row) => ({
      days: row.days,
      hours: row.hours,
    })),
    timeZone: agency.timeZone,
    mapUrl: agency.mapUrl,
    resolvedLanguages: {
      address: address === null ? null : arabic?.address != null ? 'ar' : 'en',
      officeHours: officeHours.language,
    },
  };
}

export function publicAgentSummaryDto(
  agent: AgentContent,
  language: EditorialLanguage = 'en',
) {
  const arabic = language === 'ar' ? agent.translations?.ar : undefined;
  const title = editorialText(agent.title, arabic?.title);
  const specialties = editorialList(agent.specialties, arabic?.specialties);

  return {
    slug: agent.slug,
    name: agent.name,
    title: title.text,
    specialties: [...specialties.items],
    languages: [...agent.languages],
    portrait: agent.portrait
      ? {
          src: agent.portrait.src,
          width: agent.portrait.width,
          height: agent.portrait.height,
        }
      : null,
    isDemo: agent.isDemo,
    resolvedLanguages: {
      title: title.language,
      specialties: specialties.language,
    },
  };
}

export function publicAgentDetailDto(
  agent: AgentContent,
  language: EditorialLanguage = 'en',
) {
  const summary = publicAgentSummaryDto(agent, language);
  const arabic = language === 'ar' ? agent.translations?.ar : undefined;
  const introduction = editorialText(agent.introduction, arabic?.introduction);
  const biography = arabic?.biography?.length
    ? arabic.biography
    : agent.biography;

  return {
    ...summary,
    introduction: introduction.text,
    biography: [...biography],
    publicPhone: agent.publicPhone,
    publicEmail: agent.publicEmail,
    resolvedLanguages: {
      ...summary.resolvedLanguages,
      introduction: introduction.language,
      biography: arabic?.biography?.length ? 'ar' : 'en',
    },
  };
}
