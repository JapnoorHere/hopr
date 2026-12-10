import { Terminal } from "@xterm/xterm";
import { beforeEach, describe, expect, it } from "vitest";
import { attachColorNews, type ColorNews } from "./colornews";

const E = "\x1b";
const LIGHT = `${E}[?997;2n`;
const DARK = `${E}[?997;1n`;
let t: Terminal;
let sent: string[];
let news: ColorNews;
const write = (s: string) => new Promise<void>((r) => t.write(s, r));
const rest = () => new Promise((r) => setTimeout(r, 160));

beforeEach(() => {
  t = new Terminal({ allowProposedApi: true });
  sent = [];
  news = attachColorNews(t, (s) => sent.push(s));
  news.colors("night", true);
});

describe("colour news", () => {
  it("says nothing to programs that didn't ask", async () => {
    news.colors("day", false);
    await rest();
    expect(sent).toEqual([]);
  });

  it("tells a program that asked: at once, and once per change", async () => {
    await write(`${E}[?1049;2031h`);
    news.colors("grey", true);
    news.colors("day", false);
    news.colors("day", false);
    await rest();
    expect(sent).toEqual([DARK, LIGHT]);
    expect(t.buffer.active.type).toBe("alternate");
    await write(`${E}[?2031l`);
    news.colors("night", true);
    await rest();
    expect(sent).toEqual([DARK, LIGHT]);
  });

  it("answers questions", async () => {
    await write(`${E}[?996n${E}[?2031$p${E}[?2031h${E}[?2031$p`);
    expect(sent).toEqual([DARK, `${E}[?2031;2$y`, DARK, `${E}[?2031;1$y`]);
  });

  it("stops when the command ends without switching it off", async () => {
    await write(`${E}]133;C\x07${E}[?2031h`);
    sent.length = 0;
    news.colors("day", false);
    await write(`${E}]133;D;137\x07`);
    await rest();
    news.colors("night", true);
    await rest();
    expect(sent).toEqual([]);
  });

  it("goes on for a shell that asked for itself", async () => {
    await write(`${E}[?2031h${E}]133;C\x07${E}[?2031l${E}]133;D;0\x07`);
    news.colors("day", false);
    await rest();
    expect(sent).toEqual([DARK, LIGHT]);
  });

  it("goes along to another terminal", async () => {
    expect(news.carry()).toBe("");
    await write(`${E}[?2031h`);
    expect(news.carry()).toBe(`${E}[?2031h`);
  });
});
