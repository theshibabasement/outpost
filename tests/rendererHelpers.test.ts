import { describe, expect, it } from "vitest";
import { fuzzyScore } from "../src/renderer/src/features/palette/fuzzy";
import { fillSnippet, snippetVars } from "../src/renderer/src/features/terminal/snippetVars";

describe("fuzzyScore", () => {
  it("prefere substring, aceita subsequência e ignora acento", () => {
    expect(fuzzyScore("bast", "Bastião")).toBeGreaterThan(fuzzyScore("bast", "App atrás do bastião"));
    expect(fuzzyScore("dcp", "DC01 Produção")).toBeGreaterThan(0);
    expect(fuzzyScore("producao", "DC01 Produção")).toBeGreaterThan(0);
    expect(fuzzyScore("xyz", "Bastião")).toBe(-1);
  });
});

describe("snippets", () => {
  it("extrai e preenche variáveis", () => {
    const cmd = "journalctl -u {{ servico }} -n {{linhas}} | grep {{servico}}";
    expect(snippetVars(cmd)).toEqual(["servico", "linhas"]);
    expect(fillSnippet(cmd, { servico: "nginx", linhas: "50" })).toBe(
      "journalctl -u nginx -n 50 | grep nginx",
    );
  });
});
