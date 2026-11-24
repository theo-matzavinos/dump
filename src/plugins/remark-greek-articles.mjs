import { fileURLToPath } from 'node:url';

const greekDirectory = new URL('../content/blog-el/', import.meta.url);
const greekDirectoryPath = fileURLToPath(greekDirectory);

export function isGreekArticle(file) {
	return file.path?.startsWith(greekDirectoryPath) ?? false;
}

function transform(node, translatedSlugs) {
	if (node.type === 'heading') {
		const last = node.children.at(-1);
		const suffix = last?.type === 'text' && /\s+\{#([\w-]+)\}$/.exec(last.value);
		if (suffix) {
			last.value = last.value.slice(0, suffix.index);
			node.data ??= {};
			node.data.hProperties = { ...node.data.hProperties, id: suffix[1] };
		}
	}

	if (node.type === 'link' || node.type === 'definition') {
		const match = /^\/dump\/blog\/([a-z0-9-]+)\/(#.*)?$/.exec(node.url);
		if (match && translatedSlugs.has(match[1])) {
			node.url = `/dump/el/blog/${match[1]}/${match[2] ?? ''}`;
		}
	}

	for (const child of node.children ?? []) {
		transform(child, translatedSlugs);
	}
}

export default function remarkGreekArticles({ translatedSlugs }) {
	const slugs = new Set(translatedSlugs);
	return (tree, file) => {
		if (isGreekArticle(file)) {
			transform(tree, slugs);
		}
	};
}

function relabelCode(node) {
	if (node.tagName === 'pre' && node.properties.ariaLabel === 'Code example') {
		node.properties.ariaLabel = 'Παράδειγμα κώδικα';
	}
	for (const child of node.children ?? []) {
		relabelCode(child);
	}
}

export function rehypeGreekCodeLabels() {
	return (tree, file) => {
		if (isGreekArticle(file)) {
			relabelCode(tree);
		}
	};
}
