const fs = require("fs");
const path = require("path");

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (/\.(ts|mts)$/.test(entry.name) && !entry.name.endsWith(".d.ts")) {
      files.push(full);
    }
  }
  return files;
}

const files = [...walk("api"), ...walk("server")];
let changed = 0;

for (const file of files) {
  const original = fs.readFileSync(file, "utf8");
  const updated = original.replace(
    /((?:import|export)\s+(?:[\s\S]*?\s+from\s+)?|import\s*\(\s*)(['"])(\.\.?\/[^'"]+?)\2/g,
    (match, prefix, quote, target) => {
      if (/\.(js|mjs|cjs|json|css|png|svg)$/.test(target)) return match;
      return `${prefix}${quote}${target}.js${quote}`;
    }
  );
  if (updated !== original) {
    fs.writeFileSync(file, updated, "utf8");
    changed++;
    console.log("Atualizado:", file);
  }
}

console.log(`Concluído! ${changed} arquivo(s) atualizado(s).`);