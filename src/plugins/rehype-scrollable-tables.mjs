import { isGreekArticle } from "./remark-greek-articles.mjs";

function wrapTables(node, label) {
  if (!Array.isArray(node.children)) {
    return;
  }

  for (let index = 0; index < node.children.length; index++) {
    const child = node.children[index];

    wrapTables(child, label);

    if (child.type === "element" && child.tagName === "table") {
      node.children[index] = {
        type: "element",
        tagName: "div",
        properties: {
          className: ["table-scroll"],
          tabIndex: 0,
          role: "region",
          ariaLabel: label,
        },
        children: [child],
      };
    }
  }
}

export default function rehypeScrollableTables() {
  return (tree, file) => {
    let label = "Data table";
    if (isGreekArticle(file)) {
      label = "Πίνακας δεδομένων";
    }
    wrapTables(tree, label);
  };
}
