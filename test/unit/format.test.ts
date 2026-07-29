import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	countBySeverity,
	formatCost,
	formatLocation,
	formatScanReport,
	meetsMinSeverity,
	normalizeSeverity,
	sortFindings,
	type FindingLike,
} from "../../src/extension/format.ts";

const finding = (
	overrides: Partial<FindingLike> = {},
): FindingLike => ({
	findingId: "f-1",
	title: "SQL injection in query builder",
	summary: "User input reaches a raw SQL query.",
	severity: { level: "high" },
	confidence: { level: "medium" },
	taxonomy: { category: "injection", cwe: ["CWE-89"] },
	locations: [{ path: "src/db.ts", startLine: 42, endLine: 47 }],
	remediation: "Use parameterized queries.",
	...overrides,
});

describe("normalizeSeverity", () => {
	it("passes through known severities case-insensitively", () => {
		assert.equal(normalizeSeverity("critical"), "critical");
		assert.equal(normalizeSeverity("HIGH"), "high");
		assert.equal(normalizeSeverity("Medium"), "medium");
	});
	it("falls back to informational for unknown values", () => {
		assert.equal(normalizeSeverity("weird"), "informational");
		assert.equal(normalizeSeverity(undefined), "informational");
		assert.equal(normalizeSeverity(3), "informational");
	});
});

describe("countBySeverity", () => {
	it("counts each severity bucket", () => {
		const counts = countBySeverity([
			finding({ severity: { level: "critical" } }),
			finding({ severity: { level: "high" } }),
			finding({ severity: { level: "high" } }),
			finding({ severity: { level: "low" } }),
		]);
		assert.deepEqual(counts, {
			critical: 1,
			high: 2,
			medium: 0,
			low: 1,
			informational: 0,
		});
	});
	it("handles an empty list", () => {
		assert.deepEqual(countBySeverity([]), {
			critical: 0,
			high: 0,
			medium: 0,
			low: 0,
			informational: 0,
		});
	});
});

describe("meetsMinSeverity", () => {
	it("includes findings at or above the threshold", () => {
		assert.equal(meetsMinSeverity(finding({ severity: { level: "critical" } }), "low"), true);
		assert.equal(meetsMinSeverity(finding({ severity: { level: "medium" } }), "medium"), true);
		assert.equal(meetsMinSeverity(finding({ severity: { level: "low" } }), "high"), false);
		assert.equal(meetsMinSeverity(finding({ severity: { level: "informational" } }), "informational"), true);
	});
});

describe("sortFindings", () => {
	it("orders by severity rank then title, without mutating input", () => {
		const input = [
			finding({ title: "b low", severity: { level: "low" } }),
			finding({ title: "z critical", severity: { level: "critical" } }),
			finding({ title: "a critical", severity: { level: "critical" } }),
		];
		const sorted = sortFindings(input);
		assert.deepEqual(
			sorted.map((f) => f.title),
			["a critical", "z critical", "b low"],
		);
		assert.equal(input[0]?.title, "b low");
	});
});

describe("formatLocation", () => {
	it("formats path with single line", () => {
		assert.equal(
			formatLocation(finding({ locations: [{ path: "a.ts", startLine: 3 }] })),
			"a.ts:3",
		);
	});
	it("formats path with a line range", () => {
		assert.equal(
			formatLocation(
				finding({ locations: [{ path: "a.ts", startLine: 3, endLine: 9 }] }),
			),
			"a.ts:3-9",
		);
	});
	it("collapses a range where start equals end", () => {
		assert.equal(
			formatLocation(
				finding({ locations: [{ path: "a.ts", startLine: 3, endLine: 3 }] }),
			),
			"a.ts:3",
		);
	});
	it("handles missing locations", () => {
		assert.equal(formatLocation(finding({ locations: [] })), "(no location)");
		assert.equal(formatLocation(finding({ locations: undefined })), "(no location)");
	});
});

describe("formatScanReport", () => {
	const base = {
		reportPath: "/state/scans/1/report.md",
		findingsPath: "/state/scans/1/findings.json",
		sarifPath: "/state/scans/1/exports/results.sarif",
		scanDir: "/state/scans/1",
	};

	it("renders a no-findings report", () => {
		const text = formatScanReport({
			...base,
			findings: [],
			minSeverity: "low",
		});
		assert.match(text, /no findings/);
		assert.match(text, /report\.md/);
		assert.match(text, /results\.sarif/);
	});

	it("lists findings ranked by severity with counts in the heading", () => {
		const text = formatScanReport({
			...base,
			findings: [
				finding({ title: "low thing", severity: { level: "low" } }),
				finding({ title: "crit thing", severity: { level: "critical" } }),
			],
			minSeverity: "informational",
		});
		assert.match(text, /2 finding\(s\) — 1 critical, 1 low/);
		assert.ok(
			text.indexOf("crit thing") < text.indexOf("low thing"),
			"critical finding should be listed before low",
		);
		assert.match(text, /src\/db\.ts:42-47/);
		assert.match(text, /CWE-89/);
		assert.match(text, /Use parameterized queries\./);
	});

	it("respects minSeverity for the listed findings but not the counts", () => {
		const text = formatScanReport({
			...base,
			findings: [
				finding({ title: "crit thing", severity: { level: "critical" } }),
				finding({ title: "info thing", severity: { level: "informational" } }),
			],
			minSeverity: "low",
		});
		assert.match(text, /2 finding\(s\) — 1 critical, 1 informational/);
		assert.match(text, /crit thing/);
		assert.doesNotMatch(text, /### 2\. .*info thing/);
		assert.match(text, /1 finding\(s\) below low severity not listed/);
	});

	it("caps the listed findings and points to findings.json", () => {
		const findings = Array.from({ length: 25 }, (_, i) =>
			finding({ title: `finding ${i}`, severity: { level: "high" } }),
		);
		const text = formatScanReport({
			...base,
			findings,
			minSeverity: "low",
			maxListed: 20,
		});
		assert.match(text, /25 finding\(s\) — 25 high/);
		assert.match(text, /…and 5 more finding\(s\) at or above low severity/);
	});

	it("includes the cost line when provided", () => {
		const text = formatScanReport({
			...base,
			findings: [],
			minSeverity: "low",
			costText: "$0.1234 on gpt-5.6 (1000 tokens)",
		});
		assert.match(text, /Estimated cost: \$0\.1234 on gpt-5\.6/);
	});
});

describe("formatCost", () => {
	it("formats usd, model, and tokens", () => {
		assert.equal(
			formatCost({
				model: "gpt-5.6",
				estimatedUsd: 0.123456,
				inputTokens: 700,
				outputTokens: 300,
			}),
			"$0.1235 on gpt-5.6 (1000 tokens)",
		);
	});
	it("omits tokens when missing", () => {
		assert.equal(
			formatCost({ model: "gpt-5.6", estimatedUsd: 1 }),
			"$1.0000 on gpt-5.6",
		);
	});
	it("returns undefined without an estimate", () => {
		assert.equal(formatCost({ model: "gpt-5.6" }), undefined);
	});
});
