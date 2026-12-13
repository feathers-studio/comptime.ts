import * as ts from "typescript";

export function formatResolvedValue(resolved: unknown): string {
	if (resolved === null) return "null";
	const t = typeof resolved;
	if (resolved === undefined || t === "undefined") return "undefined";
	if (t === "boolean") return resolved ? "true" : "false";
	if (t === "number") return resolved === 0 && 1 / resolved < 0 ? "-0" : String(resolved);
	if (t === "bigint") return String(resolved) + "n";
	if (t === "string") return JSON.stringify(resolved);
	if (Array.isArray(resolved)) return formatArray(resolved);
	if (resolved instanceof Date) return "new Date(" + resolved.getTime() + ")";
	if (resolved instanceof Set) return "new Set([" + [...resolved.values()].map(formatResolvedValue).join(", ") + "])";
	if (resolved instanceof Map)
		return (
			"new Map([" +
			[...resolved.entries()]
				.map(([k, v]): string => "[" + formatResolvedValue(k) + ", " + formatResolvedValue(v) + "]")
				.join(", ") +
			"])"
		);
	// https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Typed_arrays#typed_array_views
	if (resolved instanceof Int8Array) return "new Int8Array([" + [...resolved.values()].map(formatResolvedValue).join(", ") + "])";
	if (resolved instanceof Uint8Array) return "new Uint8Array([" + [...resolved.values()].map(formatResolvedValue).join(", ") + "])";
	if (resolved instanceof Uint8ClampedArray)
		return "new Uint8ClampedArray([" + [...resolved.values()].map(formatResolvedValue).join(", ") + "])";
	if (resolved instanceof Int16Array) return "new Int16Array([" + [...resolved.values()].map(formatResolvedValue).join(", ") + "])";
	if (resolved instanceof Uint16Array) return "new Uint16Array([" + [...resolved.values()].map(formatResolvedValue).join(", ") + "])";
	if (resolved instanceof Int32Array) return "new Int32Array([" + [...resolved.values()].map(formatResolvedValue).join(", ") + "])";
	if (resolved instanceof Uint32Array) return "new Uint32Array([" + [...resolved.values()].map(formatResolvedValue).join(", ") + "])";
	// TODO: Enable Float16Array once it sees more adoption
	// if (resolved instanceof Float16Array) return 'new Float16Array([' + [...resolved.values()].join(', ') + '])';
	if (resolved instanceof Float32Array) return "new Float32Array([" + [...resolved.values()].map(formatResolvedValue).join(", ") + "])";
	if (resolved instanceof Float64Array) return "new Float64Array([" + [...resolved.values()].map(formatResolvedValue).join(", ") + "])";
	if (resolved instanceof BigInt64Array)
		return "new BigInt64Array([" + [...resolved.values()].map(formatResolvedValue).join(", ") + "])";
	if (resolved instanceof BigUint64Array)
		return "new BigUint64Array([" + [...resolved.values()].map(formatResolvedValue).join(", ") + "])";
	if (resolved instanceof RegExp) return resolved.toString();
	// prevent bare object becoming a statement and becoming invalid syntax
	if (t === "object")
		return (
			"({" +
			Object.entries(resolved)
				.map(([k, v]) => {
					// emit the method's own source to preserve method semantics instead of rewriting it as a function expression
					// `super` access works in a method, and methods don't get `prototype`
					if (typeof v === "function" && v.name === k && isMethod(v.toString())) return formatMethod(v);
					return (k === "__proto__" ? '["__proto__"]' : formatResolvedValue(k)) + ": " + formatResolvedValue(v);
				})
				.join(", ") +
			"})"
		);
	if (typeof resolved === "function") return formatFunction(resolved);
	if (typeof resolved === "symbol") throw new Error("Cannot emit symbol values at comptime");
	throw new Error(`Cannot emit value at comptime: ${String(resolved)}`);
}

// Array#join leaves a trailing hole as a trailing comma, which is ignored by JavaScript, so an additional comma is required
// [ 1, , 1 ] becomes [1, , 1], but [ 1, 0, ] becomes [ 1, 0, ] in the naive approach, where the trailing hole is ignored
// we check if the last element is a hole and add a trailing comma if necessary
function formatArray(array: unknown[]): string {
	const items = array.map(formatResolvedValue).join(", ");
	const last = array.length - 1;
	const endsWithHole = last >= 0 && !Object.hasOwn(array, last);
	return "[" + items + (endsWithHole ? "," : "") + "]";
}

// `new Function` only compiles the source to check its syntax
function compiles(body: string): boolean {
	try {
		new Function(body);
		return true;
	} catch {
		return false;
	}
}

// the newline ends a trailing line comment before the closing bracket
const isExpression = (source: string) => compiles("return (" + source + "\n);");
const isMethod = (source: string) => !isExpression(source) && compiles("return ({" + source + "\n});");

function parseMember(source: string): ts.ObjectLiteralElementLike {
	const file = ts.createSourceFile("method.js", "({" + source + "\n})", ts.ScriptTarget.Latest);
	const statement = file.statements[0] as ts.ExpressionStatement;
	const object = (statement.expression as ts.ParenthesizedExpression).expression as ts.ObjectLiteralExpression;
	return object.properties[0]!;
}

function formatMethod(fn: Function): string {
	const source = fn.toString();
	const member = parseMember(source);
	if (!ts.isMethodDeclaration(member)) throw new Error(`Cannot emit getter or setter at comptime: ${fn.name}`);
	if (ts.isComputedPropertyName(member.name)) throw new Error(`Cannot emit method with a computed name at comptime: ${fn.name}`);
	return source;
}

function formatFunction(fn: Function): string {
	const source = fn.toString();
	if (isExpression(source)) return source;
	if (isMethod(source)) return "({" + formatMethod(fn) + "})[" + JSON.stringify(fn.name) + "]";
	throw new Error(`Cannot emit function at comptime: ${source}`);
}
