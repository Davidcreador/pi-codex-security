import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildScanInstruction } from "../../src/extension/index.ts";

describe("buildScanInstruction", () => {
	it("defaults to scanning the cwd", () => {
		const text = buildScanInstruction("", "/repo");
		assert.match(text, /security_scan tool/);
		assert.match(text, /current repository \(\/repo\)/);
		assert.match(text, /summarize the findings by severity/);
	});

	it("uses an explicit path", () => {
		const text = buildScanInstruction("./packages/api", "/repo");
		assert.match(text, /on \.\/packages\/api/);
	});

	it("passes --deep through", () => {
		assert.match(buildScanInstruction("--deep", "/repo"), /mode "deep"/);
	});

	it("parses --diff with only a base as a working-tree scan", () => {
		const text = buildScanInstruction("--diff main", "/repo");
		assert.match(text, /working-tree changes relative to main \(diffBase=main\)/);
	});

	it("parses --diff base:head as a ref-range scan", () => {
		const text = buildScanInstruction("--diff main:HEAD", "/repo");
		assert.match(text, /between main and HEAD \(diffBase=main, diffHead=HEAD\)/);
	});

	it("parses --auth", () => {
		assert.match(buildScanInstruction("--auth api-key", "/repo"), /auth "api-key"/);
	});

	it("combines all flags", () => {
		const text = buildScanInstruction(
			"./src --deep --diff main:feature --auth chatgpt",
			"/repo",
		);
		assert.match(text, /on \.\/src/);
		assert.match(text, /mode "deep"/);
		assert.match(text, /diffBase=main, diffHead=feature/);
		assert.match(text, /auth "chatgpt"/);
	});
});
