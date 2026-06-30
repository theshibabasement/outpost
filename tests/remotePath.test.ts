import { describe, expect, it } from "vitest";
import { remotePath } from "../src/main/util/remotePath";

describe("remotePath", () => {
  it("junta segmentos com separador POSIX", () => {
    expect(remotePath.join("/home/user", "docs")).toBe("/home/user/docs");
    expect(remotePath.join("/home/user/", "docs")).toBe("/home/user/docs");
  });

  it("normaliza .. e .", () => {
    expect(remotePath.join("/home/user/docs", "..")).toBe("/home/user");
    expect(remotePath.join("/a/b", "../c")).toBe("/a/c");
  });

  it("sobe um nível", () => {
    expect(remotePath.up("/home/user/docs")).toBe("/home/user");
    expect(remotePath.up("/")).toBe("/");
    expect(remotePath.up("/home")).toBe("/");
  });

  it("extrai o nome base", () => {
    expect(remotePath.base("/home/user/file.txt")).toBe("file.txt");
    expect(remotePath.base("/")).toBe("");
  });
});
