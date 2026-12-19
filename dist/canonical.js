// Canonical JSON (RE-36 §4.1). Two forms of one rule, objects' keys sorted (keys are ASCII, so code-unit order and
// code-point order agree and a Python port sorts the same way):
//   canonicalJson: compact, no whitespace. Its UTF-8 bytes are what entrySha256 hashes
//                  (Python: json.dumps(v, sort_keys=True, separators=(",", ":"), ensure_ascii=False)).
//   prettyJson:    2-space indent, LF, one trailing newline. Every JSON file in the package is stored this way
//                  (Python: json.dumps(v, sort_keys=True, indent=2, ensure_ascii=False) + "\n").
// Numbers must be finite. Arrays keep their order.
function ser(v, pretty, level, path) {
    if (v === null || typeof v === "boolean")
        return JSON.stringify(v);
    if (typeof v === "string")
        return JSON.stringify(v);
    if (typeof v === "number") {
        if (!Number.isFinite(v))
            throw new Error(`canonical JSON: ${path} is not a finite number`);
        return JSON.stringify(v);
    }
    const pad = pretty ? "\n" + "  ".repeat(level + 1) : "";
    const end = pretty ? "\n" + "  ".repeat(level) : "";
    if (Array.isArray(v)) {
        if (v.length === 0)
            return "[]";
        return "[" + v.map((x, i) => pad + ser(x, pretty, level + 1, `${path}[${i}]`)).join(",") + end + "]";
    }
    if (typeof v === "object") {
        // Keys are written in sorted order by this loop. (Building a sorted object and calling JSON.stringify is not enough:
        // a JavaScript object always lists integer-like keys such as "32" first, in numeric order.)
        const keys = Object.keys(v).sort();
        if (keys.length === 0)
            return "{}";
        const parts = keys.map((k) => {
            if (!/^[\x20-\x7e]*$/.test(k))
                throw new Error(`canonical JSON: key ${JSON.stringify(k)} at ${path} is not printable ASCII`);
            const x = v[k];
            if (x === undefined)
                throw new Error(`canonical JSON: ${path}.${k} is undefined`);
            return pad + JSON.stringify(k) + (pretty ? ": " : ":") + ser(x, pretty, level + 1, `${path}.${k}`);
        });
        return "{" + parts.join(",") + end + "}";
    }
    throw new Error(`canonical JSON: ${path} has type ${typeof v}`);
}
export function canonicalJson(v) {
    return ser(v, false, 0, "$");
}
export function prettyJson(v) {
    return ser(v, true, 0, "$") + "\n";
}
