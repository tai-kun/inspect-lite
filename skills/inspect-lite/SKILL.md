---
name: inspect-lite
description: "Use when formatting arbitrary JavaScript values into human-readable strings across Node.js, Bun, and browsers with inspect-lite. Covers installation, runtime dispatch, default option overrides, InspectOptions, and safe usage best practices."
---

# inspect-lite

## Overview

`inspect-lite` provides `inspect`, a lightweight utility that formats arbitrary values into human-readable strings. It is ESM-only (`"type": "module"`), sets `"sideEffects": false`, and runs in Node.js `>=22.0.0`, Bun, and browsers.

Through conditional package exports, it automatically delegates to `node:util`'s `inspect` in Node.js and Bun, and to `object-inspect` in browsers and other environments.

## Installation

```sh
npm i inspect-lite
```

`object-inspect` and `@types/object-inspect` are installed automatically as regular dependencies.

## Imports

The package root exposes only named exports. Default imports cannot be used.

```ts
import { inspect } from "inspect-lite";
import type { InspectOptions } from "inspect-lite";
```

## Basic Usage

```ts
import { inspect } from "inspect-lite";

const formatted = inspect({ a: 1, nested: { b: [2, 3] } });
console.log(formatted);

const limited = inspect(
  { deep: { level1: { level2: "value" } } },
  { depth: 2, maxStringLength: 100 },
);
```

## API Specification

```ts
export function inspect(object: unknown, options?: InspectOptions): string;
```

### Default Option Behavior

To avoid overly truncated output from the underlying libraries' defaults, `inspect-lite` sets the following defaults to `Infinity`:

- Node.js / Bun (`node:util` `inspect`): `depth = Infinity`, `maxArrayLength = Infinity`, `maxStringLength = Infinity`
- Browsers and other environments (`object-inspect`): `depth = Infinity`, `maxStringLength = Infinity`

### `InspectOptions`

`InspectOptions` accepts options from both `node:util`'s `inspect` and `object-inspect` through a single interface.

```ts
export interface InspectOptions {
  readonly breakLength?: number | undefined;
  readonly colors?: boolean | undefined;
  readonly compact?: boolean | number | undefined;
  readonly customInspect?: boolean | undefined;
  readonly depth?: number | undefined;
  readonly getters?: "get" | "set" | boolean | undefined;
  readonly indent?: number | "\t" | null | undefined;
  readonly maxArrayLength?: number | null | undefined;
  readonly maxStringLength?: number | null | undefined;
  readonly numericSeparator?: boolean | undefined;
  readonly quoteStyle?: "single" | "double" | undefined;
  readonly showHidden?: boolean | undefined;
  readonly showProxy?: boolean | undefined;
  readonly sorted?: boolean | ((a: string, b: string) => number) | undefined;
}
```

- Options supported across environments: `depth`, `maxStringLength`, `customInspect`, `numericSeparator`
- Options primarily effective in Node.js / Bun: `breakLength`, `colors`, `compact`, `getters`, `maxArrayLength`, `showHidden`, `showProxy`, `sorted`
- Options primarily effective in browsers (`object-inspect`): `indent`, `quoteStyle`

## Best Practices

### 1. Set explicit limits when inspecting large values or external input

Because `inspect-lite` defaults `depth`, `maxArrayLength`, and `maxStringLength` to `Infinity`, explicitly cap these options when formatting large arrays, long strings, or deeply nested external data for logs or error messages.

```ts
const summary = inspect(payload, {
  depth: 3,
  maxArrayLength: 20,
  maxStringLength: 200,
});
```

### 2. Do not rely on exact string parity across runtimes

Node.js and Bun use `node:util`, while browsers use `object-inspect`, so quotes, line breaks, indentation, ANSI colors, and object formatting differ by runtime. Use `inspect` for diagnostic logs and readable error messages rather than snapshot assertions or protocol serialization.

### 3. Pass `customInspect: false` to avoid custom inspect hooks on untrusted objects

If a target object defines a custom inspect method, `inspect()` invokes it during formatting. Pass `{ customInspect: false }` when you need to prevent unexpected side effects or exceptions from untrusted objects.
