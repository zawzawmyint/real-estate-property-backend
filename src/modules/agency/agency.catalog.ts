// Fictional editorial profiles. These records are independent of staff accounts.
export const agencyCatalog = {
  agency: {
    name: 'Avenor Properties',
    isDemo: true,
    phone: null,
    email: null,
    address: null,
    officeHours: [],
    timeZone: 'Asia/Dubai',
    mapUrl: null,
  },
  agents: [
    {
      slug: 'amira-hassan',
      name: 'Amira Hassan',
      title: 'Residential Property Advisor',
      specialties: ['Waterfront homes', 'Family residences'],
      portrait: {
        src: '/images/agents/amira-hassan.webp',
        width: 800,
        height: 1000,
      },
      isDemo: true,
      introduction:
        'A fictional advisor profile exploring thoughtful spaces for everyday living.',
      biography: [
        'Amira is a fictional member of the Avenor demo team. This sample profile illustrates an approach to finding a home around lifestyle, location and long-term needs.',
        'Her fictional focus includes waterfront apartments and family residences across Dubai. This biography does not represent verified professional experience.',
      ],
      translations: {
        ar: {
          title: 'مستشارة عقارات سكنية',
          specialties: ['منازل على الواجهة المائية', 'مساكن عائلية'],
          introduction:
            'ملف تعريفي لمستشارة خيالية تهتم بالمساحات التي تلائم الحياة اليومية.',
          biography: [
            'أميرة عضو خيالي في فريق أفينور التجريبي. يوضح هذا الملف كيف يمكن البحث عن منزل يلائم نمط الحياة والموقع المفضل والاحتياجات على المدى الطويل.',
            'تشمل اهتماماتها في هذا المثال الشقق المطلة على المياه والمساكن العائلية في دبي. لا يمثل هذا الملف خبرة مهنية موثقة.',
          ],
        },
      },
      languages: ['English', 'Arabic'],
      publicPhone: null,
      publicEmail: null,
      published: true,
    },
    {
      slug: 'daniel-brooks',
      name: 'Daniel Brooks',
      title: 'Sales Property Advisor',
      specialties: ['City apartments', 'Residential sales'],
      portrait: {
        src: '/images/agents/daniel-brooks.webp',
        width: 800,
        height: 1000,
      },
      isDemo: true,
      introduction:
        'A fictional sales advisor profile with an interest in city living and considered property choices.',
      biography: [
        'Daniel is a fictional member of the Avenor demo team. His sample profile presents a clear, personal approach to understanding a buyer’s preferences.',
        'City apartments and residential sales are his fictional specialties. No qualifications, transaction history or professional results are claimed.',
      ],
      translations: {
        ar: {
          title: 'مستشار مبيعات عقارية',
          specialties: ['شقق المدينة', 'بيع العقارات السكنية'],
          introduction:
            'ملف تعريفي لمستشار مبيعات خيالي يهتم بالحياة في المدينة واتخاذ قرارات عقارية مدروسة.',
          biography: [
            'دانيال عضو خيالي في فريق أفينور التجريبي. يعرض هذا الملف أسلوبًا واضحًا وشخصيًا لفهم تفضيلات المشتري.',
            'تشمل تخصصاته في هذا المثال شقق المدينة وبيع العقارات السكنية. لا يتضمن الملف أي ادعاء بشأن المؤهلات أو سجل المعاملات أو النتائج المهنية.',
          ],
        },
      },
      languages: ['English'],
      publicPhone: null,
      publicEmail: null,
      published: true,
    },
    {
      slug: 'leila-mansour',
      name: 'Leila Mansour',
      title: 'Leasing Property Advisor',
      specialties: ['Residential leasing', 'Neighbourhood discovery'],
      portrait: {
        src: '/images/agents/leila-mansour.webp',
        width: 800,
        height: 1000,
      },
      isDemo: true,
      introduction:
        'A fictional leasing advisor profile centred on finding a neighbourhood that feels like home.',
      biography: [
        'Leila is a fictional member of the Avenor demo team. This sample profile shows how a leasing advisor might introduce a personal approach to a home search.',
        'Her fictional interests include residential leasing and neighbourhood discovery. The profile is demonstration content and does not represent a real advisor.',
      ],
      translations: {
        ar: {
          title: 'مستشارة تأجير عقاري',
          specialties: ['تأجير العقارات السكنية', 'استكشاف الأحياء'],
          introduction:
            'ملف تعريفي لمستشارة تأجير خيالية تهتم بمساعدة الباحثين عن سكن في العثور على الحي المناسب لهم.',
          biography: [
            'ليلى عضو خيالي في فريق أفينور التجريبي. يوضح هذا الملف كيف يمكن لمستشارة تأجير أن تراعي احتياجات كل شخص عند البحث عن منزل.',
            'تشمل اهتماماتها في هذا المثال تأجير العقارات السكنية واستكشاف الأحياء. أُعدّ هذا الملف لأغراض العرض ولا يمثل مستشارة حقيقية.',
          ],
        },
      },
      languages: ['English', 'Arabic', 'French'],
      publicPhone: null,
      publicEmail: null,
      published: true,
    },
  ],
};
