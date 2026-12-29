import { LegalSection } from "@/components/legal/LegalSection";

type Block = { kind: "paragraph" | "list"; lines: string[] };
interface Section {
  title?: string;
  blocks: Block[];
}

/** Texto puro em seções: linha em branco separa parágrafos, `## ` abre um subtítulo e `- ` é item de lista. */
function parseLegalText(text: string): Section[] {
  const sections: Section[] = [{ blocks: [] }];
  let startsBlock = true;
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.trim();
    if (!line) {
      startsBlock = true;
    } else if (/^##\s+\S/.test(line)) {
      sections.push({ title: line.slice(2).trim(), blocks: [] });
      startsBlock = true;
    } else {
      const { blocks } = sections[sections.length - 1];
      const isItem = /^-\s+\S/.test(line);
      const kind = isItem ? "list" : "paragraph";
      const content = isItem ? line.slice(1).trim() : line;
      const last = blocks[blocks.length - 1];
      if (startsBlock || last.kind !== kind) {
        blocks.push({ kind, lines: [content] });
      } else {
        last.lines.push(content);
      }
      startsBlock = false;
    }
  }
  return sections.filter(({ title, blocks }) => title || blocks.length > 0);
}

/** Texto do painel como texto do React, nunca como HTML: uma tag digitada aparece como foi escrita. */
export function LegalTextRenderer({ text }: { text: string }) {
  return (
    <>
      {parseLegalText(text).map(({ title, blocks }, index) => (
        <LegalSection key={index} title={title}>
          {blocks.map(({ kind, lines }, position) =>
            kind === "list" ? (
              <ul key={position} className="wrap-anywhere">
                {lines.map((line, item) => (
                  <li key={item}>{line}</li>
                ))}
              </ul>
            ) : (
              <p key={position} className="whitespace-pre-line wrap-anywhere">
                {lines.join("\n")}
              </p>
            )
          )}
        </LegalSection>
      ))}
    </>
  );
}
