import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

function* readmes(root) {
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory() && !['.git', 'node_modules'].includes(entry.name)) {
      yield* readmes(path);
    } else if (entry.isFile() && entry.name.toLowerCase() === 'readme.md') {
      yield path;
    }
  }
}

function* prose(markdown) {
  let fence;
  for (const line of markdown.split(/\r?\n/u)) {
    const marker = /^ {0,3}(`{3,}|~{3,})/u.exec(line)?.[1];
    if (fence) {
      if (marker?.startsWith(fence) && line.trim() === marker) fence = undefined;
    } else if (marker) {
      fence = marker;
    } else if (!/^(?: {4}|\t)/u.test(line)) {
      yield line.replace(/(`+).*?\1/gu, '');
    }
  }
}

// Read a single-line inline destination, including balanced parentheses in filenames.
function destination(text) {
  const end = /^\s*(?:"[^"]*"|'[^']*'|\([^)]*\))?\s*\)/u;
  if (text.startsWith('<')) {
    const closing = text.indexOf('>');
    return closing > 0 && end.test(text.slice(closing + 1)) ? text.slice(1, closing) : undefined;
  }
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '\\') i++;
    else if (char === '(') depth++;
    else if (char === ')' && depth > 0) depth--;
    else if (char === ')' || /\s/u.test(char)) {
      return depth === 0 && end.test(text.slice(i)) ? text.slice(0, i) : undefined;
    }
  }
  return undefined;
}

function* targets(markdown) {
  for (const line of prose(markdown)) {
    for (const match of line.matchAll(/(?<!\\)\[[^\]]*\]\(\s*/gu)) {
      const rest = line.slice(match.index + match[0].length);
      const target = destination(rest);
      if (target && !/^(?:[a-z][\w+.-]*:|[/\\#?])/iu.test(target)) yield target;
    }
  }
}

function localPath(target) {
  const path = target.split(/[?#]/u, 1)[0].replace(/\\([()])/gu, '$1');
  try {
    return decodeURIComponent(path);
  } catch (error) {
    if (error instanceof URIError) return path;
    throw error;
  }
}

export function checkReadmes(root) {
  const findings = [];
  for (const file of readmes(root)) {
    const readme = relative(root, file).split(sep).join('/');
    for (const target of targets(readFileSync(file, 'utf8'))) {
      const path = join(dirname(file), localPath(target));
      if (!statSync(path, { throwIfNoEntry: false })) findings.push({ readme, target });
    }
  }
  return findings;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const findings = checkReadmes(process.argv[2] ?? process.cwd());
  console.log(JSON.stringify(findings, null, 2));
  if (findings.length) process.exitCode = 1;
}
