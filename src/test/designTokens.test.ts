import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

/**
 * Regla del refactor: los componentes nuevos solo usan tokens semánticos. Ni
 * hex sueltos ni valores de color arbitrarios en clases (bg-[#...]).
 */
const ROOTS = ['src/ui', 'src/features', 'src/state', 'src/services'];
const HEX = /#[0-9a-fA-F]{3,8}\b/;

function sourceFiles(dir: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry) ? [path] : [];
  });
}

it('ningún componente nuevo usa colores hex sueltos', () => {
  const offenders = ROOTS.flatMap(sourceFiles).flatMap((file) =>
    readFileSync(file, 'utf8')
      .split('\n')
      .map((line, index) => ({ file, line: index + 1, text: line }))
      .filter(({ text }) => HEX.test(text) && !text.trim().startsWith('//')),
  );
  expect(offenders).toEqual([]);
});
