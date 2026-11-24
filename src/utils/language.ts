import { SITE_DESCRIPTION } from '../consts';

const base = import.meta.env.BASE_URL.replace(/\/$/, '');

export type Language = 'en' | 'el';

export function languageRoot(language: Language) {
	if (language === 'el') {
		return `${base}/el/`;
	}
	return `${base}/`;
}

export function articleHref(language: Language, slug: string) {
	return `${languageRoot(language)}blog/${slug}/`;
}

export const ui = {
	en: {
		articles: 'Articles',
		frontendArticles: 'Frontend articles',
		backendArticles: 'Backend articles',
		allArticles: 'All articles',
		all: 'All',
		frontend: 'Frontend',
		backend: 'Backend',
		articleNavigation: 'Article navigation',
		audienceNavigation: 'Filter articles by audience',
		language: 'Language',
		skip: 'Skip to content',
		updated: 'Updated',
		tags: 'Tags',
		useLight: 'Use light theme',
		useDark: 'Use dark theme',
		dateLocale: 'en-us',
		siteDescription: SITE_DESCRIPTION,
		emptyIndex: 'There are no articles here yet.',
	},
	el: {
		articles: 'Άρθρα',
		frontendArticles: 'Άρθρα για frontend',
		backendArticles: 'Άρθρα για backend',
		allArticles: 'Όλα τα άρθρα',
		all: 'Όλα',
		frontend: 'Frontend',
		backend: 'Backend',
		articleNavigation: 'Πλοήγηση άρθρου',
		audienceNavigation: 'Φίλτρο άρθρων ανά κοινό',
		language: 'Γλώσσα',
		skip: 'Μετάβαση στο περιεχόμενο',
		updated: 'Ενημερώθηκε',
		tags: 'Ετικέτες',
		useLight: 'Χρήση ανοιχτού θέματος',
		useDark: 'Χρήση σκούρου θέματος',
		dateLocale: 'el-GR',
		siteDescription: 'Άρθρα για ανάπτυξη λογισμικού, frontend και backend.',
		emptyIndex: 'Δεν υπάρχουν ακόμα άρθρα στα ελληνικά εδώ.',
		emptyIndexLink: 'Δες τα άρθρα στα αγγλικά.',
	},
} satisfies Record<Language, Record<string, string>>;

export const languageLabels: Record<Language, string> = {
	en: 'EN',
	el: 'ΕΛ',
};
