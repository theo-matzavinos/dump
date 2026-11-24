import { isGreekArticle } from "./remark-greek-articles.mjs";

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function transformChildren(node, label) {
  if (!node || !Array.isArray(node.children)) {
    return;
  }

  node.children = node.children.map((child) => {
    transformChildren(child, label);

    if (child.type !== "code" || child.lang !== "mermaid") {
      return child;
    }

    const source = child.value.trim();
    const escapedSource = escapeHtml(source);

    return {
      type: "html",
      value: `<figure class="diagram diagram-mermaid" tabindex="0" aria-label="${label}"><div class="mermaid" data-mermaid-source="${escapedSource}">${escapedSource}</div></figure>`,
    };
  });
}

export default function remarkMermaid() {
  return function transformer(tree, file) {
    let label = "Diagram";
    if (isGreekArticle(file)) {
      label = "Διάγραμμα";
    }
    transformChildren(tree, label);
  };
}
