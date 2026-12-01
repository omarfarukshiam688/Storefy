import { z } from 'zod';
import type { StorefrontSectionKey, TenantStorefrontSection } from '@/types';

export const STOREFRONT_THEMES = [
  {
    id: 'sugar-studio',
    name: 'Sugar Studio',
    category: 'Bakery, Cakes & Desserts',
    description: 'A warm patisserie with a soft editorial hero and rounded product displays.',
    accent: '#a94f39',
    surface: '#fff5ec',
    mood: 'pastel',
  },
  {
    id: 'hearth-table',
    name: 'Hearth & Table',
    category: 'Home Cooked Food & Restaurants',
    description: 'A welcoming neighborhood table with bold menus and earthy colors.',
    accent: '#486344',
    surface: '#f1f0e5',
    mood: 'earthy',
  },
  {
    id: 'mode-atelier',
    name: 'Mode Atelier',
    category: 'Fashion & Clothing',
    description: 'A high-contrast fashion editorial with oversized typography.',
    accent: '#171717',
    surface: '#f1efec',
    mood: 'editorial',
  },
  {
    id: 'glow-house',
    name: 'Glow Atelier',
    category: 'Beauty & Personal Care',
    description: 'A calm, polished beauty boutique with soft shapes and delicate details.',
    accent: '#a65e73',
    surface: '#fbf0f3',
    mood: 'soft',
  },
  {
    id: 'circuit-lab',
    name: 'Pixel District',
    category: 'Electronics & Gadgets',
    description: 'A crisp tech storefront with dark panels and precise product framing.',
    accent: '#2563eb',
    surface: '#eaf2ff',
    mood: 'tech',
  },
  {
    id: 'form-and-field',
    name: 'Haven & Hearth',
    category: 'Home, Kitchen & Lifestyle',
    description: 'An airy home collection inspired by natural materials and quiet spaces.',
    accent: '#6d654f',
    surface: '#f2f0e8',
    mood: 'natural',
  },
  {
    id: 'paper-trail',
    name: 'Paper Trail',
    category: 'Books & Stationery',
    description: 'A literary paper shop with bookish type and a warm, printed feel.',
    accent: '#8b452f',
    surface: '#f7f0dd',
    mood: 'bookish',
  },
  {
    id: 'motion-club',
    name: 'Motion Club',
    category: 'Sports & Fitness',
    description: 'A high-energy training shop with strong blocks and athletic contrast.',
    accent: '#c83f25',
    surface: '#f4f1ed',
    mood: 'sport',
  },
] as const;

export type StorefrontThemeId = (typeof STOREFRONT_THEMES)[number]['id'];

const sectionContentSchema = z.object({
  enabled: z.boolean(),
  order: z.number().int().min(0).max(20),
  heading: z.string().max(160),
  body: z.string().max(3000),
  cta_label: z.string().max(60),
  cta_destination: z.string().max(200).refine((value) =>
    value === ''
    || value === './products'
    || value === '/products'
    || /^#[A-Za-z0-9_-]+$/.test(value)
    || /^\/s\/[a-z0-9]+(?:-[a-z0-9]+)*\/(?:products|categories(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?)$/.test(value),
  'Use a same-store path or section anchor for a button destination'),
  image_path: z.string().max(500).nullable(),
  benefits: z.array(z.object({
    title: z.string().max(120),
    description: z.string().max(500),
  }).strict()).max(6),
}).strict();

const storefrontThemeConfigSchema = z.object({
  theme_id: z.enum(STOREFRONT_THEMES.map((theme) => theme.id) as [StorefrontThemeId, ...StorefrontThemeId[]]),
  branding: z.object({
    primary_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    logo_path: z.string().max(500).nullable(),
    favicon_path: z.string().max(500).nullable(),
  }).strict(),
  contact: z.object({
    email: z.union([z.string().email().max(254), z.literal('')]),
    phone: z.string().max(40),
    address: z.string().max(500),
  }).strict(),
  sections: z.object({
    hero: sectionContentSchema,
    categories: sectionContentSchema,
    featured_products: sectionContentSchema,
    why_choose_us: sectionContentSchema,
    about_us: sectionContentSchema,
    reviews: sectionContentSchema,
    contact: sectionContentSchema,
    footer: sectionContentSchema,
  }).strict(),
}).strict();

export type StorefrontThemeConfig = z.infer<typeof storefrontThemeConfigSchema>;

const SECTION_KEYS: StorefrontSectionKey[] = [
  'hero',
  'categories',
  'featured_products',
  'why_choose_us',
  'about_us',
  'reviews',
  'contact',
  'footer',
];

const THEME_COPY: Record<StorefrontThemeId, Record<StorefrontSectionKey, { heading: string; body: string; cta_label: string }>> = {
  'sugar-studio': {
    hero: { heading: 'A little sweetness, made by hand', body: 'Small-batch bakes, joyful celebrations, and treats worth sharing.', cta_label: 'Explore the collection' },
    categories: { heading: 'From our kitchen', body: 'Find something lovely for every occasion.', cta_label: '' },
    featured_products: { heading: 'Fresh from the oven', body: 'Our most-loved bakes, prepared with care.', cta_label: 'Shop treats' },
    why_choose_us: { heading: 'Made with a little more love', body: 'Thoughtful ingredients and handmade details in every bite.', cta_label: '' },
    about_us: { heading: 'A sweet story', body: 'We believe the best moments are made a little sweeter. Tell your customers what inspires your kitchen.', cta_label: '' },
    reviews: { heading: 'Kind words from our table', body: 'See what customers are saying about their favorites.', cta_label: '' },
    contact: { heading: 'Come say hello', body: 'Questions about a custom order? We would love to hear from you.', cta_label: 'Get in touch' },
    footer: { heading: '', body: 'Baked with care, shared with joy.', cta_label: '' },
  },
  'hearth-table': {
    hero: { heading: 'Good food brings us together', body: 'Comforting favorites, cooked fresh and shared generously.', cta_label: 'See today’s menu' },
    categories: { heading: 'Around the table', body: 'A little something for every appetite.', cta_label: '' },
    featured_products: { heading: 'The neighborhood favorites', body: 'Freshly prepared, ready for your table.', cta_label: 'Order favorites' },
    why_choose_us: { heading: 'From our kitchen to yours', body: 'Honest ingredients, familiar flavors, and a warm welcome.', cta_label: '' },
    about_us: { heading: 'Our kitchen, our story', body: 'Share the people, traditions, and recipes behind your food.', cta_label: '' },
    reviews: { heading: 'Pull up a chair', body: 'A few words from customers who have joined us.', cta_label: '' },
    contact: { heading: 'Visit or order', body: 'We are here to help with your next meal.', cta_label: 'Contact the kitchen' },
    footer: { heading: '', body: 'Made fresh. Shared together.', cta_label: '' },
  },
  'mode-atelier': {
    hero: { heading: 'Dress like you mean it.', body: 'Considered pieces. Confident silhouettes. Your next everyday favorite.', cta_label: 'Discover the edit' },
    categories: { heading: 'The wardrobe edit', body: 'Find your point of view.', cta_label: '' },
    featured_products: { heading: 'In the spotlight', body: 'The pieces everyone is talking about.', cta_label: 'Shop the edit' },
    why_choose_us: { heading: 'Made to move with you', body: 'Intentional design, considered quality, and a fit that feels right.', cta_label: '' },
    about_us: { heading: 'A different kind of label', body: 'Introduce your point of view and the details that make your collections yours.', cta_label: '' },
    reviews: { heading: 'Worn and loved', body: 'Notes from the people who wear us.', cta_label: '' },
    contact: { heading: 'Need a hand?', body: 'Our team can help you find the right fit.', cta_label: 'Talk to us' },
    footer: { heading: '', body: 'Wear what moves you.', cta_label: '' },
  },
  'glow-house': {
    hero: { heading: 'A softer kind of self-care', body: 'Daily rituals and thoughtful essentials to help you feel like yourself.', cta_label: 'Find your ritual' },
    categories: { heading: 'Your daily ritual', body: 'A little care, exactly where you need it.', cta_label: '' },
    featured_products: { heading: 'A moment for you', body: 'Customer favorites for your everyday routine.', cta_label: 'Shop favorites' },
    why_choose_us: { heading: 'Care that feels considered', body: 'Gentle essentials, chosen with intention.', cta_label: '' },
    about_us: { heading: 'A note from us', body: 'Tell customers what care means to your brand and how your products fit into daily life.', cta_label: '' },
    reviews: { heading: 'A little love', body: 'Kind notes from our community.', cta_label: '' },
    contact: { heading: 'Here for you', body: 'We are happy to answer your questions.', cta_label: 'Get in touch' },
    footer: { heading: '', body: 'Make room for a little care.', cta_label: '' },
  },
  'circuit-lab': {
    hero: { heading: 'Technology, made useful.', body: 'Smart gear and everyday essentials, selected for how you really live.', cta_label: 'Browse devices' },
    categories: { heading: 'Explore the hardware', body: 'The right tool for every setup.', cta_label: '' },
    featured_products: { heading: 'Featured hardware', body: 'Standout tech, ready to make a difference.', cta_label: 'See all gear' },
    why_choose_us: { heading: 'Better gear. Less guesswork.', body: 'Clear recommendations and helpful support when you need it.', cta_label: '' },
    about_us: { heading: 'Built around better choices', body: 'Explain how you select, test, or support the technology you sell.', cta_label: '' },
    reviews: { heading: 'Field notes', body: 'Hear from people who have put their gear to work.', cta_label: '' },
    contact: { heading: 'Talk to a real person', body: 'Need help choosing a device? Our team can help.', cta_label: 'Contact support' },
    footer: { heading: '', body: 'Good tech should just work.', cta_label: '' },
  },
  'form-and-field': {
    hero: { heading: 'Make room for living', body: 'Thoughtful pieces for slow mornings, shared meals, and everyday rituals.', cta_label: 'Explore the home' },
    categories: { heading: 'Rooms to live in', body: 'Useful things, beautifully considered.', cta_label: '' },
    featured_products: { heading: 'Objects with a purpose', body: 'Everyday pieces chosen to live with.', cta_label: 'Shop the collection' },
    why_choose_us: { heading: 'A more thoughtful home', body: 'Considered materials and lasting usefulness, chosen with care.', cta_label: '' },
    about_us: { heading: 'Spaces that feel like yours', body: 'Share the point of view behind your collection and the homes it helps create.', cta_label: '' },
    reviews: { heading: 'At home with us', body: 'Stories from homes that made room for our pieces.', cta_label: '' },
    contact: { heading: 'Let’s make it feel right', body: 'Questions about a piece or a room? We are here to help.', cta_label: 'Get in touch' },
    footer: { heading: '', body: 'Live well, every day.', cta_label: '' },
  },
  'paper-trail': {
    hero: { heading: 'A good story starts here', body: 'Books, paper goods, and little tools for curious minds.', cta_label: 'Browse the shelves' },
    categories: { heading: 'Between the covers', body: 'Find your next favorite page.', cta_label: '' },
    featured_products: { heading: 'On our reading list', body: 'Staff picks and customer favorites.', cta_label: 'Explore the shelves' },
    why_choose_us: { heading: 'For readers and makers', body: 'Thoughtful finds for people who love ideas on paper.', cta_label: '' },
    about_us: { heading: 'A shop for curious minds', body: 'Tell readers what you love to stock and why this little shop exists.', cta_label: '' },
    reviews: { heading: 'Notes in the margins', body: 'Recommendations from our lovely readers.', cta_label: '' },
    contact: { heading: 'Need a recommendation?', body: 'Tell us what you like to read and we will help you find a new favorite.', cta_label: 'Ask the bookseller' },
    footer: { heading: '', body: 'Keep turning pages.', cta_label: '' },
  },
  'motion-club': {
    hero: { heading: 'Show up. Move forward.', body: 'Training essentials for the work you put in and the goals ahead.', cta_label: 'Find your next move' },
    categories: { heading: 'Pick your discipline', body: 'Gear up for wherever you are headed.', cta_label: '' },
    featured_products: { heading: 'Built for the next rep', body: 'Go-to gear, chosen by the community.', cta_label: 'Shop training gear' },
    why_choose_us: { heading: 'Made for the work', body: 'Reliable essentials for training days and everything between.', cta_label: '' },
    about_us: { heading: 'Progress is personal', body: 'Share the community and values that keep your brand moving.', cta_label: '' },
    reviews: { heading: 'The community moves', body: 'Real feedback from people putting in the work.', cta_label: '' },
    contact: { heading: 'We have your back', body: 'Questions about your gear? Our team is ready.', cta_label: 'Contact our team' },
    footer: { heading: '', body: 'Keep moving forward.', cta_label: '' },
  },
};

const THEME_SECTION_ORDER: Record<StorefrontThemeId, StorefrontSectionKey[]> = {
  'sugar-studio': ['hero', 'categories', 'featured_products', 'about_us', 'why_choose_us', 'reviews', 'contact', 'footer'],
  'hearth-table': ['hero', 'featured_products', 'categories', 'why_choose_us', 'about_us', 'reviews', 'contact', 'footer'],
  'mode-atelier': ['hero', 'categories', 'featured_products', 'about_us', 'why_choose_us', 'reviews', 'contact', 'footer'],
  'glow-house': ['hero', 'why_choose_us', 'categories', 'featured_products', 'about_us', 'reviews', 'contact', 'footer'],
  'circuit-lab': ['hero', 'featured_products', 'categories', 'why_choose_us', 'about_us', 'reviews', 'contact', 'footer'],
  'form-and-field': ['hero', 'categories', 'about_us', 'featured_products', 'why_choose_us', 'reviews', 'contact', 'footer'],
  'paper-trail': ['hero', 'featured_products', 'categories', 'about_us', 'why_choose_us', 'reviews', 'contact', 'footer'],
  'motion-club': ['hero', 'why_choose_us', 'featured_products', 'categories', 'about_us', 'reviews', 'contact', 'footer'],
};

function emptySection(sectionKey: StorefrontSectionKey, index: number, themeId: StorefrontThemeId) {
  const copy = THEME_COPY[themeId][sectionKey];
  return {
    enabled: !['reviews'].includes(sectionKey),
    order: index,
    heading: copy.heading,
    body: copy.body,
    cta_label: copy.cta_label,
    cta_destination: sectionKey === 'hero' ? './products' : '',
    image_path: null,
    benefits: [],
  };
}

export function createDefaultThemeConfig(
  themeId: StorefrontThemeId,
  settings: Record<string, unknown> = {},
  legacySections: TenantStorefrontSection[] = [],
  contact: { email?: string | null; phone?: string | null; address?: string | null } = {},
): StorefrontThemeConfig {
  const sections: StorefrontThemeConfig['sections'] = {
    hero: emptySection('hero', THEME_SECTION_ORDER[themeId].indexOf('hero'), themeId),
    categories: emptySection('categories', THEME_SECTION_ORDER[themeId].indexOf('categories'), themeId),
    featured_products: emptySection('featured_products', THEME_SECTION_ORDER[themeId].indexOf('featured_products'), themeId),
    why_choose_us: emptySection('why_choose_us', THEME_SECTION_ORDER[themeId].indexOf('why_choose_us'), themeId),
    about_us: emptySection('about_us', THEME_SECTION_ORDER[themeId].indexOf('about_us'), themeId),
    reviews: emptySection('reviews', THEME_SECTION_ORDER[themeId].indexOf('reviews'), themeId),
    contact: emptySection('contact', THEME_SECTION_ORDER[themeId].indexOf('contact'), themeId),
    footer: emptySection('footer', THEME_SECTION_ORDER[themeId].indexOf('footer'), themeId),
  };

  for (const section of legacySections) {
    if (!SECTION_KEYS.includes(section.section_key)) continue;
    const config = section.config ?? {};
    const current = sections[section.section_key];
    const legacyHeading = typeof config.heading === 'string' ? config.heading : '';
    const legacyBody = typeof config.subheading === 'string'
      ? config.subheading
      : typeof config.description === 'string' ? config.description : '';
    const legacyImage = typeof config.image_path === 'string' ? config.image_path : null;
    sections[section.section_key] = {
      ...current,
      enabled: section.is_enabled,
      order: Math.max(0, section.display_order),
      heading: legacyHeading || current.heading,
      body: legacyBody || current.body,
      cta_label: typeof config.cta_label === 'string' && config.cta_label
        ? config.cta_label : current.cta_label,
      cta_destination: typeof config.cta_destination === 'string'
        && sectionContentSchema.shape.cta_destination.safeParse(config.cta_destination).success
        ? config.cta_destination : current.cta_destination,
      image_path: legacyImage,
      benefits: section.section_key === 'why_choose_us' && Array.isArray(config.benefits)
        ? config.benefits.flatMap((benefit) => {
          if (!benefit || typeof benefit !== 'object') return [];
          const item = benefit as Record<string, unknown>;
          if (typeof item.title !== 'string' || typeof item.description !== 'string') return [];
          return [{ title: item.title.slice(0, 120), description: item.description.slice(0, 500) }];
        }).slice(0, 6)
        : current.benefits,
    };
  }

  const legacyFooter = legacySections.find((section) => section.section_key === 'footer');
  const legacyFooterDescription = legacyFooter?.config.description;
  if ((!legacyFooterDescription || typeof legacyFooterDescription !== 'string')
    && typeof settings.description === 'string' && settings.description) {
    sections.footer.body = settings.description.slice(0, 3000);
  }

  const configuredEmail = contact.email ?? settings.contact_email;
  const email = typeof configuredEmail === 'string' && z.string().email().safeParse(configuredEmail).success
    ? configuredEmail
    : '';

  return storefrontThemeConfigSchema.parse({
    theme_id: themeId,
    branding: {
      primary_color: typeof settings.primary_color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(settings.primary_color)
        ? settings.primary_color
        : STOREFRONT_THEMES.find((theme) => theme.id === themeId)!.accent,
      logo_path: typeof settings.logo_url === 'string' ? settings.logo_url : null,
      favicon_path: typeof settings.favicon_url === 'string' ? settings.favicon_url : null,
    },
    contact: {
      email,
      phone: contact.phone ?? (typeof settings.contact_phone === 'string' ? settings.contact_phone : ''),
      address: contact.address ?? (typeof settings.address === 'string' ? settings.address : ''),
    },
    sections,
  });
}

export function switchStorefrontTheme(
  config: StorefrontThemeConfig,
  themeId: StorefrontThemeId,
): StorefrontThemeConfig {
  if (config.theme_id === themeId) return config;
  const previousCopy = THEME_COPY[config.theme_id];
  const nextCopy = THEME_COPY[themeId];
  const previousAccent = STOREFRONT_THEMES.find((theme) => theme.id === config.theme_id)!.accent;
  const nextAccent = STOREFRONT_THEMES.find((theme) => theme.id === themeId)!.accent;
  const sections = Object.fromEntries(SECTION_KEYS.map((key) => {
    const section = config.sections[key];
    return [key, {
      ...section,
      order: THEME_SECTION_ORDER[themeId].indexOf(key),
      heading: section.heading === previousCopy[key].heading ? nextCopy[key].heading : section.heading,
      body: section.body === previousCopy[key].body ? nextCopy[key].body : section.body,
      cta_label: section.cta_label === previousCopy[key].cta_label ? nextCopy[key].cta_label : section.cta_label,
    }];
  })) as StorefrontThemeConfig['sections'];
  return {
    ...config,
    theme_id: themeId,
    branding: {
      ...config.branding,
      primary_color: config.branding.primary_color === previousAccent
        ? nextAccent : config.branding.primary_color,
    },
    sections,
  };
}

export function parseStorefrontThemeConfig(input: unknown, tenantId: string): StorefrontThemeConfig {
  const config = storefrontThemeConfigSchema.parse(input);
  const allowedImagePrefixes = [
    `tenant/${tenantId}/branding/hero/`,
    `tenant/${tenantId}/branding/about/`,
    `tenant/${tenantId}/branding/themes/`,
  ];

  for (const imagePath of [
    config.sections.hero.image_path,
    config.sections.about_us.image_path,
  ]) {
    if (imagePath && !allowedImagePrefixes.some((prefix) => imagePath.startsWith(prefix))) {
      throw new Error('Image path must belong to this tenant and a supported storefront image location');
    }
  }

  for (const imagePath of [config.branding.logo_path, config.branding.favicon_path]) {
    if (imagePath && !imagePath.startsWith(`tenant/${tenantId}/branding/`) && !/^https?:\/\//.test(imagePath)) {
      throw new Error('Branding image path must belong to this tenant');
    }
  }

  return config;
}

export function getApprovedThemesForPlan(planName: string): StorefrontThemeId[] {
  const plan = planName.toUpperCase();
  if (plan === 'STARTER') {
    return ['hearth-table', 'mode-atelier'];
  }
  if (plan === 'GROWTH' || plan === 'BUSINESS') {
    return STOREFRONT_THEMES.map((theme) => theme.id);
  }
  return ['hearth-table', 'mode-atelier'];
}

export function isThemeApprovedForPlan(themeId: StorefrontThemeId, planName: string): boolean {
  const approved = getApprovedThemesForPlan(planName);
  return approved.includes(themeId);
}

export function isStorefrontThemeId(value: unknown): value is StorefrontThemeId {
  return typeof value === 'string' && STOREFRONT_THEMES.some((theme) => theme.id === value);
}
