import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildDescription, parseVideoPackage } from "../src/content/videoPackage.js";
import { prepareNarration, splitCaptions } from "../src/services/narration.js";
import { layoutSlide, wrap } from "../src/services/slideLayout.js";
import { buildAss, escapeFilterValue } from "../src/services/videoRender.js";

const sample = () => JSON.parse(readFileSync(new URL("./fixtures/sample-package.json", import.meta.url), "utf8"));

describe("video package", () => {
  it("accepts the sample package", () => {
    const pkg = parseVideoPackage(sample());
    expect(pkg.scenes).toHaveLength(5);
    expect(pkg.categoryId).toBe("27");
  });

  it("lists every problem with its path", () => {
    const bad = sample();
    bad.tags = ["one"];
    bad.sources = [{ title: "x", url: "not a url" }];
    expect(() => parseVideoPackage(bad)).toThrow(/sources\.0\.url[\s\S]*tags/);
  });

  it("requires chapters to start at the first scene", () => {
    const bad = sample();
    bad.chapters[0].sceneId = "steps";
    expect(() => parseVideoPackage(bad)).toThrow(/chapters\.0/);
  });

  it("rejects a stat slide that points to a missing source", () => {
    const bad = sample();
    bad.scenes[2].slide.sourceIndex = 9;
    expect(() => parseVideoPackage(bad)).toThrow(/sourceIndex/);
  });

  it("builds a description with chapters from real start times and all sources", () => {
    const pkg = parseVideoPackage(sample());
    const d = buildDescription(pkg, { intro: 0, steps: 12.4, voice: 29, safety: 39.7, outro: 50 });
    expect(d).toContain("0:00 Intro\n0:12 The four steps\n0:39 Safety and approval");
    expect(d).toContain("https://huggingface.co/hexgrad/Kokoro-82M");
    expect(d.length).toBeLessThanOrEqual(5000);
  });
});

describe("narration helpers", () => {
  it("applies pronunciations as whole words only", () => {
    expect(prepareNarration("AXIOMORA and axiomora-tools", { AXIOMORA: "axeeo-MORA" })).toBe("axeeo-MORA and axiomora-tools");
    expect(prepareNarration("Save 50% & more", {})).toBe("Save 50 percent and more");
  });

  it("splits captions into short lines and breaks at sentence ends", () => {
    const lines = splitCaptions("Welcome to the channel. Today we learn how AI agents plan, research and act for you.");
    expect(lines[0]).toBe("Welcome to the channel.");
    expect(lines.every((l) => l.length <= 42)).toBe(true);
  });
});

describe("slides and captions", () => {
  it("wraps text without breaking words", () => {
    expect(wrap("one two three four", 9)).toEqual(["one two", "three", "four"]);
  });

  it("places list items so they appear one after another", () => {
    const items = layoutSlide({ kind: "bullets", heading: "H", bullets: ["a", "b", "c"] }, 10);
    const times = items.filter((i) => i.text.startsWith("•")).map((i) => i.appearAt);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(new Set(times).size).toBe(3);
  });

  it("caption cues cover exactly the voice clip", () => {
    const ass = buildAss("First sentence here. Second sentence is a bit longer than the first.", 6);
    const cues = ass.split("\n").filter((l) => l.startsWith("Dialogue:"));
    expect(cues[0]).toContain("0:00:00.00");
    expect(cues.at(-1)).toContain("0:00:06.00");
  });

  it("escapes characters that are special in FFmpeg filters", () => {
    expect(escapeFilterValue("C:\\a'b,c")).toBe("C\\:\\\\a\\'b\\,c");
  });
});
